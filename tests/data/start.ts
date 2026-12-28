/** Starts on the database in DATABASE_URL the way a server does, says what it holds, and stops. Tests run several at once. */
(async () => {
  const { closeDb, query } = await import("../../lib/db");
  const [r] = await query("select (select count(*) from schema_migrations) migrations, (select count(*) from loads) loads, (select count(*) from users) users, (select count(*) from history) history");
  await closeDb(); console.log(JSON.stringify(r));
})().catch((e) => { console.error(e); process.exit(1); });
