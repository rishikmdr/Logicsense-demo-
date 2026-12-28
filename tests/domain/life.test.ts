import { describe, expect, it } from "vitest";
import { CARGO_TYPES } from "../../lib/catalog";
import { act, booked, booking, cargo, COST, day, delivered, enquiry, invoiced, load, look, moving, OMAR, one, papers, partner, place, planned, query, raw, refused, separate, TARA } from "./help";

const BY: Record<string, string> = { road: "Garuda Roadways", rail: "Bharat Bulk Rail Desk", sea: "Marigold Ocean Services", air: "Monal Air Freight", pipeline: "Lakeside Barge and Pipeline" };
describe("a load's whole life", () => {
  it.each(CARGO_TYPES.flatMap((c) => c.modes.map((m) => [c.name, m, c] as const)))("%s by %s: from enquiry to closed", async (name, mode, c) => {
    const answers = Object.fromEntries(c.questions.filter((q) => q.required).map((q) => [q.key, q.kind === "yesno" ? "yes" : "5"]));
    const e = await enquiry({ cargo: name, unit: c.unit, quantity: 12, weight_t: 30, answers, text: `${name} for a whole life` }); expect(e.missing).toEqual([]);
    const id = e.load_id, q = await act(TARA, "quote.create", { load_id: id, manual_cost: COST, manual_source: "Partner's email" });
    await act(TARA, "quote.send", { id: q.id, vendor_ids: [1] }); expect((await load(id)).stage).toBe("quoted");
    await act(TARA, "booking.create", booking({ id, vendor: 1 }, { client_name: "Test Client" })); expect(await load(id)).toMatchObject({ stage: "booked", price: q.total, qty_confirmed: 12 });
    const l = await load(id), g = await act(TARA, "leg.save", { load_id: id, mode, partner_id: await partner(BY[mode]), from_id: l.origin_id, to_id: l.dest_id, planned_start: new Date(), planned_end: new Date(Date.now() + 3 * 864e5), agreed_cost: COST });
    // The papers and checks this cargo needs come from its type, and nothing moves without the legal ones.
    expect((await query("select kind from load_documents where load_id=$1 order by id", [id])).map((x) => x.kind)).toEqual(c.documents.map((x) => x.kind));
    if (c.documents.some((x) => x.legal && x.phase === "dispatch")) await refused(act(TARA, "leg.release", { id: g.id }, "Hurry"), 409, /Not verified yet/);
    await papers(id); await act(TARA, "leg.release", { id: g.id }); expect((await load(id)).stage).toBe("moving");
    await act(TARA, "track.add", { leg_id: g.id, type: "position", place: "Indore", ...(c.temp ? { temperature: c.temp[1] } : {}) });
    await papers(id, "delivery"); expect(await act(TARA, "leg.finish", { id: g.id })).toEqual({ delivered: true });
    const i = await act(OMAR, "invoice.create", { load_id: id }); expect(i.total).toBeCloseTo(q.total * 1.18, 2);
    await act(OMAR, "payment.receive", { invoice_id: i.id, amount: i.total }); const b = await act(OMAR, "bill.record", { leg_id: g.id, number: `B-${id}`, billed: COST }); expect(b.held).toBe(false);
    await act(OMAR, "bill.pay", { bill_id: b.id, amount: COST }); await act(OMAR, "load.close", { id });
    expect((await load(id)).stage).toBe("closed"); expect(await one("select revenue, cost from load_money where load_id=$1", [id])).toEqual({ revenue: q.total, cost: COST });
    const seen = await look(TARA, "load", { id: String(id) }); expect(seen.history.map((h: any) => h.action)).toEqual(expect.arrayContaining(["load.created", "quote.sent", "booking.created", "leg.released", "load.delivered", "invoice.created", "load.closed"]));
  });

  it("steel priced from the rate card is planned from its quote, leg by leg", async () => {
    const e = await enquiry({ cargo: "Steel and metals", from: "Raipur", to: "Colombo", quantity: 100 }), p = await look(TARA, "price", { id: String(e.load_id) }); expect(p.options.length).toBeGreaterThan(0);
    const q = await act(TARA, "quote.create", { load_id: e.load_id, option: p.options[0].key }); expect(q.total).toBe(p.options[0].price);
    await act(TARA, "quote.send", { id: q.id, vendor_ids: [1] }); await act(TARA, "booking.create", booking({ id: e.load_id, vendor: 1 }));
    await act(TARA, "plan.from_quote", { load_id: e.load_id }); const legs = await query("select * from legs where load_id=$1 order by seq", [e.load_id]);
    expect(legs.map((g) => g.mode)).toEqual(p.options[0].legs.map((g: any) => g.mode)); expect(legs[0].to_id).toBe(legs[1].from_id);
    await papers(e.load_id); await refused(act(TARA, "leg.release", { id: legs[1].id }), 409, /Leg 1 is not finished/);
    for (const g of legs) { await act(TARA, "leg.release", { id: g.id }); await papers(e.load_id, "delivery"); await act(TARA, "leg.finish", { id: g.id }); } expect((await load(e.load_id)).stage).toBe("delivered");
    await refused(act(TARA, "plan.from_quote", { load_id: e.load_id }), 409);
  });
});

describe("no step can be skipped or repeated", () => {
  it("each stage refuses what belongs to another", async () => {
    const e = await enquiry(), id = e.load_id as number;
    await refused(act(TARA, "booking.create", booking({ id, vendor: 1 })), 409, /Send a quote/); await refused(act(TARA, "leg.save", { load_id: id, mode: "road", partner_id: null, from_id: 1, to_id: 2 }), 409, /Book the load/);
    await refused(act(OMAR, "invoice.create", { load_id: id }), 409, /delivered first/); await refused(act(OMAR, "load.close", { id }), 409, /Invoice the load/); await refused(act(OMAR, "charge.add", { load_id: id, kind: "Storage", amount: 5 }), 409, /Book the load/);
    const l = await planned(); await refused(act(TARA, "quote.create", { load_id: l.id }), 409, /already planned/); await refused(act(TARA, "leg.finish", { id: l.leg }), 409, /not been released/); await refused(act(TARA, "track.add", { leg_id: l.leg, type: "position" }), 409, /Release this leg/);
    const m = await delivered(); await refused(act(TARA, "leg.release", { id: m.leg }), 409); await refused(act(TARA, "leg.finish", { id: m.leg }), 409, /already finished/); await refused(act(TARA, "load.end", { id: m.id, as: "cancelled", why: "Too late" }), 409, /already finished/);
    const i = await invoiced(); await refused(act(OMAR, "invoice.create", { load_id: i.id }), 409, /already been invoiced/);
  });
  it("cancelling gives back space, closes alerts, and drops unpaid invoices and open requests", async () => {
    const l = await booked({ book: { payment_basis: "advance" } }); expect(l.advance).toBeGreaterThan(0); await act(TARA, "alert.raise", { load_id: l.id, title: "Gate closed" });
    await act(TARA, "load.end", { id: l.id, as: "cancelled", why: "Client stopped" });
    expect(await one("select (select count(*) from alerts where load_id=$1 and status<>'resolved') a, (select count(*) from invoices where load_id=$1 and status='open') i, (select count(*) from bookings where load_id=$1 and status='active') b", [l.id])).toEqual({ a: 0, i: 0, b: 0 });
    const m = await moving(); await refused(act(TARA, "load.end", { id: m.id, as: "cancelled", why: "Stop" }), 409, /Cargo is moving/);
    const b = await booked(); await refused(act(TARA, "load.end", { id: b.id, as: "lost", why: "Gone" }), 409, /cancelled, not lost/);
  });
  it("a load is delivered when its last open leg is removed and the cargo is already there", async () => {
    const l = await moving(), at = await load(l.id), extra = await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: await partner("Garuda Roadways"), from_id: at.dest_id, to_id: await place("Delhi") });
    await papers(l.id, "delivery"); expect(await act(TARA, "leg.finish", { id: l.leg })).toEqual({ delivered: false }); await act(TARA, "leg.remove", { id: extra.id }); expect((await load(l.id)).stage).toBe("delivered");
  });
  it("a load with no destination ends where its last leg ends", async () => {
    const e = await act(TARA, "enquiry.create", { vendor_id: 1, cargo_type_id: await cargo("General packed cargo"), cargo_text: "Boxes", quantity: 5, origin_id: await place("Nagpur"), ready_on: day(3) }); await separate(e.id);
    const q = await act(TARA, "quote.create", { load_id: e.load_id, manual_cost: COST, manual_source: "Phone" }, "Place comes later"); await act(TARA, "quote.send", { id: q.id, vendor_ids: [1] }); await act(TARA, "booking.create", booking({ id: e.load_id, vendor: 1 }));
    const to = await place("Indore"), g = await act(TARA, "leg.save", { load_id: e.load_id, mode: "road", partner_id: await partner("Garuda Roadways"), from_id: await place("Nagpur"), to_id: to }); await papers(e.load_id); await act(TARA, "leg.release", { id: g.id });
    expect(await act(TARA, "leg.finish", { id: g.id })).toEqual({ delivered: true }); expect((await load(e.load_id)).dest_id).toBe(to);
  });
  it("changing the route of a moving load is refused, and a quoted one warns", async () => {
    const m = await moving(), l = await load(m.id), same = { id: m.id, title: l.title, cargo_type_id: l.cargo_type_id, origin_id: l.origin_id, dest_id: l.dest_id, weight_t: l.weight_t };
    await act(TARA, "load.update", { ...same, title: "Better title" }); await refused(act(TARA, "load.update", { ...same, dest_id: await place("Delhi") }), 409, /already moving/);
    const b = await booked(), k = await load(b.id); expect((await raw(TARA, "load.update", { id: b.id, title: k.title, cargo_type_id: k.cargo_type_id, origin_id: k.origin_id, dest_id: await place("Delhi"), weight_t: k.weight_t })).warnings.join()).toMatch(/agreed price was for the earlier/);
  });
});

describe("what can happen on the way", () => {
  it("delivery counts only at the end, and the cargo can arrive in parts, short or damaged", async () => {
    const l = await booked(), at = await load(l.id), mid = await place("Indore"), p = await partner("Garuda Roadways");
    const a = await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: p, from_id: at.origin_id, to_id: mid, agreed_cost: 1 }), b = await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: p, from_id: mid, to_id: at.dest_id, agreed_cost: 1 });
    await papers(l.id); await act(TARA, "leg.release", { id: a.id }); await papers(l.id, "delivery"); await refused(act(TARA, "leg.release", { id: b.id }), 409, /Leg 1 is not finished/);
    expect(await act(TARA, "leg.finish", { id: a.id })).toEqual({ delivered: false }); expect((await load(l.id)).stage).toBe("moving");
    await act(TARA, "leg.release", { id: b.id }); expect(await act(TARA, "leg.part", { id: b.id, quantity: 8 })).toMatchObject({ so_far: 8, left: 12 }); await refused(act(TARA, "leg.part", { id: b.id, quantity: 12 }), 409, /everything/);
    await refused(act(TARA, "leg.finish", { id: b.id, outcome: "short", delivered_qty: 5, note: "Lost bundles" }), 400, /already delivered before/); await refused(act(TARA, "leg.finish", { id: b.id, outcome: "short", delivered_qty: 20, note: "Lost bundles" }), 400, /less than that/); await refused(act(TARA, "leg.finish", { id: b.id, outcome: "damaged" }), 400, /what happened/);
    await act(TARA, "leg.finish", { id: b.id, outcome: "short", delivered_qty: 18, note: "Two bundles missing" }); expect(await load(l.id)).toMatchObject({ stage: "delivered", delivery_result: "short", delivered_qty: 18 });
    expect(await one("select title, severity from alerts where dedupe=$1", [`arrival:${b.id}`])).toMatchObject({ title: expect.stringMatching(/only 18 tonnes of 20 tonnes arrived/), severity: "serious" });
    const d = await moving(); await papers(d.id, "delivery"); await act(TARA, "leg.finish", { id: d.leg, outcome: "damaged", note: "Crushed corners" }); expect(await load(d.id)).toMatchObject({ stage: "delivered", delivery_result: "damaged", delivered_qty: 20 });
  });
  it("after the first leg comes back, the second can't leave until the cargo is sent again", async () => {
    const l = await booked(), at = await load(l.id), p = await partner("Garuda Roadways"), mid = (await one("select id from locations where id not in ($1,$2) and kind='city' limit 1", [at.origin_id, at.dest_id])).id, leg = (from_id: number, to_id: number) => act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: p, from_id, to_id, agreed_cost: 1 });
    const a = await leg(at.origin_id, mid), b = await leg(mid, at.dest_id); await papers(l.id); await act(TARA, "leg.release", { id: a.id }); await act(TARA, "leg.finish", { id: a.id, outcome: "returned", note: "Road closed" });
    await refused(act(TARA, "leg.release", { id: b.id }), 409, /came back to/);
    const again = await leg(at.origin_id, mid); await act(TARA, "leg.release", { id: again.id }); await act(TARA, "leg.finish", { id: again.id }); await papers(l.id, "delivery"); await act(TARA, "leg.release", { id: b.id }); expect(await act(TARA, "leg.finish", { id: b.id })).toEqual({ delivered: true });
  });
  it("cargo that comes back can be sent again, or the booking cancelled with a charge", async () => {
    const l = await moving(), at = await load(l.id); await refused(act(TARA, "load.end", { id: l.id, as: "cancelled", why: "Vendor stopped it" }), 409, /mark it as returned/);
    expect(await act(TARA, "leg.finish", { id: l.leg, outcome: "returned", note: "Refused at the gate" })).toEqual({ delivered: false, returned: true }); expect((await load(l.id)).stage).toBe("planned");
    const g = await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: await partner("Garuda Roadways"), from_id: at.origin_id, to_id: at.dest_id, agreed_cost: COST }); await act(TARA, "leg.release", { id: g.id }); await papers(l.id, "delivery"); expect(await act(TARA, "leg.finish", { id: g.id })).toEqual({ delivered: true });
    const x = await moving(); await act(TARA, "leg.finish", { id: x.leg, outcome: "returned", note: "Road closed" }); await act(TARA, "load.end", { id: x.id, as: "cancelled", why: "Vendor gave up", charge: 5000 });
    // Operations may charge for it, and accounts make the invoice.
    expect(await query("select 1 from invoices where load_id=$1", [x.id])).toEqual([]); const i = await act(OMAR, "charge.invoice", { load_id: x.id }); expect(i.total).toBe(5900); await act(OMAR, "payment.receive", { invoice_id: i.id, amount: 5900 }); expect((await one("select status from invoices where id=$1", [i.id])).status).toBe("paid");
  });
  it("a cancellation charge uses the advance first, and a part paid advance is not chased", async () => {
    const l = await booked({ book: { payment_basis: "advance" } }), adv = await one("select id, total from invoices where load_id=$1 and kind='advance'", [l.id]); await act(OMAR, "payment.receive", { invoice_id: adv.id, amount: 11_800 });
    await act(TARA, "load.end", { id: l.id, as: "cancelled", why: "Order dropped", charge: 15_000 }); expect(await one("select status, paid, credited from invoices where id=$1", [adv.id])).toMatchObject({ status: "paid", paid: 11_800, credited: adv.total - 11_800 });
    expect((await act(OMAR, "charge.invoice", { load_id: l.id })).total).toBe(5900);
  });
  it("another carrier can take over on the way, and each is paid for their part", async () => {
    const l = await moving(), mid = await place("Indore"), [other] = await query("select p.id, p.name from partners p where p.kinds ? 'road' and p.status='active' and p.name<>'Garuda Roadways' and (select count(distinct kind) from partner_documents d where d.partner_id=p.id and (expires_on is null or expires_on>current_date) and kind in ('Transport licence','Insurance'))=2 and p.checks->>'contact'='true' and p.checks->>'history'='true' limit 1");
    await refused(act(TARA, "leg.handover", { id: l.leg, partner_id: await partner("Garuda Roadways"), at_id: mid, why: "Broke down" }), 400, /already carries/);
    const h = await act(TARA, "leg.handover", { id: l.leg, partner_id: other.id, at_id: mid, old_cost: 40_000, new_cost: 70_000, why: "Truck broke down" }); expect(h.seq).toBe(2);
    expect(await query("select seq, status, outcome, agreed_cost from legs where load_id=$1 order by seq", [l.id])).toEqual([{ seq: 1, status: "done", outcome: "handed_over", agreed_cost: 40_000 }, { seq: 2, status: "moving", outcome: "", agreed_cost: 70_000 }]);
    expect((await one("select cost from load_money where load_id=$1", [l.id])).cost).toBe(110_000);
    await papers(l.id, "delivery"); expect(await act(TARA, "leg.finish", { id: h.id })).toEqual({ delivered: true }); expect((await act(OMAR, "bill.record", { leg_id: l.leg, number: `H1-${l.id}`, billed: 40_000 })).held).toBe(false); expect((await act(OMAR, "bill.record", { leg_id: h.id, number: `H2-${l.id}`, billed: 70_000 })).held).toBe(false);
  });
  it("legs always count 1, 2, 3, whatever was removed", async () => {
    const l = await booked(), at = await load(l.id), mid = await place("Indore"), p = await partner("Garuda Roadways"), add = (f: number, t: number) => act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: p, from_id: f, to_id: t }), seqs = async () => (await query("select seq from legs where load_id=$1 and status<>'cancelled' order by seq", [l.id])).map((x) => x.seq);
    const a = await add(at.origin_id, mid); await add(mid, at.dest_id); await act(TARA, "leg.remove", { id: a.id }); expect(await seqs()).toEqual([1]); const c = await add(at.origin_id, mid); expect(await seqs()).toEqual([1, 2]); expect((await one("select seq from legs where id=$1", [c.id])).seq).toBe(1);
    for (const g of await query("select id from legs where load_id=$1 and status='planned'", [l.id])) await act(TARA, "leg.remove", { id: g.id }); await add(at.origin_id, at.dest_id); expect(await seqs()).toEqual([1]);
  });
  it("own vehicles carry a load once they are switched on, one trip at a time", async () => {
    const l = await booked(), at = await load(l.id), v = await one("insert into vehicles(number, kind, capacity_t, driver_name) values ('TS 01 OWN 1','Truck',25,'Own driver') returning id"), leg = { load_id: l.id, mode: "road", vehicle_id: v.id, from_id: at.origin_id, to_id: at.dest_id, agreed_cost: 30_000 };
    await query("update settings set value='{\"fleet\":false}' where key='features'"); await refused(act(TARA, "leg.save", leg), 409, /switched off/); await query("update settings set value='{\"fleet\":true}' where key='features'");
    try {
      const g = await act(TARA, "leg.save", leg); await papers(l.id); await act(TARA, "leg.release", { id: g.id }); expect((await one("select status from vehicles where id=$1", [v.id])).status).toBe("on trip");
      const other = await booked(), k = await act(TARA, "leg.save", { ...leg, load_id: other.id }); await papers(other.id); await refused(act(TARA, "leg.release", { id: k.id }), 409, /another trip/);
      await papers(l.id, "delivery"); await act(TARA, "leg.finish", { id: g.id }); expect((await one("select status from vehicles where id=$1", [v.id])).status).toBe("free"); const i = await act(OMAR, "invoice.create", { load_id: l.id }); await act(OMAR, "payment.receive", { invoice_id: i.id, amount: i.total }); await act(OMAR, "load.close", { id: l.id }); expect((await load(l.id)).stage).toBe("closed");
      const big = await booked({ quantity: 40 }); await refused(act(TARA, "leg.save", { ...leg, load_id: big.id }), 409, /carries 25 t/);
    } finally { await query("update settings set value='{\"fleet\":false}' where key='features'"); }
  });
  it("a second bad temperature updates the open alert instead of being lost", async () => {
    const l = await moving({ cargo: "Medicines", unit: "tonne", answers: { temperature: "2 to 8" } }), read = (temperature: number, note: string) => act(TARA, "track.add", { leg_id: l.leg, type: "condition", temperature, note });
    await read(12, "Door was open"); await act(TARA, "alert.take", { id: (await one("select id from alerts where dedupe=$1", [`temp:${l.leg}`])).id }); await read(16, "Unit has stopped");
    const xs = await query("select title, detail, status, owner_id, times_seen, last_seen_at from alerts where dedupe=$1", [`temp:${l.leg}`]); expect(xs).toHaveLength(1); expect(xs[0]).toMatchObject({ detail: "Unit has stopped", status: "working", owner_id: TARA, times_seen: 2 }); expect(xs[0].title).toContain("16°C"); expect(xs[0].last_seen_at).toBeTruthy();
  });
});