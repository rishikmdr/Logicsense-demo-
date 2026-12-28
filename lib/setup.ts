import { hashPassword, passwordProblem } from "./password";
import { CARGO_TYPES, FX, LOCATIONS, RULES, SURCHARGES } from "./catalog";
import type { Q, Row } from "./db";
import { STARTER_PERSONAS } from "./permissions";

/** Insert many rows in one statement. Column types come from the table itself. */
export async function bulk(q: Q, table: string, rows: Row[]) {
  if (!rows.length) return;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  for (let i = 0; i < rows.length; i += 2000) await q(`insert into ${table}(${cols.map((c) => `"${c}"`).join(",")}) select ${cols.map((c) => `"${c}"`).join(",")} from jsonb_populate_recordset(null::${table}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 2000).map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null]))))]);
}
export async function firstRun(q: Q) {
  // New rules added in later versions appear on their own; ones an administrator has changed are left alone.
  await bulkRules(q);
  if ((await q("select 1 from settings where key='setup_done'")).length) return firstAdmin(q);
  await bulk(q, "personas", STARTER_PERSONAS.map((p) => ({ name: p.name, description: p.description, permissions: p.permissions, home: p.home, limits: {}, active: true, created_at: new Date() })));
  await bulk(q, "cargo_types", CARGO_TYPES.map((c) => ({ name: c.name, category: c.category, default_unit: c.unit, questions: c.questions, documents: c.documents, checks: c.checks, tags: c.tags, temp_min: c.temp?.[0] ?? null, temp_max: c.temp?.[1] ?? null, modes: c.modes, notes: c.notes ?? "", active: true })));
  await bulk(q, "locations", LOCATIONS.map(([name, country, kind, lat, lon, code, aliases]) => ({ name, country, kind, code, lat, lon, aliases, active: true })));
  await bulk(q, "surcharges", SURCHARGES.map((s) => ({ name: s.name, kind: s.kind, value: s.value, applies_to: s.applies, mode: s.mode ?? "", active: true })));
  const demo = process.env.DEMO_DATA !== "off";
  for (const [k, v] of Object.entries({ fx: FX, margin: { target: 14 }, quote_days: 7, tax_pct: demo ? 18 : 0, features: { fleet: false }, company: { name: process.env.COMPANY_NAME || (demo ? "Example Logistics" : "Your company"), address: demo ? "Example address, Mumbai" : "", tax_id: demo ? "EXAMPLE-0000" : "", bank: demo ? "Example Bank, Mumbai\nAccount name: Example Logistics\nAccount number: 0000 0000 0000" : "" }, setup_done: true })) await q("insert into settings(key, value) values ($1,$2)", [k, JSON.stringify(v)]);
  if (demo) { const { seed } = await import("./demo"); await seed(q); } else await q("insert into branches(name) values ('Head office')");
  await firstAdmin(q);
}
async function bulkRules(q: Q) {
  const have = new Set((await q("select key from rules")).map((r) => r.key));
  await bulk(q, "rules", RULES.map((r, i) => ({ key: r.key, name: r.name, description: r.description, area: r.area, mode: r.mode, params: r.params ?? {}, override_permission: r.override, fixed: !!r.fixed, position: i })).filter((r) => !have.has(r.key)));
}
/** A new, empty system needs one person who can add the others. */
async function firstAdmin(q: Q) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD; if (!email || !pw) return;
  if ((await q("select 1 from users where email=$1", [email])).length) return;
  if ((await q("select 1 from users u join user_personas x on x.user_id=u.id join personas p on p.id=x.persona_id where u.active and p.permissions ? 'admin.people' and $1", [process.env.DEMO_DATA === "off"])).length) return;
  const bad = passwordProblem(pw); if (bad) throw new Error(`ADMIN_PASSWORD is not strong enough. ${bad}`);
  const [u] = await q("insert into users(name, email, password_hash, branch_id) values ('Administrator',$1,$2,(select min(id) from branches)) returning id", [email, await hashPassword(pw)]);
  await q("insert into user_personas select $1, id from personas where permissions ? 'admin.people'", [u.id]);
}
