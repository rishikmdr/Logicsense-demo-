import { demoMode, signIn, signOut, startSession, userById } from "@/lib/auth";
import { Problem } from "@/lib/core";
import { body, idOf, respond, sameOrigin } from "@/lib/http";

export const maxDuration = 60;
export const POST = (req: Request) => respond(async () => {
  sameOrigin(req); const b = await body(req, 10_000), agent = req.headers.get("user-agent") ?? "";
  if (b.demo) { if (!demoMode()) throw new Problem("Quick sign-in is only for the example company.", 403); const u = await userById(idOf(b.demo)); if (!u || !u.email.endsWith("@example.com")) throw new Problem("That person is not in the example company.", 404); await startSession(u.id, agent); return { home: u.home }; }
  const u = await signIn(String(b.email ?? "").slice(0, 200), String(b.password ?? "").slice(0, 200), agent); return { home: u.home };
});
export const DELETE = (req: Request) => respond(async () => { sameOrigin(req); await signOut(); });
