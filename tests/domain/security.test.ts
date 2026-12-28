import { deflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { currentUser, signIn, signOut } from "../../lib/auth";
import { sheetRows } from "../../lib/excel";
import { acceptedFile } from "../../lib/guard";
import { received } from "../../lib/http";
import { ALL_PERMISSIONS } from "../../lib/permissions";
import { listCommands, listViews } from "../../lib/work";
import { POST as authRoute } from "../../app/api/auth/route";
import { GET as fileRoute } from "../../app/api/files/[id]/route";
import { POST as intakeRoute } from "../../app/api/intake/[source]/route";
import { GET as viewRoute } from "../../app/api/view/[name]/route";
import { act, ASHA, booked, delivered, enquiry, invoiced, IRA, JAY, look, MEERA, moving, OMAR, one, person, planned, query, quoted, raw, refused, sailing, TARA, TO_DUBAI, withOnly } from "./help";

const at = (path: string, init: RequestInit = {}) => new Request(`http://app.test${path}`, { ...init, headers: { host: "app.test", ...(init.headers ?? {}) } });
const send = (path: string, b: unknown, headers = {}) => at(path, { method: "POST", body: JSON.stringify(b), headers });
const with_ = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
let n = 0; const newPerson = async (o = {}) => { n++; const email = `sec${n}@example.com`; const { id } = await act(JAY, "user.save", { name: `Sec ${n}`, email, branch_id: 1, persona_ids: [1], password: "first pass 123", ...o }); await query("update users set must_change_password=false where id=$1", [id]); return { id: id as number, email }; };
const persona = async (permissions: string[]) => (await act(JAY, "persona.save", { name: `Persona ${++n}`, permissions, home: "loads" })).id as number;
beforeEach(() => signOut()); afterEach(() => { process.env.DEMO_DATA = "on"; vi.unstubAllEnvs(); });

/* ---------------------------------- Another branch ---------------------------------- */
/** Everything a person can do, except seeing every branch. */
const near = withOnly(ALL_PERMISSIONS.filter((p) => p !== "load.view_all"), { id: MEERA, branch_id: 2, branch: "Delhi" });
/** One record of every kind, all in another branch. */
const far: Record<string, number> = {}; const T = "Zebra cargo";
beforeAll(async () => {
  const done = await invoiced(), move = await moving(), plan = await planned(), book = await booked(), quote = await quoted(), fresh = await enquiry(), other = await enquiry(), sea = await enquiry(TO_DUBAI), voyage = await sailing();
  const id = async (sql: string, p: unknown[]) => { const r = await one(sql, p); if (!r) throw new Error(`Nothing for: ${sql}`); return r.id as number; };
  const bill = await act(OMAR, "bill.record", { leg_id: move.leg, number: "FAR-1", billed: 150_000 }), charge = await act(TARA, "charge.add", { load_id: move.id, kind: "Truck waiting", amount: 500, bill_vendor: true }), space = await act(TARA, "space.propose", { load_id: sea.load_id, voyage_id: voyage }).then(() => id("select id from allocations where load_id=$1", [sea.load_id]));
  await act(OMAR, "payment.receive", { invoice_id: done.invoice, amount: 5, method: "bank", reference: "FAR" }); await act(TARA, "claim.open", { load_id: done.id, kind: "Damage", against: "us", amount: 10, description: "Wet boxes" });
  await act(TARA, "alert.raise", { load_id: move.id, title: "Late truck", detail: "Traffic", severity: "warning" });
  const m = await act(TARA, "message.add", { channel: "phone", sender_name: "Far caller", body: "Far message about 5 tonnes of steel" }), msg = m.id as number;
  await query("delete from matches where enquiry_id=$1", [fresh.id]); const match = await id("insert into matches(enquiry_id, load_id, verdict, sureness, judged_by, status) values ($1,$2,'unsure','not sure','built-in reader','open') returning id", [fresh.id, other.load_id]);
  const ask = await id("insert into approvals(rule_key, command, args, title, reason, requested_by, needs_permission, load_id) values ('price_below_margin','note.add','{}','Far','Far',$1,'price.approve',$2) returning id", [ASHA, done.id]).catch(async () => { throw new Error("approvals columns changed"); });
  Object.assign(far, { done: done.id, move: move.id, plan: plan.id, book: book.id, quoteLoad: quote.id, fresh: fresh.load_id, freshEnquiry: fresh.id, sea: sea.load_id, voyage, space, bill: bill.id, charge: charge?.id ?? await id("select id from charges where load_id=$1", [move.id]), invoice: done.invoice, msg, match, ask,
    quote: quote.quote, sent: await id("select id from messages where direction='out' and load_id=$1 limit 1", [quote.id]), moveLeg: move.leg, planLeg: plan.leg, recipient: await id("select id from quote_recipients where quote_id=$1", [quote.quote]), payment: await id("select id from payments where invoice_id=$1", [done.invoice]), claim: await id("select id from claims where load_id=$1", [done.id]), alert: await id("select id from alerts where load_id=$1 order by id desc limit 1", [move.id]), paper: await id("select id from load_documents where load_id=$1 limit 1", [plan.id]), check: await id("select id from load_checks where load_id=$1 and not done limit 1", [plan.id]) });
  const loads = [done.id, move.id, plan.id, book.id, quote.id, fresh.load_id, other.load_id, sea.load_id];
  await query("update loads set branch_id=1, owner_id=$2, supervisor_id=null, title=$3 where id=any($1)", [loads, ASHA, T]); await query("update enquiries set branch_id=1, owner_id=$2 where load_id=any($1)", [loads, ASHA]); await query("update alerts set branch_id=1 where load_id=any($1)", [loads]); await query("update messages set branch_id=1, owner_id=$2 where id=$1", [msg, ASHA]);
});
const TEXT = "Checked by phone";
const REACH: Record<string, () => object> = {
  "message.assign": () => ({ id: far.msg, user_id: MEERA }), "message.set_aside": () => ({ id: far.msg, why: TEXT }), "message.reply": () => ({ id: far.msg, body: TEXT }), "message.read": () => ({ id: far.msg }), "message.check_again": () => ({ id: far.sent }),
  "enquiry.update": () => ({ id: far.freshEnquiry, cargo_text: "Mine now" }), "enquiry.compare": () => ({ id: far.freshEnquiry }), "enquiry.ask": () => ({ id: far.freshEnquiry, body: TEXT }), "enquiry.close": () => ({ id: far.freshEnquiry, as: "lost", why: TEXT }), "enquiry.reopen": () => ({ id: far.freshEnquiry, why: TEXT }),
  "match.decide": () => ({ id: far.match, decision: "different", why: TEXT }), "load.join": () => ({ from_id: far.fresh, to_ref: "LD-0001", why: TEXT }), "load.separate": () => ({ enquiry_id: far.freshEnquiry, why: TEXT }),
  "load.confirm_quantity": () => ({ id: far.fresh, quantity: 5, how: "Phone" }), "load.ask_quantity": () => ({ id: far.fresh }), "load.update": () => ({ id: far.fresh, title: "Mine" }), "load.assign": () => ({ id: far.fresh, owner_id: MEERA }), "load.split": () => ({ id: far.fresh, batches: [10, 10] }), "load.end": () => ({ id: far.fresh, as: "lost", why: TEXT }), "load.close": () => ({ id: far.done }),
  "note.add": () => ({ load_id: far.fresh, body: TEXT }), "quote.create": () => ({ load_id: far.fresh, manual_cost: 50_000, manual_source: "Phone" }), "quote.send": () => ({ id: far.quote, vendor_ids: [1] }), "quote.response": () => ({ recipient_id: far.recipient, response: "accepted", note: TEXT }), "booking.create": () => ({ load_id: far.quoteLoad, vendor_id: 1, acceptance: "Yes please go ahead", shipper_name: "A" }), "load.prefer_vendor": () => ({ load_id: far.quoteLoad, vendor_id: 1, why: TEXT }),
  "space.propose": () => ({ load_id: far.sea, voyage_id: far.voyage }), "space.decide": () => ({ id: far.space, approve: true, why: TEXT }), "space.release": () => ({ id: far.space, why: TEXT }),
  "leg.save": () => ({ load_id: far.book, mode: "road", partner_id: 1, from_id: 1, to_id: 2, planned_start: new Date(Date.now() + 864e5), planned_end: new Date(Date.now() + 2 * 864e5) }), "plan.from_quote": () => ({ load_id: far.book }), "leg.remove": () => ({ id: far.planLeg }), "leg.release": () => ({ id: far.planLeg, vehicle_no: "MH01AB1234" }),
  "track.add": () => ({ leg_id: far.moveLeg, type: "position", place: "Pune" }), "track.read": () => ({ leg_id: far.moveLeg, body: "Truck reached Pune" }), "leg.finish": () => ({ id: far.moveLeg, received_by: "Store" }), "leg.part": () => ({ id: far.moveLeg, quantity: 1, received_by: "Store" }), "leg.handover": () => ({ id: far.moveLeg, partner_id: 2, at_id: 1, old_cost: 1, new_cost: 1, why: TEXT }), "partner.ask": () => ({ leg_id: far.moveLeg, body: TEXT }), "vendor.tell": () => ({ load_id: far.move, body: TEXT }),
  "alert.take": () => ({ id: far.alert }), "alert.resolve": () => ({ id: far.alert, how: TEXT }), "alert.raise": () => ({ load_id: far.move, title: "Hello there", severity: "warning" }),
  "paper.record": () => ({ load_id: far.plan, kind: "Lorry receipt", number: "1" }), "paper.verify": () => ({ id: far.paper, ok: true }), "check.done": () => ({ id: far.check, done: true }),
  "invoice.create": () => ({ load_id: far.done }), "invoice.cancel": () => ({ id: far.invoice, why: TEXT }), "invoice.credit": () => ({ id: far.invoice, amount: 1, why: TEXT }), "payment.receive": () => ({ invoice_id: far.invoice, amount: 1 }), "payment.undo": () => ({ id: far.payment, why: TEXT }),
  "bill.record": () => ({ leg_id: far.moveLeg, number: "X-1", billed: 5 }), "bill.decide": () => ({ id: far.bill, approve: true, amount: 1, why: TEXT }), "bill.pay": () => ({ bill_id: far.bill, amount: 1 }),
  "charge.add": () => ({ load_id: far.move, kind: "Truck waiting", amount: 5 }), "charge.change": () => ({ id: far.charge, amount: 1, bill_vendor: true, why: TEXT }), "charge.remove": () => ({ id: far.charge, why: TEXT }), "charge.invoice": () => ({ load_id: far.move }),
  "claim.open": () => ({ load_id: far.move, kind: "Damage", against: "us", amount: 5, description: "Wet boxes" }), "claim.update": () => ({ id: far.claim, status: "rejected", settled: 0, why: TEXT }), "approval.refuse": () => ({ id: far.ask, note: TEXT }),
  "enquiry.create": () => ({ message_id: far.msg, vendor_id: 1, cargo_type_id: 1, cargo_text: "Steel", quantity: 5, unit: "tonne", origin_id: 1, dest_id: 2 }),
};
/** Company-wide records, or a person's own. No load, message or enquiry of a branch can be named in them. */
const SHARED = ["message.add", "partner.save", "partner.paper", "voyage.save", "persona.save", "persona.remove", "user.save", "password.change", "rule.save", "cargo.save", "branch.save", "place.save", "settings.save", "target.save", "rate.save", "surcharge.save", "vendor.save", "key.create", "key.stop", "handover.write", "handover.read", "vehicle.save", "fuel.add", "service.add", "ask"];
describe("another branch's records can't be reached by number", () => {
  it("every action is either tried here or known to be company-wide", () => { expect([...Object.keys(REACH), ...SHARED].sort()).toEqual(listCommands().map((c) => c.name).sort()); });
  it.each(Object.keys(REACH))("%s", async (name) => { const e = await raw(near, name, REACH[name](), "Trying").then(() => null, (x) => x); expect(e, "it went through").toBeTruthy(); expect([403, 404], e.message).toContain(e.status); expect(e.message).not.toContain(T); });
  // The company view is of the whole company by design, for people an administrator trusts with it.
  it.each(listViews().map((v) => v.name).filter((n) => n !== "company.loads"))("view %s", async (name) => {
    const ids: Record<string, Record<string, unknown>[]> = { load: Object.values({ a: far.done, b: far.fresh, c: far.move }).map((id) => ({ id })), message: [{ id: far.msg }], price: [{ id: far.quoteLoad }], space: [{ id: far.sea }], invoice: [{ id: far.invoice }], quote: [{ id: far.quote }], "voyage.fits": [{ id: far.voyage }], voyages: [{ id: far.voyage }], vendor: [{ id: 1 }], partner: [{ id: 1 }], search: [{ q: "Zebra" }], agents: [{ load: far.done }], history: [{ limit: 5000 }, { load: far.done }], "company.behind": [{ what: "attention" }], alerts: [{ status: "all" }], money: [{ tab: "all" }] };
    for (const p of ids[name] ?? [{}]) { const seen = await look(near, name, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)]))).catch((e) => { expect([403, 404], e.message).toContain(e.status); return null; }); expect(JSON.stringify(seen) ?? "").not.toContain(T); }
  });
  it("messages sent to vendors and partners of another branch stay there", async () => {
    const sent = await query("select id from messages where direction='out' and load_id=$1", [far.quoteLoad]); expect(sent.length).toBeGreaterThan(0);
    for (const m of sent) { await refused(look(near, "message", { id: String(m.id) }), 404); expect((await look(ASHA, "message", { id: String(m.id) })).id).toBe(m.id); }
  });
});
describe("amounts in the history", () => {
  it("invoices and extra charges show only to people who see money or profit", async () => {
    const seen = async (u: Parameters<typeof look>[0]) => (await look(u, "history", { limit: "20000" })).rows.filter((r: any) => /^(invoice|charge|credit)\./.test(r.action)).length;
    expect(await seen(withOnly(ALL_PERMISSIONS))).toBeGreaterThan(0); expect(await seen(withOnly(ALL_PERMISSIONS.filter((p) => p !== "money.view" && p !== "profit.view")))).toBe(0);
  });
});

/* ---------------------------------- Who may give access ---------------------------------- */
describe("giving access", () => {
  const asIs = async (id: number, o = {}): Promise<Record<string, any> & { persona_ids: number[] }> => { const u = await one("select name, email, branch_id from users where id=$1", [id]), ps = await query("select persona_id id from user_personas where user_id=$1", [id]); return { id, ...u, persona_ids: ps.map((p) => p.id as number), ...o }; };
  it("nobody can raise their own access, not even an administrator", async () => {
    const chief = await one("select id from personas where name='Chief executive'"), me = await asIs(JAY), before = (await person(JAY)).permissions;
    await refused(act(JAY, "user.save", { ...me, persona_ids: [...me.persona_ids, chief.id] }), 403, /can't give yourself more/);
    const mine = await one("select * from personas where id=$1", [me.persona_ids[0]]); await refused(act(JAY, "persona.save", { id: mine.id, name: mine.name, permissions: [...mine.permissions, "profit.view"], home: mine.home }), 403, /can't give yourself more/);
    expect((await person(JAY)).permissions.sort()).toEqual(before.sort());
    await act(JAY, "user.save", { ...me, phone: "1" }); await refused(act(JAY, "user.save", { ...me, password: "another pass 1" }), 400, /your own password/);
  });
  it("a people manager gives only what they have, to people no further than themselves, in their branch", async () => {
    const hr = await persona(["admin.people", "load.view"]), low = await persona(["load.view"]), high = await persona(["load.view", "profit.view"]), boss = await newPerson({ persona_ids: [hr] }), p = await newPerson({ persona_ids: [low] });
    const own = await asIs(boss.id); await refused(act(boss.id, "user.save", { ...own, branch_id: own.branch_id === 2 ? 1 : 2 }), 403);
    await act(boss.id, "user.save", { ...(await asIs(p.id)), phone: "2" }); await act(boss.id, "user.save", { name: "Newcomer", email: `new${++n}@example.com`, branch_id: 1, persona_ids: [low], password: "first pass 123" });
    await refused(act(boss.id, "user.save", { ...(await asIs(p.id)), persona_ids: [high] }), 403, /don't have yourself/); await refused(act(boss.id, "user.save", { ...(await asIs(JAY)), password: "taken over 123" }), 403); await refused(act(boss.id, "persona.save", { name: "More", permissions: ["profit.view"], home: "loads" }), 403); await refused(act(boss.id, "persona.save", { id: low, name: "Low", permissions: ["load.view", "profit.view"], home: "loads" }), 403); await refused(act(boss.id, "persona.remove", { id: high }), 403);
    await refused(act(boss.id, "user.save", { ...(await asIs(p.id)), branch_id: 2 }), 403, /own branch/); expect((await person(p.id)).permissions).toEqual(["load.view"]);
  });
  it("the last person with every administration permission stays", async () => {
    const some = await persona(["admin.people"]), full = await persona(ALL_PERMISSIONS.filter((p) => p.startsWith("admin."))); await newPerson({ persona_ids: [some] });
    await refused(act(JAY, "user.save", { ...(await asIs(JAY)), persona_ids: [some] }), 409, /every administration permission/);
    const second = await newPerson({ persona_ids: [full] }); await act(second.id, "user.save", { ...(await asIs(JAY)), active: false }); await refused(act(second.id, "user.save", { ...(await asIs(second.id)), persona_ids: [some] }), 409); await act(second.id, "user.save", { ...(await asIs(JAY)), active: true });
  });
});

/* ---------------------------------- Sign-in ---------------------------------- */
const jar = async () => (await import("next/headers")).cookies();
describe("signing in and out", () => {
  const COOKIE = "logisense_session";
  it("a copied cookie stops working after signing out, a new password or switching the person off", async () => {
    const p = await newPerson(), row = async () => { const u = await one("select name, email from users where id=$1", [p.id]); return { id: p.id, ...u, branch_id: 1, persona_ids: [1] }; }, c = await jar(), enter = async (pw: string) => { await signIn(p.email, pw, "t"); expect((await currentUser())?.id).toBe(p.id); return c.get(COOKIE)!.value; };
    const again = async (t: string) => { c.set(COOKIE, t); return currentUser(); };
    let t = await enter("first pass 123"); await signOut(); expect(await again(t)).toBeNull();
    t = await enter("first pass 123"); await signOut(); const two = await enter("first pass 123"); expect(two).not.toBe(t);
    await act(JAY, "user.save", { ...(await row()), password: "second pass 123" }); expect(await again(two)).toBeNull(); await new Promise((r) => setTimeout(r, 5));
    t = await enter("second pass 123"); await act(JAY, "user.save", { ...(await row()), active: false }); await act(JAY, "user.save", { ...(await row()), active: true }); expect(await again(t)).toBeNull();
    await new Promise((r) => setTimeout(r, 5)); t = await enter("second pass 123"); expect(await again(t.replace(/^(\d+\.)?/, `${IRA}.`))).toBeNull();
  });
  it("an address nobody has is refused like a real one", async () => { for (let i = 0; i < 8; i++) await refused(signIn("ghost@example.com", "wrong", "t"), 401, /don't match/); await refused(signIn("ghost@example.com", "wrong", "t"), 429, /15 minutes/); });
  it("one connection can't try many people", async () => {
    const go = (i: number, from: string) => authRoute(send("/api/auth", { email: `many${i}@example.com`, password: "wrong" }, { "x-forwarded-for": `1.1.1.1, ${from}` })).then((r) => r.status); const seen: number[] = []; for (let i = 0; i < 52; i++) seen.push(await go(i, "203.0.113.9"));
    expect(seen.slice(0, 50).every((s) => s === 401)).toBe(true); expect(seen.at(-1)).toBe(429); expect(await go(99, "203.0.113.10")).toBe(401);
  });
  it("without the example data, its people can't enter in any way", async () => {
    const u = await one("select email from users where id=$1", [JAY]); process.env.DEMO_DATA = "off"; expect((await authRoute(send("/api/auth", { demo: JAY }))).status).toBeGreaterThanOrEqual(400); expect(await person(JAY)).toBeNull(); await refused(signIn(u.email, process.env.DEMO_PASSWORD ?? "demo", "t"), 401);
  });
});

/* ---------------------------------- Files and messages from outside ---------------------------------- */
/** A small Excel file with extra lines in its sheet or workbook. */
async function crafted(part: RegExp, change: (xml: string) => string) {
  const wb = new ExcelJS.Workbook(); wb.addWorksheet("A").addRows([["Name", "City"], ["One", "Pune"]]); const JSZip = (await import("jszip")).default, z = await JSZip.loadAsync(await wb.xlsx.writeBuffer() as any);
  for (const f of Object.keys(z.files).filter((x) => part.test(x))) z.file(f, change(await z.file(f)!.async("string"))); return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
describe("files", () => {
  it("a small Excel file can't unpack into a huge one", async () => { const f = await crafted(/sheet1\.xml$/, (x) => x + " ".repeat(40_000_000)); expect(f.length).toBeLessThan(200_000); await refused(sheetRows(f), 413, /too large/); });
  it("ranges of millions of cells are not walked through", async () => {
    const huge = "A1:XFD1048576", files = [await crafted(/sheet1\.xml$/, (x) => x.replace("</sheetData>", `</sheetData><mergeCells count="1"><mergeCell ref="${huge}"/></mergeCells>`)), await crafted(/sheet1\.xml$/, (x) => x.replace("</sheetData>", `</sheetData><dataValidations count="1"><dataValidation type="whole" sqref="${huge}"><formula1>1</formula1></dataValidation></dataValidations>`)), await crafted(/workbook\.xml$/, (x) => x.replace("</sheets>", `</sheets><definedNames><definedName name="N">A!$A$1:$XFD$1048576</definedName></definedNames>`))];
    for (const f of files) { const t = Date.now(); expect(await sheetRows(f)).toEqual([["Name", "City"], ["One", "Pune"]]); expect(Date.now() - t).toBeLessThan(1500); }
  });
  it("broken files are refused in words", async () => { for (const f of [Buffer.from("hello"), Buffer.concat([Buffer.from("PK"), deflateRawSync(Buffer.alloc(99))]), (await crafted(/none/, (x) => x)).subarray(0, 900)]) await refused(sheetRows(f), 400, /can't be opened/); });
  it("programs and pages are refused, whatever they are called", () => {
    const pdf = Buffer.from("%PDF-1.4"); expect(acceptedFile("bill.pdf", pdf)).toBe(true); expect(acceptedFile("photo.JPG", pdf)).toBe(true); for (const name of ["a.html", "a.svg", "a.exe", "a.pdf.js", "pdf", ".pdf.hta"]) expect(acceptedFile(name, pdf), name).toBe(false);
    expect(acceptedFile("bill.pdf", Buffer.from("MZ\x90\x00", "latin1"))).toBe(false); expect(acceptedFile("bill.pdf", Buffer.from("7f454c46", "hex"))).toBe(false);
  });
  it("a request is cut off at the limit even when it doesn't say its size", async () => {
    const flow = () => new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1000)); } }), req = new Request("http://app.test", { method: "POST", body: flow(), duplex: "half" } as RequestInit); expect(req.headers.get("content-length")).toBeNull(); await refused(received(req, 10_000), 413);
  });
});
describe("messages from outside", () => {
  const post = (key: string, m: object) => intakeRoute(send("/api/intake/message", { from: "someone@outside.test", text: "Need 5 tonnes moved", ...m }, { authorization: `Bearer ${key}` }), with_({ source: "message" }));
  it("a sender can't pass for a vendor by using its name", async () => {
    const { key } = await act(JAY, "key.create", { name: "Forwarder" }), v = await one("select * from vendors where email<>'' order by id limit 1");
    const fake = await (await post(key, { from_name: v.name })).json(), real = await (await post(key, { from_name: "x", from: v.email })).json(), who = async (id: number) => (await one("select vendor_id from messages where id=$1", [id])).vendor_id; expect(await who(fake.id)).toBeNull(); expect(await who(real.id)).toBe(v.id);
  });
  it("files that aren't accepted are left out, and the message says so", async () => {
    const { key } = await act(JAY, "key.create", { name: "Mailer" }), b64 = (s: string) => Buffer.from(s).toString("base64"), r = await (await post(key, { files: [{ name: "bad.html", type: "text/html", base64: b64("<script>alert(1)</script>") }, { name: "list.pdf", type: "application/pdf", base64: b64("%PDF-1.4") }] })).json();
    expect((await query("select name from files where message_id=$1", [r.id])).map((f) => f.name)).toEqual(["list.pdf"]); expect((await one("select body from messages where id=$1", [r.id])).body).toContain("File not kept: bad.html");
  });
  it("a flood is slowed down, for that key only", async () => {
    process.env.INTAKE_PER_MINUTE = "120";
    const a = (await act(JAY, "key.create", { name: "Loud" })).key, b = (await act(JAY, "key.create", { name: "Quiet" })).key; let last = 0; for (let i = 0; i < 121; i++) last = (await post(a, { id: "same" })).status; expect(last).toBe(429); expect((await post(b, {})).status).toBe(200);
  });
  it("a stopped key no longer works", async () => { const k = await act(JAY, "key.create", { name: "Old" }); await act(JAY, "key.stop", { id: k.id }); expect((await post(k.key, {})).status).toBe(401); });
});
describe("odd characters", () => {
  it("a hidden zero character is ignored, not a failure", async () => { await authRoute(send("/api/auth", { demo: TARA })); for (const [name, q] of [["loads", "q=ab%00c"], ["search", "q=%00steel"], ["history", "q=%00"]] as const) expect((await viewRoute(at(`/api/view/${name}?${q}`), with_({ name }))).status, name).toBe(200); });
});

/* ---------------------------------- One vendor must not learn about another ---------------------------------- */
describe("what a vendor receives", () => {
  it("a file of another branch's load can't be downloaded", async () => { const f = await one("insert into files(name, mime, size, data, load_id, sha256, uploaded_by) values ('x.txt','text/plain',1,'\\x61',$1,'x',$2) returning id", [far.done, ASHA]); await authRoute(send("/api/auth", { demo: MEERA })); expect((await fileRoute(at(`/api/files/${f.id}`), with_({ id: String(f.id) }))).status).toBe(404); });
  it("an invoice line never names another vendor", async () => {
    const other = await one("select name from vendors where id<>1 and status='active' order by id limit 1"), l = await delivered(); await act(TARA, "charge.add", { load_id: l.id, kind: "Truck waiting", amount: 900, bill_vendor: true, note: `Shared truck with ${other.name}` });
    await refused(act(OMAR, "invoice.create", { load_id: l.id, extra: [{ text: `Share of ${other.name}`, amount: 10 }] }), 409, /QA agent stopped/);
    const out = await raw(OMAR, "invoice.create", { load_id: l.id }), i = await one("select lines from invoices where id=$1", [(out.result as any).id]); expect(JSON.stringify(i.lines)).toContain("Truck waiting"); expect(JSON.stringify(i.lines)).not.toContain(other.name); expect(out.warnings.length).toBeGreaterThan(0);
  });
  it("a joined load's title, in another vendor's words, isn't on the invoice", async () => { const l = await invoiced({ text: "Copper rods" }); await query("update loads set title='Words of vendor two' where id=$1", [l.id]); const v = await look(OMAR, "invoice", { id: String(l.invoice) }); expect(JSON.stringify([v.load_title, v.lines])).not.toContain("Words of vendor two"); });
});
