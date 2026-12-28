import { describe, expect, it } from "vitest";
import { CARGO_TYPES } from "../../lib/catalog";
import { act, booked, booking, cargo, COST, day, delivered, enquiry, invoiced, load, look, moving, OMAR, one, papers, partner, place, planned, query, raw, refused, separate, TARA } from "./help";

const BY: Record<string, string> = { road: "Garuda Roadways", rail: "Bharat Bulk Rail Desk", sea: "Marigold Ocean Services", air: "Monal Air Freight", pipeline: "Lakeside Barge and Pipeline" };
describe("a load's whole life", () => {
  it.each(CARGO_TYPES.map((c) => [c.name, c] as const))("%s: from enquiry to closed", async (name, c) => {
    const answers = Object.fromEntries(c.questions.filter((q) => q.required).map((q) => [q.key, q.kind === "yesno" ? "yes" : "5"])), mode = c.modes[0];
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
    await papers(e.load_id); await papers(e.load_id, "delivery"); await refused(act(TARA, "leg.release", { id: legs[1].id }), 409, /Leg 1 is not finished/);
    for (const g of legs) { await act(TARA, "leg.release", { id: g.id }); await act(TARA, "leg.finish", { id: g.id }); } expect((await load(e.load_id)).stage).toBe("delivered");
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
