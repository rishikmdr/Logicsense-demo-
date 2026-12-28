/** Sending and ship tracking, against fake servers on this computer. Nothing real is ever contacted: any other address fails the test. */
import { createServer, type Server } from "node:http";
import net from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

process.env.DEMO_DATA = "off"; delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
const { query, closeDb } = await import("../../lib/db"), { channelStatus, deliver, sendWaiting } = await import("../../lib/connect/send"), { ships, shipStatus } = await import("../../lib/connect/ships");

type Answer = { status?: number; body?: unknown; hang?: boolean };
let http: Server, mail: net.Server, web = "", answers: Answer[] = [], asked: { url: string; auth?: string; body: any }[] = [], mails: string[] = [], refuseTo = "", failFirst = 0;
const realFetch = globalThis.fetch;
beforeAll(async () => {
  http = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { asked.push({ url: q.url!, auth: q.headers.authorization, body: b ? JSON.parse(b) : null }); const a = answers.shift() ?? {}; if (a.hang) return void r.destroy(); r.writeHead(a.status ?? 200, { "content-type": "application/json" }); r.end(JSON.stringify(a.body ?? {})); }); });
  mail = net.createServer((s) => {
    let data = false, text = ""; s.write("220 fake\r\n"); s.on("error", () => {});
    s.on("data", (d) => {
      if (data) { text += d; if (text.endsWith("\r\n.\r\n")) { data = false; mails.push(text); text = ""; s.write("250 taken\r\n"); } return; }
      for (const l of String(d).split("\r\n").filter(Boolean)) {
        if (/^(EHLO|HELO)/i.test(l)) s.write("250 fake\r\n"); else if (/^MAIL/i.test(l) && failFirst-- > 0) s.write("451 try later\r\n"); else if (/^RCPT/i.test(l)) s.write(refuseTo && l.includes(refuseTo) ? "550 nobody here\r\n" : "250 ok\r\n");
        else if (/^DATA/i.test(l)) { data = true; s.write("354 go\r\n"); } else if (/^QUIT/i.test(l)) s.end("221 bye\r\n"); else s.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((ok) => http.listen(0, "127.0.0.1", ok)); await new Promise<void>((ok) => mail.listen(0, "127.0.0.1", ok));
  web = `http://127.0.0.1:${(http.address() as net.AddressInfo).port}`;
  globalThis.fetch = ((u: string | URL, o?: RequestInit) => { const x = new URL(String(u)); if (!["graph.facebook.com", "api.vesselfinder.com"].includes(x.hostname)) throw new Error(`Unexpected address ${x.hostname}`); return realFetch(web + x.pathname + x.search, o); }) as typeof fetch;
  await query("select 1");
}, 30_000);
afterAll(async () => { globalThis.fetch = realFetch; http.close(); mail.close(); await closeDb(); });
beforeEach(() => { answers = []; asked = []; mails = []; refuseTo = ""; failFirst = 0; Object.assign(process.env, { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_ID: "555", EMAIL_FROM: "LogiSense <desk@logisense.test>", SMTP_URL: `smtp://127.0.0.1:${(mail.address() as net.AddressInfo).port}`, VESSELFINDER_KEY: "secret-key" }); });

async function message(channel: string, recipient: string, body = "Your cargo reached the port today.", qa = "passed") {
  const [r] = await query("insert into agent_runs(trace, agent, task, worker, qa, qa_by, attempts) values ('t','tracking','Wrote it','built-in',$1,'QA agent, built-in checks',1) returning id", [qa]);
  return (await query("insert into messages(channel, direction, recipient, subject, body, delivery, status, run_id) values ($1,'out',$2,'Hello',$3,'waiting','sent',$4) returning id", [channel, recipient, body, r.id]))[0].id as number;
}
const state = async (id: number) => (await query("select delivery, external_id from messages where id=$1", [id]))[0];

test("WhatsApp: the request follows Meta's documentation", async () => {
  answers = [{ body: { messages: [{ id: "wamid.1" }] } }]; const id = await message("whatsapp", "+91 98 7654-3210"); await deliver(id);
  expect(await state(id)).toEqual({ delivery: "sent", external_id: "wamid.1" });
  expect(asked).toEqual([{ url: "/v26.0/555/messages", auth: "Bearer tok", body: { messaging_product: "whatsapp", recipient_type: "individual", to: "+919876543210", type: "text", text: { preview_url: false, body: "Your cargo reached the port today." } } }]);
  await deliver(id); expect(asked.length).toBe(1);
});
test("WhatsApp: tries again when busy, never after an unclear answer", async () => {
  answers = [{ status: 429, body: { error: { code: 130429 } } }, { body: { messages: [{ id: "wamid.2" }] } }]; let id = await message("whatsapp", "+919876543210"); await deliver(id);
  expect((await state(id)).delivery).toBe("sent"); expect(asked.length).toBe(2);
  asked = []; answers = [{ hang: true }]; id = await message("whatsapp", "+919876543210"); await deliver(id);
  expect((await state(id)).delivery).toBe("failed"); expect(asked.length).toBe(1); expect(channelStatus.whatsapp.message).toContain("not certain");
});
test("WhatsApp: a bad token shows on the Connections page, a bad number does not", async () => {
  answers = [{ status: 401, body: { error: { code: 190 } } }]; await deliver(await message("whatsapp", "+919876543210")); expect(channelStatus.whatsapp).toMatchObject({ ok: false, message: expect.stringContaining("WHATSAPP_TOKEN") });
  answers = [{ body: { messages: [{ id: "wamid.3" }] } }]; await deliver(await message("whatsapp", "+919876543210")); expect(channelStatus.whatsapp.ok).toBe(true);
  asked = []; const id = await message("whatsapp", "9876543210"); await deliver(id); expect((await state(id)).delivery).toBe("failed"); expect(asked.length).toBe(0);
  answers = [{ status: 400, body: { error: { code: 131047 } } }]; await deliver(await message("whatsapp", "+919876543210")); expect(channelStatus.whatsapp.ok).toBe(true);
});
test("Email: sent once, tried again after 'try later', refused address and dead server fail clearly", async () => {
  let id = await message("email", "a@buyer.test"); await deliver(id); expect((await state(id)).delivery).toBe("sent"); expect(mails.length).toBe(1); expect(mails[0]).toContain(`<logisense-${id}-`);
  failFirst = 1; id = await message("email", "b@buyer.test"); await deliver(id); expect((await state(id)).delivery).toBe("sent"); expect(mails.length).toBe(2);
  refuseTo = "nobody"; id = await message("email", "nobody@buyer.test"); await deliver(id); expect((await state(id)).delivery).toBe("failed"); expect(channelStatus.email.ok).toBe(true);
  process.env.SMTP_URL = "smtp://127.0.0.1:1"; id = await message("email", "a@buyer.test"); await deliver(id); expect((await state(id)).delivery).toBe("failed"); expect(channelStatus.email.message).toContain("could not be reached");
}, 30_000);
test("Nothing leaves without a QA pass, to an example contact, or when not connected", async () => {
  let id = await message("email", "a@buyer.test", "Hello there, news.", "held"); await deliver(id); expect((await state(id)).delivery).toBe("not checked");
  for (const [ch, to] of [["email", "desk@saffron.example.com"], ["whatsapp", "+91 00000 10001"]]) { id = await message(ch, to); await deliver(id); expect((await state(id)).delivery).toBe("example"); }
  delete process.env.SMTP_URL; id = await message("email", "a@buyer.test"); await deliver(id); expect((await state(id)).delivery).toBe("not connected");
  expect(mails.length + asked.length).toBe(0);
});
test("After a crash: waiting messages go out, half-sent ones are marked failed", async () => {
  const a = await message("email", "a@buyer.test"), b = await message("email", "a@buyer.test"); await query("update messages set created_at=now()-interval '20 minutes', delivery=case when id=$1 then 'waiting' else 'sending' end where id in ($1,$2)", [a, b]);
  await sendWaiting(); expect((await state(a)).delivery).toBe("sent"); expect((await state(b)).delivery).toBe("failed"); expect(mails.length).toBe(1);
});
test("Ships: correct request, positions saved, asked again only after 30 minutes", async () => {
  const stops = JSON.stringify([]); await query("insert into voyages(name, mode, imo, mmsi, stops, capacity_t, capacity_cbm, cost_per_t) values ('One','sea','9175717','',$1,1,1,1),('Two','sea','','235012345',$1,1,1,1),('Three','sea','1234560','',$1,1,1,1)", [stops]);
  answers = [{ body: { error: "Invalid Userkey!" } }]; await ships(); expect(shipStatus).toMatchObject({ ok: false, message: expect.stringContaining("VESSELFINDER_KEY") }); expect(shipStatus.message).not.toContain("secret-key");
  await ships(); expect(asked.length).toBe(1);
  await query("delete from settings where key='ships_asked'"); asked = [];
  answers = [{ body: [{ AIS: { IMO: 9175717, MMSI: 1, LATITUDE: 12.5, LONGITUDE: 60.25, TIMESTAMP: "2026-08-11 11:17:37 UTC" } }, { AIS: { IMO: 0, MMSI: 235012345, LATITUDE: 91, LONGITUDE: 181, TIMESTAMP: "2026-08-11 11:17:37 UTC" } }] }]; await ships();
  const u = new URL(asked[0].url, "http://x"); expect(Object.fromEntries(u.searchParams)).toEqual({ userkey: "secret-key", format: "json", imo: "9175717", mmsi: "235012345" });
  const rows = await query("select name, lat, lon, position_source, position_at from voyages order by id"); expect(rows[0]).toMatchObject({ lat: 12.5, lon: 60.25, position_source: "VesselFinder" }); expect(new Date(rows[0].position_at).toISOString()).toBe("2026-08-11T11:17:37.000Z"); expect(rows[1].lat).toBeNull();
  expect(shipStatus.message).toContain("Three"); await ships(); expect(asked.length).toBe(1);
});
