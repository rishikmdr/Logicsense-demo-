import { beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../lib/auth";
import { Problem, SYSTEM } from "../../lib/core";
import { tx } from "../../lib/db";
import { storeMessage } from "../../lib/work/enquiries";
import { creditUsed } from "../../lib/work/pricing";
import { act, booked, booking, COST, delivered, enquiry, FARAH, invoiced, JAY, load, moving, NEEL, NISHA, OMAR, one, planned, query, quoted, raw, sailing, say, separate, TARA, TO_DUBAI } from "./help";

/** Things that happen at the same moment. In memory they queue up by themselves; the real proof is on Postgres, with TEST_DATABASE_URL. */
beforeAll(async () => { await query("update vendors set credit_limit=1000000000"); });
/** Start everything at once. Only plain refusals are fine: a technical failure is not. */
async function together<T>(...work: (() => Promise<T>)[]): Promise<{ won: T[]; lost: Problem[] }> {
  const all = await Promise.allSettled(work.map((w) => w())), won: T[] = [], lost: Problem[] = [];
  for (const r of all) if (r.status === "fulfilled") won.push(r.value); else if (r.reason instanceof Problem) lost.push(r.reason); else throw r.reason; return { won, lost };
}
const times = <T,>(n: number, f: (i: number) => Promise<T>) => together(...Array.from({ length: n }, (_, i) => () => f(i)));
const count = async (sql: string, ...p: unknown[]) => (await one(`select count(*) n from ${sql}`, p)).n as number;

describe("at the same moment", () => {
  it("two vendors are booked on one load: one wins", async () => {
    for (let round = 0; round < 3; round++) {
      const l = await quoted(), e = await enquiry({ vendor: 2 }); await separate(e.id); await act(TARA, "load.join", { from_id: e.load_id, to_ref: l.ref, why: "Same cargo" }); const q = await act(TARA, "quote.create", { load_id: l.id, manual_cost: COST, manual_source: "Phone call" }); await act(TARA, "quote.send", { id: q.id, vendor_ids: [1, 2] });
      const r = await together(() => act(TARA, "booking.create", booking(l, { vendor_id: 1 })), () => act(NISHA, "booking.create", booking(l, { vendor_id: 2 })), () => act(FARAH, "booking.create", booking(l, { vendor_id: 1 }))); expect(r.won.length).toBe(1); for (const x of r.lost) expect(x.message).toMatch(/booked this load first|already holds|just booked/); expect(await count("bookings where load_id=$1 and status='active'", l.id)).toBe(1);
      expect((await load(l.id)).vendor_id).toBe((await one("select vendor_id v from bookings where load_id=$1 and status='active'", [l.id])).v);
    }
  });
  it("the last batches of a split load arrive together, and the whole load is delivered", async () => {
    for (let round = 0; round < 6; round++) {
      const l = await booked({ quantity: 90, cost: COST }), at = await load(l.id); await act(TARA, "load.split", { id: l.id, batches: [30, 30, 30] }); const p = (await one("select id from partners where name='Garuda Roadways'")).id, legs: number[] = [];
      for (const k of await query("select id from loads where parent_id=$1 order by id", [l.id])) { const g = await act(TARA, "leg.save", { load_id: k.id, mode: "road", partner_id: p, from_id: at.origin_id, to_id: at.dest_id, agreed_cost: 1 }); await query("update load_documents set status='verified' where load_id=$1", [k.id]); await query("update load_checks set done=true where load_id=$1", [k.id]); await act(TARA, "leg.release", { id: g.id }); legs.push(g.id); }
      expect((await together(...legs.map((id) => () => act(TARA, "leg.finish", { id })))).won.length).toBe(3); expect((await load(l.id)).stage).toBe("delivered");
    }
  });
  it("two bookings can't both use the last of a vendor's credit, or the same container", async () => {
    const ls = [await quoted({ vendor: 8 }), await quoted({ vendor: 8 }), await quoted({ vendor: 8 })], used = await creditUsed((s, p) => query(s, p) as any, 8); await query("update vendors set credit_limit=$1 where id=8", [used + ls[0].total * 1.5]); expect((await times(3, (i) => act(TARA, "booking.create", booking(ls[i])))).won.length).toBe(1);
    const [a, b] = [await quoted({ vendor: 9 }), await quoted({ vendor: 10 })]; expect((await together(() => act(TARA, "booking.create", booking(a, { containers: ["RACE1234567"] })), () => act(NISHA, "booking.create", booking(b, { containers: ["RACE1234567"] })))).won.length).toBe(1);
  });
  it("shared space is never sold twice", async () => {
    const v = await sailing({ capacity_t: 100 }), es: { load_id: number }[] = []; for (let i = 0; i < 6; i++) es.push(await enquiry({ ...TO_DUBAI, quantity: 30, weight_t: 30, volume_cbm: 10 })); const r = await times(6, (i) => act(TARA, "space.propose", { load_id: es[i].load_id, voyage_id: v })); expect(r.won.length).toBe(3); expect((await one("select sum(weight_t) t from allocations where voyage_id=$1 and status<>'released'", [v])).t).toBe(90);
    const w = await sailing({ capacity_t: 100 }), one_ = await enquiry(TO_DUBAI); expect((await times(4, () => act(TARA, "space.propose", { load_id: one_.load_id, voyage_id: w }))).won.length).toBe(1);
  });
  it("two loads on one ship grow together: the ship never overfills", async () => { const v = await sailing({ capacity_t: 100 }), a = await enquiry(TO_DUBAI), b = await enquiry(TO_DUBAI); for (const e of [a, b]) await act(TARA, "space.propose", { load_id: e.load_id, voyage_id: v }); expect((await together(...[a, b].map((e) => () => act(TARA, "load.confirm_quantity", { id: e.load_id, quantity: 55, how: "By phone" })))).won.length).toBe(1); expect((await one("select sum(weight_t) t from allocations where voyage_id=$1 and status<>'released'", [v])).t).toBe(95); });
  it("money is received, paid and invoiced once", async () => {
    const l = await invoiced(); expect((await times(5, () => act(OMAR, "payment.receive", { invoice_id: l.invoice, amount: l.owed }))).won.length).toBe(1); expect((await one("select paid from invoices where id=$1", [l.invoice])).paid).toBe(l.owed); expect(await count("payments where invoice_id=$1", l.invoice)).toBe(1);
    const d = await delivered(); expect((await times(4, () => act(OMAR, "invoice.create", { load_id: d.id }))).won.length).toBe(1); expect(await count("invoices where load_id=$1", d.id)).toBe(1); const m = await moving(), b = await act(OMAR, "bill.record", { leg_id: m.leg, number: "RACE", billed: COST }); expect((await times(4, () => act(OMAR, "bill.pay", { bill_id: b.id, amount: COST }))).won.length).toBe(1);
    const [p] = await query("select id from payments where invoice_id=$1", [l.invoice]); expect((await times(3, () => act(OMAR, "payment.undo", { id: p.id, why: "Bounced" }))).won.length).toBe(1); expect((await one("select paid from invoices where id=$1", [l.invoice])).paid).toBe(0);
    const n = await moving(); const bills = await times(3, (i) => act(OMAR, "bill.record", { leg_id: n.leg, number: `SPLIT-${i}`, billed: COST })); expect(bills.won.filter((x) => !x.held).length).toBe(1);
  });
  it("one leg is released once, one load is split once, and one request is approved once", async () => {
    const { papers } = await import("./help"), l = await planned(); await papers(l.id); expect((await times(4, () => act(TARA, "leg.release", { id: l.leg }))).won.length).toBe(1); const s = await booked({ quantity: 10 }); expect((await times(3, () => act(TARA, "load.split", { id: s.id, batches: [5, 5] }))).won.length).toBe(1); expect(await count("loads where parent_id=$1", s.id)).toBe(2);
    const q = await quoted(), ask = await raw(NISHA, "booking.create", booking(q, { acceptance: "" }), "They will write"); expect(ask.approval).toBeGreaterThan(0); const r = await together(...[TARA, FARAH, NEEL, 14].map((u) => () => say(u, ask.approval))); expect(r.won.length).toBe(1); expect(await count("bookings where load_id=$1", q.id)).toBe(1);
  });
  it("two people join and separate the same enquiries without losing one", async () => {
    const mk = () => enquiry({ from: "Ludhiana", to: "Chennai", quantity: 60 }), a = await mk(), b = await mk(); const r = await together(() => act(TARA, "load.join", { from_id: a.load_id, to_ref: b.load_ref, why: "Same" }), () => act(NISHA, "load.join", { from_id: b.load_id, to_ref: a.load_ref, why: "Same" })); expect(r.won.length).toBe(1);
    const at = r.won[0].load_id; expect(await count("enquiries where load_id=$1", at)).toBe(2); expect((await together(...[a, b].map((e) => () => act(TARA, "load.separate", { enquiry_id: e.id, why: "Two loads" })))).won.length).toBe(1); expect(await count("enquiries e join loads l on l.id=e.load_id where e.id=any($1) and l.stage<>'cancelled'", [a.id, b.id])).toBe(2);
  });
  it("the same message arrives many times: it is stored once", async () => { const r = await times(8, () => tx((q) => storeMessage(q, { channel: "email", external_id: "race-1", sender_name: "Desk", sender_address: "race@example.com", body: "20 t steel", files: [{ name: "a.txt", mime: "text/plain", data: Buffer.from("x") }] } as any, SYSTEM))); expect(r.won.filter((x) => !x.repeat).length).toBe(1); expect(new Set(r.won.map((x) => x.id)).size).toBe(1); expect(await count("files where message_id=$1", r.won[0].id)).toBe(1); });
  it("one message becomes one enquiry", async () => { const m = await act(TARA, "message.add", { channel: "email", body: "20 t steel please" }); const r = await times(3, () => enquiryFrom(m.id)); expect(r.won.length).toBe(1); expect(await count("enquiries where message_id=$1", m.id)).toBe(1); });
  it("two administrators remove each other: one stays", async () => {
    const [admin] = await query("select id from personas where name='Administrator'"), { id } = await act(JAY, "user.save", { name: "Second Admin", email: "second@example.com", persona_ids: [admin.id], password: "first pass 123" }); await query("update users set must_change_password=false where id=$1", [id]); await query("update personas set permissions=permissions - 'admin.people' where id<>$1", [admin.id]); await query("delete from user_personas where persona_id=$1 and user_id<>all($2)", [admin.id, [JAY, id]]);
    const j = await one("select name, email from users where id=$1", [JAY]), second = { id, name: "Second Admin", email: "second@example.com" };
    for (let round = 0; round < 8; round++) {
      const r = await together(() => act(JAY, "user.save", { ...second, persona_ids: [1] }), () => act(id, "user.save", { id: JAY, ...j, persona_ids: [1] })); expect(r.won.length).toBe(1); expect(await count("user_personas where persona_id=$1", admin.id)).toBe(1);
      await query("insert into user_personas values ($1,$3),($2,$3) on conflict do nothing", [JAY, id, admin.id]);
    }
  });
  it("many guesses at once don't get past the sign-in limit", async () => { const u = await one("select email from users where id=5"); const r = await times(30, () => signIn(u.email, "wrong", "t")); expect(r.won.length).toBe(0); expect(r.lost.filter((x) => x.status === 401).length).toBe(8); expect(r.lost.filter((x) => x.status === 429).length).toBe(22); });
  it("numbers for loads and invoices never repeat", async () => { const made = (await times(12, () => enquiry())).won; expect(new Set(made.map((e: any) => e.load_ref)).size).toBe(12); });
});
async function enquiryFrom(message_id: number) { return act(TARA, "enquiry.create", { message_id, vendor_id: 1, cargo_type_id: null, cargo_text: "Steel", quantity: 20 }); }
