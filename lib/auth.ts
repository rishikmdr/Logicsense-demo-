import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { query } from "./db";
import { Problem, type User } from "./core";
import type { Q, Row } from "./db";
import { tooOften } from "./guard";
import { checkPassword } from "./password";
export { checkPassword, hashPassword, passwordProblem } from "./password";

const COOKIE = "logisense_session";
const HOURS = Number(process.env.SESSION_HOURS ?? 12);
export const sha = (v: string) => createHash("sha256").update(v).digest("hex");
export async function userById(id: number): Promise<User | null> {
  const [u] = await query(`select u.*, b.name branch from users u left join branches b on b.id=u.branch_id where u.id=$1 and u.active`, [id]);
  return u && !(await madeUp(u)) ? withPersonas(u) : null;
}
async function withPersonas(u: Row): Promise<User> {
  const ps = await query("select p.name, p.permissions, p.home from personas p join user_personas up on up.persona_id=p.id where up.user_id=$1 and p.active order by jsonb_array_length(p.permissions) desc", [u.id]);
  return { id: u.id, name: u.name, email: u.email, branch_id: u.branch_id, branch: u.branch, personas: ps.map((p) => p.name), permissions: [...new Set(ps.flatMap((p) => p.permissions as string[]))], home: ps[0]?.home ?? "loads", must_change_password: u.must_change_password };
}

const TRIES = 8, locked = () => new Problem("Too many wrong passwords. Try again in 15 minutes, or ask an administrator to reset it.", 429);
/** The people of the example company exist only while the example data is on, also when the same database is used for real work later. */
const madeUp = async (u: Row) => !demoMode() && (await import("./demo")).EXAMPLE_EMAILS.has(u.email);
const FAKE = "00".repeat(16) + ":" + "00".repeat(64);
export async function signIn(email: string, password: string, agent: string) {
  const who = email.trim().toLowerCase(), [u] = await query("select * from users where email=$1", [who]);
  // An address nobody has is refused in the same way as a real one, so guessing can't show who works here.
  if (!u && tooOften(`who:${who}`, TRIES, 15)) throw locked();
  // Each try is counted before the password is checked, so many tries at the same moment can't slip past the limit.
  if (u && !(await query(`update users set failed_logins=case when locked_until is null then failed_logins+1 else 1 end, locked_until=case when locked_until is null and failed_logins+1>=${TRIES} then now()+interval '15 minutes' end where id=$1 and (locked_until is null or locked_until<=now()) returning id`, [u.id])).length)
    throw locked();
  const ok = await checkPassword(password, u?.password_hash ?? FAKE);
  if (!u || !u.active || !ok || await madeUp(u)) throw new Problem("That email and password don't match.", 401);
  await startSession(u.id, agent);
  return (await userById(u.id))!;
}
/** Without a database the example data lives in memory, and a hosted site may run several copies. Signed tokens let every copy recognise the same person. */
const inMemory = () => !(process.env.DATABASE_URL || process.env.POSTGRES_URL);
// Kept on the process, because pages and API routes are separate bundles and must agree.
const g = globalThis as unknown as { __lsSecret?: string; __lsEnded?: { tokens: Map<string, number>; people: Map<number, { at: number; keep: string }> } };
/** Signed tokens can't be deleted, so this process remembers the ones that have ended. */
const ended = g.__lsEnded ??= { tokens: new Map(), people: new Map() };
const secret = process.env.SESSION_SECRET || (g.__lsSecret ??= randomBytes(32).toString("hex"));
const sign = (v: string) => createHmac("sha256", secret).update(v).digest("base64url");
const secure = async () => process.env.COOKIE_SECURE === "true" || !!process.env.VERCEL || !!(await headers()).get("x-forwarded-proto")?.startsWith("https");
export async function startSession(userId: number, agent: string) {
  if (inMemory()) {
    const v = `${userId}.${Date.now() + HOURS * 36e5}.${randomBytes(6).toString("hex")}`; await query("update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1", [userId]);
    return void (await cookies()).set(COOKIE, `${v}.${sign(v)}`, { httpOnly: true, sameSite: "lax", path: "/", secure: await secure(), maxAge: HOURS * 3600 });
  }
  const token = randomBytes(32).toString("base64url");
  await query("update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1", [userId]);
  await query("insert into sessions(token_hash, user_id, expires_at, user_agent) values ($1,$2,now()+make_interval(hours=>$3),$4)", [sha(token), userId, HOURS, agent.slice(0, 200)]);
  await query("delete from sessions where expires_at<now()");
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: await secure(), maxAge: HOURS * 3600 });
}
export async function signOut() {
  const jar = await cookies(), t = jar.get(COOKIE)?.value;
  if (t) await query("delete from sessions where token_hash=$1", [sha(t)]);
  if (t && inMemory()) { const now = Date.now(); for (const [k, until] of ended.tokens) if (until < now) ended.tokens.delete(k); ended.tokens.set(sha(t), now + HOURS * 36e5); }
  jar.delete(COOKIE);
}
/** After a password change, sessions on other devices end and this one goes on. */
export async function endOtherSessions(q: Q, userId: number) {
  const t = await cookies().then((c) => c.get(COOKIE)?.value, () => undefined);
  await q("delete from sessions where user_id=$1 and token_hash<>$2", [userId, t ? sha(t) : ""]); if (inMemory()) ended.people.set(userId, { at: Date.now(), keep: t ? sha(t) : "" });
}
/** A new password from an administrator, or no more access: every sign-in of that person ends. */
export async function endSessions(q: Q, userId: number) { await q("delete from sessions where user_id=$1", [userId]); if (inMemory()) ended.people.set(userId, { at: Date.now(), keep: "" }); }
export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  if (inMemory()) { 
    const [id, exp, nonce, mac] = t.split("."), a = Buffer.from(mac ?? ""), b = Buffer.from(sign(`${id}.${exp}.${nonce}`)); if (a.length !== b.length || !timingSafeEqual(a, b) || !(+exp > Date.now())) return null;
    const over = ended.people.get(+id); return ended.tokens.has(sha(t)) || (over && +exp - HOURS * 36e5 <= over.at && over.keep !== sha(t)) ? null : userById(+id);
  }
  const [s] = await query("select user_id from sessions where token_hash=$1 and expires_at>now()", [sha(t)]);
  return s ? userById(s.user_id) : null;
}
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Problem("Please sign in again.", 401);
  return u;
}
export const demoMode = () => process.env.DEMO_DATA !== "off";
