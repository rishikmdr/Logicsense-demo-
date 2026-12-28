"use client";
/** One enquiry, complete: details, what is missing, the duplicate result, the vendor's own words, and every action on it. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GitCompareArrows, MessageSquare, Pencil } from "lucide-react";
import { qty, quantityText } from "@/lib/words";
import { askText, argsOf, Composer, draftOf, EnquiryForm, Missing, missingOf, useSend, type Draft } from "./enquiry-form";
import { MatchResult } from "./enquiry-match";
import { Badge, Button, cash, date, Loaded, MODE, Note, StageBadge, useAct, useApp, useView, type Any, type Tone } from "./ui";

export const ENQUIRY: Record<string, [string, Tone]> = { new: ["New", "info"], matched: ["On a load", "info"], quoted: ["Quoted", "info"], won: ["Won", "good"], lost: ["Lost", ""], withdrawn: ["Withdrawn", ""] };
const OPEN = ["new", "matched", "quoted"];
export function EnquiryPanel({ enquiryId, loadId, firstMatch, showWords = true, onChange }: { enquiryId: number; loadId: number; firstMatch?: Any; showWords?: boolean; onChange?: () => unknown }) {
  const { can, user, lists } = useApp(), act = useAct(), send = useSend(), [at, setAt] = useState(loadId), view = useView("load", { id: at }), [edit, setEdit] = useState<Draft | null>(null), [ask, setAsk] = useState<string | null>(null), [note, setNote] = useState(""), top = useRef<HTMLDivElement>(null);
  useEffect(() => setAt(loadId), [loadId]);
  const refresh = async () => { await view.reload(); await onChange?.(); };
  return <Loaded view={view}>{(l: Any) => {
    const e = l.enquiries.find((x: Any) => x.id === enquiryId); if (!e) return <Note tone="info" action={<Button small onClick={() => view.reload()}>Look again</Button>}>This enquiry has moved to another load. Close this and open it again from the list.</Note>;
    const mine = l.matches.filter((m: Any) => m.enquiry_id === e.id), match = mine.find((m: Any) => m.status === "open") ?? mine[0] ?? firstMatch, open = OPEN.includes(e.status), work = can("inbox.work"), others = l.enquiries.length - 1;
    const facts: [string, string | null][] = [["Cargo type", e.cargo_type_id ? lists.cargo.find((c: Any) => c.id === e.cargo_type_id)?.name ?? l.cargo_type : null], ["Quantity", e.quantity == null ? null : qty(e.quantity, e.unit)], ["Start", lists.places.find((p: Any) => p.id === e.origin_id)?.name ?? e.origin_text], ["Destination", lists.places.find((p: Any) => p.id === e.dest_id)?.name ?? e.dest_text], ["Ready on", e.ready_on && date(e.ready_on)], ["Deliver by", e.deliver_by && date(e.deliver_by)], ["Weight", e.weight_t == null ? null : qty(e.weight_t, "tonne")], ["Volume", e.volume_cbm == null ? null : qty(e.volume_cbm, "cubic metre")], ["Packages", e.packages == null ? null : String(e.packages)], ["Way of travel", MODE[e.mode_pref]], ["Target price", e.target_price == null ? null : cash(e.target_price, e.target_currency)], ["Kind", e.intent === "budget" ? "Budget, price idea only" : "Firm"], ["Heavy or over-size", e.heavy ? "Yes" : null], ["Looked after by", e.owner],
      ...((lists.cargo.find((c: Any) => c.id === e.cargo_type_id)?.questions ?? []) as Any[]).map((q): [string, string | null] => [q.label.replace(/\?$/, ""), e.answers?.[q.key] ?? null])];
    if (edit) { const gaps = missingOf(edit, lists); return <div className="stack"><EnquiryForm draft={edit} onChange={setEdit} />{gaps.length > 0 && <p className="small warn">Still missing: {gaps.length}. You can save and ask the vendor.</p>}{others > 0 && <p className="small muted">{others === 1 ? "One other enquiry is" : `${others} other enquiries are`} on this load, so changes here fill gaps on the load but never overwrite it.</p>}<div className="row wrap"><Button kind="primary" onClick={async () => { if (await act("enquiry.update", { id: e.id, ...argsOf(edit, lists) }, { done: "Enquiry updated" })) { setEdit(null); await refresh(); } }}>Save changes</Button><Button onClick={() => setEdit(null)}>Cancel</Button></div></div>; }
    // A fresh or open result comes first, because it needs an answer.
    const urgent = match && (match.status === "open" || !!firstMatch), result = match && <section className="stack"><h2>Is it a load we already have?</h2><MatchResult match={match} own={l.ref} onAsk={work && open ? (q) => setAsk(askText([q], e.vendor, user.name)) : undefined} onDone={async (r: Any) => { setNote(""); if (r.load_id && r.load_id !== at) setAt(r.load_id); else await view.reload(); await onChange?.(); }} /></section>;
    return <div className="stack loose" ref={top} style={{ scrollMarginTop: 80 }}>
      {note && <Note tone="info">{note}</Note>}{urgent && result}
      <div className="stack"><div className="row wrap"><b className="strong grow">{e.vendor}, {e.ref}</b><Badge tone={ENQUIRY[e.status]?.[1]}>{ENQUIRY[e.status]?.[0]}</Badge></div>
        <div className="note"><div className="grow"><Link className="strong" href={`/loads/${l.id}`}>{l.ref}</Link> <StageBadge stage={l.stage} /><div className="small muted">{l.title}. {quantityText(l)}{others > 0 ? `. ${l.enquiries.length} enquiries on this load` : ""}</div></div><Link className="btn small" href={`/loads/${l.id}`}>Open the load</Link></div>
        {e.cargo_text && <p>{e.cargo_text}</p>}<dl className="facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {open && <Missing items={e.missing} onAsk={work ? () => setAsk(askText(e.missing, e.vendor, user.name)) : undefined} />}
        {ask != null && <Composer key={ask} start={ask} label={`Message to ${e.vendor}`} note="The QA agent checks it before it goes out. It must not mention other vendors." onClose={() => setAsk(null)} onSend={async (body) => { const r = await send("enquiry.ask", { id: e.id, body }); if (r) await refresh(); return r; }} />}
        <div className="row wrap">{open && (work || can("load.edit")) && <Button icon={<Pencil size={16} />} onClick={() => setEdit(draftOf(e))}>Edit details</Button>}{open && work && ask == null && <Button icon={<MessageSquare size={16} />} onClick={() => setAsk(e.missing.length ? askText(e.missing, e.vendor, user.name) : `Hello ${e.vendor},\n\n\n\nThank you,\n${user.name}`)}>Write to the vendor</Button>}{open && can("inbox.work", "match.confirm", "match.settle") && ["enquiry", "quoted"].includes(l.stage) && <Button icon={<GitCompareArrows size={16} />} title="The duplicate agent looks at every open load again" onClick={async () => { const r = await act("enquiry.compare", { id: e.id }, { quiet: true }); if (!r) return; setNote(r.already ? "Compared again. It still fits best with the load it is already on." : r.status === "open" ? "Compared again. Here is the new result." : "Compared again. No other open load looks the same."); await refresh(); setTimeout(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 60); }}>Compare again</Button>}</div>
</div>
      {!urgent && result}
      {showWords && e.raw_text && <section className="stack tight"><h2>In the vendor's own words</h2><div className="said pre">{e.raw_text}</div>{e.message_id && can("inbox.view") && <Link className="small" href={`/inbox?tab=all&open=${e.message_id}`}>Open the message in the inbox</Link>}</section>}
    </div>; }}</Loaded>;
}
