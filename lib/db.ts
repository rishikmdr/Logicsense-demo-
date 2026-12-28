import { AsyncLocalStorage } from "node:async_hooks";
import { migrations } from "./schema";

export type Row = Record<string, any>;
export type Q = <T extends Row = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
interface Driver {
  kind: "postgres" | "memory";
  query: Q;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

/** Numbers come back as numbers and dates as YYYY-MM-DD, so nothing shifts by a day between time zones. */
const NUMERIC = 1700, INT8 = 20, DATE = 1082;
/** "Today" in the database must be the company's day, not the server's: an invoice made at 2 am in India belongs to that day. */
const TZ = process.env.COMPANY_TZ || "Asia/Kolkata";
if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(TZ)) throw new Error("COMPANY_TZ must be a time zone name such as Asia/Kolkata.");
/** One lock for setting up the database, so two servers starting together take turns. */
const SETUP_LOCK = "select pg_advisory_xact_lock(74119)";

async function postgres(url: string): Promise<Driver> {
  const pg = (await import("pg")).default;
  pg.types.setTypeParser(NUMERIC, Number);
  pg.types.setTypeParser(INT8, Number);
  pg.types.setTypeParser(DATE, (v: string) => v);
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL ?? 10), idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000,
    // Set after connecting, not while connecting, because shared connection poolers such as Neon's refuse start-up settings.
    onConnect: (c: { query(sql: string): Promise<unknown> }) => c.query(`set timezone='${TZ}'; set jit=off; set statement_timeout='30s'; set idle_in_transaction_session_timeout='60s'`),
  } as ConstructorParameters<typeof pg.Pool>[0]);
  pool.on("error", (e) => console.error(JSON.stringify({ level: "error", at: "db.pool", message: e.message })));
  return {
    kind: "postgres",
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows as any,
    async tx(fn) {
      const c = await pool.connect();
      let broken: Error | undefined;
      try {
        // Repeated for each transaction, because a shared pooler may hand us a connection that was set up by someone else.
        await c.query(`begin; set local timezone='${TZ}'`);
        const out = await fn(async (sql, params) => (await c.query(sql, params as any[])).rows as any);
        await c.query("commit");
        return out;
      } catch (e) {
        await c.query("rollback").catch((r) => { broken = r; });
        throw e;
      } finally {
        c.release(broken);
      }
    },
    end: () => pool.end(),
  };
}

/** Used only when no DATABASE_URL is set: a real Postgres engine held in memory. Data is lost on restart, and the app says so. */
async function memory(): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = await PGlite.create({ parsers: { [NUMERIC]: Number, [INT8]: Number, [DATE]: (v: string) => v } });
  await db.exec(`set timezone='${TZ}'`);
  // This engine has one connection. A question asked beside a transaction from inside it would wait for that transaction, which waits for the answer: everything stops for everyone. So it joins the transaction instead.
  const inside = new AsyncLocalStorage<{ q: Q; open: boolean }>();
  return {
    kind: "memory",
    query: async (sql, params) => { const at = inside.getStore(); return at?.open ? at.q(sql, params) : ((await db.query(sql, params as any[])).rows as any); },
    tx: (fn) => {
      const at = inside.getStore(); if (at?.open) return fn(at.q);
      return db.transaction((t) => { const now = { q: (async (sql, params) => (await t.query(sql, params as any[])).rows as any) as Q, open: true }; return inside.run(now, () => fn(now.q)).finally(() => { now.open = false; }); }) as any;
    },
    end: () => db.close(),
  };
}

const g = globalThis as unknown as { __logisense?: Promise<Driver> };

async function open(): Promise<Driver> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const d = url ? await postgres(url) : await memory();
  try {
    const step = <T>(fn: (q: Q) => Promise<T>) => d.tx(async (q) => {
      // A large table may take minutes to change, and a second server may wait that long for its turn.
      if (d.kind === "postgres") { await q("set local statement_timeout=0"); await q("set local idle_in_transaction_session_timeout=0"); await q(SETUP_LOCK); }
      return fn(q);
    });
    await step((q) => q("create table if not exists schema_migrations (id text primary key, at timestamptz not null default now())"));
    for (const m of migrations) await step((q) => migrate(q, m));
    const { firstRun } = await import("./setup");
    await step((q) => firstRun(q));
    return d;
  } catch (e) { await d.end().catch(() => {}); throw e; }
}
/** Runs one migration unless it has run before. It shares a transaction with its own record, so it happens completely or not at all. */
export async function migrate(q: Q, m: { id: string; sql: string }): Promise<boolean> {
  if ((await q("select 1 from schema_migrations where id=$1", [m.id])).length) return false;
  for (const s of splitSql(m.sql)) await q(s);
  await q("insert into schema_migrations(id) values ($1)", [m.id]);
  return true;
}

/** One statement at a time, because PGlite accepts no more than that per query: split on semicolons outside $$ bodies and quotes. */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = "", dollar = false, quote = false;
  for (let i = 0; i < sql.length; i++) {
    if (!quote && sql.startsWith("$$", i)) { dollar = !dollar; cur += "$$"; i++; continue; }
    const ch = sql[i];
    if (!dollar && ch === "'") quote = !quote;
    if (ch === ";" && !dollar && !quote) { if (cur.trim()) out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

export function db(): Promise<Driver> {
  g.__logisense ??= open().catch((e) => { g.__logisense = undefined; throw e; });
  return g.__logisense;
}
export const query: Q = async (sql, params) => (await db()).query(sql, params);
export async function tx<T>(fn: (q: Q) => Promise<T>): Promise<T> { return (await db()).tx(fn); }
export async function closeDb() { const d = await g.__logisense?.catch(() => undefined); g.__logisense = undefined; await d?.end(); }
