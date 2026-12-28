"use client";
import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { Button, Field, Modal, Note, upload, useApp, type Any } from "./ui";

export type ImportKind = "vendors" | "partners" | "rates" | "messages";
const KINDS: Record<ImportKind, { need: string; many: string; one: string; tip: string }> = {
  vendors: { need: "vendor.manage", many: "vendors", one: "vendor", tip: "Only the name is required. A vendor whose name is already in LogiSense is not added again. A credit limit needs permission to change credit." },
  partners: { need: "partner.manage", many: "partners", one: "partner", tip: "Say how each one carries cargo: road, rail, sea, air or pipeline, with commas between. Licence and insurance are added on the partner afterwards." },
  rates: { need: "rates.manage", many: "rates", one: "rate", tip: "The partner and both places must already be in LogiSense, spelled the same way. Write dates as 2027-01-31." },
  messages: { need: "inbox.work", many: "messages", one: "message", tip: "Each row becomes one message in the inbox. The channel is email, whatsapp, phone, sms, form, file or other." },
};
const count = (n: number, k: { one: string; many: string }) => `${n} ${n === 1 ? k.one : k.many}`;
/** Bring in many rows from Excel: template, check, then save. Hidden from people who may not do it. */
export function ImportButton({ kind, reload, small }: { kind: ImportKind; reload?: () => unknown; small?: boolean }) {
  const { can } = useApp(), [open, setOpen] = useState(false); if (!can("import.data") || !can(KINDS[kind].need)) return null;
  return <><Button small={small} icon={<FileUp size={16} />} onClick={() => setOpen(true)}>Import from Excel</Button>{open && <ImportDialog kind={kind} reload={reload} onClose={() => setOpen(false)} />}</>;
}
function ImportDialog({ kind, reload, onClose }: { kind: ImportKind; reload?: () => unknown; onClose: () => void }) {
  const k = KINDS[kind], { refreshLists, refreshCounts } = useApp(), [file, setFile] = useState<File | null>(null), [r, setR] = useState<Any>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null), turn = useRef(0);
  const send = async (f: File, save: boolean) => {
    const mine = ++turn.current; setBusy(true); setError(""); const form = new FormData(); form.append("file", f); if (save) form.append("save", "1");
    try { const out = await upload(`/api/import/${kind}`, form); if (mine !== turn.current) return; setR(out); if (save) { await reload?.(); refreshLists(); refreshCounts(); } } catch (e: Any) { if (mine === turn.current) setError(save ? `${e.message} Some rows may already be saved, so check the list before trying again.` : e.message); } finally { if (mine === turn.current) setBusy(false); }
  };
  const choose = (f?: File) => { if (!f) return; setFile(f); setR(null); if (!/\.xlsx$/i.test(f.name)) { turn.current++; setBusy(false); setError("Choose an Excel file that ends in .xlsx. Other files can be saved as .xlsx from Excel."); return; } send(f, false); };
  const again = () => { turn.current++; setFile(null); setR(null); setError(""); setBusy(false); if (input.current) input.current.value = ""; input.current?.click(); };
  const bad = r?.problems?.length ?? 0;
  return <Modal title={`Import ${k.many} from Excel`} onClose={busy && r ? () => {} : onClose} footer={r?.saved ? <>{bad > 0 && <button className="btn" onClick={again}>Choose the corrected file</button>}<button className="btn primary" onClick={onClose}>Done</button></> : <><button className="btn" disabled={busy && !!r} onClick={onClose}>Cancel</button><button className="btn primary" disabled={!r?.good || busy || !file} onClick={() => send(file!, true)}>{busy ? (r ? "Saving…" : "Checking…") : r?.good ? `Save ${count(r.good, k)}` : "Save"}</button></>}>
    {!r?.saved && <><div className="row wrap top"><div className="grow" style={{ minWidth: 220 }}><b className="strong">1. Fill in the template</b><p className="small muted">{k.tip}</p></div><a className="btn" href={`/api/export/template-${kind}`} download><Download size={16} />Download template</a></div>
      <Field label="2. Choose the filled file" hint="It is checked first. Nothing is saved until you say so. Up to 2,000 rows."><input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy && !!r} onChange={(e) => choose(e.target.files?.[0])} /></Field></>}
    <div className="stack" aria-live="polite">{error && <Note tone="bad" action={file && /\.xlsx$/i.test(file.name) && !r ? <Button small onClick={() => send(file, false)}>Check again</Button> : undefined}>{error}</Note>}
      {busy && !r && <p className="muted">Checking {file?.name}…</p>}
      {r && !r.good && !bad && <Note tone="warn">There are no filled rows under the headings in this file.</Note>}
      {r && r.good > 0 && <Note tone="good">{r.saved ? `${count(r.good, k)} saved.` : `${count(r.good, k)} ready to save.`}</Note>}
      {bad > 0 && <><Note tone="warn">{r.saved ? `${bad === 1 ? "1 row was" : `${bad} rows were`} not saved. Fix them in Excel, delete the rows that were saved, and import the file again.` : `${bad === 1 ? "1 row has a problem and" : `${bad} rows have problems and`} will be left out. Fix ${bad === 1 ? "it" : "them"} in Excel and choose the file again, or save the rest now.`}</Note>
        <div className="scroll" style={{ maxHeight: 260, overflowY: "auto", border: "1px solid var(--line)", borderRadius: "var(--r-s)" }} tabIndex={0} role="region" aria-label="Rows with problems"><table><thead><tr><th>Row in Excel</th><th>What to fix</th></tr></thead><tbody>{r.problems.map((p: Any) => <tr key={p.row}><td>{p.row}</td><td>{p.problem}</td></tr>)}</tbody></table></div></>}</div>
  </Modal>;
}
