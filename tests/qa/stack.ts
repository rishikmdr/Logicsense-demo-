import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

/** The machinery under the simulation: its own Postgres cluster, a production build and the server Docker would run. */
export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PGPORT = Number(process.env.QA_PG_PORT ?? 5433), DATA = process.env.QA_PG_DATA ?? "/tmp/qa-pg", DB = "logisense_qa", DIST = ".next-qa6";
export const PORT = Number(process.env.QA_PORT ?? 3106), BASE = `http://127.0.0.1:${PORT}`, SERVER_LOG = "/tmp/logisense-qa-server.log", BUILD_LOG = "/tmp/logisense-qa-build.log";
const url = (db: string) => `postgres://qa@127.0.0.1:${PGPORT}/${db}`;
const isRoot = process.getuid?.() === 0;
const bin = (name: string) => { const base = "/usr/lib/postgresql", v = existsSync(base) ? readdirSync(base).sort((a, b) => +b - +a)[0] : null; if (!v) throw new Error("Postgres is not installed under /usr/lib/postgresql."); return join(base, v, "bin", name); };
/** Postgres refuses to run as root, so its programs run as the ordinary user "postgres" when this script is root. */
const asUser = (cmd: string, args: string[]) => isRoot ? execFileSync("runuser", ["-u", "postgres", "--", cmd, ...args], { stdio: "pipe", cwd: "/tmp" }) : execFileSync(cmd, args, { stdio: "pipe", cwd: "/tmp" });

let startedCluster = false;
export async function startPostgres(): Promise<string> {
  const mine = () => { try { asUser(bin("pg_ctl"), ["-D", DATA, "status"]); return true; } catch { return false; } };
  if (!existsSync(join(DATA, "PG_VERSION"))) {
    mkdirSync(DATA, { recursive: true, mode: 0o700 }); if (isRoot) execFileSync("chown", ["postgres", DATA]);
    asUser(bin("initdb"), ["-D", DATA, "-U", "qa", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
  }
  if (!mine()) { asUser(bin("pg_ctl"), ["-D", DATA, "-w", "-l", join(DATA, "server.log"), "-o", `-p ${PGPORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${DATA}`, "start"]); startedCluster = true; }
  const c = new pg.Client(url("postgres")); await c.connect();
  await c.query(`drop database if exists ${DB} with (force)`); await c.query(`create database ${DB}`);
  const v = (await c.query("show server_version")).rows[0].server_version; await c.end(); return v;
}
/** A cluster that was already running is left running. */
export function stopPostgres() { if (startedCluster) asUser(bin("pg_ctl"), ["-D", DATA, "-m", "fast", "-w", "stop"]); }

export function connect() {
  pg.types.setTypeParser(1700, Number); pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1082, (v: string) => v);
  return new pg.Pool({ connectionString: url(DB), max: 4 });
}

const newest = (dir: string): number => Math.max(0, ...readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? newest(join(dir, f.name)) : statSync(join(dir, f.name)).mtimeMs)));
/** Builds only when the code is newer than the last build, or when asked to. */
export function build(force: boolean): string {
  const id = join(ROOT, DIST, "BUILD_ID"), standalone = join(ROOT, DIST, "standalone");
  const code = Math.max(...["app", "lib", "components", "public"].map((d) => newest(join(ROOT, d))), ...["package.json", "next.config.ts", "instrumentation.ts"].map((f) => statSync(join(ROOT, f)).mtimeMs));
  if (!force && existsSync(id) && existsSync(join(standalone, "server.js")) && statSync(id).mtimeMs > code) return "reused, the code has not changed since";
  const t = Date.now(), log = openSync(BUILD_LOG, "w");
  try { execFileSync("npx", ["next", "build"], { cwd: ROOT, env: { ...process.env, NEXT_DIST: DIST, NODE_ENV: "production" }, stdio: ["ignore", log, log] }); }
  catch { throw new Error(`The build failed.\n${readFileSync(BUILD_LOG, "utf8").slice(-3000)}`); }
  // The same extra copying as scripts/serve.sh.
  for (const [from, to] of [["public", "public"], [`${DIST}/static`, `${DIST}/static`]]) { rmSync(join(standalone, to), { recursive: true, force: true }); cpSync(join(ROOT, from), join(standalone, to), { recursive: true }); }
  return `built in ${Math.round((Date.now() - t) / 1000)} s`;
}

let server: ChildProcess | undefined;
export async function startServer(env: Record<string, string>): Promise<void> {
  if (await fetch(`${BASE}/api/health`).then(() => true, () => false)) throw new Error(`Something is already running on port ${PORT}.`);
  const log = openSync(SERVER_LOG, "w");
  // Every outside connection is switched off here, so nothing in this simulation can reach a real person or service.
  const off = Object.fromEntries(["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "SMTP_URL", "EMAIL_FROM", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "VESSELFINDER_KEY", "VERCEL", "POSTGRES_URL"].map((k) => [k, ""]));
  server = spawn(process.execPath, [join(ROOT, DIST, "standalone/server.js")], { cwd: join(ROOT, DIST, "standalone"), env: { ...process.env, ...off, NODE_ENV: "production", PORT: String(PORT), HOSTNAME: "127.0.0.1", DATABASE_URL: url(DB), ...env }, stdio: ["ignore", log, log] });
  for (let i = 0; i < 120; i++) {
    if (server.exitCode != null) throw new Error(`The server stopped.\n${readFileSync(SERVER_LOG, "utf8").slice(-2000)}`);
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("The server did not start within 30 seconds.");
}
export async function stopServer() { const s = server; if (!s || s.exitCode != null) return; const gone = new Promise((r) => s.once("exit", r)); s.kill("SIGTERM"); await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]); if (s.exitCode == null) s.kill("SIGKILL"); }
/** Problems the server wrote in its own log while the day ran. */
export const serverErrors = () => readFileSync(SERVER_LOG, "utf8").split("\n").filter((l) => /"level":"error"|unhandled|TypeError|ReferenceError|⨯/i.test(l));
