import { createHash } from "node:crypto";
import { z } from "zod";
import { canSeeLoad, command, Ctx, id, measured, MODES, optDay, optId, optNum, Problem, r2, SYSTEM, inr, text, today, when, type User } from "../core";
import { query, tx, type Q, type Row } from "../db";
import { givesOrders, judge, readMessage, readOffline, splitLoads, type Asked, type Candidate, type Judgement, type Reading, type ReadBy } from "../ai/reader";
import { linkRun, outgoingProblems, ruleWork, TEAM, type AgentKey, type Stamp } from "../ai/team";
import { UNITS } from "../catalog";
import { convert, qty, quantityText, shortCargo } from "../words";
import { deliver } from "../connect/send";

export const CHANNELS = ["email", "whatsapp", "phone", "file", "form", "sms", "other"] as const;
const OPEN = ["enquiry", "quoted", "booked", "planned"];

/* ---------------------------------- Messages ---------------------------------- */
export interface Incoming { channel: string; account?: string; external_id?: string | null; sender_name?: string; sender_address?: string; recipient?: string; subject?: string; body: string; received_at?: Date | null; vendor_id?: number | null; branch_id?: number | null; files?: { name: string; mime: string; data: Buffer }[] }

/** Every message is stored exactly as it arrived before anything else happens to it. */
export async function storeMessage(q: Q, m: Incoming, by: User): Promise<{ id: number; repeat: boolean }> {
  if (m.external_id) {
    const [old] = await q("select id from messages where channel=$1 and external_id=$2", [m.channel, m.external_id]);
    if (old) return { id: old.id, repeat: true };
  }
  const addr = (m.sender_address ?? "").trim().toLowerCase(), digits = addr.includes("@") ? "" : addr.replace(/\D/g, "").slice(-10);
  // Anyone can write any name. A name alone counts only when the message has no address, or we hold none for that company; otherwise a stranger could get a vendor's answers.
  const byName = "(lower(name)=lower($3) and ($1='' or (email='' and phone='')))";
  const [vendor] = m.vendor_id ? [{ id: m.vendor_id }] : await q("select id from vendors where status='active' and ((email<>'' and lower(email)=$1) or (length($2)=10 and right(regexp_replace(phone,'\\D','','g'),10)=$2) or " + byName + ") limit 1", [addr, digits, m.sender_name ?? ""]);
  const [partner] = vendor ? [] : await q("select id from partners where (email<>'' and lower(email)=$1) or (length($2)=10 and right(regexp_replace(phone,'\\D','','g'),10)=$2) or " + byName + " limit 1", [addr, digits, m.sender_name ?? ""]);
  const [driver] = vendor || partner || digits.length !== 10 ? [] : await q("select id, partner_id, load_id from legs where status in ('released','moving','held') and right(regexp_replace(driver_phone,'\\D','','g'),10)=$1 order by id desc limit 1", [digits]);
  const [rule] = await q("select params from rules where key='reply_time'");
  // A sender's clock can be wrong. A message can't have arrived in the future, or it would never count as late.
  const at = m.received_at && !isNaN(+m.received_at) && +m.received_at <= Date.now() + 6e5 && +m.received_at > Date.UTC(2000, 0, 1) ? m.received_at : null;
  const [row] = await q(
    `insert into messages(channel, account, external_id, sender_name, sender_address, recipient, subject, body, attachments, vendor_id, partner_id, load_id, leg_id, branch_id, received_at, reply_by, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,coalesce($15,now()),coalesce($15,now())+make_interval(hours=>$16),$17) on conflict (channel, external_id) where external_id is not null do nothing returning id`,
    [m.channel, m.account ?? "company", m.external_id ?? null, m.sender_name ?? "", m.sender_address ?? "", m.recipient ?? "", m.subject ?? "", m.body, JSON.stringify((m.files ?? []).map((f) => ({ name: f.name, size: f.data.length }))),
      vendor?.id ?? null, partner?.id ?? driver?.partner_id ?? null, driver?.load_id ?? null, driver?.id ?? null, m.branch_id ?? by.branch_id, at, Math.round(rule?.params?.hours ?? 4), by.id || null]);
  // The same message arrived twice at the same moment: the first one is kept.
  if (!row) return { id: (await q("select id from messages where channel=$1 and external_id=$2", [m.channel, m.external_id]))[0].id, repeat: true };
  for (const f of m.files ?? []) await saveFile(q, f, { message_id: row.id, by: by.id || null });
  return { id: row.id, repeat: false };
}
export async function saveFile(q: Q, f: { name: string; mime: string; data: Buffer }, o: { message_id?: number; load_id?: number; kind?: string; by: number | null }) {
  const { createHash } = await import("node:crypto");
  const [r] = await q("insert into files(name, mime, size, sha256, data, message_id, load_id, kind, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [f.name.replace(/[\x00-\x1f"\\/]/g, "_").slice(0, 180), f.mime.replace(/[^\w.+/-]/g, "").slice(0, 120) || "application/octet-stream", f.data.length, createHash("sha256").update(f.data).digest("hex"), f.data, o.message_id ?? null, o.load_id ?? null, o.kind ?? "attachment", o.by]);
  return r.id as number;
}

command({
  name: "message.add", title: "Add a message", permission: "inbox.work",
  schema: z.object({ channel: z.enum(CHANNELS), account: z.enum(["company", "personal"]).default("company"), sender_name: text(120).default(""), sender_address: text(160).default(""), subject: text(300).default(""), body: text(60_000).min(3, "Write or paste the message."), vendor_id: optId, received_at: when }),
  async run(c, a) {
    if (a.received_at && +a.received_at > Date.now() + 6e5) throw new Problem("The time received can't be in the future.");
    const { id } = await storeMessage(c.q, a, c.user);
    await c.q("update messages set owner_id=$2 where id=$1", [id, c.user.id]);
    await c.log("message.added", "message", id, `Added a ${a.channel} message${a.sender_name ? ` from ${a.sender_name}` : ""}${a.account === "personal" ? ", forwarded from a personal account" : ""}`);
    return { id };
  },
});
command({
  name: "message.assign", title: "Hand over a message", permission: ["inbox.assign", "inbox.work"], schema: z.object({ id, user_id: id }),
  async run(c, a) {
    if (a.user_id !== c.user.id) c.need("inbox.assign");
    const m = await c.message(a.id, true);
    const u = await c.one("select name from users where id=$1 and active", [a.user_id], "That person is no longer active.");
    if (m.owner_id && m.owner_id !== c.user.id && !c.can("inbox.assign")) throw new Problem("Someone else has already taken this message.", 409);
    // A message nobody had placed yet belongs from now on to the branch of whoever takes it.
    await c.q("update messages set owner_id=$2, branch_id=coalesce(branch_id,(select branch_id from users where id=$2)) where id=$1", [a.id, a.user_id]);
    await c.log("message.assigned", "message", a.id, `${u.name} now owns this message`);
  },
});
command({
  name: "message.set_aside", title: "Set a message aside", permission: "inbox.work", schema: z.object({ id, why: text(300).min(3, "Say why, so nobody wonders later.") }),
  async run(c, a) {
    const m = await c.message(a.id, true);
    if (m.enquiry_id) throw new Problem("This message already has an enquiry. Close the enquiry instead.", 409);
    await c.q("update messages set status='closed', answered_at=coalesce(answered_at, now()) where id=$1", [a.id]);
    await closeAlert(c, `reply:${a.id}`, "Set aside");
    await c.log("message.set_aside", "message", a.id, "Set aside: no enquiry", { reason: a.why });
  },
});
command({
  name: "message.reply", title: "Reply", permission: ["inbox.work", "track.update", "partner.manage"], schema: z.object({ id, body: text(8000).min(2, "Write a reply.") }),
  async run(c, a) {
    const m = await c.message(a.id, true);
    const out = await writeOut(c, { channel: m.channel, to: m.sender_address, name: m.sender_name, subject: m.subject ? `Re: ${m.subject.replace(/^re:\s*/i, "")}` : "Your enquiry", body: a.body, vendor_id: m.vendor_id, partner_id: m.partner_id, load_id: m.load_id, enquiry_id: m.enquiry_id, reply_to: m.id, purpose: "reply" });
    await c.q("update messages set answered_at=coalesce(answered_at, now()), status=case when status='new' then 'answered' else status end, owner_id=coalesce(owner_id,$2) where id=$1", [a.id, c.user.id]);
    await closeAlert(c, `reply:${a.id}`, "Answered");
    await c.log("message.answered", "message", a.id, `Replied to ${m.sender_name || "the sender"}`, { loadId: m.load_id });
    return { outbox: [out] };
  },
  after: sendAll,
});
command({
  name: "message.check_again", title: "Check and send again", permission: ["inbox.work", "track.update", "partner.manage", "price.quote", "money.invoice"], schema: z.object({ id, body: text(8000).default("") }),
  async run(c, a) {
    const m = await c.one("select * from messages where id=$1 and direction='out' for update", [a.id], "That message doesn't exist.");
    if (m.load_id) await c.load(m.load_id); else if (m.reply_to_id) await c.message(m.reply_to_id); else if (m.created_by !== c.user.id && !c.can("load.view_all")) throw new Problem("That message doesn't exist, or it belongs to another branch.", 404);
    if (m.delivery !== "not checked") throw new Problem("This message has already been checked.", 409);
    const body = a.body || m.body, edited = body !== m.body, run = await checkOut(c, { subject: m.subject, purpose: m.purpose, vendor_id: m.vendor_id, partner_id: m.partner_id, name: m.recipient, body, load_id: m.load_id, author: edited ? undefined : AUTHOR[m.purpose], reply_to: m.reply_to_id });
    await c.q("update messages set body=$2, run_id=$3, delivery='waiting' where id=$1", [a.id, body, run]);
    await c.log("message.checked", "message", a.id, `${edited ? "Changed a message, had" : "Had"} it checked by the QA agent and sent it on`, { loadId: m.load_id });
    return { outbox: [a.id] };
  },
  after: sendAll,
});
/** Messages the agents write themselves. Messages a person writes pass the same privacy check. */
const AUTHOR: Record<string, AgentKey> = { quote: "pricing", ask_update: "tracking", invoice: "finance" };
interface Out { channel: string; to: string; name: string; subject: string; body: string; vendor_id?: number | null; partner_id?: number | null; load_id?: number | null; leg_id?: number | null; enquiry_id?: number | null; reply_to?: number | null; purpose: string; author?: AgentKey }
/** The QA agent looks at an outgoing message. deliver() sends nothing without the record made here. */
async function checkOut(c: { q: Q; user: User }, o: Omit<Out, "channel" | "to">): Promise<number | null> {
  const author = o.author ?? AUTHOR[o.purpose], problems = await outgoingProblems(c.q, { ...o, own: !!author });
  const kinds: [string, RegExp][] = [["No other vendor, client or enquiry is named", /vendor|client|others/], ["Nothing about cost, margin or profit", /cost|price/], ["Nothing is missing from the text", /missing|empty/]];
  const { run } = await ruleWork(c.q, { agent: author ?? "qa", task: `${author ? "Wrote" : "Checked a person's message:"} "${o.subject.slice(0, 100)}"`, load_id: o.load_id, message_id: o.reply_to, user_id: c.user.id, checks: [...kinds.map(([name, re]) => ({ name, test: () => problems.find((p) => re.test(p)) })), { name: "Nothing else was found", test: () => problems.find((p) => !kinds.some(([, re]) => re.test(p))) }] });
  if (problems.length) throw new Problem(`The QA agent stopped this message. ${problems[0]} Change the text and try again.`, 409, { held: true, problems });
  return run;
}
/** Store an outgoing message. It leaves only after the transaction is safely saved. */
export async function writeOut(c: { q: Q; user: User }, o: Out): Promise<number> {
  const run = await checkOut(c, o);
  const channel = ["email", "whatsapp"].includes(o.channel) ? o.channel : o.to.includes("@") ? "email" : o.to ? "whatsapp" : "phone";
  const [r] = await c.q("insert into messages(channel, direction, sender_name, sender_address, recipient, subject, body, vendor_id, partner_id, load_id, leg_id, enquiry_id, reply_to_id, purpose, status, delivery, created_by, run_id) values ($1,'out',$2,'',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'sent','waiting',$13,$14) returning id",
    [channel, c.user.name, o.to, o.subject, o.body, o.vendor_id ?? null, o.partner_id ?? null, o.load_id ?? null, o.leg_id ?? null, o.enquiry_id ?? null, o.reply_to ?? null, o.purpose, c.user.id || null, run]);
  return r.id;
}
export async function sendAll(result: { outbox?: number[] } | null) { for (const m of result?.outbox ?? []) await deliver(m); }
export async function closeAlert(c: { q: Q }, dedupe: string, how: string) { await c.q("update alerts set status='resolved', resolution=$2, resolved_at=now() where dedupe=$1 and status<>'resolved'", [dedupe, how]); }

/* ---------------------------------- Reading ---------------------------------- */
export interface Filled { cargo_type_id: number | null; cargo_text: string; quantity: number | null; unit: string; weight_t: number | null; volume_cbm: number | null; packages: number | null; origin_id: number | null; dest_id: number | null; origin_text: string; dest_text: string; ready_on: string | null; deliver_by: string | null; mode_pref: string; target_price: number | null; target_currency: string; intent: "budget" | "firm"; heavy: boolean; answers: Row }
export async function toFields(q: Q, r: Reading): Promise<Filled> {
  const place = async (n: string | null) => n ? (await q("select id from locations where lower(name)=lower($1) or aliases ? lower($1) limit 1", [n.trim()]))[0]?.id ?? null : null;
  const [type] = r.cargo_type ? await q("select * from cargo_types where name=$1", [r.cargo_type]) : [];
  const keys = new Set((type?.questions ?? []).map((x: Row) => x.key));
  const n = (v: number | null) => (v != null && Number.isFinite(v) && v > 0 && v < 1e9 ? r2(v) : null);
  const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) && !isNaN(+new Date(v.slice(0, 10))) ? v.slice(0, 10) : null);
  return {
    cargo_type_id: type?.id ?? null, cargo_text: r.cargo_text.slice(0, 300), quantity: n(r.quantity), unit: r.unit ?? type?.default_unit ?? "tonne", weight_t: n(r.weight_t), volume_cbm: n(r.volume_cbm), packages: n(r.packages) ? Math.round(r.packages!) : null,
    origin_id: await place(r.origin), dest_id: await place(r.destination), origin_text: r.origin ?? "", dest_text: r.destination ?? "", ready_on: iso(r.ready_on), deliver_by: iso(r.deliver_by), mode_pref: r.mode ?? "",
    target_price: n(r.target_price), target_currency: ["INR", "USD", "EUR", "GBP", "AED", "SGD"].includes(r.currency ?? "") ? r.currency! : "INR", intent: r.intent, heavy: r.heavy,
    answers: Object.fromEntries(r.answers.filter((a) => keys.has(a.key) && a.value.trim()).map((a) => [a.key, a.value.slice(0, 200)])),
  };
}
export async function missingFrom(q: Q, f: Partial<Filled>): Promise<string[]> {
  const out: string[] = [];
  const [type] = f.cargo_type_id ? await q("select questions from cargo_types where id=$1", [f.cargo_type_id]) : [];
  if (!f.cargo_type_id) out.push("What is the cargo?");
  if (f.quantity == null) out.push("How much is there to move?");
  if (!f.origin_id) out.push(f.origin_text ? `Which exact place or port in ${f.origin_text}?` : "Where does it start?");
  if (!f.dest_id) out.push(f.dest_text ? `Which exact place or port in ${f.dest_text}?` : "Where should it go?");
  if (!f.ready_on) out.push("When is the cargo ready?");
  for (const x of type?.questions ?? []) if (x.required && !f.answers?.[x.key]) out.push(x.label);
  return out;
}
command({
  name: "message.read", title: "Read a message", permission: "inbox.work", schema: z.object({ id }),
  async prepare(a, u) {
    const m = await new Ctx(query, u).message(a.id), w = await wordsOf(m);
    return { ...(await readMessage(w.subject, w.body, today(), a.id, u.id)), words: w };
  },
  async run(c, a, p: { reading: Reading; by: ReadBy; stamp?: Stamp; words: Words }) {
    const m = await c.message(a.id, true), extraction = await extracted(c.q, p, p.words);
    await c.q("update messages set extraction=$2, owner_id=coalesce(owner_id,$3) where id=$1", [a.id, JSON.stringify(extraction), c.user.id]);
    if (!m.enquiry_id) await storeParts(c.q, { ...m, owner_id: m.owner_id ?? c.user.id }, p.words);
    return extraction;
  },
});
/** The words of a message as the agents read them. `rest` holds the texts of further, separate loads the same message asks for. */
export interface Words { subject: string; body: string; rest: string[]; more: number; orders: boolean }
const PARTS_MAX = 20, isPart = (m: Row) => String(m.external_id ?? "").startsWith("part/");
export async function wordsOf(m: Row): Promise<Words> {
  const body = `${m.body}\n${await attachedText(m.id)}`, full = `${m.subject}\n${body}`, orders = givesOrders(full);
  const whole = isPart(m) || m.partner_id || readOffline(full, today()).kind !== "enquiry" ? [] : splitLoads(full);
  return whole.length > 1 ? { subject: "", body: whole[0], rest: whole.slice(1, PARTS_MAX), more: Math.max(0, whole.length - PARTS_MAX), orders } : { subject: m.subject, body, rest: [], more: 0, orders };
}
/** What is kept with a message once it has been read. */
export async function extracted(q: Q, p: { reading: Reading; by: ReadBy; stamp?: Stamp }, w: Words) {
  const fields = await toFields(q, p.reading), missing = await missingFrom(q, fields);
  return { kind: p.reading.kind, company: p.reading.company, by: p.by, stamp: p.stamp, fields, missing, ...(w.rest.length ? { text: w.body, more: w.more } : {}), ...(w.orders ? { orders: true } : {}) };
}
/** One message, several separate loads: the message itself stands for the first, and each other load gets its own entry in the inbox, in the sender's words. Reading twice never makes them twice. */
export async function storeParts(q: Q, m: Row, w: Words): Promise<number[]> {
  const out: number[] = []; if (!w.rest.length) return out;
  const digits = (t: string) => new Set(t.match(/\d+/g) ?? []), all = [w.body, ...w.rest];
  const bad = await ruleWork(q, { agent: "intake", task: `Found ${all.length + w.more} separate loads in one message`, trace: `message:${m.id}`, message_id: m.id, checks: [
    { name: "Every part has words of its own", test: () => new Set(all).size < all.length && "Two parts are the same." },
    { name: "Nothing was made up", test: () => { const said = digits(`${m.subject}\n${m.body}`); return !m.attachments?.length && all.some((t) => [...digits(t)].some((d) => !said.has(d))) && "A part holds a number that is not in the message."; } }] });
  if (bad.length) return out;
  for (const [i, body] of w.rest.entries()) {
    const [r] = await q(`insert into messages(channel, account, external_id, sender_name, sender_address, recipient, subject, body, vendor_id, branch_id, owner_id, received_at, reply_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (channel, external_id) where external_id is not null do nothing returning id`,
      [m.channel, m.account, `part/${m.id}/${i + 2}`, m.sender_name, m.sender_address, m.recipient, m.subject, body, m.vendor_id, m.branch_id, m.owner_id, m.received_at, m.reply_by]);
    if (r) out.push(r.id);
  }
  return out;
}
/** Text from plain files and spreadsheets. Pictures and PDFs stay attached for a person to open. */
export async function attachedText(messageId: number): Promise<string> {
  const files = await query("select name, mime, data from files where message_id=$1", [messageId]);
  const out: string[] = [];
  for (const f of files) {
    if (/\.(txt|csv|eml|md)$/i.test(f.name) || f.mime.startsWith("text/")) out.push(Buffer.from(f.data).toString("utf8").slice(0, 30_000));
    else if (/\.xlsx$/i.test(f.name)) { const { sheetRows } = await import("../excel"); out.push((await sheetRows(Buffer.from(f.data)).catch(() => [])).slice(0, 200).map((r: string[]) => r.join(" | ")).join("\n")); }
  }
  return out.join("\n");
}

/* ---------------------------------- Enquiries ---------------------------------- */
export const enquiryFields = {
  vendor_id: optId, cargo_type_id: optId, cargo_text: text(300).default(""), quantity: measured, unit: z.string().refine((u) => Object.hasOwn(UNITS, u), "Choose a unit from the list.").default("tonne"), weight_t: measured, volume_cbm: measured,
  packages: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().int().min(0).max(1e8).nullable()), origin_id: optId, dest_id: optId, origin_text: text(120).default(""), dest_text: text(120).default(""), ready_on: optDay, deliver_by: optDay,
  mode_pref: z.union([z.literal(""), z.enum(MODES)]).default(""), target_price: optNum, target_currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD"]).default("INR"), intent: z.enum(["budget", "firm"]).default("firm"), heavy: z.boolean().default(false), answers: z.record(z.string(), z.string().max(300)).default({}),
};
const createSchema = z.object({ message_id: optId, vendor_name: text(120).default(""), raw_text: text(60_000).default(""), ...enquiryFields });
type CreateArgs = z.infer<typeof createSchema>;
const COLS = ["vendor_id", "cargo_type_id", "cargo_text", "quantity", "unit", "weight_t", "volume_cbm", "packages", "origin_id", "dest_id", "origin_text", "dest_text", "ready_on", "deliver_by", "mode_pref", "target_price", "target_currency", "intent", "heavy", "answers"] as const;

async function candidates(q: Q, f: { dest_id: number | null; cargo_type_id: number | null }, exceptEnquiry = 0): Promise<{ list: Candidate[]; past: string[] }> {
  // Claude reads full enquiries, so it sees every open load up to a sensible size. Above that, the nearest routes and cargo come first.
  const rows = await q(
    `select l.*, ct.name cargo_type, o.name origin, d.name destination,
       (select jsonb_agg(jsonb_build_object('t', e.cargo_text||' '||left(e.raw_text,900), 'a', e.answers)) from (select * from enquiries where load_id=l.id and id<>$4 and status<>'withdrawn' and closed_from='' order by id limit 6) e) texts
     from loads l left join cargo_types ct on ct.id=l.cargo_type_id left join locations o on o.id=l.origin_id left join locations d on d.id=l.dest_id
     where l.stage = any($1) and l.parent_id is null and l.created_at > now() - interval '120 days'
       and not (l.id = (select load_id from enquiries where id=$4) and not exists (select 1 from enquiries x where x.load_id=l.id and x.id<>$4 and x.status<>'withdrawn' and x.closed_from='')) -- a load made from this enquiry alone would always match itself
     order by (l.dest_id is not distinct from $2)::int + (l.cargo_type_id is not distinct from $3)::int desc, l.id desc limit 150`, [OPEN, f.dest_id, f.cargo_type_id, exceptEnquiry]);
  const past = await q(`select m.verdict, m.status, m.decision_reason, left(e.cargo_text,120) a, left(l.title,120) b from matches m join enquiries e on e.id=m.enquiry_id join loads l on l.id=m.load_id where m.status in ('same','different') and m.decided_by is not null order by m.decided_at desc limit 30`);
  return {
    list: rows.map((l) => ({ ref: l.ref, cargo_type: l.cargo_type, origin: l.origin, destination: l.destination, quantity: quantityText(l as any), qty_min: l.qty_confirmed ?? l.qty_min, qty_max: l.qty_confirmed ?? l.qty_max, unit: l.unit, ready_on: l.ready_on, stage: l.stage, texts: [l.cargo_text, ...(l.texts ?? []).map((t: Row) => t.t)].filter(Boolean), answers: { ...Object.assign({}, ...(l.texts ?? []).map((t: Row) => t.a)), ...l.answers } })),
    past: past.map((p) => `"${p.a}" and "${p.b}": a person decided ${p.status}${p.decision_reason ? ` because ${p.decision_reason}` : ""}`),
  };
}
async function names(q: Q, f: { cargo_type_id: number | null; origin_id: number | null; dest_id: number | null }) {
  const [r] = await q("select (select name from cargo_types where id=$1) t, (select name from locations where id=$2) o, (select name from locations where id=$3) d", [f.cargo_type_id, f.origin_id, f.dest_id]);
  return r;
}
/** The view of the duplicate agent. A view formed when the message arrived is used again, as long as neither the details nor the open loads have changed since. */
export async function think(f: any, exceptEnquiry = 0, userId: number | null = null): Promise<Judgement & { key: string; seen?: string[] }> {
  const n = await names(query, f), { list, past } = await candidates(query, f, exceptEnquiry);
  const [m] = f.message_id ? await query("select subject, body, extraction->>'text' one, extraction->'ahead'->'duplicate' early from messages where id=$1", [f.message_id]) : [], raw = m ? m.one ?? `${m.subject}\n${m.body}`.trim() : f.raw_text ?? "";
  // The nearest loads come first, so a very long list loses only the least likely ones.
  for (let room = 200_000, i = 0; i < list.length; i++) if ((room -= JSON.stringify(list[i]).length) < 0) { list.length = i; break; }
  const asked: Asked = { cargo_type: n.t, cargo_text: f.cargo_text, raw, quantity: f.quantity, unit: f.unit, origin: n.o ?? (f.origin_text || null), destination: n.d ?? (f.dest_text || null), ready_on: f.ready_on, answers: f.answers ?? {} };
  const vendors = (await query("select name from vendors")).map((v) => v.name as string);
  const key = createHash("sha256").update(JSON.stringify([asked, list])).digest("hex").slice(0, 32); const seen = list.map((l) => l.ref); if (m?.early?.key === key) return { ...m.early, seen };
  const view = await judge(asked, list, past, { vendors, message_id: f.message_id, user_id: userId, trace: f.message_id ? `message:${f.message_id}` : undefined });
  return { ...view, key, seen };
}
/** Two people can add the same shipment at the same moment, when neither load exists yet for the other to find. So right after saving, the enquiry is compared once more when loads have appeared that the duplicate agent had not seen. */
async function compareNew(enquiryId: number, seen: string[], userId: number | null, since = "15 minutes"): Promise<Row | null> {
  const [e] = await query("select e.*, l.stage from enquiries e join loads l on l.id=e.load_id where e.id=$1", [enquiryId]); if (!e || !["enquiry", "quoted"].includes(e.stage)) return null;
  const [{ n }] = await query("select count(*) n from loads l where l.created_at>now()-$4::interval and l.id<>$1 and l.parent_id is null and l.stage=any($2) and l.ref<>all($3)", [e.load_id, OPEN, seen, since]); if (!n) return null;
  const j = await think(e, e.id, userId); if (!j.load_ref || j.verdict === "different" || seen.includes(j.load_ref)) return null;
  return tx(async (q) => {
    await q("select pg_advisory_xact_lock(74121)");
    const c = new Ctx(q, { ...SYSTEM, id: userId ?? 0 }), now = await c.one("select * from enquiries where id=$1 for update", [enquiryId]);
    if ((await q("select 1 from loads where id=$1 and ref=$2", [now.load_id, j.load_ref])).length) return null;
    // The other side may have found this one first. One question is enough.
    if ((await q("select 1 from matches m join enquiries x on x.id=m.enquiry_id join loads t on t.ref=$2 where m.status='open' and x.load_id=t.id and m.load_id=$1", [now.load_id, j.load_ref])).length) return null;
    return recordJudgement(c, now, j);
  });
}

/** The weight and volume of a quantity: what was stated, or the quantity itself when it is already a weight or a volume. */
export function measures(e: { quantity?: number | null; unit: string; weight_t?: number | null; volume_cbm?: number | null }) {
  const own = (family: string, to: string) => (UNITS[e.unit]?.family === family && e.quantity != null ? convert(e.quantity, e.unit, to) : null);
  return { w: e.weight_t ?? own("weight", "tonne"), v: e.volume_cbm ?? own("volume", "cubic metre") };
}
/** The weight and volume of another quantity of the same load. A load's weight belongs to one quantity: the confirmed one, or the one its enquiry stated. */
export async function measuresFor(q: Q, l: Row, quantity: number): Promise<{ weight_t: number | null; volume_cbm: number | null }> {
  const own = measures({ quantity, unit: l.unit }), es = l.qty_confirmed != null || !l.id ? [] : await q("select quantity, unit, weight_t, volume_cbm from enquiries where load_id=$1 and quantity is not null and status<>'withdrawn' and closed_from='' order by id", [l.id]);
  const scale = (key: "weight_t" | "volume_cbm") => {
    const now = l[key]; if (now == null) return null;
    const from = es.find((e) => e[key] === now), of = l.qty_confirmed ?? (from && convert(from.quantity, from.unit, l.unit)) ?? l.qty_max;
    return of ? r2((now * quantity) / of) || now : now;
  };
  return { weight_t: own.w ?? scale("weight_t"), volume_cbm: own.v ?? scale("volume_cbm") };
}
export async function insertEnquiry(c: Ctx, a: CreateArgs, readBy: string): Promise<Row> {
  let vendor = a.vendor_id;
  if (!vendor && a.vendor_name) {
    const [v] = await c.q("select id from vendors where lower(name)=lower($1)", [a.vendor_name]);
    vendor = v?.id ?? (await c.q("insert into vendors(name) values ($1) on conflict (name) do update set name=excluded.name returning id", [a.vendor_name]))[0].id;
  }
  if (!vendor) throw new Problem("Choose the vendor who sent this, or type a new vendor's name.");
  if (a.ready_on && a.deliver_by && a.deliver_by < a.ready_on) throw new Problem("The delivery date is before the cargo is ready.");
  if (a.origin_id && a.origin_id === a.dest_id) throw new Problem("The start and the destination are the same place.");
  const f = { ...a, vendor_id: vendor }, missing = await missingFrom(c.q, f as any), ref = await c.ref("enquiry");
  const [e] = await c.q(`insert into enquiries(ref, message_id, owner_id, branch_id, missing, raw_text, read_by, ${COLS.join(",")}) values ($1,$2,$3,$4,$5,$6,$7,${COLS.map((_, i) => `$${i + 8}`).join(",")}) returning *`,
    [ref, a.message_id, c.user.id, c.user.branch_id, JSON.stringify(missing), a.raw_text, readBy, ...COLS.map((k) => (k === "answers" ? JSON.stringify(f.answers) : (f as any)[k]))]);
  return e;
}
export async function attachToLoad(c: Ctx, e: Row, loadId: number) {
  await c.q("update enquiries set load_id=$2, status=case when status='new' then 'matched' else status end, updated_at=now() where id=$1", [e.id, loadId]);
  if (e.message_id) await c.q("update messages set load_id=$2 where id=$1", [e.message_id, loadId]);
  await refreshQuantity(c, loadId);
}
/** The honest range: the most any one vendor said, up to the sum of all of them. Only a person can settle it. */
export async function refreshQuantity(c: { q: Q }, loadId: number) {
  const [l] = await c.q("select unit, qty_confirmed, weight_t, volume_cbm from loads where id=$1", [loadId]);
  const es = await c.q("select distinct on (vendor_id) vendor_id, quantity, unit, weight_t, volume_cbm from enquiries where load_id=$1 and status<>'withdrawn' and closed_from='' and quantity is not null order by vendor_id, id desc", [loadId]);
  const vals = es.map((e) => convert(e.quantity, e.unit, l.unit)).filter((v): v is number => v != null);
  if (!vals.length) return;
  const max = Math.max(...vals), same = vals.every((v) => Math.abs(v - vals[0]) < 1e-9), sum = r2(vals.reduce((a, b) => a + b, 0));
  // Vendors who all say the same number are most likely repeating one load, so the range starts there; it may still be a split.
  await c.q("update loads set qty_min=$2, qty_max=$3, weight_t=coalesce(weight_t,$4), volume_cbm=coalesce(volume_cbm,$5), updated_at=now() where id=$1", [loadId, same ? vals[0] : max, vals.length === 1 ? vals[0] : same && vals.length === 2 ? vals[0] : sum, es.find((e) => e.weight_t)?.weight_t ?? null, es.find((e) => e.volume_cbm)?.volume_cbm ?? null]);
}
async function titleFor(q: Q, e: Row) {
  const n = await names(q, e as any);
  return [shortCargo(e.cargo_text) || n.t || "Cargo", [n.o ?? e.origin_text, n.d ?? e.dest_text].filter(Boolean).join(" to ")].filter(Boolean).join(", ");
}
export async function newLoad(c: Ctx, e: Row): Promise<Row> {
  const title = await titleFor(c.q, e), ref = await c.ref("load"), { w, v } = measures(e as any);
  const [l] = await c.q(`insert into loads(ref, title, cargo_type_id, cargo_text, origin_id, dest_id, qty_min, qty_max, unit, weight_t, volume_cbm, packages, ready_on, deliver_by, mode_pref, branch_id, owner_id, heavy, answers) values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning *`,
    [ref, title, e.cargo_type_id, e.cargo_text, e.origin_id, e.dest_id, e.quantity, e.unit, w, v, e.packages, e.ready_on, e.deliver_by, e.mode_pref, e.branch_id, e.owner_id, e.heavy, JSON.stringify(e.answers ?? {})]);
  await addPapers(c, l.id, e.cargo_type_id);
  await attachToLoad(c, e, l.id);
  await c.log("load.created", "load", l.id, `New load ${ref} from enquiry ${e.ref}`, { loadId: l.id });
  return l;
}
export async function addPapers(c: { q: Q }, loadId: number, typeId: number | null) {
  const [t] = await c.q("select documents, checks from cargo_types where id=$1 or (name='Anything else' and $1::int is null)", [typeId]);
  for (const d of t?.documents ?? []) await c.q("insert into load_documents(load_id, kind, legal, phase) values ($1,$2,$3,$4) on conflict (load_id, kind) do update set legal=excluded.legal, phase=excluded.phase", [loadId, d.kind, d.legal, d.phase]);
  for (const k of t?.checks ?? []) await c.q("insert into load_checks(load_id, name, phase) values ($1,$2,$3) on conflict do nothing", [loadId, k.name, k.phase]);
}
export async function recordJudgement(c: Ctx, e: Row, j: Judgement): Promise<Row> {
  await c.q("update matches set status='superseded' where enquiry_id=$1 and status='open'", [e.id]);
  const [cand] = j.load_ref ? await c.q("select x.id, x.ref, x.stage, x.branch_id is distinct from o.branch_id other_branch from loads x left join loads o on o.id=$2 where x.ref=$1", [j.load_ref, e.load_id]) : [];
  const near = cand && OPEN.includes(cand.stage) && cand.id !== e.load_id ? cand : null, open = near && j.verdict !== "different";
  const [m] = await c.q("insert into matches(enquiry_id, load_id, verdict, sureness, summary, reasons_for, reasons_against, ask, judged_by, status, escalated, stamp) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *",
    [e.id, near?.id ?? null, j.verdict, j.sureness, j.summary, JSON.stringify(j.reasons_for), JSON.stringify(j.reasons_against), j.ask, j.by, open ? "open" : "different", !!open && (j.verdict === "unsure" || near.other_branch), j.stamp ? JSON.stringify(j.stamp) : null]);
  await linkRun(c.q, j.stamp, { load_id: e.load_id });
  return { ...m, load_ref: near?.ref ?? null }; // Loads of two branches are joined by someone who may see both.
}
command({
  name: "enquiry.create", title: "Create an enquiry", permission: "inbox.work", schema: createSchema,
  prepare: (a, u) => think(a, 0, u.id),
  async after(r, u) { const m = await compareNew(r.id, r.seen, u.id); delete r.seen; if (m) r.match = m; },
  async run(c, a, j: Judgement & { seen?: string[] }) {
    let readBy = "person";
    if (a.message_id) {
      const m = await c.message(a.message_id, true);
      if (m.enquiry_id) throw new Problem("Someone has already made an enquiry from this message.", 409);
      a.raw_text ||= m.extraction?.text ?? `${m.subject}\n${m.body}`.trim(); readBy = m.extraction?.by ?? "person";
    }
    const e = await insertEnquiry(c, a, readBy);
    if (a.message_id) {
      await c.q("update messages set enquiry_id=$2, vendor_id=$3, status='enquiry', owner_id=coalesce(owner_id,$4), branch_id=coalesce(branch_id,$5) where id=$1", [a.message_id, e.id, e.vendor_id, c.user.id, c.user.branch_id]);
    }
    // The enquiry always gets a load at once, so a quote never waits for a decision about duplicates.
    const load = await newLoad(c, e), match = await recordJudgement(c, { ...e, load_id: load.id }, j);
    // The load keeps the whole trail, from the moment the message was read.
    if (a.message_id) await c.q("update agent_runs set load_id=$2 where trace=$1 and load_id is null", [`message:${a.message_id}`, load.id]);
    await c.log("enquiry.created", "enquiry", e.id, `Enquiry ${e.ref} created`, { loadId: load.id, data: { judged_by: j.by, verdict: j.verdict, near: match.load_ref } });
    return { id: e.id, ref: e.ref, load_id: load.id, load_ref: load.ref, missing: e.missing, match, seen: j.seen ?? [] };
  },
});
command({
  name: "enquiry.update", title: "Update an enquiry", permission: ["inbox.work", "load.edit"], schema: z.object({ id, ...enquiryFields }),
  async run(c, a) {
    const e = await c.one("select * from enquiries where id=$1 for update", [a.id]), l = await c.load(e.load_id, true);
    if (a.origin_id && a.origin_id === a.dest_id) throw new Problem("The start and the destination are the same place.");
    if (["won", "lost", "withdrawn"].includes(e.status)) throw new Problem("This enquiry is closed.", 409);
    if (a.ready_on && a.deliver_by && a.deliver_by < a.ready_on) throw new Problem("The delivery date is before the cargo is ready.");
    const f = { ...a, vendor_id: a.vendor_id ?? e.vendor_id }, missing = await missingFrom(c.q, f as any);
    await c.q(`update enquiries set missing=$2, updated_at=now(), ${COLS.map((k, i) => `${k}=$${i + 3}`).join(", ")} where id=$1`, [a.id, JSON.stringify(missing), ...COLS.map((k) => (k === "answers" ? JSON.stringify(f.answers) : (f as any)[k]))]);
    if (e.load_id) {
      const [{ n }] = await c.q("select count(*) n from enquiries where load_id=$1 and status<>'withdrawn' and closed_from=''", [e.load_id]);
      // While it is the only enquiry, the load simply follows it. Afterwards empty details are filled but nothing is overwritten.
      const m = measures(f as any);
      const set = (k: string) => (n === 1 ? `coalesce($v, ${k})` : `coalesce(${k}, $v)`), ks = ["cargo_type_id", "origin_id", "dest_id", "ready_on", "deliver_by", "weight_t", "volume_cbm", "packages"];
      await c.q(`update loads set updated_at=now(), ${ks.map((k, i) => `${k}=${set(k).replace("$v", `$${i + 2}`)}`).join(", ")} where id=$1 and stage in ('enquiry','quoted')`, [e.load_id, ...ks.map((k) => (k === "weight_t" ? m.w : k === "volume_cbm" ? m.v : (f as any)[k]))]);
      if (n === 1) {
        // A title a person wrote is kept. One made from the enquiry follows it.
        const title = l.title === (await titleFor(c.q, e)) ? await titleFor(c.q, f) : l.title;
        await c.q("update loads set qty_confirmed=case when unit=$2 then qty_confirmed end, unit=$2, qty_min=$3, qty_max=$3, answers=$4, heavy=$5, cargo_text=$6, title=$7 where id=$1 and stage in ('enquiry','quoted')", [e.load_id, a.unit, a.quantity, JSON.stringify(a.answers), a.heavy, a.cargo_text, title]);
      } else await refreshQuantity(c, e.load_id);
      const now = await c.load(e.load_id); await quoteWarning(c, now); await refit(c, now);
      if (f.cargo_type_id && f.cargo_type_id !== e.cargo_type_id && n === 1) { await c.q("delete from load_documents where load_id=$1 and status='missing'", [e.load_id]); await c.q("delete from load_checks where load_id=$1 and not done", [e.load_id]); await addPapers(c, e.load_id, f.cargo_type_id); }
    }
    await c.log("enquiry.updated", "enquiry", a.id, `Updated enquiry ${e.ref}`, { loadId: e.load_id });
    return { missing };
  },
});
command({
  name: "enquiry.compare", title: "Check again for the same load", permission: ["inbox.work", "match.confirm", "match.settle"], schema: z.object({ id }),
  async prepare(a, u) { const [e] = await query("select * from enquiries where id=$1", [a.id]); if (!e) throw new Problem("That enquiry no longer exists.", 404); await new Ctx(query, u).load(e.load_id); return think(e, e.id, u.id); },
  async run(c, a, j: Judgement) {
    const e = await c.one("select * from enquiries where id=$1 for update", [a.id]);
    await c.load(e.load_id);
    if (j.load_ref) { const [l] = await c.q("select ref from loads where id=$1", [e.load_id]); if (l?.ref === j.load_ref) return { already: true, summary: "Still closest to the load it is already in." }; }
    return recordJudgement(c, e, j);
  },
});
command({
  name: "enquiry.ask", title: "Ask for missing details", permission: "inbox.work", schema: z.object({ id, body: text(4000).min(5) }),
  async run(c, a) {
    const e = await c.one("select e.*, v.name vendor, v.email, v.phone, m.channel, m.sender_address, m.subject from enquiries e left join vendors v on v.id=e.vendor_id left join messages m on m.id=e.message_id where e.id=$1", [a.id]); await c.load(e.load_id);
    const out = await writeOut(c, { channel: e.channel ?? "email", to: e.sender_address || e.email || e.phone || "", name: e.vendor, subject: `Your enquiry ${e.ref}`, body: a.body, vendor_id: e.vendor_id, load_id: e.load_id, enquiry_id: e.id, reply_to: e.message_id, purpose: "details" });
    if (e.message_id) { await c.q("update messages set answered_at=coalesce(answered_at, now()) where id=$1", [e.message_id]); await closeAlert(c, `reply:${e.message_id}`, "Answered"); }
    await c.log("enquiry.asked", "enquiry", a.id, `Asked ${e.vendor} for details`, { loadId: e.load_id });
    return { outbox: [out] };
  },
  after: sendAll,
});

/* ---------------------------------- Same load or not ---------------------------------- */
command({
  name: "match.decide", title: "Decide on a match", permission: ["match.confirm", "match.settle"], schema: z.object({ id, decision: z.enum(["same", "different", "pass_up"]), why: text(500).default("") }),
  async run(c, a) {
    const m = await c.one("select m.*, e.ref enquiry_ref, e.load_id current_load, e.message_id from matches m join enquiries e on e.id=m.enquiry_id where m.id=$1 for update of m", [a.id]);
    // Either side of the match is enough: the two loads may sit in different branches.
    const sides = await c.q("select * from loads where id=any($1)", [[m.load_id, m.current_load]]);
    if (!sides.some((l) => canSeeLoad(c.user, l))) throw new Problem("That match belongs to another branch.", 404);
    if (m.status !== "open") throw new Problem("Someone has already decided this one.", 409);
    if (a.decision === "pass_up") {
      await c.q("update matches set escalated=true where id=$1", [a.id]);
      await c.log("match.passed_up", "match", a.id, `Passed the match for ${m.enquiry_ref} to a supervisor`, { loadId: m.load_id, reason: a.why }); return { passed: true };
    }
    if (m.escalated || m.verdict === "unsure") c.need("match.settle");
    if (a.decision === "different") {
      await c.q("update matches set status='different', decided_by=$2, decided_at=now(), decision_reason=$3 where id=$1", [a.id, c.user.id, a.why]);
      await c.log("match.different", "match", a.id, `${m.enquiry_ref} is a separate load`, { loadId: m.current_load, reason: a.why }); return { load_id: m.current_load };
    }
    // Always lock the older load first so two people joining at once cannot block each other.
    const [x, y] = [m.load_id, m.current_load].sort((p: number, q: number) => p - q); await c.load(x, true); if (y !== x) await c.load(y, true);
    await joinLoads(c, m.current_load, m.load_id, a.why, m.enquiry_ref);
    await c.q("update matches set status='same', decided_by=$2, decided_at=now(), decision_reason=$3 where id=$1", [a.id, c.user.id, a.why]);
    return { load_id: m.load_id };
  },
});
/** A load that ends gives back its space, closes its warnings and withdraws requests that can no longer be carried out. */
export async function letGo(c: Ctx, loadId: number, why: string) {
  const ids = (await c.q("select id from loads where id=$1 or parent_id=$1", [loadId])).map((x) => x.id);
  await c.q("update legs set status='cancelled' where status='planned' and load_id=any($1)", [ids]);
  await c.q("update allocations set status='released' where status<>'released' and load_id=any($1)", [ids]);
  await c.q("update alerts set status='resolved', resolution=$2, resolved_at=now() where load_id=any($1) and status<>'resolved'", [ids, why]);
  await c.q("update approvals set status='refused', decided_at=now(), decision_note=$2 where load_id=any($1) and status='waiting'", [ids, why]);
}
async function quoteWarning(c: Ctx, l: Row) {
  const [q] = await c.q("select quantity, unit, status from quotes where load_id=$1 and status in ('ready','sent','accepted') order by version desc limit 1", [l.id]), n = l.qty_confirmed ?? l.qty_max;
  if (q && n != null && (q.unit !== l.unit || Math.abs(q.quantity - n) > 1e-6)) c.warnings.push(q.status === "accepted" ? `The agreed price was for ${qty(q.quantity, q.unit)}. Check the price with the vendor.` : `The current quote was for ${qty(q.quantity, q.unit)}. Make a new quote.`);
}
/** Space held on a ship, train or truck follows the load when its weight or volume changes. */
async function refit(c: Ctx, l: Row) { const { refitSpace } = await import("./moving"); await refitSpace(c, l); }
async function joinLoads(c: Ctx, fromId: number, toId: number, why: string, what: string) {
  if (fromId === toId) return;
  const [from, to] = [await c.load(fromId), await c.load(toId)];
  if (!["enquiry", "quoted"].includes(from.stage)) throw new Problem(`Load ${from.ref} is already ${from.stage}, so it can't be joined to another. Join the other way round.`, 409);
  if (!OPEN.includes(to.stage)) throw new Problem(`Load ${to.ref} is already ${to.stage}.`, 409);
  const [{ n: kids }] = await c.q("select count(*) n from loads where parent_id=$1", [fromId]);
  if (kids) throw new Problem(`Load ${from.ref} has been split into batches, so it can't be joined.`, 409);
  if (to.parent_id) throw new Problem(`${to.ref} is one batch of a bigger load. Join it to the whole load instead.`, 409);
  // Once the load is booked, another vendor's enquiry for it has already been lost.
  await c.q("update enquiries set load_id=$2, status=case when status in ('lost','withdrawn') then status when $3 and vendor_id is not distinct from $4 then 'won' when $3 then 'lost' when status='new' then 'matched' else status end, updated_at=now() where load_id=$1", [fromId, toId, !["enquiry", "quoted"].includes(to.stage), to.vendor_id]);
  await c.q("update messages set load_id=$2 where load_id=$1", [fromId, toId]);
  await c.q("update notes set load_id=$2 where load_id=$1", [fromId, toId]);
  await c.q("update quotes set status='superseded' where load_id=$1 and status in ('ready','sent')", [fromId]);
  // Questions about the load that is gone, and questions between two enquiries that now share a load, are settled.
  // A question another vendor's enquiry raised about the load that is gone is now a question about the load it became.
  for (const m of await c.q("select m.id, m.summary, m.reasons_for, m.reasons_against, exists (select 1 from matches o where o.enquiry_id=e.id and o.load_id=$2 and o.status in ('open','different') and o.decided_by is not null) settled from matches m join enquiries e on e.id=m.enquiry_id where m.status='open' and m.load_id=$1 and e.load_id<>$2", [fromId, toId])) {
    if (m.settled) continue; const now = (t: string) => t.replaceAll(from.ref, to.ref);
    await c.q("update matches set load_id=$2, summary=$3, reasons_for=$4, reasons_against=$5 where id=$1", [m.id, toId, m.summary.includes(from.ref) && m.summary.includes(to.ref) ? `This could be ${to.ref}, which ${from.ref} has now joined.` : now(m.summary), JSON.stringify((m.reasons_for ?? []).map(now)), JSON.stringify((m.reasons_against ?? []).map(now))]);
  }
  await c.q("update matches set status='superseded' where status='open' and (load_id=$1 or (load_id=$2 and enquiry_id in (select id from enquiries where load_id=$2)))", [fromId, toId]);
  await c.q("update files set load_id=$2 where load_id=$1", [fromId, toId]);
  await c.q("insert into load_documents(load_id, kind, legal, phase, number, expires_on, status, file_id, updated_by) select $2, kind, legal, phase, number, expires_on, status, file_id, updated_by from load_documents where load_id=$1 and status in ('received','verified') on conflict (load_id, kind) do update set number=excluded.number, expires_on=excluded.expires_on, status=excluded.status, file_id=excluded.file_id, updated_by=excluded.updated_by, updated_at=now() where load_documents.status='missing'", [fromId, toId]);
  await letGo(c, fromId, `Joined to ${to.ref}`);
  await c.q("update loads set stage='cancelled', lost_reason=$2, closed_at=now(), updated_at=now() where id=$1", [fromId, `Joined to ${to.ref}`]);
  await c.q("update loads set origin_id=coalesce(origin_id,$2), dest_id=coalesce(dest_id,$3), cargo_type_id=coalesce(cargo_type_id,$4), ready_on=coalesce(ready_on,$5), deliver_by=coalesce(deliver_by,$6), updated_at=now() where id=$1", [toId, from.origin_id, from.dest_id, from.cargo_type_id, from.ready_on, from.deliver_by]);
  await refreshQuantity(c, toId);
  await c.log("load.joined", "load", toId, `${what} joined ${to.ref}: one load, more than one vendor`, { loadId: toId, reason: why });
  await c.log("load.joined", "load", fromId, `Joined to ${to.ref}`, { loadId: fromId, reason: why });
}
command({
  name: "load.join", title: "Join two loads", permission: "match.settle", schema: z.object({ from_id: id, to_ref: text(30).min(3), why: text(500).min(3, "Say why these are one load.") }),
  async run(c, a) {
    const to = await c.one("select id from loads where upper(ref)=upper($1)", [a.to_ref], "No load has that reference.");
    if (to.id === a.from_id) throw new Problem("That is the same load.");
    const [x, y] = [a.from_id, to.id].sort((p, q) => p - q); await c.load(x, true); await c.load(y, true);
    const f = await c.load(a.from_id); await joinLoads(c, a.from_id, to.id, a.why, f.ref); return { load_id: to.id };
  },
});
command({
  name: "load.separate", title: "Separate an enquiry", permission: "match.settle", schema: z.object({ enquiry_id: id, why: text(500).min(3, "Say why this is a separate load.") }),
  async run(c, a) {
    const e = await c.one("select * from enquiries where id=$1 for update", [a.enquiry_id]);
    const l = await c.load(e.load_id, true);
    if (!["enquiry", "quoted"].includes(l.stage)) throw new Problem("This load is already booked, so its enquiries can't be separated.", 409);
    const [{ n }] = await c.q("select count(*) n from enquiries where load_id=$1", [l.id]);
    if (n < 2) throw new Problem("This is the only enquiry on the load.", 409);
    e.status = "new"; await c.q("update enquiries set status='new' where id=$1", [e.id]);
    const fresh = await newLoad(c, e); await recount(c, l, "included");
    await c.q("update quote_recipients set response='declined', response_note='Moved to a separate load' where enquiry_id=$1 and response='waiting'", [e.id]);
    await c.log("load.separated", "load", l.id, `${e.ref} moved out to its own load ${fresh.ref}`, { loadId: l.id, reason: a.why });
    return { load_id: fresh.id, load_ref: fresh.ref };
  },
});

/* ---------------------------------- Loads ---------------------------------- */
command({
  name: "load.confirm_quantity", title: "Confirm the quantity", permission: "load.edit", schema: z.object({ id, quantity: z.coerce.number().positive("Enter the real quantity.").max(1e9), how: text(300).min(3, "Say how you know, for example who confirmed it.") }),
  async run(c, a) {
    const l = await c.load(a.id, true);
    if (["delivered", "invoiced", "closed", "lost", "cancelled"].includes(l.stage)) throw new Problem("This load is finished.", 409);
    if ((await c.q("select 1 from loads where parent_id=$1 and stage<>'cancelled' limit 1", [a.id])).length) throw new Problem("This load is split into batches. Change the quantity of a batch instead.", 409);
    const m = await measuresFor(c.q, l, a.quantity);
    await c.q("update loads set qty_confirmed=$2, weight_t=$3, volume_cbm=$4, updated_at=now() where id=$1", [a.id, a.quantity, m.weight_t, m.volume_cbm]);
    await c.log("load.quantity", "load", a.id, `Quantity confirmed: ${qty(a.quantity, l.unit)}`, { loadId: a.id, reason: a.how });
    const now = await c.load(a.id); await quoteWarning(c, now); await refit(c, now);
  },
});
command({
  name: "load.ask_quantity", title: "Ask vendors about the quantity", permission: ["inbox.work", "load.edit"], schema: z.object({ id }),
  async run(c, a) {
    const l = await c.load(a.id);
    const vs = await c.q("select distinct on (v.id) v.*, e.id enquiry_id, e.ref enquiry_ref, m.sender_address, m.channel, m.id message_id from enquiries e join vendors v on v.id=e.vendor_id left join messages m on m.id=e.message_id where e.load_id=$1 and e.status not in ('lost','withdrawn') order by v.id, e.id desc", [a.id]);
    if (!vs.length) throw new Problem("No open enquiries on this load.");
    const outbox: number[] = [];
    // Each vendor is asked about their own enquiry only. Nobody learns that anyone else asked.
    for (const v of vs) outbox.push(await writeOut(c, { channel: v.channel ?? "email", to: v.sender_address || v.email || v.phone, name: v.name, subject: `Your enquiry ${v.enquiry_ref}`, body: `Hello ${v.contact || v.name},\n\nTo give you the right price on ${v.enquiry_ref}, could you confirm the full quantity for this shipment, and whether it moves in one lot or in several?\n\nThank you,\n${c.user.name}`, vendor_id: v.id, load_id: a.id, enquiry_id: v.enquiry_id, reply_to: v.message_id, purpose: "details", author: "intake" }));
    await c.log("load.asked_quantity", "load", a.id, `Asked ${vs.length} vendor${vs.length > 1 ? "s" : ""} to confirm the quantity`, { loadId: a.id });
    return { outbox, asked: vs.length, ref: l.ref };
  },
  after: sendAll,
});
command({
  name: "load.update", title: "Update a load", permission: "load.edit",
  schema: z.object({ id, title: text(200).min(3), cargo_type_id: optId, cargo_text: text(300).default(""), origin_id: optId, dest_id: optId, weight_t: measured, volume_cbm: measured, ready_on: optDay, deliver_by: optDay, mode_pref: z.union([z.literal(""), z.enum(MODES)]).default(""), heavy: z.boolean().default(false), answers: z.record(z.string(), z.string().max(300)).default({}) }),
  async run(c, a) {
    const l = await c.load(a.id, true);
    if (["delivered", "invoiced", "closed", "lost", "cancelled"].includes(l.stage)) throw new Problem("This load is finished.", 409);
    if (a.origin_id && a.origin_id === a.dest_id) throw new Problem("The start and the destination are the same place.");
    if (a.ready_on && a.deliver_by && a.deliver_by < a.ready_on) throw new Problem("The delivery date is before the cargo is ready.");
    const [{ n }] = await c.q("select count(*) n from legs where load_id=$1 and status not in ('planned','cancelled')", [a.id]);
    // A detail that was never filled in can still be added; one that was known can't change under moving cargo.
    if (n && (["origin_id", "dest_id", "cargo_type_id"] as const).some((k) => l[k] != null && a[k] !== l[k])) throw new Problem("Cargo is already moving, so the route and cargo type can't change.", 409);
    await c.q("update loads set title=$2, cargo_type_id=$3, cargo_text=$4, origin_id=$5, dest_id=$6, weight_t=$7, volume_cbm=$8, ready_on=$9, deliver_by=$10, mode_pref=$11, heavy=$12, answers=$13, updated_at=now() where id=$1", [a.id, a.title, a.cargo_type_id, a.cargo_text, a.origin_id, a.dest_id, a.weight_t, a.volume_cbm, a.ready_on, a.deliver_by, a.mode_pref, a.heavy, JSON.stringify(a.answers)]);
    if (a.cargo_type_id !== l.cargo_type_id) { await c.q("delete from load_documents where load_id=$1 and status='missing'", [a.id]); await c.q("delete from load_checks where load_id=$1 and not done", [a.id]); await addPapers(c, a.id, a.cargo_type_id); }
    if (["quoted", "booked", "planned"].includes(l.stage) && (a.origin_id !== l.origin_id || a.dest_id !== l.dest_id || a.cargo_type_id !== l.cargo_type_id || a.heavy !== l.heavy)) c.warnings.push(l.stage === "quoted" ? "The quote was made for the earlier details. Make a new quote." : "The agreed price was for the earlier details. Check it with the vendor.");
    await refit(c, await c.load(a.id));
    const { deliverIfDone } = await import("./moving"); await deliverIfDone(c, a.id);
    await c.log("load.updated", "load", a.id, `Updated ${l.ref}`, { loadId: a.id });
  },
});
command({
  name: "load.assign", title: "Assign a load", permission: "load.assign", schema: z.object({ id, owner_id: optId, supervisor_id: optId, branch_id: optId }),
  async run(c, a) {
    const l = await c.load(a.id, true);
    for (const who of [a.owner_id, a.supervisor_id]) if (who) await c.one("select id from users where id=$1 and active", [who], "That person is no longer active.");
    if (a.branch_id) await c.one("select id from branches where id=$1 and active", [a.branch_id], "That branch is no longer active.");
    await c.q("update loads set owner_id=coalesce($2,owner_id), supervisor_id=coalesce($3,supervisor_id), branch_id=coalesce($4,branch_id), updated_at=now() where id=$1", [a.id, a.owner_id, a.supervisor_id, a.branch_id]);
    const [n] = await c.q("select o.name o, s.name s from loads l left join users o on o.id=l.owner_id left join users s on s.id=l.supervisor_id where l.id=$1", [a.id]);
    await c.log("load.assigned", "load", a.id, `${l.ref}: run by ${n.o ?? "nobody"}, supervised by ${n.s ?? "nobody"}`, { loadId: a.id });
  },
});
command({
  name: "load.split", title: "Split into batches", permission: "match.settle", schema: z.object({ id, batches: z.array(z.coerce.number().positive().max(1e9)).min(2, "Use at least two batches.").max(50) }),
  async run(c, a) {
    const l = await c.load(a.id, true);
    if (!["booked", "planned"].includes(l.stage)) throw new Problem("Book the load first. Batches are made from a booked load.", 409);
    if (l.parent_id) throw new Problem("This is already a batch of a bigger load.", 409);
    const total = l.qty_confirmed ?? l.qty_max, sum = r2(a.batches.reduce((x, y) => x + y, 0));
    if (total == null || Math.abs(total - sum) > 0.01) throw new Problem(`The batches add up to ${qty(sum, l.unit)}, but the load is ${total == null ? "not known" : qty(total, l.unit)}.`);
    const [{ n, old }] = await c.q("select (select count(*) from loads where parent_id=$1 and stage<>'cancelled')+(select count(*) from legs where load_id=$1 and status<>'cancelled')+(select count(*) from allocations where load_id=$1 and status<>'released')+(select count(*) from invoices where load_id=$1 and kind<>'advance' and status<>'cancelled') n, (select count(*) from loads where parent_id=$1) old", [a.id]);
    if (n) throw new Problem("This load already has batches, legs, shared space or an invoice. Remove them first, then split it.", 409);
    const refs: string[] = [];
    for (const [i, b] of a.batches.entries()) {
      const share = b / sum, ref = `${l.ref}-${old + i + 1}`;
      const [k] = await c.q("insert into loads(ref, title, cargo_type_id, cargo_text, origin_id, dest_id, qty_min, qty_max, qty_confirmed, unit, weight_t, volume_cbm, ready_on, deliver_by, mode_pref, stage, branch_id, owner_id, supervisor_id, parent_id, vendor_id, client_id, price, heavy, answers, sample, booked_at) values ($1,$2,$3,$4,$5,$6,$7,$7,$7,$8,$9,$10,$11,$12,$13,'booked',$14,$15,$16,$17,$18,$19,0,$20,$21,$22,now()) returning id",
        [ref, `${l.title} (batch ${i + 1} of ${a.batches.length})`, l.cargo_type_id, l.cargo_text, l.origin_id, l.dest_id, b, l.unit, l.weight_t ? r2(l.weight_t * share) : null, l.volume_cbm ? r2(l.volume_cbm * share) : null, l.ready_on, l.deliver_by, l.mode_pref, l.branch_id, l.owner_id, l.supervisor_id, l.id, l.vendor_id, l.client_id, l.heavy, JSON.stringify(l.answers), l.sample]);
      await addPapers(c, k.id, l.cargo_type_id); refs.push(ref);
    }
    await c.q("update loads set stage='planned', updated_at=now() where id=$1", [a.id]);
    await c.log("load.split", "load", a.id, `Split into ${refs.length} batches: ${refs.join(", ")}. The price and invoice stay on ${l.ref}.`, { loadId: a.id });
    return { refs };
  },
});
/** Ends a load and everything on it that has not happened yet. */
async function endLoad(c: Ctx, l: Row, as: "lost" | "cancelled", why: string) {
  await c.q("update loads set stage=$2, lost_reason=$3, closed_at=now(), updated_at=now() where id=$1 or (parent_id=$1 and stage<>'cancelled')", [l.id, as, why]);
  await c.q("update enquiries set status='lost', closed_from=status, closed_reason=$2, updated_at=now() where load_id=$1 and status not in ('withdrawn','lost')", [l.id, why]);
  await c.q("update bookings set status='cancelled' where load_id=$1 and status='active'", [l.id]);
  await letGo(c, l.id, "The load ended");
  await c.q("update matches set status='superseded' where status='open' and (load_id=$1 or enquiry_id in (select id from enquiries where load_id=$1))", [l.id]);
  await c.q("update quotes set status='expired' where load_id=$1 and status in ('ready','sent')", [l.id]);
  await c.log(`load.${as}`, "load", l.id, `${l.ref} ${as}`, { loadId: l.id, reason: why });
  // An invoice nobody has paid would otherwise be chased for ever. A part paid one keeps only what was paid.
  await c.q("update invoices set status='cancelled' where load_id=$1 and status='open' and paid=0", [l.id]);
  for (const i of await c.q("select * from invoices where load_id=$1 and status='open'", [l.id])) { const { creditNote } = await import("./money"); await creditNote(c, i, r2(i.total - i.credited - i.paid), "The load was cancelled"); }
  if (l.parent_id) { const { bumpParent } = await import("./moving"); await bumpParent(c, l); }
}
command({
  name: "load.end", title: "End a load", permission: "load.close", schema: z.object({ id, as: z.enum(["lost", "cancelled"]), why: text(300).min(3, "Say why. This helps you win the next one."), charge: optNum }),
  async run(c, a) {
    const l = await c.load(a.id, true), fee = r2(a.charge ?? 0);
    if (["delivered", "invoiced", "closed", "lost", "cancelled"].includes(l.stage)) throw new Problem("This load is already finished.", 409);
    const [{ n }] = await c.q("select count(*) n from legs where (load_id=$1 or load_id in (select id from loads where parent_id=$1)) and status in ('released','moving','held')", [a.id]);
    if (n) throw new Problem("Cargo is moving. Finish the leg first, or mark it as returned.", 409);
    if ((await c.q("select 1 from loads where parent_id=$1 and stage in ('delivered','invoiced','closed') limit 1", [a.id])).length) throw new Problem("Some batches have already been delivered. Cancel the batches that won't move instead.", 409);
    if (a.as === "lost" && !["enquiry", "quoted"].includes(l.stage)) throw new Problem("A booked load can be cancelled, not lost.", 409);
    if (fee && (l.parent_id || !l.booked_at || !l.vendor_id)) throw new Problem(l.parent_id ? "Charge for the cancellation on the whole load, not on a batch." : "Only a booked load can have a cancellation charge.");
    await endLoad(c, l, a.as, a.why);
    const [{ p }] = await c.q("select coalesce(sum(paid),0) p from invoices where load_id=$1 and status<>'cancelled'", [a.id]);
    if (fee) {
      await c.q("insert into charges(load_id, kind, amount, bill_vendor, note, created_by) values ($1,'Cancellation',$2,true,$3,$4)", [l.id, fee, a.why.slice(0, 300), c.user.id]);
      await c.log("charge.added", "load", l.id, `${l.ref}: cancellation charge ${inr(fee)}, to be billed to the vendor`, { loadId: l.id, reason: a.why });
      if (!c.can("money.invoice")) { c.warnings.push("Accounts can now invoice the cancellation charge."); return { charged: fee }; }
      const { invoiceCharges } = await import("./money"); return { charged: fee, invoice: (await invoiceCharges(c, l)).ref };
    }
    if (p > 0) c.warnings.push("Money has already been received for this load. Ask accounts about a refund.");
  },
});

/* ---------------------------------- Closing and reopening one enquiry ---------------------------------- */
const OPEN_ENQUIRY = ["new", "matched", "quoted"];
/** One enquiry joined or left a load. Its weight and quantity were worked out with all of them, so they start again from the ones that count now. */
async function recount(c: Ctx, l: Row, how: "included" | "left out") {
  const [first] = await c.q("select * from enquiries where load_id=$1 and quantity is not null and status<>'withdrawn' and closed_from='' order by id limit 1", [l.id]), own = first ? measures(first as any) : { w: null, v: null };
  await c.q("update loads set qty_confirmed=null, qty_min=null, qty_max=null, weight_t=$2, volume_cbm=$3 where id=$1", [l.id, own.w, own.v]); await refreshQuantity(c, l.id);
  if (l.qty_confirmed != null) c.warnings.push(`The confirmed quantity of ${l.ref} ${how} this enquiry. Confirm it again.`);
  const now = await c.load(l.id); await quoteWarning(c, now); await refit(c, now);
}
command({
  name: "enquiry.close", title: "Close an enquiry", permission: "inbox.work", schema: z.object({ id, as: z.enum(["withdrawn", "lost"]), why: text(300).min(3, "Say why. This helps you win the next one.") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from enquiries where id=$1", [a.id]), l = await c.load(load_id, true), e = await c.one("select e.*, v.name vendor from enquiries e left join vendors v on v.id=e.vendor_id where e.id=$1 for update of e", [a.id]);
    if (e.load_id !== l.id) throw new Problem("This enquiry has just moved to another load. Open it again.", 409);
    if (e.status === "won") throw new Problem("This enquiry is booked. Cancel the booking on the load instead.", 409);
    if (!OPEN_ENQUIRY.includes(e.status)) throw new Problem("This enquiry is already closed.", 409);
    await c.q("update enquiries set status=$2, closed_from=$3, closed_reason=$4, updated_at=now() where id=$1", [e.id, a.as, e.status, a.why]);
    await c.q("update matches set status='superseded' where status='open' and enquiry_id=$1", [e.id]);
    await c.q("update quote_recipients set response='declined', response_note=$2, responded_at=now() where enquiry_id=$1 and response in ('waiting','negotiating')", [e.id, a.why]);
    if (e.message_id) await closeAlert(c, `reply:${e.message_id}`, "The enquiry was closed");
    await c.log(`enquiry.${a.as}`, "enquiry", e.id, `${e.ref} from ${e.vendor ?? "a vendor"} ${a.as === "lost" ? "closed as lost" : "withdrawn"}`, { loadId: l.id, reason: a.why });
    const [{ n }] = await c.q("select count(*) n from enquiries where load_id=$1 and status=any($2)", [l.id, OPEN_ENQUIRY]);
    if (!["enquiry", "quoted"].includes(l.stage)) return { load_ended: false };
    if (!n) { await endLoad(c, l, a.as === "lost" ? "lost" : "cancelled", a.why); return { load_ended: true, load_ref: l.ref }; }
    if (l.preferred_vendor_id && !(await c.q("select 1 from enquiries where load_id=$1 and vendor_id=$2 and status=any($3)", [l.id, l.preferred_vendor_id, OPEN_ENQUIRY])).length) await c.q("update loads set preferred_vendor_id=null where id=$1", [l.id]);
    await recount(c, l, "included"); return { load_ended: false, left: n };
  },
});
command({
  name: "enquiry.reopen", title: "Reopen an enquiry", permission: "inbox.work", schema: z.object({ id, why: text(300).min(3, "Say what changed.") }),
  async run(c, a) {
    const { load_id } = await c.one("select load_id from enquiries where id=$1", [a.id]), l = await c.load(load_id, true), e = await c.one("select * from enquiries where id=$1 for update", [a.id]);
    if (e.load_id !== l.id) throw new Problem("This enquiry has just moved to another load. Open it again.", 409);
    if (!["withdrawn", "lost"].includes(e.status)) throw new Problem("This enquiry is already open.", 409);
    await c.q("update enquiries set status='matched', closed_from='', closed_reason='', updated_at=now() where id=$1", [e.id]);
    const early = ["enquiry", "quoted"].includes(l.stage), ended = ["lost", "cancelled"].includes(l.stage) && !l.parent_id && !String(l.lost_reason).startsWith("Joined to ") && !(await c.q("select 1 from bookings where load_id=$1 limit 1", [l.id])).length;
    if (early || ended) {
      // Old quotes have ended with the load, so it starts again from the enquiry.
      if (ended) { await c.q("update loads set stage='enquiry', lost_reason='', closed_at=null, updated_at=now() where id=$1", [l.id]); await c.log("load.reopened", "load", l.id, `${l.ref} opened again`, { loadId: l.id, reason: a.why }); }
      else if ((await c.q("select 1 from quote_recipients r join quotes q on q.id=r.quote_id where r.enquiry_id=$1 and q.status='sent'", [e.id])).length) await c.q("update enquiries set status='quoted' where id=$1", [e.id]);
      await c.log("enquiry.reopened", "enquiry", e.id, `${e.ref} opened again`, { loadId: l.id, reason: a.why });
      await recount(c, l, "left out"); return { id: e.id, load_id: l.id, load_ref: l.ref, fresh: false };
    }
    // The old load went to someone else, or was booked and cancelled with its own papers and money. That record stays as it was.
    e.status = "new"; await c.q("update enquiries set status='new' where id=$1", [e.id]); const fresh = await newLoad(c, e);
    await c.log("enquiry.reopened", "enquiry", e.id, `${e.ref} opened again as load ${fresh.ref}`, { loadId: l.id, reason: a.why });
    return { id: e.id, load_id: fresh.id, load_ref: fresh.ref, fresh: true };
  },
  async after(r, u) { await compareNew(r.id, [], u.id, "120 days"); },
});
command({
  name: "note.add", title: "Add a note", permission: ["load.edit", "load.view", "load.view_all"], schema: z.object({ load_id: id, body: text(4000).min(1, "Write a note.") }),
  async run(c, a) { await c.load(a.load_id); const [n] = await c.q("insert into notes(load_id, user_id, body) values ($1,$2,$3) returning id", [a.load_id, c.user.id, a.body]); return n; },
});
