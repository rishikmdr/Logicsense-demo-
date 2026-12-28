import { requireUser } from "@/lib/auth";
import { body, idOf, respond, sameOrigin } from "@/lib/http";
import "@/lib/work";
import { approve } from "@/lib/work/admin";

export const maxDuration = 120;
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => respond(async () => { sameOrigin(req); return approve(idOf((await params).id), await requireUser(), String((await body(req)).note ?? "").slice(0, 300)); });
