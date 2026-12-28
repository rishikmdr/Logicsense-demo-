import { beforeAll, describe, expect, it } from "vitest";
import { listCommands, listViews } from "../../lib/work";
import { Problem, read } from "../../lib/core";
import { ALL_PERMISSIONS, STARTER_PERSONAS } from "../../lib/permissions";
import { act, ASHA, booked, delivered, enquiry, EVERYONE, FARAH, invoiced, JAY, load, look, MEERA, moving, NISHA, OMAR, one, person, planned, quoted, query, raw, refused, sailing, TARA, TO_DUBAI, withOnly } from "./help";

const listOf = (p: string | string[] | null) => (p == null ? [] : Array.isArray(p) ? p : [p]);
/** These are for every signed-in person. Each one checks for itself whose record it is. */
const OPEN = { commands: ["approval.refuse", "password.change", "handover.read"], views: ["lists", "counts", "search", "decisions", "handover", "agents"] };
/** Something real to open in every view. */
const PARAMS: Record<string, Record<string, string>> = {};
beforeAll(async () => {
  const l = await invoiced(), m = await moving(), e = await quoted(), [msg] = await query("select id from messages where direction='in' order by id limit 1"), v = await sailing(), sea = await enquiry(TO_DUBAI);
  await act(TARA, "space.propose", { load_id: sea.load_id, voyage_id: v }); await act(OMAR, "bill.record", { leg_id: m.leg, number: "P-1", billed: 150_000 });
  Object.assign(PARAMS, { load: { id: String(l.id) }, message: { id: String(msg.id) }, price: { id: String(e.id) }, space: { id: String(sea.load_id) }, vendor: { id: "1" }, partner: { id: "1" }, invoice: { id: String(l.invoice) }, quote: { id: String(e.quote) }, "voyage.fits": { id: String(v) }, search: { q: "steel" }, agents: { load: String(l.id) }, "company.behind": { what: "attention" } });
});

describe("every action needs its permission", () => {
  it("only the known few are open to everyone", () => { expect(listCommands().filter((c) => !listOf(c.permission).length).map((c) => c.name).sort()).toEqual([...OPEN.commands].sort()); });
  it.each(listCommands().filter((c) => c.permission).map((c) => [c.name, listOf(c.permission)] as const))("%s", async (name, needs) => {
    for (const p of needs) expect(ALL_PERMISSIONS).toContain(p);
    const without = withOnly(ALL_PERMISSIONS.filter((p) => !needs.includes(p))); await refused(raw(without, name, {}), 403, /You don't have permission/);
    // With the permission, the person gets as far as the details of the request.
    await raw(withOnly([...needs]), name, {}).catch((e) => { if (!(e instanceof Problem)) throw e; expect(e.message).not.toMatch(/You don't have permission/); });
  });
  it("wrong names, and a person who must choose a password first", async () => { await refused(raw(TARA, "no.such"), 404); await refused(raw(withOnly(ALL_PERMISSIONS, { must_change_password: true }), "note.add"), 403, /new password/); await refused(read("loads", withOnly(ALL_PERMISSIONS, { must_change_password: true }), {}), 403); });
});
describe("every view needs its permission", () => {
  it("only the known few are open to everyone", () => { expect(listViews().filter((v) => !listOf(v.permission).length).map((v) => v.name).sort()).toEqual([...OPEN.views].sort()); });
  it.each(listViews().filter((v) => v.permission).map((v) => [v.name, listOf(v.permission)] as const))("%s", async (name, needs) => {
    await refused(look(withOnly(ALL_PERMISSIONS.filter((p) => !needs.includes(p))), name, PARAMS[name]), 403); for (const p of needs) expect(ALL_PERMISSIONS).toContain(p);
  });
  it("every view opens for the chief executive with real data", async () => { for (const { name } of listViews()) if (name !== "admin") expect(await look(EVERYONE.chief, name, PARAMS[name]), name).toBeTruthy(); expect(await look(JAY, "admin")).toBeTruthy(); });
});

/* ---------------------------------- Profit ---------------------------------- */
const SECRET = /(^|_)(cost|costs|margin|profit|saving|savings|margin_pct|cost_inr|saving_inr)(_|$)/i;
/** Every place in the answer where a cost, margin, profit or saving shows. */
function leaks(x: unknown, at = ""): string[] {
  if (Array.isArray(x)) return x.flatMap((y, i) => leaks(y, `${at}[${i}]`)); if (!x || typeof x !== "object" || x instanceof Date) return [];
  return Object.entries(x).flatMap(([k, v]) => [...(SECRET.test(k) && v != null && typeof v !== "boolean" && !(Array.isArray(v) && !v.length) ? [`${at}.${k}`] : []), ...leaks(v, `${at}.${k}`)]);
}
/** The permission that opens these is itself about these costs. */
const ALLOWED: Record<string, { needs: string; keys: RegExp }[]> = { fleet: [{ needs: "fleet.manage", keys: /./ }], admin: [{ needs: "admin.setup", keys: /settings|margin/ }], rates: [{ needs: "rates.manage", keys: /./ }], company: [{ needs: "target.edit", keys: /targets/ }, { needs: "admin.setup", keys: /targets/ }] };
describe("cost, margin, profit and saving stay hidden", () => {
  it("the check itself finds them for someone who may see them", async () => { expect(leaks(await look(TARA, "load", PARAMS.load)).length).toBeGreaterThan(0); expect(leaks(await look(TARA, "price", PARAMS.price)).length).toBeGreaterThan(0); });
  it.each(listViews().map((v) => v.name))("%s", async (name) => {
    const all = withOnly(ALL_PERMISSIONS.filter((p) => p !== "profit.view")), people = [all, ...(await Promise.all(Object.values(EVERYONE).map(person)))].filter((u) => !u.permissions.includes("profit.view"));
    for (const u of people) {
      const seen = await look(u, name, PARAMS[name]).catch((e) => { if (e instanceof Problem && e.status === 403) return null; throw e; });
      expect(leaks(seen).filter((k) => !(ALLOWED[name] ?? []).some((a) => u.permissions.includes(a.needs) && a.keys.test(k))), `${name} for ${u.personas}`).toEqual([]);
    }
  });
  it("the numbers don't slip out in words either", async () => {
    const cost = 123_457, l = await delivered({ cost, agreed: cost }), nisha = await person(NISHA), said = (x: unknown) => /(?<![\d.])1,?23,?457(?!\d)/.test(JSON.stringify(x));
    for (const [name, p] of [["load", { id: String(l.id) }], ["loads", {}], ["monitor", {}], ["day", {}], ["agents", { load: String(l.id) }], ["search", { q: l.ref }], ["partner", { id: "1" }]] as const) expect(said(await read(name, nisha, p)), name).toBe(false);
    expect(said(await look(TARA, "load", { id: String(l.id) }))).toBe(true);
  });
  it("no action hands a cost back to someone who may not see it", async () => { const l = await enquiry(), q = await raw(NISHA, "quote.create", { load_id: l.load_id, manual_cost: 50_000, manual_source: "Phone call" }); expect(leaks(q)).toEqual([]); const e = await refused(raw(NISHA, "quote.create", { load_id: l.load_id, manual_cost: 50_000, manual_source: "Phone call", price: 50_100 }, "Try"), 428).catch((x) => x); expect(JSON.stringify([e.message, e.extra])).not.toMatch(/50,?000|0\.2/); });
  it("only personas that say so can see profit", () => { expect(STARTER_PERSONAS.filter((p) => p.permissions.includes("profit.view")).map((p) => p.name)).toEqual(["Operations head", "Vice president", "Chief executive"]); });
});

/* ---------------------------------- Branches ---------------------------------- */
describe("people see and change only their own branch's loads", () => {
  it("another branch's load can't be opened, changed or found", async () => {
    const l = await booked(); await query("update loads set branch_id=1, owner_id=$2, title='Zebra cargo' where id=$1", [l.id, ASHA]); await query("update enquiries set branch_id=1 where id=$1", [l.enquiry]);
    expect((await look(ASHA, "load", { id: String(l.id) })).ref).toBe(l.ref); await refused(look(MEERA, "load", { id: String(l.id) }), 404); await refused(look(MEERA, "price", { id: String(l.id) }), 404);
    for (const [name, p] of [["loads", {}], ["search", { q: "Zebra" }], ["monitor", {}], ["enquiries", {}], ["decisions", {}], ["day", {}], ["alerts", {}]] as const) expect(JSON.stringify(await look(MEERA, name, p)), name).not.toContain("Zebra");
    await refused(act(MEERA, "note.add", { load_id: l.id, body: "Hello" }), 404); await refused(act(MEERA, "booking.create", { load_id: l.id, vendor_id: 1, acceptance: "Yes please", shipper_name: "A" }), 404); await refused(act(MEERA, "load.confirm_quantity", { id: l.id, quantity: 5, how: "Phone" }), 404);
    // Someone who sees money only for their own branch can't reach this one's invoice either.
    const near = withOnly(["load.view", "money.view", "money.invoice", "money.bill"], { id: MEERA, branch_id: 2 }), i = await booked({ book: { payment_basis: "advance" } }), [adv] = await query("select id from invoices where load_id=$1", [i.id]); await query("update loads set branch_id=1, owner_id=$2 where id=$1", [i.id, ASHA]);
    await refused(act(near, "payment.receive", { invoice_id: adv.id, amount: 5 }), 404); await refused(look(near, "invoice", { id: String(adv.id) }), 404); expect(JSON.stringify(await look(near, "money"))).not.toContain(i.ref);
  });
  it("every load an executive is listed belongs to their branch or to them", async () => { const ids = (await look(MEERA, "loads", {})).rows?.map((r: any) => r.id) ?? (await look(MEERA, "loads", {})).map((r: any) => r.id); expect(ids.length).toBeGreaterThan(0); expect(await query("select id from loads where id=any($1) and branch_id<>2 and owner_id is distinct from 3", [ids])).toEqual([]); });
  it("a vendor's quote never names another vendor", async () => {
    const l = await quoted(), e = await enquiry({ vendor: 2 }); if ((await load(e.load_id)).stage === "enquiry") await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Same cargo" });
    const q = await act(TARA, "quote.create", { load_id: l.id, manual_cost: 100_000, manual_source: "Phone call" }); await act(TARA, "quote.send", { id: q.id, vendor_ids: [1, 2] });
    const names = (await query("select id, name from vendors where id in (1,2) order by id")).map((v) => v.name as string); for (const [vid, other] of [[1, names[1]], [2, names[0]]] as const) for (const m of await query("select body, subject from messages where direction='out' and load_id=$1 and vendor_id=$2", [l.id, vid])) expect(m.body + m.subject).not.toContain(other);
  });
  it("supervisors see every branch, and a planned load's cost stays hidden from the senior supervisor", async () => { const l = await planned(); expect((await look(NISHA, "load", { id: String(l.id) })).id).toBe(l.id); expect(leaks(await look(FARAH, "load", { id: String(l.id) }))).toEqual([]); expect((await one("select agreed_cost c from legs where id=$1", [l.leg])).c).toBeGreaterThan(0); });
});
