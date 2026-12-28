import { canSeeLoad, canSeeMessage, loadScope, Problem, today, view, type User } from "../core";
import { query, type Row } from "../db";
import { holdRange, shortCargo } from "../words";
import { checkedOptions, creditUsed, settings } from "../work/pricing";
import { checkedVoyages, judgePartner } from "../work/moving";
import { NO_PROOF } from "../work/money";
import { aiConnected } from "../ai/claude";

export const seesProfit = (u: User) => u.permissions.includes("profit.view");
/** Cost beside a price gives the profit away, so both need the same permission. People who handle partner bills see those bills and nothing more. */
export const seesCost = seesProfit;
export const seesBills = (u: User) => ["profit.view", "money.bill", "money.approve_bill"].some((p) => u.permissions.includes(p));
export const num = (v: string | undefined, d: number, max = 1000) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.floor(n)) : d; };
export const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
const can = (u: User, p: string) => u.permissions.includes(p);

view("lists", null, async (u) => {
  const [cargo, places, vendors, partners, people, branches, set, vehicles] = await Promise.all([
    query("select id, name, category, default_unit, questions, tags, modes, temp_min, temp_max from cargo_types where active order by name"),
    query("select id, name, country, kind from locations where active order by name"),
    query("select id, name, preferred, status from vendors order by name"), query("select id, name, kinds, status from partners order by name"),
    query("select u.id, u.name, u.branch_id, coalesce(string_agg(p.name, ', '),'') personas from users u left join user_personas x on x.user_id=u.id left join personas p on p.id=x.persona_id where u.active group by u.id order by u.name"),
    query("select id, name, active from branches order by name"), settings(query),
    can(u, "plan.edit") ? query("select id, number, kind, capacity_t, driver_name, status from vehicles order by number") : []]);
  return { vehicles: set.features?.fleet ? vehicles : [], cargo, places, vendors, partners: partners, people, branches, company: set.company.name, features: set.features, fx: seesCost(u) || can(u, "price.quote") || can(u, "rates.manage") ? set.fx : {}, ai: aiConnected() };
});
view("counts", null, async (u) => {
  const s = loadScope(u, "l", 1), b = can(u, "load.view_all"), out: Row = {}, s3 = loadScope(u, "l", 3);
  const one = async (k: string, sql: string, p: unknown[] = []) => { out[k] = (await query(sql, p))[0].n; };
  await Promise.all([
    can(u, "inbox.view") && one("inbox", `select count(*) n from messages where direction='in' and status='new'${b ? "" : " and (branch_id=$1 or branch_id is null or owner_id=$2)"}`, b ? [] : [u.branch_id, u.id]),
    (can(u, "match.settle") || can(u, "match.confirm")) && one("matches", `select count(*) n from matches m join loads l on l.id=m.load_id where m.status='open' and ${s.sql}${can(u, "match.settle") ? "" : " and not m.escalated"}`, s.params),
    one("approvals", `select count(*) n from approvals a left join loads l on l.id=a.load_id where a.status='waiting' and a.needs_permission = any($1) and a.requested_by<>$2 and (l.id is null or ${s3.sql})`, [u.permissions, u.id, ...s3.params]),
    can(u, "plan.approve") && one("space", `select count(*) n from allocations a join loads l on l.id=a.load_id where a.status='proposed' and ${s.sql}`, s.params),
    can(u, "alert.work") && one("alerts", `select count(*) n from alerts a where a.status<>'resolved'${b ? "" : " and (a.branch_id=$1 or a.branch_id is null)"}${can(u, "money.view") ? "" : " and a.area<>'money'"}`, b ? [] : [u.branch_id]),
  ]);
  return { ...out, decisions: (out.matches ?? 0) + (out.approvals ?? 0) + (out.space ?? 0) };
});
view("search", null, async (u, p) => {
  const t = (p.q ?? "").trim(); if (t.length < 2) return [];
  const s = loadScope(u, "l", 2), out: Row[] = [];
  out.push(...(await query(`select l.id, l.ref title, l.title sub, 'load' kind, '/loads/'||l.id href from loads l where (l.ref ilike $1 or l.title ilike $1 or exists (select 1 from enquiries e left join vendors v on v.id=e.vendor_id where e.load_id=l.id and (e.ref ilike $1 or v.name ilike $1)) or exists (select 1 from bookings b where b.load_id=l.id and (b.shipper_name ilike $1 or b.identifiers::text ilike $1))) and ${s.sql} order by (l.ref ilike $1) desc, l.id desc limit 8`, [like(t), ...s.params])));
  if (can(u, "vendor.manage") || can(u, "price.quote")) out.push(...(await query("select id, name title, city sub, 'vendor' kind, '/vendors?open='||id href from vendors where name ilike $1 or email ilike $1 limit 4", [like(t)])));
  if (can(u, "load.view_all")) out.push(...(await query("select id, name title, city sub, 'partner' kind, '/partners?open='||id href from partners where name ilike $1 limit 4", [like(t)])), ...(await query("select id, name title, status sub, 'ship' kind, '/ships?open='||id href from voyages where name ilike $1 limit 4", [like(t)])));
  return out;
});

/* ---------------------------------- Inbox and enquiries ---------------------------------- */
view("inbox", "inbox.view", async (u, p) => {
  const w = ["m.direction='in'"], v: unknown[] = [], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (!can(u, "load.view_all")) { v.push(u.branch_id, u.id); w.push(`(m.branch_id=$1 or m.branch_id is null or m.owner_id=$2)`); }
  const tab = p.tab ?? "new";
  if (tab === "new") w.push("m.status='new'"); else if (tab === "mine") add("m.owner_id=$? and m.status not in ('closed')", u.id); else if (tab === "late") w.push("m.status='new' and m.answered_at is null and m.reply_by<now()"); else if (tab === "updates") w.push("m.partner_id is not null and m.status<>'closed'");
  if (p.channel) add("m.channel=$?", p.channel); if (p.q) add("(m.body ilike $? or m.subject ilike $? or m.sender_name ilike $?)", like(p.q));
  const limit = num(p.limit, 60, 300), where = w.join(" and ");
  const [rows, [{ n }], late] = await Promise.all([
    query(`select m.id, m.channel, m.account, m.sender_name, m.sender_address, m.subject, left(m.body,220) || case when length(m.body)>220 then '…' else '' end preview, m.status, m.received_at, m.reply_by, m.answered_at, m.owner_id, m.enquiry_id, m.load_id, jsonb_array_length(m.attachments) files, u.name owner, v.name vendor, p.name partner, l.ref load_ref, m.extraction->>'kind' kind from messages m left join users u on u.id=m.owner_id left join vendors v on v.id=m.vendor_id left join partners p on p.id=m.partner_id left join loads l on l.id=m.load_id where ${where} order by ${tab === "new" || tab === "late" ? "m.reply_by" : "m.received_at desc"} limit ${limit}`, v),
    query(`select count(*) n from messages m where ${where}`, v),
    query("select count(*) n from messages m where direction='in' and status='new' and answered_at is null and reply_by<now() and ($1 or m.branch_id=$2 or m.branch_id is null or m.owner_id=$3)", [can(u, "load.view_all"), u.branch_id, u.id])]);
  return { rows, total: n, late: late[0].n };
});
view("message", ["inbox.view", "track.update"], async (u, p) => {
  const [m] = await query("select m.*, v.name vendor, pa.name partner, us.name owner, l.ref load_ref, l.branch_id load_branch, l.owner_id load_owner, e.ref enquiry_ref from messages m left join vendors v on v.id=m.vendor_id left join partners pa on pa.id=m.partner_id left join users us on us.id=m.owner_id left join loads l on l.id=m.load_id left join enquiries e on e.id=m.enquiry_id where m.id=$1", [num(p.id, 0, 2e9)]);
  // A sent message carries no branch of its own. It is as visible as the load it is about, or the message it answers.
  const [to] = m?.direction === "out" && !m.load_id && m.reply_to_id ? await query("select * from messages where id=$1", [m.reply_to_id]) : [];
  if (!m || !(m.direction === "out" ? m.created_by === u.id || can(u, "load.view_all") || (m.load_id ? canSeeLoad(u, { branch_id: m.load_branch, owner_id: m.load_owner }) : !!to && canSeeMessage(u, to)) : canSeeMessage(u, m))) throw new Problem("That message doesn't exist, or it belongs to another branch.", 404);
  const ls = loadScope(u, "l", 2), [files, thread, legs] = await Promise.all([query("select id, name, mime, size from files where message_id=$1", [m.id]),
    query("select id, direction, channel, sender_name, recipient, subject, body, delivery, received_at, purpose from messages where id<>$1 and (reply_to_id=$1 or id=$2 or ($3::int is not null and enquiry_id=$3)) order by id limit 50", [m.id, m.reply_to_id, m.enquiry_id]),
    m.partner_id ? query("select g.id, g.seq, g.mode, l.ref, o.name \"from\", d.name \"to\" from legs g join loads l on l.id=g.load_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id where g.partner_id=$1 and g.status in ('moving','held') and " + ls.sql + " order by g.id desc limit 30", [m.partner_id, ...ls.params]) : []]);
  // Work done ahead is shown only to people who may use it.
  const ahead = m.extraction?.ahead; if (ahead) { if (!can(u, "price.quote")) delete ahead.price; if (!can(u, "match.settle") && !can(u, "match.confirm") && !can(u, "inbox.work")) delete ahead.duplicate; if (!can(u, "track.update")) delete ahead.update; }
  return { ...m, files, thread, legs };
});
view("enquiries", ["load.view", "load.view_all"], async (u, p) => {
  const s = loadScope(u, "l", 1), v = [...s.params], w = [s.sql], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (p.status) add("e.status=$?", p.status); if (p.vendor) add("e.vendor_id=$?", num(p.vendor, 0, 2e9)); if (p.missing) w.push("jsonb_array_length(e.missing)>0 and e.status in ('new','matched')");
  if (p.q) add("e.id=any(array(select id from enquiries where ref ilike $? or cargo_text ilike $? union all select id from enquiries where vendor_id in (select id from vendors where name ilike $?) union all select id from enquiries where load_id in (select id from loads where ref ilike $?)))", like(p.q));
  const where = w.join(" and "), from = "from enquiries e join loads l on l.id=e.load_id left join vendors ve on ve.id=e.vendor_id left join cargo_types c on c.id=e.cargo_type_id left join locations o on o.id=e.origin_id left join locations d on d.id=e.dest_id left join users us on us.id=e.owner_id left join messages m on m.id=e.message_id";
  const [rows, [{ n }]] = await Promise.all([query(`select e.id, e.ref, e.load_id, e.cargo_text, e.quantity, e.unit, e.ready_on, e.status, e.missing, e.created_at, e.intent, e.target_price, e.target_currency, ve.name vendor, c.name cargo_type, coalesce(o.name,e.origin_text) origin, coalesce(d.name,e.dest_text) destination, l.ref load_ref, us.name owner, m.channel ${from} where ${where} order by e.id desc limit ${num(p.limit, 80, 10000)}`, v), query(`select count(*) n ${from} where ${where}`, v)]);
  return { rows, total: n };
});
view("decisions", null, async (u) => {
  const s = loadScope(u, "l", 1), s3 = loadScope(u, "l", 3), settle = can(u, "match.settle");
  const [matches, approvals, mine, space] = await Promise.all([
    settle || can(u, "match.confirm") ? query(`select m.*, e.ref enquiry_ref, e.cargo_text, e.quantity, e.unit, e.ready_on, e.raw_text, coalesce(o.name,e.origin_text) origin, coalesce(d.name,e.dest_text) destination, ve.name vendor, l.ref load_ref, l.title load_title, l.qty_min, l.qty_max, l.qty_confirmed, l.unit load_unit, l.ready_on load_ready, l.stage load_stage, lo.name load_origin, ld.name load_dest, e.load_id own_load,
        (select jsonb_agg(jsonb_build_object('vendor',v2.name,'text',left(e2.raw_text,600),'quantity',e2.quantity,'unit',e2.unit,'ref',e2.ref) order by e2.id) from enquiries e2 left join vendors v2 on v2.id=e2.vendor_id where e2.load_id=l.id) others
      from matches m join enquiries e on e.id=m.enquiry_id join loads l on l.id=m.load_id left join vendors ve on ve.id=e.vendor_id left join locations o on o.id=e.origin_id left join locations d on d.id=e.dest_id left join locations lo on lo.id=l.origin_id left join locations ld on ld.id=l.dest_id where m.status='open' and ${s.sql} order by m.escalated desc, m.id limit 100`, s.params) : [],
    query("select a.id, a.title, a.detail, a.reason, a.load_id, a.created_at, a.needs_permission, us.name asked_by, l.ref load_ref, l.title load_title from approvals a join users us on us.id=a.requested_by left join loads l on l.id=a.load_id where a.status='waiting' and a.needs_permission=any($1) and a.requested_by<>$2 and (l.id is null or " + s3.sql + ") order by a.id", [u.permissions, u.id, ...s3.params]),
    query("select a.id, a.title, a.detail, a.reason, a.status, a.load_id, a.created_at, a.decided_at, a.decision_note, d.name decided_by, l.ref load_ref from approvals a left join users d on d.id=a.decided_by left join loads l on l.id=a.load_id where a.requested_by=$1 order by a.id desc limit 15", [u.id]),
    can(u, "plan.approve") ? query("select a.id, a.weight_t, a.volume_cbm, a.reasons, a.created_at, a.cost_inr, a.saving_inr, l.id load_id, l.ref load_ref, l.title load_title, v.id voyage_id, v.name voyage, v.mode, us.name asked_by from allocations a join loads l on l.id=a.load_id join voyages v on v.id=a.voyage_id left join users us on us.id=a.proposed_by where a.status='proposed' and " + s.sql + " order by a.id", s.params) : []]);
  if (!seesCost(u)) for (const x of space) { delete x.cost_inr; delete x.saving_inr; }
  return { matches: matches.map((m) => ({ ...m, mine: settle || (!m.escalated && m.verdict === "same") })), approvals, mine, space };
});

/* ---------------------------------- Loads ---------------------------------- */
const LOAD_ORDER: Record<string, string> = { ref: "l.id", title: "l.title", stage: "array_position(array['enquiry','quoted','booked','planned','moving','delivered','invoiced','closed','lost','cancelled'], l.stage)", quantity: "coalesce(l.qty_confirmed, l.qty_max)", vendors: "vendors", owner: "us.name", ready: "l.ready_on", deliver: "l.deliver_by", alerts: "alerts", changed: "l.updated_at" };
view("loads", ["load.view", "load.view_all"], async (u, p) => {
  const s = loadScope(u, "l", 1), v = [...s.params], w = [s.sql], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (p.owner) add("(l.owner_id=$? or l.supervisor_id=$?)", num(p.owner, 0, 2e9));
  if (p.branch) add("l.branch_id=$?", num(p.branch, 0, 2e9)); if (p.cargo) add("l.cargo_type_id=$?", num(p.cargo, 0, 2e9)); if (p.vendor) add("exists (select 1 from enquiries e where e.load_id=l.id and e.vendor_id=$?)", num(p.vendor, 0, 2e9)); if (p.mine) add("(l.owner_id=$? or l.supervisor_id=$?)", u.id);
  if (p.trouble) w.push(`(exists (select 1 from alerts a where a.load_id=l.id and a.status<>'resolved' ${can(u, "money.view") ? "" : "and a.area<>'money'"}) or exists (select 1 from matches m where m.load_id=l.id and m.status='open'))`);
  if (p.q) add("(l.ref ilike $? or l.title ilike $? or o.name ilike $? or d.name ilike $? or vb.name ilike $?)", like(p.q));
  // The number beside each stage follows every filter except the stage itself.
  const anyStage = w.join(" and "), anyValues = [...v];
  if (p.stage) add("l.stage=any($?)", p.stage.split(",")); else if (p.open !== "0") w.push("l.stage not in ('closed','lost','cancelled')");
  const by = (p.sort ?? "").replace("-", ""), order = Object.hasOwn(LOAD_ORDER, by) ? LOAD_ORDER[by] : null, sort = order ? `${order} ${p.sort.startsWith("-") ? "desc" : "asc"} nulls last, l.id desc` : "l.id desc";
  const where = w.join(" and "), from = "from loads l left join cargo_types c on c.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id left join vendors vb on vb.id=l.vendor_id left join users us on us.id=l.owner_id left join branches b on b.id=l.branch_id", limit = num(p.limit, 100, 10000), off = num(p.offset, 0, 1e6);
  const [rows, [t], stages] = await Promise.all([
    query(`select l.id, l.ref, l.title, l.stage, l.qty_min, l.qty_max, l.qty_confirmed, l.unit, l.weight_t, l.ready_on, l.deliver_by, l.price, l.created_at, l.updated_at, l.parent_id, l.heavy, c.name cargo_type, c.category, o.name origin, d.name destination, vb.name vendor, us.name owner, b.name branch,
      (select count(distinct vendor_id) from enquiries e where e.load_id=l.id and e.status<>'withdrawn') vendors, (select count(*) from alerts a where a.load_id=l.id and a.status<>'resolved' ${can(u, "money.view") ? "" : "and a.area<>'money'"}) alerts, (select count(*) from matches m where m.load_id=l.id and m.status='open') matches,
      (select jsonb_build_object('mode',g.mode,'seq',g.seq,'to',x.name,'eta',g.eta,'status',g.status,'of',(select count(*) from legs where load_id=l.id and status<>'cancelled')) from legs g join locations x on x.id=g.to_id where g.load_id=l.id and g.status in ('moving','held','planned') order by (g.status='planned'), g.seq limit 1) leg ${from} where ${where} order by ${sort} limit ${limit} offset ${off}`, v),
    query(`select count(*) n ${from} where ${where}`, v), query(`select l.stage, count(*) n ${from} where ${anyStage} group by 1`, anyValues)]);
  return { rows, total: t.n, stages: Object.fromEntries(stages.map((x) => [x.stage, x.n])) };
});
export async function loadFor(u: User, id: number): Promise<Row> {
  const [l] = await query(`select l.*, c.name cargo_type, c.questions, c.tags, c.temp_min, c.temp_max, c.modes cargo_modes, o.name origin, o.country origin_country, d.name destination, d.country dest_country, v.name vendor, cl.name client, ow.name owner, su.name supervisor, b.name branch, p.ref parent_ref, pv.name preferred_vendor from loads l left join cargo_types c on c.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id left join vendors v on v.id=l.vendor_id left join vendors pv on pv.id=l.preferred_vendor_id left join clients cl on cl.id=l.client_id left join users ow on ow.id=l.owner_id left join users su on su.id=l.supervisor_id left join branches b on b.id=l.branch_id left join loads p on p.id=l.parent_id where l.id=$1`, [id]);
  if (!l || !canSeeLoad(u, l)) throw new Problem("That load doesn't exist, or it belongs to another branch.", 404);
  return Object.assign(l, holdRange(l.answers?.temperature, l.temp_min, l.temp_max));
}
view("load", ["load.view", "load.view_all"], async (u, p) => {
  const l = await loadFor(u, num(p.id, 0, 2e9)), root = l.parent_id ?? l.id, cost = seesCost(u), bill = seesBills(u), profit = seesProfit(u), money = can(u, "money.view");
  const [enquiries, matches, quotes, recipients, booking, legs, events, alerts, docs, checks, files, messages, notes, invoices, bills, charges, claims, batches, history, allocations, approvals, sums, joined] = await Promise.all([
    query("select e.*, v.name vendor, v.preferred, m.channel, us.name owner from enquiries e left join vendors v on v.id=e.vendor_id left join messages m on m.id=e.message_id left join users us on us.id=e.owner_id where e.load_id=$1 order by e.id", [l.id]),
    query("select m.*, e.ref enquiry_ref, v.name vendor, x.ref load_ref, x.id near_id, us.name decided_name from matches m join enquiries e on e.id=m.enquiry_id left join vendors v on v.id=e.vendor_id left join loads x on x.id=m.load_id left join users us on us.id=m.decided_by where m.id in (select id from matches where load_id=$1 union all select y.id from matches y join enquiries z on z.id=y.enquiry_id where z.load_id=$1) and m.status<>'superseded' and m.load_id is not null order by m.id desc limit 30", [l.id]),
    query("select q.*, us.name by from quotes q left join users us on us.id=q.created_by where q.load_id=$1 order by q.version desc", [root]),
    query("select r.*, v.name vendor, e.ref enquiry_ref, m.delivery from quote_recipients r join quotes q on q.id=r.quote_id join vendors v on v.id=r.vendor_id left join enquiries e on e.id=r.enquiry_id left join messages m on m.id=r.message_id where q.load_id=$1 order by r.id", [root]),
    query("select b.*, v.name vendor, us.name by from bookings b join vendors v on v.id=b.vendor_id left join users us on us.id=b.created_by where b.load_id=$1 order by b.id desc", [root]),
    query(`select g.*, p.name partner, p.phone partner_phone, o.name "from", o.lat flat, o.lon flon, d.name "to", d.lat tlat, d.lon tlon, v.name voyage, h.number own_vehicle, k.ref load_ref from legs g left join vehicles h on h.id=g.vehicle_id join loads k on k.id=g.load_id left join partners p on p.id=g.partner_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id left join voyages v on v.id=g.voyage_id where g.load_id in (select $1::int union all select id from loads where parent_id=$1) and g.status<>'cancelled' order by g.load_id, g.seq`, [l.id]),
    query("select t.*, us.name by, k.ref load_ref, g.seq from tracking_events t join loads k on k.id=t.load_id left join legs g on g.id=t.leg_id left join users us on us.id=t.created_by where t.load_id in (select $1::int union all select id from loads where parent_id=$1) order by t.at desc, t.id desc limit 100", [l.id]),
    query(`select a.*, us.name owner from alerts a left join users us on us.id=a.owner_id where a.load_id in (select $1::int union all select id from loads where parent_id=$1) ${money ? "" : "and a.area<>'money'"} order by (a.status='resolved'), a.id desc limit 50`, [l.id]),
    query("select d.*, f.name file_name, us.name by from load_documents d left join files f on f.id=d.file_id left join users us on us.id=d.updated_by where d.load_id=$1 order by d.phase desc, d.legal desc, d.id", [l.id]),
    query("select k.*, us.name by from load_checks k left join users us on us.id=k.done_by where k.load_id=$1 order by k.phase desc, k.id", [l.id]),
    query("select f.id, f.name, f.mime, f.size, f.kind, f.created_at, us.name by from files f left join users us on us.id=f.uploaded_by where f.id in (select id from files where load_id=$1 union all select y.id from files y join messages z on z.id=y.message_id where z.load_id=$1) order by f.id desc", [l.id]),
    query("select m.id, m.channel, m.direction, m.sender_name, m.recipient, m.subject, m.body, m.received_at, m.delivery, m.purpose, v.name vendor, p.name partner from messages m left join vendors v on v.id=m.vendor_id left join partners p on p.id=m.partner_id where m.load_id=$1 order by m.id desc limit 80", [l.id]),
    query("select n.id, n.body, n.created_at, us.name by from notes n join users us on us.id=n.user_id where n.load_id=$1 order by n.id desc", [l.id]),
    money ? query("select i.*, v.name vendor, coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'ref',n.ref,'amount',n.amount,'total',n.total,'reason',n.reason,'issued_on',n.issued_on) order by n.id) from credit_notes n where n.invoice_id=i.id),'[]') credits from invoices i join vendors v on v.id=i.vendor_id where i.load_id=$1 order by i.id", [root]) : [],
    money && bill ? query("select b.*, p.name partner, g.seq from partner_bills b join partners p on p.id=b.partner_id left join legs g on g.id=b.leg_id where b.load_id in (select $1::int union all select id from loads where parent_id=$1) order by b.id", [l.id]) : [],
    query("select c.*, us.name by from charges c left join users us on us.id=c.created_by where c.load_id in (select $1::int union all select id from loads where parent_id=$1) order by c.id", [l.id]).then((x) => (money || cost ? x : x.filter((c) => c.bill_vendor || c.created_by === u.id))),
    query("select * from claims where load_id in (select $1::int union all select id from loads where parent_id=$1) order by id", [l.id]),
    query("select id, ref, title, stage, qty_confirmed, unit from loads where parent_id=$1 order by id", [l.id]),
    query("select id, at, actor, action, summary, reason from history where load_id=$1 and (entity<>'bill' or $2) and ((entity<>'invoice' and action not in ('charge.added','charge.changed','charge.removed')) or $3) order by id desc limit 100", [l.id, bill, money || cost]),
    query("select a.*, v.name voyage, v.mode, us.name asked_by, ap.name approved_name from allocations a join voyages v on v.id=a.voyage_id left join users us on us.id=a.proposed_by left join users ap on ap.id=a.approved_by where a.load_id in (select $1::int union all select id from loads where parent_id=$1) and a.status<>'released' order by a.id", [l.id]),
    query("select a.id, a.title, a.detail, a.reason, a.status, a.needs_permission, a.requested_by, a.created_at, us.name asked_by from approvals a join users us on us.id=a.requested_by where a.load_id=$1 and a.status='waiting' order by a.id", [l.id]),
    profit ? query("select revenue, cost from load_money where load_id=$1", [root]) : [],
    query("select id, ref from loads where lost_reason=$1", [`Joined to ${l.ref}`])]);
  for (const q of quotes) if (!profit) { delete q.margin_pct; q.breakdown = { legs: (q.breakdown.legs ?? []).map((g: Row) => ({ mode: g.mode, from: g.from, to: g.to, partner: g.partner, days: g.days, ...(cost ? { cost: g.cost } : {}) })), manual: q.breakdown.manual, ...(cost ? { extras: q.breakdown.extras } : {}) }; if (!cost) delete q.cost_inr; }
  // Whoever checks partner bills sees what was agreed for each leg.
  if (!cost) { for (const g of legs) { if (bill) g.agreed = g.agreed_cost; delete g.agreed_cost; } for (const a of allocations) { delete a.cost_inr; delete a.saving_inr; } }
  return { ...l, enquiries, matches, quotes: quotes.map((q) => ({ ...q, to: recipients.filter((r) => r.quote_id === q.id) })), booking: booking.find((b) => b.status === "active") ?? null, bookings: booking, legs, events, alerts, docs, checks, files, messages, notes, invoices, bills, charges, claims, batches, history, allocations, approvals, money: sums[0] ?? null, joined };
});
view("price", "price.quote", async (u, p) => {
  const l = await loadFor(u, num(p.id, 0, 2e9)), typed = Number(p.quantity), n = typed > 0 && typed <= 1e9 ? typed : (l.qty_confirmed ?? l.qty_max); if (!n) return { options: [], notes: ["Add the quantity first."], quantity: null };
  const { options: o, notes, stamp } = await checkedOptions(query, l, n, u.id), low = Math.min(...o.map((x) => x.cost)), [min] = await query("select params from rules where key='min_margin'"), sees = seesCost(u);
  return { notes, stamp: o.length ? stamp : null, quantity: n, min_margin: seesProfit(u) ? min.params.percent : null, options: o.map((x) => ({ key: x.key, price: x.price, days: x.days, valid_until: x.valid_until, note: x.cost <= low * 1.001 ? "Lowest cost" : `${Math.round((x.cost / low - 1) * 100)}% above the lowest`, legs: x.legs.map((g) => ({ mode: g.mode, from: g.from, to: g.to, partner: g.partner, days: g.days, valid_to: g.valid_to, ...(sees ? { cost: g.cost, rate: g.rate, unit: g.unit, currency: g.currency, amount: g.amount } : {}) })), ...(sees ? { cost: x.cost, extras: x.extras, base: x.base } : {}), ...(seesProfit(u) ? { margin_pct: x.margin_pct } : {}) })) };
});
view("space", ["plan.edit", "plan.approve"], async (u, p) => {
  const l = await loadFor(u, num(p.id, 0, 2e9)), { items: rows, stamp } = await checkedVoyages(query, l, u.id), sees = seesCost(u), rule = (await query("select mode from rules where key='space_approval'"))[0].mode;
  return { stamp: rows.length ? stamp : null, needs_approval: (rule === "approval" || rule === "stop") && !can(u, "plan.approve"), rows: rows.map(({ rank, ...x }) => { void rank; if (!sees) { delete x.cost; delete x.saving; } return x; }) };
});
view("vendors", ["price.quote", "vendor.manage", "money.view"], async (u, p) => {
  const rows = await query(`select v.*, (select count(*) from enquiries e where e.vendor_id=v.id) enquiries, (select count(*) from enquiries e where e.vendor_id=v.id and e.status='won') won, (select count(*) from enquiries e where e.vendor_id=v.id and e.status in ('new','matched','quoted')) open, (select coalesce(sum(i.total-i.credited-i.paid),0) from invoices i where i.vendor_id=v.id and i.status='open') owed, (select coalesce(sum(i.total-i.credited-i.paid),0) from invoices i where i.vendor_id=v.id and i.status='open' and i.due_on<$1) overdue from vendors v ${p.q ? "where v.name ilike $2 or v.city ilike $2" : ""} order by v.name limit 500`, p.q ? [today(), like(p.q)] : [today()]);
  if (!can(u, "money.view") && !can(u, "credit.change")) for (const r of rows) { delete r.owed; delete r.overdue; delete r.credit_limit; } return { rows };
});
view("vendor", ["price.quote", "vendor.manage", "money.view"], async (u, p) => {
  const [v] = await query("select * from vendors where id=$1", [num(p.id, 0, 2e9)]); if (!v) throw new Problem("That vendor no longer exists.", 404); const s = loadScope(u, "l", 2), money = can(u, "money.view") || can(u, "credit.change");
  const loads = await query(`select l.id, l.ref, l.title, l.stage, e.ref enquiry_ref, e.status, e.created_at, case when l.vendor_id=$1 then l.price end price from enquiries e join loads l on l.id=e.load_id where e.vendor_id=$1 and ${s.sql} order by e.id desc limit 40`, [v.id, ...s.params]);
  if (!money) delete v.credit_limit; return { ...v, loads, credit_used: money ? await creditUsed(query, v.id) : undefined };
});
view("partners", ["load.view", "load.view_all", "partner.manage"], async (_u, p) => {
  const rows = await query(`select p.*, coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'number',d.number,'expires_on',d.expires_on) order by d.expires_on desc) from partner_documents d where d.partner_id=p.id),'[]') docs, s.done, s.on_time, s.active, (select count(distinct c.id) from claims c join legs g on g.load_id=c.load_id where g.partner_id=p.id and c.against='partner') claims from partners p left join lateral (select count(*) filter (where status='done') done, round(100.0*count(*) filter (where status='done' and actual_end<=planned_end+interval '12 hours')/nullif(count(*) filter (where status='done'),0),0) on_time, count(*) filter (where status in ('moving','held')) active from legs g where g.partner_id=p.id) s on true ${p.q ? "where p.name ilike $1 or p.city ilike $1" : ""} order by p.name limit 500`, p.q ? [like(p.q)] : []);
  return { rows: rows.map((r) => ({ ...r, problems: judgePartner(r, r.docs) })) };
});
view("partner", ["load.view", "load.view_all", "partner.manage"], async (u, p) => { const s = loadScope(u, "l", 2); return { legs: await query(`select g.id, g.seq, g.mode, g.status, g.planned_end, g.actual_end, g.eta, l.id load_id, l.ref, o.name "from", d.name "to" from legs g join loads l on l.id=g.load_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id where g.partner_id=$1 and ${s.sql} order by g.id desc limit 40`, [num(p.id, 0, 2e9), ...s.params]) }; });
view("rates", "rates.manage", async (_u, p) => {
  const v: unknown[] = [], w = ["true"], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (p.q) add("(p.name ilike $? or o.name ilike $? or d.name ilike $?)", like(p.q)); if (p.mode) add("r.mode=$?", p.mode); if (p.live) add("r.active and r.valid_to>=$?", today());
  const [rows, surcharges] = await Promise.all([query(`select r.*, p.name partner, o.name "from", d.name "to" from rates r left join partners p on p.id=r.partner_id join locations o on o.id=r.origin_id join locations d on d.id=r.dest_id where ${w.join(" and ")} order by o.name, d.name, r.mode, r.rate limit 1000`, v), query("select * from surcharges order by id")]); return { rows, surcharges, today: today() };
});
view("money", "money.view", async (u) => {
  const t = today(), bill = seesBills(u), s = loadScope(u, "l", 1), s2 = loadScope(u, "l", 2);
  const [invoices, bills, ready, age, claims, payments, charges, vendors] = await Promise.all([
    query("select i.id, i.ref, i.load_id, i.kind, i.total, i.credited, i.paid, i.issued_on, i.due_on, i.status, v.name vendor, l.ref load_ref from invoices i join vendors v on v.id=i.vendor_id join loads l on l.id=i.load_id where i.status='open' and " + s.sql + " order by i.due_on limit 10000", s.params),
    bill ? query("select b.*, p.name partner, l.ref load_ref, g.seq from partner_bills b join partners p on p.id=b.partner_id join loads l on l.id=b.load_id left join legs g on g.id=b.leg_id where b.status in ('received','approved','disputed') and " + s.sql + " order by (b.status='received') desc, b.due_on limit 10000", s.params) : [],
    query("select l.id, l.ref, l.title, l.price, l.delivered_at, v.name vendor, not exists(" + NO_PROOF("l.id") + ") proof from loads l left join vendors v on v.id=l.vendor_id where l.stage='delivered' and l.parent_id is null and " + s.sql + " order by l.delivered_at limit 1000", s.params),
    query("select coalesce(sum(total-credited-paid) filter (where due_on>=$1),0) b0, coalesce(sum(total-credited-paid) filter (where due_on<$1 and due_on>=$1::date-30),0) b1, coalesce(sum(total-credited-paid) filter (where due_on<$1::date-30 and due_on>=$1::date-60),0) b2, coalesce(sum(total-credited-paid) filter (where due_on<$1::date-60),0) b3 from invoices i join loads l on l.id=i.load_id where status='open' and " + s2.sql, [t, ...s2.params]),
    query("select c.*, l.ref load_ref from claims c join loads l on l.id=c.load_id where " + s.sql + " order by (c.status in ('settled','rejected')), c.id desc limit 100", s.params),
    query(`select p.*, v.name vendor, pa.name partner, i.ref invoice_ref, b.number bill_number, l.ref load_ref from payments p left join vendors v on v.id=p.vendor_id left join partners pa on pa.id=p.partner_id left join invoices i on i.id=p.invoice_id left join partner_bills b on b.id=p.bill_id left join loads l on l.id=p.load_id where ${s.sql} ${bill ? "" : "and p.direction='in'"} order by p.id desc limit 60`, s.params),
    query("select l.id, l.ref, sum(c.amount) amount, count(*) n from charges c join loads l on l.id=c.load_id where c.bill_vendor and not c.invoiced and l.stage in ('invoiced','cancelled') and " + s.sql + " group by l.id, l.ref", s.params),
    query("select v.id, v.name, v.credit_limit, v.credit_days, sum(i.total-i.credited-i.paid) owed, sum(i.total-i.credited-i.paid) filter (where i.due_on<$1) overdue from vendors v join invoices i on i.vendor_id=v.id and i.status='open' join loads l on l.id=i.load_id where " + s2.sql + " group by v.id order by owed desc limit 100", [t, ...s2.params])]);
  return { today: t, invoices, bills, ready, aging: age[0], claims, payments, charges, vendors, sees_cost: bill };
});
/** The invoice is printed for one vendor, so it describes the cargo in that vendor's words. The load's own title may come from someone else's enquiry. */
view("invoice", "money.view", async (u, p) => { const [i] = await query("select i.*, v.name vendor, v.contact, v.email vendor_email, v.city, l.ref load_ref, (select e.cargo_text from enquiries e where e.load_id=coalesce(l.parent_id,l.id) and e.vendor_id=i.vendor_id order by e.id desc limit 1) cargo_words, ct.name cargo_type, o.name origin, d.name destination, us.name by from invoices i join vendors v on v.id=i.vendor_id join loads l on l.id=i.load_id left join cargo_types ct on ct.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id left join users us on us.id=i.created_by where i.id=$1", [num(p.id, 0, 2e9)]); if (!i) throw new Problem("That invoice no longer exists.", 404); await loadFor(u, i.load_id); return { ...i, load_title: [shortCargo(i.cargo_words) || i.cargo_type, i.origin && i.destination && `${i.origin} to ${i.destination}`].filter(Boolean).join(", "), credits: await query("select id, ref, amount, tax_pct, total, reason, issued_on from credit_notes where invoice_id=$1 order by id", [i.id]), payments: await query("select id, amount, method, reference, paid_on from payments where invoice_id=$1 order by paid_on, id", [i.id]), company: (await settings(query)).company }; });
view("quote", "price.quote", async (u, p) => { const [q] = await query("select id, ref, load_id, quantity, unit, total, currency, valid_until, created_at from quotes where id=$1", [num(p.id, 0, 2e9)]); if (!q) throw new Problem("That quote no longer exists.", 404); const l = await loadFor(u, q.load_id), [r] = p.vendor ? await query("select r.total, v.name, v.contact, e.ref from quote_recipients r join vendors v on v.id=r.vendor_id left join enquiries e on e.id=r.enquiry_id where r.quote_id=$1 and r.vendor_id=$2", [q.id, num(p.vendor, 0, 2e9)]) : []; return { ...q, total: r?.total ?? q.total, vendor: r?.name, contact: r?.contact, enquiry_ref: r?.ref, cargo: l.cargo_type, origin: l.origin, destination: l.destination, company: (await settings(query)).company }; });
