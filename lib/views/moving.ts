import { canSeeLoad, loadScope, Problem, today, view } from "../core";
import { query, type Row } from "../db";
import { holdRange } from "../words";
import { timetable } from "../connect/ships";
import { outside } from "../connect/send";
import { checkedVoyages, sailings } from "../work/moving";
import { estimate, watch } from "../work/watch";
import { like, num, seesCost } from "./work";

const thin = (p: [number, number][]) => p.map((x) => [Math.round(x[0] * 100) / 100, Math.round(x[1] * 100) / 100]);
/** Looking everything over can take a while when Claude reads new messages. The page waits a moment for it, then shows what is known; the work goes on. */
async function soon(work: Promise<void>) {
  try { const { after } = await import("next/server"); after(() => work); } catch { /* not inside a web request */ }
  await Promise.race([work, new Promise((r) => setTimeout(r, 1500).unref?.())]);
}
view("monitor", ["load.view", "load.view_all"], async (u) => {
  await soon(watch());
  const s = loadScope(u, "l", 1), all = u.permissions.includes("load.view_all"), money = u.permissions.includes("money.view");
  const [legs, voyages, locs, alerts, steps, enq, partners, docs] = await Promise.all([
    query(`select g.id, g.load_id, g.seq, g.mode, g.status, g.eta, g.planned_end, g.planned_start, g.actual_start, g.last_update_at, g.lat, g.lon, g.position_source, g.vehicle_no, g.voyage_id, g.update_every_hours, g.sample, l.ref, l.title, l.deliver_by, c.name cargo_type, l.answers->>'temperature' hold, c.temp_min, c.temp_max, p.id partner_id, p.name partner, o.name "from", o.lat flat, o.lon flon, d.name "to", d.lat tlat, d.lon tlon, v.name voyage, br.name branch,
      (select count(*) from legs x where x.load_id=g.load_id and x.status<>'cancelled') of_legs, (select t.temperature from tracking_events t where t.leg_id=g.id and t.temperature is not null order by t.at desc limit 1) temperature, (select t.type from tracking_events t where t.leg_id=g.id order by t.at desc, t.id desc limit 1) last_type, (select t.place from tracking_events t where t.leg_id=g.id and t.place<>'' order by t.at desc, t.id desc limit 1) last_place
      from legs g join loads l on l.id=g.load_id left join cargo_types c on c.id=l.cargo_type_id left join partners p on p.id=g.partner_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id left join voyages v on v.id=g.voyage_id left join branches br on br.id=l.branch_id where g.status in ('moving','held') and ${s.sql} order by g.eta limit 1500`, s.params),
    all ? query("select v.*, p.name partner, (select count(*) from allocations a where a.voyage_id=v.id and a.status<>'released') loads, (select coalesce(sum(weight_t),0) from allocations a where a.voyage_id=v.id and a.status<>'released') ours from voyages v left join partners p on p.id=v.partner_id where v.status='open'") : [],
    query("select id, name, lat, lon, kind from locations"),
    query(`select a.*, l.ref load_ref, us.name owner from alerts a left join loads l on l.id=a.load_id left join users us on us.id=a.owner_id where a.status<>'resolved' ${all ? "" : "and (a.branch_id=$1 or a.branch_id is null)"} ${money ? "" : "and a.area<>'money'"} order by array_position(array['critical','serious','warning','info'], a.severity), a.id desc limit 200`, all ? [] : [u.branch_id]),
    query(`select l.stage, count(*) n, count(*) filter (where exists (select 1 from alerts a where a.load_id=l.id and a.status<>'resolved' ${money ? "" : "and a.area<>'money'"})) trouble from loads l where l.stage not in ('closed','lost','cancelled') and l.parent_id is null and ${s.sql} group by 1`, s.params),
    query("select count(*) filter (where status='new') waiting, count(*) filter (where status='new' and answered_at is null and reply_by<now()) late, count(*) filter (where received_at>now()-interval '24 hours') today from messages where direction='in' and partner_id is null and ($1 or branch_id=$2 or branch_id is null)", [all, u.branch_id]),
    query("select count(*) filter (where status='active') active from partners"),
    query(`select l.id, l.ref, l.title, count(*) n from load_documents d join loads l on l.id=d.load_id where d.phase='dispatch' and d.legal and d.status<>'verified' and l.stage='planned' and ${s.sql} group by l.id order by l.id limit 50`, s.params)]);
  const by = new Map(locs.map((l) => [l.id, l])), now = Date.now();
  const moving: Row[] = legs.map((g) => {
    const e = estimate(g), age = g.last_update_at ? (now - +new Date(g.last_update_at)) / 36e5 : 999, known = g.lat != null && g.position_source && g.position_source !== "quiet" && age < Math.max(6, g.update_every_hours), at = known ? [g.lat, g.lon] : e.at;
    const { flat, flon, tlat, tlon, lat, lon, ...x } = g; void flat; void flon; void tlat; void tlon; void lat; void lon;
    return { ...x, ...holdRange(x.hold, x.temp_min, x.temp_max), at, share: e.share, path: thin(e.path as [number, number][]), estimated: !known || g.position_source === "example", quiet_hours: Math.round(age), late_hours: g.planned_end && g.eta ? Math.max(0, Math.round((+new Date(g.eta) - +new Date(g.planned_end)) / 36e5)) : 0 };
  });
  const ships = voyages.map((v) => { const t = timetable(v, by), live = v.position_source === "VesselFinder" && v.position_at && now - +new Date(v.position_at) < 24 * 36e5; return { id: v.id, name: v.name, mode: v.mode, partner: v.partner, at: live ? [v.lat, v.lon] : t.at, path: thin(t.path as [number, number][]), where: t.where, next: t.next ? { name: by.get(t.next.location_id)!.name, eta: t.next.eta } : null, loads: v.loads, free_t: Math.round((v.capacity_t - v.committed_t - v.ours) * 10) / 10, source: live ? "VesselFinder" : "timetable", position_at: v.position_at }; });
  const ports = new Map<string, Row>(); for (const g of moving) { const waiting = ["port_wait", "customs_hold", "border_wait"].includes(g.last_type) || g.status === "held"; if (!waiting) continue; const k = g.last_place || g.to, x = ports.get(k) ?? { name: k, loads: [] as Row[] }; x.loads.push({ id: g.load_id, ref: g.ref, why: g.last_type, hours: g.quiet_hours }); ports.set(k, x); }
  return { moving, ships, alerts, steps: Object.fromEntries(steps.map((x) => [x.stage, x])), enquiries: enq[0], partners: { active: partners[0].active, silent: moving.filter((g) => g.quiet_hours > g.update_every_hours).length }, waiting: [...ports.values()], papers: docs, live_ships: outside.ships(), at: new Date() };
});
view("alerts", ["alert.work", "load.view_all"], async (u, p) => {
  const v: unknown[] = [], w = [p.done ? "a.status='resolved'" : "a.status<>'resolved'"], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (!u.permissions.includes("load.view_all")) add("(a.branch_id=$? or a.branch_id is null)", u.branch_id); if (!u.permissions.includes("money.view")) w.push("a.area<>'money'"); if (p.area) add("a.area=$?", p.area); if (p.mine) add("a.owner_id=$?", u.id);
  return { rows: await query(`select a.*, l.ref load_ref, l.title load_title, us.name owner, p.name partner, p.phone partner_phone from alerts a left join loads l on l.id=a.load_id left join users us on us.id=a.owner_id left join partners p on p.id=a.partner_id where ${w.join(" and ")} order by ${p.done ? "a.resolved_at desc" : "array_position(array['critical','serious','warning','info'], a.severity), a.id"} limit 300`, v) };
});
view("voyages", ["plan.edit", "plan.approve", "load.view_all"], async (u, p) => {
  const [rows, locs] = await Promise.all([query(`select v.*, p.name partner, coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'load_id',a.load_id,'ref',l.ref,'title',l.title,'t',a.weight_t,'cbm',a.volume_cbm,'status',a.status,'branch_id',l.branch_id,'owner_id',l.owner_id)) from allocations a join loads l on l.id=a.load_id where a.voyage_id=v.id and a.status<>'released'),'[]') aboard from voyages v left join partners p on p.id=v.partner_id where v.status=$1 ${p.q ? "and v.name ilike $2" : ""} order by v.id`, p.q ? [p.closed ? "closed" : "open", like(p.q)] : [p.closed ? "closed" : "open"]), query("select id, name, lat, lon from locations")]);
  const by = new Map(locs.map((l) => [l.id, l])), cost = seesCost(u);
  return { rows: rows.map((v) => { const t = timetable(v, by), ours = (v.aboard as Row[]).reduce((s, x) => s + x.t, 0), ourV = (v.aboard as Row[]).reduce((s, x) => s + x.cbm, 0); const o: Row = { ...v, aboard: v.aboard.filter((x: Row) => canSeeLoad(u, x)).map(({ branch_id, owner_id, ...x }: Row) => { void branch_id; void owner_id; return x; }), stops: v.stops.map((s: Row) => ({ ...s, name: by.get(s.location_id)?.name })), where: t.where, ours, our_cbm: ourV, free_t: Math.round((v.capacity_t - v.committed_t - ours) * 10) / 10, free_cbm: Math.round((v.capacity_cbm - v.committed_cbm - ourV) * 10) / 10 }; if (!cost) { delete o.cost_per_t; delete o.min_cost; } return o; }) };
});
/** Which open loads could use the space left on this sailing. */
view("voyage.fits", ["plan.edit", "plan.approve"], async (u, p) => {
  const vid = num(p.id, 0, 2e9), s = loadScope(u, "l", 2), loads = await query(`select l.*, c.name cargo_type, o.name origin, d.name destination from loads l left join cargo_types c on c.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id where l.stage in ('enquiry','quoted','booked','planned') and l.weight_t is not null and l.origin_id is not null and l.dest_id is not null and not exists (select 1 from loads k where k.parent_id=l.id and k.stage<>'cancelled') and not exists (select 1 from allocations a where a.load_id=l.id and a.status<>'released') and (l.ready_on is null or l.ready_on<=$1) and ${s.sql} order by l.booked_at nulls last, l.id desc limit 200`, [today(60), ...s.params]), out: Row[] = [];
  if (!(await query("select 1 from voyages where id=$1", [vid])).length) throw new Problem("That sailing no longer exists.", 404);
  const known = await sailings(query, vid);
  for (const l of loads) { const { items: [x] } = await checkedVoyages(query, l, u.id, vid, known); if (x?.fits) out.push({ id: l.id, ref: l.ref, title: l.title, stage: l.stage, weight_t: l.weight_t, cargo_type: l.cargo_type, good: x.good, care: x.care, from: x.from, to: x.to, ...(seesCost(u) ? { saving: x.saving } : {}) }); if (out.length >= 25) break; }
  return { rows: out };
});
