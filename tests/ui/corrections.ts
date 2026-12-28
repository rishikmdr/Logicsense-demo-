/** Clicks through every correction a person can make on a load, as the people who make them: npx tsx tests/ui/corrections.ts [folder for pictures] [phone]. Needs a running copy with example data. */
import { chromium, devices, type Page } from "playwright-core";
const base = process.env.BASE ?? "http://localhost:3000", dir = process.argv[2] ?? "/tmp", phone = process.argv.includes("phone"), bad: string[] = [], good: string[] = [];
const view = async (p: Page, name: string, q: Record<string, string | number> = {}) => { const r = await p.request.get(`${base}/api/view/${name}?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`); if (!r.ok()) throw new Error(`${name}: ${await r.text()}`); const j = await r.json(); return j.data ?? j; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
  const as = async (id: number) => { const c = await b.newContext({ ...(phone ? devices["iPhone 13"] : { viewport: { width: 1440, height: 1000 } }) } as any), p = await c.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => bad.push(`page error: ${e}`)); p.on("response", (r) => { if (r.status() >= 500) bad.push(`${r.status()} ${r.url()}`); }); const r = await c.request.post(`${base}/api/auth`, { data: { demo: id } }); if (!r.ok()) throw new Error(await r.text()); return p; };
  const step = async (name: string, run: () => Promise<void>) => { try { await run(); good.push(name); } catch (e: any) { bad.push(`${name}: ${String(e.message ?? e).split("\n").slice(0, 3).join(" ")}`); } };
  const open = async (p: Page, id: number, tab: string) => { await p.goto(`${base}/loads/${id}?tab=${tab}`, { waitUntil: "networkidle" }); };
  const dialog = (p: Page) => p.getByRole("dialog"), shot = async (p: Page, n: string) => { const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 1) bad.push(`${n}: ${w}px wider than the screen`); await p.screenshot({ path: `${dir}/${n}${phone ? "-phone" : ""}.png` }); };
  const save = async (p: Page, button: string | RegExp) => { await dialog(p).getByRole("button", { name: button }).last().click(); await dialog(p).waitFor({ state: "detached" }); await p.waitForTimeout(400); };
  const head = await as(12), money = await as(15), loads: any[] = (await view(head, "loads", { limit: 200 })).rows, of = (stage: string) => loads.filter((l) => l.stage === stage);
  const pick = async (stage: string, ok: (l: any) => any) => { for (const r of of(stage)) { const l = await view(head, "load", { id: r.id }), x = ok(l); if (x) return { l, x }; } throw new Error(`no ${stage} load fits`); };

  await step("close and reopen an enquiry", async () => {
    const { l, x } = await pick("enquiry", (l) => l.enquiries.length > 1 && l.enquiries.find((e: any) => e.vendor && !["withdrawn", "lost"].includes(e.status))); await open(head, l.id, "enquiries");
    const row = head.locator("li", { has: head.getByText(x.ref) }).first(); await row.getByRole("button", { name: "Close", exact: true }).click(); await dialog(head).getByLabel("Why?").fill("They bought elsewhere"); await shot(head, "close-enquiry"); await save(head, "Close the enquiry");
    await row.getByText("Closed: They bought elsewhere").waitFor(); await row.getByRole("button", { name: "Reopen" }).click(); await dialog(head).getByRole("textbox").fill("They called back"); await save(head, "Reopen it"); await row.getByRole("button", { name: "Close", exact: true }).waitFor();
  });
  const last = (l: any) => !l.batches.length && !l.parent_id && l.legs.length && ["moving"].includes(l.legs.at(-1).status) && !l.legs.at(-1).voyage_id && l.legs.at(-1);
  await step("part delivery", async () => { const { l, x } = await pick("moving", last); await open(head, l.id, "move"); await head.getByRole("button", { name: "Part delivered" }).click(); await dialog(head).getByLabel(/Delivered now/).fill("1"); await shot(head, "part"); await save(head, "Save the part"); const n = await view(head, "load", { id: l.id }); if (n.delivered_qty !== 1) throw new Error(`delivered ${n.delivered_qty}, leg ${x.id}`); });
  await step("hand over to another carrier", async () => {
    const { l, x } = await pick("moving", last); await open(head, l.id, "move"); await head.getByRole("button", { name: "Hand over" }).click(); const d = dialog(head); await d.getByLabel("Who takes over?").selectOption({ index: 1 }); const place = d.getByLabel("Where is the cargo now?"); await place.click(); const at = x.mode === "sea" ? "Colombo" : "Nagpur"; await place.fill(at); await head.getByRole("option", { name: new RegExp(at) }).first().click();
    await d.getByLabel(/first carrier is paid|is paid, in rupees/).first().fill("10000"); await d.getByLabel(/new carrier is paid/).fill("20000"); await d.getByLabel(/Why does the carrier/).fill("Truck broke down"); await shot(head, "handover"); await save(head, "Hand over"); await head.getByText("Handed over", { exact: true }).first().waitFor(); await shot(head, "handed-over");
  });
  await step("short delivery", async () => {
    const { l } = await pick("moving", (l) => last(l) && l.checks.every((k: any) => k.phase !== "delivery" || k.done) && last(l)); await open(head, l.id, "move"); await head.getByRole("button", { name: "Finish the leg" }).click(); const d = dialog(head); await d.getByText("Some is missing").click(); await d.getByLabel(/How much arrived/).fill("5"); await d.getByLabel("What happened?").fill("Two bundles missing"); await shot(head, "short"); await save(head, "Mark as delivered");
    const n = await view(head, "load", { id: l.id }); if (n.delivery_result !== "short") throw new Error(`result ${n.stage} ${n.delivery_result}`); await head.reload({ waitUntil: "networkidle" }); await shot(head, "short-after");
  });
  await step("cargo comes back", async () => {
    const { l, x } = await pick("moving", last); await open(head, l.id, "move"); await head.getByRole("button", { name: "Finish the leg" }).click(); const d = dialog(head); await d.getByText("It came back").click(); await d.getByLabel(/What happened|Why/).first().fill("Refused at the gate"); await save(head, "Record the return");
    await head.getByText("Send the cargo again").first().waitFor(); await shot(head, "came-back"); await head.getByRole("button", { name: "Add a leg" }).first().click(); await shot(head, "came-back-leg"); await save(head, "Add the leg");
    const n = (await view(head, "load", { id: l.id })).legs.filter((g: any) => g.load_id === l.id && g.status === "planned").at(-1); if (n?.from_id !== x.from_id || n?.to_id !== x.to_id) throw new Error(`new leg goes ${n?.from} to ${n?.to}, not ${x.from} to ${x.to}`);
  });
  await step("correct and remove a charge", async () => {
    const { l } = await pick("delivered", (l) => !l.parent_id); await open(money, l.id, "money"); await money.getByRole("button", { name: "Add a charge" }).click(); await dialog(money).getByLabel("Amount, in rupees").fill("5000"); await save(money, "Add the charge");
    await money.getByRole("button", { name: "Correct" }).last().click(); await dialog(money).getByLabel("Amount, in rupees").fill("4500"); await dialog(money).getByLabel("What was wrong?").fill("Typed wrong"); await shot(money, "charge"); await save(money, "Save the correction"); await money.getByText("₹4,500").first().waitFor();
    await money.getByRole("button", { name: "Remove" }).last().click(); await dialog(money).getByRole("textbox").fill("Not ours"); await save(money, "Remove it"); if (await money.getByText("₹4,500").count()) throw new Error("still there");
  });
  await step("credit note", async () => {
    const { l } = await pick("invoiced", (l) => l.invoices?.some((i: any) => i.status === "open" && i.kind !== "advance")); await open(money, l.id, "money"); await money.getByRole("button", { name: "Credit note" }).first().click(); await dialog(money).getByLabel(/Amount/).fill("1000"); await dialog(money).getByLabel(/What was wrong/).fill("Agreed discount"); await shot(money, "credit"); await save(money, "Make the credit note"); await money.getByText(/less .* credit/).first().waitFor(); await shot(money, "credit-after");
    const i = (await view(money, "load", { id: l.id })).invoices.find((i: any) => i.credited > 0); await money.goto(`${base}/money?invoice=${i.id}`, { waitUntil: "networkidle" }); await dialog(money).getByText(/Credit note/).first().waitFor(); await shot(money, "credit-invoice"); await money.goto(`${base}/print/invoice/${i.id}`, { waitUntil: "networkidle" }); await money.getByText(/Credit note/).first().waitFor(); await shot(money, "credit-print");
  });
  await b.close(); console.log(good.map((g) => `ok    ${g}`).join("\n")); if (bad.length) { console.log(bad.map((x) => `WRONG ${x}`).join("\n")); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exit(1); });
