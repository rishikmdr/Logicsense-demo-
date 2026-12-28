import { z } from "zod";
import { Problem, r2, today, TZ, view, type User } from "../core";
import { query, type Row } from "../db";
import { STAGE_LABEL } from "../catalog";
import { answer } from "../ai/claude";
import { agentWork, strayFigures } from "../ai/team";
import { convert } from "../words";
import { num, seesProfit } from "./work";

const START = Number(process.env.YEAR_START_MONTH ?? 4); // The financial year starts in April in India.
const localDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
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
async function sales(): Promise<Row[]> {
  const rows = await query(`select l.id, l.ref, l.title, l.delivered_at, l.vendor_id, l.branch_id, l.client_id, l.cargo_type_id, l.origin_id, l.dest_id, m.revenue, m.cost, coalesce(c.name,'Not set') cargo, coalesce(o.name,'?')||' to '||coalesce(d.name,'?') route, coalesce(b.name,'No branch') branch, coalesce(cl.name,'Not given') client, coalesce(v.name,'Not set') vendor
    from loads l join load_money m on m.load_id=l.id left join cargo_types c on c.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id left join branches b on b.id=l.branch_id left join clients cl on cl.id=l.client_id left join vendors v on v.id=l.vendor_id where l.delivered_at is not null and l.stage in ('delivered','invoiced','closed') and l.delivered_at>now()-interval '38 months'`);
  for (const r of rows) { r.day = localDay(r.delivered_at); r.profit = r2(r.revenue - r.cost); } return rows;
}
const total = (rows: Row[]) => { const revenue = r2(rows.reduce((s, r) => s + r.revenue, 0)), cost = r2(rows.reduce((s, r) => s + r.cost, 0)); return { revenue, cost, profit: r2(revenue - cost), margin: revenue ? r2(((revenue - cost) / revenue) * 100) : 0, loads: rows.length }; };
const hide = <T extends Row>(o: T, show: boolean): T => { if (!show) { delete (o as Row).cost; delete (o as Row).profit; delete (o as Row).margin; } return o; };
export async function companyNumbers(u: User, period: "month" | "quarter" | "year" = "year"): Promise<Row> {
  const t = today(), all = await sales(), show = seesProfit(u), between = (a: string, b: string) => all.filter((r) => r.day >= a && r.day <= b), now = fy(t);
  const periods = Object.fromEntries((["month", "quarter", "year"] as const).map((k) => { const s = span(k, t); return [k, { ...hide(total(between(s.from, s.to)), show), from: s.from, prev: hide(total(between(s.prevFrom, s.prevTo)), show) }]; }));
  const targets = await query("select * from targets"), quarters: Row[] = [];
  for (let i = 8; i >= 0; i--) { let q = now.quarter - i, y = now.year; while (q < 1) { q += 4; y--; } const a = quarterStart(y, q), b = new Date(+new Date(quarterStart(q === 4 ? y + 1 : y, q === 4 ? 1 : q + 1)) - 864e5).toISOString().slice(0, 10), g = targets.find((x) => x.year === y && x.quarter === q), sum = total(between(a, b)); if (!sum.loads && !quarters.length) continue; quarters.push({ year: y, quarter: q, label: `Q${q} ${fyLabel(y)}`, from: a, to: b, current: i === 0, ...hide(sum, show), target_revenue: g?.revenue ?? null, ...(show ? { target_margin: g?.margin_pct ?? null } : {}) }); }
  const months: Row[] = []; for (let i = 12; i >= 0; i--) { const a = ymd(+t.slice(0, 4), +t.slice(5, 7) - i), b = new Date(+new Date(ymd(+a.slice(0, 4), +a.slice(5, 7) + 1)) - 864e5).toISOString().slice(0, 10); months.push({ month: a, ...hide(total(between(a, b)), show) }); }
  const cur = between(span(period, t).from, t), by = (k: string, key: string) => { const m = new Map<string, Row[]>(); for (const r of cur) m.set(r[k], [...(m.get(r[k]) ?? []), r]); return [...m].map(([name, rs]) => ({ name, key: key === "route" ? `${rs[0].origin_id}-${rs[0].dest_id}` : rs[0][key] ?? 0, ...hide(total(rs), show) })).sort((a, b) => b.revenue - a.revenue).slice(0, 12); };
  const [[owed], steps, demand, [ahead], [saved], [won], wonBefore] = await Promise.all([
    query("select coalesce(sum(total-paid),0) total, coalesce(sum(total-paid) filter (where due_on<$1),0) overdue, coalesce(sum(total-paid) filter (where due_on<$1 and due_on>=$1::date-30),0) b1, coalesce(sum(total-paid) filter (where due_on<$1::date-30 and due_on>=$1::date-60),0) b2, coalesce(sum(total-paid) filter (where due_on<$1::date-60),0) b3 from invoices where status='open'", [t]),
    query("select l.stage, count(*) n, count(*) filter (where (l.deliver_by<$1 and l.stage in ('enquiry','quoted','booked','planned','moving')) or exists (select 1 from alerts a where a.load_id=l.id and a.status<>'resolved' and a.severity in ('serious','critical') and a.area<>'money') or (l.stage='moving' and exists (select 1 from legs g where g.load_id=l.id and g.status in ('moving','held') and g.eta>g.planned_end+interval '12 hours'))) late, coalesce(sum(l.price),0) value from loads l where l.parent_id is null and l.stage not in ('closed','lost','cancelled') group by 1", [t]),
    query("select l.id, l.qty_confirmed, l.qty_max, l.unit, l.weight_t, (select jsonb_agg(jsonb_build_object('q',e.quantity,'u',e.unit,'w',e.weight_t,'v',e.vendor_id)) from enquiries e where e.load_id=l.id) es from loads l where l.parent_id is null and not (l.stage='cancelled' and l.lost_reason like 'Joined to %') and l.created_at>=$1::date", [span(period, t).from]),
    query("select coalesce(sum(price),0) value, count(*) n from loads where parent_id is null and stage in ('booked','planned','moving')"),
    query("select coalesce(sum(a.saving_inr),0) s, count(*) n from allocations a where a.status='approved' and a.created_at>=$1::date", [span(period, t).from]),
    query("select count(*) filter (where stage not in ('enquiry','quoted','lost','cancelled')) won, count(*) filter (where stage='lost') lost from loads where parent_id is null and created_at>=$1::date", [span(period, t).from]),
    query("select count(*) filter (where stage not in ('enquiry','quoted','lost','cancelled')) won, count(*) filter (where stage='lost') lost from loads where parent_id is null and created_at>=$1::date and created_at<$2::date+1", [span(period, t).prevFrom, span(period, t).prevTo])]);
  // Demand in tonnes. Loads measured another way count through their weight, when it is known.
  let asked = 0, real = 0, enquiries = 0, several = 0;
  for (const l of demand) {
    const es = (l.es ?? []) as Row[], base = l.qty_confirmed ?? l.qty_max; enquiries += es.length; if (new Set(es.map((e) => e.v)).size > 1) several++;
    const w = l.weight_t ?? (base != null ? convert(base, l.unit, "tonne") : null); if (w == null) continue; real += w;
    for (const e of es) asked += e.w ?? (e.q != null ? convert(e.q, e.u, "tonne") ?? (base ? (w * e.q) / base : w) : w);
  }
  const breakdown: Row = { cargo: by("cargo", "cargo_type_id"), route: by("route", "route"), branch: by("branch", "branch_id"), client: by("client", "client_id"), vendor: by("vendor", "vendor_id") };
  return { today: t, period, year_label: fyLabel(now.year), quarter: now.quarter, sees_profit: show, periods, quarters, months, breakdown, owed, steps, demand: { enquiries, loads: demand.length, several, asked_t: Math.round(asked), real_t: Math.round(real) }, ahead, ...(show ? { saved } : {}), win: { ...won, rate: won.won + won.lost ? Math.round((won.won / (won.won + won.lost)) * 100) : null, before: wonBefore[0].won + wonBefore[0].lost ? Math.round((wonBefore[0].won / (wonBefore[0].won + wonBefore[0].lost)) * 100) : null } };
}
view("company", "company.view", async (u, p) => companyNumbers(u, p.period === "month" || p.period === "quarter" ? p.period : "year"));
view("company.loads", "company.view", async (u, p) => {
  const t = today(), all = await sales(), show = seesProfit(u), kind = p.period === "month" || p.period === "quarter" ? p.period : "year", a = p.from || span(kind, t).from, b = p.to || t;
  const field: Record<string, string> = { cargo: "cargo_type_id", branch: "branch_id", client: "client_id", vendor: "vendor_id" }; if (p.by && p.by !== "route" && !field[p.by]) throw new Problem("Unknown grouping.");
  const rows = all.filter((r) => r.day >= a && r.day <= b && (!p.by || (p.by === "route" ? `${r.origin_id}-${r.dest_id}` === p.key : String(r[field[p.by]] ?? 0) === p.key))).sort((x, y) => (y.day < x.day ? -1 : 1));
  return { total: hide(total(rows), show), rows: rows.slice(0, num(p.limit, 200, 1000)).map((r) => hide({ id: r.id, ref: r.ref, title: r.title, day: r.day, vendor: r.vendor, client: r.client, branch: r.branch, revenue: r.revenue, cost: r.cost, profit: r.profit, margin: r.revenue ? r2((r.profit / r.revenue) * 100) : 0 }, show)) };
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
  const { months, breakdown, ...rest } = n, small = { ...rest, months, breakdown: Object.fromEntries(Object.entries(breakdown as Row).map(([k, v]) => [k, (v as Row[]).slice(0, 6)])), step_names: STAGE_LABEL };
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
