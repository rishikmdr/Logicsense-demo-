import { requireUser } from "@/lib/auth";
import { Problem } from "@/lib/core";
import { importRows } from "@/lib/excel";
import { form, respond, sameOrigin } from "@/lib/http";
import "@/lib/work";

export const maxDuration = 120;
export const POST = (req: Request, { params }: { params: Promise<{ kind: string }> }) => respond(async () => { sameOrigin(req); const u = await requireUser(), f = await form(req), file = f.get("file"); if (!(file instanceof File) || !file.size) throw new Problem("Choose an Excel file."); if (file.size > 4_000_000) throw new Problem("Files can be up to 4 MB.", 413); return importRows((await params).kind, Buffer.from(await file.arrayBuffer()), u, f.get("save") === "1"); });
