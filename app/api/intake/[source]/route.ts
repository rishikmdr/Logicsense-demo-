import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sha } from "@/lib/auth";
import { Problem, SYSTEM } from "@/lib/core";
import { query, tx } from "@/lib/db";
import { acceptedFile, tooOften } from "@/lib/guard";
import { body, received, respond } from "@/lib/http";
import { CHANNELS, storeMessage } from "@/lib/work/enquiries";

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
async function key(req: Request) {
  const k = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") || req.headers.get("x-api-key") || "", [r] = k ? await query("update api_keys set last_used_at=now() where key_hash=$1 and active returning name", [sha(k)]) : [];
  if (!r) throw new Problem("The access key is missing or no longer valid.", 401); if (tooOften(`key:${sha(k)}`, Number(process.env.INTAKE_PER_MINUTE) || 1200, 1)) throw new Problem("Too many messages at once. Wait a minute and send the rest.", 429); return r.name as string;
}
const shape = z.object({ id: z.string().max(300).nullish(), channel: z.enum(CHANNELS).default("other"), account: z.enum(["company", "personal"]).default("company"), from_name: z.string().max(200).default(""), from: z.string().max(300).default(""), to: z.string().max(300).default(""), subject: z.string().max(500).default(""), text: z.string().min(1).max(100_000), received_at: z.coerce.date().nullish(), files: z.array(z.object({ name: z.string().min(1).max(200), type: z.string().max(120).default("application/octet-stream"), base64: z.string().max(6_000_000) })).max(10).default([]) });
/** Where outside messages arrive: any system with a key, an email forwarder, and WhatsApp. The same message sent twice is stored once. */
export const POST = (req: Request, { params }: { params: Promise<{ source: string }> }) => respond(async () => {
  const source = (await params).source;
  if (source === "whatsapp") {
    const secret = process.env.WHATSAPP_APP_SECRET; if (!secret) throw new Problem("WhatsApp is not connected.", 404); const raw = (await received(req, 3_000_000)).toString("utf8");
    if (!same(req.headers.get("x-hub-signature-256") ?? "", "sha256=" + createHmac("sha256", secret).update(raw).digest("hex"))) throw new Problem("The signature does not match.", 401);
    let sent: any; try { sent = JSON.parse(raw); } catch { throw new Problem("The request could not be read.", 400); }
    let stored = 0; for (const e of sent?.entry ?? []) for (const ch of e.changes ?? []) { const v = ch.value ?? {}; for (const m of v.messages ?? []) { const who = (v.contacts ?? []).find((x: any) => x.wa_id === m.from), text = m.text?.body ?? m.button?.text ?? m.image?.caption ?? m.document?.caption ?? `[${m.type} message. Open WhatsApp to see it.]`; await tx((q) => storeMessage(q, { channel: "whatsapp", external_id: m.id, sender_name: who?.profile?.name ?? "", sender_address: "+" + m.from, body: String(text).slice(0, 60_000), received_at: m.timestamp ? new Date(+m.timestamp * 1000) : null }, SYSTEM)); stored++; } }
    return { ok: true, stored };
  }
  if (!["message", "email"].includes(source)) throw new Problem("There is no such address.", 404);
  await key(req); const p = shape.safeParse(await body(req, 9_000_000)); if (!p.success) throw new Problem(`${p.error.issues[0].path.join(".")}: ${p.error.issues[0].message}`, 422); const m = p.data, all = m.files.map((f) => ({ name: f.name, mime: f.type, data: Buffer.from(f.base64, "base64") })), files = all.filter((f) => acceptedFile(f.name, f.data)), left = all.filter((f) => !files.includes(f));
  const r = await tx((q) => storeMessage(q, { channel: source === "email" ? "email" : m.channel, account: m.account, external_id: m.id, sender_name: m.from_name, sender_address: m.from, recipient: m.to, subject: m.subject, body: m.text + left.map((f) => `\n[File not kept: ${f.name}. LogiSense does not accept this kind of file.]`).join(""), received_at: m.received_at, files }, SYSTEM));
  return { ok: true, id: r.id, repeat: r.repeat };
});
export const GET = (req: Request, { params }: { params: Promise<{ source: string }> }) => respond(async () => { const u = new URL(req.url), want = process.env.WHATSAPP_VERIFY_TOKEN; if ((await params).source !== "whatsapp" || !want || u.searchParams.get("hub.mode") !== "subscribe" || !same(u.searchParams.get("hub.verify_token") ?? "", want)) throw new Problem("Not found.", 404); return new Response(u.searchParams.get("hub.challenge") ?? "", { headers: { "content-type": "text/plain" } }); });
