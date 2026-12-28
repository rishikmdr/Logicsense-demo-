"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Empty, Loaded, Panel, Segments, SeverityBadge, Tabs, useAct, useApp, useView, ago, type Any } from "@/components/ui";
import { Say, When } from "./parts";

const AREA: Record<string, string> = { enquiry: "Enquiries", movement: "Movement", port: "Ports", cargo: "Cargo", partner: "Partners", money: "Money", claim: "Claims" }, FIRST = 8;
/** Everything that needs a person, worst first: what happened, what to do next, who raised it, and who is on it. */
export function Alerts({ moving, onShow, reload }: { moving: Set<number>; onShow: (leg: number) => void; reload: () => unknown }) {
  const { can, user } = useApp(), act = useAct(), [area, setArea] = useState(""), [show, setShow] = useState<"open" | "mine" | "done">("open"), [all, setAll] = useState(false), [solve, setSolve] = useState<Any>(null), view = useView("alerts", show === "done" ? { done: 1 } : {}, 30), both = () => Promise.all([view.reload(), reload()]), work = can("alert.work");
  return <Panel title="Alerts" pad={false} className="mon-alerts" actions={<Segments label="Which alerts" value={show} onChange={(v) => { setShow(v); setAll(false); setArea(""); }} options={[{ key: "open", label: "Open" }, ...(work ? [{ key: "mine" as const, label: "Mine" }] : []), { key: "done", label: "Resolved" }]} />}>
    <Loaded view={view}>{(d: Any) => {
      const rows = (d.rows as Any[]).filter((a) => show !== "mine" || a.owner_id === user.id), areas = Object.keys(AREA).map((k) => ({ key: k, label: AREA[k], n: rows.filter((a) => a.area === k).length })).filter((a) => a.n), some = rows.filter((a) => !area || a.area === area), list = all ? some : some.slice(0, FIRST);
      return <>{areas.length > 1 && <Tabs value={area} onChange={(v) => { setArea(v); setAll(false); }} tabs={[{ key: "", label: "All", n: rows.length }, ...areas]} />}
        {!some.length && <Empty title={show === "done" ? "Nothing resolved yet" : show === "mine" ? "You have taken no alerts" : "No open alerts"}>{show === "open" ? "The agents keep watching. Anything that needs a person appears here." : show === "mine" ? "Take one from the open list to work on it." : "Alerts appear here once someone says what they did."}</Empty>}
        <div className="rows">{list.map((a) => <article key={a.id} className="mon-alert"><div className="grow stack tight">
          <div className="row wrap tight"><SeverityBadge severity={a.severity} />{a.status === "working" && <Badge tone="info">{a.owner_id === user.id ? "You are on it" : `${a.owner ?? "Someone"} is on it`}</Badge>}</div>
          <h3>{a.load_id ? <Link href={`/loads/${a.load_id}`}>{a.title}</Link> : a.title}</h3>{a.detail && <p className="small muted">{a.detail}</p>}
          {show === "done" ? <p className="small"><b className="strong">Done:</b> {a.resolution || "No note"} <span className="muted">{a.owner ? `${a.owner}, ` : ""}{ago(a.resolved_at)}</span></p> : a.suggestion && <p><b className="strong">Next:</b> {a.suggestion}</p>}
          <p className="small faint">Raised by {a.raised_by?.endsWith(" agent") ? `the ${a.raised_by[0].toLowerCase()}${a.raised_by.slice(1)}` : a.raised_by || "LogiSense"} <When at={a.created_at} />{a.partner && a.partner_phone && show !== "done" ? <>. {a.partner}: <a href={`tel:${a.partner_phone.replace(/\s/g, "")}`}>{a.partner_phone}</a></> : "."}</p></div>
          {show !== "done" && <div className="mon-do noprint">
            {work && a.owner_id !== user.id && (!a.owner_id || can("inbox.assign")) && <Button small onClick={() => act("alert.take", { id: a.id }, { done: "It is yours now", reload: both })}>{a.owner_id ? "Take over" : "Take it"}</Button>}
            {work && <Button small onClick={() => setSolve(a)}>Resolve</Button>}
            {a.leg_id && moving.has(a.leg_id) && <Button small onClick={() => onShow(a.leg_id)}>Show on map</Button>}
            {a.message_id && can("inbox.view") && <Link className="btn small" href={`/inbox?tab=all&open=${a.message_id}`}>Answer it</Link>}
            {a.voyage_id && can("plan.edit", "plan.approve", "load.view_all") && <Link className="btn small" href={`/ships?open=${a.voyage_id}`}>See the ship</Link>}
            {a.area === "partner" && a.partner_id && <Link className="btn small" href={`/partners?open=${a.partner_id}`}>See the partner</Link>}</div>}
        </article>)}</div>
        {some.length > list.length && <div className="empty"><Button small onClick={() => setAll(true)}>Show all {some.length}</Button></div>}</>; }}</Loaded>
    {solve && <Say title="What did you do about it?" text={solve.title} label="What was done" confirm="Resolve" onClose={() => setSolve(null)} onSay={(how) => act("alert.resolve", { id: solve.id, how }, { done: "Alert resolved", reload: both })} />}
  </Panel>;
}
