"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, SendHorizontal } from "lucide-react";
import { ago, Button, Empty, Loaded, Note, PageHead, Panel, QaStamp, useAct, useApp, useView, type Any } from "@/components/ui";

const TRY: { need: string[]; q: string }[] = [
  { need: ["company.view"], q: "How are we doing this quarter against target?" }, { need: ["money.view"], q: "Who owes us money, and how much is overdue?" }, { need: ["load.view", "load.view_all"], q: "Which loads are running late?" },
  { need: ["plan.edit", "plan.approve"], q: "Which ships have free space?" }, { need: ["load.view", "load.view_all"], q: "What is moving to Mombasa?" }, { need: ["load.view", "partner.manage"], q: "Which partners arrive on time most often?" },
];
const REF = /\b((?:LD|EN|QT|INV|BK)-\d+(?:-\d+)?)\b/g;
export default function Page() { const { can } = useApp(); return can("ai.ask") ? <Ask /> : <><PageHead title="Ask" /><Note>This page is not part of your work. Ask an administrator if you need it.</Note></>; }
function Ask() {
  const { can } = useApp(), act = useAct(), past = useView("asked"), [text, setText] = useState(""), [busy, setBusy] = useState<{ q: string; at: number } | null>(null), [shown, setShown] = useState<Any>(null), [failed, setFailed] = useState(""), top = useRef<HTMLDivElement>(null), running = useRef(false);
  const go = async (q: string) => { q = q.trim(); if (q.length < 3 || running.current) return; running.current = true; setText(q); setFailed(""); setShown(null); setBusy({ q, at: Date.now() }); const r = await act("ask", { question: q }, { quiet: true, reload: past.reload }); running.current = false; setBusy(null); if (r?.answer) { setShown({ ...r, created_at: new Date().toISOString() }); setText(""); } else setFailed(q); };
  const ideas = TRY.filter((t) => can(...t.need)), rows = (Array.isArray(past.data) ? past.data : []) as Any[];
  return <><PageHead title="Ask" sub="Ask about loads, money, ships, partners or vendors in your own words. The agents look it up, and only in what you are allowed to see." />
    <form className="panel" onSubmit={(e) => { e.preventDefault(); go(text); }}><div className="body stack"><label className="field"><span className="label">Your question</span><textarea value={text} maxLength={1000} rows={2} style={{ minHeight: 64 }} placeholder="For example: where is LD-1622?" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(text); } }} /></label>
      <div className="row wrap between"><span className="small muted">It only looks things up. It never changes anything.</span><button className="btn primary" disabled={!!busy || text.trim().length < 3}>{busy ? <Loader2 size={16} className="spin" /> : <SendHorizontal size={16} />}Ask the agents</button></div></div></form>
    <div ref={top} className="stack" style={{ scrollMarginTop: 80 }} aria-live="polite">{busy && <Working {...busy} />}{failed && !busy && <Note tone="bad" action={<Button small onClick={() => go(failed)}>Try again</Button>}>That question was not answered. It is still in the box above.</Note>}{shown && <Answer r={shown} />}</div>
    {!busy && ideas.length > 0 && <div className="stack tight"><h2 id="try">Try one of these</h2><div className="ask-try" role="group" aria-labelledby="try">{ideas.map((i) => <button key={i.q} className="btn" onClick={() => go(i.q)}>{i.q}</button>)}</div></div>}
    <Panel title="Your earlier questions" pad={false}><Loaded view={past}>{() => { const list = rows.filter((r) => r.id !== shown?.id); return list.length ? <div className="rows">{list.map((r) => <button key={r.id} disabled={!!busy} onClick={() => { setShown(r); setFailed(""); top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><span className="grow"><b className="strong">{r.question}</b><span className="small muted cut" style={{ display: "block" }}>{plain(r.answer.text)}</span></span><span className="small faint nowrap">{ago(r.created_at)}</span></button>)}</div> : <Empty title={shown ? "No earlier questions" : "You have not asked anything yet"}>Your last 15 questions are kept here. Only you can see this list.</Empty>; }}</Loaded></Panel></>;
}
function Working({ q, at }: { q: string; at: number }) {
  const [s, set] = useState(0); useEffect(() => { const t = setInterval(() => set(Math.round((Date.now() - at) / 1000)), 1000); return () => clearInterval(t); }, [at]);
  return <Panel title={q}><div className="row top" aria-busy="true"><Loader2 size={20} className="spin" /><div className="stack tight grow"><p>The agents are looking it up. The QA agent checks the answer before you see it.</p><p className="small muted" aria-hidden="true">{s < 1 ? "Just started" : `${s} second${s === 1 ? "" : "s"} so far`}{s > 20 ? ". Long questions can take up to a minute." : ""}</p></div></div></Panel>;
}
function Answer({ r }: { r: Any }) {
  const a = r.answer, t = a.rows;
  return <Panel title={r.question} actions={<span className="small muted">{ago(r.created_at)}</span>} footer={<QaStamp stamp={r.stamp} />}><div className="stack"><Words text={a.text} />
    {t?.rows?.length > 0 && <Grid cols={t.cols} rows={t.rows} />}{a.note && <p className="small muted">{a.note}</p>}
    {a.links?.length > 0 && <div className="row wrap">{a.links.map((l: Any) => <Link key={l.href} className="btn" href={l.href}>{l.label}</Link>)}</div>}</div></Panel>;
}
const Grid = ({ cols, rows }: { cols: string[]; rows: (string | number)[][] }) => { const isNum = cols.map((_, k) => k > 0 && rows.every((x) => /^[₹−-]?[\d,.]+\s?%?$/.test(String(x[k] ?? "")))); return <div className="scroll"><table className="cards"><thead><tr>{cols.map((c, k) => <th key={k} className={isNum[k] ? "num" : ""}>{c}</th>)}</tr></thead><tbody>{rows.map((x, i) => <tr key={i}>{x.map((c, k) => <td key={k} className={isNum[k] ? "num" : ""} data-label={k ? cols[k] : undefined}>{linked(typeof c === "number" ? c.toLocaleString("en-IN") : String(c))}</td>)}</tr>)}</tbody></table></div>; };
const plain = (s: string) => s.replace(/\*\*|^#+\s*|^[-*]\s+/gm, "").replace(/\s+/g, " ");
/** Load numbers in an answer open the load. */
function linked(s: string): ReactNode { return s.split(REF).map((x, i) => (i % 2 ? <Ref key={i} t={x} /> : x)); }
function Ref({ t }: { t: string }) {
  const router = useRouter(), { toast } = useApp();
  return <a href={`/loads?q=${t}`} onClick={async (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const hit = await fetch(`/api/view/search?q=${t}`).then((r) => r.json()).then((h) => h.find?.((x: Any) => x.kind === "load")).catch(() => null); if (hit) router.push(hit.href); else toast(`${t} could not be opened from here.`, true); }}>{t}</a>;
}
/** Shows the plain text of an answer, with its lists, bold words and small tables. */
function Words({ text }: { text: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i} className="strong">{linked(x)}</b> : <span key={i}>{linked(x)}</span>)), out: ReactNode[] = [], lines = text.split("\n"), cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.replaceAll("**", "").trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim(); if (!l) continue;
    if (l.startsWith("|")) { const rows: string[][] = []; for (; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i])); i--; const [cols, ...rest] = rows; out.push(<Grid key={i} cols={cols} rows={rest.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)))} />); }
    else if (/^([-*•]|\d+\.)\s/.test(l)) { const items: string[] = []; for (; i < lines.length && /^\s*([-*•]|\d+\.)\s/.test(lines[i]); i++) items.push(lines[i].trim().replace(/^([-*•]|\d+\.)\s+/, "")); i--; out.push(<ul key={i}>{items.map((x, k) => <li key={k}>{bold(x)}</li>)}</ul>); }
    else if (/^#+\s/.test(l)) out.push(<h3 key={i}>{bold(l.replace(/^#+\s*/, ""))}</h3>); else out.push(<p key={i}>{bold(l)}</p>);
  }
  return <div className="ask-answer">{out}</div>;
}
