import { z } from "zod";
import { command, day, id, inr, optDay, optId, optNum, Problem, r2, text, today } from "../core";
import type { Row } from "../db";
import { settings } from "./pricing";
import { raise } from "./moving";
import { closeAlert, letGo, sendAll, writeOut } from "./enquiries";

const amount = z.coerce.number().max(1e12).transform(r2).refine((n) => n > 0, "Enter an amount above zero.");
/** Proofs of delivery still missing for a load. When it is split, each batch that moved needs its own and the whole load needs none. */
export const NO_PROOF = (id: string) => `select d.kind from load_documents d join loads k on k.id=d.load_id where d.phase='delivery' and d.status not in ('received','verified') and (k.id=${id} or k.parent_id=${id}) and k.stage<>'cancelled' and not exists (select 1 from loads b where b.parent_id=k.id and b.stage<>'cancelled')`;
const family = "(load_id=$1 or load_id in (select id from loads where parent_id=$1))";
command({
  name: "invoice.create", title: "Make an invoice", permission: "money.invoice", schema: z.object({ load_id: id, due_on: optDay, extra: z.array(z.object({ text: text(200).min(2), amount: amount })).max(20).default([]), send: z.boolean().default(true) }),
  async run(c, a) {
    const l = await c.load(a.load_id, true);
    if (l.parent_id) throw new Problem("Invoice the whole load, not a batch.");
    if (l.stage !== "delivered") throw new Problem(l.stage === "invoiced" || l.stage === "closed" ? "This load has already been invoiced." : "The load has to be delivered first.", 409);
    const [b] = await c.q("select b.*, v.name vendor, v.credit_days, v.email, v.phone from bookings b join vendors v on v.id=b.vendor_id where b.load_id=$1 and b.status='active'", [l.id]);
    if (!b) throw new Problem("This load has no booking to invoice.", 409);
    const proof = await c.q(NO_PROOF("$1"), [l.id]); // Batches carry the proof when the load is split.
    await c.check("delivery_proof", proof.length > 0, "The signed proof of delivery has not been added yet."); await c.enforce(l.id);
    if (a.due_on && a.due_on < today()) throw new Problem("The due date is in the past.");
    const charges = await c.q(`select * from charges where bill_vendor and not invoiced and ${family}`, [l.id]), adv = await c.q("select ref, total from invoices where load_id=$1 and kind='advance' and status<>'cancelled'", [l.id]);
    const s = await settings(c.q), extra: Row[] = [];
    for (const x of a.extra) extra.push({ ...x, added: true, charge_id: (await c.q("insert into charges(load_id, kind, amount, bill_vendor, note, invoiced, created_by) values ($1,$2,$3,true,'Added on the invoice',true,$4) returning id", [l.id, x.text, x.amount, c.user.id]))[0].id });
    // The advance was money received with tax in it, so it is taken off before tax is added. Tax is then charged on the whole price exactly once.
    const lines: Row[] = [{ text: `Freight for ${l.ref}`, amount: b.price_inr }, ...charges.map((x) => ({ text: x.kind + (x.note ? `: ${x.note}` : ""), amount: x.amount, charge_id: x.id })), ...extra, ...adv.map((x) => ({ text: `Less advance ${x.ref}${s.tax_pct ? `, ${inr(x.total)} with tax` : ""}`, amount: -r2(x.total / (1 + s.tax_pct / 100)) }))];
    const sub = r2(lines.reduce((t, x) => t + x.amount, 0)), due = r2(sub * (1 + s.tax_pct / 100)), total = Math.max(0, due), ref = await c.ref("invoice");
    if (total === 0) c.warnings.push(due < 0 ? `The advance was ${inr(-due)} more than this load costs the vendor. Arrange the refund.` : "The advance covers this load, so nothing more is owed.");
    const [i] = await c.q("insert into invoices(ref, load_id, vendor_id, lines, subtotal, tax_pct, total, due_on, created_by, issued_on, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $7::numeric=0 then 'paid' else 'open' end) returning id", [ref, l.id, b.vendor_id, JSON.stringify(lines), sub, s.tax_pct, total, a.due_on ?? today(b.credit_days || 7), c.user.id, today()]);
    await c.q(`update charges set invoiced=true where bill_vendor and ${family}`, [l.id]);
    await c.q("update loads set stage='invoiced', updated_at=now() where (id=$1 or parent_id=$1) and stage='delivered'", [l.id]);
    await c.log("invoice.created", "invoice", i.id, `Invoice ${ref} for ${inr(total)} to ${b.vendor}`, { loadId: l.id });
    const outbox = a.send ? [await writeOut(c, { channel: "email", to: b.email || b.phone, name: b.vendor, subject: `Invoice ${ref}`, body: `Hello ${b.vendor},\n\nInvoice ${ref} for ${l.ref} is ${inr(total)}, due on ${a.due_on ?? today(b.credit_days || 7)}.\n\n${s.company.name}`, vendor_id: b.vendor_id, load_id: l.id, purpose: "invoice" })] : [];
    return { id: i.id, ref, total, outbox };
  }, after: sendAll,
});
command({
  name: "invoice.cancel", title: "Cancel an invoice", permission: "money.invoice", schema: z.object({ id, why: text(300).min(3, "Say why.") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from invoices where id=$1", [a.id]); const l = await c.load(load_id, true), i = await c.one("select * from invoices where id=$1 for update", [a.id]);
    if (i.status === "cancelled") throw new Problem("This invoice is already cancelled.", 409); if (i.paid > 0) throw new Problem("Money has been received against it. Undo the payment first.", 409); if (l.stage === "closed") throw new Problem("This load is closed.", 409);
    await c.q("update invoices set status='cancelled' where id=$1", [a.id]);
    if (i.kind === "advance" && (await c.q("select 1 from invoices where load_id=$1 and kind='freight' and status<>'cancelled'", [l.id])).length) throw new Problem("The main invoice already takes this advance off. Cancel the main invoice first.", 409);
    if (i.kind === "freight") await c.q("update loads set stage='delivered', updated_at=now() where (id=$1 or parent_id=$1) and stage='invoiced'", [l.id]);
    // Charges that were on this invoice can be invoiced again. Lines that were typed on the invoice itself go with it.
    const lines = i.lines as Row[], ids = (added: boolean) => lines.filter((x) => x.charge_id && !!x.added === added).map((x) => x.charge_id);
    await c.q(`update charges set invoiced=false where ${family} and (id=any($2) or (not $3 and kind=any($4)))`, [l.id, ids(false), lines.some((x) => x.charge_id), lines.map((x) => x.text)]); await c.q("delete from charges where id=any($1)", [ids(true)]);
    if (i.kind === "advance") c.warnings.push("The booking still asks for this advance before the load can move.");
    await closeAlert(c, `overdue:${a.id}`, "Invoice cancelled"); await c.log("invoice.cancelled", "invoice", a.id, `Invoice ${i.ref} cancelled`, { loadId: l.id, reason: a.why });
  },
});
command({
  name: "payment.receive", title: "Record money received", permission: "money.invoice", schema: z.object({ invoice_id: id, amount, method: z.enum(["bank", "cheque", "upi", "cash", "card"]).default("bank"), reference: text(100).default(""), paid_on: day.optional() }),
  async run(c, a) {
    const i = await c.one("select * from invoices where id=$1 for update", [a.invoice_id]); await c.load(i.load_id); if (i.status !== "open") throw new Problem(`This invoice is ${i.status}.`, 409);
    if ((a.paid_on ?? today()) > today()) throw new Problem("The payment date is in the future.");
    const left = r2(i.total - i.paid); if (a.amount > left + 0.005) throw new Problem(`Only ${inr(left)} is still owed on this invoice.`);
    const paid = r2(i.paid + a.amount), full = paid >= i.total - 0.005;
    await c.q("insert into payments(direction, invoice_id, load_id, vendor_id, amount, method, reference, paid_on, created_by) values ('in',$1,$2,$3,$4,$5,$6,$7,$8)", [i.id, i.load_id, i.vendor_id, a.amount, a.method, a.reference, a.paid_on ?? today(), c.user.id]);
    await c.q("update invoices set paid=$2, status=$3 where id=$1", [i.id, paid, full ? "paid" : "open"]); if (full) await closeAlert(c, `overdue:${i.id}`, "Paid in full");
    await c.log("payment.received", "invoice", i.id, `${inr(a.amount)} received for ${i.ref}`, { loadId: i.load_id }); return { left: r2(left - a.amount) };
  },
});
command({
  name: "payment.undo", title: "Undo a payment", permission: ["money.invoice", "money.bill"], schema: z.object({ id, why: text(300).min(3, "Say why.") }),
  async run(c, a) {
    const p = await c.one("select * from payments where id=$1 for update", [a.id]); c.need(p.direction === "in" ? "money.invoice" : "money.bill");
    const l = p.load_id ? await c.load(p.load_id) : null; if (l?.stage === "closed") throw new Problem("This load is closed.", 409);
    if (p.invoice_id) await c.q("update invoices set paid=paid-$2, status='open' where id=$1", [p.invoice_id, p.amount]); if (p.bill_id) await c.q("update partner_bills set paid=paid-$2, status='approved' where id=$1", [p.bill_id, p.amount]);
    await c.q("delete from payments where id=$1", [a.id]); await c.log("payment.undone", p.invoice_id ? "invoice" : "bill", p.invoice_id ?? p.bill_id, `Payment of ${inr(p.amount)} undone`, { loadId: p.load_id, reason: a.why, data: p });
  },
});

command({
  name: "bill.record", title: "Record a partner bill", permission: "money.bill", schema: z.object({ leg_id: id, number: text(80).min(1, "Add the bill number."), billed: amount, due_on: optDay, note: text(500).default("") }),
  async run(c, a) {
    const g = await c.one("select g.*, l.ref, l.branch_id, p.name partner from legs g join loads l on l.id=g.load_id left join partners p on p.id=g.partner_id where g.id=$1 for update of g", [a.leg_id]); await c.load(g.load_id);
    if (!g.partner_id) throw new Problem("This leg has no partner."); if (["planned", "cancelled"].includes(g.status)) throw new Problem("This leg has not moved yet.", 409);
    const [{ t }] = await c.q("select coalesce(sum(coalesce(approved,billed)),0) t from partner_bills where leg_id=$1 and status<>'disputed'", [g.id]);
    const agreed = r2(Math.max(0, g.agreed_cost - t)), rule = await c.rule("bill_over"), over = a.billed > agreed * (1 + (rule.params.percent ?? 0) / 100) + 0.005, hold = over && (rule.mode === "approval" || rule.mode === "stop");
    const [b] = await c.q("insert into partner_bills(load_id, leg_id, partner_id, number, agreed, billed, approved, due_on, status, note, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id", [g.load_id, g.id, g.partner_id, a.number, agreed, a.billed, hold ? null : a.billed, a.due_on ?? today(30), hold ? "received" : "approved", a.note, c.user.id]);
    if (over) { const d = `${g.partner} billed ${inr(a.billed)}, but ${inr(agreed)} was agreed.`; c.warnings.push(d + (hold ? " It waits for someone who can approve it." : "")); if (hold) await raise(c.q, { dedupe: `bill:${b.id}`, area: "money", severity: "warning", title: `${g.ref}: bill ${a.number} is above the agreed cost`, detail: d, suggestion: "Approve it with a reason, approve a smaller amount, or dispute it.", load_id: g.load_id, partner_id: g.partner_id, branch_id: g.branch_id }); }
    await c.log("bill.recorded", "bill", b.id, `Bill ${a.number} from ${g.partner} recorded`, { loadId: g.load_id }); return { id: b.id, held: hold };
  },
});
command({
  name: "bill.decide", title: "Decide on a bill", permission: "money.approve_bill", schema: z.object({ id, approve: z.boolean(), amount: optNum, why: text(300).min(3, "Say why.") }),
  async run(c, a) {
    const b = await c.one("select * from partner_bills where id=$1 for update", [a.id]); await c.load(b.load_id); if (!["received", "disputed"].includes(b.status)) throw new Problem("This bill has already been decided.", 409);
    const n = r2(a.amount ?? b.billed); if (a.approve && (n <= 0 || n > b.billed)) throw new Problem("Approve an amount up to what was billed.");
    if (a.approve && n > b.agreed * (1 + ((await c.rule("bill_over")).params.percent ?? 0) / 100) + 0.005) { const r = await c.rule("bill_over"); if (r.mode === "stop") throw new Problem("Company rules do not allow paying above the agreed cost. Approve the agreed amount or dispute it.", 409); }
    await c.q("update partner_bills set status=$2, approved=$3, note=$4 where id=$1", [a.id, a.approve ? "approved" : "disputed", a.approve ? n : null, a.why]); await closeAlert(c, `bill:${a.id}`, a.approve ? "Approved" : "Disputed");
    await c.log(a.approve ? "bill.approved" : "bill.disputed", "bill", a.id, `Bill ${b.number} ${a.approve ? `approved at ${inr(n)}` : "disputed"}`, { loadId: b.load_id, reason: a.why });
  },
});
command({
  name: "bill.pay", title: "Pay a partner", permission: "money.bill", schema: z.object({ bill_id: id, amount, method: z.enum(["bank", "cheque", "upi", "cash", "card"]).default("bank"), reference: text(100).default(""), paid_on: day.optional() }),
  async run(c, a) {
    const b = await c.one("select * from partner_bills where id=$1 for update", [a.bill_id]); await c.load(b.load_id); if (b.status !== "approved") throw new Problem(b.status === "paid" ? "This bill is already paid." : "This bill has not been approved.", 409);
    if ((a.paid_on ?? today()) > today()) throw new Problem("The payment date is in the future.");
    const left = r2(b.approved - b.paid); if (a.amount > left + 0.005) throw new Problem(`Only ${inr(left)} is still owed on this bill.`);
    await c.q("insert into payments(direction, bill_id, load_id, partner_id, amount, method, reference, paid_on, created_by) values ('out',$1,$2,$3,$4,$5,$6,$7,$8)", [b.id, b.load_id, b.partner_id, a.amount, a.method, a.reference, a.paid_on ?? today(), c.user.id]);
    const paid = r2(b.paid + a.amount); await c.q("update partner_bills set paid=$2, status=$3 where id=$1", [b.id, paid, paid >= b.approved - 0.005 ? "paid" : "approved"]);
    await c.log("bill.paid", "bill", b.id, `${inr(a.amount)} paid on bill ${b.number}`, { loadId: b.load_id });
  },
});
command({
  name: "charge.add", title: "Add a charge", permission: ["track.update", "money.invoice", "money.bill"], schema: z.object({ load_id: id, leg_id: optId, kind: z.enum(["Waiting at port", "Waiting at border", "Truck waiting", "Container late return", "Storage", "Customs duty", "Other"]), amount, bill_vendor: z.boolean().default(false), note: text(300).default("") }),
  async run(c, a) {
    const l = await c.load(a.load_id, true); if (["closed", "lost", "cancelled"].includes(l.stage)) throw new Problem("This load is finished.", 409); if (!l.booked_at) throw new Problem("Book the load before adding charges.", 409);
    if (a.leg_id && !(await c.q("select 1 from legs where id=$1 and load_id=$2", [a.leg_id, l.id])).length) throw new Problem("That leg belongs to another load.");
    if (a.bill_vendor && l.stage === "invoiced") c.warnings.push("The invoice was already made, so this charge is not on it. Send a separate invoice.");
    await c.q("insert into charges(load_id, leg_id, kind, amount, bill_vendor, note, created_by) values ($1,$2,$3,$4,$5,$6,$7)", [l.id, a.leg_id, a.kind, a.amount, a.bill_vendor, a.note, c.user.id]);
    await c.log("charge.added", "load", l.id, `${l.ref}: ${a.kind.toLowerCase()} ${inr(a.amount)}${a.bill_vendor ? ", to be billed to the vendor" : ""}`, { loadId: l.id });
  },
});
command({
  name: "charge.invoice", title: "Invoice extra charges", permission: "money.invoice", schema: z.object({ load_id: id }),
  async run(c, a) {
    const l = await c.load(a.load_id, true); if (l.parent_id) throw new Problem("Invoice the whole load, not a batch."); if (l.stage !== "invoiced") throw new Problem("Use the main invoice for this load.", 409);
    const ch = await c.q(`select * from charges where bill_vendor and not invoiced and ${family}`, [l.id]); if (!ch.length) throw new Problem("There are no charges waiting to be invoiced.", 409);
    const s = await settings(c.q), lines = ch.map((x) => ({ text: x.kind + (x.note ? `: ${x.note}` : ""), amount: x.amount, charge_id: x.id })), sub = r2(lines.reduce((t, x) => t + x.amount, 0)), total = r2(sub * (1 + s.tax_pct / 100)), ref = await c.ref("invoice");
    const [i] = await c.q("insert into invoices(ref, load_id, vendor_id, kind, lines, subtotal, tax_pct, total, due_on, created_by, issued_on) values ($1,$2,$3,'extra',$4,$5,$6,$7,$8,$9,$10) returning id", [ref, l.id, l.vendor_id, JSON.stringify(lines), sub, s.tax_pct, total, today(7), c.user.id, today()]);
    await c.q("update charges set invoiced=true where id = any($1)", [ch.map((x) => x.id)]); await c.log("invoice.created", "invoice", i.id, `Invoice ${ref} for extra charges, ${inr(total)}`, { loadId: l.id }); return { id: i.id, ref };
  },
});
command({
  name: "claim.open", title: "Open a claim", permission: ["claim.manage", "track.update"], schema: z.object({ load_id: id, kind: z.enum(["Damage", "Shortage", "Loss", "Delay", "Temperature", "Other"]), against: z.enum(["us", "partner", "insurance"]), amount: optNum, description: text(2000).min(5, "Describe what happened.") }),
  async run(c, a) { const l = await c.load(a.load_id, true); const ref = await c.ref("claim"); const [r] = await c.q("insert into claims(ref, load_id, kind, against, amount, description, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id", [ref, l.id, a.kind, a.against, r2(a.amount ?? 0), a.description, c.user.id]); await c.log("claim.opened", "claim", r.id, `Claim ${ref} opened on ${l.ref}: ${a.kind.toLowerCase()}`, { loadId: l.id }); return { id: r.id, ref }; },
});
command({
  name: "claim.update", title: "Update a claim", permission: "claim.manage", schema: z.object({ id, status: z.enum(["reviewing", "settled", "rejected"]), settled: optNum, why: text(500).min(3, "Say what was agreed.") }),
  async run(c, a) {
    const x = await c.one("select * from claims where id=$1 for update", [a.id]); await c.load(x.load_id); if (["settled", "rejected"].includes(x.status)) throw new Problem("This claim is already closed.", 409); if (a.status === "settled" && a.settled == null) throw new Problem("Enter the amount agreed.");
    await c.q("update claims set status=$2, settled=$3, description=description||$4, closed_at=case when $2 in ('settled','rejected') then now() end where id=$1", [a.id, a.status, a.status === "settled" ? r2(a.settled!) : null, `\n${a.why}`]); await c.log(`claim.${a.status}`, "claim", a.id, `Claim ${x.ref} ${a.status}${a.status === "settled" ? ` at ${inr(a.settled!)}` : ""}`, { loadId: x.load_id, reason: a.why });
  },
});
command({
  name: "load.close", title: "Close a load", permission: ["load.close", "money.invoice"], schema: z.object({ id }),
  async run(c, a) {
    const l = await c.load(a.id, true); if (l.parent_id) throw new Problem("Close the whole load, not a batch."); if (l.stage !== "invoiced") throw new Problem(l.stage === "closed" ? "This load is already closed." : "Invoice the load before closing it.", 409);
    const [n] = await c.q<Row>(`select (select count(*) from invoices where load_id=$1 and status='open') i, (select count(*) from partner_bills where status in ('received','approved','disputed') and ${family}) b, (select count(*) from claims where status in ('open','reviewing') and ${family}) k, (select count(*) from legs g where g.status='done' and g.agreed_cost>0 and ${family} and not exists (select 1 from partner_bills p where p.leg_id=g.id)) m`, [l.id]);
    const bad = [n.i && `${n.i} unpaid invoice${n.i > 1 ? "s" : ""}`, n.b && `${n.b} unpaid partner bill${n.b > 1 ? "s" : ""}`, n.m && `${n.m} leg${n.m > 1 ? "s" : ""} without a partner bill`, n.k && `${n.k} open claim${n.k > 1 ? "s" : ""}`].filter(Boolean);
    await c.check("close_unpaid", bad.length > 0, `Still open: ${bad.join(", ")}.`); await c.enforce(l.id);
    await c.q("update loads set stage='closed', closed_at=now(), updated_at=now() where id=$1 or parent_id=$1", [l.id]); await letGo(c, l.id, "The load was closed");
    await c.log("load.closed", "load", l.id, `${l.ref} closed`, { loadId: l.id, reason: c.reason });
  },
});
