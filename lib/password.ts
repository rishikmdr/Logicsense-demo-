import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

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
