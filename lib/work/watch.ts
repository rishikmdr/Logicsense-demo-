import { inr, SYSTEM, today, type User } from "../core";
import { query, tx, type Q, type Row } from "../db";
import { along, pathFor, type Pt } from "../geo";
import { deliver } from "../connect/send";
import { ships } from "../connect/ships";
import { askPartner, raise } from "./moving";
import { closeAlert } from "./enquiries";

const bot: User = { ...SYSTEM };
const g = globalThis as unknown as { __lsTick?: number; __lsBusy?: Promise<void> };
/** Look over everything that is moving or waiting. Runs at most once a minute, whoever triggers it. */
export async function watch(force = false): Promise<void> {
  if (g.__lsBusy) return g.__lsBusy;
  if (!force && g.__lsTick && Date.now() - g.__lsTick < 60_000) return;
  g.__lsTick = Date.now();
  g.__lsBusy = run(force).catch((e) => console.error(JSON.stringify({ level: "error", at: "watch", message: String(e?.message ?? e) }))).finally(() => { g.__lsBusy = undefined; });
  return g.__lsBusy;
}
async function run(force: boolean) {
  // Several servers may be running: only the one that claims this minute does the work.
  const [claim] = await query("insert into settings(key,value,updated_at) values ('last_watch','{}',now()) on conflict (key) do update set updated_at=now() where settings.updated_at < now()-interval '55 seconds' or $1 returning key", [force]);
  if (!claim) return;
  if (process.env.DEMO_DATA !== "off") await moveExamples();
  await ships();
  const outbox = await tx((q) => look(q));
  for (const m of outbox) await deliver(m);
}
const hours = (r: Row | undefined, k = "hours") => Number(r?.params?.[k] ?? 0);
export async function look(q: Q): Promise<number[]> {
  const c = { q, user: bot }, rules = new Map((await q("select * from rules")).map((r) => [r.key, r])), on = (k: string) => rules.get(k)?.mode !== "off", outbox: number[] = [];
  await q("update quotes set status='expired' where status in ('ready','sent') and valid_until<$1", [today()]);
  if (on("reply_time")) for (const m of await q("select id, sender_name, channel, branch_id, load_id, partner_id, reply_by from messages where direction='in' and status='new' and answered_at is null and reply_by<now() and not exists (select 1 from alerts a where a.dedupe='reply:'||messages.id and a.status<>'resolved') limit 200"))
    await raise(q, { dedupe: `reply:${m.id}`, area: "enquiry", severity: "warning", title: `${m.sender_name || "Someone"} is waiting for an answer`, detail: `Their ${m.channel === "phone" ? "call note" : `${m.channel} message`} has passed its reply time.`, suggestion: "Answer it, or hand it to someone who is free.", message_id: m.id, branch_id: m.branch_id, load_id: m.load_id });
  const legs = await q(`select g.*, l.ref, l.branch_id, l.deliver_by, l.dest_id, p.name partner, d.name "to", n.id next_id, n.planned_start next_start, n.mode next_mode, n.seq next_seq from legs g join loads l on l.id=g.load_id left join partners p on p.id=g.partner_id join locations d on d.id=g.to_id left join lateral (select * from legs x where x.load_id=g.load_id and x.status='planned' and x.seq>g.seq order by seq limit 1) n on true where g.status in ('moving','held')`);
  for (const x of legs) {
    const base = { load_id: x.load_id, leg_id: x.id, partner_id: x.partner_id, branch_id: x.branch_id }, quiet = (Date.now() - +new Date(x.last_update_at ?? x.actual_start ?? Date.now())) / 36e5;
    if (on("silent_partner") && quiet > x.update_every_hours) {
      // First the assistant asks. A person is only disturbed when there is still no answer.
      const [asked] = await q("select id from messages where leg_id=$1 and purpose='ask_update' and direction='out' and created_at>$2 limit 1", [x.id, x.last_update_at ?? x.actual_start]);
      if (!asked && x.partner_id) outbox.push(await askPartner(c, x.id));
      if (quiet > x.update_every_hours + hours(rules.get("silent_partner"))) await raise(q, { ...base, dedupe: `silent:${x.id}`, area: "movement", severity: "serious", title: `${x.ref}: no update from ${x.partner ?? "the partner"} for ${Math.round(quiet)} hours`, detail: `Leg ${x.seq} to ${x.to}. LogiSense has already asked${asked ? "" : " just now"}.`, suggestion: "Call the driver or the partner's office." });
    }
    const late = x.planned_end && x.eta ? (+new Date(x.eta) - +new Date(x.planned_end)) / 36e5 : 0, past = x.eta ? (Date.now() - +new Date(x.eta)) / 36e5 : 0;
    if (on("late_leg") && late > hours(rules.get("late_leg"))) await raise(q, { ...base, dedupe: `late:${x.id}`, area: "movement", severity: "warning", title: `${x.ref}: arriving in ${x.to} about ${late > 48 ? `${Math.round(late / 24)} days` : `${Math.round(late)} hours`} late`, detail: `Leg ${x.seq} by ${x.mode}.`, suggestion: x.next_id ? "Check that the next leg still connects, then tell the vendor." : "Tell the vendor the new arrival time." });
    if (on("late_leg") && past > hours(rules.get("late_leg"))) await raise(q, { ...base, dedupe: `due:${x.id}`, area: "movement", severity: "serious", title: `${x.ref}: should have reached ${x.to} by now`, detail: `Nobody has recorded the arrival of leg ${x.seq}.`, suggestion: "Confirm with the partner and finish the leg, or enter a new arrival time." });
    if (x.next_id && x.next_start && x.eta && +new Date(x.eta) > +new Date(x.next_start)) await raise(q, { ...base, dedupe: `connect:${x.next_id}`, area: "movement", severity: "serious", title: `${x.ref}: may miss the ${x.next_mode === "sea" ? "ship" : x.next_mode === "rail" ? "train" : "next vehicle"} from ${x.to}`, detail: `Leg ${x.seq} arrives after leg ${x.next_seq} is due to leave.`, suggestion: "Rebook the next leg, or speed up this one." });
  }
  for (const x of await q(`select g.id, g.seq, g.load_id, l.ref, l.branch_id, v.name, v.id vid, (s->>'cutoff')::timestamptz cutoff from legs g join loads l on l.id=g.load_id join voyages v on v.id=g.voyage_id, jsonb_array_elements(v.stops) s where g.status='planned' and (s->>'location_id')::int=g.from_id and (s->>'cutoff')::timestamptz between now() and now()+interval '36 hours'`))
    await raise(q, { dedupe: `cutoff:${x.id}`, area: "port", severity: "serious", title: `${x.ref}: loading closes soon on ${x.name}`, detail: "The cut-off is less than 36 hours away and this leg has not been released.", suggestion: "Finish the papers and release the load, or move it to a later sailing.", load_id: x.load_id, leg_id: x.id, voyage_id: x.vid, branch_id: x.branch_id });
  if (on("expiring_papers")) for (const x of await q("select d.partner_id, d.kind, max(d.expires_on) ends, p.name from partner_documents d join partners p on p.id=d.partner_id where p.status='active' group by d.partner_id, d.kind, p.name having max(d.expires_on) < $1", [today(hours(rules.get("expiring_papers"), "days"))])) {
    const gone = x.ends < today();
    await raise(q, { dedupe: `paper:${x.partner_id}:${x.kind}`, area: "partner", severity: gone ? "serious" : "warning", title: `${x.name}: ${x.kind.toLowerCase()} ${gone ? "has expired" : `ends on ${x.ends}`}`, detail: gone ? "This partner can't be released to move cargo until a new paper is recorded." : "", suggestion: "Ask the partner for the new paper.", partner_id: x.partner_id });
  }
  for (const x of await q("select i.id, i.ref, i.total-i.paid left_, i.due_on, i.load_id, v.name from invoices i join vendors v on v.id=i.vendor_id where i.status='open' and i.due_on<$1", [today()]))
    await raise(q, { dedupe: `overdue:${x.id}`, area: "money", severity: +new Date(x.due_on) < Date.now() - 30 * 864e5 ? "serious" : "warning", title: `${x.name} owes ${inr(x.left_)}, due ${x.due_on}`, detail: `Invoice ${x.ref}.`, suggestion: "Call the vendor, and check their credit before the next booking.", load_id: x.load_id });
  return outbox;
}

/** Where a leg should be now, from its route and times. Shown as an estimate, never as a reported position. */
export function estimate(x: Row): { at: Pt; share: number; path: Pt[] } {
  const path = pathFor(x.mode, [x.flat, x.flon], [x.tlat, x.tlon]), a = +new Date(x.actual_start ?? x.planned_start ?? Date.now()), b = +new Date(x.eta ?? x.planned_end ?? Date.now() + 864e5), share = Math.max(0, Math.min(0.985, (Date.now() - a) / Math.max(1, b - a)));
  return { at: along(path, share), share, path };
}
/** Keeps the example loads moving so the demo looks alive. Real loads are never touched: only legs marked as samples. */
async function moveExamples() {
  await tx(async (q) => {
    const c = { q, user: { ...bot, name: "Example data" } };
    for (const x of await q(`select g.*, l.ref, l.dest_id, o.lat flat, o.lon flon, d.lat tlat, d.lon tlon, d.name "to" from legs g join loads l on l.id=g.load_id join locations o on o.id=g.from_id join locations d on d.id=g.to_id where g.sample and g.status='moving' and g.position_source<>'quiet' and (g.last_update_at<now()-make_interval(hours=>g.update_every_hours::int) or g.eta<now()) limit 60 for update of g`)) {
      if (+new Date(x.eta) < Date.now()) {
        await q("update legs set status='done', actual_end=eta, last_update_at=eta, lat=$2, lon=$3 where id=$1", [x.id, x.tlat, x.tlon]);
        const [n] = await q("select id from legs where load_id=$1 and status='planned' order by seq limit 1", [x.load_id]), end = !n && x.to_id === x.dest_id;
        await q("insert into tracking_events(load_id, leg_id, type, at, place, lat, lon, source, note) values ($1,$2,$3,$4,$5,$6,$7,'example','Example update')", [x.load_id, x.id, end ? "delivered" : "arrived", x.eta, x.to, x.tlat, x.tlon]);
        for (const k of ["silent", "late", "due", "delay"]) await closeAlert(c, `${k}:${x.id}`, "The leg finished");
        if (n) await q("update legs set status='moving', sample=true, actual_start=now(), last_update_at=now(), eta=now()+(planned_end-planned_start) where id=$1", [n.id]);
        else if (end) await q("update loads set stage='delivered', delivered_at=now(), updated_at=now() where id=$1 and stage='moving'", [x.load_id]);
      } else {
        const { at } = estimate(x);
        await q("update legs set last_update_at=now()-make_interval(mins=>(random()*90)::int), lat=$2, lon=$3, position_source='example' where id=$1", [x.id, at[0], at[1]]);
        await q("insert into tracking_events(load_id, leg_id, type, at, lat, lon, source, note) values ($1,$2,'position',now(),$3,$4,'example','Example update')", [x.load_id, x.id, at[0], at[1]]);
      }
    }
  });
}
