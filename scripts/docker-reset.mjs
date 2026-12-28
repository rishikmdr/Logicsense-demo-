// Puts the example company back to its starting point, inside Docker:  docker compose exec app node scripts/docker-reset.mjs
import { readFileSync } from "node:fs";
import pg from "pg";

if (process.env.DEMO_DATA === "off" && !process.argv.includes("--yes-delete-everything")) { console.error("This database holds real data. Add --yes-delete-everything if you are sure."); process.exit(1); }
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || `postgres://logisense:${readFileSync("/keys/database", "utf8").trim()}@db:5432/logisense`;
const db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
await db.connect(); await db.query("begin; drop schema public cascade; create schema public; commit"); await db.end();
console.log("Emptied. LogiSense is restarting and filling it again. This takes a few seconds.");
// Docker starts the app again as soon as it stops, and the first start fills an empty database.
process.kill(1, "SIGTERM");
