import { query } from "@/lib/db";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET() { try { await query("select 1"); return Response.json({ ok: true }); } catch (e: any) { console.error(JSON.stringify({ level: "error", at: "health", message: String(e?.message ?? e) })); return Response.json({ ok: false }, { status: 503 }); } }
