import { NextResponse } from "next/server";
import { Problem } from "./core";

/** One place turns every failure into words a person can use, and keeps the technical detail in the server log. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try { const out = await run(); return out instanceof Response ? out : NextResponse.json(out ?? { ok: true }, { headers: { "cache-control": "no-store" } }); }
  catch (e: any) {
    if (e instanceof Problem) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status, headers: { "cache-control": "no-store" } });
    const id = crypto.randomUUID().slice(0, 8); console.error(JSON.stringify({ level: "error", id, code: e?.code, message: String(e?.message ?? e).slice(0, 500), stack: String(e?.stack ?? "").split("\n").slice(1, 4) }));
    return NextResponse.json({ error: `Something went wrong on our side. Nothing was saved. Try again, and quote ${id} if it keeps happening.` }, { status: 500 });
  }
}
/** Only LogiSense's own pages may make changes with a person's session. */
export function sameOrigin(req: Request) {
  const o = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host"), site = req.headers.get("sec-fetch-site");
  let from: string | null = null; try { from = o ? new URL(o).host : host; } catch { /* "null" and other unreadable origins are refused below */ }
  if ((site && site !== "same-origin" && site !== "none") || from !== host) throw new Problem("This request didn't come from LogiSense.", 403);
}
export async function body(req: Request, max = 1_000_000): Promise<any> {
  if (Number(req.headers.get("content-length") ?? 0) > max) throw new Problem("That is too large to send.", 413);
  const t = await req.text(); if (t.length > max) throw new Problem("That is too large to send.", 413);
  let out: unknown; try { out = t ? JSON.parse(t) : {}; } catch { throw new Problem("The request could not be read.", 400); }
  if (!out || typeof out !== "object" || Array.isArray(out)) throw new Problem("The request could not be read.", 400);
  return out;
}
/** A record number from an address or a form. Anything else is 0, which matches nothing. */
export const idOf = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : 0; };
export async function form(req: Request): Promise<FormData> { try { return await req.formData(); } catch { throw new Problem("The file could not be read. Try choosing it again.", 400); } }
