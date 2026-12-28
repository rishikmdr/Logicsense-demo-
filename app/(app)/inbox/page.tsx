"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Paperclip, Plus, Search } from "lucide-react";
import { ago, Badge, Button, Empty, Loaded, PageHead, Tabs, useApp, useQuery, useView, type Any } from "@/components/ui";
import { ImportButton } from "@/components/import-dialog";
import { AddMessage } from "./add";
import { CHANNEL, Open } from "./open";

const EMPTY: Record<string, [string, string]> = { new: ["Nothing is waiting", "Every message has been answered or made into an enquiry."], mine: ["Nothing is yours right now", "Messages you take or add show up here."], late: ["Nothing is late", "Every waiting message is still within its reply time."], updates: ["No partner updates", "Messages from drivers and partners show up here."], all: ["No messages", "Add one, or change the search."] };
export function due(m: Any): [string, string] { if (m.enquiry_id) return ["Enquiry made", "muted"]; if (m.status === "closed") return [m.partner_id || m.partner ? "Used or set aside" : "Set aside", "muted"]; if (m.answered_at) return ["Answered", "muted"]; const late = +new Date(m.reply_by) < Date.now(); return late ? [`Late, due ${ago(m.reply_by)}`, "bad strong"] : [`Reply ${ago(m.reply_by)}`, "muted"]; }
export default function Inbox() {
  const { can, counts } = useApp(), [q, setQ] = useQuery(), tab = q.get("tab") ?? "new", channel = q.get("channel") ?? "", text = q.get("q") ?? "", open = Number(q.get("open")) || 0, [find, setFind] = useState(text), [limit, setLimit] = useState(60), [adding, setAdding] = useState(q.get("add") === "1"), [first, setFirst] = useState({ for: "", id: 0 });
  const view = useView("inbox", { tab, channel, q: text, limit }, 30);
  useEffect(() => { if (find === text) return; const t = setTimeout(() => setQ({ q: find }), 300); return () => clearTimeout(t); }, [find, text, setQ]);
  const to = (id: number) => { const n = new URLSearchParams(q.toString()); n.set("open", String(id)); n.delete("add"); return `/inbox?${n}`; }, d = view.data as Any;
  // On a wide screen the first message opens by itself. It stays put when new messages arrive, so nobody loses their place.
  const list = `${tab}|${channel}|${text}`, show = open || (first.for === list ? first.id : 0);
  useEffect(() => { if (open) { setFirst({ for: list, id: open }); return; } if (first.for !== list && view.data && !view.loading && matchMedia("(min-width: 1101px)").matches) setFirst({ for: list, id: (view.data as Any).rows[0]?.id ?? 0 }); }, [list, open, view.data, view.loading, first.for]);
  const next = () => { const rows = (d?.rows ?? []).filter((r: Any) => r.id !== show && r.status === "new"); setQ({ open: rows[0] ? String(rows[0].id) : null }); };
  return <><PageHead title="Inbox" sub="Every message in one place. Read it, turn it into an enquiry, or answer it."><ImportButton kind="messages" reload={view.reload} />{can("inbox.work") && <Button kind="primary" icon={<Plus size={17} />} onClick={() => setAdding(true)}>Add a message</Button>}</PageHead>
    <Tabs value={tab} onChange={(k) => setQ({ tab: k === "new" ? null : k, open: null })} tabs={[{ key: "new", label: "Waiting", n: counts.inbox }, { key: "late", label: "Late", n: d?.late }, { key: "mine", label: "Mine" }, { key: "updates", label: "From partners" }, { key: "all", label: "All" }]} />
    <div className="desk" data-open={open > 0}>
      <section className="panel desk-list" aria-label="Messages"><div className="stack tight" style={{ padding: 12, borderBottom: "1px solid var(--line)" }}><div className="find" style={{ maxWidth: "none" }}><Search size={17} /><input type="search" aria-label="Search messages" placeholder="Search messages" value={find} onChange={(e) => setFind(e.target.value)} /></div><select aria-label="Channel" value={channel} onChange={(e) => setQ({ channel: e.target.value, open: null })}><option value="">Every channel</option>{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {d ? d.rows.length ? <><div className="rows">{d.rows.map((m: Any) => { const [when, tone] = due(m); return <Link key={m.id} href={to(m.id)} scroll={false} aria-current={m.id === show ? "true" : undefined}><div className="stack tight grow" style={{ gap: 3 }}><div className="row tight"><span className="strong grow cut">{m.vendor ?? m.partner ?? (m.sender_name || "Unknown sender")}</span>{m.files > 0 && <Paperclip size={14} aria-label={`${m.files} file${m.files > 1 ? "s" : ""}`} />}<span className="small faint nowrap">{ago(m.received_at)}</span></div>
          {m.subject && <span className="small cut">{m.subject}</span>}<span className="small muted desk-clamp">{m.preview}</span><div className="row tight wrap small"><span className={tone}>{when}</span><span className="faint">{CHANNEL[m.channel] ?? m.channel}{m.account === "personal" ? ", personal account" : ""}</span>{m.partner && <Badge plain>Partner</Badge>}{m.load_ref && <Badge plain>{m.load_ref}</Badge>}{m.owner && <span className="faint">{m.owner.replace(" Example", "")}</span>}</div></div></Link>; })}</div>
          {d.total > d.rows.length && <div className="empty"><Button small onClick={() => setLimit((n) => n + 60)}>Show more of {d.total}</Button></div>}</> : <Empty title={text || channel ? "Nothing matches" : EMPTY[tab]?.[0] ?? "No messages"}>{text || channel ? <Button small onClick={() => { setFind(""); setQ({ q: null, channel: null }); }}>Clear the search</Button> : EMPTY[tab]?.[1]}</Empty> : <div style={{ padding: 14 }}><Loaded view={view}>{() => null}</Loaded></div>}
      </section>
      <div className="desk-open">{show ? <Open key={show} id={show} back={() => { setFirst({ for: list, id: 0 }); setQ({ open: null }); }} onChange={view.reload} next={next} /> : <section className="panel"><Empty title="Choose a message">It opens here, with what the intake agent read beside it.</Empty></section>}</div>
    </div>
    {adding && <AddMessage onClose={() => { setAdding(false); setQ({ add: null }); }} onDone={(id) => { setAdding(false); setQ({ open: String(id), add: null, tab: "mine" }); view.reload(); }} />}</>;
}
