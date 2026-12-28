/** Small safeguards shared by the web addresses. Counts are kept in this process: each server keeps its own. */
const g = globalThis as unknown as { __lsCounts?: Map<string, { n: number; until: number }> };
const counts = (g.__lsCounts ??= new Map());
/** Counts one more go at something. True when there have been more than `most` in the last `minutes`. */
export function tooOften(key: string, most: number, minutes: number): boolean {
  const now = Date.now(); if (counts.size > 20_000) { for (const [k, v] of counts) if (v.until <= now) counts.delete(k); if (counts.size > 20_000) counts.clear(); }
  const x = counts.get(key); if (!x || x.until <= now) { counts.set(key, { n: 1, until: now + minutes * 6e4 }); return most < 1; }
  return ++x.n > most;
}
/** Has it already happened too often? Asking does not count. */
export const usedUp = (key: string, most: number) => { const x = counts.get(key); return !!x && x.until > Date.now() && x.n >= most; };
export const forget = (key: string) => void counts.delete(key);
/** Where a request came from, when a server in front of the app says so. The last address is the one that server saw itself. */
export const cameFrom = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",").at(-1)!.trim().slice(0, 60);

const FILE_NAMES = /\.(pdf|png|jpe?g|webp|heic|txt|csv|xlsx|docx?|eml|md|dwg|dxf)$/i;
/** Programs are refused whatever they are called: they start with one of these marks. */
const PROGRAM = ["4d5a", "7f454c46", "cafebabe", "feedface", "feedfacf", "cefaedfe", "cffaedfe"];
export const acceptedFile = (name: string, data: Buffer) => FILE_NAMES.test(name) && !PROGRAM.some((p) => data.subarray(0, 4).toString("hex").startsWith(p));
