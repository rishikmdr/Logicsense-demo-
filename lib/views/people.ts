import { loadScope, today, view, type User } from "../core";
import { query, type Q, type Row } from "../db";
import { aiConnected, last, MODEL } from "../ai/claude";
import { TEAM } from "../ai/team";
import { shipStatus } from "../connect/ships";
import { channelStatus, outside } from "../connect/send";
import { settings } from "../work/pricing";
import { PERMISSIONS } from "../permissions";
import { like, num, seesBills } from "./work";

/* ---------------------------------- My day ---------------------------------- */
view("day", ["load.view", "load.view_all", "inbox.view"], async (u) => {
  const s = loadScope(u, "l", 1), n = s.params.length, me = `$${n + 1}`;
  const [messages, missing, matches, quotes, tell, alerts, handovers, team] = await Promise.all([
    u.permissions.includes("inbox.view") ? query("select id, channel, sender_name, subject, left(body,160) || case when length(body)>160 then '…' else '' end preview, reply_by, received_at, owner_id from messages where direction='in' and status='new' and (owner_id=$1 or (owner_id is null and ($3 or branch_id=$2 or branch_id is null))) order by (owner_id=$1) desc nulls last, reply_by limit 12", [u.id, u.branch_id, u.permissions.includes("load.view_all")]) : [],
    query(`select e.id, e.ref, e.missing, e.cargo_text, v.name vendor, l.id load_id, l.ref load_ref from enquiries e join loads l on l.id=e.load_id left join vendors v on v.id=e.vendor_id where jsonb_array_length(e.missing)>0 and e.status in ('new','matched') and (e.owner_id=${me} or l.owner_id=${me}) and ${s.sql} order by e.id desc limit 12`, [...s.params, u.id]),
    query(`select m.id, m.summary, m.sureness, e.ref enquiry_ref, x.ref load_ref, l.id load_id from matches m join enquiries e on e.id=m.enquiry_id join loads l on l.id=e.load_id join loads x on x.id=m.load_id where m.status='open' and not m.escalated and (e.owner_id=${me} or l.owner_id=${me}) and ${s.sql} order by m.id limit 12`, [...s.params, u.id]),
    query(`select l.id, l.ref, l.title, q.ref quote_ref, q.valid_until, q.status, (select count(*) from quote_recipients r where r.quote_id=q.id and r.response='waiting') waiting from loads l join quotes q on q.load_id=l.id and q.status in ('ready','sent') where l.stage in ('enquiry','quoted') and (l.owner_id=${me} or l.supervisor_id=${me}) and ${s.sql} order by q.valid_until limit 12`, [...s.params, u.id]),
    // Vendors hear about trouble from us first: something happened since they were last told.
    query(`select l.id, l.ref, l.title, v.name vendor, t.type, t.at, t.place from loads l join vendors v on v.id=l.vendor_id join lateral (select * from tracking_events t where t.load_id=l.id and t.type not in ('position','note','condition') order by t.at desc limit 1) t on true where l.stage in ('moving','delivered') and (l.owner_id=${me} or l.supervisor_id=${me}) and ${s.sql} and t.at>now()-interval '4 days' and not exists (select 1 from messages m where m.load_id=l.id and m.purpose='progress' and m.created_at>t.at) order by t.at desc limit 12`, [...s.params, u.id]),
    query(`select a.id, a.title, a.severity, a.suggestion, a.load_id from alerts a left join loads l on l.id=a.load_id where a.status<>'resolved' and a.area<>'money' and (a.owner_id=${me} or l.owner_id=${me} or l.supervisor_id=${me}) order by array_position(array['critical','serious','warning','info'], a.severity) limit 12`.replaceAll(me, "$1"), [u.id]),
    query("select h.id, h.note, h.created_at, h.read_at, us.name by from handovers h join users us on us.id=h.user_id where h.read_at is null and h.user_id<>$1 and (h.to_user_id=$1 or (h.to_user_id is null and h.branch_id is not distinct from $2)) order by h.id desc limit 5", [u.id, u.branch_id]),
    query(`select count(*) filter (where l.stage in ('enquiry','quoted')) selling, count(*) filter (where l.stage in ('booked','planned')) preparing, count(*) filter (where l.stage='moving') moving, count(*) filter (where l.stage='delivered') delivered from loads l where (l.owner_id=${me} or l.supervisor_id=${me}) and ${s.sql}`, [...s.params, u.id])]);
  return { messages, missing, matches, quotes, tell, alerts, handovers, mine: team[0] };
});

/* ---------------------------------- Handover ---------------------------------- */
/** What the next person needs, gathered from the work itself so nothing is forgotten. */
export async function handoverDraft(q: Q, u: User): Promise<Row> {
  // One after the other, because this also runs inside a transaction, which can only do one thing at a time.
  const messages = await q("select id, sender_name name, subject, reply_by from messages where direction='in' and status='new' and (owner_id=$1 or (owner_id is null and branch_id is not distinct from $2)) order by reply_by limit 30", [u.id, u.branch_id]);
  const loads = await q("select id, ref, title, stage from loads where (owner_id=$1 or supervisor_id=$1) and stage in ('booked','planned','moving') order by array_position(array['moving','planned','booked'], stage), id desc limit 30", [u.id]);
  const alerts = await q("select a.id, a.title, a.severity, a.load_id from alerts a left join loads l on l.id=a.load_id where a.status<>'resolved' and a.area<>'money' and (a.owner_id=$1 or l.owner_id=$1 or l.supervisor_id=$1) order by array_position(array['critical','serious','warning','info'], a.severity) limit 30", [u.id]);
  const quotes = await q("select l.id, l.ref, q.ref quote_ref, q.valid_until from quotes q join loads l on l.id=q.load_id where q.status='sent' and l.stage='quoted' and l.owner_id=$1 order by q.valid_until limit 30", [u.id]);
  return { messages, loads, alerts, quotes };
}
view("handover", null, async (u) => ({ draft: await handoverDraft(query, u), rows: await query("select h.*, us.name by, t.name to_name from handovers h join users us on us.id=h.user_id left join users t on t.id=h.to_user_id where h.user_id=$1 or h.to_user_id=$1 or (h.to_user_id is null and h.branch_id is not distinct from $2) order by h.id desc limit 30", [u.id, u.branch_id]) }));

/* ---------------------------------- Administration ---------------------------------- */
view("admin", ["admin.people", "admin.rules", "admin.setup", "admin.connections"], async (u) => {
  const can = (p: string) => u.permissions.includes(p), out: Row = { permissions: PERMISSIONS };
  if (can("admin.people")) [out.users, out.personas, out.branches] = await Promise.all([query("select u.id, u.name, u.email, u.phone, u.branch_id, u.active, u.last_login_at, u.locked_until, b.name branch, coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) filter (where p.id is not null),'[]') personas from users u left join branches b on b.id=u.branch_id left join user_personas x on x.user_id=u.id left join personas p on p.id=x.persona_id group by u.id, b.name order by u.name"), query("select p.*, (select count(*) from user_personas x where x.persona_id=p.id) people from personas p order by p.id"), query("select * from branches order by name")]);
  if (can("admin.rules")) out.rules = await query("select * from rules order by position");
  if (can("admin.setup")) { const s = await settings(query); [out.cargo, out.places, out.targets, out.branches] = await Promise.all([query("select * from cargo_types order by name"), query("select * from locations order by country, name"), query("select * from targets order by year desc, quarter desc"), query("select * from branches order by name")]); out.settings = s; }
  if (can("admin.connections")) { out.keys = await query("select k.id, k.name, k.active, k.last_used_at, k.created_at, us.name by from api_keys k left join users us on us.id=k.created_by order by k.id desc");
    out.connections = [
      { key: "claude", name: "Claude", on: aiConnected(), ok: last.ok, message: last.message, at: last.at, detail: aiConnected() ? `Reading, comparing and answering with ${MODEL}.` : "Not connected. A simpler built-in reader does the reading and comparing until then.", needs: ["ANTHROPIC_API_KEY"] },
      { key: "email", name: "Email", on: outside.email(), ...channelStatus.email, detail: outside.email() ? "Replies and quotes are sent from your address." : "Not connected. Messages stay in LogiSense, marked as not sent.", needs: ["SMTP_URL", "EMAIL_FROM"], hook: "/api/intake/email" },
      { key: "whatsapp", name: "WhatsApp Business", on: outside.whatsapp(), ...channelStatus.whatsapp, detail: outside.whatsapp() ? "Replies are sent from your business number." : "Not connected. Paste WhatsApp messages into the inbox until then.", needs: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"], hook: "/api/intake/whatsapp" },
      { key: "ships", name: "Ship tracking (VesselFinder)", on: outside.ships(), ok: shipStatus.ok, message: shipStatus.message, at: shipStatus.at, detail: outside.ships() ? "Ships with an IMO or MMSI number show their live position." : "Not connected. Ships are shown where their timetable puts them.", needs: ["VESSELFINDER_KEY"] },
      { key: "other", name: "Anything else", on: true, ok: true, detail: "Any system can send messages into the inbox with an access key, for example a phone system or a web form.", needs: [], hook: "/api/intake/message" }]; }
  return out;
});
view("history", "history.view", async (u, p) => {
  const v: unknown[] = [], w = ["true"], add = (sql: string, x: unknown) => { v.push(x); w.push(sql.replaceAll("$?", `$${v.length}`)); };
  if (!seesBills(u)) w.push("h.entity<>'bill'"); // The same rule as the history of a single load.
  if (!u.permissions.includes("money.view") && !u.permissions.includes("profit.view")) w.push("h.entity<>'invoice' and h.action not like 'charge.%'");
  if (p.q) add("(h.summary ilike $? or h.actor ilike $? or h.reason ilike $?)", like(p.q)); if (p.kind === "overrides") w.push("h.action in ('rule.override','approval.given','approval.refused','approval.asked')"); else if (p.kind === "admin") w.push("h.entity in ('persona','user','rule','settings','key','cargo','branch','place')"); else if (p.kind === "money") w.push("h.entity in ('invoice','bill','quote','booking','claim','rate')");
  if (p.before) add("h.id<$?", num(p.before, 0, 9e15)); return { rows: await query(`select h.id, h.at, h.actor, h.action, h.summary, h.reason, h.load_id from history h where ${w.join(" and ")} order by h.id desc limit ${num(p.limit, 100, 20000)}`, v) };
});
view("fleet", "fleet.manage", async () => {
  const s = await settings(query); if (!s.features.fleet) return { off: true };
  const [rows, fuel, service] = await Promise.all([query("select v.*, (select sum(litres) from fuel_entries f where f.vehicle_id=v.id) litres, (select sum(amount) from fuel_entries f where f.vehicle_id=v.id) fuel_cost, (select max(odometer_km)-min(odometer_km) from fuel_entries f where f.vehicle_id=v.id) km, (select sum(litres) from fuel_entries f where f.vehicle_id=v.id and f.id<>(select min(id) from fuel_entries x where x.vehicle_id=v.id)) used from vehicles v order by v.number"), query("select f.*, v.number from fuel_entries f join vehicles v on v.id=f.vehicle_id order by f.id desc limit 40"), query("select m.*, v.number from maintenance m join vehicles v on v.id=m.vehicle_id order by coalesce(m.due_on,m.done_on) desc limit 40")]);
  return { off: false, today: today(), fuel, service, rows: rows.map((r) => ({ ...r, km_per_litre: r.km && r.used ? Math.round((r.km / r.used) * 10) / 10 : null })) };
});
view("asked", "ai.ask", async (u) => query("select id, question, answer, answered_by, stamp, created_at from ask_log where user_id=$1 order by id desc limit 15", [u.id]));

/** The agents at work: who did what, and what the QA agent said. Shows only the task and the checks, never the content. */
view("agents", null, async (u, p) => {
  const all = u.permissions.includes("history.view") || u.permissions.includes("load.view_all"), s = loadScope(u, "l", 2), base = `from agent_runs r left join loads l on l.id=r.load_id left join users u on u.id=r.user_id where (r.user_id=$1 ${all ? "or true" : `or (l.id is not null and ${s.sql})`})`, params: unknown[] = all ? [u.id] : [u.id, ...s.params];
  // Questions other people asked stay private to them, unless the viewer may see the full history.
  const mine = u.permissions.includes("history.view") ? "" : " and (r.trace not like 'ask:%' or r.user_id=$1)", one = (p.load ? ` and r.load_id=${num(p.load, 0, 2e9)}` : "") + (u.permissions.includes("money.view") ? "" : " and (r.agent<>'finance' or r.user_id=$1)"), which = p.agent && Object.hasOwn(TEAM, p.agent) ? ` and r.agent='${p.agent}'` : "", qa = ["passed", "corrected", "held"].includes(p.qa) ? ` and r.qa='${p.qa}'` : "";
  const rows = await query(`select r.id, r.trace, r.agent, r.task, r.load_id, l.ref load_ref, u.name person, r.worker, r.qa, r.qa_by, r.attempts, r.checks, r.notes, r.ms, r.created_at ${base}${mine}${one}${which}${qa} order by r.id desc limit ${p.load ? 60 : 120}`, params);
  if (p.load) return { rows, team: TEAM };
  const counts = await query(`select r.agent, count(*) n, count(*) filter (where r.qa='corrected') corrected, count(*) filter (where r.qa='held') held, count(*) filter (where r.worker='Claude') claude, max(r.created_at) last ${base}${mine}${one} and r.created_at>now()-interval '7 days' group by r.agent`, params);
  const total = counts.reduce((a, c) => ({ n: a.n + c.n, corrected: a.corrected + c.corrected, held: a.held + c.held }), { n: 0, corrected: 0, held: 0 });
  return { connected: aiConnected(), team: Object.entries(TEAM).map(([key, t]) => ({ key, ...t, ...(key === "qa" ? { n: total.n, corrected: total.corrected, held: total.held, last: counts.map((c) => c.last).sort().at(-1) ?? null } : { n: 0, corrected: 0, held: 0, last: null, ...(counts.find((c) => c.agent === key) ?? {}) }) })), total, rows };
});
