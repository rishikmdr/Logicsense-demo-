"use client";
/** What the duplicate agent thinks, and the choices this person may take. */
import Link from "next/link";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { Badge, Button, date, Note, QaStamp, useAct, useApp, type Any, type Tone } from "./ui";

export const VERDICT: Record<string, [string, Tone]> = { same: ["Looks like the same load", "warn"], different: ["Looks like a separate load", "good"], unsure: ["Not clear", "serious"] };
const clean = (r: string) => r.trim().replace(/\.$/, "");
export function Reasons({ yes, no }: { yes: string[]; no: string[] }) {
  if (!yes?.length && !no?.length) return null;
  const list = (title: string, items: string[], I: typeof Check, tone: string) => <div className="stack tight"><h3>{title}</h3>{items?.length ? <ul className="stack tight">{items.map((r, i) => <li key={i} className="row top tight"><I size={16} className={tone} style={{ flex: "none", marginTop: 3 }} aria-hidden /><span>{clean(r)}</span></li>)}</ul> : <p className="muted">Nothing found.</p>}</div>;
  return <div className="grid g2">{list("Why it may be the same", yes, Check, "good")}{list("Why it may be separate", no, X, "serious")}</div>;
}
/** The decision itself: same load, separate loads, or let a supervisor decide. Shows only what this person may do. */
export function Decide({ match: m, own, onDone }: { match: Any; own: string; onDone: (r: Any, how: "same" | "different" | "pass_up") => unknown }) {
  const { can } = useApp(), act = useAct(), [why, setWhy] = useState(""), settle = can("match.settle"), confirm = can("match.confirm"), able = settle || (confirm && !m.escalated && m.verdict === "same");
  const go = async (decision: "same" | "different" | "pass_up") => { const r = await act("match.decide", { id: m.id, decision, why }, { done: decision === "same" ? `Joined. Both enquiries are now on ${m.load_ref}` : decision === "different" ? "Kept as separate loads" : "Passed to a supervisor" }); if (r) await onDone(r, decision); };
  if (!able) return <Note tone="info">{m.escalated ? `A supervisor will decide this. Until then you can carry on with ${own}.` : "Someone with permission to settle matches will decide this."}</Note>;
  return <div className="stack">
    <div className="row wrap"><input maxLength={500} style={{ flex: "1 1 220px", width: "auto" }} aria-label="Reason, if you want to add one" placeholder="Reason, if you want to add one" value={why} onChange={(e) => setWhy(e.target.value)} /><Button kind="primary" onClick={() => go("same")}>Same load, join them</Button><Button onClick={() => go("different")}>Separate loads</Button>{!m.escalated && !settle && <Button onClick={() => go("pass_up")}>Let a supervisor decide</Button>}</div>
    <p className="small muted">If you join them, this enquiry moves to {m.load_ref}, {own} closes and any quotes made on it stop being valid. A supervisor can separate them again before booking. Vendors are never told. Your reason stays in the history, and the duplicate agent learns from it.</p></div>;
}
/** Full result for one enquiry. */
export function MatchResult({ match: m, own, onDone, onAsk }: { match: Any; own: string; onDone: (r: Any, how: string) => unknown; onAsk?: (q: string) => void }) {
  if (!m) return null; const open = m.status === "open", near = m.near_id ?? m.load_id, link = near && m.load_ref ? <Link href={`/loads/${near}`}>{m.load_ref}</Link> : null;
  const title = open ? <>Compared with {link}</> : m.status === "same" ? <>Joined to load {m.load_ref}</> : m.decided_by ? <>Kept apart from {link ?? "the other load"}</> : link ? <>New load. The closest one is {link}</> : <>New load. Nothing similar is open</>;
  return <div className="stack"><div className="row wrap"><h3 className="grow" style={{ minWidth: 200 }}>{title}</h3><Badge tone={open ? VERDICT[m.verdict]?.[1] : "good"}>{open ? VERDICT[m.verdict]?.[0] : m.status === "same" ? "Same load" : "Separate load"}</Badge>{m.sureness && !m.decided_by && <Badge plain>{m.sureness[0].toUpperCase() + m.sureness.slice(1)}</Badge>}</div>
    {m.summary && <p>{m.summary}</p>}{m.decided_name && <p className="muted small">{m.decided_name} decided this on {date(m.decided_at)}.{m.decision_reason ? ` ${m.decision_reason}` : ""}</p>}
    <Reasons yes={m.reasons_for} no={m.reasons_against} />
    {open && m.ask && <div className="said stack tight"><span className="small muted">A question that would settle it</span><p>{m.ask}</p>{onAsk && <div><Button small onClick={() => onAsk(m.ask)}>Ask the vendor this</Button></div>}</div>}
    {open && <Decide match={m} own={own} onDone={onDone} />}
    {m.stamp && <QaStamp stamp={m.stamp} />}</div>;
}
