/** A stand-in for Claude: a small server on this machine that speaks the Messages API, refuses what Claude Opus 5.6 would refuse, and answers from a script. No real calls, no key, no cost. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type Who = "coordinator" | "intake" | "duplicate" | "tracking" | "finance" | "planning" | "partner" | "qa" | "controller";
export interface Call { who: Who; body: any; text: string; turn: number }
type Block = Record<string, unknown>;
export type Reply = { json: unknown } | { text: string } | { tools: [name: string, input: unknown][] } | { stop: string; content?: Block[] } | { status: number } | { hang: true } | { raw: string };
type Script = (c: Call, n: number) => Reply;

const WHO: [RegExp, Who][] = [[/^You are the QA agent/, "qa"], [/^You are the coordinator/, "coordinator"], [/^You read messages that reach/, "intake"], [/^You help a logistics company (in India )?see/, "duplicate"], [/^You read short progress messages/, "tracking"], [/^You are the tracking agent at/, "controller"], [/^You are the finance agent/, "finance"], [/^You are the (Tracking|Planning|Finance|Partner|Intake) agent/, "tracking"]];
export const calls: Call[] = [];
export const refused: string[] = [];
let script: Partial<Record<Who, Script>> = {};
export const play = (s: Partial<Record<Who, Script>>) => { script = s; calls.length = 0; };
export const pass: Script = () => ({ json: { ok: true, problems: [] } });
export const count = (who: Who) => calls.filter((c) => c.who === who).length;

/** What the real service would answer with an error 400. */
function wrong(b: any, beta: string): string | null {
  if (b.thinking && b.thinking.type !== "adaptive") return "thinking cannot be turned off";
  if (["any", "tool"].includes(b.tool_choice?.type)) return "forced tool_choice";
  if ("temperature" in b || "top_p" in b || "top_k" in b) return "sampling settings";
  if (b.messages.at(-1).role === "assistant") return "prefill";
  if (!b.output_config?.effort) return "effort is not set";
  if (b.fallbacks !== "default" || !beta.includes("server-side-fallback-2026-07-01")) return "no safety fallback";
  if (b.model !== "claude-opus-5-6") return "wrong model";
  // History may only grow: the start of the conversation must be exactly what was sent the turn before.
  const before = calls.findLast((c) => c.body.messages.length < b.messages.length && JSON.stringify(c.body.messages[0]) === JSON.stringify(b.messages[0]) && JSON.stringify(c.body.system) === JSON.stringify(b.system));
  if (b.messages.length > 1 && (!before || JSON.stringify(b.messages.slice(0, before.body.messages.length)) !== JSON.stringify(before.body.messages))) return "history was changed";
  for (const [i, m] of b.messages.entries()) if (m.role === "assistant") { const asked = m.content.filter((x: any) => x.type === "tool_use").map((x: any) => x.id), got = asked.length ? b.messages[i + 1].content.filter((x: any) => x.type === "tool_result").map((x: any) => x.tool_use_id) : []; if (asked.join() !== got.join()) return "a tool call has no result"; }
  return null;
}
let id = 0;
const server = createServer((req, res) => {
  let raw = ""; req.on("data", (d) => (raw += d)); req.on("end", () => {
    const body = JSON.parse(raw), sys = [body.system].flat().map((s: any) => s.text ?? s).join("\n"), who = WHO.find(([re]) => re.test(sys))?.[1] ?? "coordinator";
    const name = /^You are the (\w+) agent at a logistics company, one of/.exec(sys)?.[1].toLowerCase() as Who | undefined;
    const call: Call = { who: name ?? who, body, text: JSON.stringify(body.messages), turn: body.messages.length }, bad = wrong(body, String(req.headers["anthropic-beta"] ?? ""));
    if (bad) { refused.push(bad); res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: bad } })); }
    calls.push(call); const r = script[call.who]?.(call, calls.filter((c) => c.who === call.who).length) ?? { status: 529 };
    if ("hang" in r) return;
    if ("status" in r) { res.writeHead(r.status, { "content-type": "application/json", "retry-after-ms": "1" }); return res.end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "busy" } })); }
    const think = { type: "thinking", thinking: "", signature: `sig${++id}` };
    const [stop, content]: [string, Block[]] = "tools" in r ? ["tool_use", [think, ...r.tools.map(([n, input]) => ({ type: "tool_use", id: `toolu_${++id}`, name: n, input }))]] : "stop" in r ? [r.stop, r.content ?? []] : ["end_turn", [think, { type: "text", text: "json" in r ? JSON.stringify(r.json) : "raw" in r ? r.raw : r.text }]];
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: `msg_${++id}`, type: "message", role: "assistant", model: body.model, content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});
export const start = () => new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => { process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; process.env.ANTHROPIC_API_KEY = "test-key-not-real"; process.env.CLAUDE_TIMEOUT_MS = "700"; ok(); }));
export const stop = () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()); });
