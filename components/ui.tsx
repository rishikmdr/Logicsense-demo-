"use client";
/** LogiSense interface kit. Every screen is built from these pieces, so all pages look and behave the same.
 *  Data:    const { data, error, loading, reload } = useView("loads", { q });         GET /api/view/loads?q=…
 *  Actions: const act = useAct();  await act("quote.create", { load_id }, { done: "Quote made", reload });   shows errors, asks for a reason, reports approvals
 *  Person:  const { user, can, lists } = useApp();   can("profit.view") */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Info, Loader2, OctagonAlert, ShieldCheck, ShieldX, X } from "lucide-react";
import type { User } from "@/lib/core";

export type Any = any;
export type Tone = "good" | "warn" | "serious" | "bad" | "info" | "";

/* ------------------------------ Formatting ------------------------------ */
const nf = (d = 0) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: d });
export const num = (n: Any, d = 1) => (n == null || n === "" ? "—" : nf(d).format(Number(n)));
export const inr = (n: Any) => (n == null ? "—" : "₹" + nf(0).format(Number(n)));
/** Short money for headlines: ₹3.42 crore. Give the full figure in a title or table. */
export const inrShort = (n: Any) => { if (n == null) return "—"; const v = Number(n), a = Math.abs(v); return a >= 1e7 ? `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v / 1e7)} crore` : a >= 1e5 ? `₹${nf(1).format(v / 1e5)} lakh` : inr(v); };
export const cash = (n: Any, cur = "INR") => (n == null ? "—" : cur === "INR" ? inr(n) : `${cur} ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(n))}`);
const at = (v: Any) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + "T06:30:00Z") : new Date(v));
const TZ = "Asia/Kolkata";
export const date = (v: Any, year = false) => (v ? at(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year || at(v).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}), timeZone: TZ }) : "—");
export const dateTime = (v: Any) => (v ? at(v).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "—");
/** "3 hours ago", "in 2 days" */
export const ago = (v: Any) => { if (!v) return "—"; const s = (Date.now() - +at(v)) / 1000, a = Math.abs(s), w = a < 60 ? "" : a < 3600 ? `${Math.round(a / 60)} min` : a < 86400 ? `${Math.round(a / 3600)} hour${Math.round(a / 3600) === 1 ? "" : "s"}` : `${Math.round(a / 86400)} day${Math.round(a / 86400) === 1 ? "" : "s"}`; return !w ? "just now" : s > 0 ? `${w} ago` : `in ${w}`; };
export const STAGE: Record<string, [string, Tone]> = { enquiry: ["Enquiry", "info"], quoted: ["Quoted", "info"], booked: ["Booked", "info"], planned: ["Planned", "info"], moving: ["Moving", "good"], delivered: ["Delivered", "good"], invoiced: ["Invoiced", "good"], closed: ["Closed", ""], lost: ["Lost", ""], cancelled: ["Cancelled", ""] };
export const SEVERITY: Record<string, [string, Tone]> = { info: ["For information", "info"], warning: ["Watch", "warn"], serious: ["Serious", "serious"], critical: ["Critical", "bad"] };
export const MODE: Record<string, string> = { road: "Road", rail: "Rail", sea: "Sea", air: "Air", pipeline: "Pipeline" };

/* ------------------------------ App context ------------------------------ */
interface Toast { id: number; text: string; bad?: boolean }
interface App { user: User; can: (...p: string[]) => boolean; lists: Any; counts: Any; refreshCounts: () => void; refreshLists: () => void; toast: (text: string, bad?: boolean) => void; ask: (d: Dialog) => Promise<string | null> }
interface Dialog { title: string; text?: ReactNode; label?: string; needText?: boolean; confirm?: string; danger?: boolean; value?: string }
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

async function call(url: string, init?: RequestInit): Promise<Any> {
  let r: Response; try { r = await fetch(url, init); } catch { throw Object.assign(new Error("LogiSense can't be reached. Check your connection and try again."), { status: 0 }); }
  const b = await r.json().catch(() => ({})); if (r.status === 401 && !url.startsWith("/api/auth")) { location.href = `/sign-in?back=${encodeURIComponent(location.pathname + location.search)}`; return new Promise(() => {}); }
  if (!r.ok) throw Object.assign(new Error(b.error ?? "Something went wrong. Try again."), b, { status: r.status }); return b;
}
export const post = (url: string, body: Any) => call(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
export const upload = (url: string, form: FormData) => call(url, { method: "POST", body: form });

export function AppProvider({ user, children }: { user: User; children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]), [dialog, setDialog] = useState<(Dialog & { done: (v: string | null) => void }) | null>(null), [lists, setLists] = useState<Any>(null), [counts, setCounts] = useState<Any>({});
  const toast = useCallback((text: string, bad = false) => { const id = Date.now() + Math.random(); setToasts((t) => [...t.slice(-2), { id, text, bad }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 9000 : 5000); }, []);
  const ask = useCallback((d: Dialog) => new Promise<string | null>((done) => setDialog({ ...d, done: (v) => { setDialog(null); done(v); } })), []);
  const refreshCounts = useCallback(() => { call("/api/view/counts").then(setCounts).catch(() => {}); }, []), refreshLists = useCallback(() => { call("/api/view/lists").then(setLists).catch(() => {}); }, []);
  useEffect(() => { refreshLists(); refreshCounts(); const t = setInterval(() => { if (!document.hidden) refreshCounts(); }, 45_000); return () => clearInterval(t); }, [refreshCounts, refreshLists]);
  const value = useMemo<App>(() => ({ user, can: (...p) => p.some((x) => user.permissions.includes(x)), lists: lists ?? { cargo: [], places: [], vendors: [], partners: [], people: [], branches: [], features: {}, fx: {}, loading: true }, counts, refreshCounts, refreshLists, toast, ask }), [user, lists, counts, refreshCounts, refreshLists, toast, ask]);
  // Messages sit in the browser's top layer, so an open window never hides them.
  const toastBox = useRef<HTMLDivElement>(null); useEffect(() => { const el = toastBox.current; if (!el?.showPopover) return; if (el.matches(":popover-open")) el.hidePopover(); if (toasts.length) el.showPopover(); }, [toasts]);
  return <Ctx.Provider value={value}>{children}
    {dialog && <AskDialog {...dialog} />}
    <div ref={toastBox} popover="manual" className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast${t.bad ? " bad" : ""}`}>{t.bad ? <OctagonAlert size={18} /> : <CheckCircle2 size={18} />}<span>{t.text}</span><button aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X size={16} /></button></div>)}</div>
  </Ctx.Provider>;
}
function AskDialog({ title, text, label, needText, confirm, danger, value, done }: Dialog & { done: (v: string | null) => void }) {
  const [v, setV] = useState(value ?? "");
  return <Modal title={title} onClose={() => done(null)} footer={<><button className="btn" onClick={() => done(null)}>Cancel</button><button className={`btn ${danger ? "danger" : "primary"}`} disabled={needText && v.trim().length < 3} onClick={() => done(v.trim() || "yes")}>{confirm ?? "Continue"}</button></>}>
    {text && <div className="muted">{text}</div>}{needText && <Field label={label ?? "Reason"}><textarea autoFocus value={v} onChange={(e) => setV(e.target.value)} /></Field>}</Modal>;
}

/** Load a page's data. `every` refreshes it quietly in the background, in seconds. */
export function useView<T = Any>(name: string | null, params: Record<string, Any> = {}, every = 0) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)])), url = name ? `/api/view/${name}?${new URLSearchParams(clean)}` : null;
  const [s, set] = useState<{ url: string | null; data: T | null; error: Any; loading: boolean }>({ url: null, data: null, error: null, loading: true }), latest = useRef(url); latest.current = url;
  const reload = useCallback(async () => { if (!url) return; try { const data = await call(url); if (latest.current === url) set({ url, data, error: null, loading: false }); } catch (error) { if (latest.current === url) set((o) => ({ url, data: o.url === url ? o.data : null, error, loading: false })); } }, [url]);
  useEffect(() => { set((o) => ({ ...o, loading: true })); reload(); if (!every) return; const t = setInterval(() => { if (!document.hidden) reload(); }, every * 1000); return () => clearInterval(t); }, [reload, every]);
  return { data: s.data, error: s.error, loading: s.loading || s.url !== url, reload };
}
interface ActOptions { done?: string | ((result: Any) => string); reload?: () => unknown; reason?: string; quiet?: boolean }
/** Run one action. Resolves to its result, or null when it did not happen. Rules that need a reason or approval are handled here. */
export function useAct() {
  const { toast, ask, refreshCounts } = useApp();
  return useCallback(async (name: string, args: Any = {}, o: ActOptions = {}): Promise<Any> => {
    let reason = o.reason ?? "";
    for (;;) {
      try {
        const r = await post(`/api/cmd/${name}`, { args, reason });
        if (r.approval) { toast(r.message); await o.reload?.(); refreshCounts(); return null; }
        if (!o.quiet) toast(typeof o.done === "function" ? o.done(r.result) : o.done ?? "Saved"); for (const w of r.warnings ?? []) toast(w, true);
        await o.reload?.(); refreshCounts(); return r.result ?? true;
      } catch (e: Any) {
        if (e.status === 428 && e.needsReason) {
          const v = await ask({ title: e.canOverride ? "Go ahead with a reason?" : "This needs approval", text: <div className="stack tight">{(e.breaches ?? []).map((b: Any, i: number) => <p key={i}><b className="strong">{b.name}.</b> {b.detail}</p>)}<p>{e.canOverride ? "You may continue. Your reason is kept in the history." : "Say why, and it goes to someone who can approve it."}</p></div>, label: "Reason", needText: true, confirm: e.canOverride ? "Continue" : "Ask for approval" });
          if (!v) return null; reason = v; continue;
        }
        if (e.mustChange) { location.href = "/password"; return null; }
        toast(e.message, true); return null;
      }
    }
  }, [toast, ask, refreshCounts]);
}

/* ------------------------------ Pieces ------------------------------ */
export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  useEffect(() => { if (typeof title === "string") document.title = `${title} · LogiSense`; }, [title]);
  return <div className="pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="row wrap noprint">{children}</div>}</div>;
}
export function Panel({ title, actions, children, pad = true, footer, className = "" }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; pad?: boolean; footer?: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{(title || actions) && <header><h2>{title}</h2>{actions}</header>}{pad ? <div className="body">{children}</div> : children}{footer && <footer>{footer}</footer>}</section>;
}
export function Badge({ tone = "", children, plain }: { tone?: Tone; children: ReactNode; plain?: boolean }) { return <span className={`badge ${tone}${plain ? " plain" : ""}`}>{children}</span>; }
export const StageBadge = ({ stage }: { stage: string }) => <Badge tone={STAGE[stage]?.[1]}>{STAGE[stage]?.[0] ?? stage}</Badge>;
export const SeverityBadge = ({ severity }: { severity: string }) => <Badge tone={SEVERITY[severity]?.[1]}>{SEVERITY[severity]?.[0] ?? severity}</Badge>;
const ICON = { good: CheckCircle2, warn: AlertTriangle, serious: AlertTriangle, bad: OctagonAlert, info: Info, "": Info };
export function Note({ tone = "", children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) { const I = ICON[tone]; return <div className={`note ${tone}`}><I size={17} /><div className="grow">{children}</div>{action}</div>; }
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <div className="empty"><b>{title}</b>{children}</div>; }
export function Stat({ label, value, detail, href, title, onClick }: { label: string; value: ReactNode; detail?: ReactNode; href?: string; title?: string; onClick?: () => void }) {
  const inside = <><span className="k">{label}</span><span className="v">{value}</span>{detail && <span className="d">{detail}</span>}</>;
  return href ? <Link className="stat" href={href} title={title}>{inside}</Link> : onClick ? <button className="stat" title={title} onClick={onClick}>{inside}</button> : <div className="stat" title={title}>{inside}</div>;
}
/** Wrap a page's content: shows a calm loading state, a readable error with a way to try again, or the content. */
export function Loaded<T>({ view, children }: { view: { data: T | null; error: Any; loading: boolean; reload: () => unknown }; children: (data: T) => ReactNode }) {
  if (view.data) return <>{children(view.data)}</>;
  if (view.error) return <Note tone="bad" action={view.error.status !== 403 && view.error.status !== 404 ? <button className="btn small" onClick={() => view.reload()}>Try again</button> : undefined}>{view.error.message}</Note>;
  return <div className="stack" aria-busy="true" aria-label="Loading">{[72, 100, 88, 94, 60].map((w, i) => <div key={i} className="skel" style={{ width: `${w}%`, height: i ? 16 : 26 }} />)}</div>;
}
export function Button({ onClick, children, kind = "", small, disabled, title, icon, type = "button" }: { onClick?: () => unknown; children?: ReactNode; kind?: "primary" | "quiet" | "danger" | ""; small?: boolean; disabled?: boolean; title?: string; icon?: ReactNode; type?: "button" | "submit" }) {
  const [busy, setBusy] = useState(false), live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  return <button type={type} title={title} aria-label={children ? undefined : title} className={`btn ${kind}${small ? " small" : ""}${children ? "" : " icon"}`} disabled={disabled || busy} onClick={onClick && (async () => { setBusy(true); try { await onClick(); } finally { if (live.current) setBusy(false); } })}>{busy ? <Loader2 size={16} className="spin" /> : icon}{children}</button>;
}
export function Field({ label, hint, children, span }: { label: ReactNode; hint?: ReactNode; children: ReactNode; span?: boolean }) { return <label className="field" style={span ? { gridColumn: "1 / -1" } : undefined}><span className="label">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>; }
export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(); useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={wide ? "wide" : ""} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}><header><h2 id={id}>{title}</h2><button className="btn icon small quiet" aria-label="Close" onClick={onClose}><X size={18} /></button></header><div className="body">{children}</div>{footer && <footer>{footer}</footer>}</dialog>;
}
export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: string; n?: number }[]; value: string; onChange: (k: string) => void }) {
  // On a narrow screen the chosen tab may sit out of view: slide the strip, never the page.
  const strip = useRef<HTMLDivElement>(null); useEffect(() => { const s = strip.current, on = s?.querySelector<HTMLElement>("[aria-selected=true]"); if (s && on) { const a = s.getBoundingClientRect(), b = on.getBoundingClientRect(); if (b.left < a.left || b.right > a.right) s.scrollLeft += b.left - a.left - (a.width - b.width) / 2; } }, [value, tabs.length]);
  const keys = (e: React.KeyboardEvent) => { const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key], i = tabs.findIndex((t) => t.key === value); if (!step || i < 0) return; e.preventDefault(); const to = (i + step + tabs.length) % tabs.length; onChange(tabs[to].key); (strip.current?.children[to] as HTMLElement | undefined)?.focus(); };
  return <div className="tabs" role="tablist" ref={strip} onKeyDown={keys}>{tabs.map((t) => <button type="button" key={t.key} role="tab" tabIndex={t.key === value || (!tabs.some((x) => x.key === value) && t === tabs[0]) ? 0 : -1} aria-selected={t.key === value} onClick={() => onChange(t.key)}>{t.label}{t.n ? <span className="n">{t.n}</span> : null}</button>)}</div>; }
export function Segments<T extends string>({ options, value, onChange, label }: { options: { key: T; label: string }[]; value: T; onChange: (k: T) => void; label: string }) { return <div className="segs" role="group" aria-label={label}>{options.map((o) => <button type="button" key={o.key} aria-pressed={o.key === value} onClick={() => onChange(o.key)}>{o.label}</button>)}</div>; }

export interface Col<R = Any> { key: string; label: string; num?: boolean; render?: (r: R) => ReactNode; sort?: (r: R) => Any; hideOnPhone?: boolean }
/** Sortable table that turns into cards on a phone. */
export function Table<R extends Any>({ cols, rows, href, onRow, empty = "Nothing here yet.", rowKey, limit = 100 }: { cols: Col<R>[]; rows: R[]; href?: (r: R) => string; onRow?: (r: R) => void; empty?: ReactNode; rowKey?: (r: R) => string | number; limit?: number }) {
  const router = useRouter(), [by, setBy] = useState<{ key: string; down: boolean } | null>(null), [shown, setShown] = useState(limit), c = by && cols.find((x) => x.key === by.key);
  const list = useMemo(() => { if (!c || !by) return rows; const f = (r: Any) => (c.sort ? c.sort(r) : r[c.key]); return [...rows].sort((a, b) => { const x = f(a), y = f(b); if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; const n = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true }); return by.down ? -n : n; }); }, [rows, by, c]);
  if (!rows.length) return <div className="empty">{empty}</div>;
  return <><div className="scroll"><table className="cards"><thead><tr>{cols.map((x) => <th key={x.key} className={x.num ? "num" : ""} aria-sort={by?.key === x.key ? (by.down ? "descending" : "ascending") : undefined}><button onClick={() => setBy((o) => (o?.key === x.key ? { key: x.key, down: !o.down } : { key: x.key, down: !!x.num }))}>{x.label}{by?.key === x.key && <ChevronDown size={13} style={{ transform: by.down ? "" : "rotate(180deg)" }} />}</button></th>)}</tr></thead>
    <tbody>{list.slice(0, shown).map((r: Any, i) => { const go = href ? () => router.push(href(r)) : onRow ? () => onRow(r) : undefined; return <tr key={rowKey ? rowKey(r) : r.id ?? i} data-link={go ? "" : undefined} onClick={go && ((e) => { if (!(e.target as HTMLElement).closest("a,button,input,label,select")) go(); })}>{cols.map((x, k) => { const v = x.render ? x.render(r) : r[x.key]; return <td key={x.key} className={x.num ? "num" : ""} data-label={k && v !== "" && v != null ? x.label : undefined}>{k === 0 && href ? <Link href={href(r)}>{v}</Link> : k === 0 && onRow ? <button className="btn quiet small" style={{ padding: 0, minHeight: 0, textAlign: "left" }} onClick={() => onRow(r)}>{v}</button> : v}</td>; })}</tr>; })}</tbody></table></div>
    {list.length > shown && <div className="empty"><button className="btn small" onClick={() => setShown((n) => n + limit)}>Show {Math.min(limit, list.length - shown)} more of {list.length}</button></div>}</>;
}
/** Type to find one of many: vendors, places, partners, cargo. `create` lets the person use a new name. */
export function Picker({ options, value, onChange, placeholder = "Type to find", create, id }: { options: { id: number; name: string; sub?: string }[]; value: number | null; onChange: (id: number | null, name?: string) => void; placeholder?: string; create?: boolean; id?: string }) {
  const picked = options.find((o) => o.id === value), [t, setT] = useState<string | null>(null), [on, setOn] = useState(0), box = useRef<HTMLDivElement>(null), list = useId(), shown = t ?? picked?.name ?? "";
  const hits = useMemo(() => { const q = (t ?? "").trim().toLowerCase(); return options.filter((o) => !q || o.name.toLowerCase().includes(q) || o.sub?.toLowerCase().includes(q)).sort((a, b) => +b.name.toLowerCase().startsWith(q) - +a.name.toLowerCase().startsWith(q)).slice(0, 40); }, [options, t]);
  const fresh = create && t && t.trim().length > 1 && !options.some((o) => o.name.toLowerCase() === t.trim().toLowerCase()), total = hits.length + (fresh ? 1 : 0);
  const choose = (i: number) => { if (i < hits.length) onChange(hits[i].id, hits[i].name); else onChange(null, t!.trim()); if (i < hits.length) setT(null); else setMade(t!.trim()); setOpen(false); };
  const [open, setOpen] = useState(false), [made, setMade] = useState("");
  useEffect(() => { if (value) setMade(""); }, [value]);
  return <div ref={box} style={{ position: "relative" }} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) { setOpen(false); if (t !== null && t.trim() === "") { onChange(null); setMade(""); } setT(null); } }}>
    <input id={id} role="combobox" aria-expanded={open} aria-controls={list} autoComplete="off" value={t ?? (made && !value ? made : shown)} placeholder={placeholder} onFocus={(e) => { setOpen(true); setOn(0); e.target.select(); }} onChange={(e) => { setT(e.target.value); setOpen(true); setOn(0); }} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setOn((i) => Math.min(total - 1, i + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setOn((i) => Math.max(0, i - 1)); } else if (e.key === "Enter" && open && total) { e.preventDefault(); choose(on); } else if (e.key === "Escape" && open) { e.stopPropagation(); e.preventDefault(); setOpen(false); } }} />
    {open && total > 0 && <div className="pop" id={list} role="listbox" style={{ left: 0, right: 0, top: "calc(100% + 4px)" }}>{hits.map((o, i) => <button type="button" key={o.id} role="option" aria-selected={o.id === value} data-on={i === on} className="item" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)}><span className="grow">{o.name}</span>{o.sub && <span className="small faint">{o.sub}</span>}</button>)}{fresh && <button type="button" className="item" data-on={on === hits.length} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(hits.length)}>Add “{t}” as new</button>}</div>}
  </div>;
}
/** Shows which agent did the work and that the QA agent passed it. Click to see the checks. Give it the `stamp` that comes with every piece of agent work. */
export function QaStamp({ stamp }: { stamp?: Any }) {
  const [open, setOpen] = useState(false); if (!stamp) return null;
  const held = stamp.qa === "held", name = AGENT[stamp.agent] ?? "Agent", team = (stamp.team ?? []) as string[];
  return <><button type="button" className={`stamp${held ? " held" : ""}`} onClick={() => setOpen(true)}>{held ? <ShieldX size={15} /> : <ShieldCheck size={15} />}<span>{team.length ? team.join(", ") : name}. {held ? "Held back by the QA agent" : stamp.qa === "corrected" ? "Corrected, then passed by the QA agent" : "Passed by the QA agent"}</span></button>
    {open && <Modal title="How this was checked" onClose={() => setOpen(false)}><dl className="facts"><div><dt>Done by</dt><dd>{team.length ? `${name} with ${team.join(", ")}` : name}</dd></div><div><dt>Worked on</dt><dd>{stamp.by === "Claude" ? "Claude" : "Built-in method, without Claude"}</dd></div><div><dt>Checked by</dt><dd>{stamp.qa_by}</dd></div><div><dt>Fact checks</dt><dd>{stamp.checks} run</dd></div><div><dt>Tries</dt><dd>{stamp.attempts}</dd></div></dl>{stamp.notes?.length ? <ul className="stack tight">{stamp.notes.map((n: string, i: number) => <li key={i} className="note"><span>{n}</span></li>)}</ul> : <p className="muted">The QA agent found nothing to correct.</p>}</Modal>}</>;
}
export const AGENT: Record<string, string> = { coordinator: "Coordinator", intake: "Intake agent", duplicate: "Duplicate agent", pricing: "Pricing agent", planning: "Planning agent", tracking: "Tracking agent", partner: "Partner agent", finance: "Finance agent", qa: "QA agent" };
/** Pages read filters from the address, so a view can be shared and the back button works. */
export function useQuery(): [URLSearchParams, (change: Record<string, string | null>) => void] {
  const path = usePathname(), q = useSearchParams();
  // Changes the address at once, so two quick clicks never undo each other.
  return [q as unknown as URLSearchParams, useCallback((change) => { const n = new URLSearchParams(location.search); for (const [k, v] of Object.entries(change)) if (v == null || v === "") n.delete(k); else n.set(k, v); history.replaceState(null, "", `${path}${n.size ? `?${n}` : ""}`); }, [path])];
}
