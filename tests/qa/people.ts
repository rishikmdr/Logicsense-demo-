import { createHash } from "node:crypto";
import { BASE } from "./stack";

export type Row = Record<string, any>;
/** The same seed always gives the same people, loads, choices and pauses. Only which request reaches the server first is left to chance. */
export function dice(seed: number | string) {
  let s = createHash("sha256").update(String(seed)).digest().readUInt32LE(0);
  const next = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)), pick: <T,>(a: readonly T[]): T => a[Math.floor(next() * a.length)], shuffle: <T,>(a: readonly T[]): T[] => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; } };
}
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ---------------------------------- What the whole run remembers ---------------------------------- */
export const times = new Map<string, number[]>();
export const problems: string[] = [];
export const refusals = new Map<string, { n: number; message: string }>();
export const totals = { requests: 0, views: 0, pages: 0, commands: 0, done: 0, asked: 0, refused: 0, files: 0, server_errors: 0 };
/** Every change the server said yes to, by person and by what should be in the history for it. */
export const expected = new Map<string, number>();
export const expectHistory = (user: number, action: string, n = 1) => { const k = `${user}|${action}`; expected.set(k, (expected.get(k) ?? 0) + n); };
/** What people without the profit permission were sent: any hidden field, every load reference, and every amount with paise. */
export const leaks: string[] = [];
export const seenRefs = new Map<number, Map<string, string>>();
export const seenAmounts = new Map<string, string>();
export const problem = (t: string) => { if (problems.length < 400) problems.push(t); };

const LOG: Record<string, string[]> = {
  "message.add": ["message.added"], "message.assign": ["message.assigned"], "message.set_aside": ["message.set_aside"], "message.reply": ["message.answered"], "enquiry.create": ["enquiry.created", "load.created"], "enquiry.update": ["enquiry.updated"], "enquiry.ask": ["enquiry.asked"],
  "load.join": ["load.joined", "load.joined"], "load.separate": ["load.separated", "load.created"], "load.confirm_quantity": ["load.quantity"], "load.ask_quantity": ["load.asked_quantity"], "load.update": ["load.updated"], "load.assign": ["load.assigned"], "load.split": ["load.split"], "load.close": ["load.closed"], "load.prefer_vendor": ["load.preferred"],
  "quote.create": ["quote.created"], "quote.send": ["quote.sent"], "quote.response": ["quote.answered"], "booking.create": ["booking.created"], "space.propose": ["space.proposed"], "space.decide": ["space.decided"], "space.release": ["space.released"], "voyage.save": ["voyage.saved"], "leg.remove": ["leg.removed"], "leg.release": ["leg.released"],
  "track.add": ["track.update"], "track.read": ["track.read"], "vendor.tell": ["vendor.told"], "alert.take": ["alert.taken"], "alert.resolve": ["alert.resolved"], "alert.raise": ["alert.raised"], "paper.record": ["paper.received"], "check.done": ["check.done"],
  "invoice.create": ["invoice.created"], "invoice.cancel": ["invoice.cancelled"], "payment.receive": ["payment.received"], "payment.undo": ["payment.undone"], "bill.record": ["bill.recorded"], "bill.pay": ["bill.paid"], "charge.add": ["charge.added"], "charge.invoice": ["invoice.created"], "claim.open": ["claim.opened"],
  "partner.save": ["partner.saved"], "partner.paper": ["partner.paper"], "vendor.save": ["vendor.saved"], "user.save": ["user.saved"], "persona.save": ["persona.saved"], "persona.remove": ["persona.removed"], "rule.save": ["rule.changed"], "settings.save": ["settings.saved"], "target.save": ["target.saved"], "branch.save": ["branch.saved"], "place.save": ["place.saved"], "cargo.save": ["cargo.saved"], "rate.save": ["rate.saved"], "surcharge.save": ["surcharge.saved"],
  "key.create": ["key.created"], "key.stop": ["key.stopped"], "handover.write": ["handover.written"], "password.change": ["password.changed"],
};
/** What must be in the history once this has been done. */
export function shouldLog(name: string, args: Row, result: Row | null): string[] {
  if (name === "match.decide") return args.decision === "pass_up" ? ["match.passed_up"] : args.decision === "different" ? ["match.different"] : ["load.joined", "load.joined"];
  if (name === "paper.verify") return [args.ok ? "paper.verified" : "paper.rejected"]; if (name === "bill.decide") return [args.approve ? "bill.approved" : "bill.disputed"]; if (name === "claim.update") return [`claim.${args.status}`]; if (name === "load.end") return [`load.${args.as}`];
  if (name === "leg.save") return [args.id ? "leg.updated" : "leg.planned"]; if (name === "leg.finish") return [result?.delivered ? "load.delivered" : "leg.finished"];
  return LOG[name] ?? [];
}

/* ---------------------------------- One request ---------------------------------- */
export interface Reply { status: number; body: any; text: string; headers: Headers; bytes?: Buffer }
const HIDDEN = new Set(["cost", "cost_inr", "profit", "margin", "margin_pct", "agreed_cost", "saving", "saving_inr", "cost_per_t", "min_cost", "min_margin", "target_margin", "base", "extras", "all_cost"]), BILLS = new Set(["agreed", "billed", "approved"]);
const TECHNICAL = /\b(undefined|NaN|null|TypeError|SyntaxError|constraint|relation|column|violates|duplicate key|ECONN|zod|stack|\[object)\b|invalid_type|at .+\.[jt]s:\d+/;
export async function call(what: string, path: string, init: RequestInit & { cookie?: string } = {}): Promise<Reply> {
  const { cookie, ...rest } = init, headers = new Headers(rest.headers); headers.set("origin", BASE); if (cookie) headers.set("cookie", cookie);
  const t = performance.now(); let r: Response, bytes: Buffer;
  try { r = await fetch(BASE + path, { ...rest, headers, redirect: "manual", signal: AbortSignal.timeout(60_000) }); bytes = Buffer.from(await r.arrayBuffer()); }
  catch (e: any) { totals.server_errors++; problem(`No answer from ${what}: ${e?.cause?.code ?? e?.message}`); return { status: 0, body: {}, text: "", headers: new Headers() }; }
  const ms = performance.now() - t; totals.requests++; (times.get(what) ?? times.set(what, []).get(what)!).push(ms);
  const type = r.headers.get("content-type") ?? "", text = /json|text/.test(type) ? bytes.toString("utf8") : ""; let body: any = {}; if (type.includes("json")) try { body = JSON.parse(text); } catch { problem(`${what} sent JSON that can't be read`); }
  if (r.status >= 500) { totals.server_errors++; problem(`HTTP ${r.status} from ${what}: ${String(body.error ?? text).slice(0, 160)}`); }
  else if (r.status >= 400) {
    totals.refused++; const m = String(body.error ?? ""), k = `${r.status} ${what}: ${m.replace(/[A-Z]{2,3}-\d+(-\d+)?|₹?[\d][\d,.]*/g, "…").slice(0, 110)}`; refusals.set(k, { n: (refusals.get(k)?.n ?? 0) + 1, message: m });
    if (m.length < 12 || !/[.?!]$/.test(m.trim()) || TECHNICAL.test(m)) problem(`Unclear refusal from ${what} (${r.status}): "${m}"`);
  }
  return { status: r.status, body, text, headers: r.headers, bytes };
}

/* ---------------------------------- One person ---------------------------------- */
export type Role = "Executive" | "Supervisor" | "Senior supervisor" | "Operations head" | "Vice president" | "Chief executive" | "Accounts" | "Administrator";
export class Refused extends Error { constructor(public reply: Reply, message: string) { super(message); } }
export class Person {
  id = 0; cookie = ""; password = ""; private line: Promise<unknown> = Promise.resolve(); private rnd; did = 0;
  constructor(public name: string, public email: string, public role: Role, public branch: number, seed: number | string) { this.rnd = dice(`${seed}:${email}`); }
  get blind() { return !["Operations head", "Vice president", "Chief executive", "Administrator"].includes(this.role); }
  /** A person does one thing at a time, with a short pause for thought before each. */
  private turn<T>(work: () => Promise<T>, think = 60): Promise<T> { const next = this.line.then(async () => { await sleep(this.rnd.next() * think * 2); this.did++; return work(); }); this.line = next.catch(() => {}); return next; }
  /** Looks at everything this person was sent for things they must not see. */
  private inspect(what: string, r: Reply) {
    if (!this.blind || !this.id) return; const bills = this.role === "Accounts"; let found = 0;
    const walk = (v: unknown, at: string): void => { if (Array.isArray(v)) { for (const x of v) walk(x, at); } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if ((HIDDEN.has(k) || (!bills && BILLS.has(k))) && x != null && typeof x !== "boolean" && !(Array.isArray(x) && !x.length) && found++ < 2) leaks.push(`${this.role} was sent "${k}" by ${what} (${at || "top"})`); walk(x, at ? `${at}.${k}` : k); } };
    if (r.status === 200) walk(r.body, "");
    if (this.role !== "Executive") return;
    const mine = seenRefs.get(this.id) ?? seenRefs.set(this.id, new Map()).get(this.id)!; const refs = (v: unknown, at: string): void => { if (typeof v === "string") { for (const m of v.matchAll(/\bLD-\d+(?:-\d+)?/g)) if (!mine.has(m[0])) mine.set(m[0], `${what}, ${at || "text"}`); } else if (Array.isArray(v)) { for (const x of v) refs(x, at); } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) refs(x, at ? `${at}.${k}` : k); };
    refs(r.body && typeof r.body === "object" ? r.body : r.text, "");
    for (const m of r.text.matchAll(/\d[\d,]*\.\d{1,2}\b/g)) { const k = String(Number(m[0].replaceAll(",", ""))); if (!seenAmounts.has(k)) seenAmounts.set(k, `${what} to ${this.name}`); }
  }
  private async go(what: string, path: string, init: RequestInit = {}) { const r = await call(what, path, { ...init, cookie: this.cookie }); this.inspect(what, r); return r; }
  async signIn(password: string) {
    const r = await call("sign in", "/api/auth", { method: "POST", body: JSON.stringify({ email: this.email, password }) }); const c = r.headers.getSetCookie?.().find((x) => x.startsWith("logisense_session="));
    if (r.status !== 200 || !c) throw new Error(`${this.name} could not sign in: ${r.body.error}`); this.cookie = c.split(";")[0]; this.password = password; return r;
  }
  view(name: string, params: Record<string, string | number> = {}) { return this.turn(async () => { totals.views++; const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString(); return this.go(`view ${name}`, `/api/view/${name}${q ? `?${q}` : ""}`); }); }
  async see(name: string, params: Record<string, string | number> = {}): Promise<any> { const r = await this.view(name, params); if (r.status !== 200) throw new Refused(r, `${this.role} could not open ${name}: ${r.status} ${r.body.error}`); return r.body; }
  page(path: string) { return this.turn(async () => { totals.pages++; const r = await this.go(`page ${path.replace(/\d+/g, "[id]").replace(/\?.*/, "")}`, path); if (r.status !== 200) problem(`Page ${path} gave ${r.status} to ${this.role}`); return r; }); }
  /** Try something and take whatever answer comes back. */
  attempt(name: string, args: Row = {}, reason = ""): Promise<Reply> { return this.turn(async () => { totals.commands++; const r = await this.go(`do ${name}`, `/api/cmd/${name}`, { method: "POST", body: JSON.stringify({ args, reason }) }); this.count(name, args, r); return r; }); }
  private count(name: string, args: Row, r: Reply) {
    if (r.status !== 200) return; if (r.body.approval) { totals.asked++; if (!/already waiting/.test(r.body.message)) expectHistory(this.id, "approval.asked"); return; }
    totals.done++; for (const a of shouldLog(name, args, r.body.result)) expectHistory(this.id, a);
  }
  /** Do something that must work. */
  async act(name: string, args: Row = {}, reason = ""): Promise<any> { const r = await this.attempt(name, args, reason); if (r.status !== 200) throw new Refused(r, `${this.role} could not do ${name}: ${r.status} ${r.body.error}`); if (r.body.approval) throw new Refused(r, `${name} unexpectedly needed approval: ${r.body.message}`); return r.body.result; }
  /** Do something the app must refuse, with these words. */
  async refused(name: string, args: Row, status: number, words: RegExp, reason = ""): Promise<Reply> { const r = await this.attempt(name, args, reason); if (r.status !== status || !words.test(r.body.error ?? "")) problem(`${name} by ${this.role} should have been refused with ${status} ${words}, but gave ${r.status}: ${r.body.error ?? JSON.stringify(r.body).slice(0, 160)}`); return r; }
  decide(approval: number, note: string) { return this.turn(async () => { totals.commands++; return this.go("approve", `/api/approve/${approval}`, { method: "POST", body: JSON.stringify({ note }) }); }); }
  upload(fields: Record<string, string | number>, file: { name: string; type: string; data: Buffer }) { return this.turn(async () => { totals.files++; const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, String(v)); f.set("file", new File([new Uint8Array(file.data)], file.name, { type: file.type })); const r = await this.go("add a file", "/api/files", { method: "POST", body: f }); if (r.status === 200 && fields.load_id && fields.kind) expectHistory(this.id, "paper.received"); return r; }); }
  download(path: string, what = path) { return this.turn(() => this.go(what, path)); }
  importFile(kind: string, data: Buffer, save: boolean) { return this.turn(async () => { const f = new FormData(); f.set("file", new File([new Uint8Array(data)], `${kind}.xlsx`)); if (save) f.set("save", "1"); return this.go(`Excel in ${kind}`, `/api/import/${kind}`, { method: "POST", body: f }); }); }
}
