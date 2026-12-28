import { beforeAll, describe, expect, it } from "vitest";
import { creditUsed } from "../../lib/work/pricing";
import { r2 } from "../../lib/work/formula";
import { act, booked, booking, COST, delivered, IRA, invoiced, load, look, moving, OMAR, one, papers, planned, query, quoted, raw, refused, TARA } from "./help";

beforeAll(async () => { await query("update vendors set credit_limit=1000000000"); });
const bill = (id: number) => one("select status, approved, billed, paid, agreed from partner_bills where id=$1", [id]);

describe("invoices and payments", () => {
  it("part payments add up, and nobody can pay more than is owed", async () => {
    const l = await invoiced(), third = r2(l.owed / 3); expect((await act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: third })).left).toBe(r2(l.owed - third)); await refused(act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: l.owed }), 400, /still owed/); for (const bad of [0, -5, "abc", 0.001]) await refused(act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: bad }), 422);
    await refused(act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: 1, paid_on: "2099-01-01" }), 400, /future/); await act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: r2(l.owed - third) }); expect(await one("select status, paid from invoices where id=$1", [l.invoice])).toEqual({ status: "paid", paid: l.owed }); await refused(act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: 1 }), 409);
    const [p] = await query("select id from payments where invoice_id=$1 order by id", [l.invoice]); await refused(act(OMAR, "invoice.cancel", { id: l.invoice, why: "Wrong name" }), 409, /Undo the payment/); await act(OMAR, "payment.undo", { id: p.id, why: "Bounced" }); expect(await one("select status, paid from invoices where id=$1", [l.invoice])).toEqual({ status: "open", paid: r2(l.owed - third) });
  });
  it("a cancelled invoice can be made again, with its charges", async () => {
    const l = await delivered(); await act(OMAR, "charge.add", { load_id: l.id, kind: "Storage", amount: 700, bill_vendor: true }); await act(OMAR, "charge.add", { load_id: l.id, kind: "Other", amount: 300 });
    const a = await act(OMAR, "invoice.create", { load_id: l.id, extra: [{ text: "Extra handling", amount: 100 }] }); expect(a.total).toBe(r2((l.total + 800) * 1.18)); await act(OMAR, "invoice.cancel", { id: a.id, why: "Wrong address" }); expect((await load(l.id)).stage).toBe("delivered");
    const b = await act(OMAR, "invoice.create", { load_id: l.id }); expect(b.total).toBe(r2((l.total + 700) * 1.18)); await refused(act(OMAR, "charge.invoice", { load_id: l.id }), 409, /no charges waiting/); await act(OMAR, "charge.add", { load_id: l.id, kind: "Truck waiting", amount: 250, bill_vendor: true }); const x = await act(OMAR, "charge.invoice", { load_id: l.id }); expect((await one("select total, kind from invoices where id=$1", [x.id]))).toEqual({ total: 295, kind: "extra" });
  });
  it("the advance is taken off once, and tax is charged on the whole price once", async () => {
    const l = await planned({ book: { payment_basis: "advance" } }), [adv] = await query("select id, total from invoices where load_id=$1 and kind='advance'", [l.id]); expect(adv.total).toBe(r2(l.total * 0.3)); await papers(l.id); await papers(l.id, "delivery"); expect((await refused(act(TARA, "leg.release", { id: l.leg }), 428)).message).toMatch(/advance/);
    await act(OMAR, "payment.receive", { invoice_id: adv.id, amount: adv.total }); await act(TARA, "leg.release", { id: l.leg }); await act(TARA, "leg.finish", { id: l.leg }); const i = await act(OMAR, "invoice.create", { load_id: l.id }); expect(Math.abs(i.total + adv.total - l.total * 1.18)).toBeLessThan(0.03); await refused(act(OMAR, "invoice.cancel", { id: adv.id, why: "Mistake" }), 409);
  });
  it("an advance that covers everything leaves nothing owed and nothing stuck", async () => {
    const l = await planned({ book: { payment_basis: "advance" } }), [adv] = await query("select id from invoices where load_id=$1", [l.id]); await query("update invoices set total=$2, subtotal=$2 where id=$1", [adv.id, r2(l.total * 1.18)]); await act(OMAR, "payment.receive", { invoice_id: adv.id, amount: r2(l.total * 1.18) }); await papers(l.id); await papers(l.id, "delivery"); await act(TARA, "leg.release", { id: l.leg }); await act(TARA, "leg.finish", { id: l.leg });
    const i = await act(OMAR, "invoice.create", { load_id: l.id }); expect(await one("select status, total from invoices where id=$1", [i.id])).toEqual({ status: "paid", total: 0 });
  });
  it("awkward prices never lose or gain a paisa", async () => { for (const p of [117_777.77, 120_000.01, 133_333.33]) { const l = await delivered({ price: p }), i = await act(OMAR, "invoice.create", { load_id: l.id }); expect(i.total).toBe(r2(p * 1.18)); expect((await one("select round(total,2)=total ok from invoices where id=$1", [i.id])).ok).toBe(true); } expect([r2(1.005), r2(-1.005), r2(2.675), r2(1e9 + 0.005)]).toEqual([1.01, -1.01, 2.68, 1000000000.01]); });
});
describe("partner bills", () => {
  it("are paid in parts, never twice and never above what was approved", async () => {
    const l = await moving(), b = await act(OMAR, "bill.record", { leg_id: l.leg, number: "GR-1", billed: COST }); await refused(act(OMAR, "bill.record", { leg_id: l.leg, number: "GR-1", billed: 5 }), 409, /already been recorded/); await act(OMAR, "bill.pay", { bill_id: b.id, amount: 40_000 }); await refused(act(OMAR, "bill.pay", { bill_id: b.id, amount: 60_000.01 }), 400, /still owed/); await act(OMAR, "bill.pay", { bill_id: b.id, amount: 60_000 }); expect(await bill(b.id)).toMatchObject({ status: "paid", paid: COST });
    // A second bill for the same leg has nothing left to charge against.
    expect((await act(OMAR, "bill.record", { leg_id: l.leg, number: "GR-2", billed: 900 })).held).toBe(true); const p = await planned(); await refused(act(OMAR, "bill.record", { leg_id: p.leg, number: "GR-3", billed: 5 }), 409, /not moved yet/);
  });
  it("those above the agreed cost show who billed too much, and only up to the bill can be approved", async () => { const l = await moving(), b = await act(OMAR, "bill.record", { leg_id: l.leg, number: "HI-1", billed: COST * 2 }); await refused(act(IRA, "bill.decide", { id: b.id, approve: true, amount: COST * 3, why: "All of it" }), 400); expect((await one("select count(*) n from alerts where dedupe=$1 and status<>'resolved'", [`bill:${b.id}`])).n).toBe(1); await act(IRA, "bill.decide", { id: b.id, approve: true, amount: COST, why: "As agreed" }); expect((await one("select count(*) n from alerts where dedupe=$1 and status<>'resolved'", [`bill:${b.id}`])).n).toBe(0); expect(await bill(b.id)).toMatchObject({ approved: COST, status: "approved" }); });
});
describe("credit", () => {
  it("counts booked work and unpaid invoices once, and frees up when money comes in", async () => {
    const q = (id: number) => creditUsed((s, p) => query(s, p) as any, id), start = await q(6), l = await booked({ vendor: 6 }); expect(r2((await q(6)) - start)).toBe(l.total);
    await query("update vendors set credit_limit=$1 where id=6", [start + l.total + 10]); const k = await quoted({ vendor: 6 }), e = await refused(act(TARA, "booking.create", booking(k)), 428); expect(e.message).toMatch(/over its agreed credit/); await act(TARA, "booking.create", booking(k, { payment_basis: "advance" })); await query("update vendors set credit_limit=1000000000 where id=6");
    const i = await invoiced({ vendor: 7 }), before = await q(7); await act(OMAR, "payment.receive", { invoice_id: i.invoice, amount: 1000 }); expect(r2(before - (await q(7)))).toBe(1000);
  });
});
describe("claims and closing", () => {
  it("a load closes cleanly only when everything is settled", async () => {
    const l = await invoiced(), c = await act(TARA, "claim.open", { load_id: l.id, kind: "Damage", against: "partner", amount: 5000, description: "Two coils bent" }); const e = await refused(act(OMAR, "load.close", { id: l.id }), 428); expect(e.message).toMatch(/1 unpaid invoice, 1 leg without a partner bill, 1 open claim/);
    await refused(act(OMAR, "claim.update", { id: c.id, status: "settled", why: "They agreed" }), 400, /amount agreed/); await act(OMAR, "claim.update", { id: c.id, status: "reviewing", why: "Photos sent" }); await act(OMAR, "claim.update", { id: c.id, status: "settled", settled: 4000, why: "They agreed" }); await refused(act(OMAR, "claim.update", { id: c.id, status: "rejected", why: "Changed mind" }), 409);
    await act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: l.owed }); const b = await act(OMAR, "bill.record", { leg_id: l.leg, number: `C-${l.id}`, billed: COST }); await act(OMAR, "bill.pay", { bill_id: b.id, amount: COST }); expect((await raw(OMAR, "load.close", { id: l.id })).ok).toBe(true); await refused(act(OMAR, "load.close", { id: l.id }), 409, /already closed/);
    const [p] = await query("select id from payments where invoice_id=$1", [l.invoice]); await refused(act(OMAR, "payment.undo", { id: p.id, why: "Mistake" }), 409, /closed/); await refused(act(OMAR, "charge.add", { load_id: l.id, kind: "Other", amount: 5 }), 409);
  });
  it("the money page agrees with the invoices", async () => { const m = await look(OMAR, "money"), t = await one("select coalesce(sum(total-paid),0) t from invoices where status='open'"); expect(r2(m.invoices.filter((i: any) => i.status === "open").reduce((s: number, i: any) => s + i.total - i.paid, 0))).toBe(r2(t.t)); });
});

describe("putting money right", () => {
  const charge = (id: number, o = {}) => act(OMAR, "charge.add", { load_id: id, kind: "Storage", amount: 2000, bill_vendor: true, ...o }), last = (id: number) => one("select * from charges where load_id=$1 order by id desc limit 1", [id]);
  it("a wrong charge is corrected or removed until it is invoiced", async () => {
    const l = await delivered(); await charge(l.id); const c = await last(l.id); await act(OMAR, "charge.change", { id: c.id, amount: 1500, bill_vendor: true, why: "Typed wrongly" }); expect((await last(l.id)).amount).toBe(1500);
    await charge(l.id, { amount: 99 }); const x = await last(l.id); await refused(act(TARA, "charge.remove", { id: x.id, why: "Not mine" }), 403, /Someone else/); await act(OMAR, "charge.remove", { id: x.id, why: "Entered twice" });
    const i = await act(OMAR, "invoice.create", { load_id: l.id }); expect(i.total).toBeCloseTo((l.total + 1500) * 1.18, 2); await refused(act(OMAR, "charge.change", { id: c.id, amount: 1, bill_vendor: true, why: "Too late" }), 409, /credit note/); await refused(act(OMAR, "charge.remove", { id: c.id, why: "Too late" }), 409, /credit note/);
    expect((await query("select action from history where load_id=$1", [l.id])).map((h) => h.action)).toEqual(expect.arrayContaining(["charge.changed", "charge.removed"]));
  });
  it("a credit note takes money off a sent invoice without changing it", async () => {
    const l = await invoiced(), before = await one("select lines, total from invoices where id=$1", [l.invoice]), was = (await one("select revenue from load_money where load_id=$1", [l.id])).revenue; await refused(act(TARA, "invoice.credit", { id: l.invoice, amount: 10, why: "No right" }), 403); await refused(act(OMAR, "invoice.credit", { id: l.invoice, amount: 9e9, why: "Too much" }), 400, /Only/);
    const n = await act(OMAR, "invoice.credit", { id: l.invoice, amount: 1000, why: "Storage was charged by mistake" }); expect(n).toMatchObject({ total: 1180 }); expect(n.ref).toMatch(/^CN-/); expect(await one("select lines, total from invoices where id=$1", [l.invoice])).toEqual(before); expect((await one("select revenue from load_money where load_id=$1", [l.id])).revenue).toBe(was - 1000);
    await refused(act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: l.owed }), 400, /still owed/); await refused(act(OMAR, "invoice.cancel", { id: l.invoice, why: "Try again" }), 409, /credit note/);
    await act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: r2(l.owed - 1180) }); const p = await one("select id from payments where invoice_id=$1", [l.invoice]); expect((await one("select status from invoices where id=$1", [l.invoice])).status).toBe("paid");
    const late = await raw(OMAR, "invoice.credit", { id: l.invoice, amount: 100, why: "Discount agreed" }); expect(late.warnings.join()).toMatch(/refund/); await act(OMAR, "payment.undo", { id: p.id, why: "Wrong bank line" }); expect(await one("select status, paid from invoices where id=$1", [l.invoice])).toEqual({ status: "open", paid: 0 });
    const rest = r2((l.owed - 1180 - 118) / 1.18); await act(OMAR, "invoice.credit", { id: l.invoice, amount: rest, why: "Nothing is owed after all" }); expect((await one("select status from invoices where id=$1", [l.invoice])).status).toBe("paid");
  });
});
