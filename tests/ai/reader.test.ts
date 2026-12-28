import { describe, expect, it } from "vitest";
import { judgeOffline, lostItems, readOffline, stated } from "../../lib/ai/reader";
import { FRESH, FRESH_PAIRS } from "./fresh";
import { HELD_OUT } from "./heldout";
import { TODAY } from "./kit";
import { MESSAGES } from "./messages";
import { MESSAGES_2 } from "./messages2";
import { PAIRS, PAIRS_HELD_OUT, type Pair } from "./pairs";
import { PAIRS_2, PAIRS_3 } from "./pairs2";
import { percent, read, scoreMessages, scorePairs, scoreUpdates, toAsked, toLoad } from "./score";
import { UPDATES, UPDATES_HELD_OUT } from "./updates";

/* These tests measure the built-in reader, the one used without a Claude key. They print every score, good or bad. */
const say = (title: string, by: Record<string, { right: number; of: number; invented?: number; missed?: number }>) => console.log(`${title}\n${Object.entries(by).map(([k, v]) => `  ${k.padEnd(20)} ${v.right}/${v.of}  ${percent(v).toFixed(1)}%${v.invented ? `, ${v.invented} wrong` : ""}${v.missed ? `, ${v.missed} left empty` : ""}`).join("\n")}`);
const sayPairs = (title: string, r: ReturnType<typeof scorePairs>) => console.log(`${title}\n  as expected ${r.exact}/${r.of}, wrong "same" ${r.wrongSame}, wrong "different" ${r.wrongDifferent}, "unsure" when it could be known ${r.unsureButKnown}\n  ${r.wrong.join("\n  ")}`);
const GOAL = { kind: 95, quantity: 90, unit: 90, start: 90, destination: 90, ready: 90 } as const;

describe("reading messages", () => {
  const tuned = [...MESSAGES, ...MESSAGES_2];
  it("has enough messages and covers every cargo type", () => { expect(tuned.length).toBeGreaterThanOrEqual(120); expect(HELD_OUT.length).toBe(30); expect(new Set(tuned.map((m) => m.cargo).filter(Boolean)).size).toBe(20); });
  it(`reads the ${tuned.length} messages used for tuning`, () => { const r = scoreMessages(tuned); say(`Messages used for tuning (${tuned.length})`, r.by); if (r.wrong.length) console.log(r.wrong.join("\n")); for (const [f, goal] of Object.entries(GOAL)) expect(percent(r.by[f as keyof typeof GOAL]), f).toBeGreaterThanOrEqual(goal); });
  it("reads the held-out messages", () => { const r = scoreMessages(HELD_OUT); say("Held-out messages (30)", r.by); if (r.wrong.length) console.log(r.wrong.join("\n")); expect(percent(r.by.kind)).toBeGreaterThanOrEqual(90); for (const f of ["quantity", "start", "destination", "ready"] as const) expect(percent(r.by[f]), f).toBeGreaterThanOrEqual(80); });
  it("reads the awkward messages", () => { const r = scoreMessages(FRESH); say(`Awkward messages (${FRESH.length}). First score, before any change: kind 73%, cargo 45%, quantity 90%, start and destination 100%, ready 95%`, r.by); if (r.wrong.length) console.log(r.wrong.join("\n")); expect(percent(r.by.quantity)).toBeGreaterThanOrEqual(90); });
  it("never loses another item, and never gives the QA agent a number that is not in the message", () => {
    for (const m of [...tuned, ...HELD_OUT, ...FRESH]) { const r = read(m.text); if (r.kind === "enquiry") expect(lostItems(r, m.text), m.text).toEqual([]); for (const n of [r.quantity, r.weight_t, r.target_price]) if (n != null) expect(stated(n, m.text), `${n} in ${m.text}`).toBe(true); expect(r.cargo_text.length).toBeLessThanOrEqual(300); }
  });
  it("says how many items there are when they do not all fit", () => {
    const goods = ["ceramic tiles", "cotton yarn", "auto parts", "plastic toys", "steel pipes", "rubber tyres", "leather handicrafts", "copper ingots", "white sugar", "basmati rice", "laptops for offices", "bed linen for hotels"];
    const r = read(`Rates needed Mundra to Jebel Ali, ready 9 Jan:\n${goods.map((g, i) => `${i + 1}) ${20 + i} MT ${g} in cartons, stackable`).join("\n")}`);
    expect(r.quantity).toBe(20); expect(r.cargo_text).toMatch(/and \d+ more items, please read the message/); expect(r.cargo_text.length).toBeLessThanOrEqual(300);
  });
  it.each([["Call 98100 12345 about Delhi to Mundra auto parts"], ["Container MSKU1234567 Delhi to Mundra, general cargo rate?"], ["Rate for general cargo Delhi 110020 to Mundra 370421"], ["General cargo rate Delhi to Mundra, our invoice no 4500 dated 12/11/2026"]])("does not take a number for a quantity: %s", (t) => { expect(readOffline(t, TODAY).quantity).toBeNull(); });
  it("checks numbers strictly", () => { expect(stated(100, "50 trucks")).toBe(false); expect(stated(1500, "1.5k MT")).toBe(true); expect(stated(200000, "2 lakh bags")).toBe(true); expect(stated(10000, "2 lakh bags cement 50 kg each")).toBe(true); expect(stated(5, "five trailers")).toBe(true); expect(stated(7, "six trucks")).toBe(false); });
  it("notices a reading that leaves an item out", () => { expect(lostItems({ cargo_text: "Ceramic tiles", quantity: 40 }, "40 MT tiles and 15 MT sanitary ware, Ahmedabad to Dubai")).toHaveLength(1); });
  it("works out days from today", () => { const day = (t: string) => readOffline(`100 MT rice Kandla to Jeddah, ready ${t}`, TODAY).ready_on; expect(day("tomorrow")).toBe("2026-12-29"); expect(day("next Monday")).toBe("2027-01-04"); expect(day("15th")).toBe("2027-01-15"); expect(day("end of Jan")).toBe("2027-01-31"); expect(day("15/01/27")).toBe("2027-01-15"); expect(day("next Friday")).toBeNull(); expect(day("next month")).toBeNull(); });
});

describe("spotting the same load", () => {
  const tuned: Pair[] = [...PAIRS, ...PAIRS_2, ...PAIRS_3, ...FRESH_PAIRS];
  it(`judges the ${tuned.length} pairs used for tuning`, () => { const r = scorePairs(tuned); sayPairs(`Pairs used for tuning (${tuned.length})`, r); expect(tuned.length).toBeGreaterThanOrEqual(60); expect(r.wrongSame).toBe(0); expect(r.wrongDifferent).toBe(0); });
  it("judges the held-out pairs", () => { const r = scorePairs(PAIRS_HELD_OUT); sayPairs(`Held-out pairs (${PAIRS_HELD_OUT.length})`, r); expect(r.wrongSame).toBeLessThanOrEqual(1); });
  it("finds the right load among many", () => {
    const texts = [...new Set(PAIRS.map((p) => p.a))], loads = texts.map((t, i) => toLoad(t, `LD-${1001 + i}`)), same = PAIRS.filter((p) => p.truth === "same"); let right = 0, wrong = 0;
    for (const p of same) { const j = judgeOffline(toAsked(p.b), loads); if (j.verdict !== "same") continue; if (j.load_ref === loads[texts.indexOf(p.a)].ref) right++; else wrong++; }
    console.log(`Right load among ${loads.length} open loads: ${right} found, ${wrong} joined to the wrong load, ${same.length - right - wrong} left to a person`); expect(wrong).toBe(0);
  });
  it("asks neutral questions and gives reasons", () => {
    for (const p of [...tuned, ...PAIRS_HELD_OUT]) { const j = judgeOffline(toAsked(p.b), [toLoad(p.a)]); expect(j.ask).not.toMatch(/LD-|another|other|similar|same|already|duplicate|someone|vendor/i); if (j.verdict === "unsure") expect(j.ask, p.b).toMatch(/\?$/); if (j.verdict === "same") expect(j.reasons_for.length).toBeGreaterThan(1); }
  });
});

describe("partner updates", () => {
  it("reads the updates used for tuning", () => { const r = scoreUpdates(UPDATES); say(`Partner updates used for tuning (${UPDATES.length})`, r.by); expect(UPDATES.length).toBeGreaterThanOrEqual(40); expect(percent(r.by.type)).toBeGreaterThanOrEqual(90); });
  it("reads the held-out updates", () => { const r = scoreUpdates(UPDATES_HELD_OUT); say(`Held-out partner updates (${UPDATES_HELD_OUT.length})`, r.by); if (r.wrong.length) console.log(r.wrong.join("\n")); expect(percent(r.by.type)).toBeGreaterThanOrEqual(75); });
});
describe("junk made to slow the reader down", () => {
  it.each([["digits", "1"], ["letters", "a"], ["spaced digits", "1 "], ["amounts", "20 mt "], ["mixed", "5 kg from 1 x "]])("%s are read in a moment", async (_, piece) => {
    const R = await import("../../lib/ai/reader"), t = piece.repeat(60_000).slice(0, 60_000), at = performance.now(); R.readOffline(t, "2026-12-28"); R.splitLoads(t); R.updateOffline(t); R.lostItems({ cargo_text: "", quantity: null }, t); expect(performance.now() - at).toBeLessThan(4000);
  });
  it("work that never ends is stopped, and a person is asked instead", async () => { const { inTime } = await import("../../lib/ai/reader"); expect(inTime(() => { for (;;); }, "left for a person", 50)).toBe("left for a person"); expect(() => inTime(() => { throw new Error("real fault"); }, "")).toThrow("real fault"); });
  it("a normal enquiry is still found around the junk", async () => { const { readOffline } = await import("../../lib/ai/reader"); expect(readOffline(`Quote for 20 MT steel coils from Mumbai to Dar es Salaam\n${"9".repeat(5000)}`, "2026-12-28")).toMatchObject({ quantity: 20, unit: "tonne", destination: "Dar es Salaam" }); });
});
