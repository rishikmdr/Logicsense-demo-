import { createHash, createHmac } from "node:crypto";
import ExcelJS from "exceljs";
import type { Pool } from "pg";
import { ANSWERS, BRANCHES, CHANNELS, DAY, inDays, JUNK, PARTNERS, ROUTES, STAFF, VENDORS, type Asked, type Flag, type RealLoad } from "./plan";
import { call, dice, expectHistory, Person, problem, Refused, shouldLog, sleep, type Reply, type Role, type Row } from "./people";

export interface World { db: Pool; seed: number; loads: RealLoad[]; staff: Record<Role, Person[]>; key: string; secret: string; place: Map<string, number>; cargo: Map<string, number>; vendor: number[]; partner: Map<string, number>; facts: Row; load: Map<number, number>; refTruth: Map<string, number>; branchesOf: Map<string, Set<number>>; ownersOf: Map<string, Set<number>>; sent: { body: string; times: number }[]; stop: boolean; small: number; smallRoom: number }
const q = async (w: World, sql: string, p: unknown[] = []): Promise<Row[]> => (await w.db.query(sql, p)).rows;
const one = async (w: World, sql: string, p: unknown[] = []) => (await q(w, sql, p))[0];
const secretFor = (seed: number, who: string) => `Qa7-${createHash("sha256").update(`${seed}:${who}`).digest("hex").slice(0, 16)}`;
export const ADMIN_EMAIL = "admin@company.example.com", adminPassword = (seed: number) => secretFor(seed, "first administrator");
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const short = (p: string) => p.replace(/ \(.*/, "");

/* ---------------------------------- Excel ---------------------------------- */
export async function sheet(data: Buffer): Promise<Row[]> {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(data as any); const ws = wb.worksheets[0], head = (ws.getRow(1).values as unknown[]).slice(1).map(String), out: Row[] = [];
  ws.eachRow((r, i) => { if (i > 1) out.push(Object.fromEntries(head.map((h, j) => [h, r.getCell(j + 1).value]))); }); return out;
}
/** Fills in the app's own template, the way a person would. */
async function filled(p: Person, kind: string, rows: Row[]): Promise<Buffer> {
  const t = await p.download(`/api/export/template-${kind}`, "Excel template"); if (t.status !== 200) throw new Refused(t, `No template for ${kind}: ${t.body.error}`);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(t.bytes as any); const ws = wb.worksheets[0], head = (ws.getRow(1).values as unknown[]).slice(1).map(String); ws.spliceRows(2, 1);
  for (const r of rows) { for (const k of Object.keys(r)) if (!head.includes(k)) throw new Error(`The template for ${kind} has no column "${k}"`); ws.addRow(head.map((h) => r[h] ?? "")); } return Buffer.from(await wb.xlsx.writeBuffer());
}
/** Look at the preview first, then save. */
async function bringIn(p: Person, kind: string, rows: Row[], bad: number, action: string) {
  const file = await filled(p, kind, rows), look = await p.importFile(kind, file, false), r = look.status === 200 ? await p.importFile(kind, file, true) : look;
  if (r.status !== 200 || r.body.good !== rows.length - bad || r.body.problems.length !== bad || look.body.good !== r.body.good) problem(`Excel import of ${kind}: expected ${rows.length - bad} good and ${bad} bad rows, preview said ${JSON.stringify(look.body).slice(0, 200)}, saving said ${JSON.stringify(r.body).slice(0, 300)}`);
  if (r.status === 200) expectHistory(p.id, action, r.body.good);
}

/* ---------------------------------- Before the doors open ---------------------------------- */
export async function openCompany(w: World) {
  const { seed } = w, first = new Person("Administrator", ADMIN_EMAIL, "Administrator", -1, seed); await first.signIn(adminPassword(seed)); first.id = (await one(w, "select id from users where email=$1", [ADMIN_EMAIL])).id;
  const branch: number[] = []; for (const name of BRANCHES) branch.push((await first.act("branch.save", { name, city: name })).id);
  await first.act("settings.save", { company: { name: "Practice Logistics", address: "1 Practice Road, Mumbai", tax_id: "PRACTICE-0001", bank: "Practice Bank" }, tax_pct: 18, margin: { target: 14 }, quote_days: 7 });
  const persona = new Map((await first.see("admin")).personas.map((p: Row) => [p.name, p.id]));
  const staff = { Administrator: [first] } as World["staff"]; const all: Person[] = [];
  for (const [role, n] of STAFF) for (let i = 0; i < n; i++) { const wide = ["Vice president", "Chief executive", "Accounts", "Administrator"].includes(role); const p = new Person(`${role} ${role === "Administrator" ? i + 2 : i + 1}`, `${role.toLowerCase().replaceAll(" ", ".")}${i + 1}@company.example.com`, role, wide ? -1 : i % 4, seed); (staff[role] ??= []).push(p); all.push(p); }
  // The administrator adds each person; each then signs in and has to choose a password before anything else works.
  await Promise.all(all.map(async (p, i) => {
    p.id = (await first.act("user.save", { name: p.name, email: p.email, phone: "", branch_id: p.branch < 0 ? null : branch[p.branch], persona_ids: [persona.get(p.role)], password: secretFor(seed, `start ${p.email}`) })).id;
    await p.signIn(secretFor(seed, `start ${p.email}`)); if (i % 20 === 0) { const r = await p.view("counts"); if (r.status !== 403 || !/new password/i.test(r.body.error)) problem(`${p.role} could work before choosing a password`); }
    const next = secretFor(seed, p.email); await p.act("password.change", { current: p.password, next }); p.password = next;
  }));
  w.staff = staff; w.facts.branch = branch;
  const ops = staff["Operations head"][0], lists = await ops.see("lists"); w.place = new Map(lists.places.map((p: Row) => [p.name, p.id])); w.cargo = new Map(lists.cargo.map((p: Row) => [p.name, p.id]));
  await bringIn(ops, "partners", [...PARTNERS.map((p, i) => ({ Name: p.name, "Carries by": p.kinds, Contact: "Dispatch desk", Email: `ops${i + 1}@partner${i + 1}.example.com`, Phone: `+91 00002 ${20001 + i}`, City: "Mumbai", "Contact checked": "yes", "History checked": p.history === false ? "no" : "yes" })), { Name: "Broken row", "Carries by": "camel" }], 1, "partner.saved");
  w.partner = new Map((await q(w, "select id, name from partners")).map((p) => [p.name, p.id]));
  const sup = staff.Supervisor, half = Math.ceil(PARTNERS.length / 2);
  await Promise.all([sup[0], sup[1]].map(async (s, j) => { for (const p of PARTNERS.slice(j * half, (j + 1) * half)) for (const kind of ["Transport licence", "Insurance"]) await s.act("partner.paper", { partner_id: w.partner.get(p.name), kind, number: `NO-${p.name.length}-${kind[0]}`, expires_on: inDays(p.expired && kind === "Insurance" ? -5 : 400) }); }));
  const r = dice(`${seed}:rates`), lanes = new Map<string, Row>();
  for (const x of ROUTES) x.modes.forEach((mode, i) => { for (const p of PARTNERS.filter((y) => y.kinds === mode && !y.expired && y.history !== false).slice(0, 2)) lanes.set(`${x.places[i]}>${x.places[i + 1]}>${p.name}`, { Partner: p.name, Mode: mode, From: x.places[i], To: x.places[i + 1], Cargo: "any", Unit: "tonne", "From amount": 0, Rate: mode === "sea" ? (24 + r.next() * 20).toFixed(2) : (1200 + r.next() * 1500).toFixed(2), Currency: mode === "sea" ? "USD" : "INR", "Minimum charge": 1000, "Valid from": inDays(-10), "Valid to": inDays(80), Days: mode === "sea" ? 7 : 2 }); });
  await bringIn(ops, "rates", [...lanes.values(), { ...[...lanes.values()][0], To: "Atlantis" }], 1, "rate.saved");
  await bringIn(ops, "vendors", [...VENDORS.map((v) => ({ Name: v.name, Contact: v.contact, Email: v.email, Phone: v.phone, City: v.city, "Credit limit": v.credit_limit, "Credit days": v.credit_days })), { Name: "", Email: "nobody" }], 1, "vendor.saved");
  const vs = new Map((await q(w, "select id, name from vendors")).map((v) => [v.name, v.id])); w.vendor = VENDORS.map((v) => vs.get(v.name)!);
  w.key = (await first.act("key.create", { name: "Message desk" })).key;
  // One big ship for each sea crossing, and one small ship that cannot take everything it will be offered.
  const crossings = new Set(ROUTES.flatMap((x) => x.modes.flatMap((m, i) => (m === "sea" ? [`${x.places[i]}|${x.places[i + 1]}`] : [])))); let n = 0;
  const ship = async (name: string, a: string, b: string, t: number, leaves: number) => (await sup[n++ % 8].act("voyage.save", { name, mode: "sea", partner_id: w.partner.get(n % 2 ? "Heronsea Lines" : "Pelican Ocean Services"), stops: [{ location_id: w.place.get(a), eta: at(leaves - 1), etd: at(leaves), cutoff: at(leaves - 2) }, { location_id: w.place.get(b), eta: at(leaves + 6), etd: at(leaves + 7) }], capacity_t: t, capacity_cbm: t * 3, cost_per_t: 1111.37 + n, min_cost: 5000.21 })).id as number;
  for (const c of crossings) { const [a, b] = c.split("|"); await ship(`Big ship ${short(a)} to ${short(b)}`, a, b, 40_000, 22); await ship(`Second ship ${short(a)} to ${short(b)}`, a, b, 40_000, 32); }
  const sq = w.loads.filter((l) => l.flags.has("squeeze")); w.smallRoom = Math.round(sq.slice(0, 3).reduce((s, l) => s + l.quantity, 0) + 7); w.small = await ship("Little ship to Jebel Ali", "Mumbai (Nhava Sheva)", "Jebel Ali (Dubai)", w.smallRoom, 20);
  // People without the right may not do any of this.
  const e = staff.Executive[0]; await e.refused("user.save", { name: "Friend", email: "friend@company.example.com", persona_ids: [1], password: "Whatever12345" }, 403, /permission/); await e.refused("rule.save", { key: "min_margin", mode: "off" }, 403, /permission/); await sup[0].refused("vendor.save", { name: "Alder Two", credit_limit: 5000 }, 403, /credit/i);
}

/* ---------------------------------- Messages and enquiries ---------------------------------- */
const json = (o: unknown, h: Record<string, string> = {}) => ({ method: "POST", body: JSON.stringify(o), headers: { "content-type": "application/json", ...h } });
/** A message reaches the company the way real ones do: through the same addresses that a mail system, WhatsApp or a web form would call. */
async function arrives(w: World, a: { channel: string; ext: string; name: string; email: string; phone: string; text: string; twice?: boolean; person: Person }): Promise<number | null> {
  const auth = { authorization: `Bearer ${w.key}` }; let send: () => Promise<Reply>; w.sent.push({ body: a.text, times: 1 });
  if (a.channel === "phone" || a.channel === "personal") {
    const r = await a.person.act("message.add", { channel: a.channel === "phone" ? "phone" : "whatsapp", account: a.channel === "personal" ? "personal" : "company", sender_name: a.name, sender_address: a.phone, body: a.text }); return r.id;
  }
  if (a.channel === "webhook") {
    const body = JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: a.phone.replace(/\D/g, ""), profile: { name: a.name } }], messages: [{ id: a.ext, from: a.phone.replace(/\D/g, ""), type: "text", timestamp: String(Math.floor(Date.now() / 1000)), text: { body: a.text } }] } }] }] });
    send = () => call("message in whatsapp", "/api/intake/whatsapp", { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", w.secret).update(body).digest("hex") } });
  } else if (a.channel === "email") send = () => call("message in email", "/api/intake/email", json({ id: a.ext, from_name: a.name, from: a.email, to: "desk@company.example.com", subject: "Rate request", text: a.text }, auth));
  else if (a.channel === "file") send = () => call("message in file", "/api/intake/message", json({ id: a.ext, channel: "file", from_name: a.name, from: a.email, subject: "Requirement attached", text: `See the attached file. ${a.ext}`, files: [{ name: "requirement.txt", type: "text/plain", base64: Buffer.from(a.text).toString("base64") }] }, auth));
  else send = () => call("message in other", "/api/intake/message", json({ id: a.ext, channel: a.channel, from_name: a.name, from: a.channel === "sms" || a.channel === "whatsapp" ? a.phone : a.email, text: a.text }, auth));
  if (a.channel === "file") w.sent.at(-1)!.body = `See the attached file. ${a.ext}`;
  // Some systems deliver the same message twice at the same moment. It must be kept once.
  const rs = await Promise.all(a.twice ? [send(), send(), send()] : [send()]); for (const r of rs) if (r.status !== 200) problem(`A ${a.channel} message was not accepted: ${r.status} ${r.body.error}`);
  const rows = await q(w, "select id from messages where external_id=$1", [a.ext]); if (rows.length !== 1) problem(`Message ${a.ext} was stored ${rows.length} times`); return rows[0]?.id ?? null;
}
const fields = (w: World, l: RealLoad, a: Asked, full: boolean): Row => ({ vendor_id: w.vendor[a.vendor], cargo_type_id: w.cargo.get(l.cargo), cargo_text: l.goods, quantity: !full && a.missing === "quantity" ? null : a.quantity, unit: "tonne", weight_t: !full && a.missing === "quantity" ? null : a.quantity, origin_id: w.place.get(l.route.places[0]), dest_id: w.place.get(l.route.places.at(-1)!), origin_text: l.route.places[0], dest_text: l.route.places.at(-1)!, ready_on: !full && a.missing === "date" ? null : l.ready, answers: ANSWERS[l.cargo] ?? {} });
const score = (w: World, l: RealLoad, a: Asked, f: Row) => { const s = (w.facts.read ??= { messages: 0, cargo: 0, quantity: 0, route: 0, ready: 0 }); s.messages++; if (f.cargo_type_id === w.cargo.get(l.cargo)) s.cargo++; if (a.missing === "quantity" ? f.quantity == null : f.quantity === a.quantity) s.quantity++; if (f.origin_id === w.place.get(l.route.places[0]) && f.dest_id === w.place.get(l.route.places.at(-1)!)) s.route++; if (a.missing === "date" ? !f.ready_on : f.ready_on === l.ready) s.ready++; };

export interface Made { l: RealLoad; a: Asked; enquiry: number; ref: string; load: number; loadRef: string; match: Row | null; by: Person }
async function takeIn(w: World, l: RealLoad, a: Asked, i: number, known?: number): Promise<Made> {
  const p = w.staff.Executive[a.exec], v = VENDORS[a.vendor], ext = `qa-${l.n}-${i}`;
  const id = known ?? (await arrives(w, { channel: a.channel, ext, name: v.name, email: v.email, phone: v.phone, text: a.text, twice: a.twice, person: p })); if (!id) throw new Error(`Message ${ext} is lost`);
  if (a.channel !== "phone" && a.channel !== "personal" && !known) await p.act("message.assign", { id, user_id: p.id });
  await p.see("message", { id }); const read = await p.act("message.read", { id }); score(w, l, a, read.fields); if (!read.stamp || read.stamp.qa === "held") problem(`The reading of message ${id} has no QA pass`);
  // The person corrects what the reader got wrong, then saves. Sometimes two people do this for the same message at once.
  const args = { message_id: id, ...fields(w, l, a, false) }, near = w.staff.Executive[(a.exec + 4) % 104], known2 = a.channel !== "phone" && a.channel !== "personal" && a.channel !== "excel";
  const tries = await Promise.all([p.attempt("enquiry.create", args), ...(a.two && known2 ? [near.attempt("enquiry.create", args)] : [])]), won = tries.filter((r) => r.status === 200); if (won.length !== 1) throw new Error(`${won.length} enquiries were made from one message: ${tries.map((r) => `${r.status} ${r.body.error ?? ""}`).join(" / ")}`);
  const e = won[0].body.result; w.refTruth.set(e.load_ref, l.n); const by = tries[0].status === 200 ? p : near; w.branchesOf.set(e.load_ref, new Set([by.branch])); w.ownersOf.set(e.load_ref, new Set([by.id]));
  if (a.missing && !e.missing.length) problem(`${e.ref} has a detail missing, but the app did not notice`);
  return { l, a, enquiry: e.id, ref: e.ref, load: e.load_id, loadRef: e.load_ref, match: e.match, by };
}
/** Everything that arrives in the morning, and one enquiry from each message. */
export async function morning(w: World): Promise<Made[]> {
  const excel = w.loads.flatMap((l) => l.asks.map((a, i) => ({ l, a, i }))).filter((x) => x.a.channel === "excel"), ids = new Map<string, number>(), out: Made[] = [];
  const all = w.loads.flatMap((l) => l.asks.map((a, i) => ({ l, a, i }))), run = async (x: (typeof all)[number], known?: number) => { try { out.push(await takeIn(w, x.l, x.a, x.i, known)); } catch (e: any) { problem(`Load ${x.l.n}, vendor ${x.i + 1}: ${e.message}`); } };
  await Promise.all([
    ...all.filter((x) => x.a.channel !== "excel").map((x) => run(x)),
    // A supervisor in each branch brings in a sheet of messages collected by hand.
    ...[0, 1, 2, 3].map(async (b) => { const mine = excel.filter((x) => x.a.exec % 4 === b), s = w.staff.Supervisor[b]; if (!mine.length) return; await bringIn(s, "messages", mine.map((x) => ({ Channel: "email", From: VENDORS[x.a.vendor].name, "Address or number": VENDORS[x.a.vendor].email, Subject: "Rate request", Message: `${x.a.text}\nSheet line ${x.l.n}-${x.i}` })), 0, "message.added"); for (const x of mine) { w.sent.push({ body: `${x.a.text}\nSheet line ${x.l.n}-${x.i}`, times: 1 }); const [m] = await q(w, "select id from messages where body like $1", [`%Sheet line ${x.l.n}-${x.i}`]); if (m) ids.set(`${x.l.n}-${x.i}`, m.id); } await Promise.all(mine.map((x) => run(x, ids.get(`${x.l.n}-${x.i}`)))); }),
    ...Array.from({ length: 20 }, async (_, i) => { const p = w.staff.Executive[(i * 7) % 104], id = await arrives(w, { channel: CHANNELS[i % 8 === 3 ? 0 : i % 8], ext: `qa-junk-${i}`, name: `Unknown sender ${i}`, email: `unknown${i}@nowhere.example.com`, phone: `+91 00009 ${90001 + i}`, text: `${JUNK[i % JUNK.length]} Note ${i}`, person: p }); if (!id) return; if (i % 4 === 0) await p.act("message.reply", { id, body: "Thank you, but we do not need this." }); else await p.act("message.set_aside", { id, why: "Not an enquiry" }); })]);
  w.facts.lookalikes = 0; w.facts.wronglySame = 0; w.facts.sameFound = 0; w.facts.sameUnsure = 0; w.facts.sameMissed = 0; return out;
}

/* ---------------------------------- One real load, one record ---------------------------------- */
export async function settleMatches(w: World, made: Made[]) {
  for (const m of made) { const near = m.match?.load_ref ? w.refTruth.get(m.match.load_ref) : undefined; if (near != null && near !== m.l.n && m.match!.verdict === "same") w.facts.wronglySame++; if (m.match && m.match.verdict !== "different" && near === m.l.n) m.match.verdict === "same" ? w.facts.sameFound++ : w.facts.sameUnsure++; }
  w.facts.lookalikes = w.loads.filter((l) => l.like != null).length;
  const left = new Set<string>(); // Enquiries whose question stays open until booking.
  await Promise.all(w.loads.map(async (l) => {
    const mine = made.filter((m) => m.l === l), r = dice(`${w.seed}:match:${l.n}`), sup = r.pick(w.staff.Supervisor); if (!mine.length) return;
    try {
      let leave = l.flags.has("openMatch") && mine.length === 1;
      for (const m of mine) for (const x of await q(w, "select m.*, l.ref load_ref, l.branch_id, l.owner_id from matches m join loads l on l.id=m.load_id where m.enquiry_id=$1 and m.status='open'", [m.enquiry])) {
        const same = w.refTruth.get(x.load_ref) === l.n; if (leave && !same) { leave = false; left.add(m.ref); continue; }
        const small = !x.escalated && x.verdict === "same", who = small && r.next() < 0.5 ? m.by : sup;
        if (x.verdict === "unsure" && r.next() < 0.1) await m.by.refused("match.decide", { id: x.id, decision: "same", why: "Looks the same" }, 403, /permission/);
        const a = await who.attempt("match.decide", { id: x.id, decision: same ? "same" : "different", why: same ? "Same cargo, confirmed by phone" : "The vendor confirmed this is other cargo" });
        // A colleague may have joined or settled it a moment earlier.
        if (a.status !== 200 && a.status !== 409 && !(a.status === 404 && who === m.by)) throw new Error(`A match could not be settled: ${a.status} ${a.body.error}`);
      }
      for (let i = 0; i < 6; i++) { // What the agent missed, a supervisor joins by hand.
        const now = await q(w, "select l.id, l.ref from enquiries e join loads l on l.id=e.load_id where e.id=any($1) group by l.id order by l.id", [mine.map((m) => m.enquiry)]); if (now.length < 2) break; w.facts.sameMissed++;
        const a = await sup.attempt("load.join", { from_id: now[1].id, to_ref: now[0].ref, why: "The same cargo, confirmed by the vendors" }); if (a.status !== 200 && a.status !== 409) throw new Error(`Loads could not be joined: ${a.status} ${a.body.error}`);
      }
      w.load.set(l.n, (await one(w, "select load_id from enquiries where id=$1", [mine[0].enquiry])).load_id);
    } catch (e: any) { problem(`Load ${l.n}, matching: ${e.message}`); }
  })); w.facts.leftOpen = left.size;
}

/* ---------------------------------- One load, from quote to payment ---------------------------------- */
const APPROVER: Record<string, Role> = { "price.change": "Supervisor", "price.prefer_vendor": "Supervisor", "match.settle": "Supervisor", "price.approve_low": "Senior supervisor", "booking.override": "Senior supervisor", "plan.approve": "Senior supervisor", "credit.change": "Accounts", "money.approve_bill": "Operations head", "docs.verify": "Supervisor" };
class Gate { private n = 0; private open!: () => void; private p = new Promise<void>((r) => { this.open = r; }); constructor(private want: number) { if (!want) this.open(); } async arrive() { if (++this.n >= this.want) this.open(); await Promise.race([this.p, sleep(45_000)]); } leave() { if (--this.want <= this.n) this.open(); } }
export async function runLoads(w: World, made: Made[]) {
  const gate = new Gate(w.loads.filter((l) => l.flags.has("squeeze")).length); w.facts.stages = {}; w.facts.small = { asked: 0, refused: 0 }; w.facts.used = {}; w.facts.rules = {};
  await Promise.all(w.loads.map(async (l) => { const life = new Life(w, l, made.filter((m) => m.l === l), gate); try { await life.run(); } catch (e: any) { problem(`Load ${l.n} (${life.ref}, ${l.end}, ${[...l.flags].join(" ")}) stopped at "${life.step}": ${e.message}`); if (l.flags.has("squeeze") && !life.passed) gate.leave(); } }));
}
class Life {
  id = 0; ref = "?"; step = "start"; passed = false; private r; branch = 0;
  constructor(private w: World, private l: RealLoad, private made: Made[], private gate: Gate) { this.r = dice(`${w.seed}:life:${l.n}`); }
  /** Uses a story once and counts it, so the summary can prove that every kind of trouble happened. */
  private has(f: Flag) { const yes = this.l.flags.has(f); if (yes) this.w.facts.used[f] = (this.w.facts.used[f] ?? 0) + 1; return yes; }
  private who(role: Role): Person { const all = this.w.staff[role], near = all.filter((p) => p.branch < 0 || p.branch === this.branch); return this.r.pick(role === "Executive" || role === "Supervisor" ? near : all); }
  private q = (sql: string, p: unknown[] = []) => q(this.w, sql, p);
  private load = async (id = this.id) => one(this.w, "select * from loads where id=$1", [id]);

  /** Do something. When a rule stands in the way, give a reason, and let the right person approve it on their own Decisions page. */
  private async through(p: Person, name: string, args: Row, why: string, rules: RegExp | null, load = this.id): Promise<Row | null> {
    let a = await p.attempt(name, args), detail = "";
    if (a.status === 428) { detail = (a.body.breaches ?? []).map((b: Row) => b.name).join(", "); if (!a.body.needsReason || !detail) problem(`${name} was stopped without saying which rule`); a = await p.attempt(name, args, why); }
    if (a.status !== 200) throw new Error(`${p.role} could not do ${name}: ${a.status} ${a.body.error}`);
    if (rules && !rules.test(detail)) problem(`${this.ref}: ${name} should have met the rule ${rules}, but met "${detail || "none"}"`); for (const d of detail.split(", ").filter(Boolean)) this.w.facts.rules[d] = (this.w.facts.rules[d] ?? 0) + 1;
    if (!a.body.approval) return a.body.result; return this.approve(p, name, args, load);
  }
  private async approve(asker: Person, name: string, args: Row, load: number): Promise<Row | null> {
    for (let i = 0; i < 5; i++) {
      const [x] = await this.q("select * from approvals where load_id=$1 and status='waiting' and command=$2 and requested_by=$3 order by id desc limit 1", [load, name, asker.id]); if (!x) throw new Error(`The request to ${name} is not waiting for anybody`);
      const role = APPROVER[x.needs_permission]; if (!role) throw new Error(`Nobody in this company can approve "${x.needs_permission}"`);
      let boss = this.who(role); if (boss === asker) boss = this.w.staff[role].find((p) => p !== asker)!; const page = await boss.see("decisions"); if (!page.approvals.some((y: Row) => y.id === x.id)) problem(`${role} can't see request ${x.id} (${x.title}) on the Decisions page`);
      if (i === 0 && this.r.next() < 0.15) { const e = await asker.decide(x.id, "Fine by me"); if (e.status !== 403) problem(`${asker.role} could decide on their own request`); }
      // Sometimes two people approve at the same moment. Only one of them may count.
      const two = this.r.next() < 0.2 ? [boss, this.w.staff[role].find((p) => p !== boss && p !== asker) ?? boss] : [boss], rs = await Promise.all(two.map((p) => p.decide(x.id, "Checked"))), ok = rs.filter((y) => y.status === 200); if (ok.length !== 1) throw new Error(`Approval ${x.id} for ${name} went through ${ok.length} times: ${rs.map((y) => y.body.error).join(" / ")}`);
      expectHistory(two[rs.indexOf(ok[0])].id, "approval.given"); if (/another rule/i.test(ok[0].body.message)) { expectHistory(asker.id, "approval.asked"); continue; }
      for (const y of shouldLog(name, args, ok[0].body.result)) expectHistory(asker.id, y); return ok[0].body.result;
    } throw new Error(`${name} still waits after five approvals`);
  }

  async run() {
    this.step = "matching"; this.id = this.w.load.get(this.l.n) ?? 0; if (!this.id || !this.made.length) throw new Error("it has no record");
    const l0 = await this.load(); this.ref = l0.ref; this.branch = this.w.facts.branch.indexOf(l0.branch_id); const { l } = this;
    this.step = "missing details"; await this.details();
    this.step = "quote"; const price = await this.quote(); if (l.end === "quoted") return this.end();
    if (l.end === "lost") { await this.who("Supervisor").act("load.end", { id: this.id, as: "lost", why: "The vendor found a lower price" }); return this.end(); }
    this.step = "booking"; await this.book(price); if (l.end === "booked") return this.end();
    if (l.end === "cancelled") { await this.who("Supervisor").act("load.end", { id: this.id, as: "cancelled", why: "The client withdrew the order" }); return this.end(); }
    if (this.has("reassign")) { this.step = "reassigning"; await this.reassign(); }
    let parts = [this.id];
    if (this.has("split")) { this.step = "splitting"; const total = (await this.load()).qty_confirmed ?? this.l.quantity, a = Math.round(total * 0.4), b = Math.round(total * 0.35); await this.who("Supervisor").refused("load.split", { id: this.id, batches: [a, b] }, 400, /batches add up/); await this.who("Supervisor").act("load.split", { id: this.id, batches: [a, b, total - a - b] }); parts = (await this.q("select id, ref, branch_id, owner_id from loads where parent_id=$1 order by id", [this.id])).map((k) => { this.w.branchesOf.set(k.ref, new Set([this.w.facts.branch.indexOf(k.branch_id)])); this.w.ownersOf.set(k.ref, new Set([k.owner_id])); return k.id; }); if (parts.length !== 3) throw new Error("The batches were not made"); }
    for (const id of parts) { this.step = "planning"; await this.plan(id); }
    await Promise.all(parts.map((id, i) => this.move(id, i))); if (l.end === "moving") return this.end();
    const now = await this.load(); if (now.stage !== "delivered") throw new Error(`every leg is finished, but the load is ${now.stage}`);
    if (this.has("damage")) await this.claim("Damage"); if (this.has("shortage")) await this.claim("Shortage"); if (l.end === "delivered") return this.end();
    for (const id of parts) await this.proof(id); this.step = "invoice"; await this.money(l.end === "closed"); return this.end();
  }
  private async end() { this.step = "the end"; const s = (await this.load()).stage, want = this.l.end; if (s !== want) throw new Error(`it should end as ${want}, but is ${s}`); this.w.facts.stages[s] = (this.w.facts.stages[s] ?? 0) + 1; }

  /* Before the sale */
  private async details() {
    for (const m of this.made.filter((x) => x.a.missing)) {
      const p = this.who("Executive"), [e] = await this.q("select * from enquiries where id=$1", [m.enquiry]), v = VENDORS[m.a.vendor], asks = e.missing.join(" ");
      if (m.a.missing === "quantity") await p.refused("quote.create", { load_id: this.id }, 400, /quantity/i);
      await p.act("enquiry.ask", { id: m.enquiry, body: `Hello, thank you for ${m.ref}. Please tell us: ${asks}` });
      const id = await arrives(this.w, { channel: "email", ext: `qa-answer-${this.l.n}-${m.enquiry}`, name: v.name, email: v.email, phone: v.phone, text: `Answer for ${m.ref}: ${m.a.missing === "date" ? `ready on ${this.l.ready}` : `the quantity is ${m.a.quantity} tonnes`}.`, person: p });
      await p.act("enquiry.update", { id: m.enquiry, ...fields(this.w, this.l, m.a, true) }); await p.act("message.set_aside", { id, why: "The answer is now on the enquiry" });
    }
    const l = await this.load(); if (l.qty_confirmed == null && l.qty_min !== l.qty_max) { await this.who("Supervisor").act("load.ask_quantity", { id: this.id }); await this.who("Executive").act("load.confirm_quantity", { id: this.id, quantity: this.l.quantity, how: "Both vendors confirmed the full quantity by phone" }); }
  }
  private async quote(): Promise<number> {
    const p = this.who("Executive"), sup = this.who("Supervisor"), page = await p.see("price", { id: this.id }); if (!page.options.length) throw new Error(`No price: ${page.notes.join(" ")}`); const fair = page.options[0].price as number; let quote: number;
    if (this.has("low") || this.has("lowRefused")) {
      const low = Math.round(fair * 0.88), args = { load_id: this.id, price: low }; await p.refused("quote.create", args, 403, /Change a calculated price/);
      if (this.l.flags.has("low")) { quote = (await this.through(sup, "quote.create", args, "A long-standing vendor with a large order next month", null))!.id; }
      else {
        const a = await sup.attempt("quote.create", args, "The vendor is asking for a lower price"); if (!a.body.approval) throw new Error(`A price far below the minimum margin did not need approval: ${a.status} ${a.body.error ?? ""}`); const boss = this.who("Senior supervisor"); await boss.act("approval.refuse", { id: a.body.approval, note: "Too low for this route" }); expectHistory(boss.id, "approval.refused");
        quote = (await p.act("quote.create", { load_id: this.id, option: page.options[0].key })).id;
      }
    } else quote = (await p.act("quote.create", { load_id: this.id, option: page.options[0].key })).id;
    const vs = [...new Set(this.made.map((m) => this.w.vendor[m.a.vendor]))], total = async () => (await one(this.w, "select total from quotes where id=$1", [quote])).total as number;
    if (this.has("special") && vs.length > 1) await this.through(p, "quote.send", { id: quote, vendor_ids: vs, special: [{ vendor_id: vs[1], total: Math.round((await total()) * 0.985) }] }, "This vendor sends us work every week", /One price for every vendor/); else await p.act("quote.send", { id: quote, vendor_ids: vs });
    const to = await this.q("select * from quote_recipients where quote_id=$1 order by id", [quote]); if (to.length !== vs.length) problem(`${this.ref}: the quote reached ${to.length} of ${vs.length} vendors`);
    if (this.has("haggle")) {
      await p.act("quote.response", { recipient_id: to[0].id, response: "negotiating", counter_price: Math.round(fair * 0.97), note: "Asked for a little less" });
      if (!this.l.flags.has("low")) { quote = (await this.through(sup, "quote.create", { load_id: this.id, price: Math.round(fair * 0.97) }, "Met the vendor half way", null))!.id; await sup.act("quote.send", { id: quote, vendor_ids: vs }); }
    }
    const [mine] = await this.q("select id from quote_recipients where quote_id=$1 and vendor_id=$2", [quote, vs[0]]); if (this.l.end !== "quoted") await p.act("quote.response", { recipient_id: mine.id, response: this.l.end === "lost" ? "declined" : "accepted", note: "By phone" });
    if (this.has("gossip")) { // A person tries to tell a vendor about somebody else, and about our cost. The QA agent must stop both.
      const m = this.made[0], other = VENDORS[(m.a.vendor + 9) % 54].name, cost = (await one(this.w, "select cost_inr from quotes where id=$1", [quote])).cost_inr;
      await p.refused("enquiry.ask", { id: m.enquiry, body: `Hello, ${other} has also asked us for this cargo. Can you do better?` }, 409, /QA agent stopped/); await p.refused("enquiry.ask", { id: m.enquiry, body: `Hello, this load costs us ${cost}, so we can't go lower.` }, 409, /QA agent stopped/);
    }
    return total();
  }
  private async book(price: number) {
    const p = this.who("Executive"), vs = [...new Set(this.made.map((m) => this.w.vendor[m.a.vendor]))], box = this.has("sameBox") ? "QABX1000001" : `QABX${2000000 + this.l.n}`;
    const base = { load_id: this.id, client_name: `Quiet client ${this.l.n}`, shipper_name: `Shipper number ${this.l.n}`, acceptance: `We accept your price of ${price}. Please go ahead.`, payment_basis: this.has("advance") ? "advance" : "credit", containers: [box] };
    if (this.has("race") && vs.length > 1 && !this.l.flags.has("openMatch") && !this.l.flags.has("noShipper") && !this.l.flags.has("credit") && !this.l.flags.has("sameBox")) {
      const p2 = this.w.staff.Executive.find((x) => x.branch === this.branch && x !== p)!, s = this.who("Supervisor"), rs = await Promise.all([p.attempt("booking.create", { ...base, vendor_id: vs[0] }), p2.attempt("booking.create", { ...base, vendor_id: vs[1] }), s.attempt("booking.create", { ...base, vendor_id: vs[0] })]), won = rs.filter((r) => r.status === 200 && !r.body.approval);
      if (won.length !== 1) throw new Error(`${won.length} of 3 bookings at the same moment went through: ${rs.map((r) => `${r.status} ${r.body.error ?? ""}`).join(" / ")}`); this.w.facts.races = (this.w.facts.races ?? 0) + 1;
    } else {
      const noShipper = this.has("noShipper"), credit = this.has("credit"), open = this.l.flags.has("openMatch");
      const rule = noShipper ? /Shipper and cargo/ : credit && this.made[0].a.vendor >= 54 && base.payment_basis === "credit" ? /credit limit/ : null; if (open) this.has("openMatch");
      await this.through(p, "booking.create", { ...base, vendor_id: vs[0], ...(noShipper ? { shipper_name: "", acceptance: "" } : {}) }, "The vendor confirmed on the phone and sends the papers today", rule);
    }
    const b = await this.q("select * from bookings where load_id=$1 and status='active'", [this.id]); if (b.length !== 1) throw new Error(`it has ${b.length} bookings`);
    for (const m of this.made) if (this.w.vendor[m.a.vendor] !== b[0].vendor_id) { const again = await p.attempt("booking.create", { ...base, vendor_id: this.w.vendor[m.a.vendor] }); if (again.status === 200) throw new Error("it could be booked a second time"); break; }
  }
  private async reassign() {
    const l = await this.load(), other = (this.branch + 1) % 4, old = this.w.staff.Executive.find((p) => p.id === l.owner_id)!, next = this.w.staff.Executive.find((p) => p.branch === other && p !== old)!, s = this.who("Supervisor");
    await old.refused("load.assign", { id: this.id, owner_id: old.id }, 403, /permission/); await s.act("load.assign", { id: this.id, owner_id: next.id, supervisor_id: s.id, branch_id: this.w.facts.branch[other] });
    this.w.branchesOf.get(this.ref)!.add(other); this.w.ownersOf.get(this.ref)!.add(next.id); this.branch = other;
    if (old.branch !== other) { const r = await old.view("load", { id: this.id }); if (r.status !== 404) problem(`${this.ref} moved to another branch, but its old owner can still open it`); } await next.see("load", { id: this.id });
  }

  /* Moving */
  private async plan(id: number) {
    const { route } = this.l, s = this.who("Supervisor"), l = await this.load(id); let day = 6;
    if (id !== this.id || !this.l.flags.has("early")) await s.see("load", { id });
    const share = async (squeeze: boolean) => {
      if (squeeze) {
        await this.gate.arrive(); this.passed = true; this.w.facts.small.asked++; const r = await s.attempt("space.propose", { load_id: id, voyage_id: this.w.small });
        if (r.status === 200) return this.space(id); this.w.facts.small.refused++; if (r.status !== 409 || !/only .* free/.test(r.body.error)) throw new Error(`The full ship answered ${r.status} ${r.body.error}`);
      }
      const page = await s.see("space", { id }), fit = page.rows.filter((x: Row) => x.fits && x.voyage_id !== this.w.small); if (!fit.length) throw new Error(`No ship fits: ${page.rows.map((x: Row) => x.stop.join(", ")).join(" / ")}`); if (!page.stamp) problem(`${this.ref}: the ship comparison has no QA stamp`);
      await s.act("space.propose", { load_id: id, voyage_id: fit[0].voyage_id }); await this.space(id);
    };
    if (route.modes.includes("sea") && this.has("early") && id === this.id) { const [x] = await this.q("select 1 from allocations where load_id=$1 and status<>'released'", [id]); if (!x) await share(false); }
    for (const [i, mode] of route.modes.entries()) {
      const from = this.w.place.get(route.places[i])!, to = this.w.place.get(route.places[i + 1])!; if (mode === "sea") { const [x] = await this.q("select 1 from allocations where load_id=$1 and status<>'released'", [id]); if (!x) await share(this.has("squeeze")); continue; }
      const name = i === 0 && id === this.id && this.has("badPartner") ? "Rustgate Movers" : i === 0 && id === this.id && this.has("newPartner") ? "Newleaf Trucking" : mode === "rail" ? "Graniterail Freight" : this.r.pick(["Ironwood Haulage", "Cedarline Roadways", "Junction Transport", "Swiftwater Carriers"]);
      await s.act("leg.save", { load_id: id, mode, partner_id: this.w.partner.get(name), from_id: from, to_id: to, planned_start: at(day), planned_end: at(day + 2), agreed_cost: Math.round((l.weight_t ?? 20) * (900 + this.r.int(0, 600)) * 100 + this.r.int(1, 99)) / 100, driver_name: "Driver", driver_phone: `+91 00003 ${String(30000 + (id % 9000) * 2 + i)}`, vehicle_no: `QA ${id}-${i + 1}` }); day += 3;
    }
  }
  /** Shared space waits for a senior person, who finds it on the Decisions page. */
  private async space(id: number) {
    const [x] = await this.q("select * from allocations where load_id=$1 and status<>'released' order by id desc limit 1", [id]); if (x.status !== "proposed") return; const boss = this.who("Senior supervisor"), page = await boss.see("decisions"); if (!page.space.some((y: Row) => y.id === x.id)) problem(`${this.ref}: its shared space is not on the Decisions page`); await boss.act("space.decide", { id: x.id, approve: true, why: "Good fit" });
  }
  private async papers(id: number) {
    const p = this.who("Executive"), s = this.who("Supervisor"), page = await p.see("load", { id }), docs = page.docs.filter((d: Row) => d.phase === "dispatch"); let reject = this.has("rejectPaper");
    for (const [i, d] of docs.entries()) {
      if (i === 0) { const r = await p.upload({ load_id: id, kind: d.kind, number: `P-${d.id}`, expires_on: inDays(90) }, { name: "paper.pdf", type: "application/pdf", data: Buffer.from(`%PDF-1.4 practice paper ${d.id}`) }); if (r.status !== 200) throw new Error(`A paper could not be uploaded: ${r.body.error}`); } else await p.act("paper.record", { load_id: id, kind: d.kind, number: `P-${d.id}` });
      if (reject) { reject = false; await s.refused("paper.verify", { id: d.id, ok: false }, 400, /what is wrong/); await s.act("paper.verify", { id: d.id, ok: false, note: "The number does not match" }); await p.act("paper.record", { load_id: id, kind: d.kind, number: `P-${d.id}-B` }); }
      await s.act("paper.verify", { id: d.id, ok: true });
    }
    for (const c of page.checks.filter((c: Row) => c.phase === "dispatch")) await p.act("check.done", { id: c.id, note: "Seen" });
  }
  private async move(id: number, batch: number) {
    const s = this.who("Supervisor"), p = this.who("Executive"); let legs = await this.q("select g.*, p.name partner from legs g left join partners p on p.id=g.partner_id where load_id=$1 and g.status<>'cancelled' order by seq", [id]); if (legs.length !== this.l.route.modes.length) throw new Error(`it has ${legs.length} legs, not ${this.l.route.modes.length}`);
    this.step = "papers"; if (batch === 0) await s.refused("leg.release", { id: legs[0].id }, 409, /Not verified yet/); await this.papers(id);
    if (this.l.flags.has("advance") && batch === 0) {
      this.step = "advance"; const r = await s.attempt("leg.release", { id: legs[0].id }); if (r.status === 200 || !/advance/i.test(r.body.error)) if (!this.l.flags.has("badPartner")) problem(`${this.ref} could leave before its advance was received`);
      const acc = this.who("Accounts"), [i] = await this.q("select * from invoices where load_id=$1 and kind='advance' and status='open'", [this.id]); if (!i) throw new Error("no advance invoice was made"); await acc.act("payment.receive", { invoice_id: i.id, amount: i.total, method: "bank", reference: "Advance" });
    }
    if (legs[0].partner === "Rustgate Movers") { this.step = "changing a partner without insurance"; await s.refused("leg.release", { id: legs[0].id }, 409, /insurance expired/); const g = legs[0]; await s.act("leg.save", { id: g.id, load_id: id, mode: g.mode, partner_id: this.w.partner.get("Ironwood Haulage"), from_id: g.from_id, to_id: g.to_id, planned_start: g.planned_start, planned_end: g.planned_end, driver_phone: g.driver_phone, vehicle_no: g.vehicle_no }); }
    for (const [i, g0] of legs.entries()) {
      this.step = `leg ${i + 1} release`; const first = i === 0, last = i === legs.length - 1; if (first && !last) await s.refused("leg.release", { id: legs[1].id }, 409, /not finished yet/);
      if (g0.partner === "Newleaf Trucking") await this.through(s, "leg.release", { id: g0.id }, "The partner was checked by phone this morning", /background checks/, id); else await s.act("leg.release", { id: g0.id });
      this.step = `leg ${i + 1} tracking`; await this.track(id, g0, first, last, batch, p, s);
      if (this.l.end === "moving" && last) return;
      this.step = `leg ${i + 1} finish`; const checks = await this.q("select id from load_checks where load_id=$1 and phase='delivery' and not done", [id]);
      if (last && checks.length) { const r = await p.attempt("leg.finish", { id: g0.id }); if (r.status !== 428) problem(`${this.ref} was delivered with checks not done`); for (const c of checks) await p.act("check.done", { id: c.id, note: "Read at the door" }); }
      const done = await p.act("leg.finish", { id: g0.id, received_by: last ? "Store keeper" : "", note: last && this.l.flags.has("shortage") ? "Two bags short" : "" }); if (!!done.delivered !== last) throw new Error(`leg ${i + 1} of ${legs.length} finished with delivered=${done.delivered}`);
    }
    legs = await this.q("select status from legs where load_id=$1 and status not in ('done','cancelled')", [id]); if (legs.length) throw new Error("a leg is left over");
  }
  private async track(id: number, g: Row, first: boolean, last: boolean, batch: number, p: Person, s: Person) {
    const to = short(this.l.route.places.at(-1)!); await p.act("track.add", { leg_id: g.id, type: "position", lat: 19 + this.r.next(), lon: 74 + this.r.next(), note: "Moving well" });
    if (batch) return; const alertFor = async (like: string) => (await this.q("select * from alerts where dedupe=$1 and status<>'resolved'", [like]))[0];
    if (first && this.has("delay")) { await p.act("track.add", { leg_id: g.id, type: "delay", eta: at(14), note: "Heavy rain" }); const a = await alertFor(`delay:${g.id}`); if (!a) problem(`${this.ref}: a delay raised no alert`); else { await p.act("alert.take", { id: a.id }); await p.act("alert.resolve", { id: a.id, how: "The vendor has been told" }); } await p.act("vendor.tell", { load_id: id, body: `Hello, your cargo to ${to} is delayed by rain. We will write again when it moves.` }); }
    if (first && g.mode === "road" && this.has("breakdown")) {
      await p.act("track.add", { leg_id: g.id, type: "breakdown", place: short(this.l.route.places[0]), note: "Engine trouble" }); if (!(await alertFor(`breakdown:${g.id}`))) problem(`${this.ref}: a breakdown raised no alert`); const [now] = await this.q("select * from legs where id=$1", [g.id]), other = this.w.partner.get(g.partner_id === this.w.partner.get("Cedarline Roadways") ? "Junction Transport" : "Cedarline Roadways");
      const args = { id: g.id, load_id: id, mode: g.mode, partner_id: other, from_id: g.from_id, to_id: g.to_id, planned_start: now.planned_start, planned_end: now.planned_end, driver_phone: now.driver_phone, vehicle_no: `${now.vehicle_no}R` }; await s.refused("leg.save", args, 428, /reason/); await s.act("leg.save", args, "The first truck broke down"); await p.act("track.add", { leg_id: g.id, type: "departed", note: "Replacement truck has left" });
    }
    if (g.mode === "sea" && this.has("customs")) { await p.act("track.add", { leg_id: g.id, type: "customs_hold", place: "Jebel Ali (Dubai)", note: "A paper is being checked" }); const a = await alertFor(`customs_hold:${g.id}`); if (!a) problem(`${this.ref}: a customs hold raised no alert`); if (this.r.next() < 0.6) await p.act("charge.add", { load_id: id, leg_id: g.id, kind: "Waiting at port", amount: 2500.75, bill_vendor: true, note: "One day" }); await p.act("track.add", { leg_id: g.id, type: "customs_cleared" }); if (await alertFor(`customs_hold:${g.id}`)) problem(`${this.ref}: customs cleared, but the alert is still open`); }
    if (this.has("cold")) { await p.act("track.add", { leg_id: g.id, type: "condition", temperature: -18 }); if (await alertFor(`temp:${g.id}`)) problem(`${this.ref}: a good temperature raised an alert`); await p.act("track.add", { leg_id: g.id, type: "condition", temperature: 11, note: "Cooling unit off" }); const a = await alertFor(`temp:${g.id}`); if (a?.severity !== "critical") problem(`${this.ref}: 11 °C raised no critical alert`); else await s.act("alert.resolve", { id: a.id, how: "The cooling unit was restarted" }); }
    if (first && g.mode !== "sea" && this.has("partnerNews")) {
      const [now] = await this.q("select driver_phone from legs where id=$1", [g.id]), id2 = await arrives(this.w, { channel: "webhook", ext: `qa-driver-${g.id}`, name: "Driver", email: "", phone: now.driver_phone, text: `Truck crossed Nagpur, running fine. Trip ${g.id}`, person: p }); if (!id2) throw new Error("the driver's message is lost");
      const [m] = await this.q("select load_id, leg_id from messages where id=$1", [id2]); if (m.leg_id !== g.id) problem(`${this.ref}: the driver's message was tied to leg ${m.leg_id}, not ${g.id}`); const u = await p.act("track.read", { leg_id: g.id, body: `Truck crossed Nagpur, running fine. Trip ${g.id}`, message_id: id2 }); if (u.type !== "position") problem(`The driver's message was read as ${u.type}`);
    }
    if (last && this.has("silent")) this.w.facts.silent.push({ leg: g.id, load: id, ref: this.ref, hours: this.l.n % 4 === 1 ? 14 : 40, phone: (await this.q("select driver_phone from legs where id=$1", [g.id]))[0].driver_phone, branch: this.branch });
    if (last && this.l.flags.has("damage")) await p.act("track.add", { leg_id: g.id, type: "damage", note: "Two cartons are wet" });
  }

  /* After delivery */
  private async claim(kind: "Damage" | "Shortage") {
    this.step = "claim"; const p = this.who("Executive"), s = this.who("Accounts"), c = await p.act("claim.open", { load_id: this.id, kind, against: kind === "Damage" ? "partner" : "us", amount: 12_000.5, description: `${kind} seen at the door, with photos` }); await p.upload({ load_id: this.id }, { name: "photo.png", type: "image/png", data: Buffer.from("89504e470d0a1a0a", "hex") });
    await p.refused("claim.update", { id: c.id, status: "settled", settled: 1, why: "Agreed" }, 403, /permission/); await s.act("claim.update", { id: c.id, status: "reviewing", why: "Photos received" }); if (this.l.end !== "delivered") { await s.act("claim.update", { id: c.id, status: kind === "Damage" && this.l.n % 3 === 0 ? "rejected" : "settled", settled: 7_500.25, why: "Agreed with everyone" }); await s.refused("claim.update", { id: c.id, status: "rejected", why: "Changed our mind" }, 409, /already closed/); }
  }
  private async proof(id: number) { this.step = "proof of delivery"; const p = this.who("Executive"), r = await p.upload({ load_id: id, kind: "Proof of delivery", number: `POD-${id}` }, { name: "signed.jpg", type: "image/jpeg", data: Buffer.from("ffd8ffe000104a464946", "hex") }); if (r.status !== 200) throw new Error(`The proof of delivery could not be added: ${r.body.error}`); const back = await p.download(`/api/files/${r.body.id}`, "open a file"); if (back.status !== 200 || back.bytes!.length !== 10) problem(`A file came back with ${back.bytes?.length} bytes, not 10`); }
  private async money(close: boolean) {
    const [a, b] = this.r.shuffle(this.w.staff.Accounts), pre = (await this.q("select coalesce(sum(amount),0) s from charges where bill_vendor and (load_id=$1 or load_id in (select id from loads where parent_id=$1))", [this.id]))[0].s;
    const rs = await Promise.all((this.has("twoInvoices") ? [a, b] : [a]).map((p) => p.attempt("invoice.create", { load_id: this.id }))), ok = rs.filter((r) => r.status === 200); if (ok.length !== 1) throw new Error(`${ok.length} invoices were made at the same moment: ${rs.map((r) => r.body.error).join(" / ")}`);
    const [i] = await this.q("select * from invoices where id=$1", [ok[0].body.result.id]), l = await this.load(), [adv] = await this.q("select coalesce(sum(total),0) t from invoices where load_id=$1 and kind='advance' and status<>'cancelled'", [this.id]); if (Math.abs(i.total + adv.t - (l.price + pre) * 1.18) > 0.05) problem(`${this.ref}: the invoice is ${i.total}, but ${((l.price + pre) * 1.18 - adv.t).toFixed(2)} is right`);
    this.step = "payments"; const third = Math.round((i.total / 3) * 100) / 100; await a.act("payment.receive", { invoice_id: i.id, amount: third, method: "bank", reference: "Part 1" }); await b.refused("payment.receive", { invoice_id: i.id, amount: i.total }, 400, /Only .* still owed/); await b.refused("payment.receive", { invoice_id: i.id, amount: -5 }, 422, /above zero/);
    await b.act("payment.receive", { invoice_id: i.id, amount: third, method: "upi", reference: "Part 2" });
    if (this.has("undo")) { const [p] = await this.q("select id from payments where invoice_id=$1 and reference='Part 2'", [i.id]); await a.act("payment.undo", { id: p.id, why: "The transfer bounced" }); await a.act("payment.receive", { invoice_id: i.id, amount: third, reference: "Part 2 again" }); }
    this.step = "partner bills"; const page = await a.see("load", { id: this.id }); let n = 0;
    for (const g of page.legs.filter((g: Row) => g.status === "done")) {
      n++; const over = n === 1 && this.has("billOver"), fight = n === 1 && this.has("billDispute"), billed = Math.round(g.agreed * (over || fight ? 1.2 : 1) * 100) / 100, number = `B-${g.id}`, r = await a.act("bill.record", { leg_id: g.id, number, billed }); await b.refused("bill.record", { leg_id: g.id, number, billed: 10 }, 409, /already been recorded/);
      if (!!r.held !== (over || fight)) problem(`${this.ref}: a bill of ${billed} against ${g.agreed} was ${r.held ? "" : "not "}held`); const ops = this.who("Operations head");
      if (over || fight) { await a.refused("bill.pay", { bill_id: r.id, amount: 1 }, 409, /not been approved/); if (fight) await ops.act("bill.decide", { id: r.id, approve: false, why: "We never agreed to this" }); await ops.act("bill.decide", { id: r.id, approve: true, amount: over ? billed : g.agreed, why: fight ? "The partner accepted the agreed amount" : "Extra waiting was real" }); }
      const due = fight ? g.agreed : billed; if (!close && n % 2 === 0) continue; const half = Math.round(due * 50) / 100; await a.act("bill.pay", { bill_id: r.id, amount: half, reference: "Half" }); if (!close) continue;
      const two = await Promise.all([a, b].map((p) => p.attempt("bill.pay", { bill_id: r.id, amount: Math.round((due - half) * 100) / 100, reference: "Rest" }))); if (two.filter((x) => x.status === 200).length !== 1) throw new Error(`the rest of bill ${number} was paid ${two.filter((x) => x.status === 200).length} times`);
    }
    if (this.has("lateCharge")) { this.step = "late charge"; await a.act("charge.add", { load_id: this.id, kind: "Storage", amount: 1999.99, bill_vendor: true, note: "Found later" }); const x = await b.act("charge.invoice", { load_id: this.id }); if (close) { const [y] = await this.q("select total from invoices where id=$1", [x.id]); await b.act("payment.receive", { invoice_id: x.id, amount: y.total }); } }
    if (!close) return; this.step = "closing"; const s = this.who("Supervisor"); await s.refused("load.close", { id: this.id }, 428, /Still open/);
    // Two clerks record the last payment at the same moment. The money may be counted once.
    const [now] = await this.q("select total-paid rest from invoices where id=$1", [i.id]), two = await Promise.all([a, b].map((p) => p.attempt("payment.receive", { invoice_id: i.id, amount: now.rest, reference: "Last part" }))); if (two.filter((x) => x.status === 200).length !== 1) throw new Error(`the last payment was counted ${two.filter((x) => x.status === 200).length} times`); await s.act("load.close", { id: this.id });
  }
}

/* ---------------------------------- Everything else that happens in a day ---------------------------------- */
/** Partners who stop answering. Waiting two days is not possible here, so the time of their last news is moved back in the database. Everything after that is the app's own work. */
export async function silence(w: World, until: number) {
  const seen = new Set<number>(), done: Row[] = [], late: Row[] = []; w.facts.silence = { quiet: 0, asked: 0, alerts: 0, answered: 0, seconds: 0 }; const f = w.facts.silence, t0 = Date.now();
  for (;;) {
    for (const x of w.facts.silent as Row[]) if (!seen.has(x.leg)) { seen.add(x.leg); f.quiet++; late.push(x); await w.db.query("update legs set last_update_at=now()-make_interval(hours=>$2), actual_start=now()-make_interval(hours=>$2) where id=$1", [x.leg, x.hours + (await one(w, "select update_every_hours h from legs where id=$1", [x.leg])).h - 12]); }
    if (late.length) await w.staff["Operations head"][1].see("monitor");
    for (const x of late.filter((y) => !done.includes(y))) {
      const [a] = await q(w, "select * from alerts where dedupe=$1", [`silent:${x.leg}`]), asked = await q(w, "select id from messages where leg_id=$1 and purpose='ask_update'", [x.leg]); if (asked.length > 1) problem(`${x.ref}: the silent partner was asked ${asked.length} times`); if (!asked.length || (x.hours > 18 && !a)) continue;
      done.push(x); f.asked++; if (x.hours <= 18) { if (a) problem(`${x.ref}: a person was alerted before the partner had time to answer`); continue; } f.alerts++;
      if (x.phone) { const p = w.staff.Executive.find((y) => y.branch === x.branch)!, text = `Sorry for late reply. Truck running, near Nagpur now. Trip ${x.leg}`, id = await arrives(w, { channel: "webhook", ext: `qa-silent-${x.leg}`, name: "Driver", email: "", phone: x.phone, text, person: p }); await p.act("track.read", { leg_id: x.leg, body: text, message_id: id }); const [b] = await q(w, "select status from alerts where id=$1", [a.id]); if (b.status !== "resolved") problem(`${x.ref}: the partner answered, but the alert stayed open`); f.answered++; }
    }
    f.seconds = Math.round((Date.now() - t0) / 1000); if (w.facts.loadsDone && done.length === late.length && seen.size === w.facts.silent.length) return; if (Date.now() > until) { problem(`${late.length - done.length} silent partners were not noticed in time`); return; } await sleep(1500);
  }
}
/** The administrators change things while everybody is working. */
export async function adminDay(w: World) {
  const [a, b] = w.staff.Administrator, sup = w.staff.Supervisor[5], { seed } = w; await a.act("rule.save", { key: "min_margin", mode: "approval", params: { percent: 9 } }); await a.refused("rule.save", { key: "legal_papers", mode: "off" }, 403, /fixed by law/); await b.act("rule.save", { key: "late_leg", mode: "warn", params: { hours: 10 } });
  const persona = await a.act("persona.save", { name: "Night desk", description: "Answers messages at night", permissions: ["inbox.view", "inbox.work"], home: "inbox" }), start = secretFor(seed, "night"), n = new Person("Night helper", "night@company.example.com", "Executive", 1, seed); n.id = (await a.act("user.save", { name: n.name, email: n.email, branch_id: w.facts.branch[1], persona_ids: [persona.id], password: start })).id; await n.signIn(start); await n.act("password.change", { current: start, next: secretFor(seed, "night2") });
  const no = await n.view("loads"); if (no.status !== 403) problem(`The night desk could open the load board: ${no.status}`); await a.act("persona.save", { id: persona.id, name: "Night desk", description: "Answers messages at night", permissions: ["inbox.view", "inbox.work", "load.view"], home: "inbox" }); await n.see("loads"); await a.refused("persona.remove", { id: persona.id }, 409, /has this persona/);
  // Someone leaves the company in the middle of the day. Their open session must stop at once.
  await b.act("user.save", { id: n.id, name: n.name, email: n.email, branch_id: w.facts.branch[1], persona_ids: [persona.id], active: false }); const out = await n.view("inbox"); if (out.status !== 401) problem(`A person who was switched off could still work: ${out.status}`); await n.signIn(secretFor(seed, "night2")).then(() => problem("A person who was switched off could sign in"), () => {});
  await b.act("settings.save", { fx: { USD: 89, EUR: 102, GBP: 118, AED: 24, SGD: 68 } }); await a.act("target.save", { year: new Date().getFullYear(), quarter: 3, revenue: 50_000_000, margin_pct: 14 }); await a.act("rule.save", { key: "company_papers", mode: "warn" }); await a.act("rule.save", { key: "company_papers", mode: "approval" });
  await sup.refused("rate.save", { partner_id: 1 }, 403, /permission/); const key = await b.act("key.create", { name: "Old phone system" }); await b.act("key.stop", { id: key.id }); const bad = await call("message in with a stopped key", "/api/intake/message", json({ text: "Hello" }, { authorization: `Bearer ${key.key}` })); if (bad.status !== 401) problem(`A stopped key still works: ${bad.status}`); const forged = await call("message in with a false signature", "/api/intake/whatsapp", { method: "POST", body: "{}", headers: { "x-hub-signature-256": "sha256=00" } }); if (forged.status !== 401) problem(`A forged WhatsApp message was accepted: ${forged.status}`);
  for (const path of ["/api/view/loads", "/api/export/loads", "/api/files/1"]) { const r = await call("without signing in", path); if (r.status !== 401) problem(`${path} answered ${r.status} without signing in`); }
  const evil = await call("from another website", "/api/cmd/note.add", { method: "POST", body: "{}", cookie: a.cookie, headers: { "sec-fetch-site": "cross-site" } }); if (evil.status !== 403) problem(`Another website could send a command: ${evil.status}`);
}
export async function handovers(w: World) {
  await Promise.all(Array.from({ length: 24 }, async (_, i) => {
    const p = w.staff.Executive[i], next = w.staff.Executive[i + 28]; await sleep(i * 400); const h = await p.act("handover.write", { to_user_id: next.id, note: `Please call the vendor first. Note ${i}` }), day = await next.see("day"); if (!day.handovers.some((x: Row) => x.id === h.id)) problem(`${next.name} does not see the handover`);
    await w.staff.Executive[(i + 50) % 104].refused("handover.read", { id: h.id }, 403, /someone else/); await next.act("handover.read", { id: h.id });
  }));
}
export const QUESTIONS: [Role, string][] = [["Chief executive", "How much do vendors owe us?"], ["Chief executive", "How is our revenue this year?"], ["Vice president", "Which loads are late?"], ["Operations head", "Which ships have free space?"], ["Operations head", "How are our partners doing?"], ["Supervisor", "What is moving now?"], ["Senior supervisor", "How much is overdue?"], ["Accounts", "Which invoices are unpaid?"], ["Executive", "What is our profit this year?"], ["Executive", "How much do vendors owe us?"], ["Executive", "Which loads go to Jaipur?"], ["Executive", "Which ships have space?"], ["Supervisor", "What is our profit margin?"], ["Chief executive", "Tell me a joke"]];
export async function questions(w: World) {
  await Promise.all(Array.from({ length: 3 * QUESTIONS.length }, async (_, i) => { const [role, text] = QUESTIONS[i % QUESTIONS.length], p = w.staff[role][(i * 5) % w.staff[role].length]; await sleep(3000 + i * 900); const r = await p.act("ask", { question: text }); if (!r.stamp || r.stamp.qa === "held" || !r.answer.text) problem(`An answer to "${text}" has no QA pass`); if (p.blind && /\b(profit|margin)\b[^.]{0,40}\d/i.test(JSON.stringify(r.answer))) problem(`${role} was told about profit: ${r.answer.text}`); }));
  await w.staff.Administrator[0].refused("ask", { question: "Who is the best vendor?" }, 403, /permission/);
}
/** While others work, everybody keeps opening the pages they use. */
const PAGES: Record<Role, [string, string, Record<string, string>?][]> = {
  Executive: [["/day", "day"], ["/inbox", "inbox"], ["/inbox", "inbox", { tab: "mine" }], ["/enquiries", "enquiries"], ["/loads", "loads"], ["/monitor", "monitor"], ["/vendors", "vendors"], ["/handover", "handover"]], Supervisor: [["/loads", "loads"], ["/loads", "loads", { trouble: "1" }], ["/inbox", "inbox", { tab: "late" }], ["/decisions", "decisions"], ["/monitor", "monitor"], ["/ships", "voyages"], ["/partners", "partners"], ["/agents", "agents"]],
  "Senior supervisor": [["/decisions", "decisions"], ["/loads", "loads"], ["/ships", "voyages"], ["/money", "money"], ["/monitor", "alerts"]], "Operations head": [["/monitor", "monitor"], ["/loads", "loads"], ["/rates", "rates"], ["/history", "history"], ["/company", "company"], ["/decisions", "decisions"]],
  "Vice president": [["/company", "company"], ["/company", "company", { period: "quarter" }], ["/company/loads", "company.loads"], ["/money", "money"], ["/monitor", "monitor"], ["/company", "company.behind", { what: "attention" }]], "Chief executive": [["/company", "company"], ["/company", "company", { period: "month" }], ["/company", "company.summary"], ["/company", "company.behind", { what: "ahead" }], ["/company", "company.behind", { what: "demand" }], ["/company/loads", "company.loads"], ["/monitor", "monitor"]],
  Accounts: [["/money", "money"], ["/vendors", "vendors"], ["/loads", "loads", { stage: "delivered" }]], Administrator: [["/admin", "admin"], ["/history", "history", { kind: "admin" }], ["/loads", "loads"]] };
export async function browsing(w: World) {
  await Promise.all(Object.values(w.staff).flat().map(async (p) => {
    const r = dice(`${w.seed}:browse:${p.email}`), top = ["Chief executive", "Vice president"].includes(p.role); await sleep(r.next() * 5000);
    while (!w.stop) { const [path, view, params] = r.pick(PAGES[p.role]); try { if (r.next() < 0.3) await p.page(path); await p.see("counts"); const d = await p.see(view, params); if (view === "loads" && d.rows?.length && r.next() < 0.4) await p.view("load", { id: r.pick(d.rows as Row[]).id }); if (r.next() < 0.1) await p.view("search", { q: r.pick(["steel", "LD-10", "Jaipur", "Shipper number 1"]) }); } catch (e: any) { problem(e.message); } for (let t = (top ? 700 : 4000) + r.next() * (top ? 800 : 5000); t > 0 && !w.stop; t -= 250) await sleep(Math.min(250, t)); }
  }));
}
/** Downloads during the day. Each file must open and have rows. */
export async function downloads(w: World) {
  for (let i = 0; i < 3 && !w.stop; i++) for (const kind of ["loads", "enquiries", "invoices", "bills", "rates", "vendors", "partners", "company", "history"]) { const p = w.staff["Operations head"][(i + kind.length) % 6], r = await p.download(`/api/export/${kind}`, `Excel out ${kind}`); if (r.status !== 200) { problem(`The ${kind} download gave ${r.status}: ${r.body.error}`); continue; } await sheet(r.bytes!); await sleep(600); }
  const e = w.staff.Executive[3], r = await e.download("/api/export/loads", "Excel out loads"); if (r.status !== 403) problem(`An executive could download loads: ${r.status}`);
}
