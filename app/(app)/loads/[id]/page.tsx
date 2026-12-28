"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Button, cash, date, Loaded, Note, PageHead, post, SeverityBadge, StageBadge, Tabs, useAct, useApp, useQuery, useView, type Any } from "@/components/ui";
import { FINISHED, LoadCtx, quantity, reached, SENT, useLoad, type LoadPage, type Run } from "@/components/load-kit";
import { nextStep } from "@/components/load-next";
import { LoadDialogs } from "@/components/load-dialogs";
import { Overview, Enquiries } from "@/components/load-overview";
import { Price, Booking } from "@/components/load-price";
import { Plan } from "@/components/load-move";
import { Papers, Money, Log } from "@/components/load-papers";

const SENDS = ["quote.send", "enquiry.ask", "load.ask_quantity", "partner.ask", "vendor.tell", "invoice.create"];
export default function LoadDetail() {
  const { id } = useParams<{ id: string }>(), view = useView("load", { id }, 60);
  return view.data ? <Detail key={view.data.id} view={view} /> : <><Link href="/loads">Load board</Link><Loaded view={view}>{() => null}</Loaded></>;
}
function Detail({ view }: { view: Any }) {
  const { can, toast, user } = useApp(), act = useAct(), [q, setQ] = useQuery(), l = view.data, [dialog, setDialog] = useState<{ kind: string; x: Any } | null>(null), top = useRef<HTMLDivElement>(null);
  const run: Run = useCallback(async (name, args, o = {}) => {
    // The page reloads when an action worked or was sent for approval, and stays put when it did not happen.
    let went = false; const r = await act(name, args, { ...o, quiet: o.quiet || SENDS.includes(name), reload: async () => { went = true; await view.reload(); } });
    // Say "sent" only when it really left. Otherwise say why it did not.
    if (r && SENDS.includes(name) && !o.quiet) {
      const ids: number[] = r.outbox ?? [], done = typeof o.done === "function" ? o.done(r) : o.done ?? "Done", d = ids.length ? await fetch(`/api/view/load?id=${view.data.id}`).then((x) => x.json()).catch(() => null) : null;
      const stuck = (d?.messages ?? []).find((m: Any) => ids.includes(m.id) && !["sent", "delivered", "sending"].includes(m.delivery));
      toast(!stuck ? done : `${name === "invoice.create" ? done : "Saved in LogiSense"}. ${SENT[stuck.delivery] ?? "It is waiting to be sent"}.`);
    }
    return r ?? (went ? "approval" : null);
  }, [act, view.reload, view.data.id, toast]);
  const batch = !!l.parent_id, split = l.batches.length > 0, done = FINISHED.includes(l.stage), open = (kind: string, x: Any = {}) => setDialog({ kind, x }), seesCost = can("profit.view"), seesBills = can("profit.view", "money.bill", "money.approve_bill"), booked = reached(l.stage, "booked") || !!l.booking;
  const wait = l.matches.filter((m: Any) => m.status === "open").length, papers = split ? 0 : l.docs.filter((d: Any) => ["missing", "rejected"].includes(d.status) && (d.phase === "dispatch" ? !reached(l.stage, "moving") : reached(l.stage, "delivered"))).length;
  const tabs = [
    { key: "overview", label: "Overview" },
    !batch && { key: "enquiries", label: "Enquiries", n: l.enquiries.length },
    !batch && can("price.quote", "profit.view", "money.view") && (l.quotes.length > 0 || !done) && { key: "price", label: "Price", n: l.quotes.length },
    !batch && (l.bookings.length > 0 || (l.stage === "quoted" && can("booking.confirm"))) && { key: "booking", label: "Booking" },
    (l.legs.length > 0 || (booked && !done) || (!done && l.stage !== "enquiry" && can("plan.edit", "plan.approve"))) && { key: "move", label: "Plan and movement", n: l.legs.length },
    l.docs.length + l.checks.length + l.files.length > 0 && !["lost", "cancelled"].includes(l.stage) && { key: "papers", label: "Papers and checks", n: papers },
    (l.booked_at || booked) && can("money.view", "track.update", "claim.manage", "money.invoice") && { key: "money", label: can("money.view") ? "Money" : "Charges and claims" },
    { key: "log", label: "Agents and history" },
  ].filter(Boolean) as { key: string; label: string; n?: number }[];
  const tab = tabs.some((t) => t.key === q.get("tab")) ? q.get("tab")! : "overview", go = (t: string) => { setQ({ tab: t === "overview" ? null : t }); requestAnimationFrame(() => top.current?.scrollIntoView({ block: "nearest" })); };
  const page: LoadPage = { l, me: user.id, run, open, go, reload: view.reload, can, seesCost, seesBills, done, batch, split };
  const alerts = l.alerts.filter((a: Any) => a.status !== "resolved"), money = can("price.quote", "money.view", "profit.view"), urgent = !done && alerts.some((a: Any) => a.severity === "critical");
  return <LoadCtx.Provider value={page}>
    <div className="stack tight"><Link href="/loads" className="small linkrow row tight" style={{ gap: 2, justifySelf: "start" }}><ChevronLeft size={15} />Load board</Link>
      <PageHead title={l.title} sub={<span className="row wrap" style={{ gap: "6px 14px" }}><b className="strong">{l.ref}</b><StageBadge stage={l.stage} /><span>{quantity(l)}</span>{l.vendor && <span>{l.vendor}</span>}{money && l.price > 0 && <b className="strong">{cash(l.price, l.currency)}</b>}{l.deliver_by && <span>Deliver by {date(l.deliver_by)}</span>}<span>Run by {l.owner ?? "nobody yet"}</span></span>}>
        {!done && can("load.assign") && <button className="btn" onClick={() => open("assign")}>Assign</button>}
        {!done && can("track.update", "alert.work") && <button className="btn" onClick={() => open("raise")}>Raise an alert</button>}
        {!batch && ["enquiry", "quoted", "booked", "planned", "moving"].includes(l.stage) && can("load.close") && <button className="btn danger" onClick={() => open("end")}>End this load</button>}
      </PageHead></div>
    {batch && <Note tone="info">One batch of <Link href={`/loads/${l.parent_id}`}>{l.parent_ref}</Link>. The price, booking and invoice stay on the whole load.</Note>}
    {l.stage === "cancelled" || l.stage === "lost" ? <Note>{l.stage === "lost" ? "Lost" : "Cancelled"} on {date(l.closed_at)}. <Ended why={l.lost_reason} /></Note> : l.stage === "closed" ? <Note tone="good">Closed on {date(l.closed_at)}. Nothing is left to do.</Note> : urgent ? null : <Next />}
    {l.approvals.map((a: Any) => <Approval key={a.id} a={a} />)}
    {alerts.length > 0 && <Alerts rows={alerts} />}
    {urgent && <Next />}
    <div ref={top} style={{ scrollMarginTop: 80 }}><Tabs tabs={tabs} value={tab} onChange={go} /></div>
    {tab === "overview" ? <Overview /> : tab === "enquiries" ? <Enquiries waiting={wait} /> : tab === "price" ? <Price /> : tab === "booking" ? <Booking /> : tab === "move" ? <Plan /> : tab === "papers" ? <Papers /> : tab === "money" ? <Money /> : <Log />}
    {dialog && <LoadDialogs key={dialog.kind} kind={dialog.kind} x={dialog.x} close={() => setDialog(null)} />}
  </LoadCtx.Provider>;
}
function Ended({ why }: { why: string }) { const ref = /^Joined to (LD-[\d-]+)$/.exec(why)?.[1], v = useView(ref ? "search" : null, { q: ref }), to = v.data?.find((x: Any) => x.kind === "load" && x.title === ref); return ref ? <>Joined to {to ? <Link href={to.href}>{ref}</Link> : ref}.</> : <>{why}</>; }
function Next() {
  const p = useLoad(), n = nextStep(p); if (!n) return null;
  return <section className="panel" aria-label="Next step" style={{ borderColor: "var(--accent-line)" }}><div className="body row wrap" style={{ gap: 14 }}><div className="grow" style={{ minWidth: 220 }}><div className="small muted">Next step</div><h2>{n.title}</h2>{n.why && <p className="muted">{n.why}</p>}{n.blocked && <p className="small muted">A colleague with permission for this has to do it.</p>}</div>{n.button && <Button kind="primary" onClick={n.act} icon={<ArrowRight size={16} />}>{n.button}</Button>}</div></section>;
}
function Approval({ a }: { a: Any }) {
  const { user, can, ask, toast, refreshCounts } = useApp(), { run, reload } = useLoad(), mine = a.requested_by === user.id, may = !mine && can(a.needs_permission);
  const yes = async () => { const note = await ask({ title: "Approve this?", text: <>{a.title}. {a.detail}</>, label: "Note for the person who asked (optional)", confirm: "Approve" }); if (note === null) return; try { const r = await post(`/api/approve/${a.id}`, { note: note === "yes" ? "" : note }); toast(r.message); for (const w of r.warnings ?? []) toast(w, true); } catch (e: Any) { toast(e.message, true); } await reload(); refreshCounts(); };
  const no = async () => { const note = await ask({ title: mine ? "Withdraw your request?" : "Refuse this request?", label: mine ? "Why are you withdrawing it?" : "Say why, so they know what to change", needText: true, confirm: mine ? "Withdraw" : "Refuse", danger: true }); if (note) await run("approval.refuse", { id: a.id, note }, { done: mine ? "Request withdrawn" : "Request refused" }); };
  return <Note tone="warn" action={<div className="row wrap">{may && <Button kind="primary" small onClick={yes}>Approve</Button>}{(may || mine) && <Button small onClick={no}>{mine ? "Withdraw" : "Refuse"}</Button>}</div>}><b className="strong">Waiting for approval. {a.title}.</b> {a.detail} <span className="muted">{mine ? "You asked" : `${a.asked_by} asked`}: {a.reason}</span></Note>;
}
/** On the load's own page its number in front of every alert is noise. */
const here = (t: string, ref: string) => { const s = t.startsWith(`${ref}: `) ? t.slice(ref.length + 2) : t; return s[0].toUpperCase() + s.slice(1); };
function Alerts({ rows }: { rows: Any[] }) {
  const { user, can, ask } = useApp(), { run, l } = useLoad(), [all, setAll] = useState(false), shown = all ? rows : rows.slice(0, 2);
  return <div className="stack tight lalerts">{shown.map((a) => <Note key={a.id} tone={({ critical: "bad", serious: "serious", warning: "warn" } as Any)[a.severity] ?? "info"} action={can("alert.work") ? <div className="row wrap">{(!a.owner_id || (a.owner_id !== user.id && can("inbox.assign"))) && <Button small onClick={() => run("alert.take", { id: a.id }, { done: "You are now dealing with this" })}>Take it</Button>}<Button small onClick={async () => { const how = await ask({ title: "Resolve this alert", text: a.title, label: "What did you do?", needText: true, confirm: "Resolve" }); if (how) await run("alert.resolve", { id: a.id, how }, { done: "Alert resolved" }); }}>Resolve</Button></div> : undefined}><div className="row wrap tight"><SeverityBadge severity={a.severity} /><b className="strong">{here(a.title, l.ref)}</b></div>{a.detail && <p>{a.detail}</p>}{a.suggestion && <p className="muted">{a.suggestion}</p>}<p className="small muted">{a.owner ? `${a.owner} is dealing with it` : "Nobody has taken it yet"}. Raised by {a.raised_by}.</p></Note>)}
    {rows.length > 2 && <button className="btn quiet small" style={{ justifySelf: "start" }} onClick={() => setAll(!all)}>{all ? "Show fewer alerts" : `Show ${rows.length - 2} more alert${rows.length > 3 ? "s" : ""}`}</button>}</div>;
}
