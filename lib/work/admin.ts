import { randomBytes } from "node:crypto";
import { z } from "zod";
import { canSeeLoad, command, Ctx, day, execute, id, MODES, money, optDay, optId, optNum, Problem, text, today, type User } from "../core";
import { query, type Row } from "../db";
import { ALL_PERMISSIONS, HOMES, PERMISSION_LABEL } from "../permissions";
import { UNITS } from "../catalog";
import { tooOften } from "../guard";
import { endOtherSessions, endSessions, hashPassword, passwordProblem, sha, userById } from "../auth";

const gone = (what: string) => new Problem(`That ${what} no longer exists.`, 404);

/* ---------------------------------- Approvals ---------------------------------- */
command({
  name: "approval.refuse", title: "Refuse a request", permission: null, schema: z.object({ id, note: text(300).min(3, "Say why, so they know what to change.") }),
  async run(c, a) {
    const x = await c.one("select * from approvals where id=$1 for update", [a.id]); const mine = x.requested_by === c.user.id; if (!mine) { c.need(x.needs_permission); if (x.load_id) await c.load(x.load_id); } if (x.status !== "waiting") throw new Problem("Someone has already decided this.", 409);
    await c.q("update approvals set status='refused', decided_by=$2, decided_at=now(), decision_note=$3 where id=$1", [a.id, c.user.id, a.note]); await c.log("approval.refused", "approval", a.id, `${mine ? "Withdrew" : "Refused"}: ${x.title}`, { loadId: x.load_id, reason: a.note });
  },
});
/** Approving runs the original action again, as the person who asked, with only the approved rules set aside. Anything that changed meanwhile is checked again. */
export async function approve(approvalId: number, user: User, note: string): Promise<Row> {
  const [x] = await query("select * from approvals where id=$1", [approvalId]);
  if (!x) throw new Problem("That request no longer exists.", 404);
  if (!user.permissions.includes(x.needs_permission)) throw new Problem(`You don't have permission to do this. It needs "${PERMISSION_LABEL[x.needs_permission]}".`, 403);
  if (x.load_id) { const [l] = await query("select * from loads where id=$1", [x.load_id]); if (!l || !canSeeLoad(user, l)) throw new Problem("That request is about a load in another branch.", 404); }
  if (x.requested_by === user.id) throw new Problem("You can't approve your own request.", 403);
  const [mine] = await query("update approvals set status='approved', decided_by=$2, decided_at=now(), decision_note=$3 where id=$1 and status='waiting' returning id", [approvalId, user.id, note]);
  if (!mine) throw new Problem("Someone has already decided this.", 409);
  const asker = await userById(x.requested_by);
  try {
    if (!asker) throw new Problem("The person who asked is no longer active.", 409);
    // The approver covers the rules named in the request that are theirs to set aside. Other rules in it go on to the next person, and a rule broken since then is asked about afresh.
    const asked = String(x.rule_key).split(","), theirs = (await query("select key from rules where key=any($1) and override_permission=any($2)", [asked, user.permissions])).map((r) => r.key as string);
    const out = await execute(x.command, x.args, asker, `${x.reason} (approved by ${user.name}${note ? `: ${note}` : ""})`, [...new Set([...(x.approved_rules as string[]), asked[0], ...theirs])]);
    await query("insert into history(user_id, actor, action, entity, entity_id, load_id, summary, reason) values ($1,$2,'approval.given','approval',$3,$4,$5,$6)", [user.id, user.name, approvalId, x.load_id, `Approved: ${x.title} (asked by ${asker.name})`, note]);
    return { ok: true, result: out.result, message: out.approval ? "Approved by you. Another rule still needs someone else." : "Approved and done.", warnings: out.warnings };
  } catch (e) {
    await query("update approvals set status='failed', decision_note=$2 where id=$1", [approvalId, e instanceof Problem ? e.message : "It could not be completed."]);
    if (e instanceof Problem) throw new Problem(`Approved, but it could not be completed: ${e.message}`, 409); throw e;
  }
}

/* ---------------------------------- People and personas ---------------------------------- */
/** Who may do what, for everyone, as the database has it now. */
type Access = Map<number, { active: boolean; branch_id: number | null; has: string[] }>;
const access = async (c: Ctx): Promise<Access> => new Map((await c.q("select u.id, u.active, u.branch_id, coalesce(jsonb_agg(distinct x.p) filter (where x.p is not null),'[]') has from users u left join user_personas up on up.user_id=u.id left join personas p on p.id=up.persona_id and p.active left join lateral jsonb_array_elements_text(p.permissions) x(p) on true group by u.id")).map((r) => [r.id, r as any]));
const ADMIN = ALL_PERMISSIONS.filter((p) => p.startsWith("admin.")), full = (has: string[]) => ADMIN.every((p) => has.includes(p));
const above = (has: string[], mine: string[]) => has.filter((p) => !mine.includes(p)), named = (ps: string[]) => ps.slice(0, 3).map((p) => (PERMISSION_LABEL[p] ?? p).toLowerCase()).join("; ") + (ps.length > 3 ? `; and ${ps.length - 3} more` : "");
/** Who may give access. Nobody can raise their own. An administrator, who holds every administration permission, may give others anything. Anyone else who manages people can give only what they have, and can't touch people or personas that go further. */
async function changeAccess(c: Ctx) {
  // One change at a time, or two administrators could remove each other at the same moment.
  await c.q("select pg_advisory_xact_lock(74121)"); const before = await access(c), me = before.get(c.user.id), mine = me?.has ?? []; if (!me?.active || !mine.includes("admin.people")) throw new Problem("You can no longer manage people.", 403);
  const admin = full(mine), some = (a: Access, test: (has: string[]) => boolean) => [...a.values()].some((u) => u.active && test(u.has));
  return {
    /** Stops a people manager from changing something that reaches further than they do. */
    within(has: string[], what: string) { const more = admin ? [] : above(has, mine); if (more.length) throw new Problem(`${what} includes access you don't have yourself: ${named(more)}. Ask an administrator.`, 403); },
    has: (id: number) => before.get(id)?.has ?? [],
    place(old: number | null, now: number | null) { if (!admin && now !== old && now && now !== me!.branch_id && !mine.includes("load.view_all")) throw new Problem("You can only add people to your own branch. Ask an administrator.", 403); },
    async finish() {
      const after = await access(c), own = after.get(c.user.id)!;
      if (!some(after, (h) => h.includes("admin.people"))) throw new Problem("At least one active person must be able to manage people. Give someone else that permission first.", 409);
      if (some(before, full) && !some(after, full)) throw new Problem("At least one active person must keep every administration permission. Give someone else all of them first.", 409);
      const more = above(own.has, mine); if (more.length) throw new Problem(`You can't give yourself more access. This would add: ${named(more)}. Ask another administrator.`, 403);
      if (own.branch_id !== me!.branch_id && !mine.includes("load.view_all")) throw new Problem("You can't move yourself to another branch. Ask another administrator.", 403);
    },
  };
}
command({
  name: "persona.save", title: "Save a persona", permission: "admin.people", schema: z.object({ id: optId, name: text(60).min(2), description: text(300).default(""), permissions: z.array(z.string()).max(100), home: z.string().refine((h) => HOMES.some((x) => x[0] === h), "Choose a first screen.").default("loads"), active: z.boolean().default(true) }),
  async run(c, a) {
    const bad = a.permissions.filter((p) => !ALL_PERMISSIONS.includes(p)); if (bad.length) throw new Problem(`Unknown permission: ${bad.join(", ")}.`);
    const p = JSON.stringify([...new Set(a.permissions)]), v = [a.name, a.description, p, a.home, a.active], who = await changeAccess(c); let before: string[] = [];
    if (a.id) before = (await c.one("select permissions from personas where id=$1 for update", [a.id])).permissions;
    who.within([...before, ...a.permissions], "This persona");
    const [r] = a.id ? await c.q("update personas set name=$1, description=$2, permissions=$3, home=$4, active=$5 where id=$6 returning id", [...v, a.id]) : await c.q("insert into personas(name,description,permissions,home,active) values ($1,$2,$3,$4,$5) returning id", v);
    await who.finish();
    const add = a.permissions.filter((x) => !before.includes(x)), gone = before.filter((x) => !a.permissions.includes(x));
    await c.log("persona.saved", "persona", r.id, `${a.id ? "Changed" : "Created"} persona ${a.name}${add.length && a.id ? `. Added: ${add.map((x) => PERMISSION_LABEL[x]).join("; ")}` : ""}${gone.length ? `. Removed: ${gone.map((x) => PERMISSION_LABEL[x] ?? x).join("; ")}` : ""}`); return r;
  },
});
command({
  name: "persona.remove", title: "Remove a persona", permission: "admin.people", schema: z.object({ id }),
  async run(c, a) { const who = await changeAccess(c), p = await c.one("select * from personas where id=$1", [a.id]); who.within(p.permissions, "This persona"); const [{ n }] = await c.q("select count(*) n from user_personas where persona_id=$1", [a.id]); if (n) throw new Problem(`${n} ${n === 1 ? "person has" : "people have"} this persona. Move them first.`, 409); await c.q("delete from personas where id=$1", [a.id]); await c.log("persona.removed", "persona", a.id, `Removed persona ${p.name}`); },
});
command({
  name: "user.save", title: "Save a person", permission: "admin.people", schema: z.object({ id: optId, name: text(80).min(2), email: z.string().trim().toLowerCase().email("Use a full email address."), phone: text(40).default(""), branch_id: optId, persona_ids: z.array(id).min(1, "Choose at least one persona."), active: z.boolean().default(true), password: z.string().max(200).default("") }),
  async prepare(a) { if (!a.id || a.password) { const p = passwordProblem(a.password); if (p) throw new Problem(p); return hashPassword(a.password); } return ""; },
  async run(c, a, hash: string) {
    if (a.id === c.user.id && !a.active) throw new Problem("You can't switch off your own account.");
    if (a.id === c.user.id && hash) throw new Problem("Change your own password from the menu under your name.");
    let uid = a.id; const who = await changeAccess(c), old = uid ? await c.one("select branch_id from users where id=$1 for update", [uid]) : null;
    if (uid) who.within(who.has(uid), a.id === c.user.id ? "Your account" : `The account of ${a.name}`); who.place(old?.branch_id ?? null, a.branch_id);
    for (const p of await c.q("select name, permissions from personas where id=any($1)", [a.persona_ids])) who.within(p.permissions, `The persona ${p.name}`);
    if (uid) { await c.q("update users set name=$2, email=$3, phone=$4, branch_id=$5, active=$6 where id=$1", [uid, a.name, a.email, a.phone, a.branch_id, a.active]); if (hash) await c.q("update users set password_hash=$2, must_change_password=true, failed_logins=0, locked_until=null where id=$1", [uid, hash]); }
    else uid = (await c.q("insert into users(name,email,phone,branch_id,active,password_hash,must_change_password) values ($1,$2,$3,$4,$5,$6,true) returning id", [a.name, a.email, a.phone, a.branch_id, a.active, hash]))[0].id;
    await c.q("delete from user_personas where user_id=$1", [uid]); for (const p of new Set(a.persona_ids)) await c.q("insert into user_personas values ($1,$2)", [uid, p]);
    if (!a.active) { const [{ n }] = await c.q("select (select count(*) from loads where (owner_id=$1 or supervisor_id=$1) and stage not in ('closed','lost','cancelled'))+(select count(*) from messages where owner_id=$1 and direction='in' and status='new') n", [uid]); if (n) c.warnings.push(`${a.name} still has ${n} open load${n === 1 ? "" : "s"} or message${n === 1 ? "" : "s"}. Hand them to someone else.`); }
    await who.finish(); if (a.id && (!a.active || hash)) await endSessions(c.q, a.id); const ps = await c.q("select name from personas where id=any($1)", [a.persona_ids]);
    await c.log("user.saved", "user", uid, `${a.id ? "Changed" : "Added"} ${a.name}: ${ps.map((p) => p.name).join(", ")}${a.active ? "" : ", switched off"}${a.id && hash ? ", new password given" : ""}`); return { id: uid };
  },
});
command({
  name: "password.change", title: "Change your password", permission: null, schema: z.object({ current: z.string().max(200), next: z.string().max(200) }),
  async prepare(a, u) { if (tooOften(`change:${u.id}`, 10, 15)) throw new Problem("Too many tries. Wait 15 minutes.", 429); const p = passwordProblem(a.next); if (p) throw new Problem(p); if (a.next === a.current) throw new Problem("Choose a password that is different from the current one."); const { checkPassword } = await import("../auth"); const [x] = await query("select password_hash from users where id=$1", [u.id]); if (!(await checkPassword(a.current, x.password_hash))) throw new Problem("The current password is not right."); return hashPassword(a.next); },
  async run(c, _a, h: string) { await c.q("update users set password_hash=$2, must_change_password=false where id=$1", [c.user.id, h]); await endOtherSessions(c.q, c.user.id); await c.log("password.changed", "user", c.user.id, `${c.user.name} changed their password`); },
});

/* ---------------------------------- Rules, set-up ---------------------------------- */
command({
  name: "rule.save", title: "Change a rule", permission: "admin.rules", schema: z.object({ key: z.string(), mode: z.enum(["off", "warn", "approval", "stop"]), params: z.record(z.string(), z.coerce.number().min(0).max(1000)).default({}), override_permission: z.string().default("") }),
  async run(c, a) {
    const r = await c.one("select * from rules where key=$1 for update", [a.key]); if (r.fixed) throw new Problem("This rule is fixed by law and can't be changed.", 403);
    if ((a.mode === "approval" || a.override_permission) && !ALL_PERMISSIONS.includes(a.override_permission || r.override_permission)) throw new Problem("Choose who may approve exceptions.");
    const params = Object.fromEntries(Object.keys(r.params).map((k) => [k, a.params[k] ?? r.params[k]]));
    await c.q("update rules set mode=$2, params=$3, override_permission=$4 where key=$1", [a.key, a.mode, JSON.stringify(params), a.override_permission || r.override_permission]);
    await c.log("rule.changed", "rule", null, `${r.name}: ${r.mode} to ${a.mode}${JSON.stringify(params) !== JSON.stringify(r.params) ? `, ${Object.entries(params).map(([k, v]) => `${k} ${v}`).join(", ")}` : ""}${a.override_permission && a.override_permission !== r.override_permission ? `. Exceptions are now for people who can: ${PERMISSION_LABEL[a.override_permission].toLowerCase()}` : ""}`, { data: { before: { mode: r.mode, params: r.params }, after: { mode: a.mode, params } } });
  },
});
const q = z.object({ key: text(40).min(1), label: text(160).min(1), kind: z.enum(["text", "number", "yesno"]), required: z.boolean().default(false) }), doc = z.object({ kind: text(100).min(2), legal: z.boolean().default(false), phase: z.enum(["dispatch", "delivery"]).default("dispatch") }), chk = z.object({ name: text(120).min(2), phase: z.enum(["dispatch", "delivery"]).default("dispatch") });
command({
  name: "cargo.save", title: "Save a cargo type", permission: "admin.setup", schema: z.object({ id: optId, name: text(80).min(2), category: text(40).min(2), default_unit: z.string().refine((u) => Object.hasOwn(UNITS, u), "Choose a unit."), questions: z.array(q).max(30).default([]), documents: z.array(doc).max(40).default([]), checks: z.array(chk).max(30).default([]), tags: z.array(z.enum(["food", "dry", "liquid", "hazardous", "odour", "dusty", "live", "cold", "valuable", "heavy", "oversize", "dense", "bulk", "wheeled"])).default([]), temp_min: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().nullable()), temp_max: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().nullable()), modes: z.array(z.enum(MODES)).min(1, "Choose at least one way to carry it."), notes: text(500).default(""), active: z.boolean().default(true) }),
  async run(c, a) {
    if (a.temp_min != null && a.temp_max != null && a.temp_min > a.temp_max) throw new Problem("The lowest temperature is above the highest.");
    const v = [a.name, a.category, a.default_unit, JSON.stringify(a.questions), JSON.stringify(a.documents), JSON.stringify(a.checks), JSON.stringify(a.tags), a.temp_min, a.temp_max, JSON.stringify(a.modes), a.notes, a.active];
    const [r] = a.id ? await c.q("update cargo_types set name=$1,category=$2,default_unit=$3,questions=$4,documents=$5,checks=$6,tags=$7,temp_min=$8,temp_max=$9,modes=$10,notes=$11,active=$12 where id=$13 returning id", [...v, a.id]) : await c.q("insert into cargo_types(name,category,default_unit,questions,documents,checks,tags,temp_min,temp_max,modes,notes,active) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id", v);
    if (!r) throw gone("cargo type"); await c.log("cargo.saved", "cargo", r.id, `${a.id ? "Changed" : "Added"} cargo type ${a.name}`); return r;
  },
});
command({ name: "branch.save", title: "Save a branch", permission: "admin.setup", schema: z.object({ id: optId, name: text(60).min(2), city: text(60).default(""), active: z.boolean().default(true) }), async run(c, a) { const [r] = a.id ? await c.q("update branches set name=$1, city=$2, active=$3 where id=$4 returning id", [a.name, a.city, a.active, a.id]) : await c.q("insert into branches(name,city,active) values ($1,$2,$3) returning id", [a.name, a.city, a.active]); if (!r) throw gone("branch"); await c.log("branch.saved", "branch", r.id, `Saved branch ${a.name}`); return r; } });
command({ name: "place.save", title: "Save a place", permission: ["admin.setup", "plan.edit"], schema: z.object({ id: optId, name: text(80).min(2), country: text(60).min(2), kind: z.enum(["port", "city", "airport", "rail", "border"]), code: text(10).default(""), lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180), aliases: z.array(text(60)).max(30).default([]), active: z.boolean().default(true) }), async run(c, a) { const v = [a.name, a.country, a.kind, a.code, a.lat, a.lon, JSON.stringify(a.aliases.map((x) => x.toLowerCase())), a.active]; const [r] = a.id ? await c.q("update locations set name=$1,country=$2,kind=$3,code=$4,lat=$5,lon=$6,aliases=$7,active=$8 where id=$9 returning id", [...v, a.id]) : await c.q("insert into locations(name,country,kind,code,lat,lon,aliases,active) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", v); if (!r) throw gone("place"); await c.log("place.saved", "place", r.id, `Saved place ${a.name}`); return r; } });
command({
  name: "settings.save", title: "Save settings", permission: "admin.setup", schema: z.object({ company: z.object({ name: text(100).min(2), address: text(300).default(""), tax_id: text(40).default(""), bank: text(300).default("") }), fx: z.partialRecord(z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD"]), z.coerce.number().positive()), margin: z.object({ target: z.coerce.number().min(0).max(80) }), quote_days: z.coerce.number().int().min(1).max(90), tax_pct: z.coerce.number().min(0).max(50), features: z.object({ fleet: z.boolean().default(false) }) }).partial({ company: true, fx: true, margin: true, quote_days: true, tax_pct: true, features: true }),
  async run(c, a) { for (const [k, v] of Object.entries(a)) if (v !== undefined) await c.q("insert into settings(key,value) values ($1,$2) on conflict (key) do update set value=$2, updated_at=now()", [k, JSON.stringify(k === "fx" ? { ...(v as Row), INR: 1 } : v)]); await c.log("settings.saved", "settings", null, `Changed settings: ${Object.keys(a).join(", ").replaceAll("_", " ")}`, { data: a }); },
});
command({ name: "target.save", title: "Save a target", permission: ["target.edit", "admin.setup"], schema: z.object({ year: z.coerce.number().int().min(2000).max(2100), quarter: z.coerce.number().int().min(1).max(4), revenue: money, margin_pct: z.coerce.number().min(0).max(100) }), async run(c, a) { await c.q("insert into targets values ($1,$2,$3,$4) on conflict (year,quarter) do update set revenue=$3, margin_pct=$4", [a.year, a.quarter, a.revenue, a.margin_pct]); await c.log("target.saved", "settings", null, `Target for quarter ${a.quarter} of ${a.year} saved`); } });
command({
  name: "rate.save", title: "Save a rate", permission: "rates.manage", schema: z.object({ id: optId, partner_id: id, mode: z.enum(MODES), origin_id: id, dest_id: id, category: text(40).default("any"), unit: z.string().refine((u) => Object.hasOwn(UNITS, u), "Choose a unit."), band_from: money.default(0), band_to: optNum, rate: z.coerce.number().positive("Enter the rate."), currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD"]).default("INR"), min_charge: money.default(0), valid_from: day, valid_to: day, transit_days: z.coerce.number().min(0).max(200), note: text(200).default(""), active: z.boolean().default(true) }),
  async run(c, a) {
    if (a.valid_to < a.valid_from) throw new Problem("The rate ends before it starts."); if (a.origin_id === a.dest_id) throw new Problem("A rate needs two different places."); if (a.band_to != null && a.band_to < a.band_from) throw new Problem("The band ends before it starts.");
    const p = await c.one("select name, kinds from partners where id=$1", [a.partner_id]); if (!p.kinds.includes(a.mode)) throw new Problem(`${p.name} does not carry cargo by ${a.mode}.`);
    const v = [a.partner_id, a.mode, a.origin_id, a.dest_id, a.category, a.unit, a.band_from, a.band_to, a.rate, a.currency, a.min_charge, a.valid_from, a.valid_to, a.transit_days, a.note, a.active];
    const [r] = a.id ? await c.q("update rates set partner_id=$1,mode=$2,origin_id=$3,dest_id=$4,category=$5,unit=$6,band_from=$7,band_to=$8,rate=$9,currency=$10,min_charge=$11,valid_from=$12,valid_to=$13,transit_days=$14,note=$15,active=$16 where id=$17 returning id", [...v, a.id]) : await c.q("insert into rates(partner_id,mode,origin_id,dest_id,category,unit,band_from,band_to,rate,currency,min_charge,valid_from,valid_to,transit_days,note,active) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id", v);
    if (!r) throw gone("rate"); await c.log("rate.saved", "rate", r.id, `${a.id ? "Changed" : "Added"} a ${a.mode} rate from ${p.name}`, { data: a }); return r;
  },
});
command({ name: "surcharge.save", title: "Save a surcharge", permission: "rates.manage", schema: z.object({ id: optId, name: text(80).min(2), kind: z.enum(["percent", "per_unit", "fixed"]), value: money, applies_to: z.array(text(20)).default([]), mode: z.union([z.literal(""), z.enum(MODES)]).default(""), active: z.boolean().default(true) }), async run(c, a) { if (a.kind === "percent" && a.value > 200) throw new Problem("That percentage looks too high."); const v = [a.name, a.kind, a.value, JSON.stringify(a.applies_to), a.mode, a.active]; const [r] = a.id ? await c.q("update surcharges set name=$1,kind=$2,value=$3,applies_to=$4,mode=$5,active=$6 where id=$7 returning id", [...v, a.id]) : await c.q("insert into surcharges(name,kind,value,applies_to,mode,active) values ($1,$2,$3,$4,$5,$6) returning id", v); if (!r) throw gone("surcharge"); await c.log("surcharge.saved", "surcharge", r.id, `Saved surcharge ${a.name}`); return r; } });
command({
  name: "vendor.save", title: "Save a vendor", permission: "vendor.manage", schema: z.object({ id: optId, name: text(120).min(2), contact: text(80).default(""), email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Use a full email address.")]).default(""), phone: text(40).default(""), kind: text(40).default("Forwarder"), city: text(60).default(""), credit_limit: optNum, credit_days: z.coerce.number().int().min(0).max(365).optional(), preferred: z.boolean().default(false), status: z.enum(["active", "paused", "blocked"]).default("active"), notes: text(1000).default("") }),
  async run(c, a) {
    const old = a.id ? await c.one("select * from vendors where id=$1 for update", [a.id]) : null, limit = a.credit_limit ?? old?.credit_limit ?? 0, days = a.credit_days ?? old?.credit_days ?? 0;
    if (limit !== (old?.credit_limit ?? 0) || days !== (old?.credit_days ?? 0)) c.need("credit.change");
    const v = [a.name, a.contact, a.email, a.phone, a.kind, a.city, limit, days, a.preferred, a.status, a.notes];
    const [r] = a.id ? await c.q("update vendors set name=$1,contact=$2,email=$3,phone=$4,kind=$5,city=$6,credit_limit=$7,credit_days=$8,preferred=$9,status=$10,notes=$11 where id=$12 returning id", [...v, a.id]) : await c.q("insert into vendors(name,contact,email,phone,kind,city,credit_limit,credit_days,preferred,status,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id", v);
    await c.log("vendor.saved", "vendor", r.id, `${a.id ? "Changed" : "Added"} vendor ${a.name}`); return r;
  },
});
command({ name: "key.create", title: "Create an access key", permission: "admin.connections", schema: z.object({ name: text(60).min(2, "Name what will use it.") }), async run(c, a) { const key = "lsk_" + randomBytes(24).toString("base64url"); const [r] = await c.q("insert into api_keys(name, key_hash, created_by) values ($1,$2,$3) returning id", [a.name, sha(key), c.user.id]); await c.log("key.created", "key", r.id, `Access key created for ${a.name}`); return { id: r.id, key }; } });
command({ name: "key.stop", title: "Stop an access key", permission: "admin.connections", schema: z.object({ id }), async run(c, a) { const k = await c.one("update api_keys set active=false where id=$1 returning name", [a.id]); await c.log("key.stopped", "key", a.id, `Access key stopped: ${k.name}`); } });

/* ---------------------------------- Handover ---------------------------------- */
command({
  name: "handover.write", title: "Hand over your shift", permission: "handover.write", schema: z.object({ to_user_id: optId, note: text(3000).default("") }),
  async run(c, a) {
    if (a.to_user_id === c.user.id) throw new Problem("Choose someone else to hand over to.");
    if (a.to_user_id) await c.one("select id from users where id=$1 and active", [a.to_user_id], "That person is no longer active.");
    const { handoverDraft } = await import("../views/people"); const body = await handoverDraft(c.q, c.user);
    const [r] = await c.q("insert into handovers(user_id, to_user_id, branch_id, body, note) values ($1,$2,$3,$4,$5) returning id", [c.user.id, a.to_user_id, c.user.branch_id, JSON.stringify(body), a.note]); await c.log("handover.written", "handover", r.id, `${c.user.name} handed over the shift`); return r;
  },
});
command({ name: "handover.read", title: "Mark a handover read", permission: null, schema: z.object({ id }), async run(c, a) { const h = await c.one("select * from handovers where id=$1", [a.id]); if (h.user_id === c.user.id || (h.to_user_id ? h.to_user_id !== c.user.id : h.branch_id !== c.user.branch_id)) throw new Problem("This handover is for someone else.", 403); await c.q("update handovers set read_at=coalesce(read_at,now()) where id=$1", [a.id]); } });

/* ---------------------------------- Own vehicles: optional, off at first ---------------------------------- */
async function fleetOn(c: Ctx) { if (!(await c.setting<Row>("features", {})).fleet) throw new Problem("Own vehicles are switched off. An administrator can switch them on in Settings.", 409); }
command({ name: "vehicle.save", title: "Save a vehicle", permission: "fleet.manage", schema: z.object({ id: optId, number: text(30).min(3).transform((s) => s.toUpperCase()), kind: text(40).default("Truck"), capacity_t: money.default(0), driver_name: text(80).default(""), driver_score: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().min(0).max(100).nullable()), status: z.enum(["free", "on trip", "in workshop"]).default("free"), next_service_on: optDay, odometer_km: money.default(0), notes: text(500).default("") }), async run(c, a) { await fleetOn(c); const v = [a.number, a.kind, a.capacity_t, a.driver_name, a.driver_score, a.status, a.next_service_on, a.odometer_km, a.notes]; const [r] = a.id ? await c.q("update vehicles set number=$1,kind=$2,capacity_t=$3,driver_name=$4,driver_score=$5,status=$6,next_service_on=$7,odometer_km=$8,notes=$9 where id=$10 returning id", [...v, a.id]) : await c.q("insert into vehicles(number,kind,capacity_t,driver_name,driver_score,status,next_service_on,odometer_km,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", v); if (!r) throw gone("vehicle"); await c.log("vehicle.saved", "vehicle", r.id, `Saved vehicle ${a.number}`); return r; } });
command({ name: "fuel.add", title: "Add fuel", permission: "fleet.manage", schema: z.object({ vehicle_id: id, filled_on: day, litres: z.coerce.number().positive().max(5000), amount: money, odometer_km: money }), async run(c, a) { await fleetOn(c); if (a.filled_on > today()) throw new Problem("That date is in the future."); const v = await c.one("select * from vehicles where id=$1 for update", [a.vehicle_id]); if (a.odometer_km < v.odometer_km) throw new Problem(`The last reading was ${v.odometer_km} km.`); await c.q("insert into fuel_entries(vehicle_id,filled_on,litres,amount,odometer_km) values ($1,$2,$3,$4,$5)", [a.vehicle_id, a.filled_on, a.litres, a.amount, a.odometer_km]); await c.q("update vehicles set odometer_km=$2 where id=$1", [a.vehicle_id, a.odometer_km]); await c.log("fuel.added", "vehicle", a.vehicle_id, `${v.number}: ${a.litres} litres`); } });
command({ name: "service.add", title: "Add maintenance", permission: "fleet.manage", schema: z.object({ vehicle_id: id, kind: text(80).min(2), due_on: optDay, done_on: optDay, cost: money.default(0), notes: text(500).default("") }), async run(c, a) { await fleetOn(c); const v = await c.one("select number from vehicles where id=$1", [a.vehicle_id]); await c.q("insert into maintenance(vehicle_id,kind,due_on,done_on,cost,notes) values ($1,$2,$3,$4,$5,$6)", [a.vehicle_id, a.kind, a.due_on, a.done_on, a.cost, a.notes]); await c.log("service.added", "vehicle", a.vehicle_id, `${v.number}: ${a.kind}`); } });
