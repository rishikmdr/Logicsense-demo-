import { requireUser } from "@/lib/auth";
import { body, respond, sameOrigin } from "@/lib/http";
import "@/lib/work";
import { approve } from "@/lib/work/admin";

export const maxDuration = 120;
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => respond(async () => { sameOrigin(req); return approve(Number((await params).id) || 0, await requireUser(), String((await body(req)).note ?? "").slice(0, 300)); });
