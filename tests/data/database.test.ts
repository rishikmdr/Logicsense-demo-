import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, migrate, query, tx, type Q, type Row } from "../../lib/db";
import { migrations } from "../../lib/schema";
import { firstRun } from "../../lib/setup";

/** The database looks after the data by itself, whatever the app does. In memory by default; with TEST_DATABASE_URL on Postgres, which also proves restarts and servers starting together. */
const base = process.env.TEST_DATABASE_URL, root = fileURLToPath(new URL("../..", import.meta.url)), made: string[] = [];
async function admin<T>(fn: (q: (sql: string) => Promise<Row[]>) => Promise<T>, url = base!): Promise<T> { const pg = (await import("pg")).default, c = new pg.Client({ connectionString: url }); await c.connect(); try { return await fn(async (s) => (await c.query(s)).rows); } finally { await c.end(); } }
/** A new, empty Postgres database, deleted at the end. */
async function empty() { const name = `data_${process.pid}_${made.length}`; made.push(name); await admin((q) => q(`create database ${name}`)); const u = new URL(base!); u.pathname = `/${name}`; return u.href; }
/** A whole separate server process. */
const start = async (url: string, env: Record<string, string> = {}): Promise<Row> => JSON.parse((await promisify(execFile)(process.execPath, ["--import", "tsx", "tests/data/start.ts"], { cwd: root, env: { ...process.env, DATABASE_URL: url, ...env } })).stdout.trim().split("\n").pop()!);
const TABLES = "select c.relname t from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1";
/** How many rows every table holds, and the highest number given out. */
async function contents(q: (sql: string) => Promise<Row[]>) { const out: Row = {}; for (const { t } of await q(TABLES)) out[t] = (await q(`select count(*)::int n, md5(coalesce(string_agg(md5(x::text), '' order by md5(x::text)),'')) sum from ${t} x`))[0]; return out; }

const UNDO = new Error("undo");
/** Try something, note the database's answer, and undo it. */
async function attempt(fn: (q: Q) => Promise<unknown>): Promise<string> { try { await tx(async (q) => { await fn(q); throw UNDO; }); } catch (e: any) { return e === UNDO ? "accepted" : e.code ?? e.message; } return "accepted"; }
/** Copy one row of a table with some values changed. */
const copy = (table: string, where: string, change: Row) => (q: Q) => copyIn(q, table, where, change);
async function copyIn(q: Q, table: string, where: string, change: Row) { const [r] = await q(`insert into ${table} select (jsonb_populate_record(null::${table}, to_jsonb(x) || $1::jsonb)).* from (select * from ${table} where ${where} order by id limit 1) x returning id`, [JSON.stringify({ id: 2_000_000_000, ...change })]); if (!r) throw new Error(`The example company has no ${table} where ${where}`); return r; }
const DUPLICATE = "23505", BAD_VALUE = "23514", MISSING = "23503";

beforeAll(async () => { await query("select 1"); });
afterAll(async () => { await closeDb(); if (made.length) await admin(async (q) => { for (const m of made) await q(`drop database if exists ${m} with (force)`); }); });

describe("starting up", () => {
  it("sets up an empty database with every migration and the example company", async () => {
    expect((await query("select id from schema_migrations order by id")).map((r) => r.id)).toEqual(migrations.map((m) => m.id)); expect((await query("select count(*) n from loads"))[0].n).toBeGreaterThan(500);
  });
  it("the example company has no past event with a later date than now", async () => {
    for (const { t, c, d } of await query("select c.table_name t, c.column_name c, c.data_type d from information_schema.columns c join pg_tables p on p.tablename=c.table_name and p.schemaname='public' where c.table_schema='public' and (c.column_name in ('at','issued_on','paid_on','actual_start','actual_end','filled_on') or c.column_name like '%\\_at')"))
      expect([t, c, (await query(`select count(*) n from "${t}" where "${c}">${d === "date" ? "current_date" : "now()"}`))[0].n]).toEqual([t, c, 0]);
  });
  it.runIf(!base)("a question asked beside a transaction from inside it does not stop everything", async () => {
    expect(await tx(async () => (await query("select 1 a"))[0].a + (await tx(async (q) => (await q("select 2 a"))[0].a)))).toBe(3); expect((await query("select 4 a"))[0].a).toBe(4);
  }, 10_000);
  it("changes nothing when the set-up runs again", async () => {
    const before = await contents(query); await tx(async (q) => { for (const m of migrations) expect(await migrate(q, m)).toBe(false); await firstRun(q); }); expect(await contents(query)).toEqual(before);
  });
  it("leaves nothing behind when a migration fails half way", async () => {
    const bad = { id: "999_bad", sql: "create table half_done (id int); insert into half_done values (1); alter table loads add column half_done int; select 1/0" };
    await expect(tx((q) => migrate(q, bad))).rejects.toThrow(/division by zero/);
    expect((await query("select to_regclass('half_done') t"))[0].t).toBeNull(); expect(await query("select 1 from information_schema.columns where table_name='loads' and column_name='half_done'")).toEqual([]); expect(await query("select 1 from schema_migrations where id='999_bad'")).toEqual([]);
  });
  it.runIf(base)("keeps everything through a restart, including what people added", async () => {
    const url = await empty(), first = await start(url); await admin((q) => q("insert into notes(load_id, user_id, body) select min(l.id), 1, 'Added by hand' from loads l"), url); const before = await admin(contents, url);
    expect(await start(url)).toEqual(first); expect(await start(url)).toEqual(first); expect(await admin(contents, url)).toEqual(before);
  }, 120_000);
  it.runIf(base)("lets four servers start together on an empty database", async () => {
    const url = await empty(), all = await Promise.all([1, 2, 3, 4].map(() => start(url))); for (const r of all) expect(r).toEqual(all[0]); expect(all[0].migrations).toBe(migrations.length); expect(all[0].loads).toBe((await query("select count(*) n from loads"))[0].n);
  }, 180_000);
  it.runIf(base)("starts empty for a real company, and an old database catches up", async () => {
    const url = await empty(); const r = await start(url, { DEMO_DATA: "off" }); expect(r.loads).toBe(0);
    // Back to how the database was before the later migrations, with data in it.
    const old = await empty(); await admin(async (q) => { await q("create table schema_migrations (id text primary key, at timestamptz not null default now())"); for (const m of migrations.slice(0, 3)) { await q(m.sql); await q(`insert into schema_migrations(id) values ('${m.id}')`); } }, old); expect((await start(old)).migrations).toBe(migrations.length);
  }, 120_000);
  it.runIf(base)("puts the example company back with the reset script", async () => {
    const url = await empty(), first = await start(url); await admin((q) => q("insert into notes(load_id, user_id, body) select min(l.id), 1, 'Gone after a reset' from loads l"), url);
    const run = (env: Record<string, string>) => promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/reset.ts"], { cwd: root, env: { ...process.env, DATABASE_URL: url, ...env } });
    await expect(run({ DEMO_DATA: "off" })).rejects.toThrow(/real data/); expect(await admin((q) => q("select 1 from notes where body='Gone after a reset'"), url)).toHaveLength(1);
    await run({}); expect(await admin((q) => q("select 1 from notes where body='Gone after a reset'"), url)).toHaveLength(0); expect((await start(url)).loads).toBe(first.loads);
  }, 180_000);
});

describe("history", () => {
  it("can be added to, never changed or erased", async () => {
    expect(await attempt(copy("history", "true", {}))).toBe("accepted");
    for (const sql of ["update history set summary='x'", "update history set summary='x' where id=(select min(id) from history)", "delete from history where id=(select min(id) from history)", "truncate history", "truncate history cascade"]) expect(await attempt((q) => q(sql)), sql).toBe("P0001");
  });
  it("keeps the people and loads it mentions from being deleted", async () => {
    expect(await attempt((q) => q("delete from loads where id=(select load_id from history where load_id is not null limit 1)"))).toMatch(/23503|P0001/); expect(await attempt((q) => q("delete from users where id=(select user_id from history where user_id is not null limit 1)"))).toMatch(/23503|P0001/);
  });
});

describe("nothing twice", () => {
  it("one live booking for a load", async () => { expect(await attempt(copy("bookings", "status='active'", { ref: "NEW-1" }))).toBe(DUPLICATE); expect(await attempt(copy("bookings", "status='active'", { ref: "NEW-1", status: "cancelled" }))).toBe("accepted"); });
  it("one freight invoice for a load, one invoice number, one advance", async () => {
    expect(await attempt(copy("invoices", "kind='freight' and status<>'cancelled'", { ref: "NEW-1" }))).toBe(DUPLICATE); expect(await attempt(copy("invoices", "status<>'cancelled'", { kind: "extra" }))).toBe(DUPLICATE); expect(await attempt(copy("invoices", "kind='freight' and status<>'cancelled'", { ref: "NEW-1", kind: "extra" }))).toBe("accepted");
  });
  it("one copy of an incoming message, and one enquiry from it", async () => {
    expect(await attempt(async (q) => { await copyIn(q, "messages", "true", { id: 2_000_000_001, channel: "email", external_id: "same" }); await copyIn(q, "messages", "true", { channel: "email", external_id: "same" }); })).toBe(DUPLICATE);
    expect(await attempt(copy("enquiries", "message_id is not null", { ref: "EN-X" }))).toBe(DUPLICATE); expect(await attempt(copy("enquiries", "message_id is not null", { ref: "EN-X", message_id: null }))).toBe("accepted");
  });
  it("one live quote and one accepted quote for a load", async () => { expect(await attempt(copy("quotes", "status='accepted'", { ref: "NEW-1", version: 900 }))).toBe(DUPLICATE); expect(await attempt(copy("quotes", "status in ('ready','sent')", { ref: "NEW-1", version: 900 }))).toBe(DUPLICATE); expect(await attempt(copy("quotes", "status in ('ready','sent')", { ref: "NEW-1", version: 900, status: "expired" }))).toBe("accepted"); });
  it("one bill with the same number from a partner, however it is typed", async () => { const [b] = await query("select id, number from partner_bills order by id limit 1"); expect(await attempt(copy("partner_bills", `id=${b.id}`, { number: ` ${b.number.toLowerCase()} ` }))).toBe(DUPLICATE); expect(await attempt(copy("partner_bills", `id=${b.id}`, { number: "OTHER-1" }))).toBe("accepted"); });
  it("one record of the same payment", async () => { expect(await attempt(async (q) => { await copyIn(q, "payments", "invoice_id is not null", { id: 2_000_000_001, reference: "UTR 1" }); await copyIn(q, "payments", "invoice_id is not null", { reference: "utr 1" }); })).toBe(DUPLICATE); });
});

describe("wrong values", () => {
  it.each(["loads:stage", "enquiries:status", "messages:delivery", "messages:direction", "quotes:status", "bookings:status", "legs:status", "legs:mode", "voyages:status", "allocations:status", "alerts:status", "alerts:severity", "matches:status", "approvals:status", "invoices:status", "invoices:kind", "partner_bills:status", "claims:status", "load_documents:status"])("refuses a made-up %s", async (at) => {
    const [t, c] = at.split(":"); expect((await query(`select count(*) n from ${t}`))[0].n, `examples in ${t}`).toBeGreaterThan(0); expect(await attempt((q) => q(`update ${t} set ${c}='made up' where id=(select min(id) from ${t})`))).toBe(BAD_VALUE);
  });
  it("refuses negative money and more paid than owed", async () => {
    for (const sql of ["update invoices set total=-1 where id=(select min(id) from invoices)", "update invoices set paid=total+1 where id=(select min(id) from invoices)", "update payments set amount=-5 where id=(select min(id) from payments)", "update loads set price=-1 where id=(select min(id) from loads)"]) expect(await attempt((q) => q(sql)), sql).toBe(BAD_VALUE);
  });
  it("refuses links to things that don't exist", async () => { expect(await attempt(async (q) => { await q("set constraints all immediate"); await q("update messages set enquiry_id=1999999999 where id=(select min(id) from messages)"); })).toBe(MISSING); expect(await attempt((q) => q("update loads set vendor_id=1999999999 where id=(select min(id) from loads)"))).toBe(MISSING); });
});

describe("types and speed", () => {
  it("keeps money exact, moments with their time zone, and today as the company's day", async () => {
    expect(await query("select table_name, column_name from information_schema.columns where table_schema='public' and data_type in ('real','double precision','money','timestamp without time zone')")).toEqual([]);
    const [r] = await query("select current_setting('timezone') tz, current_date d"); expect(r.tz).toBe("Asia/Kolkata"); expect(r.d).toBe(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  });
  it("has an index for every link between tables", async () => {
    const left = await query("select c.conrelid::regclass::text t, a.attname col from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1] and (i.indpred is null or pg_get_expr(i.indpred, i.indrelid)='('||a.attname||' IS NOT NULL)'))"); expect(left).toEqual([]);
  });
  it("adds up a load's money one way: price and billable extras, less legs, extras and claims", async () => {
    const [m] = await query("select count(*) n, count(distinct load_id) d, count(*) filter (where revenue is null or cost is null) blank from load_money"), [l] = await query("select count(*) n from loads where parent_id is null and price is not null"); expect(m).toEqual({ n: l.n, d: l.n, blank: 0 });
    await attempt(async (q) => {
      const [x] = await q("select m.* from load_money m join loads l on l.id=m.load_id where l.stage='closed' order by 1 limit 1"); await q("insert into charges(load_id, kind, amount, bill_vendor) select $1, kind, 100, true from charges limit 1", [x.load_id]);
      const [y] = await q("select * from load_money where load_id=$1", [x.load_id]); expect([y.revenue, y.cost]).toEqual([expect.closeTo(x.revenue + 100, 2), expect.closeTo(x.cost + 100, 2)]);
    }).then((r) => expect(r).toBe("accepted"));
  });
});
