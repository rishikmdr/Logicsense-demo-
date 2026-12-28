import { z } from "zod";
import { Problem, r2, today, TZ, view, type User } from "../core";
import { query, type Row } from "../db";
import { STAGE_LABEL } from "../catalog";
import { answer } from "../ai/claude";
import { agentWork, strayFigures } from "../ai/team";
import { convert } from "../words";
import { num, seesProfit } from "./work";

const START = Number(process.env.YEAR_START_MONTH ?? 4); // The financial year starts in April in India.
export const fy = (day: string) => { const y = +day.slice(0, 4), m = +day.slice(5, 7), start = m >= START ? y : y - 1; return { year: start, quarter: Math.floor(((m - START + 12) % 12) / 3) + 1 }; };
export const fyLabel = (y: number) => (START === 1 ? `${y}` : `${y}-${String((y + 1) % 100).padStart(2, "0")}`);
const ymd = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const quarterStart = (year: number, q: number) => ymd(year, START + (q - 1) * 3);
/** The same stretch of time one month, quarter or year earlier, so part-periods are compared fairly. */
function span(kind: "month" | "quarter" | "year", t: string) {
  const { year, quarter } = fy(t), from = kind === "month" ? t.slice(0, 7) + "-01" : kind === "quarter" ? quarterStart(year, quarter) : quarterStart(year, 1), back = kind === "month" ? 1 : kind === "quarter" ? 3 : 12;
  const shift = (d: string) => { const y = +d.slice(0, 4), m = +d.slice(5, 7) - back, last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return ymd(y, m, Math.min(+d.slice(8), last)); };
  return { from, to: t, prevFrom: shift(from), prevTo: shift(t) };
}
/** Delivered loads with their money. The database adds them up, so the page stays quick with years of loads. */
const SOLD = `loads l join load_money m on m.load_id=l.id cross join lateral (select (l.delivered_at at time zone '${TZ}')::date::text as day) t`, DONE = "l.stage in ('delivered','invoiced','closed') and l.delivered_at>now()-interval '38 months'";
/** Money and number of loads for each day, for each kind of cargo, route, branch, client and vendor. The groups other than days count only from `from`. The page looks back nine quarters at most, so 28 months is enough. */
async function sales(from: string): Promise<{ days: Row[]; groups: Record<string, Row[]> }> {
  const by: Record<string, [string, string]> = { cargo: ["coalesce(c.name,'Not set')", "min(s.cargo_type_id)::text"], route: ["coalesce(o.name,'?')||' to '||coalesce(d.name,'?')", "min(coalesce(s.origin_id::text,'null')||'-'||coalesce(s.dest_id::text,'null'))"], branch: ["coalesce(b.name,'No branch')", "min(s.branch_id)::text"], client: ["coalesce(cl.name,'Not given')", "min(s.client_id)::text"], vendor: ["coalesce(v.name,'Not set')", "min(s.vendor_id)::text"] };
  const sums = "sum(revenue) revenue, sum(cost) cost, count(*) loads", joins = "left join cargo_types c on c.id=s.cargo_type_id left join locations o on o.id=s.origin_id left join locations d on d.id=s.dest_id left join branches b on b.id=s.branch_id left join clients cl on cl.id=s.client_id left join vendors v on v.id=s.vendor_id", rows = await query(`with s as materialized (select l.cargo_type_id, l.origin_id, l.dest_id, l.branch_id, l.client_id, l.vendor_id, t.day, m.revenue, m.cost from ${SOLD} where ${DONE} and l.delivered_at>now()-interval '28 months')
    select 'day' kind, day name, null key, ${sums} from s group by day ${Object.entries(by).map(([k, [name, key]]) => `union all select '${k}', ${name}, ${key}, ${sums} from s ${joins} where s.day>=$1 and s.day<=$2 group by 2`).join(" ")}`, [from, today()]);
  const groups: Record<string, Row[]> = Object.fromEntries(Object.keys(by).map((k) => [k, []])), days: Row[] = []; for (const r of rows) (r.kind === "day" ? days : groups[r.kind]).push(r); return { days, groups };
}
const total = (rows: Row[]) => { const revenue = r2(rows.reduce((s, r) => s + r.revenue, 0)), cost = r2(rows.reduce((s, r) => s + r.cost, 0)); return { revenue, cost, profit: r2(revenue - cost), margin: revenue ? r2(((revenue - cost) / revenue) * 100) : 0, loads: rows.reduce((s, r) => s + r.loads, 0) as number }; };
const hide = <T extends Row>(o: T, show: boolean): T => { if (!show) { delete (o as Row).cost; delete (o as Row).profit; delete (o as Row).margin; } return o; };
/** An open load needs attention when it is past its date, has a serious alert, or is arriving late. $1 is today. */
const LATE = "((l.deliver_by<$1 and l.stage in ('enquiry','quoted','booked','planned','moving')) or exists (select 1 from alerts a where a.load_id=l.id and a.status<>'resolved' and a.severity in ('serious','critical') and a.area<>'money') or (l.stage='moving' and exists (select 1 from legs g where g.load_id=l.id and g.status in ('moving','held') and g.eta>g.planned_end+interval '12 hours')))";
/** Real demand and what vendors asked for, in tonnes, one row for each load that came in since a day. */
async function demandRows(from: string, only = "true"): Promise<Row[]> {
  const rows = await query(`select l.id, l.ref, l.title, l.stage, l.qty_confirmed, l.qty_max, l.unit, l.weight_t, (select jsonb_agg(jsonb_build_object('q',e.quantity,'u',e.unit,'w',e.weight_t,'v',e.vendor_id)) from enquiries e where e.load_id=l.id) es from loads l where l.parent_id is null and not (l.stage='cancelled' and l.lost_reason like 'Joined to %') and l.created_at>=$1::date and (${only}) order by l.id desc`, [from]);
  return rows.map((l) => {
    const es = (l.es ?? []) as Row[], base = l.qty_confirmed ?? l.qty_max, w = l.weight_t ?? (base != null ? convert(base, l.unit, "tonne") : null);
    return { id: l.id, ref: l.ref, title: l.title, stage: l.stage, enquiries: es.length, vendors: new Set(es.map((e) => e.v)).size, real_t: w, asked_t: w == null ? null : es.reduce((s, e) => s + (e.w ?? (e.q != null ? convert(e.q, e.u, "tonne") ?? (base ? (w * e.q) / base : w) : w)), 0) };
  });
}
/** The totals of demandRows. Loads with every weight known, nearly all of them, are added up by the database; only the rest need converting here. */
async function demandTotals(from: string): Promise<Row> {
  const plain = "l.weight_t is not null and not exists (select 1 from enquiries e where e.load_id=l.id and e.weight_t is null)";
  const [[a], rest] = await Promise.all([query(`select count(*) loads, coalesce(sum(e.n),0) enquiries, count(*) filter (where e.vendors>1) several, coalesce(sum(l.weight_t),0) real_t, coalesce(sum(e.w),0) asked_t from loads l cross join lateral (select count(*) n, count(distinct vendor_id)+(case when bool_or(vendor_id is null) then 1 else 0 end) vendors, sum(weight_t) w from enquiries where load_id=l.id) e where l.parent_id is null and not (l.stage='cancelled' and l.lost_reason like 'Joined to %') and l.created_at>=$1::date and ${plain}`, [from]), demandRows(from, `not (${plain})`)]);
  for (const l of rest) { a.loads++; a.enquiries += l.enquiries; if (l.vendors > 1) a.several++; if (l.real_t != null) { a.real_t += l.real_t; a.asked_t += l.asked_t; } }
  return { enquiries: a.enquiries, loads: a.loads, several: a.several, asked_t: Math.round(a.asked_t), real_t: Math.round(a.real_t) };
}
/** The figures beside sales. Asked for at the same time, so nobody waits for one after the other. */
const besideSales = (t: string, period: "month" | "quarter" | "year") => Promise.all([
    query("select coalesce(sum(total-credited-paid),0) total, coalesce(sum(total-credited-paid) filter (where due_on<$1),0) overdue, coalesce(sum(total-credited-paid) filter (where due_on<$1 and due_on>=$1::date-30),0) b1, coalesce(sum(total-credited-paid) filter (where due_on<$1::date-30 and due_on>=$1::date-60),0) b2, coalesce(sum(total-credited-paid) filter (where due_on<$1::date-60),0) b3 from invoices where status='open'", [t]),
    query(`select l.stage, count(*) n, count(*) filter (where ${LATE}) late, coalesce(sum(l.price),0) value from loads l where l.parent_id is null and l.stage not in ('closed','lost','cancelled') group by 1`, [t]),
    demandTotals(span(period, t).from),
    query("select coalesce(sum(price),0) value, count(*) n from loads where parent_id is null and stage in ('booked','planned','moving')"),
    query("select coalesce(sum(a.saving_inr),0) s, count(*) n from allocations a where a.status='approved' and a.created_at>=$1::date", [span(period, t).from]),
    query("select count(*) filter (where stage not in ('enquiry','quoted','lost','cancelled')) won, count(*) filter (where stage='lost') lost from loads where parent_id is null and created_at>=$1::date", [span(period, t).from]),
    query("select count(*) filter (where stage not in ('enquiry','quoted','lost','cancelled')) won, count(*) filter (where stage='lost') lost from loads where parent_id is null and created_at>=$1::date and created_at<$2::date+1", [span(period, t).prevFrom, span(period, t).prevTo])]);
export async function companyNumbers(u: User, period: "month" | "quarter" | "year" = "year"): Promise<Row> {
  const t = today(), [{ days, groups }, [[owed], steps, demand, [ahead], [saved], [won], wonBefore]] = await Promise.all([sales(span(period, t).from), besideSales(t, period)]), show = seesProfit(u), between = (a: string, b: string) => days.filter((r) => r.name >= a && r.name <= b), now = fy(t);
  const periods = Object.fromEntries((["month", "quarter", "year"] as const).map((k) => { const s = span(k, t); return [k, { ...hide(total(between(s.from, s.to)), show), from: s.from, to: s.to, prev: { ...hide(total(between(s.prevFrom, s.prevTo)), show), from: s.prevFrom, to: s.prevTo } }]; }));
  const targets = await query("select * from targets"), quarters: Row[] = [];
  for (let i = 8; i >= 0; i--) { let q = now.quarter - i, y = now.year; while (q < 1) { q += 4; y--; } const a = quarterStart(y, q), b = new Date(+new Date(quarterStart(q === 4 ? y + 1 : y, q === 4 ? 1 : q + 1)) - 864e5).toISOString().slice(0, 10), g = targets.find((x) => x.year === y && x.quarter === q), sum = total(between(a, b)); if (!sum.loads && !quarters.length) continue; quarters.push({ year: y, quarter: q, label: `Q${q} ${fyLabel(y)}`, from: a, to: b, current: i === 0, ...hide(sum, show), target_revenue: g?.revenue ?? null, ...(show ? { target_margin: g?.margin_pct ?? null } : {}) }); }
  const months: Row[] = []; for (let i = 12; i >= 0; i--) { const a = ymd(+t.slice(0, 4), +t.slice(5, 7) - i), b = new Date(+new Date(ymd(+a.slice(0, 4), +a.slice(5, 7) + 1)) - 864e5).toISOString().slice(0, 10); months.push({ month: a, ...hide(total(between(a, b)), show) }); }
  const breakdown: Row = Object.fromEntries(Object.entries(groups).map(([k, rows]) => [k, rows.map((r) => ({ name: r.name, key: k === "route" ? r.key : Number(r.key ?? 0), ...hide(total([r]), show) })).sort((a, b) => b.revenue - a.revenue).slice(0, 300)]));
  return { today: t, period, year_label: fyLabel(now.year), quarter: now.quarter, sees_profit: show, periods, quarters, ...(u.permissions.some((p) => p === "target.edit" || p === "admin.setup") ? { targets } : {}), months, breakdown, owed, steps, demand, ahead, ...(show ? { saved } : {}), win: { ...won, rate: won.won + won.lost ? Math.round((won.won / (won.won + won.lost)) * 100) : null, before: wonBefore[0].won + wonBefore[0].lost ? Math.round((wonBefore[0].won / (wonBefore[0].won + wonBefore[0].lost)) * 100) : null } };
}
view("company", "company.view", async (u, p) => companyNumbers(u, p.period === "month" || p.period === "quarter" ? p.period : "year"));
view("company.loads", "company.view", async (u, p) => {
  const t = today(), show = seesProfit(u), kind = p.period === "month" || p.period === "quarter" ? p.period : "year", a = p.from || span(kind, t).from, b = p.to || t;
  const field: Record<string, string> = { cargo: "cargo_type_id", branch: "branch_id", client: "client_id", vendor: "vendor_id" }; if (p.by && p.by !== "route" && !field[p.by]) throw new Problem("Unknown grouping.");
  const limit = num(p.limit, 200, 1000), key = !p.by ? "$3::text is null" : p.by === "route" ? "coalesce(l.origin_id::text,'null')||'-'||coalesce(l.dest_id::text,'null')=$3" : `coalesce(l.${field[p.by]},0)::text=$3`;
  const rows = await query(`with s as materialized (select l.id, l.ref, l.title, t.day, m.revenue, m.cost, l.vendor_id, l.client_id, l.branch_id from ${SOLD} where ${DONE} and t.day>=$1 and t.day<=$2 and ${key})
    select s.id, s.ref, s.title, s.day, s.revenue, s.cost, coalesce(v.name,'Not set') vendor, coalesce(cl.name,'Not given') client, coalesce(b.name,'No branch') branch, a.* from (select * from s order by day desc, id desc limit $4) s cross join (select sum(revenue) all_revenue, sum(cost) all_cost, count(*) all_loads from s) a left join branches b on b.id=s.branch_id left join clients cl on cl.id=s.client_id left join vendors v on v.id=s.vendor_id order by s.day desc, s.id desc`, [a, b, p.by ? p.key ?? "" : null, Math.max(1, limit)]);
  return { total: hide(total(rows.slice(0, 1).map((r) => ({ revenue: r.all_revenue, cost: r.all_cost, loads: r.all_loads }))), show), rows: rows.slice(0, limit).map((r) => { const profit = r2(r.revenue - r.cost); return hide({ id: r.id, ref: r.ref, title: r.title, day: r.day, vendor: r.vendor, client: r.client, branch: r.branch, revenue: r.revenue, cost: r.cost, profit, margin: r.revenue ? r2((profit / r.revenue) * 100) : 0 }, show); }) };
});
/** The loads behind the other figures on the company page. Each question is asked the same way as the figure itself. */
view("company.behind", "company.view", async (u, p) => {
  const t = today(), kind = p.period === "month" || p.period === "quarter" ? p.period : "year", s = span(kind, t), before = p.before === "1", from = before ? s.prevFrom : s.from, to = before ? s.prevTo : t, show = seesProfit(u);
  if (p.what === "demand") { const rows = (await demandRows(from)).filter((r) => !p.several || r.vendors > 1); return { what: p.what, period: kind, from, to, rows }; }
  if (p.what === "saved" && !show) throw new Problem("You don't have permission to see this.", 403);
  const cols = "l.id, l.ref, l.title, l.stage, l.price, l.deliver_by, l.lost_reason, v.name vendor, b.name branch", joins = "left join vendors v on v.id=l.vendor_id left join branches b on b.id=l.branch_id", top = "l.parent_id is null and ";
  const why = `case when l.stage='moving' and exists (select 1 from legs g where g.load_id=l.id and g.status in ('moving','held') and g.eta>g.planned_end+interval '12 hours') then 'Arriving late' when l.deliver_by<$1 then 'Past its delivery date' end late_why, (select a.title from alerts a where a.load_id=l.id and a.status<>'resolved' and a.severity in ('serious','critical') and a.area<>'money' order by (a.severity='critical') desc, a.id desc limit 1) alert`;
  const stages = Object.keys(STAGE_LABEL).filter((x) => !["closed", "lost", "cancelled"].includes(x)), run = async (sql: string, v: unknown[]) => ({ what: p.what, period: kind, from, to, rows: await query(sql, v) });
  if (p.what === "step" || p.what === "attention") { if (p.stage && !stages.includes(p.stage)) throw new Problem("There is no such step."); return run(`select ${cols}, ${why} from loads l ${joins} where ${top}l.stage=any($2) and ($1::date is not null) ${p.what === "attention" ? `and ${LATE}` : ""} order by l.deliver_by nulls last, l.id`, [t, p.stage ? [p.stage] : stages]); }
  if (p.what === "ahead") return run(`select ${cols} from loads l ${joins} where ${top}l.stage in ('booked','planned','moving') order by l.price desc nulls last, l.id`, []);
  if (p.what === "won" || p.what === "lost") return run(`select ${cols} from loads l ${joins} where ${top}${p.what === "lost" ? "l.stage='lost'" : "l.stage not in ('enquiry','quoted','lost','cancelled')"} and l.created_at>=$1::date and l.created_at<$2::date+1 order by l.id desc`, [from, to]);
  if (p.what === "saved") return run(`select ${cols}, a.id space_id, a.saving_inr, a.weight_t, y.name voyage from allocations a join loads l on l.id=a.load_id join voyages y on y.id=a.voyage_id ${joins} where a.status='approved' and a.created_at>=$1::date order by a.saving_inr desc nulls last, a.id`, [from]);
  throw new Problem("There is no such list.");
});

const cr = (n: number) => (Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2)} crore` : Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(1)} lakh` : `₹${Math.round(n).toLocaleString("en-IN")}`);
const change = (a: number, b: number) => (b ? `${Math.abs(Math.round((a / b - 1) * 100))}% ${a >= b ? "more" : "less"} than` : "no figure for");
export function plainSummary(n: Row): Row {
  const y = n.periods.year, q = n.quarters.at(-1), late = n.steps.reduce((s: number, x: Row) => s + x.late, 0), open = n.steps.reduce((s: number, x: Row) => s + x.n, 0), top = n.breakdown.cargo[0], points: string[] = [];
  points.push(`Revenue this year is ${cr(y.revenue)}, ${change(y.revenue, y.prev.revenue)} the same months last year.${n.sees_profit ? ` Profit is ${cr(y.profit)}, a margin of ${y.margin}%.` : ""}`);
  if (q?.target_revenue) points.push(`This quarter stands at ${cr(q.revenue)} against a target of ${cr(q.target_revenue)}${n.sees_profit && q.target_margin ? `, with margin at ${q.margin}% against ${q.target_margin}%` : ""}.`);
  if (top) points.push(`${top.name} brings in the most, ${cr(top.revenue)} from ${top.loads} loads.`);
  if (n.owed.overdue > 0) points.push(`${cr(n.owed.overdue)} of the ${cr(n.owed.total)} owed is past its due date${n.owed.b3 > 0 ? `, and ${cr(n.owed.b3)} is more than 60 days late` : ""}.`);
  if (late) points.push(`${late} of ${open} open loads need attention.`);
  if (n.demand.asked_t > n.demand.real_t) points.push(`Vendors asked for ${n.demand.asked_t.toLocaleString("en-IN")} tonnes, but the real demand behind it was ${n.demand.real_t.toLocaleString("en-IN")} tonnes.`);
  return { points, by: "built-in summary" };
}
const memo = new Map<string, { at: number; out: Row }>();
view("company.summary", "company.view", async (u) => {
  const n = await companyNumbers(u, "year"), key = `${n.sees_profit}`, hit = memo.get(key); if (hit && Date.now() - hit.at < 6e5) return hit.out;
  const { months, breakdown, targets, ...rest } = n, small = { ...rest, months, breakdown: Object.fromEntries(Object.entries(breakdown as Row).map(([k, v]) => [k, (v as Row[]).slice(0, 6)])), step_names: STAGE_LABEL };
  const { out: got, stamp } = await agentWork<{ points: string[] }>({
    agent: "finance", task: "Wrote the company summary", user_id: u.id,
    ai: (comments) => answer("You are the finance agent. You write the morning summary for the head of a logistics company. Use only the figures given, never invent one. Money is in Indian rupees: write it as crore or lakh. Write 4 to 6 short points in plain, everyday English, one sentence each. Say what changed, what needs a decision, and where. Put the most important point first. If a figure is absent, do not mention it.", JSON.stringify(small) + (comments ? `\n\nThe QA agent sent back your earlier summary. Fix:\n${comments}` : ""), z.object({ points: z.array(z.string()) }), "low"),
    builtIn: () => ({ points: plainSummary(n).points }),
    checks: [
      { name: "There is something to say", test: (s) => !s.points.length && "The summary is empty." },
      { name: "Every amount is in the figures", test: (s) => { const bad = strayFigures(s.points.join("\n"), small); return bad.length ? `${bad[0]} is not in the company's figures.` : null; } },
      { name: "Profit only for people allowed to see it", test: (s) => !n.sees_profit && /\b(profit|margin)\b/i.test(s.points.join(" ")) && "It mentions profit to someone who may not see it." },
    ],
    review: { brief: "The finance agent wrote a short summary for the chief executive. Check every figure and comparison against the evidence.", evidence: JSON.stringify(small) },
  });
  const out = { points: got.points.slice(0, 6), by: stamp.by === "Claude" ? "Claude" : "built-in summary", stamp }; memo.set(key, { at: Date.now(), out }); return out;
});
