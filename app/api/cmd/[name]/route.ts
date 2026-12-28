import { requireUser } from "@/lib/auth";
import { body, respond, sameOrigin } from "@/lib/http";
import { execute } from "@/lib/work";

export const maxDuration = 120;
export const POST = (req: Request, { params }: { params: Promise<{ name: string }> }) => respond(async () => { sameOrigin(req); const u = await requireUser(), b = await body(req); return execute((await params).name, b.args, u, String(b.reason ?? "").slice(0, 1000)); });
