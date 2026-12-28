import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkAll } from "./checks";
import { adminDay, ADMIN_EMAIL, adminPassword, browsing, downloads, handovers, morning, openCompany, questions, runLoads, settleMatches, silence, type World } from "./day";
import { makeDay, STAFF } from "./plan";
import { problems, refusals, times, totals } from "./people";
import { BASE, build, connect, ROOT, startPostgres, startServer, stopPostgres, stopServer } from "./stack";

/** A whole company at work for one day. See README.md beside this file. */
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1], seed = Number(arg("seed") ?? 7), size = Number(arg("loads") ?? 132);
const pct = (v: number[], p: number) => v[Math.min(v.length - 1, Math.floor(v.length * p))], ms = (n: number) => `${Math.round(n)}`.padStart(6);
async function main() {
  const began = Date.now(), took = (t: number) => `${((Date.now() - t) / 1000).toFixed(0)} s`, steps: string[] = [], step = async <T,>(name: string, f: () => Promise<T>): Promise<T> => { const t = Date.now(); process.stdout.write(`${name}...`); const x = await f(); process.stdout.write(` ${took(t)}\n`); steps.push(`${name}: ${took(t)}`); return x; };
  const pg = await startPostgres(); console.log(`Postgres ${pg} is ready. Production build: ${build(process.argv.includes("--build"))}.`);
  const secret = "practice-only-secret", w = { db: connect(), seed, loads: makeDay(seed, size), secret, facts: { silent: [] }, load: new Map(), refTruth: new Map(), branchesOf: new Map(), ownersOf: new Map(), sent: [], stop: false } as unknown as World; w.db.on("error", () => {});
  await startServer({ DEMO_DATA: "off", ADMIN_EMAIL, ADMIN_PASSWORD: adminPassword(seed), COMPANY_NAME: "Practice Logistics", WHATSAPP_APP_SECRET: secret, WHATSAPP_VERIFY_TOKEN: "practice-only-token" }); const opened = Date.now();
  await step(`Hiring ${STAFF.reduce((s, x) => s + x[1], 1)} people and filling in partners, rates, vendors and ships`, () => openCompany(w));
  const visits = browsing(w), side = Promise.all([adminDay(w), handovers(w), questions(w), downloads(w)].map((p) => p.catch((e) => { problems.push(`Beside the loads: ${e.message}`); }))), quiet = silence(w, Date.now() + 240_000).catch((e) => { problems.push(`Silent partners: ${e.message}`); });
  const made = await step(`${w.loads.reduce((s, l) => s + l.asks.length, 0)} enquiries for ${w.loads.length} real loads arrive in ten ways`, () => morning(w));
  await step("Deciding which enquiries are the same load", () => settleMatches(w, made));
  await step("Every load runs from quote to payment, all at once", () => runLoads(w, made)); w.facts.loadsDone = true;
  await step("Waiting for silent partners, questions and downloads to finish", async () => { await quiet; await side; }); w.stop = true; await visits; const day = took(opened);
  const results = await step("Checking", () => checkAll(w, made)), bad = results.filter((r) => r.wrong.length), f = w.facts;

  const table = [...times].map(([name, v]) => { v.sort((a, b) => a - b); return { name, n: v.length, median: pct(v, 0.5), p95: pct(v, 0.95), worst: v.at(-1)! }; }).sort((a, b) => a.name.localeCompare(b.name)), all = [...times.values()].flat().sort((a, b) => a - b), reading = [...times].filter(([k]) => /^(view|page)/.test(k)).flatMap(([, v]) => v).sort((a, b) => a - b), doing = [...times].filter(([k]) => /^(do|approve)/.test(k)).flatMap(([, v]) => v).sort((a, b) => a - b);
  const line = (name: string, v: number[]) => `${name.padEnd(34)}${String(v.length).padStart(7)}${ms(pct(v, 0.5))}${ms(pct(v, 0.95))}${ms(v.at(-1)!)}`;
  const text = [
    "", `${bad.length || problems.length ? "NOT CLEAN" : "ALL CLEAR"}   seed ${seed}, ${w.loads.length} real loads, whole day ${day}, everything ${took(began)}`, "",
    `People: ${Object.entries(w.staff).map(([k, v]) => `${v.length} ${k}`).join(", ")}. Total ${Object.values(w.staff).flat().length}, each with an own sign-in.`,
    `Requests: ${totals.requests} (${totals.views} views, ${totals.pages} whole pages, ${totals.commands} actions, ${totals.files} files). Done ${totals.done}, sent for approval ${totals.asked}, refused with a message ${totals.refused}, failed on the server ${totals.server_errors}.`,
    `Loads ended as: ${Object.entries(f.stages).map(([k, v]) => `${v} ${k}`).join(", ")}.`,
    `Reading by the built-in reader, before a person corrected it: ${f.read.messages} messages; right cargo ${f.read.cargo}, quantity ${f.read.quantity}, route ${f.read.route}, ready date ${f.read.ready}.`,
    `Same load asked again: agent found ${f.sameFound} and was unsure about ${f.sameUnsure}; people joined ${f.sameMissed} it missed. ${f.lookalikes} lookalikes; the agent wrongly suggested "same" ${f.wronglySame} times, and a person decided each one.`,
    `Little ship: ${f.small.asked} loads asked at once, ${f.small.refused} refused, ${f.small.aboard} of ${f.small.room} t used. Booking races: ${f.races ?? 0}. Silent partners: ${f.silence.quiet}, asked ${f.silence.asked}, alerts ${f.silence.alerts}, answered ${f.silence.answered}, noticed within ${f.silence.seconds} s.`,
    `Stories: ${Object.entries(f.used).sort().map(([k, v]) => `${k} ${v}`).join(", ")}.`, `Rules met and approved: ${Object.entries(f.rules).map(([k, v]) => `${k} ${v}`).join("; ")}.`, "",
    "Checks", ...results.flatMap((r) => [`${r.wrong.length ? "  WRONG" : "  ok   "} ${r.name} (${r.checked} looked at)`, ...r.wrong.slice(0, 12).map((x) => `           ${x}`), ...(r.wrong.length > 12 ? [`           and ${r.wrong.length - 12} more`] : [])]), "",
    problems.length ? `Problems during the day: ${problems.length}` : "Problems during the day: none", ...[...new Set(problems)].slice(0, 60).map((p) => `  - ${p}`), "",
    "Refusals, all expected", ...[...refusals].sort((a, b) => b[1].n - a[1].n).slice(0, 50).map(([k, v]) => `  ${String(v.n).padStart(4)}  ${k}`), "",
    `${"Milliseconds, as a person waits".padEnd(34)}  times median   95th  worst`, line("All reading", reading), line("All actions", doing), line("Everything", all), "", ...table.map((t) => `${t.name.slice(0, 33).padEnd(34)}${String(t.n).padStart(7)}${ms(t.median)}${ms(t.p95)}${ms(t.worst)}`), "",
    "Simulated, not real: the people, vendors, partners and ships; message delivery (nothing leaves this computer, email, WhatsApp and ship positions are not connected); Claude (the built-in reader and answers do the agents' work); the passing of time for silent partners. Real: the production build, HTTP, sign-in, Postgres, Excel files and every rule.", ""].join("\n");
  mkdirSync(join(ROOT, "qa-output"), { recursive: true }); writeFileSync(join(ROOT, "qa-output/summary.txt"), text); console.log(text); await w.db.end(); process.exitCode = bad.length || problems.length ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exitCode = 2; }).finally(async () => { await stopServer(); if (!process.argv.includes("--keep")) stopPostgres(); console.log(`Server at ${BASE} stopped. The summary is in qa-output/summary.txt.`); process.exit(); });
