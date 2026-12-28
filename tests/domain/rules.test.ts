import { beforeAll, describe, expect, it } from "vitest";
import { RULES } from "../../lib/catalog";
import { ALL_PERMISSIONS } from "../../lib/permissions";
import { FARAH, act, booked, booking, COST, delivered, enquiry, IRA, invoiced, JAY, load, moving, OMAR, one, papers, partner, planned, quoted, query, raw, refused, rule, sailing, say, separate, TARA, TO_DUBAI, type Wanted } from "./help";
import { look as watchOver } from "../../lib/work/watch";
import { tx } from "../../lib/db";

/** `asks` can do everything except set the rule aside. `settles` can do everything. */
let asks: number, settles: number, limited: number;
beforeAll(async () => {
  const add = async (name: string) => { const p = (await act(JAY, "persona.save", { name, permissions: ALL_PERMISSIONS })).id; const id = (await act(JAY, "user.save", { name, email: `${name.toLowerCase().replace(" ", ".")}@example.com`, branch_id: 1, persona_ids: [p], password: "long enough 42" })).id; await query("update users set must_change_password=false where id=$1", [id]); return { p, id }; };
  const a = await add("Asks First"), b = await add("Settles It"); asks = a.id; limited = a.p; settles = b.id;
  await query("update vendors set credit_limit=1000000000");
});
/** Break one rule: what is tried, and how to tell that it went through. */
interface Case { does: string; args: Record<string, unknown>; load: number; done: () => Promise<boolean> }
const release = async (id: number, leg: number): Promise<Case> => ({ does: "leg.release", args: { id: leg }, load: id, done: async () => (await load(id)).stage === "moving" });
const book = (l: { id: number; vendor: number }, o = {}): Case => ({ does: "booking.create", args: booking(l, o), load: l.id, done: async () => (await one("select count(*) n from bookings where load_id=$1 and status='active' and vendor_id=$2", [l.id, (o as any).vendor_id ?? l.vendor])).n === 1 });
const priced = async (w: Wanted, o: Record<string, unknown>): Promise<Case> => { const e = await enquiry(w); return { does: "quote.create", args: { load_id: e.load_id, manual_cost: COST, manual_source: "Partner's email", ...o }, load: e.load_id, done: async () => (await one("select count(*) n from quotes where load_id=$1", [e.load_id])).n === 1 }; };
const space = async (w: Wanted, v: Record<string, unknown> = {}): Promise<Case> => { const e = await enquiry({ ...TO_DUBAI, ...w }), voyage = await sailing(v); return { does: "space.propose", args: { load_id: e.load_id, voyage_id: voyage }, load: e.load_id, done: async () => (await one("select count(*) n from allocations where load_id=$1", [e.load_id])).n === 1 }; };

const CASES: Record<string, () => Promise<Case>> = {
  missing_details: () => priced({ ready: null }, {}),
  min_margin: () => priced({}, { price: COST * 1.02 }),
  vendor_price: async () => { const l = await quoted(), t = l.total * 0.98; return { does: "quote.send", args: { id: l.quote, vendor_ids: [1], special: [{ vendor_id: 1, total: t }] }, load: l.id, done: async () => (await one("select total from quote_recipients where quote_id=$1", [l.quote])).total < l.total }; },
  quote_expired: async () => { const l = await quoted(); await query("update quotes set valid_until=current_date-3 where id=$1", [l.quote]); return book(l); },
  open_match: async () => { const l = await quoted(); await query("insert into matches(enquiry_id, load_id, verdict, sureness, judged_by) values ($1, 1, 'unsure', 'unsure', 'test')", [l.enquiry]); return book(l); },
  quantity_unconfirmed: async () => { const l = await quoted(); await query("update loads set qty_min=15, qty_confirmed=null where id=$1", [l.id]); return book(l); },
  written_acceptance: async () => book(await quoted(), { acceptance: "" }),
  shipper_details: async () => book(await quoted(), { shipper_name: "" }),
  first_firm: async () => { const l = await quoted(), e = await enquiry({ vendor: 2 }); await separate(e.id); await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Same cargo" }); const q = await act(TARA, "quote.create", { load_id: l.id, manual_cost: COST, manual_source: "Partner's email" }); await act(TARA, "quote.send", { id: q.id, vendor_ids: [1, 2] }); await act(TARA, "booking.create", booking(l)); return book(l, { vendor_id: 2 }); },
  same_identifiers: async () => { const k = await quoted(); await booked({ book: { containers: [`TEST 12345${k.id}-7`] } }); return book(k, { containers: [`test12345${k.id}7`] }); },
  credit_limit: async () => { const l = await quoted({ vendor: 3 }); await query("update vendors set credit_limit=1 where id=3"); return book(l); },
  advance_paid: async () => { const l = await planned({ book: { payment_basis: "advance" } }); await papers(l.id); return release(l.id, l.leg); },
  partner_papers: async () => { const l = await planned(); await papers(l.id); await query("delete from partner_documents where partner_id=(select id from partners where name='Newroad Transport')"); await query("update partners set checks='{\"contact\":true,\"history\":true}' where name='Newroad Transport'"); await query("update legs set partner_id=$2 where id=$1", [l.leg, await partner("Newroad Transport")]); return release(l.id, l.leg); },
  partner_checks: async () => { const l = await planned(), p = await act(TARA, "partner.save", { name: `Unchecked ${l.id}`, kinds: ["road"] }); for (const kind of ["Transport licence", "Insurance"]) await act(TARA, "partner.paper", { partner_id: p.id, kind, number: "1" }); await papers(l.id); await query("update legs set partner_id=$2 where id=$1", [l.leg, p.id]); return release(l.id, l.leg); },
  company_papers: async () => { const l = await planned(); await act(TARA, "paper.record", { load_id: l.id, kind: "Gate pass", number: "7" }); await papers(l.id); await query("update load_documents set status='received' where load_id=$1 and kind='Gate pass'", [l.id]); return release(l.id, l.leg); },
  cargo_checks: async () => { const l = await planned(); await papers(l.id); await query("insert into load_checks(load_id, name, phase) values ($1,'Straps photographed','dispatch') on conflict do nothing", [l.id]); return release(l.id, l.leg); },
  cargo_fit: () => space({ cargo: "Food grains and sugar" }, { tags_refused: ["dry"] }),
  space_left: () => space({}, { capacity_t: 30 }),
  port_cutoff: () => space({ ready: 11 }),
  delivery_proof: async () => { const l = await delivered(); await query("update load_documents set status='missing' where load_id=$1 and phase='delivery'", [l.id]); return { does: "invoice.create", args: { load_id: l.id }, load: l.id, done: async () => (await load(l.id)).stage === "invoiced" }; },
  close_unpaid: async () => { const l = await invoiced(); return { does: "load.close", args: { id: l.id }, load: l.id, done: async () => (await load(l.id)).stage === "closed" }; },
};

describe("every rule in each of its modes", () => {
  it("every rule is covered here", () => { expect([...Object.keys(CASES), "legal_papers", "second_check", "space_approval", "bill_over", "reply_time", "silent_partner", "late_leg", "expiring_papers"].sort()).toEqual(RULES.map((r) => r.key).sort()); });
  it.each(Object.entries(CASES))("%s", async (key, make) => {
    const was = await one("select mode, override_permission needs, name from rules where key=$1", [key]), needs = was.needs || "plan.approve", go = (c: Case, who: number, reason = "") => raw(who, c.does, c.args, reason);
    // Changing a price by hand, and starting over at other vendors, always takes a reason. It says nothing about the rule.
    const why = key === "min_margin" ? "Long-standing customer" : "";
    await query("update personas set permissions=$2 where id=$1", [limited, JSON.stringify(ALL_PERMISSIONS.filter((p) => p !== needs))]);
    await rule(key, "stop"); const c = await make(); // Each mode is tried on the same load until something goes through.
    await refused(go(c, settles, "I insist"), 409); expect(await c.done()).toBe(false);

    await act(JAY, "rule.save", { key, mode: "approval", override_permission: needs }); const ask = await refused(go(c, asks), 428); if (!why) { expect(ask.extra).toMatchObject({ needsReason: true, canOverride: false }); expect(ask.extra.breaches[0].name).toBe(was.name); }
    // Asked, refused, asked again, approved.
    const first = await go(c, asks, "The customer is waiting"); expect(first.approval).toBeGreaterThan(0); expect(await c.done()).toBe(false);
    expect((await go(c, asks, "The customer is waiting")).approval).toBe(first.approval);
    await refused(say(asks, first.approval), 403); await act(settles, "approval.refuse", { id: first.approval, note: "Not this time" }); expect(await c.done()).toBe(false); await refused(say(settles, first.approval), 409, /already decided/);
    const second = await go(c, asks, "Now it is agreed"); expect(second.approval).not.toBe(first.approval); expect((await say(settles, second.approval)).message).toBe("Approved and done."); expect(await c.done()).toBe(true);
    expect((await one("select status from approvals where id=$1", [second.approval])).status).toBe("approved");
    const own = await make(); await rule(key, "approval"); await go(own, settles, "I take responsibility"); expect(await own.done()).toBe(true);
    expect(await query("select reason from history where action='rule.override' and load_id=$1", [own.load])).toContainEqual({ reason: "I take responsibility" });

    await rule(key, "warn"); const warned = await make(); expect((await go(warned, asks, why)).warnings.length).toBeGreaterThan(0); expect(await warned.done()).toBe(true);
    await rule(key, "off"); const off = await make(); await go(off, asks, why); expect(await off.done()).toBe(true);
    await rule(key, was.mode); if (key === "credit_limit") await query("update vendors set credit_limit=1000000000 where id=3");
  });

  it("legal papers can't be switched off, and no reason gets past them", async () => {
    await refused(rule("legal_papers", "off"), 403); const l = await planned(); await refused(act(settles, "leg.release", { id: l.leg }, "I insist"), 409, /Not verified yet/);
    const [d] = await query("select id from load_documents where load_id=$1 and legal and phase='dispatch'", [l.id]); await papers(l.id); await query("update load_documents set expires_on=current_date-2 where id=$1", [d.id]); await refused(act(settles, "leg.release", { id: l.leg }), 409, /expired/);
  });
  it("whoever adds a legal paper should not verify it", async () => {
    const add = async () => { const l = await planned(), [d] = await query("select id, kind from load_documents where load_id=$1 and legal and phase='dispatch' order by id", [l.id]); await act(TARA, "paper.record", { load_id: l.id, kind: d.kind, number: "77" }); return { id: d.id, ok: true }; };
    expect((await raw(TARA, "paper.verify", await add())).warnings).toHaveLength(1); expect((await raw(FARAH, "paper.verify", await add())).warnings).toHaveLength(0);
    await rule("second_check", "stop"); const a = await add(); await refused(act(TARA, "paper.verify", a), 409, /yourself/); await act(TARA, "paper.verify", { ...a, ok: false, note: "Blurred" }); await act(FARAH, "paper.verify", await add()); await rule("second_check", "warn");
  });
  it("shared space needs a second look only when the rule says so", async () => {
    await query("update personas set permissions=$2 where id=$1", [limited, JSON.stringify(ALL_PERMISSIONS.filter((p) => p !== "plan.approve"))]);
    for (const [mode, who, status] of [["approval", asks, "proposed"], ["stop", asks, "proposed"], ["approval", settles, "approved"], ["warn", asks, "approved"], ["off", asks, "approved"]] as const) { await rule("space_approval", mode); const c = await space({}); expect((await act(who, c.does, c.args)).status).toBe(status); }
    await rule("space_approval", "approval"); const no = await space({}), yes = await space({}), a = await act(asks, no.does, no.args), b = await act(asks, yes.does, yes.args);
    await refused(act(asks, "space.decide", { id: a.id, approve: true }), 403); await act(settles, "space.decide", { id: a.id, approve: false }); await act(settles, "space.decide", { id: b.id, approve: true }); await refused(act(settles, "space.decide", { id: b.id, approve: false }), 409);
    expect(await query("select status from allocations where id=any($1) order by id", [[a.id, b.id]])).toEqual([{ status: "released" }, { status: "approved" }]);
  });
  it("a bill over the agreed cost waits, is approved, cut or disputed", async () => {
    for (const [mode, held] of [["off", false], ["warn", false], ["approval", true], ["stop", true]] as const) {
      await rule("bill_over", mode); const l = await moving(), b = await raw(OMAR, "bill.record", { leg_id: l.leg, number: `OVER-${l.id}`, billed: 110_000 }); expect(b.result.held).toBe(held); expect(b.warnings.length > 0).toBe(true);
      if (!held) { await act(OMAR, "bill.pay", { bill_id: b.result.id, amount: 1 }); continue; }
      await refused(act(OMAR, "bill.pay", { bill_id: b.result.id, amount: 1 }), 409, /not been approved/); await refused(act(OMAR, "bill.decide", { id: b.result.id, approve: true, why: "Fine" }), 403);
      if (mode === "stop") { await refused(act(IRA, "bill.decide", { id: b.result.id, approve: true, why: "Pay it" }), 409); await act(IRA, "bill.decide", { id: b.result.id, approve: true, amount: COST, why: "Only what was agreed" }); }
      else { await act(IRA, "bill.decide", { id: b.result.id, approve: false, why: "Not agreed" }); await act(IRA, "bill.decide", { id: b.result.id, approve: true, why: "They showed the receipts" }); }
      expect((await one("select status, approved from partner_bills where id=$1", [b.result.id]))).toEqual({ status: "approved", approved: mode === "stop" ? COST : 110_000 });
    }
    await rule("bill_over", "approval"); const l = await moving(); expect((await act(OMAR, "bill.record", { leg_id: l.leg, number: "SMALL", billed: COST * 1.019 })).held).toBe(false);
  });
  it("the timed rules warn when they are on, and stay quiet when off", async () => {
    const l = await moving(), p = await partner("Garuda Roadways"), m = await act(TARA, "message.add", { channel: "email", sender_name: "Late reply", sender_address: "late@example.com", body: "Any news on my load?" });
    await query("update messages set reply_by=now()-interval '1 hour', status='new' where id=$1", [m.id]);
    await query("update legs set last_update_at=now()-interval '3 days', actual_start=now()-interval '3 days', planned_end=now()-interval '2 days', eta=now()-interval '1 day' where id=$1", [l.leg]);
    await query("insert into partner_documents(partner_id, kind, number, expires_on) values ($1,'Test permit','9',current_date+3)", [p]);
    const keys: Record<string, string> = { reply_time: `reply:${m.id}`, silent_partner: `silent:${l.leg}`, late_leg: `late:${l.leg}`, expiring_papers: `paper:${p}:Test permit` };
    const open = async (k: string) => (await one("select count(*) n from alerts where dedupe=$1 and status<>'resolved'", [keys[k]])).n;
    await query("delete from alerts where dedupe=any($1)", [Object.values(keys)]);
    for (const k of Object.keys(keys)) await rule(k, "off"); await tx((q) => watchOver(q)); for (const k of Object.keys(keys)) expect(await open(k), k).toBe(0);
    for (const k of Object.keys(keys)) await rule(k, "warn"); await tx((q) => watchOver(q)); await tx((q) => watchOver(q)); for (const k of Object.keys(keys)) expect(await open(k), k).toBe(1);
  });
  it("one request can need two people, and each only settles their own rule", async () => {
    await query("update personas set permissions=$2 where id=$1", [limited, JSON.stringify(ALL_PERMISSIONS.filter((p) => !["price.change", "booking.override", "credit.change"].includes(p)))]);
    const l = await quoted({ vendor: 3 }); await query("update vendors set credit_limit=1 where id=3"); const r = await raw(asks, "booking.create", booking(l, { acceptance: "" }), "The vendor will write tomorrow");
    const p = await say(OMAR, r.approval).catch((e) => e); // Accounts may settle the credit, but not the missing acceptance.
    const needs = (await one("select needs_permission n from approvals where id=$1", [r.approval])).n; expect(needs).toBe("booking.override"); expect(p.status).toBe(403);
    expect((await say(TARA, r.approval)).message).toMatch(/Approved/); expect((await load(l.id)).stage).toBe("booked"); await query("update vendors set credit_limit=1000000000 where id=3");
  });
});
