"use client";
/** Forms used by Administration, Vendors and the Rate card. A failed save shows its reason inside the form and keeps everything that was typed. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Copy, Loader2 } from "lucide-react";
import { Button, Modal, Note, post, useApp, type Any } from "@/components/ui";

/** Run a command and report a failure as text instead of a message in the corner, which would sit behind an open form. */
export function useSave(reload?: () => unknown) {
  const { toast, refreshLists } = useApp(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async (name: string, args: Any, done: string): Promise<Any> => {
    setError(""); setBusy(true);
    try { const r = await post(`/api/cmd/${name}`, { args, reason: "" }); toast(done); for (const w of r.warnings ?? []) toast(w, true); await reload?.(); refreshLists(); return r.result ?? true; }
    catch (e: Any) { if (e.mustChange) location.href = "/password"; setError(e.message); return null; } finally { setBusy(false); }
  };
  return { save, error, setError, busy };
}
/** A form in a dialog. `watch` is the form's current values: closing with unsaved changes asks first. */
export function FormModal({ title, children, onClose, onSave, label = "Save", error, busy, wide, watch, extra }: { title: ReactNode; children: ReactNode; onClose: () => void; onSave: () => unknown; label?: string; error?: string; busy?: boolean; wide?: boolean; watch?: Any; extra?: ReactNode }) {
  const { ask } = useApp(), id = useId(), now = JSON.stringify(watch ?? null), first = useRef(now), alert = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) alert.current?.scrollIntoView({ block: "nearest" }); }, [error]);
  const close = async () => { if (first.current !== now && !(await ask({ title: "Close without saving?", text: "What you changed here will be lost.", confirm: "Close without saving", danger: true }))) return; onClose(); };
  return <Modal title={title} wide={wide} onClose={close} footer={<>{extra}<button type="button" className="btn" onClick={close}>Cancel</button><button type="submit" form={id} className="btn primary" disabled={busy}>{busy && <Loader2 size={16} className="spin" />}{label}</button></>}>
    <form id={id} className="stack" onSubmit={(e) => { e.preventDefault(); if (!busy) onSave(); }}>{children}<div ref={alert} role="alert">{error && <Note tone="bad">{error}</Note>}</div></form></Modal>;
}
export function Check({ on, set, children, hint, disabled }: { on: boolean; set: (v: boolean) => void; children: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /><span>{children}{hint && <span className="small muted" style={{ display: "block" }}>{hint}</span>}</span></label>;
}
/** Text the person needs to take away: a first password, a key, an address, an example. */
export function CopyBox({ text, label, block }: { text: string; label: string; block?: boolean }) {
  const { toast } = useApp(), box = useRef<HTMLElement>(null);
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { const r = document.createRange(); r.selectNodeContents(box.current!); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); toast("Selected. Copy it with your keyboard.", true); } };
  return <div className="stack tight"><div className="row between"><span className="small muted">{label}</span><Button small kind="quiet" icon={<Copy size={15} />} title={`Copy ${label.toLowerCase()}`} onClick={copy}>Copy</Button></div>
    <code ref={box} tabIndex={0} aria-label={label} style={{ display: "block", padding: "10px 12px", background: "var(--sunk)", border: "1px solid var(--line)", borderRadius: "var(--r-s)", fontSize: 13, ...(block ? { whiteSpace: "pre", overflowX: "auto" } : { overflowWrap: "anywhere" }) } as Any}>{text}</code></div>;
}
export const useForm = <T extends Record<string, Any>>(start: T): [T, (change: Partial<T>) => void] => { const [f, set] = useState<T>(start); return [f, (c) => set((o: T) => ({ ...o, ...c }))]; };
export const same = (a: Any, b: Any) => JSON.stringify(a) === JSON.stringify(b);
/** "one, two and three" */
export const listOf = (a: string[]) => (a.length < 2 ? a[0] ?? "" : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
