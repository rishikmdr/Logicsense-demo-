"use client";
/** The one thing this load needs now, in plain words, and the button that does it for people who may. */
import { type Any } from "./ui";
import { BAD_EVENT, cameBack, latest, missingOf, releaseBlocks, short, day0, vendorsOf, type LoadPage } from "./load-kit";

export interface Step { title: string; why?: string; button?: string; blocked?: boolean; act?: () => unknown }
export function nextStep({ l, me, can, open, go, run, batch, split }: LoadPage): Step | null {
  const may = (ok: boolean, button: string, act: () => unknown) => (ok ? { button, act } : { blocked: true }), quote = latest(l), n = l.qty_confirmed ?? l.qty_max, range = l.qty_confirmed == null && l.qty_min !== l.qty_max;
  if (l.approvals.length) { const a = l.approvals[0]; return { title: a.requested_by !== me && can(a.needs_permission) ? "Decide on the request below" : "Wait for an approval", why: a.detail || a.title }; }
  if (l.stage === "enquiry" || l.stage === "quoted") {
    const match = l.matches.find((m: Any) => m.status === "open"), miss = missingOf(l);
    if (match) return { title: "Decide whether two enquiries are the same load", why: match.summary, ...may(can("match.confirm", "match.settle"), "Look at both", () => go("enquiries")) };
    if (!n) return { title: "Find out the quantity", why: "Nothing can be priced without it.", ...may(can("load.edit"), "Add the quantity", () => open("quantity")) };
    if (l.stage === "enquiry" && miss.length) return { title: "Complete the details", why: `Still missing: ${miss.join(", ")}.`, ...may(can("load.edit"), "Add the details", () => open("edit")) };
    if (!quote || quote.status === "accepted") return { title: "Make a quote", why: range ? "Vendors gave different quantities. Confirm the real one first if you can." : "Choose a way to carry it and set the price.", ...may(can("price.quote"), "See prices", () => go("price")) };
    if (quote.valid_until < day0()) return { title: "The quote has expired. Make a new one", ...may(can("price.quote"), "See prices", () => go("price")) };
    if (quote.status === "ready") return { title: `Send quote ${quote.ref}`, why: "It is ready, and no vendor has it yet.", ...may(can("price.quote"), "Choose vendors", () => open("send", quote)) };
    const yes = quote.to.find((r: Any) => r.response === "accepted"), bargain = quote.to.find((r: Any) => r.response === "negotiating"), waiting = quote.to.filter((r: Any) => r.response === "waiting").length;
    if (yes) return { title: "Confirm the booking", why: `${yes.vendor} accepted the price.`, ...may(can("booking.confirm"), "Book it", () => go("booking")) };
    if (range) return { title: "Confirm the real quantity", why: "Vendors gave different amounts. A booking needs the real one.", ...may(can("load.edit"), "Confirm the quantity", () => open("quantity")) };
    if (bargain) return { title: `${bargain.vendor} wants a better price`, why: bargain.response_note, ...may(can("price.quote"), "Review the price", () => go("price")) };
    if (!waiting) return { title: "Every vendor said no", why: "Make a better offer, or mark the load as lost.", ...may(can("price.quote"), "See prices", () => go("price")) };
    if (vendorsOf(l).length) return { title: `Wait for ${waiting} vendor${waiting > 1 ? "s" : ""} to answer`, why: "Record what they say as soon as they reply.", ...may(can("price.quote", "booking.confirm"), "Record an answer", () => go("price")) };
  }
  if (split && ["booked", "planned", "moving"].includes(l.stage)) return { title: "Move each batch", why: `${l.batches.filter((b: Any) => ["delivered", "invoiced", "closed"].includes(b.stage)).length} of ${l.batches.length} delivered.`, button: "See the batches", act: () => go("move") };
  if (["booked", "planned", "moving"].includes(l.stage)) {
    const own = l.legs.filter((g: Any) => g.load_id === l.id), moving = own.find((g: Any) => ["moving", "held", "released"].includes(g.status)), next = own.find((g: Any) => g.status === "planned"), quoted = l.quotes.find((q: Any) => q.status === "accepted")?.breakdown?.legs?.length;
    if (!own.length) return { title: "Plan how it moves", why: quoted ? "The accepted quote already has the legs. You can change them afterwards." : "Add each leg with its partner and dates.", ...may(can("plan.edit"), quoted ? "Plan from the quote" : "Add the first leg", () => (quoted ? run("plan.from_quote", { load_id: l.id }, { done: (r) => `Planned ${r.legs} leg${r.legs === 1 ? "" : "s"} from the quote` }).then((r) => { if (r) go("move"); }) : open("leg"))) };
    if (moving) { const last = l.events.find((e: Any) => e.leg_id === moving.id), bad = last && BAD_EVENT.includes(last.type); return moving.status === "held" || bad ? { title: `Leg ${moving.seq} has a problem`, why: last?.note || "Find out what is wrong, then add an update.", ...may(can("track.update"), "Add an update", () => open("update", moving)) } : { title: `Leg ${moving.seq} is on its way to ${short(moving.to)}`, why: "Add updates as they come. Finish the leg when the cargo arrives.", ...may(can("track.update", "dispatch.release"), last?.type === "arrived" ? "Finish the leg" : can("track.update") ? "Add an update" : "Finish the leg", () => open(last?.type !== "arrived" && can("track.update") ? "update" : "finish", moving)) }; }
    const back = cameBack(l); if (back) return { title: "Send the cargo again", why: `Leg ${back.seq} came back. The cargo is in ${short(back.from)}. Add a new leg from there, or end the load.`, ...may(can("plan.edit"), "Add a leg", () => open("leg")) };
    if (next) {
      const b = releaseBlocks(l, next), first = !own.some((g: Any) => g.status === "done");
      if (first && b.stop.some((s) => s.startsWith("Legal papers"))) { const check = l.docs.some((d: Any) => d.phase === "dispatch" && d.legal && d.status === "received") && !l.docs.some((d: Any) => d.phase === "dispatch" && d.legal && ["missing", "rejected"].includes(d.status)); return { title: check ? "Verify the papers" : "Collect the papers", why: "Cargo can't leave until every legal paper is verified.", ...may(can(check ? "docs.verify" : "docs.add"), check ? "Verify papers" : "Add papers", () => go("papers")) }; }
      if (!next.partner_id) return { title: `Choose a partner for leg ${next.seq}`, ...may(can("plan.edit"), "Choose a partner", () => open("leg", next)) };
      return { title: `Release leg ${next.seq}, ${short(next.from)} to ${short(next.to)}`, why: b.ask.length ? `Needs a reason or approval. ${b.ask.join(" ")}` : `With ${next.partner}.`, ...may(can("dispatch.release"), `Release leg ${next.seq}`, () => open("release", next)) };
    }
    return { title: "Plan the rest of the journey", why: `The cargo is in ${short(own.at(-1)?.to)}, not yet in ${short(l.destination)}.`, ...may(can("plan.edit"), "Add a leg", () => open("leg")) };
  }
  if (batch) { const pod = l.docs.find((d: Any) => d.phase === "delivery" && ["missing", "rejected"].includes(d.status)); return pod ? { title: "Add the proof of delivery", why: "The whole load is invoiced once every batch is delivered.", ...may(can("docs.add"), "Add it", () => open("paper", pod)) } : { title: "This batch is delivered", why: `The invoice is made on ${l.parent_ref}.` }; }
  if (l.stage === "delivered") {
    const pod = l.docs.find((d: Any) => d.phase === "delivery" && ["missing", "rejected"].includes(d.status));
    if (pod && !split) return { title: "Add the proof of delivery", why: "Accounts need it for the invoice.", ...may(can("docs.add"), "Add it", () => open("paper", pod)) };
    return { title: "Make the invoice", why: l.vendor ? `For ${l.vendor}.` : "", ...may(can("money.invoice"), "Make the invoice", () => open("invoice")) };
  }
  if (l.stage === "invoiced") {
    if (!can("money.view")) return { title: "Waiting for accounts", why: "The invoice is out. Accounts record the payment, pay the partners and close the load." };
    const due = l.invoices.find((i: Any) => i.status === "open"), claim = l.claims.find((c: Any) => ["open", "reviewing"].includes(c.status)), extra = l.charges.some((c: Any) => c.bill_vendor && !c.invoiced), held = l.bills.find((b: Any) => b.status === "received" || b.status === "disputed"), pay = l.bills.find((b: Any) => b.status === "approved"), nobill = can("money.bill") && l.legs.find((g: Any) => g.status === "done" && (g.agreed ?? g.agreed_cost) > 0 && !l.bills.some((b: Any) => b.leg_id === g.id));
    if (extra) return { title: "Invoice the extra charges", why: "Some charges were added after the invoice.", ...may(can("money.invoice"), "Invoice them", () => run("charge.invoice", { load_id: l.id }, { done: (r) => `Invoice ${r.ref} made` })) };
    if (nobill) return { title: `Record the bill from ${nobill.partner}`, why: `Leg ${nobill.seq} is finished and has no bill yet.`, ...may(can("money.bill"), "Record the bill", () => open("bill", nobill)) };
    if (held) return { title: `Decide on bill ${held.number}`, why: `${held.partner} billed more than was agreed.`, ...may(can("money.approve_bill"), "Decide", () => open("billDecide", held)) };
    if (pay) return { title: `Pay ${pay.partner}`, why: `Bill ${pay.number} is approved.`, ...may(can("money.bill"), "Record the payment", () => open("billPay", pay)) };
    if (due) return { title: "Collect the payment", why: `Invoice ${due.ref} is still open.`, ...may(can("money.invoice"), "Record money received", () => open("payment", due)) };
    if (claim) return { title: `Settle claim ${claim.ref}`, ...may(can("claim.manage"), "Update the claim", () => open("claimUpdate", claim)) };
    return { title: "Close the load", why: "Everything is paid and settled.", ...may(can("load.close", "money.invoice"), "Close the load", () => run("load.close", { id: l.id }, { done: "Load closed" })) };
  }
  return null;
}
