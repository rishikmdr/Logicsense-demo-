import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
/** On a developer's own machine, "ant auth login" leaves a sign-in that the Anthropic client finds by itself. Tests never use it. */
const signedIn = () => {
  if (process.env.NODE_ENV !== "development") return false;
  try {
    const e = process.env, dir = e.ANTHROPIC_CONFIG_DIR || (process.platform === "win32" ? join(e.APPDATA!, "Anthropic") : join(e.XDG_CONFIG_HOME || join(homedir(), ".config"), "anthropic"));
    let name = e.ANTHROPIC_PROFILE; if (!name) try { name = readFileSync(join(dir, "active_config"), "utf8").trim(); } catch {}
    return existsSync(join(dir, "configs", `${name || "default"}.json`));
  } catch { return false; }
};
export const aiConnected = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) || signedIn();
let client: Anthropic | undefined;
export const claude = () => (client ??= new Anthropic({ timeout: Number(process.env.CLAUDE_TIMEOUT_MS ?? 60_000), maxRetries: 2 }));

export const last = { ok: true, message: "", at: 0 };
export function note(ok: boolean, message = "") { last.ok = ok; last.message = message; last.at = Date.now(); }

/** Something Claude did that cannot be used. The message is safe to show. */
class Unusable extends Error {}
/** Plain words for the Connections page. Details go to the server log, never to the browser. */
export function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude refused the key. Check ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This key is not allowed to use the chosen model.";
  if (e instanceof Anthropic.NotFoundError) return "The chosen Claude model was not found. Check CLAUDE_MODEL.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy or the usage limit was reached.";
  if (e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError) return "Claude took too long to answer.";
  if (e instanceof Anthropic.APIConnectionError) return "Claude could not be reached from this server.";
  if (e instanceof Anthropic.APIError) return "Claude returned an error.";
  return e instanceof Unusable ? e.message : "Unknown problem.";
}
/** Say what went wrong, in the log and on the Connections page. */
export function failed(at: string, e: unknown) { const message = explain(e); note(false, message); console.error(JSON.stringify({ level: "error", at, message, request: (e as any)?.requestID, detail: message === "Unknown problem." ? String((e as any)?.message ?? e).slice(0, 200) : undefined })); }

/* ------------------------------ Limits on time and cost ------------------------------ */
/** One time limit covers a whole piece of work, however many calls and retries it takes, so a person never waits for ever. */
const limits = new AsyncLocalStorage<{ until: number; background: boolean }>();
export function withTime<T>(ms: number, fn: () => Promise<T>, background = false): Promise<T> {
  const outer = limits.getStore(); return limits.run({ until: Math.min(Date.now() + ms, outer?.until ?? Infinity), background: background || !!outer?.background }, fn);
}
export const timeLeft = () => (limits.getStore()?.until ?? Infinity) - Date.now();
const g = globalThis as unknown as { __lsCalls?: number[] };
const perHour = () => Number(process.env.CLAUDE_CALLS_PER_HOUR ?? 600);
function used() { const from = Date.now() - 36e5; return (g.__lsCalls = (g.__lsCalls ?? []).filter((t) => t > from)).length; }
/** Work nobody is waiting for stops at 70% of the hourly limit, so the rest is kept for people. Counted on each server. */
export const roomFor = (background: boolean) => used() < perHour() * (background ? 0.7 : 1);

type Ask = Omit<Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, "model" | "max_tokens" | "betas" | "fallbacks">;
/** Every call to Claude goes through here: same model, same limits, same handling. Thinking is always on for this model, so only effort is set. */
export async function send(p: Ask): Promise<Anthropic.Beta.BetaMessage> {
  for (let attempt = 0; ; attempt++) {
    const left = timeLeft(); if (left < 1000) throw new Unusable("Claude took too long to answer.");
    if (!roomFor(!!limits.getStore()?.background)) throw new Unusable("The hourly limit for Claude was reached. The built-in methods are used until it frees up.");
    g.__lsCalls!.push(Date.now());
    const res = await claude().beta.messages.create({ ...p, model: MODEL, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, Number.isFinite(left) ? { signal: AbortSignal.timeout(left) } : {});
    // The answer never fitted the agreed shape. Nothing in it may be used; asking once more can succeed.
    if (res.stop_reason === "schema_enforcement_failed" && !attempt) continue;
    if (res.stop_reason !== "end_turn" && res.stop_reason !== "tool_use") throw new Unusable(res.stop_reason === "refusal" ? "Claude declined to answer this one." : `Claude gave no usable answer (${res.stop_reason}).`);
    return res;
  }
}
/** The instructions are the same every time, so they are cached. The message differs, so it is not. */
export const cached = (text: string): Anthropic.Beta.BetaTextBlockParam[] => [{ type: "text", text, cache_control: { type: "ephemeral" } }];

/** One question, one answer in a fixed shape. Returns null when Claude is not connected or could not answer, so callers can fall back. */
export async function answer<S extends z.ZodType>(system: string, content: string, schema: S, effort: "low" | "medium" | "high" = "medium"): Promise<z.infer<S> | null> {
  if (!aiConnected()) return null;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await send({ system: cached(system), output_config: { effort, format: betaZodOutputFormat(schema) }, messages: [{ role: "user", content }] });
      const text = res.stop_reason === "end_turn" ? res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).at(-1) : undefined;
      let raw: unknown; try { raw = JSON.parse(text ?? ""); } catch { continue; }
      const out = schema.safeParse(raw); if (out.success) { note(true); return out.data as z.infer<S>; }
    }
    throw new Unusable("Claude's answer was not in the agreed shape.");
  } catch (e) { failed("claude", e); return null; }
}
