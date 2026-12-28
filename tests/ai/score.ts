import { judgeOffline, readOffline, updateOffline, type Asked, type Candidate, type Reading } from "../../lib/ai/reader";
import { TODAY, type Sample } from "./kit";
import type { Pair } from "./pairs";
import type { UpdateSample } from "./updates";

export const FIELDS = ["kind", "cargo", "quantity", "unit", "start", "destination", "ready", "deliver by", "target price", "other items visible"] as const;
export type Field = (typeof FIELDS)[number];
export interface Tally { right: number; of: number; invented: number; missed: number }
export const read = (t: string) => readOffline(t, TODAY);
const pct = (t: { right: number; of: number }) => (t.of ? (100 * t.right) / t.of : 100);
export const percent = pct;
/** A detail is right only when it equals the expected one; an expected empty detail must stay empty. */
export function scoreMessages(list: Sample[]) {
  const by = Object.fromEntries(FIELDS.map((f) => [f, { right: 0, of: 0, invented: 0, missed: 0 }])) as Record<Field, Tally>, wrong: string[] = [];
  for (const x of list) {
    const r = read(x.text), see = `${r.cargo_text} ${r.answers.map((a) => a.value).join(" ")}`.toLowerCase();
    const put = (f: Field, got: unknown, want: unknown) => { const t = by[f]; t.of++; if (got === want) { t.right++; return; } if (got == null) t.missed++; else t.invented++; wrong.push(`${f}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)} | ${x.text.replace(/\s+/g, " ").slice(0, 110)}`); };
    put("kind", r.kind, x.kind);
    if (x.kind !== "enquiry") { if (x.q === null) put("quantity", r.quantity, null); continue; }
    put("cargo", r.cargo_type, x.cargo ?? null); put("quantity", r.quantity, x.q ?? null); if (x.q != null) put("unit", r.unit, x.u); put("start", r.origin, x.from ?? null); put("destination", r.destination, x.to ?? null); put("ready", r.ready_on, x.ready ?? null); put("deliver by", r.deliver_by, x.by ?? null); put("target price", r.target_price, x.price ?? null);
    for (const w of x.also ?? []) put("other items visible", see.includes(w), true);
  }
  return { by, wrong };
}
export function toAsked(raw: string, r: Reading = read(raw)): Asked { return { cargo_type: r.cargo_type, cargo_text: r.cargo_text, raw, quantity: r.quantity, unit: r.unit ?? "tonne", origin: r.origin, destination: r.destination, ready_on: r.ready_on, answers: Object.fromEntries(r.answers.map((a) => [a.key, a.value])) }; }
export function toLoad(raw: string, ref = "LD-1001"): Candidate { const a = toAsked(raw); return { ref, cargo_type: a.cargo_type, origin: a.origin, destination: a.destination, quantity: "", qty_min: a.quantity, qty_max: a.quantity, unit: a.unit, ready_on: a.ready_on, texts: [a.cargo_text, `${a.cargo_text} ${raw}`], answers: a.answers, stage: "enquiry" }; }
export function scorePairs(list: Pair[]) {
  const out = { of: list.length, exact: 0, wrongSame: 0, wrongDifferent: 0, unsure: 0, unsureButKnown: 0, truth: { same: 0, different: 0, unsure: 0 } }, wrong: string[] = [];
  for (const p of list) {
    const j = judgeOffline(toAsked(p.b), [toLoad(p.a)]); out.truth[p.truth]++;
    if (j.verdict === p.truth) out.exact++; else wrong.push(`${j.verdict} but ${p.truth} (${p.why}) | ${p.b.slice(0, 90)} | for: ${j.reasons_for.join("; ")} | against: ${j.reasons_against.join("; ")}`);
    if (j.verdict === "unsure") { out.unsure++; if (p.truth !== "unsure") out.unsureButKnown++; }
    if (j.verdict === "same" && p.truth !== "same") out.wrongSame++;
    if (j.verdict === "different" && p.truth === "same") out.wrongDifferent++;
  }
  return { ...out, wrong };
}
const PROBLEM = new Set(["damage", "breakdown", "customs_hold", "border_wait", "port_wait", "delay"]);
export function scoreUpdates(list: UpdateSample[]) {
  const by = { type: { right: 0, of: 0 }, place: { right: 0, of: 0 }, eta: { right: 0, of: 0 }, temperature: { right: 0, of: 0 }, problem: { right: 0, of: 0 } }, wrong: string[] = [];
  for (const x of list) { const r = updateOffline(x.text, TODAY); const put = (f: keyof typeof by, got: unknown, want: unknown) => { by[f].of++; if (got === want) by[f].right++; else wrong.push(`${f}: got ${got}, expected ${want} | ${x.text}`); }; put("type", r.type, x.type); put("place", r.place, x.place ?? null); put("eta", r.eta, x.eta ?? null); put("temperature", r.temperature, x.temp ?? null); put("problem", r.problem, PROBLEM.has(x.type)); }
  return { by, wrong };
}
