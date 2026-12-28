import { requireUser } from "@/lib/auth";
import { Problem } from "@/lib/core";
import { tx, query } from "@/lib/db";
import { respond, sameOrigin } from "@/lib/http";
import { execute } from "@/lib/work";
import { saveFile } from "@/lib/work/enquiries";
import { loadFor } from "@/lib/views/work";

const MAX = 4_000_000, OK = /\.(pdf|png|jpe?g|webp|heic|txt|csv|xlsx|docx?|eml|md|dwg|dxf)$/i;
/** Attach a file to a message or a load. Files are kept in the database, so one backup covers everything. */
export const POST = (req: Request) => respond(async () => {
  sameOrigin(req); const u = await requireUser(); if (Number(req.headers.get("content-length") ?? 0) > MAX + 100_000) throw new Problem("Files can be up to 4 MB each.", 413);
  const f = await req.formData(), file = f.get("file"), load = Number(f.get("load_id")) || 0, message = Number(f.get("message_id")) || 0, kind = String(f.get("kind") ?? "").slice(0, 100);
  if (!(file instanceof File) || !file.size) throw new Problem("Choose a file."); if (file.size > MAX) throw new Problem("Files can be up to 4 MB each.", 413); if (!OK.test(file.name)) throw new Problem("This kind of file isn't accepted. Use PDF, a picture, Word, Excel, text or a drawing.");
  const data = Buffer.from(await file.arrayBuffer()), mime = file.type || "application/octet-stream";
  if (load) {
    if (!u.permissions.includes("docs.add")) throw new Problem("You don't have permission to add papers.", 403); await loadFor(u, load);
    const id = await tx((q) => saveFile(q, { name: file.name, mime, data }, { load_id: load, kind: kind || "attachment", by: u.id }));
    if (kind) await execute("paper.record", { load_id: load, kind, file_id: id, number: String(f.get("number") ?? ""), expires_on: String(f.get("expires_on") ?? "") }, u); return { id };
  }
  if (!u.permissions.includes("inbox.work")) throw new Problem("You don't have permission to add messages.", 403);
  const [m] = await query("select id, branch_id, owner_id from messages where id=$1", [message]); if (!m || (m.branch_id && m.branch_id !== u.branch_id && m.owner_id !== u.id && !u.permissions.includes("load.view_all"))) throw new Problem("That message no longer exists.", 404);
  return { id: await tx(async (q) => { const id = await saveFile(q, { name: file.name, mime, data }, { message_id: message, by: u.id }); await q("update messages set attachments=attachments||$2::jsonb where id=$1", [message, JSON.stringify([{ name: file.name, size: file.size }])]); return id; }) };
});
