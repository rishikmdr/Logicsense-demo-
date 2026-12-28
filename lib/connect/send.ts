import { query, type Row } from "../db";

/** What is connected. Keys live only in the server's environment and are never shown in the app. */
export const outside = {
  email: () => !!process.env.SMTP_URL && !!process.env.EMAIL_FROM,
  whatsapp: () => !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_PHONE_ID,
  whatsappIn: () => !!process.env.WHATSAPP_APP_SECRET && !!process.env.WHATSAPP_VERIFY_TOKEN,
  ships: () => !!process.env.VESSELFINDER_KEY,
};

/** What happened the last time each channel was used, for the Connections page. Kept on the process, because pages and background work are separate bundles. */
const g = globalThis as unknown as { __lsChannels?: Record<"email" | "whatsapp", { ok: boolean; message: string; at: number }> };
export const channelStatus = g.__lsChannels ??= { email: { ok: true, message: "", at: 0 }, whatsapp: { ok: true, message: "", at: 0 } };
/** A send that did not work. `again` is true only when the message has certainly not gone out, so trying again can never send it twice. */
class NotSent extends Error { constructor(message: string, public again = false, public channelFault = true) { super(message); } }
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sendEmail(m: Row): Promise<string> {
  const { createTransport } = await import("nodemailer"), host = /@([^>\s]+)/.exec(process.env.EMAIL_FROM!)?.[1] ?? "logisense.local";
  const mail = createTransport({ url: process.env.SMTP_URL!, connectionTimeout: 12_000, greetingTimeout: 10_000, socketTimeout: 30_000, disableFileAccess: true, disableUrlAccess: true });
  try {
    // The same message always carries the same id, so a mail system can recognise a repeat.
    const info = await mail.sendMail({ from: process.env.EMAIL_FROM, to: m.recipient, subject: m.subject || "Your enquiry", text: m.body, messageId: `<logisense-${m.id}-${+new Date(m.created_at)}@${host}>` });
    return info.messageId;
  } catch (e: any) {
    const code = Number(e?.responseCode ?? 0), later = code >= 400 && code < 500, early = !code && ["CONN", "EHLO", "HELO", "STARTTLS"].includes(e?.command) || e?.code === "EDNS";
    if (e?.code === "EAUTH") throw new NotSent("The mail server refused the sign-in. Check SMTP_URL.");
    if (e?.code === "EENVELOPE") throw new NotSent("The mail server did not accept this address.", later, false);
    if (e?.code === "ETLS") throw new NotSent("A safe connection to the mail server could not be made.");
    if (early) throw new NotSent("The mail server could not be reached. Check SMTP_URL.", true);
    throw new NotSent(code ? `The mail server answered ${code}.` : "The mail server stopped answering, so it is not certain that the email went out.", later);
  } finally { mail.close(); }
}

/** Codes Meta documents as "wait and try again". */
const BUSY = [4, 80007, 130429, 131016, 131056, 133004];
async function sendWhatsapp(m: Row): Promise<string> {
  // Without a plus sign and country code, WhatsApp guesses the country and may reach a stranger.
  const to = String(m.recipient).trim().replace(/^00/, "+").replace(/[^\d+]/g, ""), digits = to.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15 || (!to.startsWith("+") && digits.length < 11)) throw new NotSent("This number has no country code. Write it like +91 followed by the number.", false, false);
  if (m.body.length > 4096) throw new NotSent("WhatsApp takes at most 4,096 characters. Shorten the message.", false, false);
  let r: Response;
  try {
    r = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v26.0"}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "content-type": "application/json" }, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: `+${digits}`, type: "text", text: { preview_url: false, body: m.body } }),
    });
  } catch (e: any) {
    if (["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"].includes(e?.cause?.code)) throw new NotSent("WhatsApp could not be reached from this server.", true);
    throw new NotSent("WhatsApp stopped answering, so it is not certain that the message went out.");
  }
  const b: any = await r.json().catch(() => null), id = b?.messages?.[0]?.id;
  if (r.ok && id) return id;
  if (r.ok) throw new NotSent("WhatsApp gave an unexpected answer, so it is not certain that the message went out.");
  const code = Number(b?.error?.code ?? 0);
  if (code === 190 || code === 0 && r.status === 401) throw new NotSent("WhatsApp refused the access token. Make a new one and update WHATSAPP_TOKEN.");
  if (code === 131047) throw new NotSent("More than 24 hours have passed since this person last wrote. WhatsApp only allows an approved template now, so call or email instead.", false, false);
  if (code === 131026 || code === 131030) throw new NotSent("WhatsApp can't deliver to this number.", false, false);
  if (code === 10 || code >= 200 && code < 300) throw new NotSent("The WhatsApp token does not have permission to send messages.");
  if (BUSY.includes(code) || r.status === 429) throw new NotSent("WhatsApp is busy or the sending limit was reached.", true);
  throw new NotSent(`WhatsApp answered ${r.status}${code ? `, code ${code}` : ""}.`);
}

/** The example company's addresses belong to nobody. Real channels must never be used to reach them. */
export const isExample = (to: string) => /@([\w-]+\.)*example\.(com|org|net)>?$/i.test(to.trim()) || /^\+?91\s*0{5}/.test(to.trim());

/** Send one stored message. When the channel is not connected the message stays in the app, clearly marked as not sent. */
export async function deliver(messageId: number): Promise<void> {
  const [m] = await query("update messages set delivery='sending' where id=$1 and direction='out' and delivery in ('waiting','failed') returning *", [messageId]);
  if (!m) return;
  // The last door. A message that the QA agent has not passed never leaves, whoever or whatever wrote it.
  const [ok] = await query("select 1 from agent_runs where id=$1 and qa in ('passed','corrected')", [m.run_id]);
  if (!ok) { console.error(JSON.stringify({ level: "error", at: "deliver", message: `Message ${m.id} has no QA pass, so it was not sent` })); await query("update messages set delivery='not checked' where id=$1", [m.id]); return; }
  const done = (delivery: string, ext?: string | null) => query("update messages set delivery=$2, external_id=coalesce($3, external_id) where id=$1", [messageId, delivery, ext ?? null]);
  if (!m.recipient) return void (await done("no address"));
  const channel = m.channel === "email" && outside.email() ? "email" : m.channel === "whatsapp" && outside.whatsapp() ? "whatsapp" : null;
  if (!channel) return void (await done("not connected"));
  if (isExample(m.recipient)) return void (await done("example"));
  const status = channelStatus[channel], started = Date.now();
  for (let attempt = 0; ; attempt++) {
    let ext: string;
    try { ext = channel === "email" ? await sendEmail(m) : await sendWhatsapp(m); }
    catch (e: any) {
      if (e instanceof NotSent && e.again && attempt < 2 && Date.now() - started < 12_000) { await pause(1000 * 4 ** attempt); continue; }
      const why = e instanceof NotSent ? e.message : "Something unexpected went wrong while sending.";
      if (!(e instanceof NotSent) || e.channelFault) Object.assign(status, { ok: false, message: why, at: Date.now() });
      console.error(JSON.stringify({ level: "error", at: "deliver", channel, id: m.id, message: why, ...(e instanceof NotSent ? {} : { detail: String(e?.message ?? e).slice(0, 200) }) }));
      await done("failed"); return;
    }
    Object.assign(status, { ok: true, message: "", at: Date.now() });
    // It has gone out. A problem while noting that down must not make it look unsent.
    await done("sent", ext).catch(() => done("sent")); return;
  }
}
/** After a crash: messages that never started are sent now; ones cut off half-way are marked as failed, because they may already have gone out. */
export async function sendWaiting(): Promise<void> {
  await query("update messages set delivery='failed' where direction='out' and delivery='sending' and created_at<now()-interval '15 minutes'");
  for (const m of await query("select id from messages where direction='out' and delivery='waiting' and created_at between now()-interval '1 day' and now()-interval '2 minutes' order by id limit 20")) await deliver(m.id);
}
