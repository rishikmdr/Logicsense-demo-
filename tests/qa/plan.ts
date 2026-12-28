import { dice, type Role, type Row } from "./people";

/** The day's work, decided before it starts and always the same for the same seed. Every name is made up. */
export const DAY = 864e5;
export const inDays = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * DAY));
const words = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const BRANCHES = ["Mumbai", "Delhi", "Chennai", "Kolkata"];
/** How many of each. One more administrator exists from the start. */
export const STAFF: [Role, number][] = [["Executive", 104], ["Supervisor", 30], ["Senior supervisor", 12], ["Operations head", 6], ["Vice president", 4], ["Chief executive", 2], ["Accounts", 6], ["Administrator", 1]];

const FIRST = "Alder,Birch,Cobalt,Damson,Elmwood,Fjord,Ginkgo,Hazelton,Indigo,Jasper,Kelpstone,Larkspur,Mallow,Nettleby,Ochre,Pinewood,Quartz,Rowan,Sorrel,Teal,Umber,Verbena,Willowby,Yarrow,Zinnia,Bracken,Clover,Dovetail,Emberly,Foxglove,Gorse,Heather,Ivybridge,Juno,Kestrelby,Lichen,Marram,Nutmeg,Oakham,Primrose".split(",");
const SECOND = ["Forwarders", "Cargo Desk", "Freight Brokers", "Shipping Agents"];
/** The last six have almost no credit, so their bookings need someone who may change credit. */
export const VENDORS = Array.from({ length: 60 }, (_, i) => ({ name: `${FIRST[i % 40]} ${SECOND[Math.floor(i / 40) * 2 + (i % 2)]}`, contact: "Booking desk", email: `desk${i + 1}@vendor${i + 1}.example.com`, phone: `+91 00001 ${String(10001 + i)}`, city: BRANCHES[i % 4], credit_limit: i >= 54 ? 1000 : 90_000_000, credit_days: 30 }));
export const PARTNERS: { name: string; kinds: string; history?: boolean; expired?: boolean }[] = [
  { name: "Ironwood Haulage", kinds: "road" }, { name: "Cedarline Roadways", kinds: "road" }, { name: "Junction Transport", kinds: "road" }, { name: "Swiftwater Carriers", kinds: "road" }, { name: "Rustgate Movers", kinds: "road", expired: true }, { name: "Newleaf Trucking", kinds: "road", history: false },
  { name: "Heronsea Lines", kinds: "sea" }, { name: "Pelican Ocean Services", kinds: "sea" }, { name: "Graniterail Freight", kinds: "rail" }];
const NSA = "Mumbai (Nhava Sheva)", HAL = "Kolkata (Haldia)";
export interface Route { places: string[]; modes: string[]; branch: number; cargo: string[] }
export const ROUTES: Route[] = [
  { places: ["Pune", NSA, "Jebel Ali (Dubai)"], modes: ["road", "sea"], branch: 0, cargo: ["Steel and metals", "General packed cargo", "Food grains and sugar"] },
  { places: ["Nagpur", "Hyderabad"], modes: ["road"], branch: 0, cargo: ["Steel and metals", "Cement and building material", "Food grains and sugar"] },
  { places: [NSA, "Jeddah"], modes: ["sea"], branch: 0, cargo: ["Chilled and frozen food", "Food grains and sugar"] },
  { places: ["Delhi", "Jaipur"], modes: ["road"], branch: 1, cargo: ["General packed cargo", "Cement and building material", "Steel and metals"] },
  { places: ["Ahmedabad", "Indore"], modes: ["road"], branch: 1, cargo: ["Chemicals and hazardous goods", "General packed cargo"] },
  { places: ["Chennai", "Singapore"], modes: ["sea"], branch: 2, cargo: ["General packed cargo", "Steel and metals"] },
  { places: ["Bengaluru", "Chennai"], modes: ["road"], branch: 2, cargo: ["Food grains and sugar", "General packed cargo"] },
  { places: ["Jamshedpur", HAL, "Chattogram"], modes: ["road", "sea"], branch: 3, cargo: ["Steel and metals"] },
  { places: ["Raipur", "Visakhapatnam"], modes: ["rail"], branch: 3, cargo: ["Coal, ore and minerals", "Steel and metals"] }];
const GOODS: Record<string, string[]> = {
  "Steel and metals": ["hot rolled steel coils", "TMT bars 12 mm", "galvanised steel sheets", "steel pipes 6 inch"], "General packed cargo": ["auto spare parts on pallets", "plastic goods in cartons", "handicrafts in crates", "tyres"], "Food grains and sugar": ["basmati rice in 25 kg bags", "white sugar in 50 kg bags", "yellow maize in bags"],
  "Chilled and frozen food": ["frozen shrimp at -18 C", "frozen boneless meat at -18 C"], "Cement and building material": ["portland cement in bags", "ceramic tiles on pallets"], "Chemicals and hazardous goods": ["resin UN1866 class 3", "caustic soda flakes UN1823 class 8"], "Coal, ore and minerals": ["iron ore fines", "manganese ore lumps"] };
export const ANSWERS: Record<string, Row> = { "Steel and metals": { form: "As described" }, "Food grains and sugar": { packing: "Bags" }, "Chilled and frozen food": { temperature: "-18" }, "Cement and building material": { packing: "Bags" }, "Chemicals and hazardous goods": { un: "UN1866", class: "3" } };

export type End = "lost" | "cancelled" | "quoted" | "booked" | "moving" | "delivered" | "invoiced" | "closed";
export type Flag = "low" | "lowRefused" | "special" | "haggle" | "noShipper" | "credit" | "advance" | "race" | "squeeze" | "early" | "split" | "sameBox" | "badPartner" | "newPartner" | "rejectPaper" | "delay" | "breakdown" | "customs" | "cold" | "silent" | "partnerNews" | "damage" | "shortage" | "billOver" | "billDispute" | "twoInvoices" | "undo" | "lateCharge" | "reassign" | "halfQuantity" | "gossip" | "openMatch";
export interface Asked { vendor: number; channel: string; quantity: number; missing: "" | "date" | "quantity"; exec: number; text: string; twice: boolean; two: boolean }
export interface RealLoad { n: number; route: Route; cargo: string; goods: string; quantity: number; ready: string; asks: Asked[]; end: End; flags: Set<Flag>; like: number | null }

export const CHANNELS = ["email", "whatsapp", "webhook", "phone", "file", "form", "sms", "other", "excel", "personal"];
const SAY = [
  (g: string, q: string, a: string, b: string, d: string) => `Dear team,\n\nPlease quote your best rate for ${q} ${g} from ${a} to ${b}.${d ? ` Cargo ready ${d}.` : ""}\n\nRegards`,
  (g: string, q: string, a: string, b: string, d: string) => `Need rate urgently. ${q} ${g}, ${a} to ${b}${d ? `, ready ${d}` : ""}. Pls confirm`,
  (g: string, q: string, a: string, b: string, d: string) => `Request for quotation\nCargo: ${g}\nQuantity: ${q}\nFrom: ${a}\nTo: ${b}${d ? `\nReady: ${d}` : ""}`,
  (g: string, q: string, a: string, b: string, d: string) => `Hello, one of our clients wants to move ${q} of ${g}. Pick up ${a}, delivery ${b}.${d ? ` It will be ready on ${d}.` : ""} What is your price?`];

export function makeDay(seed: number, size: number): RealLoad[] {
  const r = dice(`${seed}:day`), out: RealLoad[] = [], per = [0, 1, 2, 3].map((b) => ROUTES.filter((x) => x.branch === b));
  const ends: End[] = ["closed", "invoiced", "closed", "moving", "closed", "delivered", "closed", "quoted", "closed", "invoiced", "closed", "lost", "closed", "moving", "closed", "booked", "closed", "closed", "invoiced", "closed", "cancelled", "closed", "moving", "closed"];
  const execOf = (b: number) => b + 4 * r.int(0, 25);
  let channel = 0;
  for (let n = 0; n < size; n++) {
    const b = n % 4, twin = n % 6 === 5 && n >= 4 ? out[n - 4] : null, route = twin?.route ?? r.pick(per[b]), cargo = twin?.cargo ?? r.pick(route.cargo);
    // A lookalike has the same route and cargo as an earlier load, but it is really other cargo: it is ready weeks later, or it is other goods.
    const other = twin ? GOODS[cargo].filter((g) => g !== twin.goods) : [], byDate = twin && (n % 12 === 5 || !other.length);
    const goods = twin ? (byDate ? twin.goods : r.pick(other)) : r.pick(GOODS[cargo]), quantity = r.int(4, 24) * 5 + (n % 3), ready = twin && byDate ? inDays(27 + (n % 5)) : inDays(r.int(3, 9));
    const end = ends[n % ends.length], flags = new Set<Flag>(), on = (f: Flag, yes: boolean) => { if (yes) flags.add(f); }, sold = !["lost", "quoted"].includes(end), moved = !["lost", "quoted", "cancelled", "booked"].includes(end), arrived = moved && end !== "moving", k = Math.floor(n / 2), direct = route.modes.length === 1 && route.modes[0] === "road";
    on("low", k % 9 === 1); on("lowRefused", k % 9 === 4); on("special", k % 7 === 3); on("haggle", k % 8 === 5); on("gossip", k % 6 === 0); on("halfQuantity", k % 5 === 2); on("openMatch", !!twin && sold && k % 2 === 0);
    if (sold) { on("noShipper", k % 11 === 2); on("credit", k % 10 === 7); on("advance", k % 8 === 3 && k % 10 !== 7); on("race", k % 4 === 1); on("sameBox", n % 24 === 8 || n % 24 === 10); }
    if (moved) { on("split", direct && k % 4 === 0); on("early", !direct && k % 5 === 1); on("badPartner", route.modes[0] === "road" && k % 7 === 2); on("newPartner", route.modes[0] === "road" && k % 7 === 5); on("rejectPaper", k % 4 === 2); on("delay", k % 4 === 3); on("breakdown", route.modes[0] === "road" && k % 5 === 3); on("customs", route.modes.includes("sea") && k % 2 === 1); on("cold", cargo.startsWith("Chilled")); on("partnerNews", k % 3 === 1); on("silent", end === "moving"); on("reassign", k % 9 === 2); }
    if (arrived) { on("damage", k % 7 === 1); on("shortage", k % 7 === 4); on("billOver", k % 5 === 0); on("billDispute", k % 5 === 3); on("twoInvoices", k % 4 === 2); on("undo", k % 9 === 6); on("lateCharge", k % 8 === 1); }
    const count = flags.has("race") || flags.has("special") || flags.has("halfQuantity") ? Math.max(2, r.int(2, 4)) : r.pick([1, 1, 2, 3]), vs = r.shuffle(Array.from({ length: 54 }, (_, i) => i)).slice(0, count); if (flags.has("credit")) vs[0] = 54 + (k % 6);
    const asks = vs.map((vendor, i): Asked => {
      const missing = i === 0 && k % 6 === 4 ? "date" as const : i === 0 && k % 13 === 6 && count === 1 ? "quantity" as const : "" as const, q = i > 0 && flags.has("halfQuantity") && i === count - 1 ? quantity / 2 : quantity, a = route.places[0].replace(/ \(.*/, ""), z = route.places.at(-1)!.replace(/ \(.*/, "");
      const c = CHANNELS[channel++ % CHANNELS.length];
      return { vendor, channel: c, quantity: q, missing, exec: execOf(i === 0 || c === "excel" ? b : r.int(0, 3)), text: SAY[(n + i) % 4](goods, missing === "quantity" ? "some" : `${q} ${r.pick(["MT", "tonnes", "tons"])}`, a, z, missing === "date" ? "" : words(ready)), twice: channel % 14 === 0, two: channel % 17 === 0 };
    });
    out.push({ n, route, cargo, goods, quantity, ready, asks, end, flags, like: twin?.n ?? null });
  }
  // Ten loads want space on a small ship that has room for only three of them.
  let small = 0; for (const l of out) if (small < 10 && !["lost", "quoted", "cancelled", "booked"].includes(l.end) && l.route.modes.includes("sea") && l.route.branch === 0 && !l.flags.has("cold") && !l.flags.has("halfQuantity") && l.route.places.length === 3) { l.flags.add("squeeze"); l.flags.delete("early"); small++; }
  return out;
}
export const JUNK = ["Grow your business with our new app. Unsubscribe any time.", "Your parcel locker code is ready. Ignore this message if it is not yours.", "Greetings for the season from all of us.", "We offer office cleaning at good rates. Call for a visit.", "Webinar invitation: warehouse safety in ten steps."];
