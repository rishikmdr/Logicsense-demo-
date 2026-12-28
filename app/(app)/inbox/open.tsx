"use client";
/** One open message: the original on the left, what the intake agent read on the right. */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FileText, Forward, Paperclip, Reply, ScanText } from "lucide-react";
import { ago, Badge, Button, date, dateTime, Field, inr, Loaded, Modal, Note, Panel, Picker, QaStamp, useAct, useApp, useView, type Any } from "@/components/ui";
import { argsOf, askText, Composer, CopyButton, DELIVERY, draftOf, EnquiryForm, Missing, missingOf, useSend, type Draft } from "@/components/enquiry-form";
import { EnquiryPanel } from "@/components/enquiry-panel";
import { ACCEPT, fileProblem, sendFile, sizeOf } from "./add";
import { EVENT_TYPES } from "@/lib/catalog";
import { qty } from "@/lib/words";

export const CHANNEL: Record<string, string> = { email: "Email", whatsapp: "WhatsApp", phone: "Phone call", file: "File", form: "Website form", sms: "Text message", other: "Other" };
const EVENT = Object.fromEntries(EVENT_TYPES);
/** Details typed but not yet saved survive moving between messages. */
const drafts = new Map<string, Draft>();
export function Open({ id, back, onChange, next }: { id: number; back: () => void; onChange: () => unknown; next: () => void }) {
  const view = useView("message", { id }, 30), reload = async () => { await view.reload(); await onChange(); };
  return <div className="stack"><div className="desk-back"><Button small icon={<ArrowLeft size={16} />} onClick={back}>Back to the list</Button></div><Loaded view={view}>{(m: Any) => <div className="desk-two"><Original m={m} reload={reload} next={next} /><Work m={m} reload={reload} /></div>}</Loaded></div>;
}
function Original({ m, reload, next }: { m: Any; reload: () => Promise<unknown>; next: () => void }) {
  const { can, user, lists, ask, toast } = useApp(), act = useAct(), send = useSend(), [reply, setReply] = useState(false), [hand, setHand] = useState(false), [to, setTo] = useState<number | null>(null), pick = useRef<HTMLInputElement>(null), work = can("inbox.work"), who = m.vendor ?? m.partner ?? (m.sender_name || "Unknown sender"), waiting = m.status === "new" && !m.answered_at, late = waiting && +new Date(m.reply_by) < Date.now();
  const attach = async (list: FileList | null) => { for (const f of [...(list ?? [])]) { const bad = fileProblem(f); if (bad) { toast(bad, true); continue; } try { await sendFile(m.id, f); toast(`${f.name} added`); } catch (e: Any) { toast(e.message, true); } } if (pick.current) pick.current.value = ""; await reload(); };
  return <Panel className="hold" title={who}>
    <div className="stack">
      <div className="row wrap tight"><Badge plain>{CHANNEL[m.channel] ?? m.channel}</Badge><Badge plain>{m.account === "personal" ? "Personal account, forwarded" : "Company account"}</Badge>{m.vendor && <Badge plain>Vendor</Badge>}{m.partner && <Badge plain>Partner</Badge>}{m.status === "closed" && <Badge>{m.purpose === "update" ? "Used as an update" : "Set aside"}</Badge>}{m.enquiry_ref && <Badge tone="good">{m.enquiry_ref}</Badge>}</div>
      <div className="small muted">{m.sender_name && m.sender_name !== who ? `${m.sender_name}, ` : ""}{m.sender_address || "No address or number"}. Came {dateTime(m.received_at)}.{m.owner ? ` With ${m.owner}.` : " Nobody has taken it yet."}</div>
      {waiting ? <p className={late ? "bad strong" : "strong"}>{late ? `Late. A reply was due ${ago(m.reply_by)}, at ${dateTime(m.reply_by)}.` : `Reply by ${dateTime(m.reply_by)}, ${ago(m.reply_by)}.`}</p> : m.answered_at ? <p className="small muted">Answered {ago(m.answered_at)}.</p> : null}
      {m.subject && <h3>{m.subject}</h3>}<div className="said pre">{m.body}</div>
      {m.files.length > 0 && <ul className="stack tight">{m.files.map((f: Any) => <li key={f.id}><a className="row tight linkrow" href={`/api/files/${f.id}`} target="_blank" rel="noreferrer"><FileText size={16} /><span className="cut">{f.name}</span><span className="small faint nowrap">{sizeOf(f.size)}</span></a></li>)}</ul>}
      {m.thread.map((t: Any) => <div key={t.id} className="stack tight" style={{ borderLeft: "3px solid var(--accent-line)", paddingLeft: 12 }}><div className="row wrap tight small"><b className="strong">{t.direction === "out" ? t.sender_name : t.sender_name || "Earlier message"}</b><span className="muted">{CHANNEL[t.channel]}, {dateTime(t.received_at)}</span>{t.direction === "out" && DELIVERY[t.delivery] && <Badge tone={DELIVERY[t.delivery][1]}>{t.delivery === "sent" ? "Sent" : "Not sent"}</Badge>}</div><div className="pre">{t.body}</div>{t.direction === "out" && t.delivery !== "sent" && DELIVERY[t.delivery] && <div className="row wrap small muted"><span>{DELIVERY[t.delivery][0]}.</span><CopyButton text={t.body} />{t.delivery === "not checked" && (work || can("track.update", "partner.manage", "price.quote")) && <Button small onClick={() => send("message.check_again", { id: t.id }, reload)}>Check it and send again</Button>}</div>}</div>)}
      {reply && <Composer start={`Hello ${who},\n\n\n\nThank you,\n${user.name}`} label={`Reply to ${who}`} note="The QA agent checks it before it goes out. It must not mention other vendors, cost or profit." onClose={() => setReply(false)} onSend={(body) => send("message.reply", { id: m.id, body }, reload)} />}
      {(work || can("track.update", "partner.manage")) && <div className="row wrap">{!reply && <Button icon={<Reply size={16} />} onClick={() => setReply(true)}>Reply</Button>}
        {can("inbox.assign") ? <Button icon={<Forward size={16} />} onClick={() => { setTo(null); setHand(true); }}>Hand over</Button> : work && !m.owner_id && <Button onClick={() => act("message.assign", { id: m.id, user_id: user.id }, { done: "It's yours", reload })}>Take it</Button>}
        {work && <><input ref={pick} type="file" hidden multiple accept={ACCEPT} onChange={(e) => attach(e.target.files)} /><Button icon={<Paperclip size={16} />} onClick={() => pick.current?.click()}>Attach a file</Button></>}
        {work && !m.enquiry_id && m.status !== "closed" && <Button onClick={async () => { const why = await ask({ title: "Set this message aside?", text: "It leaves the waiting list and no enquiry is made. You can still find it under All.", label: "Why is nothing needed?", needText: true, confirm: "Set aside" }); if (why && (await act("message.set_aside", { id: m.id, why }, { done: "Set aside" }))) { next(); await reload(); } }}>Set aside</Button>}</div>}
    </div>
    {hand && <Modal title="Hand this message over" onClose={() => setHand(false)} footer={<><Button onClick={() => setHand(false)}>Cancel</Button><Button kind="primary" disabled={!to} onClick={async () => { if (await act("message.assign", { id: m.id, user_id: to }, { done: `Handed to ${lists.people.find((p: Any) => p.id === to)?.name}`, reload })) setHand(false); }}>Hand over</Button></>}><Field label="Who should take it?" hint="It shows up in their inbox and on their day."><Picker options={lists.people.map((p: Any) => ({ id: p.id, name: p.name, sub: p.personas }))} value={to} onChange={setTo} /></Field><div style={{ minHeight: 180 }} /></Modal>}
  </Panel>;
}
function Work({ m, reload }: { m: Any; reload: () => Promise<unknown> }) {
  const { can } = useApp(), act = useAct(), x = m.extraction, [mode, setMode] = useState<"" | "enquiry" | "update">(""), [byHand, setByHand] = useState(false), [failed, setFailed] = useState(false), [match, setMatch] = useState<Any>(null);
  const top = useRef<HTMLDivElement>(null); useEffect(() => { if (!match || !m.enquiry_id) return; const t = setTimeout(() => top.current?.scrollIntoView({ block: "start" }), 250); return () => clearTimeout(t); }, [match, m.enquiry_id]);
  const work = can("inbox.work"), partner = m.partner_id != null || x?.kind === "partner_update", as = mode || (partner ? "update" : "enquiry");
  const read = async () => { const r = await act("message.read", { id: m.id }, { done: "Read again", quiet: !x }); setFailed(!r); await reload(); };
  if (m.enquiry_id) return <div ref={top} style={{ scrollMarginTop: 74 }}><Panel title={match ? "Enquiry made" : "Enquiry"}>{m.load_id ? <EnquiryPanel enquiryId={m.enquiry_id} loadId={m.load_id} firstMatch={match} showWords={false} onChange={reload} /> : <p className="muted">This message became {m.enquiry_ref}.</p>}</Panel></div>;
  if (as === "update") return <Update m={m} reload={reload} other={work ? () => setMode("enquiry") : undefined} />;
  const switcher = partner && can("track.update") ? <Button small kind="quiet" onClick={() => setMode("update")}>This is a progress update</Button> : null;
  if (m.status === "closed" && !mode) return <Panel title="Set aside"><div className="stack"><p className="muted">Nothing more is needed. If that was a mistake, you can still make an enquiry from it.</p>{work && <div><Button onClick={() => setMode("enquiry")}>Make an enquiry anyway</Button></div>}</div></Panel>;
  if (!x && !byHand && !failed) return <Panel title="Not read yet" actions={switcher}><div className="stack"><p className="muted">The intake agent can pull out the cargo, quantity, route and dates. You check them before anything is saved.</p>{work ? <div className="row wrap"><Button kind="primary" icon={<ScanText size={17} />} onClick={read}>Read this message</Button><Button onClick={() => setByHand(true)}>Fill it in myself</Button></div> : <p className="muted">Someone who answers messages will do this.</p>}</div></Panel>;
  return <EnquiryDraft key={x?.stamp?.run ?? "hand"} m={m} held={!!x?.held} failed={failed} read={read} switcher={switcher} onMade={async (r) => { setMatch(r.match); await reload(); }} reload={reload} />;
}
function EnquiryDraft({ m, held, failed, read, switcher, onMade, reload }: { m: Any; held: boolean; failed: boolean; read: () => Promise<unknown>; switcher: React.ReactNode; onMade: (r: Any) => Promise<unknown>; reload: () => Promise<unknown> }) {
  const { can, lists, user } = useApp(), act = useAct(), send = useSend(), x = m.extraction, key = `${m.id}:${x?.stamp?.run ?? "hand"}`, [ask, setAsk] = useState<string | null>(null), work = can("inbox.work");
  const said = x?.company || (m.partner_id ? "" : m.sender_name) || "", known = m.vendor_id ?? lists.vendors.find((v: Any) => v.name.toLowerCase() === said.toLowerCase())?.id ?? null;
  const [d, setD] = useState<Draft>(() => drafts.get(key) ?? draftOf(x?.fields, { id: known, name: known || said === "Unknown caller" ? "" : said })), change = (n: Draft) => { drafts.set(key, n); setD(n); }, gaps = lists.loading ? x?.missing ?? [] : missingOf(d, lists), who = m.vendor ?? m.sender_name;
  return <Panel title="What the message asks for" actions={<>{switcher}{work && <Button small onClick={async () => { drafts.delete(key); await read(); }}>{x && !x.held ? "Read it again" : "Let the agent read it"}</Button>}</>} footer={work ? <div className="row wrap"><Button kind="primary" disabled={!d.vendor_id && !d.vendor_name} title={!d.vendor_id && !d.vendor_name ? "Choose the vendor first" : undefined} onClick={async () => { const r = await act("enquiry.create", { ...argsOf(d, lists), message_id: m.id }, { done: (r) => `${r.ref} made on load ${r.load_ref}` }); if (r) { drafts.delete(key); await onMade(r); } }}>Create enquiry</Button><span className="small muted grow">{!d.vendor_id && !d.vendor_name ? "Choose the vendor first." : "The duplicate agent then checks it against every open load."}</span></div> : undefined}>
    <div className="stack">
      {held ? <Note tone="serious">The QA agent held back the reading of this message, so nothing was filled in. Please fill it in from the message.</Note> : failed ? <Note tone="serious">The intake agent could not finish reading this message. Please fill in the details from the message.</Note> : x?.kind === "other" ? <Note tone="info">This doesn't look like an enquiry. If nothing is needed, set it aside.</Note> : x?.kind === "vendor_reply" ? <Note tone="info" action={m.vendor_id ? <Link className="btn small" href={`/enquiries?vendor=${m.vendor_id}`}>See their enquiries</Link> : undefined}>This looks like an answer to a quote or booking, not a new enquiry. Record the answer on their load.</Note> : null}
      {!held && !failed && <Prepared x={x} />}
      {x?.stamp && !held && !failed && <QaStamp stamp={x.stamp} />}
      {(x?.kind !== "other" || held || failed || d.cargo_type_id != null) && <Missing items={gaps} onAsk={work && ask == null ? () => setAsk(askText(gaps, who, user.name)) : undefined} />}
      {ask != null && <Composer key={ask} start={ask} label={`Message to ${who || "the sender"}`} note="You can create the enquiry now and fill in the answers when they come." onClose={() => setAsk(null)} onSend={(body) => send("message.reply", { id: m.id, body }, reload)} />}
      <EnquiryForm draft={d} onChange={change} editable={work} />
    </div></Panel>;
}
/** What the agents finished before anybody opened the message. Every piece was passed by the QA agent, and nothing is saved until a person says so. */
function Prepared({ x }: { x: Any }) {
  const { can } = useApp(), a = x?.ahead; if (!a) return null; const d = a.duplicate, p = a.price, u = a.update?.read;
  const row = (who: string, what: ReactNode, stamp: Any) => <li className="stack tight"><b className="strong">{who}</b><div>{what}</div><QaStamp stamp={stamp} /></li>;
  return <section aria-label="Prepared for you" className="said stack"><div><h3>Prepared for you</h3>{a.next && <p>Next step: {a.next}</p>}</div>
    <ul className="stack">
      {d && row("Duplicate agent", <>{d.summary}{(d.reasons_for?.length > 0 || d.reasons_against?.length > 0) && <details><summary className="small" style={{ cursor: "pointer" }}>See the reasons</summary><ul className="small stack" style={{ gap: 2, paddingTop: 6 }}>{(d.reasons_for ?? []).map((r: string) => <li key={r}>For the same load: {r}</li>)}{(d.reasons_against ?? []).map((r: string) => <li key={r}>Against: {r}</li>)}</ul></details>}</>, d.stamp)}
      {p && can("price.quote") && row("Pricing agent", p.price == null ? <>No draft price. {p.note}</> : <>Draft price <b className="strong">{inr(p.price)}</b> for {qty(p.quantity, p.unit)}, about {p.days} day{p.days === 1 ? "" : "s"}, {p.route.join(" to ")}. <span className="muted">{p.note}</span></>, p.stamp)}
      {u && row("Tracking agent", <>{u.summary || EVENT[u.type] || u.type}{u.place ? `, at ${u.place}` : ""}{u.eta ? `, new arrival ${date(u.eta)}` : ""}.{u.problem ? " This is a problem for the load." : ""}</>, u.stamp)}
    </ul></section>;
}
function Update({ m, reload, other }: { m: Any; reload: () => Promise<unknown>; other?: () => void }) {
  const { can } = useApp(), act = useAct(), [leg, setLeg] = useState<number | null>(m.legs.some((g: Any) => g.id === m.leg_id) ? m.leg_id : m.legs.length === 1 ? m.legs[0].id : null), [done, setDone] = useState<Any>(null), used = m.status === "closed", x = m.extraction;
  return <Panel title={used ? "Progress update" : "This looks like a progress update"} actions={other && !used && <Button small kind="quiet" onClick={other}>It's an enquiry instead</Button>}><div className="stack">
    {!used && <Prepared x={x} />}
    {used ? <><Note tone="good" action={m.load_id ? <Link className="btn small" href={`/loads/${m.load_id}`}>Open the load</Link> : undefined}>{m.purpose === "update" ? `Added to ${m.load_ref ?? "the load"}.` : "Set aside."}</Note>{done && <><dl className="facts"><div><dt>What happened</dt><dd>{EVENT[done.type] ?? done.type}</dd></div>{done.place && <div><dt>Place</dt><dd>{done.place}</dd></div>}{done.eta && <div><dt>New arrival</dt><dd>{date(done.eta)}</dd></div>}{done.temperature != null && <div><dt>Temperature</dt><dd>{done.temperature} °C</dd></div>}</dl>{done.problem && <Note tone="warn">This is a problem for the load. Check whether the vendor should be told.</Note>}<QaStamp stamp={done.stamp} /></>}</>
    : m.legs.length ? <><p className="muted">Choose the journey it belongs to. The tracking agent reads the place, any problem and the new arrival time, and adds them to the load.</p><Field label="Journey"><select value={leg ?? ""} onChange={(e) => setLeg(Number(e.target.value) || null)}><option value="">Choose one</option>{m.legs.map((g: Any) => <option key={g.id} value={g.id}>{g.ref}: {g.from} to {g.to}</option>)}</select></Field>{can("track.update") ? <div><Button kind="primary" disabled={!leg} onClick={async () => { const r = await act("track.read", { leg_id: leg, body: `${m.subject ? `${m.subject}\n` : ""}${m.body}`.slice(0, 4000), message_id: m.id }, { done: "Added to the load" }); if (r) { setDone(r); await reload(); } }}>Add this update to the load</Button></div> : <p className="muted">Someone who adds tracking updates will do this.</p>}</>
    : <Note tone="info" action={m.load_id ? <Link className="btn small" href={`/loads/${m.load_id}`}>Open {m.load_ref}</Link> : <Link className="btn small" href="/monitor">See moving loads</Link>}>{m.partner ? `${m.partner} has nothing moving right now.` : "We can't tell which load this is about."} Open the right load to add the update there, or set the message aside.</Note>}
    {x?.stamp && !done && <QaStamp stamp={x.stamp} />}
  </div></Panel>;
}
