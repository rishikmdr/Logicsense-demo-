import { expect } from "vitest";
import { Problem, read, type User } from "../../lib/core";
import { execute } from "../../lib/work";
import { approve } from "../../lib/work/admin";
import { query, type Row } from "../../lib/db";
import { userById } from "../../lib/auth";

export { query };
export const onPostgres = !!process.env.TEST_DATABASE_URL;
/** The people of the example company. */
export const ASHA = 1, MEERA = 3, NISHA = 7, FARAH = 10, TARA = 12, NEEL = 13, IRA = 14, OMAR = 15, JAY = 17;
export const EVERYONE = { executive: ASHA, supervisor: NISHA, senior: FARAH, operations: TARA, president: NEEL, chief: IRA, accounts: OMAR, administrator: JAY };
export const person = async (id: number) => (await userById(id))!;
/** A person with exactly these permissions, who is not in any example persona. */
export const withOnly = (permissions: string[], o: Partial<User> = {}): User => ({ id: ASHA, name: "Test Person", email: "test@example.com", branch_id: 1, branch: "Mumbai", personas: ["Test"], permissions, home: "loads", must_change_password: false, ...o });
const as = async (who: number | User) => (typeof who === "number" ? person(who) : who);

/** Do something and give back its result. It must be done at once, not sent for approval. */
export async function act(who: number | User, name: string, args: Row = {}, reason = ""): Promise<any> {
  const out = await execute(name, args, await as(who), reason);
  if (out.approval) throw new Error(`${name} was sent for approval: ${out.message}`);
  return out.result;
}
/** Do something and give back everything, with warnings or the approval number. */
export const raw = async (who: number | User, name: string, args: Row = {}, reason = "") => execute(name, args, await as(who), reason);
export const look = async (who: number | User, name: string, params: Record<string, string> = {}): Promise<any> => read(name, await as(who), params);
export const say = async (who: number | User, approval: number, note = "Fine") => approve(approval, await as(who), note);
export async function refused(work: Promise<unknown>, status: number, words?: RegExp): Promise<Problem> {
  const e = await work.then(() => null, (x) => x); if (!e) throw new Error("This should have been refused, but it went through.");
  if (!(e instanceof Problem)) throw e;
  expect(e.status, e.message).toBe(status); if (words) expect(e.message).toMatch(words); return e;
}
export const rule = (key: string, mode: string, params: Row = {}) => act(JAY, "rule.save", { key, mode, params });
export const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await query(sql, p))[0];
export const load = (id: number) => one("select * from loads where id=$1", [id]);
export const place = async (name: string) => (await one("select id from locations where name=$1", [name])).id as number;
export const cargo = async (name: string) => (await one("select id from cargo_types where name=$1", [name])).id as number;
export const partner = async (name: string) => (await one("select id from partners where name=$1", [name])).id as number;
export const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

/* ---------------------------------- Building a load quickly ---------------------------------- */
let n = 0;
export interface Wanted { cargo?: string; from?: string; to?: string; quantity?: number | null; unit?: string; weight_t?: number | null; volume_cbm?: number | null; vendor?: number; text?: string; ready?: number | null; answers?: Row; who?: number; ready_on?: string | null }
export async function enquiry(w: Wanted = {}) {
  n++; return act(w.who ?? TARA, "enquiry.create", { vendor_id: w.vendor ?? 1, cargo_type_id: await cargo(w.cargo ?? "Steel and metals"), cargo_text: w.text ?? `Test cargo ${n}`, quantity: w.quantity === undefined ? 20 : w.quantity, unit: w.unit ?? "tonne", weight_t: w.weight_t, volume_cbm: w.volume_cbm, origin_id: await place(w.from ?? "Nagpur"), dest_id: await place(w.to ?? "Jaipur"), ready_on: w.ready === null ? null : day(w.ready ?? 5), answers: w.answers ?? { form: "Coils" } });
}
export const COST = 100_000;
/** The example loads share routes, so a new one may look like another. Say it is separate. */
export const separate = async (enquiryId: number) => { for (const m of await query("select id from matches where enquiry_id=$1 and status='open'", [enquiryId])) await act(TARA, "match.decide", { id: m.id, decision: "different", why: "Checked by phone" }); };
/** A load with a quote sent to its vendor. The price is worked out by hand from a partner's quotation, so it never depends on the rate card. */
export async function quoted(w: Wanted & { cost?: number; price?: number } = {}) {
  const e = await enquiry(w); await separate(e.id); const q = await act(TARA, "quote.create", { load_id: e.load_id, manual_cost: w.cost ?? COST, manual_source: "Garuda Roadways", price: w.price }, w.price ? "Agreed by phone" : "");
  await act(TARA, "quote.send", { id: q.id, vendor_ids: [w.vendor ?? 1] }); return { id: e.load_id as number, ref: e.load_ref as string, enquiry: e.id as number, quote: q.id as number, vendor: w.vendor ?? 1, total: q.total as number };
}
export const booking = (l: { id: number; vendor: number }, o: Row = {}) => ({ load_id: l.id, vendor_id: l.vendor, shipper_name: `Shipper ${l.id}`, acceptance: "We accept your price. Please go ahead.", ...o });
export async function booked(w: Parameters<typeof quoted>[0] & { book?: Row } = {}) { const l = await quoted(w), b = await act(TARA, "booking.create", booking(l, w.book)); return { ...l, booking: b.id as number, advance: b.advance as number }; }
export async function planned(w: Parameters<typeof booked>[0] & { partner?: string; agreed?: number } = {}) {
  const l = await booked(w), at = await load(l.id);
  const g = await act(TARA, "leg.save", { load_id: l.id, mode: "road", partner_id: await partner(w.partner ?? "Garuda Roadways"), from_id: at.origin_id, to_id: at.dest_id, planned_start: new Date(Date.now() + 864e5), planned_end: new Date(Date.now() + 4 * 864e5), agreed_cost: w.agreed ?? COST });
  return { ...l, leg: g.id as number };
}
/** Every paper verified and every check done, for one phase or both. */
export async function papers(id: number, phase = "dispatch") {
  for (const d of await query("select * from load_documents where load_id=$1 and phase=$2 and status<>'verified'", [id, phase])) { await act(TARA, "paper.record", { load_id: id, kind: d.kind, number: `NO-${d.id}` }); await act(TARA, "paper.verify", { id: d.id, ok: true }); }
  for (const k of await query("select id from load_checks where load_id=$1 and phase=$2 and not done", [id, phase])) await act(TARA, "check.done", { id: k.id });
}
export async function moving(w: Parameters<typeof planned>[0] = {}) { const l = await planned(w); await papers(l.id); await act(TARA, "leg.release", { id: l.leg, vehicle_no: "MH01AB1234" }); return l; }
export async function delivered(w: Parameters<typeof planned>[0] = {}) { const l = await moving(w); await papers(l.id, "delivery"); await act(TARA, "leg.finish", { id: l.leg, received_by: "Store keeper" }); return l; }
export async function invoiced(w: Parameters<typeof planned>[0] = {}) { const l = await delivered(w), i = await act(OMAR, "invoice.create", { load_id: l.id }); return { ...l, invoice: i.id as number, owed: i.total as number }; }

/* ---------------------------------- Rules and sailings ---------------------------------- */
/** A sailing from Mumbai to Dubai with room to share. */
export async function sailing(o: Row = {}) {
  const [from, to] = [await place(o.from ?? "Mumbai (Nhava Sheva)"), await place(o.to ?? "Jebel Ali (Dubai)")], at = (d: number) => new Date(Date.now() + d * 864e5).toISOString(), { from: _f, to: _t, leaves = 12, ...rest } = o;
  return (await act(TARA, "voyage.save", { name: `Test ship ${++n}`, mode: "sea", partner_id: await partner("Marigold Ocean Services"), stops: [{ location_id: from, eta: at(leaves - 1), etd: at(leaves), cutoff: at(leaves - 2) }, { location_id: to, eta: at(leaves + 5), etd: at(leaves + 6) }], capacity_t: 100, capacity_cbm: 1000, cost_per_t: 2000, ...rest })).id as number;
}
export const TO_DUBAI: Wanted = { from: "Pune", to: "Jebel Ali (Dubai)", cargo: "General packed cargo", quantity: 40, weight_t: 40, volume_cbm: 60 };
