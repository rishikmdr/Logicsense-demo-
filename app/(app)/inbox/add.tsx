"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { Button, Field, Modal, Note, Picker, Segments, upload, useAct, useApp, type Any } from "@/components/ui";

const MAX = 4_000_000; export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.txt,.csv,.xlsx,.doc,.docx,.eml,.md,.dwg,.dxf", OK = new RegExp(`\\.(${ACCEPT.replaceAll(".", "").split(",").join("|")})$`, "i");
export const fileProblem = (f: File) => (!OK.test(f.name) ? `${f.name}: this kind of file isn't accepted. Use PDF, a picture, Word, Excel, text or a drawing.` : f.size > MAX ? `${f.name} is over 4 MB.` : !f.size ? `${f.name} is empty.` : null);
export async function sendFile(message: number, file: File) { const f = new FormData(); f.append("message_id", String(message)); f.append("file", file); await upload("/api/files", f); }
export const sizeOf = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
type Kind = "company" | "personal" | "phone" | "file";
const HELP: Record<Kind, string> = { company: "A message that reached a company account but is not in the app yet.", personal: "A message that came to your own phone or email. It is marked as from a personal account.", phone: "What the caller asked for, in your words. Write down every number and date they gave.", file: "A document someone sent, such as an enquiry sheet, a packing list or a photo." };
export function AddMessage({ onClose, onDone }: { onClose: () => void; onDone: (id: number) => void }) {
  const { lists, toast } = useApp(), act = useAct(), [kind, setKind] = useState<Kind>("company"), [d, setD] = useState({ channel: "whatsapp", vendor_id: null as number | null, sender_name: "", sender_address: "", subject: "", body: "", received_at: "" }), [files, setFiles] = useState<File[]>([]), [error, setError] = useState(""), [made, setMade] = useState(0), set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const channel = kind === "phone" ? "phone" : kind === "file" ? "file" : d.channel, ready = d.body.trim().length > 2 || (kind !== "phone" && files.length > 0);
  const save = async () => {
    setError(""); let id = made;
    if (!id) { const at = d.received_at ? new Date(d.received_at) : null, r = await act("message.add", { channel, account: kind === "personal" ? "personal" : "company", vendor_id: d.vendor_id, sender_name: d.sender_name, sender_address: d.sender_address, subject: channel === "email" || channel === "file" ? d.subject : "", body: d.body.trim() || `File received: ${files.map((f) => f.name).join(", ")}`, received_at: at ? at.toISOString() : "" }, { quiet: true }); if (!r) return; id = r.id; setMade(id); }
    let left = files; for (const f of files) { try { await sendFile(id, f); left = left.filter((x) => x !== f); setFiles(left); } catch (e: Any) { setError(`The message is saved, but ${f.name} was not added. ${e.message}`); return; } }
    if (await act("message.read", { id }, { quiet: true })) toast("Message added and read"); onDone(id);
  };
  return <Modal title="Add a message" onClose={() => (made ? onDone(made) : onClose())} footer={<><Button onClick={() => (made ? onDone(made) : onClose())}>{made ? "Continue without the file" : "Cancel"}</Button><Button kind="primary" disabled={!ready} onClick={save}>{made ? "Try the file again" : "Add and read it"}</Button></>}>
    <div><Segments label="What are you adding?" value={kind} onChange={setKind} options={[{ key: "company", label: "Message" }, { key: "personal", label: "From my own phone" }, { key: "phone", label: "Phone call" }, { key: "file", label: "File" }]} /></div><p className="muted small">{HELP[kind]}</p>
    {error && <Note tone="bad">{error}</Note>}
    <fieldset disabled={!!made} className="eform">
      {(kind === "company" || kind === "personal") && <div className="full"><Field label="How it came"><select value={d.channel} onChange={(e) => set({ channel: e.target.value })}><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="sms">Text message</option><option value="form">Website form</option><option value="other">Another way</option></select></Field></div>}
      <div className="full"><Field label="Vendor, if you know" hint="Leave empty for a partner or someone new."><Picker options={lists.vendors.map((v: Any) => ({ id: v.id, name: v.name }))} value={d.vendor_id} onChange={(id, name) => set({ vendor_id: id, sender_name: d.sender_name || !id ? d.sender_name : name ?? "" })} /></Field></div>
      <div className="wide"><Field label={kind === "phone" ? "Who called" : "Who sent it"}><input maxLength={120} value={d.sender_name} onChange={(e) => set({ sender_name: e.target.value })} /></Field></div>
      <div className="wide"><Field label={channel === "email" ? "Their email" : "Their number or email"} hint="Needed to send a reply."><input maxLength={160} value={d.sender_address} onChange={(e) => set({ sender_address: e.target.value })} /></Field></div>
      {(channel === "email" || channel === "file") && <div className="full"><Field label="Subject"><input maxLength={300} value={d.subject} onChange={(e) => set({ subject: e.target.value })} /></Field></div>}
      <div className="full"><Field label={kind === "phone" ? "What they said" : kind === "file" ? "Note about the file" : "The message"} hint={kind === "phone" ? undefined : kind === "file" ? "Optional. For a picture or PDF, write down the main details so the agent can use them." : "Paste it exactly as it came."}><textarea style={{ minHeight: 140 }} maxLength={60000} value={d.body} onChange={(e) => set({ body: e.target.value })} /></Field></div>
      <div className="wide"><Field label="When it came" hint="Leave empty for now."><input type="datetime-local" value={d.received_at} onChange={(e) => set({ received_at: e.target.value })} /></Field></div>
      {kind !== "phone" && <div className="wide"><Field label="Files" hint="Up to 4 MB each. Text, CSV and Excel files are read by the agent."><input type="file" multiple accept={ACCEPT} onChange={(e) => { const all = [...(e.target.files ?? [])], bad = all.map(fileProblem).filter(Boolean); setError(bad.join(" ")); setFiles([...files, ...all.filter((f) => !fileProblem(f))]); e.target.value = ""; }} /></Field></div>}
    </fieldset>
    {files.length > 0 && <ul className="stack tight">{files.map((f, i) => <li key={i} className="row"><span className="grow cut">{f.name}</span><span className="small muted">{sizeOf(f.size)}</span><Button small kind="quiet" title={`Remove ${f.name}`} icon={<X size={16} />} onClick={() => setFiles(files.filter((x) => x !== f))} /></li>)}</ul>}
  </Modal>;
}
