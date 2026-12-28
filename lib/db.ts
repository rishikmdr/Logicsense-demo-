import { migrations } from "./schema";

export type Row = Record<string, any>;
export type Q = <T extends Row = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
interface Driver {
  kind: "postgres" | "memory";
  query: Q;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  script(sql: string): Promise<void>;
  end(): Promise<void>;
}

/** Numbers come back as numbers and dates as YYYY-MM-DD, so nothing shifts by a day between time zones. */
const NUMERIC = 1700, INT8 = 20, DATE = 1082;

async function postgres(url: string): Promise<Driver> {
  const pg = (await import("pg")).default;
  pg.types.setTypeParser(NUMERIC, Number);
  pg.types.setTypeParser(INT8, Number);
  pg.types.setTypeParser(DATE, (v: string) => v);
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL ?? 10), idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000, statement_timeout: 30_000 });
  pool.on("error", (e) => console.error(JSON.stringify({ level: "error", at: "db.pool", message: e.message })));
  return {
    kind: "postgres",
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows as any,
    async tx(fn) {
      const c = await pool.connect();
      let broken: Error | undefined;
      try {
        await c.query("begin");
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
    script: async (sql) => { await pool.query(sql); },
    end: () => pool.end(),
  };
}

/** Used only when no DATABASE_URL is set: a real Postgres engine held in memory. Data is lost on restart, and the app says so. */
async function memory(): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = await PGlite.create({ parsers: { [NUMERIC]: Number, [INT8]: Number, [DATE]: (v: string) => v } });
  return {
    kind: "memory",
    query: async (sql, params) => (await db.query(sql, params as any[])).rows as any,
    tx: (fn) => db.transaction((t) => fn(async (sql, params) => (await t.query(sql, params as any[])).rows as any)) as any,
    script: async (sql) => { await db.exec(sql); },
    end: () => db.close(),
  };
}

const g = globalThis as unknown as { __logisense?: Promise<Driver> };

async function open(): Promise<Driver> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const d = url ? await postgres(url) : await memory();
  await d.tx(async (q) => {
    // One server migrates at a time; the others wait here.
    if (d.kind === "postgres") await q("select pg_advisory_xact_lock(74119)");
    await q("create table if not exists schema_migrations (id text primary key, at timestamptz not null default now())");
  });
  for (const m of migrations) {
    await d.tx(async (q) => {
      if (d.kind === "postgres") await q("select pg_advisory_xact_lock(74119)");
      if ((await q("select 1 from schema_migrations where id=$1", [m.id])).length) return;
      if (d.kind === "postgres") await q(m.sql);
      else for (const s of splitSql(m.sql)) await q(s);
      await q("insert into schema_migrations(id) values ($1)", [m.id]);
    });
  }
  const { firstRun } = await import("./setup");
  await d.tx(async (q) => {
    if (d.kind === "postgres") await q("select pg_advisory_xact_lock(74119)");
    await firstRun(q);
  });
  return d;
}

/** PGlite runs one statement per query, so split on semicolons outside $$ bodies and quotes. */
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
export async function closeDb() { const d = await g.__logisense; g.__logisense = undefined; await d?.end(); }
