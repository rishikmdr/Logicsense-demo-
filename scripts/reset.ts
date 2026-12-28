import { closeDb, query } from "../lib/db";
/** Empties the database so that the next start fills it again. Refuses to touch real company data unless told to. */
(async () => {
  if (process.env.DEMO_DATA === "off" && !process.argv.includes("--yes-delete-everything")) throw new Error("This database holds real data. Add --yes-delete-everything if you are sure.");
  await query("drop schema public cascade"); await query("create schema public"); await closeDb(); await query("select 1"); await closeDb(); console.log("The example company is back to its starting point.");
})().catch((e) => { console.error(e.message); process.exit(1); });
