import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
export const aiConnected = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
let client: Anthropic | undefined;
export const claude = () => (client ??= new Anthropic({ timeout: Number(process.env.CLAUDE_TIMEOUT_MS ?? 60_000), maxRetries: 2 }));

export const last = { ok: true, message: "", at: 0 };
function note(ok: boolean, message = "") { last.ok = ok; last.message = message; last.at = Date.now(); }

/** Plain words for the Connections page. Details go to the server log, never to the browser. */
export function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude refused the key. Check ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This key is not allowed to use the chosen model.";
  if (e instanceof Anthropic.NotFoundError) return "The chosen Claude model was not found. Check CLAUDE_MODEL.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy or the usage limit was reached.";
  if (e instanceof Anthropic.APIConnectionError) return "Claude could not be reached from this server.";
  if (e instanceof Anthropic.APIError) return "Claude returned an error.";
  return e instanceof Error ? e.message : "Unknown problem.";
}

/** One question, one answer in a fixed shape. Returns null when Claude is not connected or could not answer, so callers can fall back. */
export async function answer<S extends z.ZodType>(system: string, content: string, schema: S, effort: "low" | "medium" | "high" = "medium"): Promise<z.infer<S> | null> {
  if (!aiConnected()) return null;
  try {
    const res = await claude().beta.messages.parse({
      model: MODEL, max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      cache_control: { type: "ephemeral" }, system,
      output_config: { effort, format: betaZodOutputFormat(schema) },
      messages: [{ role: "user", content }],
    });
    if (res.stop_reason !== "end_turn" || !res.parsed_output) { note(false, `Claude gave no usable answer (${res.stop_reason}).`); return null; }
    note(true);
    return res.parsed_output as z.infer<S>;
  } catch (e) {
    note(false, explain(e));
    console.error(JSON.stringify({ level: "error", at: "claude", message: explain(e), request: (e as any)?.requestID }));
    return null;
  }
}
