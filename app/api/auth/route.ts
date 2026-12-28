import { demoMode, signIn, signOut, startSession, userById } from "@/lib/auth";
import { Problem } from "@/lib/core";
import { cameFrom, tooOften, usedUp } from "@/lib/guard";
import { body, idOf, respond, sameOrigin } from "@/lib/http";

export const maxDuration = 60;
export const POST = (req: Request) => respond(async () => {
  sameOrigin(req); const b = await body(req, 10_000), agent = req.headers.get("user-agent") ?? "";
  if (b.demo) { if (!demoMode()) throw new Problem("Quick sign-in is only for the example company.", 403); const u = await userById(idOf(b.demo)); if (!u || !u.email.endsWith("@example.com")) throw new Problem("That person is not in the example company.", 404); await startSession(u.id, agent); return { home: u.home }; }
  // One place that keeps guessing is stopped, whichever accounts it tries. People in one office share an address, so the limit is generous.
  const from = cameFrom(req), key = `guess:${from}`; if (from && usedUp(key, 50)) throw new Problem("Too many wrong passwords from this connection. Try again in 15 minutes.", 429);
  const u = await signIn(String(b.email ?? "").replaceAll("\0", "").slice(0, 200), String(b.password ?? "").slice(0, 200), agent).catch((e) => { if (from && e instanceof Problem) tooOften(key, 50, 15); throw e; }); return { home: u.home };
});
export const DELETE = (req: Request) => respond(async () => { sameOrigin(req); await signOut(); });
