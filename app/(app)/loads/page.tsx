"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Download } from "lucide-react";
import { Badge, cash, date, Empty, Loaded, num, PageHead, Panel, Segments, STAGE, StageBadge, Tabs, useApp, useQuery, useView, type Any } from "@/components/ui";
import { day0, FINISHED, OPEN_STAGES, quantity, where } from "@/components/load-kit";

const SIZE = 50, FILTERS = ["q", "branch", "owner", "cargo", "trouble"] as const;
const SORTS: [string, string][] = [["", "Newest first"], ["deliver", "Deliver by, soonest"], ["ready", "Cargo ready, soonest"], ["-alerts", "Most alerts"], ["-vendors", "Most vendors asking"], ["-changed", "Changed most recently"]];
const COLS: [string, string][] = [["ref", "Load"], ["stage", "Stage"], ["quantity", "Quantity"], ["vendors", "Vendors asking"], ["owner", "Run by"], ["", "Where it is now"], ["deliver", "Deliver by"], ["alerts", "Trouble"]];
const late = (l: Any) => !!l.deliver_by && l.deliver_by < day0() && !["delivered", "invoiced", ...FINISHED].includes(l.stage);

export default function Loads() {
  const { can, lists } = useApp(), [q, setQ] = useQuery(), get = (k: string) => q.get(k) ?? "", stage = get("stage"), sort = get("sort"), page = Math.max(1, Number(get("page")) || 1), board = get("show") === "board";
  const filters = Object.fromEntries(FILTERS.map((k) => [k, get(k)])), set = (c: Record<string, string | null>) => setQ({ page: null, ...c }), filtered = FILTERS.some((k) => get(k));
  const view = useView("loads", { ...filters, stage, sort, limit: board ? 1 : SIZE, offset: board ? 0 : (page - 1) * SIZE }, 60);
  const [t, setT] = useState(get("q")); useEffect(() => { if (t === get("q")) return; const x = setTimeout(() => set({ q: t }), 300); return () => clearTimeout(x); }, [t]);
  const stages = view.data?.stages ?? {}, open = OPEN_STAGES.reduce((n, s) => n + (stages[s] ?? 0), 0), clear = () => { setT(""); set(Object.fromEntries(FILTERS.map((k) => [k, null]))); };
  const file = `/api/export/loads?${new URLSearchParams(Object.entries({ ...filters, stage, sort, open: "1" }).filter(([, v]) => v))}`;
  const by = (k: string) => set({ sort: sort === k ? `-${k}` : sort === `-${k}` ? null : k });
  return <><PageHead title="Load board" sub="Every load you look after. Open one to see what it needs next.">
      <Segments label="Show as" value={board ? "board" : "list"} onChange={(v) => set({ show: v === "board" ? "board" : null })} options={[{ key: "list", label: "List" }, { key: "board", label: "By stage" }]} />
      {can("export.data") && <a className="btn" href={file} title="Downloads up to 500 loads that match these filters"><Download size={16} />Excel</a>}
    </PageHead>
    <div className="filters noprint">
      <input type="search" aria-label="Search loads" placeholder="Load, cargo, place or vendor" value={t} onChange={(e) => setT(e.target.value)} />
      {can("load.view_all") && <select aria-label="Branch" value={get("branch")} onChange={(e) => set({ branch: e.target.value })}><option value="">All branches</option>{lists.branches.map((b: Any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
      <select aria-label="Person" value={get("owner")} onChange={(e) => set({ owner: e.target.value })}><option value="">Everyone</option>{lists.people.map((b: Any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select aria-label="Cargo" value={get("cargo")} onChange={(e) => set({ cargo: e.target.value })}><option value="">All cargo</option>{lists.cargo.map((b: Any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      {!board && <select aria-label="Order" value={SORTS.some(([k]) => k === sort) ? sort : "other"} onChange={(e) => set({ sort: e.target.value })}>{SORTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}{!SORTS.some(([k]) => k === sort) && <option value="other">By column</option>}</select>}
      <label className="row" style={{ minHeight: 42 }}><input type="checkbox" checked={!!get("trouble")} onChange={(e) => set({ trouble: e.target.checked ? "1" : null })} />Needs attention</label>
      {filtered && <button className="btn quiet" onClick={clear}>Clear filters</button>}
    </div>
    {board ? <div className="lboard">{OPEN_STAGES.map((s) => <Column key={s} stage={s} filters={filters} />)}</div> : <Panel pad={false} className="two-up lots">
      <Tabs value={stage} onChange={(k) => set({ stage: k })} tabs={[{ key: "", label: "All open", n: open }, ...[...OPEN_STAGES, ...FINISHED].map((s) => ({ key: s, label: STAGE[s][0], n: stages[s] }))]} />
      {view.error || !view.data ? <div className="body"><Loaded view={view}>{() => null}</Loaded></div> : !view.data.rows.length ? <Empty title="No loads here">{filtered ? <button className="btn" onClick={clear}>Clear filters</button> : <span>Loads start from enquiries in the inbox.</span>}</Empty> : <>
        <div className="scroll" style={{ opacity: view.loading ? 0.6 : 1 }}><table className="cards"><thead><tr>{COLS.map(([k, n]) => <th key={n} aria-sort={sort === k && k ? "ascending" : sort === `-${k}` ? "descending" : undefined}>{k ? <button onClick={() => by(k)}>{n}{(sort === k || sort === `-${k}`) && <ChevronDown size={13} style={{ transform: sort === k ? "rotate(180deg)" : "" }} />}</button> : n}</th>)}</tr></thead>
          <tbody>{view.data.rows.map((l: Any) => <Row key={l.id} l={l} />)}</tbody></table></div>
        <div className="row between wrap" style={{ padding: "11px 16px", borderTop: "1px solid var(--line)" }}><span className="small muted">{num((page - 1) * SIZE + 1)} to {num((page - 1) * SIZE + view.data.rows.length)} of {num(view.data.total)}</span>{view.data.total > SIZE && <div className="row"><button className="btn small" disabled={page < 2} onClick={() => setQ({ page: page > 2 ? String(page - 1) : null })}>Previous</button><button className="btn small" disabled={page * SIZE >= view.data.total} onClick={() => setQ({ page: String(page + 1) })}>Next</button></div>}</div></>}
    </Panel>}</>;
}
function Row({ l }: { l: Any }) {
  const { can } = useApp(), router = useRouter(), money = can("price.quote", "money.view", "profit.view");
  return <tr data-link="" onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button") && !getSelection()?.toString()) router.push(`/loads/${l.id}`); }}><td style={{ minWidth: 230 }}><Link className="strong" href={`/loads/${l.id}`}>{l.ref}</Link><div>{l.title}</div>{money && l.price ? <div className="small muted">{cash(l.price, l.currency ?? "INR")}{l.vendor ? `, ${l.vendor}` : ""}</div> : l.vendor ? <div className="small muted">{l.vendor}</div> : null}</td>
    <td data-label="Stage"><StageBadge stage={l.stage} />{l.parent_id && <div className="small muted">Part of a bigger load</div>}</td><td data-label="Quantity">{quantity(l)}</td><td data-label="Vendors asking">{l.vendors || "—"}</td>
    <td data-label="Run by"><span className="nowrap">{l.owner?.replace(" Example", "") ?? "Nobody yet"}</span><div className="small muted">{l.branch}</div></td><td data-label="Now">{where(l.leg, l.stage)}{l.leg?.eta && l.leg.status !== "planned" && <div className="small muted nowrap">Expected {date(l.leg.eta)}</div>}</td>
    <td data-label="Deliver by" className="nowrap">{date(l.deliver_by)}{late(l) && <div className="small bad strong">Late</div>}</td><td data-label={l.alerts || l.matches ? "Trouble" : undefined}><Trouble l={l} /></td></tr>;
}
const Trouble = ({ l }: { l: Any }) => l.alerts || l.matches ? <div className="stack tight" style={{ justifyItems: "start" }}>{l.alerts > 0 && <Badge tone="serious">{l.alerts} alert{l.alerts > 1 ? "s" : ""}</Badge>}{l.matches > 0 && <Badge tone="warn">Same load?</Badge>}</div> : null;
function Column({ stage, filters }: { stage: string; filters: Any }) {
  const [n, setN] = useState(12), v = useView("loads", { ...filters, stage, limit: n, sort: "deliver" }, 60), d = v.data;
  return <section className="lcol" aria-label={STAGE[stage][0]}><header><h2>{STAGE[stage][0]}</h2><span className="muted">{d ? num(d.total) : ""}</span></header>
    {v.error ? <div style={{ padding: 10 }}><Loaded view={{ ...v, data: null }}>{() => null}</Loaded></div> : !d ? <div style={{ padding: 14 }}><Loaded view={v}>{() => null}</Loaded></div> : !d.rows.length ? <p className="small muted" style={{ padding: 13 }}>No loads at this stage.</p> : <ul>{d.rows.map((l: Any) => <li key={l.id}><Link href={`/loads/${l.id}`}><span className="row between"><b className="strong">{l.ref}</b><span className={`small ${late(l) ? "bad strong" : "muted"}`}>{late(l) ? "Late, " : ""}{l.deliver_by ? `by ${date(l.deliver_by)}` : ""}</span></span><span>{l.title}</span><span className="small muted">{quantity(l)}{stage === "enquiry" || stage === "quoted" ? `. ${l.vendors} vendor${l.vendors === 1 ? "" : "s"}` : l.leg ? `. ${where(l.leg, stage)}` : ""}</span>{(l.alerts > 0 || l.matches > 0) && <span className="small serious strong row tight"><AlertTriangle size={14} />{[l.alerts && `${l.alerts} alert${l.alerts > 1 ? "s" : ""}`, l.matches && (l.alerts ? "may be the same as another" : "May be the same as another")].filter(Boolean).join(", ")}</span>}</Link></li>)}</ul>}
    {d && d.total > d.rows.length && <div style={{ padding: 8 }}><button className="btn quiet small" onClick={() => setN(n + 24)}>Show more</button></div>}</section>;
}
