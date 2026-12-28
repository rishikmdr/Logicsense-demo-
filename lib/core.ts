import { z } from "zod";
import { query, tx, type Q, type Row } from "./db";
import { PERMISSION_LABEL } from "./permissions";
import { r2 } from "./work/formula";
export { r2 };

export interface User { id: number; name: string; email: string; branch_id: number | null; branch: string | null; personas: string[]; permissions: string[]; home: string; must_change_password: boolean }

/** An error whose message is written for the person using the app. */
export class Problem extends Error {
  constructor(message: string, public status = 400, public extra: Row = {}) { super(message); }
}
export interface Breach { key: string; name: string; detail: string; mode: string; override: string }
class ApprovalNeeded extends Error { constructor(public breaches: Breach[], public loadId: number | null) { super("approval"); } }

export interface RuleRow { key: string; name: string; description: string; area: string; mode: "off" | "warn" | "approval" | "stop"; params: Record<string, number>; override_permission: string; fixed: boolean }

export class Ctx {
  warnings: string[] = [];
  private breaches: Breach[] = [];
  private rules?: Map<string, RuleRow>;
  constructor(public q: Q, public user: User, public reason = "", public approved: string[] = []) {}
  can(p: string) { return this.user.permissions.includes(p); }
  need(p: string) { if (!this.can(p)) throw new Problem(`You don't have permission to do this. It needs "${PERMISSION_LABEL[p] ?? p}".`, 403); }
  async one<T extends Row = Row>(sql: string, params?: unknown[], missing = "That record no longer exists."): Promise<T> {
    const r = await this.q<T>(sql, params);
    if (!r[0]) throw new Problem(missing, 404);
    return r[0];
  }
  async rule(key: string): Promise<RuleRow> {
    this.rules ??= new Map((await this.q<RuleRow>("select * from rules")).map((r) => [r.key, r]));
    const r = this.rules.get(key);
    if (!r) throw new Error(`Unknown rule ${key}`);
    return r;
  }
  /** Note that a rule is broken. Nothing happens until enforce(), so a person hears about every problem at once. */
  async check(key: string, broken: boolean, detail: string) {
    if (!broken) return;
    const r = await this.rule(key);
    if (r.mode === "off") return;
    if (r.mode === "warn") { this.warnings.push(detail); return; }
    this.breaches.push({ key, name: r.name, detail, mode: r.mode, override: r.override_permission });
  }
  /** Stops, asks for approval, or lets a permitted person continue with a recorded reason. */
  async enforce(loadId: number | null) {
    const stops = this.breaches.filter((b) => b.mode === "stop");
    if (stops.length) throw new Problem(stops.map((b) => b.detail).join(" "), 409, { stopped: stops.map((b) => b.name) });
    const open = this.breaches.filter((b) => !this.approved.includes(b.key));
    if (!open.length) { this.breaches = []; return; }
    if (!this.reason.trim()) {
      const mine = open.every((b) => this.can(b.override));
      throw new Problem(open.map((b) => b.detail).join(" "), 428, { needsReason: true, canOverride: mine, breaches: open.map((b) => ({ name: b.name, detail: b.detail })) });
    }
    const blocked = open.filter((b) => !this.can(b.override));
    if (blocked.length) throw new ApprovalNeeded(blocked, loadId);
    for (const b of open) await this.log("rule.override", "rule", null, `Went past "${b.name}": ${b.detail}`, { loadId, reason: this.reason });
    this.breaches = [];
  }
  async log(action: string, entity: string, entityId: number | null, summary: string, o: { loadId?: number | null; reason?: string; data?: Row } = {}) {
    await this.q("insert into history(user_id, actor, action, entity, entity_id, load_id, summary, reason, data) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [this.user.id || null, this.user.name, action, entity, entityId, o.loadId ?? null, summary, o.reason ?? "", JSON.stringify(o.data ?? {})]);
  }
  async ref(kind: "enquiry" | "load" | "quote" | "invoice" | "booking" | "claim" | "credit") {
    const prefix = { enquiry: "EN", load: "LD", quote: "QT", invoice: "INV", booking: "BK", claim: "CL", credit: "CN" }[kind];
    const [{ n }] = await this.q(`select nextval('ref_${kind}') n`);
    return `${prefix}-${n}`;
  }
  /** Fetch a load this person may see, optionally locking it so two people cannot change it at once. */
  async load(id: number, lock = false): Promise<Row> {
    const [l] = await this.q(`select * from loads where id=$1${lock ? " for update" : ""}`, [id]);
    if (!l || !canSeeLoad(this.user, l)) throw new Problem("That load doesn't exist, or it belongs to another branch.", 404);
    return l;
  }
  /** Fetch a message this person may see. Messages follow the same branch rule as the inbox. */
  async message(id: number, lock = false): Promise<Row> {
    const [m] = await this.q(`select * from messages where id=$1 and direction='in'${lock ? " for update" : ""}`, [id]);
    if (!m || !canSeeMessage(this.user, m)) throw new Problem("That message doesn't exist, or it belongs to another branch.", 404);
    return m;
  }
  async setting<T>(key: string, fallback: T): Promise<T> {
    const [r] = await this.q("select value from settings where key=$1", [key]);
    return r ? (r.value as T) : fallback;
  }
}
export const canSeeLoad = (u: User, l: Row) => u.permissions.includes("load.view_all") || (u.permissions.includes("load.view") && (l.branch_id === u.branch_id || l.owner_id === u.id));
export const canSeeMessage = (u: User, m: Row) => u.permissions.includes("load.view_all") || !m.branch_id || m.branch_id === u.branch_id || m.owner_id === u.id;
/** SQL for "loads this person may see". `n` is the next free parameter number. */
export function loadScope(u: User, alias: string, n: number): { sql: string; params: unknown[] } {
  if (u.permissions.includes("load.view_all")) return { sql: "true", params: [] };
  if (!u.permissions.includes("load.view")) return { sql: "false", params: [] };
  return { sql: `(${alias}.branch_id=$${n} or ${alias}.owner_id=$${n + 1})`, params: [u.branch_id, u.id] };
}

export interface Command<S extends z.ZodType = z.ZodType, P = any> {
  name: string; permission: string | string[] | null; schema: S; title: string;
  /** Slow work such as asking Claude or sending a message, done before the database transaction starts. */
  prepare?: (args: z.infer<S>, user: User) => Promise<P>;
  run: (c: Ctx, args: z.infer<S>, prepared: P) => Promise<unknown>;
  /** Runs after the transaction has been saved, for sending messages out. */
  after?: (result: any, user: User) => Promise<void>;
}
const commands = new Map<string, Command>();
export function command<S extends z.ZodType, P = undefined>(def: Command<S, P>) {
  if (commands.has(def.name) && process.env.NODE_ENV !== "development") throw new Error(`Duplicate command ${def.name}`);
  commands.set(def.name, def as any);
}
export const listCommands = () => [...commands.values()];

/** What is wrong with a detail, in words a person can act on. Words written next to a field itself always win over these. */
const plainError = (i: any): string => {
  const min = i.minimum, max = i.maximum, one = (n: number) => `${n} ${n === 1 ? "character" : "characters"}`;
  switch (i.code) {
    case "invalid_type": return i.input == null || i.input === "" ? "This is missing." : i.expected === "number" || i.expected === "int" ? "Enter a number." : i.expected === "date" ? "Enter a date." : "This can't be used here.";
    case "too_small": return i.origin === "string" ? (min <= 1 ? "This is missing." : `Use at least ${one(min)}.`) : i.origin === "array" ? `Choose at least ${min}.` : i.inclusive === false ? `Enter a number above ${min}.` : `Enter ${min} or more.`;
    case "too_big": return i.origin === "string" ? `Use at most ${one(max)}.` : i.origin === "array" ? `Use at most ${max}.` : `Enter ${max} or less.`;
    case "invalid_value": return i.input == null || i.input === "" ? "Choose one." : `Choose one of: ${(i.values ?? []).join(", ")}.`;
    case "invalid_format": return i.format === "email" ? "Use a full email address." : i.format === "datetime" || i.format === "date" ? "Enter a date." : "This is not written the right way.";
    default: return "This can't be used here.";
  }
};
function plainIssue(e: z.ZodError, labels: Record<string, string> = {}) {
  const i = e.issues[0];
  const field = i.path.filter((p) => typeof p === "string").at(-1);
  const label = field && Object.hasOwn(labels, field) ? labels[String(field)] : field ? String(field).replace(/_id$/, "").replaceAll("_", " ") : "";
  // People choose a vendor or a load from a list. They never see its number.
  const message = /(^|_)ids?$/.test(String(field ?? "")) && i.message.startsWith("Enter ") ? "Choose one." : i.message;
  return label ? `Check "${label}": ${message}` : message;
}

/** Check details without saving anything, for the import preview. `labels` are the words the person sees for each field, such as the headings of their file. */
export function check(name: string, raw: unknown, labels?: Record<string, string>) { const p = commands.get(name)!.schema.safeParse(raw, { error: plainError }); if (!p.success) throw new Problem(plainIssue(p.error, labels), 422); }
export async function execute(name: string, raw: unknown, user: User, reason = "", approved: string[] = []): Promise<Row> {
  const cmd = commands.get(name);
  if (!cmd) throw new Problem("That action doesn't exist.", 404);
  if (user.must_change_password && name !== "password.change") throw new Problem("Choose a new password first.", 403, { mustChange: true });
  if (cmd.permission) {
    const any = Array.isArray(cmd.permission) ? cmd.permission : [cmd.permission];
    if (!any.some((p) => user.permissions.includes(p))) throw new Problem(`You don't have permission to do this. It needs "${PERMISSION_LABEL[any[0]] ?? any[0]}".`, 403);
  }
  const parsed = cmd.schema.safeParse(raw ?? {}, { error: plainError });
  if (!parsed.success) throw new Problem(plainIssue(parsed.error), 422);
  const args = parsed.data;
  const prepared = cmd.prepare ? await cmd.prepare(args, user) : undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      const { result, warnings } = await tx(async (q) => {
        const c = new Ctx(q, user, reason, approved);
        const result = await cmd.run(c, args, prepared);
        return { result, warnings: c.warnings };
      });
      if (cmd.after) await cmd.after(result, user).catch((e) => console.error(JSON.stringify({ level: "error", at: `after.${name}`, message: String(e?.message ?? e) })));
      return { ok: true, result: result ?? null, warnings };
    } catch (e: any) {
      if (e instanceof ApprovalNeeded) {
        const b = e.breaches;
        // Asking twice for the same thing keeps one request, so nobody approves it twice.
        const [asked] = await query("select id from approvals where status='waiting' and requested_by=$1 and command=$2 and args=$3::jsonb and approved_rules=$4::jsonb", [user.id, name, JSON.stringify(args), JSON.stringify(approved)]);
        if (asked) return { ok: true, approval: asked.id, message: "This is already waiting for approval." };
        const [row] = await query(
          `insert into approvals(rule_key, command, args, approved_rules, title, detail, reason, load_id, requested_by, needs_permission) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
          [b.map((x) => x.key).join(","), name, JSON.stringify(args), JSON.stringify(approved), `${cmd.title}: ${b.map((x) => x.name.toLowerCase()).join(", ")}`, b.map((x) => x.detail).join(" "), reason, e.loadId, user.id, b[0].override]);
        await query("insert into history(user_id, actor, action, entity, entity_id, load_id, summary, reason) values ($1,$2,'approval.asked','approval',$3,$4,$5,$6)",
          [user.id, user.name, row.id, e.loadId, `Asked for approval: ${b.map((x) => x.detail).join(" ")}`, reason]);
        return { ok: true, approval: row.id, message: `Sent for approval to someone who can "${(PERMISSION_LABEL[b[0].override] ?? b[0].override).toLowerCase()}".` };
      }
      // Two people changed the same rows at the same moment: Postgres asks one of them to try again.
      if ((e?.code === "40P01" || e?.code === "40001") && attempt < 3) { await new Promise((r) => setTimeout(r, 40 * (attempt + 1) + Math.random() * 60)); continue; }
      if (e?.code === "23505") throw new Problem(duplicateMessage(e.constraint ?? ""), 409);
      if (e?.code === "23503") throw new Problem("This refers to something that no longer exists, or that is still in use.", 409);
      // The database could not take a value: a number too large for its column, or a character that can't be stored.
      if (["22001", "22003", "22007", "22008", "22021", "22P02", "22P05", "23514"].includes(e?.code)) throw new Problem("One of the values is too large or can't be saved. Check the numbers and dates.", 422);
      throw e;
    }
  }
}
function duplicateMessage(constraint: string) {
  if (constraint.includes("active_booking")) return "Someone else has just booked this load.";
  if (constraint.includes("partner_bills")) return "This partner's bill number has already been recorded.";
  if (constraint.includes("email")) return "Someone already uses this email address.";
  if (constraint.includes("live_allocation")) return "This load already has space on that ship, train or truck.";
  return "This already exists.";
}

const queries = new Map<string, { permission: string | string[] | null; run: (user: User, p: Record<string, string>) => Promise<unknown> }>();
export function view(name: string, permission: string | string[] | null, run: (user: User, p: Record<string, string>) => Promise<unknown>) { queries.set(name, { permission, run }); }
export async function read(name: string, user: User, params: Record<string, string>) {
  const v = queries.get(name);
  if (!v) throw new Problem("That page doesn't exist.", 404);
  if (user.must_change_password) throw new Problem("Choose a new password first.", 403, { mustChange: true });
  if (v.permission) {
    const any = Array.isArray(v.permission) ? v.permission : [v.permission];
    if (!any.some((p) => user.permissions.includes(p))) throw new Problem("You don't have permission to see this.", 403);
  }
  return v.run(user, params);
}
export const listViews = () => [...queries.entries()].map(([name, v]) => ({ name, permission: v.permission }));

const whole = z.coerce.number().int().positive().max(2147483647);
export const id = whole;
export const optId = z.preprocess((v) => (v === "" || v === undefined ? null : v), whole.nullable());
export const money = z.coerce.number().finite().min(0).max(1e12).transform(r2);
/** A measured amount. Blank and zero both mean "not known yet". */
export const measured = z.preprocess((v) => (v === "" || v === undefined || Number(v) === 0 ? null : v), z.coerce.number().finite().positive("Enter a number above zero.").max(1e9).nullable());
export const optNum = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().finite().min(0).max(1e12).nullable());
export const text = (max = 300) => z.string().trim().max(max);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Write the date like 2027-01-31.").refine((v) => { const d = new Date(v + "T00:00:00Z"); return !isNaN(+d) && d.toISOString().startsWith(v) && +v.slice(0, 4) >= 2000 && +v.slice(0, 4) <= 2100; }, "That date doesn't exist.");
export const optDay = z.preprocess((v) => (v === "" || v === undefined ? null : v), day.nullable());
export const when = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.date().nullable());
export const MODES = ["road", "rail", "sea", "air", "pipeline"] as const;
export const SYSTEM: User = { id: 0, name: "LogiSense", email: "", branch_id: null, branch: null, personas: [], permissions: ["load.view_all"], home: "", must_change_password: false };
/** Today in India unless COMPANY_TZ says otherwise. */
export const TZ = process.env.COMPANY_TZ || "Asia/Kolkata";
export const today = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + offset * 864e5));
/** Paise and cents are shown when there are any, so a message never states a different amount from the record. */
const places = (n: number) => { const d = Number.isInteger(r2(n)) ? 0 : 2; return { minimumFractionDigits: d, maximumFractionDigits: d }; };
export const inr = (n: number) => "₹" + new Intl.NumberFormat("en-IN", places(n)).format(n);
export const cash = (n: number, cur: string) => cur === "INR" ? inr(n) : `${cur} ${new Intl.NumberFormat("en-US", places(n)).format(n)}`;
