import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { query } from "./db";
import { Problem, type User } from "./core";
import type { Row } from "./db";

const COOKIE = "logisense_session";
const HOURS = Number(process.env.SESSION_HOURS ?? 12);
export const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) { const salt = randomBytes(16); return `${salt.toString("hex")}:${(await derive(pw, salt)).toString("hex")}`; }
export async function checkPassword(pw: string, stored: string) {
  const [salt, key] = stored.split(":");
  const want = Buffer.from(key ?? "", "hex"), got = await derive(pw, Buffer.from(salt ?? "", "hex"));
  return want.length === got.length && timingSafeEqual(want, got);
}
export function passwordProblem(pw: string) {
  if (pw.length < 10) return "Use at least 10 characters.";
  if (!/[a-z]/i.test(pw) || !/[0-9]/.test(pw)) return "Use letters and at least one number.";
  return "";
}

export async function userById(id: number): Promise<User | null> {
  const [u] = await query(`select u.*, b.name branch from users u left join branches b on b.id=u.branch_id where u.id=$1 and u.active`, [id]);
  return u ? withPersonas(u) : null;
}
async function withPersonas(u: Row): Promise<User> {
  const ps = await query("select p.name, p.permissions, p.home from personas p join user_personas up on up.persona_id=p.id where up.user_id=$1 and p.active order by jsonb_array_length(p.permissions) desc", [u.id]);
  return { id: u.id, name: u.name, email: u.email, branch_id: u.branch_id, branch: u.branch, personas: ps.map((p) => p.name), permissions: [...new Set(ps.flatMap((p) => p.permissions as string[]))], home: ps[0]?.home ?? "loads", must_change_password: u.must_change_password };
}

const FAKE = "00".repeat(16) + ":" + "00".repeat(64);
export async function signIn(email: string, password: string, agent: string) {
  const [u] = await query("select * from users where email=$1", [email.trim().toLowerCase()]);
  if (u?.locked_until && new Date(u.locked_until) > new Date()) throw new Problem("Too many wrong passwords. Try again in 15 minutes, or ask an administrator to reset it.", 429);
  const ok = await checkPassword(password, u?.password_hash ?? FAKE);
  if (!u || !u.active || !ok) {
    if (u) await query("update users set failed_logins=failed_logins+1, locked_until=case when failed_logins+1>=8 then now()+interval '15 minutes' else locked_until end where id=$1", [u.id]);
    throw new Problem("That email and password don't match.", 401);
  }
  await startSession(u.id, agent);
  return (await userById(u.id))!;
}
export async function startSession(userId: number, agent: string) {
  const token = randomBytes(32).toString("base64url");
  await query("update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1", [userId]);
  await query("insert into sessions(token_hash, user_id, expires_at, user_agent) values ($1,$2,now()+make_interval(hours=>$3),$4)", [sha(token), userId, HOURS, agent.slice(0, 200)]);
  await query("delete from sessions where expires_at<now()");
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.COOKIE_SECURE === "true" || !!process.env.VERCEL, maxAge: HOURS * 3600 });
}
export async function signOut() {
  const jar = await cookies(), t = jar.get(COOKIE)?.value;
  if (t) await query("delete from sessions where token_hash=$1", [sha(t)]);
  jar.delete(COOKIE);
}
export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const [s] = await query("select user_id from sessions where token_hash=$1 and expires_at>now()", [sha(t)]);
  return s ? userById(s.user_id) : null;
}
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Problem("Please sign in again.", 401);
  return u;
}
export const demoMode = () => process.env.DEMO_DATA !== "off";
