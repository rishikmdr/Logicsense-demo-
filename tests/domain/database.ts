/** On Postgres the example company is loaded once, and every test file starts from its own copy. */
export default async function prepare() {
  const url = process.env.TEST_DATABASE_URL; if (!url) return;
  const pg = (await import("pg")).default, admin = new pg.Client({ connectionString: url }), name = `domain_${process.pid}`; await admin.connect();
  const left = async () => { for (const { datname } of (await admin.query("select datname from pg_database where datname like $1", [`${name}%`])).rows) await admin.query(`drop database if exists ${datname} with (force)`); };
  await admin.query(`create database ${name}`);
  const at = new URL(url); at.pathname = `/${name}`; process.env.DATABASE_URL = at.href; process.env.DEMO_DATA = "on";
  const { db, closeDb } = await import("../../lib/db"); await db(); await closeDb(); delete process.env.DATABASE_URL;
  process.env.TEST_TEMPLATE = name;
  return async () => { await left(); await admin.end(); };
}
