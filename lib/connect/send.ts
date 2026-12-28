import { query } from "../db";

/** What is connected. Keys live only in the server's environment and are never shown in the app. */
export const outside = {
  email: () => !!process.env.SMTP_URL && !!process.env.EMAIL_FROM,
  whatsapp: () => !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_PHONE_ID,
  whatsappIn: () => !!process.env.WHATSAPP_APP_SECRET && !!process.env.WHATSAPP_VERIFY_TOKEN,
  ships: () => !!process.env.VESSELFINDER_KEY,
};

/** Send one stored message. When the channel is not connected the message stays in the app, clearly marked as not sent. */
export async function deliver(messageId: number): Promise<void> {
  const [m] = await query("update messages set delivery='sending' where id=$1 and direction='out' and delivery in ('waiting','failed') returning *", [messageId]);
  if (!m) return;
  const done = (delivery: string, ext?: string | null) => query("update messages set delivery=$2, external_id=coalesce($3, external_id) where id=$1", [messageId, delivery, ext ?? null]);
  try {
    if (!m.recipient) return void (await done("no address"));
    if (m.channel === "email" && outside.email()) {
      const { createTransport } = await import("nodemailer");
      const info = await createTransport(process.env.SMTP_URL!).sendMail({ from: process.env.EMAIL_FROM, to: m.recipient, subject: m.subject || "Your enquiry", text: m.body });
      return void (await done("sent", info.messageId));
    }
    if (m.channel === "whatsapp" && outside.whatsapp()) {
      const r = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v23.0"}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
        method: "POST", headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "content-type": "application/json" }, signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ messaging_product: "whatsapp", to: m.recipient.replace(/\D/g, ""), type: "text", text: { body: m.body } }),
      });
      if (!r.ok) throw new Error(`WhatsApp answered ${r.status}`);
      return void (await done("sent", (await r.json())?.messages?.[0]?.id));
    }
    await done("not connected");
  } catch (e: any) {
    console.error(JSON.stringify({ level: "error", at: "deliver", channel: m.channel, message: String(e?.message ?? e).slice(0, 300) }));
    await done("failed");
  }
}
