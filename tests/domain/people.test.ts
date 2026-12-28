import { createHmac } from "node:crypto";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { currentUser, signIn, signOut } from "../../lib/auth";
import { importRows, sheetRows, template, workbook } from "../../lib/excel";
import { ALL_PERMISSIONS } from "../../lib/permissions";
import { POST as authRoute } from "../../app/api/auth/route";
import { POST as cmdRoute } from "../../app/api/cmd/[name]/route";
import { GET as exportRoute } from "../../app/api/export/[kind]/route";
import { GET as fileRoute } from "../../app/api/files/[id]/route";
import { POST as filesRoute } from "../../app/api/files/route";
import { POST as importRoute } from "../../app/api/import/[kind]/route";
import { POST as intakeRoute } from "../../app/api/intake/[source]/route";
import { GET as viewRoute } from "../../app/api/view/[name]/route";
import { act, ASHA, booked, JAY, look, MEERA, NISHA, OMAR, one, person, query, raw, refused, TARA } from "./help";

const at = (path: string, init: RequestInit = {}) => new Request(`http://app.test${path}`, { ...init, headers: { host: "app.test", ...(init.headers ?? {}) } });
const send = (path: string, b: unknown, headers = {}) => at(path, { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b), headers });
const with_ = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
const enter = async (id: number) => { const r = await authRoute(send("/api/auth", { demo: id })); expect(r.status).toBe(200); };
let n = 0; const newPerson = async (o = {}) => { n++; const email = `person${n}@example.com`; const { id } = await act(JAY, "user.save", { name: `Person ${n}`, email, branch_id: 1, persona_ids: [1], password: "first pass 123", ...o }); return { id: id as number, email }; };
beforeEach(() => signOut());

describe("signing in", () => {
  it("a right password lets a person in, and a new person first chooses their own", async () => {
    const p = await newPerson(); await refused(signIn(p.email, "wrong", "t"), 401, /don't match/); await refused(signIn("nobody@example.com", "wrong", "t"), 401, /don't match/); expect((await signIn(` ${p.email.toUpperCase()} `, "first pass 123", "t")).must_change_password).toBe(true); expect((await currentUser())?.id).toBe(p.id); await refused(look(p.id, "loads"), 403, /new password/);
    await refused(act(p.id, "password.change", { current: "nope", next: "second pass 1" }), 400); await refused(act(p.id, "password.change", { current: "first pass 123", next: "short" }), 400, /at least 10/); await act(p.id, "password.change", { current: "first pass 123", next: "second pass 1" }); expect((await currentUser())?.must_change_password).toBe(false); await look(p.id, "loads"); await signOut(); expect(await currentUser()).toBeNull();
  });
  it("too many wrong passwords lock the account, even for the right one, until time or an administrator frees it", async () => {
    const p = await newPerson(); for (let i = 0; i < 7; i++) await refused(signIn(p.email, "wrong", "t"), 401); await refused(signIn(p.email, "wrong", "t"), 401); await refused(signIn(p.email, "first pass 123", "t"), 429, /15 minutes/);
    await query("update users set locked_until=now()-interval '1 second' where id=$1", [p.id]); await refused(signIn(p.email, "wrong", "t"), 401); await signIn(p.email, "first pass 123", "t"); expect((await one("select failed_logins f from users where id=$1", [p.id])).f).toBe(0);
  });
  it("switched-off people lose access at once", async () => { const p = await newPerson(); await signIn(p.email, "first pass 123", "t"); await act(JAY, "user.save", { id: p.id, name: "Gone", email: p.email, persona_ids: [1], active: false }); expect(await currentUser()).toBeNull(); await refused(signIn(p.email, "first pass 123", "t"), 401); });
  it("quick sign-in works only for the example people", async () => { await act(JAY, "user.save", { name: "Real person", email: "real@company.test", persona_ids: [1], password: "first pass 123" }); const u = await one("select id from users where email='real@company.test'"); expect((await authRoute(send("/api/auth", { demo: u.id }))).status).toBe(404); expect((await authRoute(send("/api/auth", { demo: "x" }))).status).toBe(404); });
});
describe("personas and people", () => {
  it("a persona decides what a person can do, at once", async () => {
    const { id } = await act(JAY, "persona.save", { name: "Reader", permissions: ["load.view"], home: "loads" }), p = await newPerson({ persona_ids: [id] }); await query("update users set must_change_password=false where id=$1", [p.id]); await look(p.id, "loads"); await refused(look(p.id, "money"), 403);
    await act(JAY, "persona.save", { id, name: "Reader", permissions: ["load.view", "money.view"], home: "loads" }); await look(p.id, "money"); await refused(act(JAY, "persona.remove", { id }), 409, /1 person has/); await refused(act(JAY, "persona.save", { name: "Bad", permissions: ["load.everything"] }), 400, /Unknown permission/); await refused(act(JAY, "persona.save", { name: "Reader", permissions: [] }), 409, /already exists/);
    await act(JAY, "persona.save", { id, name: "Reader", permissions: ["load.view"], active: false }); expect((await person(p.id)).permissions).toEqual([]);
  });
  it("the last administrator can't be removed in any way", async () => {
    const j = await one("select * from users where id=$1", [JAY]), admin = await one("select * from personas where name='Administrator'"); await query("delete from user_personas where persona_id=$1 and user_id<>$2", [admin.id, JAY]); await query("update personas set permissions=permissions - 'admin.people' where id<>$1", [admin.id]);
    const save = { id: JAY, name: j.name, email: j.email, persona_ids: [1] }; await refused(act(JAY, "user.save", save), 409, /At least one active person/); await refused(act(JAY, "user.save", { ...save, active: false }), 400, /your own account/); await refused(act(JAY, "persona.save", { id: admin.id, name: "Administrator", permissions: ["load.view"] }), 409); await refused(act(JAY, "persona.save", { id: admin.id, name: "Administrator", permissions: ALL_PERMISSIONS, active: false }), 409); expect((await person(JAY)).permissions).toContain("admin.people");
    const two = await newPerson({ persona_ids: [admin.id] }); await query("update users set must_change_password=false where id=$1", [two.id]); await act(two.id, "user.save", save); await act(two.id, "user.save", { ...save, persona_ids: [admin.id] });
  });
  it("a person with open work can be switched off, with a warning", async () => { const l = await booked(), p = await newPerson(); await query("update loads set owner_id=$2 where id=$1", [l.id, p.id]); expect((await raw(JAY, "user.save", { id: p.id, name: "Leaver", email: p.email, persona_ids: [1], active: false })).warnings.join()).toMatch(/1 open load/); await refused(act(NISHA, "load.assign", { id: l.id, owner_id: p.id }), 404); });
});
describe("handover", () => {
  it("reaches the right person, and only they can mark it read", async () => {
    const { id } = await act(ASHA, "handover.write", { to_user_id: 2, note: "Call the Pune factory" }); await refused(act(MEERA, "handover.read", { id }), 403); await refused(act(ASHA, "handover.read", { id }), 403); await act(2, "handover.read", { id }); expect((await look(2, "handover")).rows.find((r: any) => r.id === id).note).toBe("Call the Pune factory"); expect(JSON.stringify(await look(MEERA, "handover"))).not.toContain("Pune factory");
    await refused(act(ASHA, "handover.write", { to_user_id: ASHA }), 400); const team = await act(ASHA, "handover.write", { note: "For the branch" }); await refused(act(MEERA, "handover.read", { id: team.id }), 403); await act(2, "handover.read", { id: team.id });
  });
});
describe("the web addresses", () => {
  it("nothing opens without signing in, and other sites can't act for a person", async () => {
    expect((await viewRoute(at("/api/view/loads"), with_({ name: "loads" }))).status).toBe(401); await enter(ASHA); expect((await viewRoute(at("/api/view/loads"), with_({ name: "loads" }))).status).toBe(200); expect((await viewRoute(at("/api/view/__proto__"), with_({ name: "__proto__" }))).status).toBe(404);
    const go = (headers = {}, b: unknown = { args: {} }) => cmdRoute(send("/api/cmd/note.add", b, headers), with_({ name: "note.add" })); expect((await go({ origin: "http://evil.test" })).status).toBe(403); expect((await go({ origin: "null" })).status).toBe(403); expect((await go({ "sec-fetch-site": "cross-site" })).status).toBe(403); expect((await go({ origin: "http://app.test" })).status).toBe(422); expect((await go({}, "{bad")).status).toBe(400); expect((await go({}, "[1]")).status).toBe(400); expect((await cmdRoute(send("/x", { args: {} }), with_({ name: "money.print" }))).status).toBe(404);
  });
  it("files come back as they were sent, only to people who may see the load", async () => {
    const l = await booked(); await query("update loads set branch_id=1 where id=$1", [l.id]); await enter(ASHA); const up = (name: string, body: BlobPart, o: Record<string, string> = {}) => { const f = new FormData(); f.set("file", new File([body], name, { type: name.endsWith("pdf") ? "application/pdf" : "text/html" })); f.set("load_id", String(l.id)); for (const [k, v] of Object.entries(o)) f.set(k, v); return filesRoute(at("/api/files", { method: "POST", body: f })); };
    const r = await up("proof.pdf", "%PDF-1.4 test", { kind: "Gate pass" }), { id } = await r.json(); expect(r.status).toBe(200); expect(await one("select status, file_id from load_documents where load_id=$1 and kind='Gate pass'", [l.id])).toEqual({ status: "received", file_id: id }); const got = await fileRoute(at(`/api/files/${id}`), with_({ id: String(id) })); expect(await got.text()).toBe("%PDF-1.4 test"); expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await up("run.exe", "x")).status).toBe(400); expect((await up("empty.pdf", "")).status).toBe(400); expect((await up("big.pdf", "x".repeat(4_000_001))).status).toBe(413); expect((await up("bad.pdf", "x", { kind: "Permit", expires_on: "not a date" })).status).toBe(422); expect((await one("select count(*) n from files where name='bad.pdf'")).n).toBe(0);
    const page = await (await up("page.txt", "<script>alert(1)</script>")).json(), shown = await fileRoute(at("/x"), with_({ id: String(page.id) })); expect(shown.headers.get("content-type")).toBe("application/octet-stream"); expect(shown.headers.get("content-disposition")).toMatch(/^attachment/); await signOut(); await enter(MEERA); expect((await fileRoute(at("/x"), with_({ id: String(id) }))).status).toBe(404); expect((await fileRoute(at("/x"), with_({ id: "abc" }))).status).toBe(404);
  });
  it("outside systems need a working key, and the same message is stored once", async () => {
    const { key, id } = await act(JAY, "key.create", { name: "Mail forwarder" }), m = { id: "mail-1", from: "desk@example.com", from_name: "Desk", subject: "Steel", text: "Need 20 t steel from Pune to Dubai", files: [{ name: "list.txt", base64: Buffer.from("hello").toString("base64") }] }, go = (b: unknown, k = key, s = "email") => intakeRoute(send(`/api/intake/${s}`, b, k ? { authorization: `Bearer ${k}` } : {}), with_({ source: s }));
    expect((await go(m, "")).status).toBe(401); expect((await go(m, "lsk_wrong")).status).toBe(401); const a = await (await go(m)).json(), b = await (await go(m)).json(); expect(a).toMatchObject({ ok: true, repeat: false }); expect(b).toEqual({ ok: true, id: a.id, repeat: true }); expect((await one("select count(*) n from files where message_id=$1", [a.id])).n).toBe(1); expect((await go({ from: "x" })).status).toBe(422); expect((await go(m, key, "fax")).status).toBe(404); expect((await query("select 1 from api_keys where key_hash=$1", [key])).length).toBe(0);
    await act(JAY, "key.stop", { id }); expect((await go({ ...m, id: "mail-2" })).status).toBe(401);
  });
  it("WhatsApp messages need the right signature", async () => {
    const b = JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: "919000000001", profile: { name: "Driver" } }], messages: [{ id: "wa-1", from: "919000000001", timestamp: String(Math.floor(Date.now() / 1000)), text: { body: "Reached Indore" } }] } }] }] }), go = (body: string, sig: string) => intakeRoute(send("/api/intake/whatsapp", body, { "x-hub-signature-256": sig }), with_({ source: "whatsapp" })), sign = (x: string) => "sha256=" + createHmac("sha256", "test-secret").update(x).digest("hex");
    expect((await go(b, sign(b))).status).toBe(404); process.env.WHATSAPP_APP_SECRET = "test-secret"; try { expect((await go(b, "sha256=00")).status).toBe(401); expect((await go(b, "")).status).toBe(401); expect((await go(b + " ", sign(b))).status).toBe(401); expect((await go(b, sign(b))).status).toBe(200); expect((await go(b, sign(b))).status).toBe(200); expect((await one("select count(*) n from messages where external_id='wa-1'")).n).toBe(1); expect((await go("{bad", sign("{bad"))).status).toBe(400); } finally { delete process.env.WHATSAPP_APP_SECRET; }
  });
});
describe("Excel", () => {
  const sheet = async (rows: unknown[][]) => { const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("x"); ws.addRows(rows); return Buffer.from(await wb.xlsx.writeBuffer()); };
  it("what goes out comes back the same", async () => {
    const cols = [{ key: "name", label: "Name" }, { key: "contact", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "city", label: "City" }], rows = [{ name: "=SUM(A1) Freight", contact: "@home", phone: "+91 90000 11111", email: "sum@example.com", city: "-" }], file = await workbook("Vendors", cols, rows); expect((await sheetRows(file))[1]).toEqual(Object.values(rows[0]));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(file as any); expect(wb.worksheets[0].getCell("A2").type).toBe(ExcelJS.ValueType.String); expect(await importRows("vendors", file, await person(TARA), true)).toMatchObject({ good: 1, problems: [] }); expect(await one("select phone, contact from vendors where name='=SUM(A1) Freight'")).toEqual({ phone: "+91 90000 11111", contact: "@home" });
  });
  it("every template can be filled in and brought back", async () => { for (const k of ["vendors", "partners", "rates", "messages"]) { const r = await importRows(k, await template(k), await person(TARA), false); expect(r.good + r.problems.length, k).toBe(1); if (k !== "rates") expect(r.problems, k).toEqual([]); } });
  it("good rows are saved, bad ones are listed with the row number in the file, and a preview saves nothing", async () => {
    const f = await sheet([["Name", "Email", "Credit limit"], ["Row Two", "two@example.com", ""], [], ["Row Four", "not an email", ""], ["", "five@example.com", ""], ["Row Six", "", "abc"]]), t = await person(TARA), seen = await importRows("vendors", f, t, false); expect(seen.saved).toBe(false); expect(seen.good).toBe(1); expect(seen.problems.map((p: any) => p.row)).toEqual([4, 5, 6]); for (const p of seen.problems) expect(p.problem).not.toMatch(/NaN|expected|undefined/); expect((await query("select 1 from vendors where name like 'Row %'")).length).toBe(0); await importRows("vendors", f, t, true); expect((await query("select name from vendors where name like 'Row %'"))).toEqual([{ name: "Row Two" }]);
    await refused(importRows("vendors", f, await person(ASHA), true), 403); await refused(importRows("vendors", Buffer.from("not a file"), t, true), 400, /can't be opened/);
  });
  it("downloads and uploads work over the web, and cost columns follow the permission", async () => {
    await enter(NISHA); for (const k of ["loads", "enquiries", "vendors", "partners"]) { const r = await exportRoute(at(`/api/export/${k}`), with_({ kind: k })); expect(r.status, k).toBe(200); const rows = await sheetRows(Buffer.from(await r.arrayBuffer()), 20_000); expect(rows.length, k).toBeGreaterThan(1); expect(rows[0].join()).not.toMatch(/cost|profit|margin/i); } expect((await exportRoute(at("/x"), with_({ kind: "invoices" }))).status).toBe(403); expect((await exportRoute(at("/x"), with_({ kind: "constructor" }))).status).toBe(404);
    const f = new FormData(); f.set("file", new File([new Uint8Array(await sheet([["Name"], ["Web Vendor"]]))], "v.xlsx")); f.set("save", "1"); expect(await (await importRoute(at("/x", { method: "POST", body: f }), with_({ kind: "vendors" }))).json()).toMatchObject({ good: 1 }); await signOut(); await enter(OMAR); for (const k of ["invoices", "bills"]) expect((await exportRoute(at("/x"), with_({ kind: k }))).status, k).toBe(200); await signOut(); await enter(14); expect((await sheetRows(Buffer.from(await (await exportRoute(at("/x"), with_({ kind: "company" }))).arrayBuffer())))[0].join()).toMatch(/Profit/); await signOut(); await enter(ASHA); expect((await exportRoute(at("/x"), with_({ kind: "loads" }))).status).toBe(403);
  });
});
