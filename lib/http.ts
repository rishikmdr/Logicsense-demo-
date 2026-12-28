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
  if ((site && site !== "same-origin" && site !== "none") || (o && new URL(o).host !== host)) throw new Problem("This request didn't come from LogiSense.", 403);
}
export async function body(req: Request, max = 1_000_000): Promise<any> {
  if (Number(req.headers.get("content-length") ?? 0) > max) throw new Problem("That is too large to send.", 413);
  const t = await req.text(); if (t.length > max) throw new Problem("That is too large to send.", 413);
  try { return t ? JSON.parse(t) : {}; } catch { throw new Problem("The request could not be read.", 400); }
}
