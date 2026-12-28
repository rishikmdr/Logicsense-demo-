import { checkedList, priceChecks, ruleWork } from "../ai/team";
import { z } from "zod";
import { cash, command, Ctx, id, inr, money, optDay, optNum, Problem, r2, text, today } from "../core";
import type { Q, Row } from "../db";
import { UNITS } from "../catalog";
import { travelKm } from "../geo";
import { convert, qty, shortCargo } from "../words";
import { closeAlert, measuresFor, sendAll, writeOut } from "./enquiries";
import { marginOf, priceFor } from "./formula";
export { marginOf, priceFor } from "./formula";

const TRUCK_T = 24, BOX_T = 26, BOX_CBM = 58;
/** How many of the rate's unit this load is. Returns null when it cannot be known, never a guess. */
export function amountIn(unit: string, l: { unit: string; weight_t: number | null; volume_cbm: number | null }, quantity: number, distanceKm: number): number | null {
  if (unit === l.unit) return quantity;
  const c = convert(quantity, l.unit, unit); if (c != null) return c;
  const w = l.weight_t, v = l.volume_cbm;
  switch (UNITS[unit]?.family) {
    case "weight": return w ? convert(w, "tonne", unit) : null;
    case "volume": return v ? convert(v, "cubic metre", unit) : null;
    case "freight": return w || v ? Math.max(w ?? 0, v ?? 0) : null;
    case "distance": return w ? Math.ceil(w / TRUCK_T) * distanceKm : null;
  }
  if (unit === "trip") return w ? Math.ceil(w / TRUCK_T) : null;
  if (unit === "container") return w || v ? Math.max(1, Math.ceil(Math.max((w ?? 0) / BOX_T, (v ?? 0) / BOX_CBM))) : null;
  return null;
}
export interface CostLeg { rate_id: number | null; partner_id: number | null; partner: string; mode: string; from_id: number; to_id: number; from: string; to: string; unit: string; rate: number; currency: string; amount: number; cost: number; days: number; valid_to: string }
export interface Option { key: string; legs: CostLeg[]; days: number; base: number; extras: { name: string; amount: number }[]; cost: number; price: number; margin_pct: number; valid_until: string }

export async function settings(q: Q) {
  const rows = await q("select key, value from settings"), s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { fx: { INR: 1, ...(s.fx ?? {}) } as Record<string, number>, margin: (s.margin ?? { target: 14 }) as { target: number }, quote_days: Number(s.quote_days ?? 7), tax_pct: Number(s.tax_pct ?? 0), company: (s.company ?? { name: "Example Logistics" }) as Row, features: (s.features ?? {}) as Row };
}
function extrasFor(sc: Row[], base: number, modes: string[], tags: string[], quantity: number): { name: string; amount: number }[] {
  return sc.filter((s) => (!s.mode || modes.includes(s.mode)) && (!s.applies_to.length || s.applies_to.some((t: string) => tags.includes(t)))).map((s) => ({ name: s.name as string, amount: r2(s.kind === "percent" ? (base * s.value) / 100 : s.kind === "per_unit" ? s.value * quantity : s.value) }));
}
/** Cheapest ways to carry this load with today's partner rates, using up to four legs. */
export async function options(q: Q, l: Row, quantity: number): Promise<{ options: Option[]; notes: string[] }> {
  const notes: string[] = [], s = await settings(q);
  if (!l.origin_id || !l.dest_id) return { options: [], notes: ["The route is not complete, so partner rates can't be found."] };
  const [type] = l.cargo_type_id ? await q("select * from cargo_types where id=$1", [l.cargo_type_id]) : [];
  const tags: string[] = [...(type?.tags ?? []), ...(l.heavy ? ["oversize"] : [])];
  const rates = await q(`select r.*, p.name partner, o.name "from", d.name "to", o.lat olat, o.lon olon, d.lat dlat, d.lon dlon from rates r join partners p on p.id=r.partner_id join locations o on o.id=r.origin_id join locations d on d.id=r.dest_id
    where r.active and p.status='active' and r.valid_from<=$1 and r.valid_to>=$1 and r.category in ('any',$2)`, [today(), type?.category ?? "any"]);
  const surcharges = await q("select * from surcharges where active order by id"), sized = { ...l, ...(await measuresFor(q, l, quantity)) } as Row, noRate = new Set<string>();
  const best = new Map<string, CostLeg>(); let skipped = 0;
  for (const r of rates) {
    if (type?.modes?.length && !type.modes.includes(r.mode)) continue;
    const amount = amountIn(r.unit, sized as any, quantity, travelKm(r.mode, [r.olat, r.olon], [r.dlat, r.dlon]));
    if (amount == null) { skipped++; continue; }
    if (!s.fx[r.currency]) { noRate.add(r.currency); continue; }
    if (amount < r.band_from || (r.band_to != null && amount > r.band_to)) continue;
    const cost = r2(Math.max(amount * r.rate, r.min_charge) * s.fx[r.currency]), key = `${r.origin_id}>${r.dest_id}>${r.mode}`, old = best.get(key);
    if (!old || cost < old.cost) best.set(key, { rate_id: r.id, partner_id: r.partner_id, partner: r.partner, mode: r.mode, from_id: r.origin_id, to_id: r.dest_id, from: r.from, to: r.to, unit: r.unit, rate: r.rate, currency: r.currency, amount: r2(amount), cost, days: r.transit_days, valid_to: r.valid_to });
  }
  if (noRate.size) notes.push(`Some partner rates are in ${[...noRate].join(" and ")}, which has no exchange rate in Settings. They were left out.`);
  if (skipped && !best.size) notes.push("Partner rates exist, but the weight or volume of this load is needed to use them.");
  const edges = new Map<number, CostLeg[]>(); for (const e of best.values()) edges.set(e.from_id, [...(edges.get(e.from_id) ?? []), e]);
  const found: CostLeg[][] = [];
  const walk = (at: number, seen: Set<number>, legs: CostLeg[]) => {
    if (at === l.dest_id) { found.push(legs); return; }
    if (legs.length === 4 || found.length > 4000) return;
    for (const e of edges.get(at) ?? []) if (!seen.has(e.to_id)) walk(e.to_id, new Set([...seen, e.to_id]), [...legs, e]);
  };
  walk(l.origin_id, new Set([l.origin_id]), []);
  const out: Option[] = [];
  for (const legs of found) {
    if (l.mode_pref && !legs.some((g) => g.mode === l.mode_pref)) continue;
    const base = r2(legs.reduce((a, g) => a + g.cost, 0)), extras = extrasFor(surcharges, base, legs.map((g) => g.mode), tags, quantity), cost = r2(base + extras.reduce((a, e) => a + e.amount, 0)), price = priceFor(cost, s.margin.target);
    const until = [today(s.quote_days), ...legs.map((g) => g.valid_to)].sort()[0];
    out.push({ key: legs.map((g) => g.rate_id).join("-"), legs, days: r2(legs.reduce((a, g) => a + g.days, 0)), base, extras, cost, price, margin_pct: marginOf(price, cost), valid_until: until });
    if (out.length > 600) break;
  }
  out.sort((a, b) => a.cost - b.cost);
  // Keep the cheapest, the fastest, and other genuinely different ways of travelling.
  const pick: Option[] = [], ways = new Set<string>();
  for (const o of [out[0], [...out].sort((a, b) => a.days - b.days || a.cost - b.cost)[0], ...out]) { if (!o || pick.includes(o)) continue; const way = o.legs.map((g) => `${g.mode}${g.to_id}`).join(); if (ways.has(way) || pick.length >= 5) continue; ways.add(way); pick.push(o); }
  if (!pick.length && !notes.length) notes.push(l.mode_pref ? `No partner rate covers this route by ${l.mode_pref} today.` : "No partner rate covers this route and cargo today. Add a rate, or price it from a partner's quotation.");
  return { options: pick.sort((a, b) => a.cost - b.cost), notes };
}
/** The same options, after the QA agent has checked each one. Screens and drafts use this. */
export async function checkedOptions(q: Q, l: Row, quantity: number, userId: number | null) {
  const { options: all, notes } = await options(q, l, quantity), r = await checkedList("pricing", `Priced ${l.ref ?? "a new enquiry"}`, all, priceChecks(l as any, today()), { load_id: l.id, user_id: userId });
  return { options: r.items, stamp: r.stamp, notes: r.held ? [...notes, `The QA agent held back ${r.held} price${r.held > 1 ? "s" : ""} that did not add up.`] : notes };
}
/** A first price for an enquiry that has no load yet, so it is waiting when a person opens the message. Holds no cost or margin, sends nothing and books nothing. */
export async function draftPrice(q: Q, f: { cargo_type_id: number | null; origin_id: number | null; dest_id: number | null; quantity: number | null; unit: string; weight_t: number | null; volume_cbm: number | null; heavy: boolean; mode_pref: string }) {
  if (!f.quantity || !f.cargo_type_id || !f.origin_id || !f.dest_id) return null;
  const { options: o, stamp, notes } = await checkedOptions(q, { ...f, weight_t: f.weight_t ?? convert(f.quantity, f.unit, "tonne"), volume_cbm: f.volume_cbm ?? convert(f.quantity, f.unit, "cubic metre") }, f.quantity, null);
  if (!o.length) return { price: null, note: notes[0] ?? "", stamp };
  return { price: o[0].price, days: o[0].days, valid_until: o[0].valid_until, modes: o[0].legs.map((g) => g.mode), route: [o[0].legs[0].from, ...o[0].legs.map((g) => g.to)], quantity: f.quantity, unit: f.unit, on: today(), note: "Draft from today's partner rates. Nothing has been sent.", stamp };
}

command({
  name: "quote.create", title: "Make a quote", permission: "price.quote",
  schema: z.object({ load_id: id, option: text(80).default(""), quantity: z.coerce.number().positive().max(1e9).nullish(), price: optNum, currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD"]).default("INR"), manual_cost: optNum, manual_source: text(200).default(""), manual_until: optDay }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (l.parent_id) throw new Problem("Price the whole load, not a batch.");
    if (!["enquiry", "quoted"].includes(l.stage)) throw new Problem(`This load is already ${l.stage}, so it can't be quoted again.`, 409);
    const quantity = a.quantity ?? l.qty_confirmed ?? l.qty_max;
    if (!quantity) throw new Problem("Add the quantity first. Nothing can be priced without it.");
    const unknown = [!l.cargo_type_id && "cargo type", !l.origin_id && "start", !l.dest_id && "destination", !l.ready_on && "ready date"].filter(Boolean);
    await c.check("missing_details", unknown.length > 0, `Still missing: ${unknown.join(", ")}.`);
    const s = await settings(c.q); let cost: number, legs: CostLeg[] = [], extras: Option["extras"] = [], until: string, suggested: number;
    if (a.manual_cost) {
      if (!c.can("rates.manage") && !c.can("price.change")) c.need("price.change");
      if (a.manual_source.length < 3) throw new Problem("Say which partner gave this cost, so it can be checked.");
      cost = r2(a.manual_cost); until = [today(s.quote_days), a.manual_until ?? today(s.quote_days)].sort()[0]; suggested = priceFor(cost, s.margin.target);
    } else {
      const { options: opts, notes } = await options(c.q, l, quantity), o = a.option ? opts.find((x) => x.key === a.option) : opts[0];
      if (!o) throw new Problem(a.option ? "Partner rates have changed. Look at the options again." : notes[0] ?? "No price could be worked out.", 409);
      ({ legs, extras, cost } = o); until = o.valid_until; suggested = o.price;
    }
    if (until < today()) throw new Problem("That partner price has already ended.");
    const fx = s.fx[a.currency]; if (!fx) throw new Problem(`There is no exchange rate for ${a.currency}. Add it in Settings first.`); let price = suggested;
    // The calculated price is shown to the paisa. Anything else a person types is their own price, however close it is.
    if (a.price != null && r2(a.price) !== r2(suggested / fx)) { c.need("price.change"); price = r2(a.price * fx); if (!c.reason.trim() && !c.approved.length) throw new Problem("You changed the calculated price. Add a reason, so the next person understands.", 428, { needsReason: true, canOverride: true, breaches: [{ name: "Price changed by hand", detail: "Say why this price is right." }] }); }
    if (price <= 0) throw new Problem("The price must be more than zero.");
    const min = await c.rule("min_margin"), margin = marginOf(price, cost);
    await c.check("min_margin", margin < (min.params.percent ?? 0), "This price is below the company's minimum margin.");
    await c.enforce(l.id);
    const legSum = r2(legs.reduce((n, g) => n + g.cost, 0) + extras.reduce((n, e) => n + e.amount, 0));
    const held = await ruleWork(c.q, { agent: "pricing", task: `Priced ${l.ref} for ${qty(quantity, l.unit)}`, load_id: l.id, user_id: c.user.id, checks: [
      { name: "Legs and surcharges add up to the cost", test: () => !a.manual_cost && Math.abs(legSum - cost) > 1 && "The legs and surcharges do not add up to the cost." },
      { name: "The route is complete", test: () => legs.some((g, i) => i > 0 && legs[i - 1].to_id !== g.from_id) || (legs.length > 0 && (legs[0].from_id !== l.origin_id || legs.at(-1)!.to_id !== l.dest_id)) ? "The legs do not join up from start to destination." : null },
      { name: "The margin is right", test: () => Math.abs((1 - cost / price) * 100 - margin) > 0.1 && "The margin does not match the price and cost." },
      { name: "The calculated price meets the target", test: () => a.price == null && marginOf(suggested, cost) < s.margin.target - 0.6 && "The calculated price is below the target margin." },
      { name: "The price is still valid", test: () => until < today() && "The price has already ended." }] });
    if (held.length) throw new Problem(`The QA agent held this price back. ${held[0]}`, 409, { held: true });
    await c.q("update quotes set status='superseded' where load_id=$1 and status in ('ready','sent')", [l.id]);
    const [{ v }] = await c.q("select coalesce(max(version),0)+1 v from quotes where load_id=$1", [l.id]), ref = await c.ref("quote");
    const breakdown = { legs, extras, manual: a.manual_cost ? a.manual_source : null, suggested_inr: suggested };
    const [q] = await c.q("insert into quotes(ref, load_id, version, quantity, unit, total, currency, fx, total_inr, cost_inr, margin_pct, breakdown, valid_until, created_by, reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id",
      [ref, l.id, v, quantity, l.unit, r2(price / fx), a.currency, fx, price, cost, margin, JSON.stringify(breakdown), until, c.user.id, c.reason]);
    await c.log("quote.created", "quote", q.id, `Quote ${ref} made: ${cash(r2(price / fx), a.currency)} for ${qty(quantity, l.unit)}`, { loadId: l.id, reason: c.reason });
    return { id: q.id, ref, total: r2(price / fx), currency: a.currency, valid_until: until };
  },
});
export function quoteText(o: { contact: string; enquiry: string; cargo: string; route: string; quantity: string; total: string; until: string; by: string; company: string }) {
  return `Hello ${o.contact},\n\nThank you for ${o.enquiry}. Our price is below.\n\nCargo: ${o.cargo}\nQuantity: ${o.quantity}\nRoute: ${o.route}\nPrice: ${o.total}, for the full quantity\nValid until: ${o.until}\n\nTo book, please reply with your written acceptance, the shipper's name and the cargo details.\n\n${o.by}\n${o.company}`;
}
command({
  name: "quote.send", title: "Send a quote", permission: "price.quote",
  schema: z.object({ id, vendor_ids: z.array(id).min(1, "Choose at least one vendor.").max(200), special: z.array(z.object({ vendor_id: id, total: money.refine((n) => n > 0, "The price must be more than zero.") })).default([]) }),
  async run(c, a) {
    const q0 = await c.one("select load_id from quotes where id=$1", [a.id]), l = await c.load(q0.load_id, true), q = await c.one("select * from quotes where id=$1 for update", [a.id]);
    if (!["ready", "sent"].includes(q.status)) throw new Problem("This quote has been replaced or has ended. Use the latest one.", 409);
    if (q.valid_until < today()) throw new Problem("This quote has expired. Make a new one.", 409);
    if (!["enquiry", "quoted"].includes(l.stage)) throw new Problem(`This load is already ${l.stage}.`, 409);
    const min = await c.rule("min_margin");
    for (const s of a.special) {
      if (!a.vendor_ids.includes(s.vendor_id)) continue;
      if (Math.abs(s.total - q.total) < 0.01) continue;
      const [v] = await c.q("select name from vendors where id=$1", [s.vendor_id]);
      await c.check("vendor_price", true, `${v?.name} would get a different price from the others.`);
      await c.check("min_margin", marginOf(s.total * q.fx, q.cost_inr) < (min.params.percent ?? 0), `The price for ${v?.name} is below the company's minimum margin.`);
    }
    await c.enforce(l.id);
    const co = (await settings(c.q)).company, [r] = await c.q("select o.name o, d.name d, ct.name t from loads l left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id left join cargo_types ct on ct.id=l.cargo_type_id where l.id=$1", [l.id]), outbox: number[] = [];
    for (const vid of new Set(a.vendor_ids)) {
      const [e] = await c.q("select e.*, v.name vendor, v.contact, v.email, v.phone, m.channel, m.sender_address, m.id mid from enquiries e join vendors v on v.id=e.vendor_id left join messages m on m.id=e.message_id where e.load_id=$1 and e.vendor_id=$2 and e.status not in ('withdrawn','lost') order by e.id desc limit 1", [l.id, vid]);
      if (!e) throw new Problem("One of these vendors has no open enquiry on this load.");
      const total = a.special.find((s) => s.vendor_id === vid)?.total ?? q.total, special = Math.abs(total - q.total) >= 0.01;
      const msg = await writeOut(c, { channel: e.channel ?? "email", to: e.sender_address || e.email || e.phone, name: e.vendor, subject: `Quote ${q.ref} for ${e.ref}`, vendor_id: vid, load_id: l.id, enquiry_id: e.id, reply_to: e.mid, purpose: "quote",
        // The vendor sees their own enquiry number and nothing that hints at others.
        body: quoteText({ contact: e.contact || e.vendor, enquiry: `your enquiry ${e.ref}`, cargo: shortCargo(e.cargo_text) || r.t || "As described", quantity: qty(q.quantity, q.unit), route: `${r.o ?? e.origin_text} to ${r.d ?? e.dest_text}`, total: cash(total, q.currency), until: new Date(q.valid_until + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), by: c.user.name, company: co.name }) });
      await c.q("insert into quote_recipients(quote_id, vendor_id, enquiry_id, total, total_inr, special_reason, message_id, sent_at) values ($1,$2,$3,$4,$5,$6,$7,now()) on conflict (quote_id, vendor_id) do update set total=excluded.total, total_inr=excluded.total_inr, special_reason=excluded.special_reason, message_id=excluded.message_id, sent_at=now(), response='waiting'", [q.id, vid, e.id, total, r2(total * q.fx), special ? c.reason || "Approved" : "", msg]);
      await c.q("update enquiries set status='quoted', updated_at=now() where load_id=$1 and vendor_id=$2 and status in ('new','matched','quoted')", [l.id, vid]);
      if (e.mid) { await c.q("update messages set answered_at=coalesce(answered_at,now()) where id=$1", [e.mid]); await closeAlert(c, `reply:${e.mid}`, "Quoted"); }
      if (special) await c.q("update loads set preferred_vendor_id=$2 where id=$1", [l.id, vid]);
      outbox.push(msg);
    }
    await c.q("update quotes set status='sent' where id=$1", [q.id]);
    await c.q("update loads set stage='quoted', updated_at=now() where id=$1 and stage='enquiry'", [l.id]);
    await c.log("quote.sent", "quote", q.id, `Quote ${q.ref} issued to ${outbox.length} vendor${outbox.length > 1 ? "s" : ""}${a.special.length ? ", one with a different price" : ", same price for each"}`, { loadId: l.id, reason: c.reason });
    return { outbox, sent: outbox.length };
  },
  after: sendAll,
});
command({
  name: "quote.response", title: "Record a vendor's answer", permission: ["price.quote", "booking.confirm"], schema: z.object({ recipient_id: id, response: z.enum(["accepted", "declined", "negotiating"]), note: text(500).default(""), counter_price: optNum }),
  async run(c, a) {
    const r = await c.one("select r.*, q.load_id, q.ref, q.currency, v.name vendor from quote_recipients r join quotes q on q.id=r.quote_id join vendors v on v.id=r.vendor_id where r.id=$1 for update of r", [a.recipient_id]);
    const l = await c.load(r.load_id, true);
    if (!["quoted", "enquiry"].includes(l.stage)) throw new Problem(`This load is already ${l.stage}.`, 409);
    await c.q("update quote_recipients set response=$2, response_note=$3, counter_price=$4, responded_at=now() where id=$1", [a.recipient_id, a.response, a.note, a.counter_price]);
    await c.log("quote.answered", "quote", r.quote_id, `${r.vendor} ${a.response === "negotiating" ? `asked for a better price${a.counter_price ? `: ${cash(r2(a.counter_price), r.currency)}` : ""}` : a.response + " the price"}`, { loadId: r.load_id, reason: a.note });
  },
});

/* ---------------------------------- Booking ---------------------------------- */
const list = z.array(text(40)).max(500).default([]);
export async function creditUsed(q: Q, vendorId: number): Promise<number> {
  // Until the main invoice is made, the whole price counts, less any advance already received.
  const [r] = await q(`select coalesce((select sum(i.total-i.credited-i.paid) from invoices i where i.vendor_id=$1 and i.status='open' and (i.kind<>'advance' or exists (select 1 from invoices f where f.load_id=i.load_id and f.kind='freight' and f.status<>'cancelled'))),0) + coalesce((select sum(b.price_inr - coalesce((select sum(i.paid) from invoices i where i.load_id=l.id and i.kind='advance' and i.status<>'cancelled'),0)) from bookings b join loads l on l.id=b.load_id where b.vendor_id=$1 and b.status='active' and l.stage in ('booked','planned','moving','delivered') and not exists (select 1 from invoices i where i.load_id=l.id and i.kind='freight' and i.status<>'cancelled')),0) used`, [vendorId]);
  return r2(r.used);
}
command({
  name: "booking.create", title: "Confirm a booking", permission: "booking.confirm",
  schema: z.object({ load_id: id, vendor_id: id, client_name: text(160).default(""), shipper_name: text(160).default(""), acceptance: text(4000).default(""), payment_basis: z.enum(["credit", "advance"]).default("credit"), containers: list, chassis: list, cargo_numbers: list }),
  async run(c, a) {
    // Bookings are confirmed one at a time, so two at the same moment can't both miss the credit limit or the same cargo numbers.
    await c.q("select pg_advisory_xact_lock(74120)");
    const l = await c.load(a.load_id, true);
    if (l.parent_id) throw new Problem("Book the whole load, not a batch.");
    if (!["quoted", "booked"].includes(l.stage)) throw new Problem(l.stage === "enquiry" ? "Send a quote before booking." : `This load is already ${l.stage}.`, 409);
    const r = await c.one("select r.*, q.valid_until, q.quantity qty, q.unit qunit, q.id qid, q.ref qref from quote_recipients r join quotes q on q.id=r.quote_id where q.load_id=$1 and r.vendor_id=$2 and q.status in ('sent','accepted','expired') order by q.version desc limit 1", [a.load_id, a.vendor_id], "This vendor has not been sent the latest quote.");
    const v = await c.one("select * from vendors where id=$1 for update", [a.vendor_id]);
    if (v.status !== "active") throw new Problem(`${v.name} is not an active vendor.`, 409);
    const [held] = await c.q("select b.*, v.name vendor from bookings b join vendors v on v.id=b.vendor_id where b.load_id=$1 and b.status='active'", [a.load_id]);
    if (held?.vendor_id === a.vendor_id) throw new Problem("This vendor already holds the booking.", 409);
    await c.check("first_firm", !!held, `${held?.vendor} booked this load first.`);
    await c.check("written_acceptance", a.acceptance.trim().length < 5, "There is no written acceptance from the vendor.");
    await c.check("shipper_details", !a.shipper_name, "The shipper's name is missing.");
    await c.check("quote_expired", r.valid_until < today(), `Quote ${r.qref} expired on ${r.valid_until}.`);
    await c.check("quantity_unconfirmed", l.qty_confirmed == null && l.qty_min !== l.qty_max, "Vendors gave different quantities and the real one is not confirmed.");
    await c.check("quantity_unconfirmed", l.qty_confirmed != null && (r.qunit !== l.unit || Math.abs(r.qty - l.qty_confirmed) > 1e-6), `The quote was for ${qty(r.qty, r.qunit)}, but the confirmed quantity is ${qty(l.qty_confirmed ?? 0, l.unit)}.`);
    const [{ n: openMatches }] = await c.q("select count(*) n from matches m left join enquiries e on e.id=m.enquiry_id where m.status='open' and (m.load_id=$1 or e.load_id=$1)", [a.load_id]);
    await c.check("open_match", openMatches > 0, "It is not settled whether another enquiry is the same load.");
    if (a.payment_basis === "credit") {
      const used = await creditUsed(c.q, a.vendor_id), over = used + r.total_inr - v.credit_limit;
      await c.check("credit_limit", over > 0, `${v.name} would be ${inr(over)} over its agreed credit.`);
    }
    // The client's name was hidden until now, so this is the first real chance to spot the same cargo under another load.
    const ids = [...a.containers, ...a.chassis, ...a.cargo_numbers].map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, "")).filter((x) => x.length >= 4);
    const twins = await c.q(`select distinct l.ref from bookings b join loads l on l.id=b.load_id where b.status='active' and l.id<>$1 and l.stage not in ('closed','cancelled') and (
      ($2::jsonb <> '[]'::jsonb and exists (select 1 from jsonb_array_elements_text(b.identifiers->'all') x where $2::jsonb ? x)) or ($3<>'' and lower(b.shipper_name)=lower($3) and l.cargo_type_id is not distinct from $4 and l.dest_id is not distinct from $5 and l.origin_id is not distinct from $6 and l.created_at>now()-interval '45 days')) limit 5`, [a.load_id, JSON.stringify(ids), a.shipper_name, l.cargo_type_id, l.dest_id, l.origin_id]);
    await c.check("same_identifiers", twins.length > 0, `The same shipper or cargo numbers are already on ${twins.map((t) => t.ref).join(", ")}.`);
    await c.enforce(a.load_id);
    if (held) {
      const [{ n }] = await c.q("select count(*) n from legs where load_id=$1 and status in ('released','moving','held','done')", [a.load_id]);
      if (n) throw new Problem("Cargo has already moved for the first booking.", 409);
      const [{ p }] = await c.q("select coalesce(sum(paid),0) p from invoices where load_id=$1 and status<>'cancelled'", [a.load_id]);
      if (p > 0) throw new Problem(`${held.vendor} has already paid towards this load. Ask accounts to settle that first.`, 409);
      await c.q("update invoices set status='cancelled' where load_id=$1", [a.load_id]);
      await c.q("update bookings set status='cancelled' where id=$1", [held.id]);
    }
    let client: number | null = null;
    if (a.client_name) client = (await c.q("insert into clients(name) values ($1) on conflict (name) do update set name=excluded.name returning id", [a.client_name]))[0].id;
    const pct = (await c.rule("advance_paid")).params.percent ?? 30, advance = a.payment_basis === "advance" ? r2((r.total_inr * pct) / 100) : 0, ref = await c.ref("booking");
    const [b] = await c.q("insert into bookings(ref, load_id, vendor_id, quote_id, client_id, shipper_name, identifiers, acceptance, payment_basis, advance_required, price_inr, override_reason, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id",
      [ref, a.load_id, a.vendor_id, r.qid, client, a.shipper_name, JSON.stringify({ containers: a.containers, chassis: a.chassis, cargo: a.cargo_numbers, all: ids }), a.acceptance, a.payment_basis, advance, r.total_inr, c.reason, c.user.id]);
    if (advance) await c.q("insert into invoices(ref, load_id, vendor_id, kind, lines, subtotal, total, due_on, created_by) values ($1,$2,$3,'advance',$4,$5,$5,$6,$7)", [await c.ref("invoice"), a.load_id, a.vendor_id, JSON.stringify([{ text: `Advance of ${pct}% for ${ref}`, amount: advance }]), advance, today(2), c.user.id]);
    await c.q("update quotes set status='superseded' where load_id=$1 and id<>$2 and status in ('ready','sent','accepted')", [a.load_id, r.qid]);
    await c.q("update quotes set status='accepted' where id=$1", [r.qid]);
    await c.q("update quote_recipients set response='accepted', responded_at=coalesce(responded_at,now()) where id=$1", [r.id]);
    await c.q("update enquiries set status=case when vendor_id=$2 then 'won' else 'lost' end, updated_at=now() where load_id=$1 and status<>'withdrawn'", [a.load_id, a.vendor_id]);
    await c.q("update loads set stage='booked', vendor_id=$2, client_id=$3, price=$4, booked_at=now(), qty_confirmed=coalesce(qty_confirmed, case when qty_min=qty_max then qty_max end), updated_at=now() where id=$1", [a.load_id, a.vendor_id, client, r.total_inr]);
    await c.log("booking.created", "booking", b.id, `${v.name} booked ${l.ref} at ${inr(r.total_inr)}`, { loadId: a.load_id, reason: c.reason });
    return { id: b.id, ref, advance };
  },
});
command({
  name: "load.prefer_vendor", title: "Prefer a vendor", permission: "price.prefer_vendor", schema: z.object({ load_id: id, vendor_id: id, why: text(300).min(3, "Say why you prefer this vendor.") }),
  async run(c, a) { const l = await c.load(a.load_id, true); const v = await c.one("select name from vendors where id=$1", [a.vendor_id]); await c.q("update loads set preferred_vendor_id=$2, updated_at=now() where id=$1", [l.id, a.vendor_id]); await c.log("load.preferred", "load", l.id, `${v.name} preferred for ${l.ref}`, { loadId: l.id, reason: a.why }); },
});
