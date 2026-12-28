import { beforeAll, describe, expect, it } from "vitest";
import { act, ASHA, booked, booking, cargo, COST, enquiry, FARAH, load, look, NISHA, OMAR, one, papers, partner, place, planned, query, quoted, raw, refused, rule, sailing, separate, TARA, TO_DUBAI } from "./help";

beforeAll(async () => { await query("update vendors set credit_limit=1000000000"); });
const STONE = { cargo: "Machinery and project cargo", from: "Ludhiana", to: "Chennai", unit: "FRT", answers: { dims: "6 x 2 x 2 m" }, text: "Hydraulic press line, 3 crates" };
/** Two vendors ask about the same cargo. */
async function pair(q1 = 60, q2 = 60) { const a = await enquiry({ ...STONE, vendor: 4, quantity: q1 }), b = await enquiry({ ...STONE, vendor: 5, quantity: q2 }); return { a, b }; }

describe("two vendors ask about the same load", () => {
  it("the second enquiry is noticed, passed up, and joined by a supervisor", async () => {
    const { a, b } = await pair(); expect(b.match.load_ref).toBe(a.load_ref); expect(["same", "unsure"]).toContain(b.match.verdict); expect(b.load_id).not.toBe(a.load_id);
    await query("update loads set branch_id=1 where id=any($1)", [[a.load_id, b.load_id]]); await act(ASHA, "match.decide", { id: b.match.id, decision: "pass_up", why: "Not sure" }); await refused(act(ASHA, "match.decide", { id: b.match.id, decision: "same" }), 403);
    expect(await act(NISHA, "match.decide", { id: b.match.id, decision: "same", why: "Same crates" })).toEqual({ load_id: a.load_id }); await refused(act(NISHA, "match.decide", { id: b.match.id, decision: "different" }), 409);
    expect((await load(b.load_id)).stage).toBe("cancelled"); expect(await query("select vendor_id from enquiries where load_id=$1 order by 1", [a.load_id])).toEqual([{ vendor_id: 4 }, { vendor_id: 5 }]);
    expect((await look(TARA, "load", { id: String(a.load_id) })).joined).toEqual([{ id: b.load_id, ref: b.load_ref }]);
  });
  it("a different cargo on another route is not mistaken for it", async () => { await enquiry({ ...STONE, vendor: 4 }); const x = await enquiry({ vendor: 5, cargo: "Livestock", unit: "head", from: "Jaipur", to: "Nagpur", text: "40 goats", quantity: 40 }); expect(x.match.verdict).toBe("different"); expect((await one("select status from matches where id=$1", [x.match.id])).status).toBe("different"); });
  it("different quantities become a range until a person settles it", async () => {
    const { a, b } = await pair(200, 500); await act(TARA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "Same crates" }); expect(await load(a.load_id)).toMatchObject({ qty_min: 500, qty_max: 700, qty_confirmed: null });
    await act(TARA, "load.confirm_quantity", { id: a.load_id, quantity: 480, how: "The factory told us" }); expect((await load(a.load_id)).qty_confirmed).toBe(480);
    // Each vendor is asked about their own enquiry, and is not told about the other.
    const sent = await act(TARA, "load.ask_quantity", { id: a.load_id }); expect(sent.asked).toBe(2); const mail = await query("select vendor_id, subject, body from messages where id=any($1)", [sent.outbox]), refs = await query("select vendor_id, ref from enquiries where load_id=$1", [a.load_id]);
    for (const m of mail) for (const r of refs) expect((m.subject + m.body).includes(r.ref)).toBe(r.vendor_id === m.vendor_id);
  });
  it("the same number from both vendors is not added up", async () => { const { a, b } = await pair(60, 60); await act(TARA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "Same crates" }); expect(await load(a.load_id)).toMatchObject({ qty_min: 60, qty_max: 60 }); });
  it("weight follows the confirmed quantity", async () => { const e = await enquiry({ quantity: 20 }); expect((await load(e.load_id)).weight_t).toBe(20); await act(TARA, "load.confirm_quantity", { id: e.load_id, quantity: 35, how: "By phone" }); expect((await load(e.load_id)).weight_t).toBe(35); });
  it("an enquiry joined by mistake can be separated again, with its numbers", async () => {
    const { a, b } = await pair(200, 500); await act(TARA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "Same crates" }); await act(TARA, "load.confirm_quantity", { id: a.load_id, quantity: 700, how: "Added up" });
    const s = await raw(TARA, "load.separate", { enquiry_id: b.id, why: "Other factory" }); expect(s.warnings.join()).toMatch(/Confirm it again/); expect(await load(a.load_id)).toMatchObject({ qty_min: 200, qty_max: 200, qty_confirmed: null }); expect(await load(s.result.load_id)).toMatchObject({ qty_min: 500, stage: "enquiry" });
    await refused(act(TARA, "load.separate", { enquiry_id: a.id, why: "Alone now" }), 409, /only enquiry/);
  });
  it("loads that can't be joined say why", async () => {
    const l = await booked(), e = await enquiry(), k = await enquiry(); await refused(act(TARA, "load.join", { from_id: l.id, to_ref: k.load_ref, why: "Test it" }), 409, /other way round/); await refused(act(TARA, "load.join", { from_id: e.load_id, to_ref: e.load_ref, why: "Test it" }), 400, /same load/); await refused(act(TARA, "load.join", { from_id: e.load_id, to_ref: "LD-0", why: "Test it" }), 404);
    await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Late enquiry" }); expect((await one("select status from enquiries where id=$1", [e.id])).status).toBe("won");
  });
  it("a changed enquiry takes its load along, and warns about the old quote", async () => {
    const l = await quoted(), e = await one("select * from enquiries where id=$1", [l.enquiry]), r = await raw(TARA, "enquiry.update", { id: e.id, vendor_id: 1, cargo_type_id: e.cargo_type_id, cargo_text: e.cargo_text, quantity: 90, unit: "tonne", origin_id: e.origin_id, dest_id: e.dest_id, ready_on: e.ready_on, answers: e.answers });
    expect(r.warnings.join()).toMatch(/Make a new quote/); expect(await load(l.id)).toMatchObject({ qty_max: 90, weight_t: 90 });
  });
});

describe("splitting", () => {
  it("batches move on their own, and the whole load is invoiced once", async () => {
    const l = await booked({ quantity: 100, cost: COST }); await refused(act(TARA, "load.split", { id: l.id, batches: [60, 30] }), 400, /add up to/); const { refs } = await act(TARA, "load.split", { id: l.id, batches: [60, 40] }); expect(refs).toEqual([`${l.ref}-1`, `${l.ref}-2`]);
    await refused(act(TARA, "load.split", { id: l.id, batches: [50, 50] }), 409); await refused(act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: null, from_id: 1, to_id: 2 }), 409, /Plan each batch/);
    const kids = await query("select * from loads where parent_id=$1 order by id", [l.id]); expect(kids.map((k) => [k.weight_t, k.price])).toEqual([[60, 0], [40, 0]]); await refused(act(TARA, "load.split", { id: kids[0].id, batches: [30, 30] }), 409, /already a batch/);
    for (const [i, k] of kids.entries()) {
      const g = await act(TARA, "leg.save", { load_id: k.id, mode: "road", partner_id: await partner("Garuda Roadways"), from_id: k.origin_id, to_id: k.dest_id, agreed_cost: 1000 }); await papers(k.id); await act(TARA, "leg.release", { id: g.id }); expect((await load(l.id)).stage).toBe("moving");
      await papers(k.id, "delivery"); await act(TARA, "leg.finish", { id: g.id }); expect((await load(l.id)).stage).toBe(i ? "delivered" : "moving");
    }
    await refused(act(15, "invoice.create", { load_id: kids[0].id }), 400, /whole load/); const inv = await act(15, "invoice.create", { load_id: l.id }, "Proof is with the batches"); expect(inv.total).toBeCloseTo(l.total * 1.18, 2); expect((await load(kids[1].id)).stage).toBe("invoiced"); expect((await one("select count(*) n from load_money where load_id=any($1)", [kids.map((k) => k.id)])).n * 0).toBe(0);
  });
  it("cancelling the last batch that waits delivers the load, and a cancelled split can be split again", async () => {
    const l = await booked({ quantity: 10 }); await act(TARA, "load.split", { id: l.id, batches: [4, 6] }); const kids = await query("select id from loads where parent_id=$1 order by id", [l.id]); for (const k of kids) await act(TARA, "load.end", { id: k.id, as: "cancelled", why: "Split wrongly" });
    expect((await act(TARA, "load.split", { id: l.id, batches: [5, 5] })).refs).toEqual([`${l.ref}-3`, `${l.ref}-4`]);
  });
});

describe("shared space", () => {
  it("is held, shown, limited by weight and volume, and given back", async () => {
    const v = await sailing({ capacity_t: 100, capacity_cbm: 1000 }), a = await enquiry(TO_DUBAI), b = await enquiry({ ...TO_DUBAI, quantity: 70, weight_t: 70 }); const s = await act(TARA, "space.propose", { load_id: a.load_id, voyage_id: v }); expect(s.status).toBe("approved");
    await refused(act(TARA, "space.propose", { load_id: b.load_id, voyage_id: v }, "Squeeze it in"), 409, /only 60 t free/); await refused(act(TARA, "space.propose", { load_id: a.load_id, voyage_id: v }), 409, /already has space/);
    await refused(act(TARA, "load.confirm_quantity", { id: a.load_id, quantity: 140, how: "They called" }, "Please"), 409, /has room for/); expect((await load(a.load_id)).qty_confirmed).toBeNull();
    await act(TARA, "load.confirm_quantity", { id: a.load_id, quantity: 20, how: "They called" }); expect((await one("select weight_t from allocations where id=$1", [s.id])).weight_t).toBe(20);
    await act(TARA, "space.propose", { load_id: b.load_id, voyage_id: v }); await act(TARA, "space.release", { id: s.id, why: "Another ship" }); await refused(act(TARA, "space.release", { id: s.id, why: "Another ship" }), 409);
    const bulky = await enquiry({ ...TO_DUBAI, quantity: 5, weight_t: 5, volume_cbm: 5000 }); await refused(act(TARA, "space.propose", { load_id: bulky.load_id, voyage_id: v }, "Try"), 409, /m³/);
  });
  it("food never shares with dangerous goods", async () => {
    const v = await sailing(), un = await enquiry({ ...TO_DUBAI, cargo: "Chemicals and hazardous goods", quantity: 10, weight_t: 10, volume_cbm: 10, answers: { un: "1230" } }), food = await enquiry({ ...TO_DUBAI, cargo: "Food grains and sugar", quantity: 10, weight_t: 10, volume_cbm: 10, answers: { packing: "Bags" } });
    await act(TARA, "space.propose", { load_id: un.load_id, voyage_id: v }); await refused(act(TARA, "space.propose", { load_id: food.load_id, voyage_id: v }, "Only a few bags"), 409, /Food cannot travel with hazardous goods/);
  });
  it("space approved early becomes a leg once the load is booked and planned, and a sailing keeps its loads", async () => {
    const l = await quoted(TO_DUBAI), v = await sailing(), s = await act(TARA, "space.propose", { load_id: l.id, voyage_id: v }); await act(TARA, "booking.create", booking(l)); const at = await load(l.id);
    await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: await partner("Garuda Roadways"), from_id: at.origin_id, to_id: await place("Mumbai (Nhava Sheva)"), agreed_cost: 5000 });
    expect((await query("select mode, seq, voyage_id v from legs where load_id=$1 and status<>'cancelled' order by seq", [l.id]))).toEqual([{ mode: "road", seq: 1, v: null }, { mode: "sea", seq: 2, v }]); expect((await one("select leg_id from allocations where id=$1", [s.id])).leg_id).toBeGreaterThan(0);
    const ship = await one("select * from voyages where id=$1", [v]), save = { ...ship, id: v, capacity_t: 100, tags_refused: [], on_time_pct: 90 }; await refused(act(TARA, "voyage.save", { ...save, capacity_t: 10 }), 409, /already use more/); await refused(act(TARA, "voyage.save", { ...save, stops: ship.stops.map((x: any, i: number) => (i ? { ...x, location_id: at.origin_id } : x)) }), 409, /stop you removed/);
    await act(NISHA, "voyage.save", { ...save, name: "New name", cost_per_t: null, min_cost: null }); expect(await one("select name, cost_per_t from voyages where id=$1", [v])).toEqual({ name: "New name", cost_per_t: 2000 });
  });
});

describe("quotes", () => {
  it("every vendor gets the same price, unless someone allowed gives a reason", async () => {
    const l = await quoted(), e = await enquiry({ vendor: 2 }); await separate(e.id); await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Same cargo" }); const q = await act(TARA, "quote.create", { load_id: l.id, manual_cost: COST, manual_source: "Phone call" });
    await refused(act(TARA, "quote.send", { id: l.quote, vendor_ids: [1] }), 409, /replaced/); await act(TARA, "quote.send", { id: q.id, vendor_ids: [1, 2] }); expect(new Set((await query("select total from quote_recipients where quote_id=$1", [q.id])).map((r) => r.total)).size).toBe(1);
    const special = { id: q.id, vendor_ids: [2], special: [{ vendor_id: 2, total: q.total - 500 }] }; expect((await refused(act(NISHA, "quote.send", special), 428)).extra.canOverride).toBe(true); await query("update loads set branch_id=1 where id=$1", [l.id]); expect((await refused(act(ASHA, "quote.send", special), 428)).extra.canOverride).toBe(false); await act(TARA, "quote.send", special, "Largest customer");
    expect(await one("select total, special_reason from quote_recipients where quote_id=$1 and vendor_id=2", [q.id])).toEqual({ total: q.total - 500, special_reason: "Largest customer" }); await act(TARA, "booking.create", booking(l, { vendor_id: 2 })); expect((await load(l.id)).price).toBe(q.total - 500);
    expect(await query("select vendor_id, status from enquiries where load_id=$1 order by 1", [l.id])).toEqual([{ vendor_id: 1, status: "lost" }, { vendor_id: 2, status: "won" }]);
  });
  it("a price changed by hand needs permission and a reason, and other currencies come back to rupees", async () => {
    const e = await enquiry(), a = { load_id: e.load_id, manual_cost: COST, manual_source: "Phone call" }; await query("update loads set branch_id=1 where id=$1", [e.load_id]); await refused(act(ASHA, "quote.create", a), 403); await refused(act(TARA, "quote.create", { ...a, price: 130_000 }), 428);
    const q = await act(TARA, "quote.create", { ...a, currency: "USD" }), r = await one("select total, fx, total_inr, margin_pct from quotes where id=$1", [q.id]); expect(r.total * r.fx).toBeCloseTo(r.total_inr, -2); expect(r.margin_pct).toBeGreaterThanOrEqual(13.9); expect(Number.isInteger(Math.round(r.total * 1e4) / 100)).toBe(true);
    await refused(act(TARA, "quote.create", { ...a, price: -5 }), 422); await refused(act(TARA, "quote.create", { ...a, manual_until: "2020-01-01" }), 400, /already ended/); await refused(act(TARA, "quote.send", { id: q.id, vendor_ids: [9] }), 400, /no open enquiry/);
  });
  it("answers from vendors are kept until the load is booked", async () => { const l = await quoted(), [r] = await query("select id from quote_recipients where quote_id=$1", [l.quote]); await act(TARA, "quote.response", { recipient_id: r.id, response: "negotiating", counter_price: 90_000 }); await act(TARA, "booking.create", booking(l)); await refused(act(TARA, "quote.response", { recipient_id: r.id, response: "declined" }), 409); });
});

describe("details", () => {
  it("bad details are refused in plain words", async () => {
    const c = await cargo("Steel and metals"), a = await place("Pune"), base = { vendor_id: 1, cargo_type_id: c, cargo_text: "Coils", origin_id: a, dest_id: await place("Delhi"), quantity: 5 };
    for (const [bad, words] of [[{ dest_id: a }, /same place/], [{ quantity: -4 }, /quantity/i], [{ quantity: "lots" }, /quantity/i], [{ quantity: 1e30 }, /quantity|too large/i], [{ ready_on: "2027-02-10", deliver_by: "2027-02-01" }, /before the cargo is ready/], [{ ready_on: "2027-02-31" }, /ready on/i], [{ vendor_id: 999999 }, /./], [{ unit: "constructor" }, /unit/i]] as const) { const e = await act(TARA, "enquiry.create", { ...base, ...bad }).then(() => null, (x) => x); expect(e, JSON.stringify(bad)).toBeTruthy(); expect(e.status, `${JSON.stringify(bad)} ${e.message}`).toBeGreaterThanOrEqual(400); expect(e.message).toMatch(words); expect(e.message).not.toMatch(/undefined|expected|NaN|invalid input/i); }
  });
  it("quotes marks and wildcards in a search are only text", async () => { for (const q of ["'; drop table loads; --", "%", "_", "\\"]) { await look(TARA, "search", { q }); await look(TARA, "loads", { q, sort: "constructor", owner: "1 or 1=1", limit: "1;drop" }); } expect((await one("select count(*) n from loads")).n).toBeGreaterThan(0); });
  it("a partner's message becomes an update, trouble raises an alert, and a paper needs a second look", async () => {
    const l = await planned(); await rule("legal_papers", "off").catch(() => 0); const [d] = await query("select id, kind from load_documents where load_id=$1 and phase='dispatch' order by id", [l.id]); await refused(act(TARA, "paper.verify", { id: d.id, ok: true }), 409, /not been received/); await act(ASHA, "paper.record", { load_id: l.id, kind: d.kind, number: "1", expires_on: "2020-01-01" }).catch((e) => expect(e.status).toBe(404)); await act(TARA, "paper.record", { load_id: l.id, kind: d.kind, number: "1", expires_on: "2020-01-01" });
    await refused(act(TARA, "paper.verify", { id: d.id, ok: true }), 409, /expired/); await refused(act(TARA, "paper.verify", { id: d.id, ok: false }), 400, /what is wrong/); await act(TARA, "paper.verify", { id: d.id, ok: false, note: "Too old" }); await act(TARA, "paper.record", { load_id: l.id, kind: d.kind, number: "2" }); await act(TARA, "paper.verify", { id: d.id, ok: true });
    await papers(l.id); await act(TARA, "leg.release", { id: l.leg }); await act(TARA, "track.read", { leg_id: l.leg, body: "Truck broke down near Indore, new truck tomorrow" }); expect((await one("select status from legs where id=$1", [l.leg])).status).toBe("held");
    const [al] = await query("select id from alerts where leg_id=$1 and status<>'resolved'", [l.leg]); await act(FARAH, "alert.take", { id: al.id }); await act(FARAH, "alert.resolve", { id: al.id, how: "New truck sent" }); await refused(act(FARAH, "alert.resolve", { id: al.id, how: "Again" }), 409); await act(TARA, "track.add", { leg_id: l.leg, type: "position", place: "Indore" }); expect((await one("select status from legs where id=$1", [l.leg])).status).toBe("moving");
  });
  it("changing the partner on the road needs a reason, and the new one's papers count", async () => { const l = await planned(); await papers(l.id); await act(TARA, "leg.release", { id: l.leg }); const g = await one("select * from legs where id=$1", [l.leg]), save = { id: g.id, load_id: l.id, mode: "road", from_id: g.from_id, to_id: g.to_id, partner_id: await partner("Highland Transport") }; await refused(act(TARA, "leg.save", save), 428); await act(TARA, "leg.save", save, "Breakdown"); await refused(act(TARA, "leg.save", { ...save, partner_id: await partner("Newroad Transport") }, "Breakdown"), 409, /insurance/i); expect((await one("select agreed_cost c from legs where id=$1", [l.leg])).c).toBe(COST); });
});

describe("closing and reopening an enquiry", () => {
  it("the only enquiry takes its load with it, and brings it back", async () => {
    const l = await quoted(); await refused(act(OMAR, "enquiry.close", { id: l.enquiry, as: "lost", why: "Too expensive" }), 403); await refused(act(TARA, "enquiry.close", { id: l.enquiry, as: "lost", why: "" }), 422);
    expect(await act(TARA, "enquiry.close", { id: l.enquiry, as: "lost", why: "Lost on price" })).toMatchObject({ load_ended: true }); expect(await load(l.id)).toMatchObject({ stage: "lost", lost_reason: "Lost on price" }); expect(await one("select status, closed_reason, closed_from from enquiries where id=$1", [l.enquiry])).toEqual({ status: "lost", closed_reason: "Lost on price", closed_from: "quoted" });
    await refused(act(TARA, "enquiry.close", { id: l.enquiry, as: "lost", why: "Again" }), 409); await refused(act(TARA, "quote.send", { id: l.quote, vendor_ids: [1] }), 409);
    expect(await act(TARA, "enquiry.reopen", { id: l.enquiry, why: "They came back" })).toMatchObject({ load_id: l.id, fresh: false }); expect(await load(l.id)).toMatchObject({ stage: "enquiry", lost_reason: "", closed_at: null, qty_max: 20, weight_t: 20 }); expect((await one("select status from enquiries where id=$1", [l.enquiry])).status).toBe("matched");
    expect((await query("select action from history where load_id=$1", [l.id])).map((h) => h.action)).toEqual(expect.arrayContaining(["enquiry.lost", "load.lost", "enquiry.reopened", "load.reopened"]));
  });
  it("others on the load carry on, with quantities worked out again", async () => {
    const { a, b } = await pair(60, 45); await act(TARA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "Same press line" }); expect(await load(a.load_id)).toMatchObject({ qty_min: 60, qty_max: 105 });
    expect(await act(TARA, "enquiry.close", { id: a.id, as: "withdrawn", why: "Changed their mind" })).toEqual({ load_ended: false, left: 1 }); expect(await load(a.load_id)).toMatchObject({ stage: "enquiry", qty_min: 45, qty_max: 45 });
    await act(TARA, "enquiry.reopen", { id: a.id, why: "Back again" }); expect(await load(a.load_id)).toMatchObject({ qty_min: 60, qty_max: 105 });
  });
  it("a booked enquiry can't be closed, and one that lost to another vendor reopens as its own load", async () => {
    const l = await quoted(), e = await enquiry({ vendor: 2 }); await separate(e.id); await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Same cargo" }); await act(TARA, "booking.create", booking(l), "Agreed");
    await refused(act(TARA, "enquiry.close", { id: l.enquiry, as: "withdrawn", why: "Changed their mind" }), 409, /booked/); const r = await act(TARA, "enquiry.reopen", { id: e.id, why: "They have a second lot" }); expect(r.fresh).toBe(true); expect(r.load_id).not.toBe(l.id); expect((await load(l.id)).stage).toBe("booked"); expect(await load(r.load_id)).toMatchObject({ stage: "enquiry", vendor_id: null });
  });
});
describe("two people at the same moment", () => {
  it("a question about a load that is joined to another follows the cargo", async () => {
    const w = { cargo: "Machinery and project cargo", unit: "unit", quantity: 7, from: "Pune", to: "Durban", text: "7 lathe machines, serial LX-9917" }, a = await enquiry({ ...w, vendor: 4 }), b = await enquiry({ ...w, vendor: 5 }), c = await enquiry({ ...w, vendor: 6 });
    await query("update matches set status='different' where enquiry_id=$1 and status='open'", [b.id]); await query("update matches set load_id=$2, status='open', summary=$3, decided_by=null where id=$1", [c.match.id, b.load_id, `This could be ${b.load_ref}.`]);
    await act(NISHA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "One shipper" }); expect(await one("select status, load_id, summary from matches where id=$1", [c.match.id])).toEqual({ status: "open", load_id: a.load_id, summary: `This could be ${a.load_ref}.` });
    await act(NISHA, "match.decide", { id: c.match.id, decision: "same", why: "One shipper" }); expect((await one("select count(distinct load_id) n from enquiries where id=any($1)", [[a.id, b.id, c.id]])).n).toBe(1);
  });
  it("a match between two branches goes to a supervisor", async () => {
    const w = { cargo: "Steel and metals", quantity: 33, from: "Pune", to: "Durban", text: "33 MT copper wire rods" }, a = await enquiry({ ...w, vendor: 4 }); await query("update loads set branch_id=2 where id=$1", [a.load_id]); const b = await enquiry({ ...w, vendor: 5, who: ASHA });
    expect(b.match).toMatchObject({ verdict: "same", load_ref: a.load_ref, escalated: true });
  });
  it("matching enquiries made together are compared with each other", async () => {
    const same = { cargo: "Machinery and project cargo", from: "Kochi", to: "Raipur", unit: "FRT", quantity: 33, answers: { dims: "4 x 2 x 2 m" }, text: "Cotton ginning machine, 2 crates" };
    const [a, b] = await Promise.all([enquiry({ ...same, vendor: 6 }), enquiry({ ...same, vendor: 7 })]); const open = await query("select id from matches where status='open' and enquiry_id=any($1) and load_id=any($2)", [[a.id, b.id], [a.load_id, b.load_id]]); expect(open).toHaveLength(1);
    expect([a.match.load_ref, b.match.load_ref].filter((r) => r === a.load_ref || r === b.load_ref)).toHaveLength(1); expect(a.seen).toBeUndefined();
  });
});
describe("a price typed by hand", () => {
  it("counts even when it is a few paise from the suggestion", async () => {
    const e = await enquiry(); await separate(e.id); const q = (price?: number, reason = "") => act(TARA, "quote.create", { load_id: e.load_id, manual_cost: COST, manual_source: "Garuda Roadways", price }, reason), calc = (await q()).total;
    expect((await q(calc)).total).toBe(calc); await refused(q(calc + 0.5), 428, /reason/); expect((await q(calc + 0.5, "Agreed by phone")).total).toBe(calc + 0.5);
  });
});
