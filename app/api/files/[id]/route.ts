import { requireUser } from "@/lib/auth";
import { Problem, read } from "@/lib/core";
import { query } from "@/lib/db";
import { idOf, respond } from "@/lib/http";
import { loadFor } from "@/lib/views/work";

const SHOW = /^(image\/(png|jpeg|webp)|application\/pdf|text\/plain)$/;
export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) => respond(async () => {
  const u = await requireUser(), [f] = await query("select f.*, m.load_id mload from files f left join messages m on m.id=f.message_id where f.id=$1", [idOf((await params).id)]); if (!f) throw new Problem("That file no longer exists.", 404);
  if (f.load_id ?? f.mload) await loadFor(u, f.load_id ?? f.mload); else await read("message", u, { id: String(f.message_id) });
  const show = SHOW.test(f.mime);
  return new Response(new Uint8Array(f.data), { headers: { "content-type": show ? f.mime : "application/octet-stream", "content-disposition": `${show ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`, "x-content-type-options": "nosniff", ...(f.mime === "application/pdf" ? {} : { "content-security-policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }), "cache-control": "private, no-store" } });
});
