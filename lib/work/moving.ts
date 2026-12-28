import { z } from "zod";
import { canSeeLoad, command, Ctx, id, inr, MODES, money, optDay, optId, optNum, Problem, r2, text, today, when, type User } from "../core";
import { query, type Q, type Row } from "../db";
import { CANNOT_MIX, EVENT_TYPES } from "../catalog";
import { km, type Pt } from "../geo";
import { readUpdate, type PartnerUpdate } from "../ai/reader";
import { checkedList, linkRun, ruleWork, TEAM, type AgentKey } from "../ai/team";
import { closeAlert, sendAll, writeOut } from "./enquiries";
import { holdRange, qty } from "../words";

/* ---------------------------------- Partners ---------------------------------- */
export async function partnerProblems(q: Q, partnerId: number): Promise<{ stop: string[]; checks: string[] }> {
  const [p] = await q("select * from partners where id=$1", [partnerId]);
  return judgePartner(p, await q("select kind, expires_on from partner_documents where partner_id=$1", [partnerId]));
}
export function judgePartner(p: Row, docs: Row[]): { stop: string[]; checks: string[] } {
  const stop: string[] = [];
  if (p.status !== "active") stop.push(`${p.name} is not an active partner.`);
  for (const kind of ["Transport licence", "Insurance"]) {
    // A paper without an end date never expires, so it counts as the latest.
    const latest = docs.filter((d) => d.kind.trim().toLowerCase() === kind.toLowerCase()).sort((a, b) => String(b.expires_on ?? "9999").localeCompare(String(a.expires_on ?? "9999")))[0];
    if (!latest) stop.push(`${p.name} has no ${kind.toLowerCase()} on file.`);
    else if (latest.expires_on && latest.expires_on < today()) stop.push(`${p.name}'s ${kind.toLowerCase()} expired on ${latest.expires_on}.`);
  }
  const missing = [["contact", "contact check"], ["history", "history check"]].filter(([k]) => !p.checks?.[k]).map(([, n]) => n);
  return { stop, checks: missing.length ? [`${p.name} still needs: ${missing.join(", ")}.`] : [] };
}
command({
  name: "partner.save", title: "Save a partner", permission: "partner.manage",
  schema: z.object({ id: optId, name: text(120).min(2), kinds: z.array(z.enum(MODES)).min(1, "Choose at least one way they carry cargo."), contact: text(120).default(""), email: z.union([z.literal(""), z.string().email("Use a full email address.")]).default(""), phone: text(40).default(""), city: text(80).default(""), tracking: z.enum(["gps", "phone", "whatsapp", "ship", "email"]).default("whatsapp"), status: z.enum(["active", "paused", "blocked"]).default("active"), checks: z.object({ contact: z.boolean().default(false), history: z.boolean().default(false) }).default({ contact: false, history: false }), notes: text(2000).default("") }),
  async run(c, a) {
    const v = [a.name, JSON.stringify(a.kinds), a.contact, a.email.toLowerCase(), a.phone, a.city, a.tracking, a.status, JSON.stringify(a.checks), a.notes];
    const [r] = a.id ? await c.q("update partners set name=$1, kinds=$2, contact=$3, email=$4, phone=$5, city=$6, tracking=$7, status=$8, checks=$9, notes=$10 where id=$11 returning id", [...v, a.id]) : await c.q("insert into partners(name,kinds,contact,email,phone,city,tracking,status,checks,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id", v);
    if (!r) throw new Problem("That partner no longer exists.", 404);
    await c.log("partner.saved", "partner", r.id, `${a.id ? "Updated" : "Added"} partner ${a.name}${a.status !== "active" ? ` (${a.status})` : ""}`); return r;
  },
});
command({
  name: "partner.paper", title: "Record a partner paper", permission: "partner.manage", schema: z.object({ partner_id: id, kind: text(80).min(3), number: text(80).min(1, "Add the number on the paper."), expires_on: optDay }),
  async run(c, a) { const p = await c.one("select name from partners where id=$1", [a.partner_id]); const [d] = await c.q("insert into partner_documents(partner_id, kind, number, expires_on) values ($1,$2,$3,$4) returning id", [a.partner_id, a.kind, a.number, a.expires_on]); if (!a.expires_on || a.expires_on > today(30)) await closeAlert(c, `paper:${a.partner_id}:${a.kind}`, "A new paper was recorded"); if (a.expires_on && a.expires_on < today()) c.warnings.push("This paper has already expired, so it does not count."); await c.log("partner.paper", "partner", a.partner_id, `${p.name}: ${a.kind} recorded${a.expires_on ? `, valid to ${a.expires_on}` : ""}`); return d; },
});

/* ---------------------------------- Ships, trains and trucks with space ---------------------------------- */
export interface Stop { location_id: number; eta: string; etd: string; cutoff?: string }
export function clash(a: string[], b: string[]): string | null { for (const [x, y, why] of CANNOT_MIX) if ((a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x))) return why; return null; }
/** Judge every sailing for one load: does it fit, when would it arrive, and what is good or bad about it. */
export interface Sailings { vs: Row[]; locs: Map<number, Row>; types: Map<number, Row> }
/** Everything the comparison needs, read once, so that many loads can be compared without asking again. */
export async function sailings(q: Q, only?: number): Promise<Sailings> {
  const vs = await q(`select v.*, p.name partner, coalesce((select jsonb_agg(jsonb_build_object('load_id',a.load_id,'ref',x.ref,'t',a.weight_t,'cbm',a.volume_cbm,'status',a.status,'tags',coalesce(ct.tags,'[]'::jsonb),'type',ct.name)) from allocations a join loads x on x.id=a.load_id left join cargo_types ct on ct.id=x.cargo_type_id where a.voyage_id=v.id and a.status<>'released'),'[]'::jsonb) aboard
    from voyages v left join partners p on p.id=v.partner_id where v.status='open' ${only ? "and v.id=$1" : ""} order by v.id`, only ? [only] : []);
  return { vs, locs: new Map((await q("select id, name, lat, lon from locations")).map((x) => [x.id, x])), types: new Map((await q("select id, tags from cargo_types")).map((x) => [x.id, x])) };
}
const spaceCost = (v: Row, t: number) => { const cost = r2(Math.max(t * v.cost_per_t, v.min_cost)), alone = Math.max(cost * 1.28, v.min_cost * 1.6); return { cost, saving: r2(Math.max(0, alone - cost)) }; };
export async function voyageChoices(q: Q, l: Row, only?: number, known?: Sailings): Promise<Row[]> {
  const { vs, locs, types } = known ?? (await sailings(q, only)), tags: string[] = types.get(l.cargo_type_id)?.tags ?? [];
  const o = locs.get(l.origin_id), d = locs.get(l.dest_id); if (!o || !d) return [];
  const needT = l.weight_t, needV = l.volume_cbm ?? 0, out: Row[] = [];
  for (const v of vs) {
    const stops = v.stops as Stop[], P = (s: Stop) => locs.get(s.location_id)!;
    // Reachable by road or rail before and after: within 1,600 km inland and in the same country as the start.
    const reach = (a: Row, b: Row) => (a.id === b.id ? 0 : km([a.lat, a.lon] as Pt, [b.lat, b.lon] as Pt));
    let best: { i: number; j: number; gap: number } | null = null;
    for (let i = 0; i < stops.length - 1; i++) for (let j = i + 1; j < stops.length; j++) {
      const g1 = reach(o, P(stops[i])), g2 = reach(P(stops[j]), d); if (g1 > 1700 || g2 > 1700) continue;
      // Loading somewhere further from the goal than the start makes no sense.
      if (km([P(stops[j]).lat, P(stops[j]).lon], [d.lat, d.lon]) >= km([o.lat, o.lon], [d.lat, d.lon])) continue;
      const gap = g1 + g2; if (!best || gap < best.gap) best = { i, j, gap };
    }
    if (!best) continue;
    const from = stops[best.i], to = stops[best.j], cutoff = from.cutoff ?? from.etd, aboard = (v.aboard as Row[]).filter((x) => x.load_id !== l.id);
    const freeT = r2(v.capacity_t - v.committed_t - aboard.reduce((s, x) => s + x.t, 0)), freeV = r2(v.capacity_cbm - v.committed_cbm - aboard.reduce((s, x) => s + x.cbm, 0));
    const inland = reach(o, P(from)), readyAtPort = l.ready_on ? new Date(+new Date(l.ready_on + "T06:00:00Z") + (inland / 450) * 864e5) : null;
    const stop: string[] = [], good: string[] = [], care: string[] = [];
    if (+new Date(cutoff) < Date.now()) stop.push("Loading has already closed");
    if (needT == null) care.push("The weight of this load is not known yet");
    else if (needT > freeT) stop.push(`Needs ${needT} t, only ${freeT} t free`); else good.push(`${freeT} t free, needs ${needT} t`);
    if (needV > freeV) stop.push(`Needs ${needV} m³, only ${freeV} m³ free`);
    const refused = tags.filter((t) => (v.tags_refused as string[]).includes(t)); if (refused.length) stop.push(`Does not take ${refused.join(" or ")} cargo`);
    for (const x of aboard) { const why = clash(tags, x.tags); if (why) { stop.push(`${why} (load ${x.ref} is aboard)`); break; } }
    if (readyAtPort && +readyAtPort > +new Date(cutoff)) stop.push(`Cargo reaches ${P(from).name} after the cut-off`); else if (readyAtPort) good.push(`Reaches ${P(from).name} ${((n) => (n > 1 ? `${n} days` : n ? "1 day" : "less than a day"))(Math.floor((+new Date(cutoff) - +readyAtPort) / 864e5))} before the cut-off`);
    const arrives = new Date(+new Date(to.eta) + (reach(P(to), d) / 450) * 864e5);
    if (l.deliver_by) { if (arrives.toISOString().slice(0, 10) > l.deliver_by) care.push(`Arrives after the ${l.deliver_by} deadline`); else good.push("Arrives before the deadline"); }
    if (v.on_time_pct >= 92) good.push(`On time ${v.on_time_pct}% of the time`); else if (v.on_time_pct < 85) care.push(`On time only ${v.on_time_pct}% of the time`);
    const { cost, saving } = spaceCost(v, needT ?? 0);
    if (aboard.length) good.push(`Shares with ${aboard.length} other load${aboard.length > 1 ? "s" : ""} of yours`);
    out.push({ voyage_id: v.id, name: v.name, mode: v.mode, partner: v.partner, partner_id: v.partner_id, from_id: from.location_id, to_id: to.location_id, from: P(from).name, to: P(to).name, cutoff, departs: from.etd, arrives_port: to.eta, arrives: arrives.toISOString(), free_t: freeT, free_cbm: freeV, on_time_pct: v.on_time_pct, cost, saving, stop, good, care, fits: !stop.length, inland_km: Math.round(best.gap), aboard: aboard.map((x) => ({ ref: x.ref, load_id: x.load_id, t: x.t, type: x.type, status: x.status })) });
  }
  const fit = out.filter((x) => x.fits), cheapest = Math.min(...fit.map((x) => x.cost)), first = Math.min(...fit.map((x) => +new Date(x.arrives)));
  for (const x of out) {
    x.price_note = !x.fits ? "" : x.cost <= cheapest * 1.001 ? "Lowest cost" : `${Math.round((x.cost / cheapest - 1) * 100)}% above the lowest`;
    // One order that weighs everything: cost first, then each day later and each point of lateness cost a little.
    x.rank = x.fits ? x.cost / (cheapest || 1) + ((+new Date(x.arrives) - first) / 864e5) * 0.02 + (100 - x.on_time_pct) * 0.006 + x.care.length * 0.08 + x.inland_km / 20000 : 99;
  }
  return out.sort((a, b) => a.rank - b.rank);
}
/** The same choices, after the QA agent has checked each one. Screens use this. */
export const checkedVoyages = async (q: Q, l: Row, userId: number, only?: number, known?: Sailings) => checkedList("planning", `Compared ships, trains and trucks for ${l.ref}`, await voyageChoices(q, l, only, known), [
  { name: "It serves the route in order", test: (v) => (!v.from_id || !v.to_id || v.from_id === v.to_id) && `${v.name} does not serve this route.` },
  { name: "It leaves before it arrives", test: (v) => +new Date(v.arrives_port) <= +new Date(v.departs) && `${v.name} would arrive before it leaves.` },
  { name: "The cost is worked out", test: (v) => !(v.cost > 0) && l.weight_t != null && `No cost could be worked out for ${v.name}.` },
  { name: "The space is really free", test: (v) => v.fits && l.weight_t != null && l.weight_t > v.free_t && `${v.name} has less space than it says.` }], { load_id: l.id, user_id: userId });
command({
  name: "space.propose", title: "Use shared space", permission: "plan.edit", schema: z.object({ load_id: id, voyage_id: id }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (!["enquiry", "quoted", "booked", "planned"].includes(l.stage)) throw new Problem(`This load is already ${l.stage}.`, 409);
    if (l.weight_t == null) throw new Problem("Add the weight of the load first.");
    if ((await c.q("select 1 from loads where parent_id=$1 and stage<>'cancelled' limit 1", [l.id])).length) throw new Problem("This load is split. Choose space for each batch instead.", 409);
    await c.q("select id from voyages where id=$1 for update", [a.voyage_id]);
    const [other] = await c.q("select v.name, v.id from allocations a join voyages v on v.id=a.voyage_id where a.load_id=$1 and a.status<>'released' and v.mode=(select mode from voyages where id=$2)", [l.id, a.voyage_id]);
    if (other) throw new Problem(`This load already has space on ${other.name}.${other.id === a.voyage_id ? "" : " Give that back first."}`, 409);
    const v = (await voyageChoices(c.q, l, a.voyage_id))[0];
    if (!v) throw new Problem("This sailing does not serve the load's route, or it has closed.", 409);
    const spacey = v.stop.filter((s: string) => s.startsWith("Needs")), late = v.stop.filter((s: string) => /cut-off|closed/.test(s)), fit = v.stop.filter((s: string) => !spacey.includes(s) && !late.includes(s));
    await c.check("space_left", spacey.length > 0, `${v.name}: ${spacey.join(". ")}.`);
    await c.check("cargo_fit", fit.length > 0, `${v.name}: ${fit.join(". ")}.`);
    await c.check("port_cutoff", late.length > 0, `${v.name}: ${late.join(". ")}.`);
    await c.enforce(l.id);
    const held = await ruleWork(c.q, { agent: "planning", task: `Put ${l.ref} on ${v.name}`, load_id: l.id, user_id: c.user.id, checks: [
      { name: "It serves the route in order", test: () => !v.from_id || !v.to_id || v.from_id === v.to_id ? `${v.name} does not serve this route.` : null },
      { name: "It leaves before it arrives", test: () => +new Date(v.arrives_port) <= +new Date(v.departs) && "The arrival is before the departure." },
      { name: "The cost is worked out", test: () => !(v.cost > 0) && "No cost could be worked out." },
      { name: "The weight still fits", test: () => l.weight_t > v.free_t && !spacey.length && `${v.name} no longer fits this load.` }] });
    if (held.length) throw new Problem(`The QA agent held this plan back. ${held[0]}`, 409, { held: true });
    const rule = await c.rule("space_approval"), direct = rule.mode === "off" || rule.mode === "warn" || c.can("plan.approve");
    const [x] = await c.q("insert into allocations(voyage_id, load_id, weight_t, volume_cbm, status, cost_inr, saving_inr, reasons, proposed_by, approved_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id",
      [a.voyage_id, a.load_id, l.weight_t, l.volume_cbm ?? 0, direct ? "approved" : "proposed", v.cost, v.saving, JSON.stringify({ good: v.good, care: v.care, from_id: v.from_id, to_id: v.to_id }), c.user.id, direct ? c.user.id : null]);
    await c.log("space.proposed", "voyage", a.voyage_id, `${l.ref}: ${l.weight_t} t ${direct ? "placed" : "proposed"} on ${v.name}`, { loadId: l.id, reason: c.reason });
    if (direct && ["booked", "planned"].includes(l.stage)) await placeLeg(c, x.id);
    return { id: x.id, status: direct ? "approved" : "proposed" };
  },
});
/** Numbers the legs that stay 1, 2, 3 in order. Removed legs go out of the way, to 1001 and up. With `room`, that number is left free for a new leg. */
async function renumber(c: { q: Q }, loadId: number, room = 0) {
  const rows = await c.q("select id, status from legs where load_id=$1 order by seq", [loadId]), stay = rows.filter((x) => x.status !== "cancelled"), gone = rows.filter((x) => x.status === "cancelled");
  await c.q("update legs set seq=seq+100000 where load_id=$1", [loadId]);
  await c.q("update legs g set seq=n.s from (select unnest($2::int[]) id, unnest($3::int[]) s) n where g.id=n.id and g.load_id=$1", [loadId, [...stay, ...gone].map((x) => x.id), [...stay.map((_, i) => (room && i + 1 >= room ? i + 2 : i + 1)), ...gone.map((_, i) => 1001 + i)]]);
}
/** The order number for a new leg: just before the leg that starts where it ends, otherwise last. */
async function seqFor(c: { q: Q }, loadId: number, toId: number): Promise<number> {
  await renumber(c, loadId);
  const [next] = await c.q("select seq from legs where load_id=$1 and status='planned' and from_id=$2 order by seq limit 1", [loadId, toId]);
  if (!next) return (await c.q("select coalesce(max(seq),0)+1 s from legs where load_id=$1 and status<>'cancelled'", [loadId]))[0].s;
  await renumber(c, loadId, next.seq); return next.seq;
}
/** Space approved before the load was booked becomes a leg as soon as the journey is planned. */
async function placeSpace(c: Ctx, loadId: number) { for (const x of await c.q("select id from allocations where load_id=$1 and status='approved' and leg_id is null order by id", [loadId])) await placeLeg(c, x.id); }
/** Space held on a ship, train or truck follows the load when its weight or volume changes. */
export async function refitSpace(c: Ctx, l: Row) {
  for (const a of await c.q("select a.*, g.status leg_status from allocations a left join legs g on g.id=a.leg_id where a.load_id=$1 and a.status<>'released' and (g.status is null or g.status<>'done')", [l.id])) {
    const t = l.weight_t ?? a.weight_t, cbm = l.volume_cbm ?? 0; if (t === a.weight_t && cbm === a.volume_cbm) continue;
    const v = await c.one("select * from voyages where id=$1 for update", [a.voyage_id]), [o] = await c.q("select coalesce(sum(weight_t),0) t, coalesce(sum(volume_cbm),0) v from allocations where voyage_id=$1 and status<>'released' and id<>$2", [a.voyage_id, a.id]);
    const freeT = r2(v.capacity_t - v.committed_t - o.t), freeV = r2(v.capacity_cbm - v.committed_cbm - o.v), { cost, saving } = spaceCost(v, t);
    await c.check("space_left", t > freeT || cbm > freeV, `${v.name} has room for ${freeT} t and ${freeV} m³, but ${l.ref} would now need ${t} t and ${cbm} m³. Give the space back first, or split the load.`);
    await c.q("update allocations set weight_t=$2, volume_cbm=$3, cost_inr=$4, saving_inr=$5 where id=$1", [a.id, t, cbm, cost, saving]);
    if (a.leg_id) await c.q("update legs set quantity=$2, agreed_cost=case when agreed_cost=$3 then $4 else agreed_cost end where id=$1 and status='planned'", [a.leg_id, t, a.cost_inr, cost]);
  }
  await c.enforce(l.id);
}
async function placeLeg(c: Ctx, allocationId: number) {
  const a = await c.one("select a.*, v.stops, v.mode, v.partner_id, v.name from allocations a join voyages v on v.id=a.voyage_id where a.id=$1", [allocationId]);
  if (a.leg_id) return;
  const from = (a.stops as Stop[]).find((s) => s.location_id === a.reasons.from_id), to = (a.stops as Stop[]).find((s) => s.location_id === a.reasons.to_id);
  if (!from || !to) throw new Problem(`${a.name} no longer calls where this load gets on or off. Give the space back and choose again.`, 409);
  const [old] = await c.q("select * from legs where load_id=$1 and mode=$2 and status='planned' and voyage_id is null order by (from_id=$3 and to_id=$4) desc, seq limit 1", [a.load_id, a.mode, from.location_id, to.location_id]);
  let legId: number;
  if (old) { await c.q("update legs set voyage_id=$2, partner_id=$3, from_id=$4, to_id=$5, planned_start=$6, planned_end=$7, eta=$7, agreed_cost=$8, quantity=$9 where id=$1", [old.id, a.voyage_id, a.partner_id, from.location_id, to.location_id, from.etd, to.eta, a.cost_inr, a.weight_t]); legId = old.id; }
  else {
    const s = await seqFor(c, a.load_id, to.location_id);
    legId = (await c.q("insert into legs(load_id, seq, mode, partner_id, voyage_id, from_id, to_id, planned_start, planned_end, eta, agreed_cost, quantity, update_every_hours) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,24) returning id", [a.load_id, s, a.mode, a.partner_id, a.voyage_id, from.location_id, to.location_id, from.etd, to.eta, a.cost_inr, a.weight_t]))[0].id;
  }
  await c.q("update allocations set leg_id=$2 where id=$1", [allocationId, legId]);
  await c.q("update loads set stage='planned', updated_at=now() where id=$1 and stage='booked'", [a.load_id]);
}
command({
  name: "space.decide", title: "Decide on shared space", permission: "plan.approve", schema: z.object({ id, approve: z.boolean(), why: text(300).default("") }),
  async run(c, a) {
    const x = await c.one("select a.*, l.ref, l.stage, v.name from allocations a join loads l on l.id=a.load_id join voyages v on v.id=a.voyage_id where a.id=$1 for update of a, v", [a.id]);
    x.stage = (await c.load(x.load_id, true)).stage;
    if (x.status !== "proposed") throw new Problem("Someone has already decided this one.", 409);
    await c.q("update allocations set status=$2, approved_by=$3 where id=$1", [a.id, a.approve ? "approved" : "released", c.user.id]);
    if (a.approve && ["booked", "planned"].includes(x.stage)) await placeLeg(c, a.id);
    await c.log("space.decided", "voyage", x.voyage_id, `${x.ref} on ${x.name}: ${a.approve ? "approved" : "refused"}`, { loadId: x.load_id, reason: a.why });
  },
});
command({
  name: "space.release", title: "Give space back", permission: ["plan.edit", "plan.approve"], schema: z.object({ id, why: text(300).min(3, "Say why.") }),
  async run(c, a) {
    const x = await c.one("select a.*, l.ref, v.name, g.status leg_status from allocations a join loads l on l.id=a.load_id join voyages v on v.id=a.voyage_id left join legs g on g.id=a.leg_id where a.id=$1 for update of a", [a.id]);
    await c.load(x.load_id, true);
    if (x.status === "released") throw new Problem("This space was already given back.", 409);
    if (x.leg_status && x.leg_status !== "planned") throw new Problem("The cargo is already moving on it.", 409);
    await c.q("update allocations set status='released' where id=$1", [a.id]); if (x.leg_id) { await c.q("update legs set status='cancelled', voyage_id=null where id=$1", [x.leg_id]); await renumber(c, x.load_id); await deliverIfDone(c, x.load_id); }
    await c.log("space.released", "voyage", x.voyage_id, `${x.ref} taken off ${x.name}`, { loadId: x.load_id, reason: a.why });
  },
});
const stopSchema = z.object({ location_id: id, eta: z.string().datetime({ offset: true }), etd: z.string().datetime({ offset: true }), cutoff: z.string().datetime({ offset: true }).optional() });
command({
  name: "voyage.save", title: "Save a sailing", permission: "plan.edit",
  schema: z.object({ id: optId, name: text(120).min(2), mode: z.enum(["sea", "rail", "road", "air"]), partner_id: optId, imo: z.union([z.literal(""), z.string().regex(/^\d{7}$/, "An IMO number has 7 digits.")]).default(""), mmsi: z.union([z.literal(""), z.string().regex(/^\d{9}$/, "An MMSI number has 9 digits.")]).default(""), stops: z.array(stopSchema).min(2, "Add at least two stops.").max(20), capacity_t: z.coerce.number().positive(), capacity_cbm: z.coerce.number().positive(), committed_t: money.default(0), committed_cbm: money.default(0), cost_per_t: optNum, min_cost: optNum, tags_refused: z.array(text(20)).default([]), on_time_pct: z.coerce.number().min(0).max(100).default(90), status: z.enum(["open", "closed"]).default("open") }),
  async run(c, a) {
    for (let i = 0; i < a.stops.length; i++) { const s = a.stops[i], p = a.stops[i - 1]; if (+new Date(s.etd) < +new Date(s.eta)) throw new Problem(`Stop ${i + 1} leaves before it arrives.`); if (p && +new Date(s.eta) <= +new Date(p.etd)) throw new Problem(`Stop ${i + 1} arrives before stop ${i} has left.`); if (p && p.location_id === s.location_id) throw new Problem("Two stops in a row are the same place."); }
    if (a.committed_t > a.capacity_t || a.committed_cbm > a.capacity_cbm) throw new Problem("More space is taken than it has.");
    // Someone who can't see costs may still change a sailing; its cost then stays as it was.
    const old = a.id ? await c.one("select * from voyages where id=$1 for update", [a.id], "That sailing no longer exists.") : null, rate = a.cost_per_t ?? old?.cost_per_t, least = a.min_cost ?? old?.min_cost ?? 0;
    if (!(rate > 0)) throw new Problem("Enter the cost for each tonne.");
    if (a.partner_id) await c.one("select id from partners where id=$1", [a.partner_id], "That partner no longer exists.");
    const v = [a.name, a.mode, a.partner_id, a.imo, a.mmsi, JSON.stringify(a.stops), a.capacity_t, a.capacity_cbm, a.committed_t, a.committed_cbm, rate, least, JSON.stringify(a.tags_refused), a.on_time_pct, a.status];
    if (a.id) {
      const [{ t, v: vol }] = await c.q("select coalesce(sum(weight_t),0) t, coalesce(sum(volume_cbm),0) v from allocations where voyage_id=$1 and status<>'released'", [a.id]);
      if (a.committed_t + t > a.capacity_t || a.committed_cbm + vol > a.capacity_cbm) throw new Problem("Your own loads already use more than that. Move a load off first.", 409);
      const at = new Map(a.stops.map((s, i) => [s.location_id, i]));
      for (const x of await c.q("select l.ref, a.reasons from allocations a join loads l on l.id=a.load_id where a.voyage_id=$1 and a.status<>'released'", [a.id])) { const i = at.get(x.reasons.from_id), j = at.get(x.reasons.to_id); if (i == null || j == null || j <= i) throw new Problem(`${x.ref} gets on or off at a stop you removed or moved. Give its space back first.`, 409); }
      const r = await c.q("update voyages set name=$1, mode=$2, partner_id=$3, imo=$4, mmsi=$5, stops=$6, capacity_t=$7, capacity_cbm=$8, committed_t=$9, committed_cbm=$10, cost_per_t=$11, min_cost=$12, tags_refused=$13, on_time_pct=$14, status=$15 where id=$16 returning id", [...v, a.id]); if (!r[0]) throw new Problem("That sailing no longer exists.", 404);
      for (const s of a.stops) { await c.q("update legs set eta=$3, planned_end=case when status='planned' then $3 else planned_end end where voyage_id=$1 and to_id=$2 and status in ('planned','released','moving')", [a.id, s.location_id, s.eta]); await c.q("update legs set planned_start=$3 where voyage_id=$1 and from_id=$2 and status='planned'", [a.id, s.location_id, s.etd]); }
      await c.log("voyage.saved", "voyage", a.id, `Updated ${a.name}`); return { id: a.id };
    }
    const [r] = await c.q("insert into voyages(name,mode,partner_id,imo,mmsi,stops,capacity_t,capacity_cbm,committed_t,committed_cbm,cost_per_t,min_cost,tags_refused,on_time_pct,status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id", v);
    await c.log("voyage.saved", "voyage", r.id, `Added ${a.name}`); return r;
  },
});

/* ---------------------------------- Legs ---------------------------------- */
/** One of the company's own vehicles, when it can carry this load. */
async function ownVehicle(c: Ctx, vehicleId: number, l: Row): Promise<Row> {
  if (!(await c.setting<Row>("features", {})).fleet) throw new Problem("Own vehicles are switched off. An administrator can switch them on in Settings.", 409);
  const v = await c.one("select * from vehicles where id=$1 for update", [vehicleId], "That vehicle no longer exists.");
  if (v.status === "in workshop") throw new Problem(`${v.number} is in the workshop.`, 409);
  if (v.capacity_t > 0 && l.weight_t > v.capacity_t) throw new Problem(`${v.number} carries ${v.capacity_t} t, but this load weighs ${l.weight_t} t.`, 409);
  return v;
}
const freeVehicle = async (c: Ctx, g: Row) => { if (g.vehicle_id) await c.q("update vehicles set status='free' where id=$1 and status='on trip'", [g.vehicle_id]); };
/** A new carrier must pass the same checks on the way as at the start. */
async function carrierChecks(c: Ctx, partnerId: number) { const p = await partnerProblems(c.q, partnerId); await c.check("partner_papers", p.stop.length > 0, p.stop.join(" ")); await c.check("partner_checks", p.checks.length > 0, p.checks.join(" ")); }
command({
  name: "leg.save", title: "Plan a leg", permission: "plan.edit",
  schema: z.object({ id: optId, load_id: id, mode: z.enum(MODES), partner_id: optId, vehicle_id: optId, from_id: id, to_id: id, planned_start: when, planned_end: when, agreed_cost: optNum, vehicle_no: text(40).default(""), driver_name: text(80).default(""), driver_phone: text(40).default(""), update_every_hours: z.coerce.number().min(1).max(168).default(12) }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (!["booked", "planned", "moving"].includes(l.stage)) throw new Problem("Book the load before planning how it moves.", 409);
    const [{ n: kids }] = await c.q("select count(*) n from loads where parent_id=$1 and stage<>'cancelled'", [l.id]); if (kids) throw new Problem("This load is split. Plan each batch instead.", 409);
    if (a.from_id === a.to_id) throw new Problem("A leg needs two different places.");
    if (a.planned_start && a.planned_end && a.planned_end <= a.planned_start) throw new Problem("The leg ends before it starts.");
    if (a.partner_id) { const p = await c.one("select * from partners where id=$1", [a.partner_id]); if (p.status !== "active") throw new Problem(`${p.name} is ${p.status}.`, 409); if (!(p.kinds as string[]).includes(a.mode)) throw new Problem(`${p.name} does not carry cargo by ${a.mode}.`); }
    let own: Row | null = null;
    if (a.vehicle_id) {
      if (a.partner_id) throw new Problem("Choose a partner or one of your own vehicles, not both."); if (a.mode !== "road") throw new Problem("Your own vehicles travel by road.");
      own = await ownVehicle(c, a.vehicle_id, l); a.vehicle_no = own.number; a.driver_name ||= own.driver_name;
    }
    let g: Row | undefined;
    if (a.id) {
      g = await c.one("select * from legs where id=$1 and load_id=$2 for update", [a.id, l.id]);
      if (["done", "cancelled"].includes(g.status)) throw new Problem("This leg is finished.", 409);
      if (g.voyage_id && ((g.partner_id && a.partner_id !== g.partner_id) || a.mode !== g.mode || a.from_id !== g.from_id || a.to_id !== g.to_id)) throw new Problem("This leg is tied to a sailing. Give the space back first.", 409);
      if (g.status !== "planned" && a.from_id !== g.from_id) throw new Problem("Cargo has already left the start of this leg.", 409);
    }
    // Someone who can't see costs may still plan; the agreed cost is then left as it was.
    const cost = a.agreed_cost ?? g?.agreed_cost ?? (await expectedCost(c.q, l, a.mode, a.from_id, a.to_id, a.partner_id));
    if (g) {
      if (g.status !== "planned" && (g.vehicle_id ?? null) !== (a.vehicle_id ?? null)) throw new Problem("The cargo is already moving. Use \"Hand over to another carrier\" instead.", 409);
      const changedPartner = g.partner_id !== a.partner_id && g.status !== "planned";
      if (changedPartner && !c.reason.trim()) throw new Problem("Changing the partner while cargo is moving needs a reason.", 428, { needsReason: true, canOverride: true, breaches: [{ name: "Partner changed on the way", detail: "Say why the partner is changing." }] });
      if (changedPartner && a.partner_id) { await carrierChecks(c, a.partner_id); await c.enforce(l.id); }
      await c.q("update legs set mode=$2, partner_id=$3, from_id=$4, to_id=$5, planned_start=$6, planned_end=$7, eta=case when status='planned' or $7::timestamptz is distinct from planned_end then $7 else eta end, agreed_cost=$8, vehicle_no=$9, driver_name=$10, driver_phone=$11, update_every_hours=$12, vehicle_id=$13 where id=$1", [g.id, a.mode, a.partner_id, a.from_id, a.to_id, a.planned_start, a.planned_end, cost, a.vehicle_no, a.driver_name, a.driver_phone, a.update_every_hours, a.vehicle_id]);
      await c.log("leg.updated", "leg", g.id, `${l.ref}: leg ${g.seq} updated${changedPartner ? ", new partner" : ""}`, { loadId: l.id, reason: c.reason }); return { id: g.id };
    }
    const s = await seqFor(c, l.id, a.to_id);
    const [r] = await c.q("insert into legs(load_id, seq, mode, partner_id, from_id, to_id, planned_start, planned_end, eta, agreed_cost, vehicle_no, driver_name, driver_phone, update_every_hours, quantity, vehicle_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11,$12,$13,$14,$15) returning id", [l.id, s, a.mode, a.partner_id, a.from_id, a.to_id, a.planned_start, a.planned_end, cost, a.vehicle_no, a.driver_name, a.driver_phone, a.update_every_hours, l.weight_t, a.vehicle_id]);
    await c.q("update loads set stage='planned', updated_at=now() where id=$1 and stage='booked'", [l.id]);
    await c.log("leg.planned", "leg", r.id, `${l.ref}: leg ${s} planned by ${a.mode}`, { loadId: l.id }); if (l.stage !== "moving") await placeSpace(c, l.id); return r;
  },
});
async function expectedCost(q: Q, l: Row, mode: string, from: number, to: number, partner: number | null): Promise<number> {
  const [quote] = await q("select breakdown from quotes where load_id=$1 and status='accepted' order by version desc limit 1", [l.parent_id ?? l.id]);
  const g = quote?.breakdown?.legs?.find((x: Row) => x.mode === mode && x.from_id === from && x.to_id === to && (!partner || x.partner_id === partner));
  if (!g) return 0;
  if (!l.parent_id) return g.cost;
  const [p] = await q("select coalesce(qty_confirmed, qty_max) n from loads where id=$1", [l.parent_id]); return p?.n ? r2((g.cost * l.qty_confirmed) / p.n) : g.cost;
}
command({
  name: "plan.from_quote", title: "Plan from the quote", permission: "plan.edit", schema: z.object({ load_id: id }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (!["booked", "planned"].includes(l.stage)) throw new Problem("Book the load before planning how it moves.", 409);
    const [{ n, kids }] = await c.q("select (select count(*) from legs where load_id=$1 and status<>'cancelled' and (voyage_id is null or status<>'planned')) n, (select count(*) from loads where parent_id=$1 and stage<>'cancelled') kids", [l.id]);
    if (kids) throw new Problem("This load is split. Plan each batch instead.", 409);
    if (n) throw new Problem("This load already has legs. Change them one by one.", 409);
    const q = await c.one("select breakdown from quotes where load_id=$1 and status='accepted' order by version desc limit 1", [l.parent_id ?? l.id], "There is no accepted quote to plan from.");
    const legs = q.breakdown?.legs ?? []; if (!legs.length) throw new Problem("This quote was priced by hand, so add the legs yourself.", 409);
    const bad = await ruleWork(c.q, { agent: "planning", task: `Planned ${l.ref} from its quote`, load_id: l.id, user_id: c.user.id, checks: [
      { name: "The route is complete", test: () => (legs[0].from_id !== l.origin_id || legs.at(-1).to_id !== l.dest_id || legs.some((x: Row, i: number) => i > 0 && legs[i - 1].to_id !== x.from_id)) && "The legs of the quote do not join up from start to destination." },
      { name: "Every leg takes a real amount of time", test: () => legs.some((x: Row) => !(x.days > 0)) && "A leg of the quote has no travel time." }] });
    if (bad.length) throw new Problem(`The QA agent held this plan back. ${bad[0]} Add the legs yourself.`, 409, { held: true });
    let t = Math.max(Date.now() + 864e5, l.ready_on ? +new Date(l.ready_on + "T03:30:00Z") : 0), s = 0;
    // Space already booked on a ship, train or truck takes the place of the quote's leg of the same kind.
    const held = await c.q("select * from legs where load_id=$1 and status='planned' and voyage_id is not null order by seq", [l.id]);
    // They keep their place out of the way until the quote's legs are numbered from 1.
    await renumber(c, l.id); await c.q("update legs set seq=seq+500 where load_id=$1 and status='planned'", [l.id]);
    for (const g of legs) {
      const have = held.findIndex((x) => x.mode === g.mode); if (have >= 0) { const [x] = held.splice(have, 1); await c.q("update legs set seq=$2 where id=$1", [x.id, ++s]); t = +new Date(x.planned_end) + 36e5 * 12; continue; }
      const end = t + g.days * 864e5; await c.q("insert into legs(load_id, seq, mode, partner_id, from_id, to_id, planned_start, planned_end, eta, agreed_cost, quantity, update_every_hours) values ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11)", [l.id, ++s, g.mode, g.partner_id, g.from_id, g.to_id, new Date(t), new Date(end), await expectedCost(c.q, l, g.mode, g.from_id, g.to_id, g.partner_id), l.weight_t, g.mode === "sea" ? 24 : 12]); t = end + 36e5 * 12;
    }
    await renumber(c, l.id);
    await c.q("update loads set stage='planned', updated_at=now() where id=$1", [l.id]);
    await c.log("load.planned", "load", l.id, `${l.ref}: planned ${legs.length} leg${legs.length > 1 ? "s" : ""} from the quote`, { loadId: l.id });
    if (l.deliver_by && new Date(t).toISOString().slice(0, 10) > l.deliver_by) c.warnings.push(`This plan arrives after the ${l.deliver_by} deadline.`);
    return { legs: legs.length };
  },
});
command({
  name: "leg.remove", title: "Remove a leg", permission: "plan.edit", schema: z.object({ id }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.id]); const l = await c.load(load_id, true); const g = await c.one("select * from legs where id=$1 for update", [a.id]);
    if (g.status !== "planned") throw new Problem("Only a leg that has not started can be removed.", 409);
    await c.q("update allocations set status='released' where leg_id=$1 and status<>'released'", [a.id]); await c.q("update legs set status='cancelled' where id=$1", [a.id]); await renumber(c, l.id); await deliverIfDone(c, l.id);
    await c.log("leg.removed", "leg", a.id, `${l.ref}: leg ${g.seq} removed`, { loadId: l.id });
  },
});
export async function dispatchProblems(c: Ctx, g: Row, l: Row) {
  const docs = await c.q("select * from load_documents where load_id=$1 and phase='dispatch'", [l.id]), checks = await c.q("select * from load_checks where load_id=$1 and phase='dispatch' and not done", [l.id]);
  const bad = (legal: boolean) => docs.filter((d) => d.legal === legal && (d.status !== "verified" || (d.expires_on && d.expires_on < today()))).map((d) => d.kind + (d.expires_on && d.expires_on < today() ? " (expired)" : ""));
  const legal = bad(true), own = bad(false);
  await c.check("legal_papers", legal.length > 0, `Not verified yet: ${legal.join(", ")}.`);
  await c.check("company_papers", own.length > 0, `Company papers not verified: ${own.join(", ")}.`);
  await c.check("cargo_checks", checks.length > 0, `Checks not done: ${checks.map((x) => x.name.toLowerCase()).join(", ")}.`);
  if (g.vehicle_id) { const v = await ownVehicle(c, g.vehicle_id, l); if (v.status !== "free") throw new Problem(`${v.number} is still on another trip.`, 409); }
  else if (!g.partner_id) throw new Problem("Choose a partner for this leg first.");
  else await carrierChecks(c, g.partner_id);
  const root = l.parent_id ?? l.id, [b] = await c.q("select * from bookings where load_id=$1 and status='active'", [root]);
  if (b?.payment_basis === "advance") { const [i] = await c.q("select coalesce(sum(paid),0) p from invoices where load_id=$1 and kind='advance' and status<>'cancelled'", [root]); await c.check("advance_paid", i.p < b.advance_required, `The advance of ${inr(b.advance_required)} has not been received. ${inr(i.p)} has.`); }
  if (g.voyage_id) { const v = await c.one("select stops from voyages where id=$1", [g.voyage_id]), s = (v.stops as Stop[]).find((x) => x.location_id === g.from_id); await c.check("port_cutoff", !!s && +new Date(s.cutoff ?? s.etd) < Date.now(), "The cut-off for this sailing has passed."); }
}
command({
  name: "leg.release", title: "Release to move", permission: "dispatch.release", schema: z.object({ id, vehicle_no: text(40).default(""), driver_name: text(80).default(""), driver_phone: text(40).default("") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.id]); const l = await c.load(load_id, true); const g = await c.one("select * from legs where id=$1 for update", [a.id]);
    if (g.status !== "planned") throw new Problem("This leg has already been released.", 409);
    if (!["planned", "moving"].includes(l.stage)) throw new Problem(`This load is ${l.stage}.`, 409);
    const [prev] = await c.q("select seq from legs where load_id=$1 and seq<$2 and status not in ('done','cancelled') order by seq desc limit 1", [l.id, g.seq]);
    if (prev) throw new Problem(`Leg ${prev.seq} is not finished yet.`, 409);
    const [before] = await c.q("select g.outcome, g.from_id, o.name from legs g join locations o on o.id=g.from_id where g.load_id=$1 and g.seq<$2 and g.status<>'cancelled' order by g.seq desc limit 1", [g.load_id, g.seq]);
    if (before?.outcome === "returned" && before.from_id !== g.from_id) throw new Problem(`The cargo came back to ${before.name}. Add a leg from there first.`, 409);
    if (g.voyage_id) { const [x] = await c.q("select status from allocations where leg_id=$1 and status<>'released'", [a.id]); if (x?.status === "proposed") throw new Problem("The shared space has not been approved yet.", 409); }
    await dispatchProblems(c, g, l); await c.enforce(l.id);
    if (g.planned_start && +new Date(g.planned_start) - Date.now() > 36 * 36e5) c.warnings.push(`This leg was planned to leave ${Math.round((+new Date(g.planned_start) - Date.now()) / 864e5)} days from now. Check with the partner that the cargo has really left.`);
    await c.q("update legs set status='moving', actual_start=now(), last_update_at=now(), eta=greatest(eta, now()+(coalesce(planned_end,now()+interval '1 day')-coalesce(planned_start,now()))), vehicle_no=coalesce(nullif($2,''),vehicle_no), driver_name=coalesce(nullif($3,''),driver_name), driver_phone=coalesce(nullif($4,''),driver_phone) where id=$1", [a.id, a.vehicle_no, a.driver_name, a.driver_phone]);
    if (g.vehicle_id) await c.q("update vehicles set status='on trip' where id=$1", [g.vehicle_id]);
    const [o] = await c.q("select name, lat, lon from locations where id=$1", [g.from_id]);
    await c.q("update legs set lat=$2, lon=$3 where id=$1", [a.id, o.lat, o.lon]);
    await c.q("insert into tracking_events(load_id, leg_id, type, place, lat, lon, source, note, created_by) values ($1,$2,'departed',$3,$4,$5,'person','Released to move',$6)", [l.id, a.id, o.name, o.lat, o.lon, c.user.id]);
    await c.q("update loads set stage='moving', updated_at=now() where id=$1", [l.id]); await bumpParent(c, l);
    await c.log("leg.released", "leg", a.id, `${l.ref}: leg ${g.seq} released from ${o.name}`, { loadId: l.id, reason: c.reason });
  },
});
/** Asks for the proof of delivery, unless it is already on the load. */
async function askProof(c: Ctx, loadId: number) { const [d] = await c.q("select count(*) n, count(*) filter (where status not in ('received','verified')) missing from load_documents where load_id=$1 and phase='delivery'", [loadId]); c.warnings.push(+d.n && !+d.missing ? "Delivered. The proof of delivery is already on the load." : "Delivered. Add the signed proof of delivery so accounts can invoice."); }
/** When no leg is left to run and the last one ended at the destination, the load has arrived. */
export async function deliverIfDone(c: Ctx, loadId: number) {
  const l = await c.load(loadId); if (l.stage !== "moving") return;
  const [{ open, last }] = await c.q("select (select count(*) from legs where load_id=$1 and status not in ('done','cancelled')) open, (select to_id from legs where load_id=$1 and status='done' and outcome<>'returned' order by seq desc limit 1) last", [loadId]);
  if (open || !last || last !== l.dest_id) return;
  const left = await c.q("select name from load_checks where load_id=$1 and phase='delivery' and not done", [loadId]);
  await c.check("cargo_checks", left.length > 0, `Checks at delivery not done: ${left.map((x) => x.name.toLowerCase()).join(", ")}.`); await c.enforce(loadId);
  await c.q("update loads set stage='delivered', delivered_at=now(), delivery_result=case when delivery_result='' then 'complete' else delivery_result end, delivered_qty=coalesce(qty_confirmed,qty_max), updated_at=now() where id=$1", [loadId]); await bumpParent(c, l);
  await c.log("load.delivered", "load", loadId, `${l.ref}: delivered, no legs left to run`, { loadId }); await askProof(c, l.id);
}
export async function bumpParent(c: { q: Q }, l: Row) {
  if (!l.parent_id) return;
  // Batches that arrive at the same moment take turns here, so the last one sees all the others.
  await c.q("select 1 from loads where id=$1 for update", [l.parent_id]);
  const [k] = await c.q("select count(*) n, count(*) filter (where stage in ('delivered','invoiced','closed')) d, count(*) filter (where stage='moving') m from loads where parent_id=$1 and stage<>'cancelled'", [l.parent_id]);
  if (k.n && k.d === k.n) await c.q("update loads set stage='delivered', delivered_at=now(), updated_at=now() where id=$1 and stage in ('planned','moving')", [l.parent_id]); else if (k.m || k.d) await c.q("update loads set stage='moving', updated_at=now() where id=$1 and stage='planned'", [l.parent_id]);
}
const BAD = ["customs_hold", "port_wait", "border_wait", "breakdown", "damage", "delay"];
const LABEL = Object.fromEntries(EVENT_TYPES);
export async function recordEvent(c: { q: Q; user: User }, a: { leg_id: number; type: string; place?: string | null; lat?: number | null; lon?: number | null; eta?: Date | string | null; temperature?: number | null; note?: string; source: string; message_id?: number | null; at?: Date | null }) {
  const [g] = await c.q("select g.*, l.ref, l.branch_id, l.cargo_type_id, l.answers->>'temperature' hold, l.id lid from legs g join loads l on l.id=g.load_id where g.id=$1 for update of g", [a.leg_id]);
  if (!g) throw new Problem("That leg no longer exists.", 404);
  if (["done", "cancelled", "planned"].includes(g.status)) throw new Problem(g.status === "planned" ? "Release this leg before adding updates." : "This leg is finished.", 409);
  const [p] = a.place ? await c.q("select * from locations where lower(name)=lower($1) or aliases ? lower($1) limit 1", [a.place]) : [];
  const lat = a.lat ?? p?.lat ?? null, lon = a.lon ?? p?.lon ?? null, at = a.at ?? new Date();
  await c.q("insert into tracking_events(load_id, leg_id, type, at, place, lat, lon, temperature, source, note, message_id, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [g.load_id, g.id, a.type, at, p?.name ?? a.place ?? "", lat, lon, a.temperature ?? null, a.source, a.note ?? "", a.message_id ?? null, c.user.id || null]);
  const eta = a.eta ? new Date(a.eta) : null, status = ["customs_hold", "breakdown"].includes(a.type) ? "held" : ["customs_cleared", "position", "departed", "arrived"].includes(a.type) ? "moving" : g.status;
  await c.q("update legs set last_update_at=greatest(coalesce(last_update_at,$2),$2), lat=coalesce($3,lat), lon=coalesce($4,lon), position_source=case when $3::numeric is null then position_source else $5 end, eta=coalesce($6,eta), status=$7 where id=$1", [g.id, at, lat, lon, a.source, eta && !isNaN(+eta) ? eta : null, status]);
  await closeAlert(c, `silent:${g.id}`, "The partner sent an update");
  if (BAD.includes(a.type)) await raise(c.q, { again: true, dedupe: `${a.type}:${g.id}`, area: a.type === "damage" ? "cargo" : a.type === "delay" || a.type === "breakdown" ? "movement" : "port", severity: a.type === "damage" ? "critical" : a.type === "delay" ? "warning" : "serious", title: `${g.ref}: ${LABEL[a.type].toLowerCase()}${p || a.place ? ` at ${p?.name ?? a.place}` : ""}`, detail: a.note ?? "", suggestion: a.type === "damage" ? "Ask for photos, hold the delivery papers and open a claim." : a.type === "breakdown" ? "Ask the partner for a replacement vehicle, or change the partner." : a.type === "delay" ? "Check whether the next leg still connects, then tell the vendor." : "Find out what is missing and how long the wait costs.", load_id: g.load_id, leg_id: g.id, partner_id: g.partner_id, branch_id: g.branch_id });
  if (a.type === "customs_cleared") await closeAlert(c, `customs_hold:${g.id}`, "Customs cleared");
  if (a.temperature != null && g.cargo_type_id) {
    const [kind] = await c.q("select temp_min, temp_max from cargo_types where id=$1", [g.cargo_type_id]), t = holdRange(g.hold, kind?.temp_min ?? null, kind?.temp_max ?? null);
    if (t.temp_min != null && t.temp_max != null && (a.temperature < t.temp_min || a.temperature > t.temp_max)) await raise(c.q, { again: true, dedupe: `temp:${g.id}`, area: "cargo", severity: "critical", title: `${g.ref}: ${a.temperature}°C is outside ${t.temp_min} to ${t.temp_max}°C`, detail: a.note ?? "", suggestion: "Call the driver now and check the cooling unit.", load_id: g.load_id, leg_id: g.id, partner_id: g.partner_id, branch_id: g.branch_id });
  }
  return g;
}
const GRAVE = ["info", "warning", "serious", "critical"];
const ALERT_AGENT: Record<string, AgentKey> = { enquiry: "intake", movement: "tracking", cargo: "tracking", port: "tracking", partner: "partner", money: "finance", claim: "finance" };
export async function raise(q: Q, a: { dedupe: string; area: string; severity: string; title: string; detail?: string; suggestion?: string; load_id?: number | null; leg_id?: number | null; partner_id?: number | null; message_id?: number | null; voyage_id?: number | null; branch_id?: number | null; raised_by?: string; again?: boolean }): Promise<number | null> {
  const by = a.raised_by ?? ALERT_AGENT[a.area] ?? "tracking", agent = by in TEAM ? (by as AgentKey) : null;
  const [r] = await q("insert into alerts(dedupe, area, severity, title, detail, suggestion, load_id, leg_id, partner_id, message_id, voyage_id, branch_id, raised_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (dedupe) where status<>'resolved' do nothing returning id", [a.dedupe, a.area, a.severity, a.title, a.detail ?? "", a.suggestion ?? "", a.load_id ?? null, a.leg_id ?? null, a.partner_id ?? null, a.message_id ?? null, a.voyage_id ?? null, a.branch_id ?? null, agent ? TEAM[agent].name : by]);
  // The same trouble reported again keeps one alert, with the newest facts on it. It only ever becomes more serious, never less.
  const [old] = !r && a.again ? await q("select * from alerts where dedupe=$1 and status<>'resolved' for update", [a.dedupe]) : [];
  if ((r || old) && agent) {
    // The QA agent checks the warning against the record it is about. A warning that fails is withdrawn before anyone sees it.
    const [l] = a.load_id ? await q("select ref, stage from loads where id=$1", [a.load_id]) : [], named = /\bLD-\d+(?:-\d+)?/.exec(a.title)?.[0];
    const bad = await ruleWork(q, { agent, task: ["money", "claim"].includes(a.area) ? "Warned about money" : `Warned: ${a.title}`, load_id: a.load_id, message_id: a.message_id, checks: [
      { name: "It is about the right load", test: () => !!named && !!l && named !== l.ref && `The warning names ${named}, but belongs to ${l.ref}.` },
      { name: "The load is still open", test: () => !!l && ["closed", "lost", "cancelled"].includes(l.stage) && a.area !== "money" && a.area !== "claim" && `${l.ref} is already ${l.stage}.` },
      { name: "It is complete", test: () => (!a.title.trim() || /undefined|NaN|null/.test(`${a.title} ${a.detail ?? ""}`)) && "A detail is missing from the warning." },
      { name: "It says what to do", test: () => !a.suggestion?.trim() && "The warning gives no next step." }] });
    if (old) {
      // When the QA agent holds the new wording back, the alert keeps its earlier words.
      if (!bad.length) await q("update alerts set title=$2, detail=case when $3<>'' then $3 else detail end, suggestion=$4, severity=$5, last_seen_at=now(), times_seen=times_seen+1, run_id=$6 where id=$1", [old.id, a.title, a.detail ?? "", a.suggestion ?? "", GRAVE.indexOf(a.severity) > GRAVE.indexOf(old.severity) ? a.severity : old.severity, bad.run]);
      return old.id;
    }
    if (bad.length) { await q("delete from alerts where id=$1", [r.id]); return null; }
    await q("update alerts set run_id=$2 where id=$1", [r.id, bad.run]);
  }
  return r?.id ?? null;
}
const TYPES = EVENT_TYPES.map((e) => e[0]).filter((t) => t !== "delivered") as [string, ...string[]];
command({
  name: "track.add", title: "Add an update", permission: "track.update", schema: z.object({ leg_id: id, type: z.enum(TYPES), place: text(120).default(""), lat: z.coerce.number().min(-90).max(90).nullish(), lon: z.coerce.number().min(-180).max(180).nullish(), eta: when, temperature: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().min(-100).max(100).nullable()), note: text(1000).default("") }),
  async run(c, a) { const { load_id } = await c.one("select load_id from legs where id=$1", [a.leg_id]); const l = await c.load(load_id, true); await recordEvent(c, { ...a, source: "person" }); if (a.place && a.lat == null && !(await c.q("select 1 from locations where lower(name)=lower($1) or aliases ? lower($1) limit 1", [a.place])).length) c.warnings.push(`Saved, but ${a.place} is not in the list of places, so the map can't show it. An administrator can add it in Settings.`); await c.log("track.update", "leg", a.leg_id, `${l.ref}: ${LABEL[a.type].toLowerCase()}${a.place ? ` at ${a.place}` : ""}`, { loadId: l.id }); },
});
command({
  name: "track.read", title: "Read a partner's message", permission: "track.update", schema: z.object({ leg_id: id, body: text(4000).min(3, "Paste the message."), message_id: optId }),
  async prepare(a, u) {
    if (a.message_id) await new Ctx(query, u).message(a.message_id);
    // The tracking agent may have read this message when it arrived. The same words on the same day are not read twice.
    const [m] = a.message_id ? await query("select extraction->'ahead'->'update' early from messages where id=$1", [a.message_id]) : [];
    return m?.early?.on === today() && m.early.text === a.body.trim() ? (m.early.read as PartnerUpdate) : readUpdate(a.body, today(), { message_id: a.message_id, user_id: u.id });
  },
  async run(c, a, u: PartnerUpdate) {
    if (a.message_id) await c.message(a.message_id, true);
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.leg_id]); const l = await c.load(load_id, true), type = u.type === "delivered" ? "arrived" : u.type;
    await recordEvent(c, { leg_id: a.leg_id, type, place: u.place, eta: u.eta, temperature: u.temperature, note: a.body.slice(0, 1000), source: "message", message_id: a.message_id }); await linkRun(c.q, u.stamp, { load_id: l.id });
    if (a.message_id) await c.q("update messages set status='closed', purpose='update', load_id=$2, leg_id=$3, answered_at=coalesce(answered_at,now()) where id=$1", [a.message_id, l.id, a.leg_id]), await closeAlert(c, `reply:${a.message_id}`, "Used as a tracking update");
    await c.log("track.read", "leg", a.leg_id, `${l.ref}: update read by ${u.by}: ${LABEL[type].toLowerCase()}`, { loadId: l.id }); return { ...u, type };
  },
});
command({
  name: "leg.finish", title: "Finish a leg", permission: ["track.update", "dispatch.release"],
  schema: z.object({ id, note: text(500).default(""), received_by: text(120).default(""), outcome: z.enum(["complete", "short", "damaged", "returned"]).default("complete"), delivered_qty: optNum }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.id]); const l = await c.load(load_id, true); const g = await c.one("select * from legs where id=$1 for update", [a.id]);
    if (!["moving", "held", "released"].includes(g.status)) throw new Problem(g.status === "planned" ? "This leg has not been released yet." : "This leg is already finished.", 409);
    if (a.outcome !== "complete" && a.note.length < 3) throw new Problem("Say what happened.");
    const total = l.qty_confirmed ?? l.qty_max, back = a.outcome === "returned";
    if (a.outcome === "short") {
      if (a.delivered_qty == null) throw new Problem("Enter how much arrived."); if (a.delivered_qty < 0) throw new Problem("The quantity can't be below zero.");
      if (total != null && a.delivered_qty >= total) throw new Problem(`The whole load is ${qty(total, l.unit)}. A short delivery is less than that.`);
      if (l.delivered_qty != null && a.delivered_qty < l.delivered_qty) throw new Problem(`${qty(l.delivered_qty, l.unit)} was already delivered before. Enter everything that arrived, that part included.`);
    }
    const [d] = await c.q("select * from locations where id=$1", [back ? g.from_id : g.to_id]), [next] = await c.q("select seq from legs where load_id=$1 and id<>$2 and status not in ('done','cancelled') order by seq limit 1", [l.id, a.id]), final = !next;
    // A load that never had a destination ends where its last leg ends.
    if (!back && final && l.dest_id == null) { l.dest_id = d.id; await c.q("update loads set dest_id=$2 where id=$1", [l.id, d.id]); }
    if (!back && final && d.id !== l.dest_id) c.warnings.push(`This was the last planned leg, but it ends in ${d.name}, not at the load's destination.`);
    const delivered = !back && final && d.id === l.dest_id, amount = a.outcome === "short" ? `${qty(a.delivered_qty!, l.unit)}${total != null ? ` of ${qty(total, l.unit)}` : ""} arrived` : a.outcome === "damaged" ? "Arrived damaged" : "";
    if (delivered) { const open = await c.q("select name from load_checks where load_id=$1 and phase='delivery' and not done", [l.id]); await c.check("cargo_checks", open.length > 0, `Checks at delivery not done: ${open.map((x) => x.name.toLowerCase()).join(", ")}.`); await c.enforce(l.id); }
    await c.q("update legs set status='done', outcome=$4, actual_end=now(), last_update_at=now(), lat=$2, lon=$3 where id=$1", [a.id, d.lat, d.lon, a.outcome === "complete" ? "" : a.outcome]); await freeVehicle(c, g);
    await c.q("insert into tracking_events(load_id, leg_id, type, place, lat, lon, source, note, created_by) values ($1,$2,$3,$4,$5,$6,'person',$7,$8)", [l.id, a.id, back ? "note" : delivered ? "delivered" : "arrived", d.name, d.lat, d.lon, [back && "The cargo came back", amount, a.received_by && `Received by ${a.received_by}`, a.note].filter(Boolean).join(". "), c.user.id]);
    await c.q("update alerts set status='resolved', resolution='The leg finished', resolved_at=now() where leg_id=$1 and status<>'resolved' and area in ('movement','port')", [a.id]);
    if (a.outcome === "short" || a.outcome === "damaged") await raise(c.q, { dedupe: `arrival:${a.id}`, area: "cargo", severity: a.outcome === "damaged" ? "critical" : "serious", title: `${l.ref}: ${a.outcome === "damaged" ? "cargo arrived damaged" : `only ${amount}`}, ${d.name}`, detail: a.note, suggestion: "Keep the delivery papers and photos, open a claim, and agree with the vendor what will be invoiced.", load_id: l.id, leg_id: a.id, partner_id: g.partner_id, branch_id: l.branch_id });
    if (delivered) { await c.q("update loads set stage='delivered', delivered_at=now(), delivery_result=$2, delivered_qty=$3, updated_at=now() where id=$1", [l.id, a.outcome, a.outcome === "short" ? a.delivered_qty : total]); await bumpParent(c, l); await askProof(c, l.id); }
    if (back) {
      // The cargo is where this leg started. It waits for a new plan, or for the load to be cancelled.
      await c.q("update loads set stage='planned', updated_at=now() where id=$1 and stage='moving' and not exists (select 1 from legs where load_id=$1 and (status in ('released','moving','held') or (status='done' and outcome<>'returned')))", [l.id]);
      if (l.parent_id) await c.q("select 1 from loads where id=$1 for update", [l.parent_id]);
      if (l.parent_id) await c.q("update loads p set stage='planned', updated_at=now() where id=$1 and stage='moving' and not exists (select 1 from loads k where k.parent_id=p.id and k.stage not in ('booked','planned','cancelled'))", [l.parent_id]);
      c.warnings.push(`The cargo is back in ${d.name}. Add a new leg to send it again, or end the load.`);
    }
    await c.log(delivered ? "load.delivered" : back ? "leg.returned" : "leg.finished", "leg", a.id, `${l.ref}: ${delivered ? "delivered in" : back ? `leg ${g.seq} came back to` : `leg ${g.seq} finished at`} ${d.name}${amount ? `. ${amount}` : ""}`, { loadId: l.id, reason: a.outcome === "complete" ? "" : a.note }); return { delivered, ...(back ? { returned: true } : {}) };
  },
});
command({
  name: "leg.part", title: "Record a part delivery", permission: ["track.update", "dispatch.release"], schema: z.object({ id, quantity: z.coerce.number().positive("Enter how much arrived.").max(1e9), received_by: text(120).default(""), note: text(500).default("") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.id]); const l = await c.load(load_id, true), g = await c.one("select g.*, d.name \"to\", d.lat tlat, d.lon tlon from legs g join locations d on d.id=g.to_id where g.id=$1 for update of g", [a.id]);
    if (!["moving", "held", "released"].includes(g.status)) throw new Problem("This leg is not moving.", 409);
    if (g.to_id !== l.dest_id) throw new Problem("Only the leg that ends at the destination can deliver a part.", 409);
    const total = l.qty_confirmed ?? l.qty_max, so = r2((l.delivered_qty ?? 0) + a.quantity);
    if (total != null && so >= total) throw new Problem(`That would be everything (${qty(total, l.unit)}). Finish the leg instead.`, 409);
    await c.q("update loads set delivered_qty=$2, updated_at=now() where id=$1", [l.id, so]); await c.q("update legs set last_update_at=now() where id=$1", [g.id]);
    const say = `${qty(a.quantity, l.unit)} delivered${total != null ? `, ${qty(so, l.unit)} of ${qty(total, l.unit)} so far` : ""}`;
    await c.q("insert into tracking_events(load_id, leg_id, type, place, lat, lon, source, note, created_by) values ($1,$2,'note',$3,$4,$5,'person',$6,$7)", [l.id, g.id, g.to, g.tlat, g.tlon, [say, a.received_by && `Received by ${a.received_by}`, a.note].filter(Boolean).join(". "), c.user.id]);
    await c.log("load.part_delivered", "leg", g.id, `${l.ref}: ${say}, ${g.to}`, { loadId: l.id }); return { so_far: so, left: total == null ? null : r2(total - so) };
  },
});
command({
  name: "leg.handover", title: "Hand over to another carrier", permission: "plan.edit",
  schema: z.object({ id, partner_id: optId, vehicle_id: optId, at_id: id, old_cost: optNum, new_cost: optNum, vehicle_no: text(40).default(""), driver_name: text(80).default(""), driver_phone: text(40).default(""), eta: when, why: text(300).min(3, "Say why the carrier changes.") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from legs where id=$1", [a.id]); const l = await c.load(load_id, true), g = await c.one("select g.*, p.name partner from legs g left join partners p on p.id=g.partner_id where g.id=$1 for update of g", [a.id]);
    if (!["moving", "held", "released"].includes(g.status)) throw new Problem("Only a leg that is moving can be handed over. Change the partner on the leg instead.", 409);
    if (g.voyage_id) throw new Problem("This leg is on a sailing. Finish it where the cargo comes off, then add a new leg.", 409);
    if (!a.partner_id === !a.vehicle_id) throw new Problem("Choose who carries it from here."); if (a.partner_id && a.partner_id === g.partner_id) throw new Problem(`${g.partner} already carries it. Choose someone else.`);
    if (a.at_id === g.to_id) throw new Problem("The cargo is already at the end of this leg. Finish the leg instead.");
    const at = await c.one("select * from locations where id=$1", [a.at_id]); let who: string, own: Row | null = null;
    if (g.mode === "sea" && at.kind !== "port") throw new Problem(`${at.name} is not a port, so a ship can't hand over there. Choose the port where the cargo is.`);
    if (a.partner_id) { const p = await c.one("select * from partners where id=$1", [a.partner_id]); if (!(p.kinds as string[]).includes(g.mode)) throw new Problem(`${p.name} does not carry cargo by ${g.mode}.`); who = p.name; await carrierChecks(c, p.id); await c.enforce(l.id); }
    else { if (g.mode !== "road") throw new Problem("Your own vehicles travel by road."); own = await ownVehicle(c, a.vehicle_id!, l); if (own.status !== "free") throw new Problem(`${own.number} is still on another trip.`, 409); who = own.number; }
    // Someone who can't see costs may still hand over. The whole agreed cost then stays with the first carrier until the rest is known.
    const old = r2(a.old_cost ?? g.agreed_cost), cost = r2(a.new_cost ?? 0); await freeVehicle(c, g); if (own) await c.q("update vehicles set status='on trip' where id=$1", [own.id]);
    await renumber(c, l.id); const [{ seq }] = await c.q("select seq from legs where id=$1", [g.id]); await renumber(c, l.id, seq + 1);
    await c.q("update legs set status='done', outcome='handed_over', to_id=$2, actual_end=now(), last_update_at=now(), agreed_cost=$3, lat=$4, lon=$5 where id=$1", [g.id, at.id, old, at.lat, at.lon]);
    const [n] = await c.q("insert into legs(load_id, seq, mode, partner_id, vehicle_id, from_id, to_id, planned_start, planned_end, eta, actual_start, last_update_at, status, agreed_cost, vehicle_no, driver_name, driver_phone, update_every_hours, quantity, lat, lon) values ($1,$2,$3,$4,$5,$6,$7,now(),$8,$8,now(),now(),'moving',$9,$10,$11,$12,$13,$14,$15,$16) returning id", [l.id, seq + 1, g.mode, a.partner_id, own?.id ?? null, at.id, g.to_id, a.eta ?? g.eta, cost, own?.number ?? a.vehicle_no, a.driver_name || own?.driver_name || "", a.driver_phone, g.update_every_hours, g.quantity, at.lat, at.lon]);
    await c.q("insert into tracking_events(load_id, leg_id, type, place, lat, lon, source, note, created_by) values ($1,$2,'departed',$3,$4,$5,'person',$6,$7)", [l.id, n.id, at.name, at.lat, at.lon, `Taken over by ${who}. ${a.why}`, c.user.id]);
    await c.q("update alerts set status='resolved', resolution=$2, resolved_at=now() where leg_id=$1 and status<>'resolved' and area in ('movement','port')", [g.id, `Handed over to ${who}`]);
    if (a.old_cost == null || a.new_cost == null) c.warnings.push("Agree with both carriers what each is paid, and enter it on the legs.");
    await c.log("leg.handed_over", "leg", n.id, `${l.ref}: ${g.partner ?? (g.vehicle_no || "the first carrier")} handed over to ${who} at ${at.name}`, { loadId: l.id, reason: a.why }); return { id: n.id, seq: seq + 1 };
  },
});
command({
  name: "partner.ask", title: "Ask a partner for an update", permission: ["track.update", "alert.work"], schema: z.object({ leg_id: id, body: text(2000).default("") }),
  async run(c, a) { const { load_id } = await c.one("select load_id from legs where id=$1", [a.leg_id]); const l = await c.load(load_id); return { outbox: [await askPartner(c, a.leg_id, a.body)], ref: l.ref }; }, after: sendAll,
});
export async function askPartner(c: { q: Q; user: User }, legId: number, body = ""): Promise<number> {
  const [g] = await c.q("select g.*, l.ref, p.name, p.contact, p.phone, p.email, p.tracking, o.name \"from\", d.name \"to\" from legs g join loads l on l.id=g.load_id left join partners p on p.id=g.partner_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id where g.id=$1", [legId]);
  if (!g.partner_id) throw new Problem("This leg has no partner yet.");
  return writeOut(c, { channel: g.tracking === "email" ? "email" : "whatsapp", to: g.tracking === "email" ? g.email : g.driver_phone || g.phone, name: g.name, subject: `Update needed on ${g.ref}`, body: body || `Hello ${g.driver_name || g.contact || g.name}, please send the current place, any problem and the expected arrival for ${g.ref}${g.vehicle_no ? `, ${g.vehicle_no}` : ""}, ${g.from} to ${g.to}.`, partner_id: g.partner_id, load_id: g.load_id, leg_id: legId, purpose: "ask_update" });
}
command({
  name: "vendor.tell", title: "Update the vendor", permission: ["track.update", "inbox.work"], schema: z.object({ load_id: id, body: text(3000).min(5) }),
  async run(c, a) {
    const l = await c.load(a.load_id); if (!l.vendor_id) throw new Problem("No vendor has booked this load yet.");
    const v = await c.one("select * from vendors where id=$1", [l.vendor_id]), [e] = await c.q("select e.id, e.ref, m.channel, m.sender_address from enquiries e left join messages m on m.id=e.message_id where e.load_id=$1 and e.vendor_id=$2 order by e.id desc limit 1", [l.parent_id ?? l.id, l.vendor_id]);
    const m = await writeOut(c, { channel: e?.channel ?? "email", to: e?.sender_address || v.email || v.phone, name: v.name, subject: `Progress on ${e?.ref ?? l.ref}`, body: a.body, vendor_id: v.id, load_id: l.id, enquiry_id: e?.id, purpose: "progress" });
    await c.log("vendor.told", "load", l.id, `Told ${v.name} about progress on ${l.ref}`, { loadId: l.id }); return { outbox: [m] };
  }, after: sendAll,
});

/* ---------------------------------- Alerts ---------------------------------- */
async function alertFor(c: Ctx, alertId: number): Promise<Row> {
  const x = await c.one("select * from alerts where id=$1 for update", [alertId]), [l] = x.load_id ? await c.q("select * from loads where id=$1", [x.load_id]) : [];
  const near = c.can("load.view_all") || !x.branch_id || x.branch_id === c.user.branch_id || (l && canSeeLoad(c.user, l));
  if (x.owner_id !== c.user.id && (!near || (x.area === "money" && !c.can("money.view")))) throw new Problem("That alert doesn't exist, or it belongs to another branch.", 404);
  return x;
}
command({
  name: "alert.take", title: "Take an alert", permission: "alert.work", schema: z.object({ id }),
  async run(c, a) { const x = await alertFor(c, a.id); if (x.status === "resolved") throw new Problem("This alert is already resolved.", 409); if (x.owner_id && x.owner_id !== c.user.id && !c.can("inbox.assign")) throw new Problem("Someone else is already working on this.", 409); await c.q("update alerts set status='working', owner_id=$2 where id=$1", [a.id, c.user.id]); await c.log("alert.taken", "alert", a.id, `Took: ${x.title}`, { loadId: x.load_id }); },
});
command({
  name: "alert.resolve", title: "Resolve an alert", permission: "alert.work", schema: z.object({ id, how: text(500).min(3, "Say what you did.") }),
  async run(c, a) { const x = await alertFor(c, a.id); if (x.status === "resolved") throw new Problem("This alert is already resolved.", 409); await c.q("update alerts set status='resolved', owner_id=coalesce(owner_id,$2), resolution=$3, resolved_at=now() where id=$1", [a.id, c.user.id, a.how]); await c.log("alert.resolved", "alert", a.id, `Resolved: ${x.title}`, { loadId: x.load_id, reason: a.how }); },
});
command({
  name: "alert.raise", title: "Raise an alert", permission: ["track.update", "alert.work"], schema: z.object({ load_id: id, title: text(200).min(4), detail: text(1000).default(""), severity: z.enum(["info", "warning", "serious", "critical"]).default("warning") }),
  async run(c, a) { const l = await c.load(a.load_id); const n = await raise(c.q, { dedupe: `person:${l.id}:${Date.now()}`, area: "movement", severity: a.severity, title: `${l.ref}: ${a.title}`, detail: a.detail, load_id: l.id, branch_id: l.branch_id, raised_by: c.user.name }); await c.log("alert.raised", "alert", n, `Raised: ${a.title}`, { loadId: l.id }); return { id: n }; },
});

/* ---------------------------------- Papers and checks ---------------------------------- */
command({
  name: "paper.record", title: "Record a paper", permission: "docs.add", schema: z.object({ load_id: id, kind: text(100).min(3), number: text(80).default(""), expires_on: optDay, file_id: optId }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (!a.number && !a.file_id) throw new Problem("Add the file or the number on the paper.");
    if (/proof of delivery|signed delivery/i.test(a.kind) && !(await c.q("select 1 from legs g join loads k on k.id=g.load_id where (k.id=$1 or k.parent_id=$1) and g.status in ('moving','held','done') limit 1", [l.id])).length) throw new Problem("The cargo has not left yet, so there can't be a proof of delivery.", 409);
    if (a.file_id) { const [f] = await c.q("select load_id from files where id=$1", [a.file_id]); if (f?.load_id !== l.id) throw new Problem("That file belongs to another load.", 409); }
    await c.q("insert into load_documents(load_id, kind, legal, phase, number, expires_on, status, file_id, updated_by) values ($1,$2,false,'dispatch',$3,$4,'received',$5,$6) on conflict (load_id, kind) do update set number=coalesce(nullif(excluded.number,''),load_documents.number), expires_on=coalesce(excluded.expires_on, case when load_documents.expires_on>=$7 then load_documents.expires_on end), file_id=coalesce(excluded.file_id,load_documents.file_id), status='received', note='', updated_by=$6, updated_at=now()", [l.id, a.kind, a.number, a.expires_on, a.file_id, c.user.id, today()]);
    await c.log("paper.received", "load", l.id, `${l.ref}: ${a.kind} received`, { loadId: l.id });
  },
});
command({
  name: "paper.verify", title: "Verify a paper", permission: "docs.verify", schema: z.object({ id, ok: z.boolean(), note: text(300).default("") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from load_documents where id=$1", [a.id]); const l = await c.load(load_id, true), d = await c.one("select * from load_documents where id=$1 for update", [a.id]);
    if (d.status === "missing") throw new Problem("This paper has not been received yet.", 409);
    if (a.ok && d.expires_on && d.expires_on < today()) throw new Problem("This paper has expired, so it can't be verified.", 409);
    if (!a.ok && a.note.length < 3) throw new Problem("Say what is wrong with it.");
    if (a.ok) { await c.check("second_check", d.legal && d.updated_by === c.user.id, `You added the ${d.kind.toLowerCase()} yourself. A colleague should verify it.`); await c.enforce(l.id); }
    await c.q("update load_documents set status=$2, note=$3, updated_by=$4, updated_at=now() where id=$1", [a.id, a.ok ? "verified" : "rejected", a.note, c.user.id]);
    await c.log(a.ok ? "paper.verified" : "paper.rejected", "load", l.id, `${l.ref}: ${d.kind} ${a.ok ? "verified" : "rejected"}`, { loadId: l.id, reason: a.note });
  },
});
command({
  name: "check.done", title: "Complete a check", permission: ["docs.add", "dispatch.release"], schema: z.object({ id, done: z.boolean().default(true), note: text(500).default("") }),
  async run(c, a) { const k0 = await c.one("select * from load_checks where id=$1", [a.id]); const l = await c.load(k0.load_id, true); await c.q("update load_checks set done=$2, note=$3, done_by=$4, done_at=case when $2 then now() end where id=$1", [a.id, a.done, a.note, c.user.id]); await c.log("check.done", "load", l.id, `${l.ref}: ${k0.name.toLowerCase()} ${a.done ? "done" : "reopened"}`, { loadId: l.id, reason: a.note }); },
});
