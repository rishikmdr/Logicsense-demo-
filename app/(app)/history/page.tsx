"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button, Empty, Loaded, Note, PageHead, Panel, Segments, Table, useApp, useQuery, useView, type Any } from "@/components/ui";

const FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const KINDS = [{ key: "", label: "Everything" }, { key: "overrides", label: "Exceptions and approvals" }, { key: "money", label: "Prices and money" }, { key: "admin", label: "Administration" }];
export default function History() {
  const { can } = useApp(), [q, setQ] = useQuery(), kind = q.get("kind") ?? "", find = q.get("q") ?? "", before = q.get("before"), [text, setText] = useState(find), view = useView("history", { q: find, kind, before });
  useEffect(() => { if (text === find) return; const t = setTimeout(() => setQ({ q: text, before: null }), 300); return () => clearTimeout(t); }, [text]);
  const download = `/api/export/history?${new URLSearchParams({ ...(find && { q: find }), ...(kind && { kind }) })}`;
  return <><PageHead title="History" sub="Who did what, when and why. LogiSense writes it by itself, and nobody can change or remove a line, not even an administrator.">{can("export.data") && <a className="btn" href={download} download><Download size={16} />Excel</a>}</PageHead>
    <div className="row wrap"><input type="search" aria-label="Find in the history" placeholder="Find a person, action or reason" style={{ maxWidth: 340 }} value={text} onChange={(e) => setText(e.target.value)} /><Segments label="What to show" value={kind} onChange={(k) => setQ({ kind: k, before: null })} options={KINDS} /></div>
    {before && <Note action={<Button small onClick={() => setQ({ before: null })}>Back to the newest</Button>}>You are looking at older history.</Note>}
    <Loaded view={view}>{(d: Any) => <Panel pad={false} footer={d.rows.length >= 100 ? <Button small onClick={() => { setQ({ before: String(d.rows.at(-1).id) }); scrollTo(0, 0); }}>Show older</Button> : undefined}>
      <Table rows={d.rows} cols={[{ key: "at", label: "When", render: (h: Any) => <span className="nowrap">{FMT.format(new Date(h.at))}</span> }, { key: "actor", label: "Who", render: (h: Any) => <button type="button" className="btn quiet small" style={{ padding: 0, minHeight: 0, textAlign: "left" }} title={`Show only ${h.actor}`} onClick={() => { setText(h.actor); setQ({ q: h.actor, before: null }); }}>{h.actor}</button> }, { key: "summary", label: "What", render: (h: Any) => <>{h.summary}{h.load_id && can("load.view", "load.view_all") && <> <Link className="nowrap" href={`/loads/${h.load_id}`}>Open load</Link></>}</> }, { key: "reason", label: "Why" }]} empty={<Empty title="Nothing matches">{find || kind ? "Try another word or show everything." : "Actions appear here as people work."}</Empty>} /></Panel>}</Loaded></>;
}
