"use client";
/** The details of one enquiry: what the intake agent read, editable by a person. Used by the inbox and the enquiries page. */
import { useState, type ReactNode } from "react";
import { Copy, Send } from "lucide-react";
import { UNITS } from "@/lib/catalog";
import { Button, Field, MODE, Note, Picker, useAct, useApp, type Any } from "./ui";

export interface Draft { vendor_id: number | null; vendor_name: string; cargo_type_id: number | null; cargo_text: string; quantity: string; unit: string; weight_t: string; volume_cbm: string; packages: string; origin_id: number | null; dest_id: number | null; origin_text: string; dest_text: string; ready_on: string; deliver_by: string; mode_pref: string; target_price: string; target_currency: string; intent: string; heavy: boolean; answers: Record<string, string> }
const s = (v: Any) => (v == null ? "" : String(v));
export const draftOf = (f: Any = {}, vendor: { id?: number | null; name?: string } = {}): Draft => ({
  vendor_id: vendor.id ?? f?.vendor_id ?? null, vendor_name: vendor.name ?? "", cargo_type_id: f?.cargo_type_id ?? null, cargo_text: s(f?.cargo_text), quantity: s(f?.quantity), unit: f?.unit || "tonne", weight_t: s(f?.weight_t), volume_cbm: s(f?.volume_cbm), packages: s(f?.packages),
  origin_id: f?.origin_id ?? null, dest_id: f?.dest_id ?? null, origin_text: s(f?.origin_text), dest_text: s(f?.dest_text), ready_on: s(f?.ready_on).slice(0, 10), deliver_by: s(f?.deliver_by).slice(0, 10), mode_pref: s(f?.mode_pref), target_price: s(f?.target_price), target_currency: f?.target_currency || "INR", intent: f?.intent || "firm", heavy: !!f?.heavy,
  answers: Object.fromEntries(Object.entries(f?.answers ?? {}).map(([k, v]) => [k, s(v)])) });
const typeOf = (d: Draft, lists: Any) => lists.cargo.find((c: Any) => c.id === d.cargo_type_id);
/** What to send to enquiry.create or enquiry.update. */
export function argsOf(d: Draft, lists: Any) { const keys = (typeOf(d, lists)?.questions ?? []).map((q: Any) => q.key); return { ...d, answers: Object.fromEntries(Object.entries(d.answers).filter(([k, v]) => keys.includes(k) && v.trim())) }; }
/** The same list the server keeps, worked out while the person types. */
export function missingOf(d: Draft, lists: Any): string[] {
  const out: string[] = [];
  if (!d.cargo_type_id) out.push("What is the cargo?"); if (!d.quantity) out.push("How much is there to move?");
  if (!d.origin_id) out.push(d.origin_text ? `Which exact place or port in ${d.origin_text}?` : "Where does it start?"); if (!d.dest_id) out.push(d.dest_text ? `Which exact place or port in ${d.dest_text}?` : "Where should it go?");
  if (!d.ready_on) out.push("When is the cargo ready?"); for (const q of typeOf(d, lists)?.questions ?? []) if (q.required && !d.answers[q.key]?.trim()) out.push(q.label); return out;
}
/** A neutral question. It never mentions other enquiries, other vendors or the reason for asking. */
export const askText = (items: string[], to: string, from: string) => `Hello${to ? ` ${to}` : ""},\n\nThank you for your enquiry. To give you the right price, please tell us:\n${items.map((i) => `- ${i}`).join("\n")}\n\nThank you,\n${from}`;

function Lab({ children, gap }: { children: ReactNode; gap?: boolean }) { return <>{children}{gap && <span className="small warn"> (missing)</span>}</>; }
export function EnquiryForm({ draft: d, onChange, editable = true }: { draft: Draft; onChange: (d: Draft) => void; editable?: boolean }) {
  const { lists } = useApp(), set = (x: Partial<Draft>) => onChange({ ...d, ...x }), type = typeOf(d, lists), box = (k: keyof Draft, label: string, cls = "third") => <div className={cls}><Field label={label}><input type="number" min={0} step="any" inputMode="decimal" value={d[k] as string} onChange={(e) => set({ [k]: e.target.value })} /></Field></div>;
  const place = (k: "origin" | "dest", label: string) => { const id = `${k}_id` as const, text = `${k}_text` as const; return <div className="wide"><Field label={<Lab gap={!d[id]}>{label}</Lab>} hint={!d[id] && d[text] ? `“${d[text]}” is not an exact place on our list. Choose the town or port, or ask the vendor.` : undefined}><Picker create options={lists.places.map((p: Any) => ({ id: p.id, name: p.name, sub: p.country }))} value={d[id]} placeholder={d[text] || "Type a town or port"} onChange={(v, name) => set({ [id]: v, [text]: name ?? "" })} /></Field></div>; };
  return <fieldset disabled={!editable} className="eform">
    <div className="full"><Field label={<Lab gap={!d.vendor_id && !d.vendor_name}>Vendor</Lab>} hint={!d.vendor_id && d.vendor_name ? `“${d.vendor_name}” will be added as a new vendor.` : undefined}><Picker create options={lists.vendors.map((v: Any) => ({ id: v.id, name: v.name, sub: v.preferred ? "Preferred" : "" }))} value={d.vendor_id} placeholder={d.vendor_name || "Type to find, or add a new one"} onChange={(id, name) => set({ vendor_id: id, vendor_name: id ? "" : name ?? "" })} /></Field></div>
    <div className="full"><Field label={<Lab gap={!d.cargo_type_id}>Cargo type</Lab>}><Picker options={lists.cargo.map((c: Any) => ({ id: c.id, name: c.name, sub: c.category }))} value={d.cargo_type_id} onChange={(id) => set({ cargo_type_id: id, ...(!d.quantity && id ? { unit: lists.cargo.find((c: Any) => c.id === id)?.default_unit ?? d.unit } : {}) })} /></Field></div>
    <div className="full"><Field label="Cargo in a few words"><textarea style={{ minHeight: 62 }} maxLength={300} value={d.cargo_text} onChange={(e) => set({ cargo_text: e.target.value })} /></Field></div>
    <div><Field label={<Lab gap={!d.quantity}>Quantity</Lab>}><input type="number" min={0} step="any" inputMode="decimal" value={d.quantity} onChange={(e) => set({ quantity: e.target.value })} /></Field></div>
    <div><Field label="Unit"><select value={d.unit} onChange={(e) => set({ unit: e.target.value })}>{Object.entries(UNITS).filter(([, u]) => u.family !== "distance").map(([k, u]) => <option key={k} value={k}>{k === "FRT" ? "freight tonnes" : u.plural}</option>)}</select></Field></div>
    {(type?.questions ?? []).map((q: Any) => { const v = d.answers[q.key] ?? "", put = (x: string) => set({ answers: { ...d.answers, [q.key]: x } }); return <div key={q.key} className="wide"><Field label={<Lab gap={q.required && !v.trim()}>{q.label}</Lab>}>{q.kind === "yesno" ? <select value={v} onChange={(e) => put(e.target.value)}><option value="">Not known</option>{["Yes", "No", ...(v && !["Yes", "No"].includes(v) ? [v] : [])].map((x) => <option key={x}>{x}</option>)}</select> : <input maxLength={300} inputMode={q.kind === "number" ? "decimal" : undefined} value={v} onChange={(e) => put(e.target.value)} />}</Field></div>; })}
    {place("origin", "Start")}{place("dest", "Destination")}
    <div><Field label={<Lab gap={!d.ready_on}>Cargo ready on</Lab>}><input type="date" value={d.ready_on} onChange={(e) => set({ ready_on: e.target.value })} /></Field></div>
    <div><Field label="Deliver by"><input type="date" min={d.ready_on || undefined} value={d.deliver_by} onChange={(e) => set({ deliver_by: e.target.value })} /></Field></div>
    {box("weight_t", "Weight, tonnes")}{box("volume_cbm", "Volume, m³")}<div className="third"><Field label="Packages"><input type="number" min={0} step={1} inputMode="numeric" value={d.packages} onChange={(e) => set({ packages: e.target.value })} /></Field></div>
    <div><Field label="Way of travel"><select value={d.mode_pref} onChange={(e) => set({ mode_pref: e.target.value })}><option value="">No preference</option>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>
    <div><Field label="Kind of enquiry"><select value={d.intent} onChange={(e) => set({ intent: e.target.value })}><option value="firm">Firm</option><option value="budget">Budget only</option></select></Field></div>
    <div><Field label="Target price"><input type="number" min={0} step="any" inputMode="decimal" value={d.target_price} onChange={(e) => set({ target_price: e.target.value })} /></Field></div>
    <div><Field label="Currency"><select value={d.target_currency} onChange={(e) => set({ target_currency: e.target.value })}>{["INR", "USD", "EUR", "GBP", "AED", "SGD"].map((c) => <option key={c}>{c}</option>)}</select></Field></div>
    <label className="check full"><input type="checkbox" checked={d.heavy} onChange={(e) => set({ heavy: e.target.checked })} /><span>Heavy or over-size cargo</span></label>
  </fieldset>;
}

/* ------------------------------ Sending ------------------------------ */
/** What really happened to an outgoing message, in plain words. */
export const DELIVERY: Record<string, [string, "good" | "warn" | "bad" | "info"]> = { sent: ["Sent", "good"], waiting: ["Waiting to be sent", "info"], sending: ["Being sent", "info"], "not connected": ["Not sent: this channel is not connected", "warn"], "no address": ["Not sent: no address or number for this person", "warn"], failed: ["Not sent: sending failed", "bad"], "not checked": ["Not sent: the QA agent has not passed it", "bad"], example: ["Not sent: this is an example contact", "info"] };
/** Sends through a command, then says honestly whether the message left. */
export function useSend() {
  const act = useAct(), { toast } = useApp();
  return async (name: string, args: Any, reload?: () => unknown) => {
    const r = await act(name, args, { quiet: true, reload }); if (!r) return null;
    const id = r.outbox?.[0], m = id ? await fetch(`/api/view/message?id=${id}`).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null;
    if (m && !["sent", "waiting", "sending"].includes(m.delivery)) toast(`${DELIVERY[m.delivery]?.[0] ?? "Not sent"}. The text is saved here, so you can copy it and send it yourself.`, true); else toast(m?.delivery === "sent" ? "Sent" : "Message saved for sending");
    return r;
  };
}
export function CopyButton({ text }: { text: string }) { const { toast } = useApp(); return <Button small icon={<Copy size={15} />} onClick={async () => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Your browser did not allow copying. Select the text and copy it.", true); } }}>Copy</Button>; }
/** Write to a vendor, where the person is already looking. */
export function Composer({ start, label, note, onSend, onClose }: { start: string; label: string; note?: ReactNode; onSend: (body: string) => Promise<unknown>; onClose: () => void }) {
  const [t, setT] = useState(start);
  return <div className="stack tight"><Field label={label} hint={note}><textarea autoFocus style={{ minHeight: 150 }} maxLength={4000} value={t} onChange={(e) => setT(e.target.value)} /></Field><div className="row wrap"><Button kind="primary" icon={<Send size={16} />} disabled={t.trim().length < 5} onClick={async () => { if (await onSend(t.trim())) onClose(); }}>Send</Button><Button onClick={onClose}>Cancel</Button></div></div>;
}
export function Missing({ items, onAsk }: { items: string[]; onAsk?: () => void }) {
  if (!items.length) return <Note tone="good">All the details needed for a price are here.</Note>;
  return <Note tone="warn" action={onAsk && <Button small onClick={onAsk}>Ask the vendor</Button>}><b className="strong">{items.length} {items.length === 1 ? "detail is" : "details are"} missing</b><ul>{items.map((i) => <li key={i}>{i}</li>)}</ul></Note>;
}
