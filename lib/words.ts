import { CARGO_TYPES, LOCATIONS, UNITS, STAGE_LABEL } from "./catalog";

/** Everyday words for each cargo type, used by the built-in reader when Claude is not connected. */
const CARGO_WORDS: Record<string, string[]> = {
  "Trucks and vehicles": ["truck", "trucks", "tipper", "tippers", "tractor", "tractors", "bus", "buses", "car", "cars", "trailer", "trailers", "vehicle", "vehicles", "excavator", "excavators", "motorcycles", "two wheelers", "ambulance", "ambulances"],
  "Steel and metals": ["steel", "coil", "coils", "rebar", "tmt", "billets", "pipes", "hr coil", "cr coil", "aluminium", "copper", "zinc", "ingots", "metal"],
  "Machinery and project cargo": ["machinery", "transformer", "transformers", "turbine", "boiler", "generator", "compressor", "project cargo", "odc", "crane", "press machine", "equipment", "reactor"],
  "Food grains and sugar": ["rice", "wheat", "sugar", "maize", "pulses", "grain", "grains", "flour", "corn", "soybean", "basmati", "onion", "onions", "spices", "tea"],
  "Chilled and frozen food": ["frozen", "chilled", "shrimp", "fish", "meat", "seafood", "reefer", "ice cream", "dairy", "mango", "mangoes", "grapes"],
  "Medicines": ["medicine", "medicines", "pharma", "pharmaceutical", "pharmaceuticals", "vaccine", "vaccines", "tablets", "insulin", "drugs", "injections"],
  "Petrol, diesel and fuel": ["petrol", "diesel", "fuel", "gasoline", "kerosene", "bitumen", "furnace oil", "jet fuel", "lpg", "hsd"],
  "Chemicals and hazardous goods": ["chemical", "chemicals", "acid", "solvent", "caustic", "hazardous", "pesticide", "resin", "methanol", "ethanol", "fertiliser", "fertilizer", "paint"],
  "Coal, ore and minerals": ["coal", "ore", "iron ore", "bauxite", "limestone", "minerals", "manganese", "gypsum", "coke", "granite", "marble"],
  "Cement and building material": ["cement", "clinker", "tiles", "bricks", "sand", "aggregate", "plywood", "glass sheets"],
  "Edible oil and liquids": ["edible oil", "palm oil", "sunflower oil", "soya oil", "molasses", "juice"],
  "Garments and textiles": ["garment", "garments", "textile", "textiles", "yarn", "cotton", "fabric", "apparel", "shirts", "clothing", "towels"],
  "Electronics and valuables": ["electronics", "mobile", "mobiles", "phones", "laptops", "chips", "servers", "batteries", "led tv", "televisions", "solar panels"],
  "Livestock": ["goats", "sheep", "cattle", "livestock", "horses", "poultry"],
  "Household and relocation goods": ["household", "relocation", "furniture", "personal effects"],
  "Parcels and small shipments": ["parcel", "parcels", "courier", "samples"],
  "Waste and scrap": ["scrap", "waste", "recycling"],
  "Full containers": ["fcl", "full container", "full containers"],
  "General packed cargo": ["general cargo", "auto parts", "spare parts", "tyres", "toys", "handicrafts", "paper", "plastic", "packaged goods"],
};
export const norm = (s: string) => " " + s.toLowerCase().replace(/[^a-z0-9.\u0900-\u097f]+/g, " ").trim() + " ";
export function has(hay: string, needle: string) { return norm(hay).includes(norm(needle)); }

export function findCargoType(t: string): string | null {
  let best: [number, string] | null = null;
  for (const [name, words] of Object.entries(CARGO_WORDS)) for (const w of words) {
    const at = norm(t).indexOf(norm(w));
    if (at < 0) continue;
    // "20 trucks to Africa" is cargo; "by truck" is the way it travels.
    if (/^(truck|trucks|trailer|trailers|vehicle|vehicles|bus|car|cars)$/.test(w) && new RegExp(`\\b(by|via|in|per|on|need|send|arrange|x)\\s+(a\\s+|the\\s+|\\d+\\s+)?${w}\\b`, "i").test(t) && !new RegExp(`\\b\\d+\\s*(nos\\.?|units?|new|used|x)?\\s*(of\\s+)?${w}\\b`, "i").test(t)) continue;
    const score = w.length + (w.includes(" ") ? 5 : 0) + (name === "General packed cargo" || name === "Full containers" ? -6 : 0);
    if (!best || score > best[0]) best = [score, name];
  }
  return best?.[1] ?? null;
}
export function cargoWordsIn(t: string): string[] { return [...new Set(Object.values(CARGO_WORDS).flat())].filter((w) => has(t, w)).map((w) => w.replace(/s$/, "")); }

export function findPlaces(t: string): { name: string; at: number; word: string }[] {
  const n = norm(t), out: { name: string; at: number; word: string }[] = [];
  for (const [name, , , , , , aliases] of LOCATIONS) for (const a of [...aliases, name.toLowerCase()]) {
    const at = n.indexOf(norm(a));
    if (at >= 0) out.push({ name, at, word: a });
  }
  out.sort((a, b) => b.word.length - a.word.length);
  const kept: typeof out = [];
  for (const p of out) if (!kept.some((k) => k.name === p.name || (p.at >= k.at && p.at < k.at + k.word.length + 1))) kept.push(p);
  return kept.sort((a, b) => a.at - b.at);
}

export function findQuantity(t: string): { quantity: number; unit: string } | null {
  const units = Object.entries(UNITS).flatMap(([u, v]) => v.words.map((w) => [w, u] as const)).filter(([, u]) => u !== "km" && u !== "trip").sort((a, b) => b[0].length - a[0].length);
  const alt = units.map(([w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const m = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:nos\\.?\\s*(?:of\\s+)?)?(?:x\\s*\\d+\\s*(?:ft|feet|'|hc)?\\s*)?(?:new\\s+|used\\s+)?(?:metric\\s+)?(${alt})\\b`, "i").exec(t);
  if (m) return { quantity: Number(m[1].replaceAll(",", "")), unit: units.find(([w]) => w === m[2].toLowerCase())![1] };
  const type = findCargoType(t);
  const loose = /\b(\d[\d,]{0,6})\s+(?:[a-z-]+\s+){0,2}(trucks?|tippers?|tractors?|buses|cars|trailers?|machines?|vehicles?|excavators?|transformers?|ambulances?)\b/i.exec(t);
  if (loose) return { quantity: Number(loose[1].replaceAll(",", "")), unit: "unit" };
  const q = /\b(?:qty|quantity|approx|about|around)[\s:.-]*(\d[\d,]*)/i.exec(t);
  if (q) return { quantity: Number(q[1].replaceAll(",", "")), unit: CARGO_TYPES.find((c) => c.name === type)?.unit ?? "tonne" };
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function findDates(t: string, now = new Date()): string[] {
  const out: { at: number; d: string }[] = [];
  const add = (at: number, y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m, d)); if (x.getUTCDate() === d && x.getUTCMonth() === m) out.push({ at, d: x.toISOString().slice(0, 10) }); };
  const guess = (m: number, d: number) => { const y = now.getUTCFullYear(); return Date.UTC(y, m, d) < +now - 45 * 864e5 ? y + 1 : y; };
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m.index, +m[1], +m[2] - 1, +m[3]);
  for (const m of t.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/g)) if (!/^\d{4}/.test(m[0])) add(m.index, +m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(\d{4})?/gi)) { const mo = MONTHS.indexOf(m[2].toLowerCase()); add(m.index, m[3] ? +m[3] : guess(mo, +m[1]), mo, +m[1]); }
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:units|tonnes|mt))/gi)) { const mo = MONTHS.indexOf(m[1].toLowerCase()); add(m.index, guess(mo, +m[2]), mo, +m[2]); }
  return [...new Set(out.sort((a, b) => a.at - b.at).map((x) => x.d))];
}
export function plural(n: number | null | undefined, unit: string) { return Number(n) === 1 ? (unit === "FRT" ? "FRT" : unit) : UNITS[unit]?.plural ?? unit; }
const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export const qty = (n: number, unit: string) => `${nf.format(n)} ${plural(n, unit)}`;
/** "100 to 150 units, not confirmed" until a person confirms the real quantity. */
export function quantityText(l: { qty_confirmed?: number | null; qty_min?: number | null; qty_max?: number | null; unit: string }) {
  if (l.qty_confirmed != null) return qty(l.qty_confirmed, l.unit);
  if (l.qty_min == null) return "Quantity not known";
  return l.qty_min === l.qty_max ? qty(l.qty_min, l.unit) : `${nf.format(l.qty_min)} to ${qty(l.qty_max!, l.unit)}, not confirmed`;
}
/** Convert between units of the same family only. Weight and volume are never guessed from each other. */
export function convert(n: number, from: string, to: string): number | null {
  const a = UNITS[from], b = UNITS[to];
  if (!a || !b || (a.family !== b.family && from !== to) || (a.family === "count" && from !== to)) return null;
  return (n * a.factor) / b.factor;
}
export { STAGE_LABEL };
