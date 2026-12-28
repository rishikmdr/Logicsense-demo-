import { requireUser } from "@/lib/auth";
import { respond } from "@/lib/http";
import { read } from "@/lib/work";

export const maxDuration = 60;
export const GET = (req: Request, { params }: { params: Promise<{ name: string }> }) => respond(async () => read((await params).name, await requireUser(), Object.fromEntries([...new URL(req.url).searchParams].map(([k, v]) => [k, v.replaceAll("\0", "")]))));
