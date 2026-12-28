/** Look at a page as one of the example people: npx tsx tests/ui/look.ts <persona user id> </path> <out.png> [phone] [dark] */
import { chromium, devices } from "playwright-core";
(async () => {
  const [who, path, out, ...o] = process.argv.slice(2), base = process.env.BASE ?? "http://localhost:3000", b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
  const c = await b.newContext({ ...(o.includes("phone") ? devices["iPhone 13"] : { viewport: { width: 1440, height: 900 } }), colorScheme: o.includes("dark") ? "dark" : "light" } as any), p = await c.newPage(), bad: string[] = [];
  p.on("console", (m) => { if (m.type() === "error") bad.push(m.text()); }); p.on("pageerror", (e) => bad.push(String(e))); p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  if (who !== "0") { const r = await c.request.post(`${base}/api/auth`, { data: { demo: Number(who) } }); if (!r.ok()) throw new Error(await r.text()); }
  await p.goto(base + path, { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 1) bad.push(`Page is ${wide}px wider than the screen`);
  await p.screenshot({ path: out, fullPage: o.includes("full") }); console.log(bad.length ? bad.join("\n") : "No errors"); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
