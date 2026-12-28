import { afterAll, vi } from "vitest";

for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "SMTP_URL", "WHATSAPP_TOKEN", "VESSELFINDER_KEY", "DATABASE_URL", "POSTGRES_URL"]) delete process.env[k];
process.env.DEMO_DATA = "on";

/** Cookies as the browser would keep them, so sign-in and the API routes can be tested without a server. */
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) }), headers: async () => new Headers() }));

const base = process.env.TEST_DATABASE_URL, template = process.env.TEST_TEMPLATE;
if (base && template) {
  const pg = (await import("pg")).default, admin = new pg.Client({ connectionString: base }), name = `${template}_${process.pid}_${Date.now()}`; await admin.connect();
  // Two files copying at the same moment wait for each other.
  await admin.query("select pg_advisory_lock(1)"); await admin.query(`create database ${name} template ${template}`); await admin.end();
  const at = new URL(base); at.pathname = `/${name}`; process.env.DATABASE_URL = at.href;
}
afterAll(async () => { const { closeDb } = await import("../../lib/db"); await closeDb(); });
