"use client";
/** The panel for one moving leg: where it is, what is wrong, what comes next, and everything a person can do about it. */
import Link from "next/link";
import { ArrowLeft, MessageCircleQuestion, NotebookPen, PackageCheck, ScanText, Send } from "lucide-react";
import { useState } from "react";
import { MarkerIcon } from "@/components/map";
import { ago, Badge, Button, date, dateTime, Field, Loaded, MODE, Modal, Note, num, QaStamp, SeverityBadge, useAct, useApp, useView, type Any } from "@/components/ui";
import { EVENT, fromBox, health, hoursTo, Say, short, span, toBox, When } from "./parts";

const BY: Record<string, string> = { road: "truck", rail: "train", sea: "ship", air: "plane", pipeline: "pipeline" };
const SOURCE: Record<string, string> = { person: "added by a person", message: "read from a message", example: "example update", VesselFinder: "ship tracking" };
const NOTSENT: Record<string, string> = { "not connected": "not sent, because this channel is not connected yet", failed: "not sent, because sending failed", "no address": "not sent, because there is no address or number", sent: "sent", sending: "being sent", waiting: "waiting to be sent" };
/** After a message is written, say honestly whether it left the building. */
async function outcome(loadId: number, purpose: string) { try { const l = await (await fetch(`/api/view/load?id=${loadId}`)).json(), m = l.messages.find((x: Any) => x.direction === "out" && x.purpose === purpose); return m?.delivery as string | undefined; } catch { return undefined; } }

export function Chosen({ g, reload, back }: { g: Any; reload: () => unknown; back: () => void }) {
  const { can, toast } = useApp(), act = useAct(), view = useView("load", { id: g.load_id }, 60), [form, setForm] = useState<string | null>(null), [fix, setFix] = useState<Any>(null), h = health(g), both = () => Promise.all([reload(), view.reload()]), close = () => { setForm(null); setFix(null); };
  const update = can("track.update"), l = view.data as Any, tell = async (purpose: string, who: string) => { const d = await outcome(g.load_id, purpose); toast(d === "sent" ? `Sent to ${who}` : d ? `Message to ${who} written and kept here, but ${NOTSENT[d] ?? d}` : `Message to ${who} written`, !!d && !["sent", "sending", "waiting"].includes(d)); };
  return <section className="panel mon-chosen" aria-label={`${g.ref}, leg ${g.seq}`}>
    <header><Button small icon={<ArrowLeft size={16} />} title="Back to the list" onClick={back} /><h2 className="cut"><Link href={`/loads/${g.load_id}`}>{g.ref}</Link></h2><MarkerIcon mode={g.mode} shape={h.shape} tone={h.tone} estimated={g.estimated} /></header>
    <div className="body stack">
      <div className="stack tight"><p className="strong">{g.title}</p><div className="row wrap tight">{h.all.length ? h.all.map((x) => <Badge key={x.text} tone={x.tone}>{x.text}</Badge>) : <Badge tone="good">On time</Badge>}</div></div>
      <div className="stack tight"><div className="row between small"><span><b className="strong">{short(g.from)}</b></span><span className="muted">Leg {g.seq} of {g.of_legs}, by {MODE[g.mode]?.toLowerCase()}</span><b className="strong right">{short(g.to)}</b></div><div className="mon-way" role="img" aria-label={`About ${Math.round(g.share * 100)}% of the way`}><i style={{ width: `${Math.round(g.share * 100)}%` }} /></div>
        <p className="small muted">{g.estimated ? "The place on the map is estimated from the times. Nobody has reported it." : `The place on the map was reported ${ago(g.last_update_at)}.`}</p></div>
      <dl className="facts mon-facts">
        <div><dt>Arrives</dt><dd>{dateTime(g.eta)}{g.late_hours >= 1 && <div className="small muted">Planned {dateTime(g.planned_end)}</div>}</dd></div>
        <div><dt>Last news</dt><dd><When at={g.last_update_at} /><div className="small muted">Expected every {num(g.update_every_hours)} hours</div></dd></div>
        <div><dt>Partner</dt><dd>{g.partner_id ? <Link href={`/partners?open=${g.partner_id}`}>{g.partner}</Link> : "None"}</dd></div>
        <div><dt>{g.mode === "sea" ? "Ship" : "Vehicle"}</dt><dd>{g.voyage ? (can("plan.edit", "plan.approve", "load.view_all") ? <Link href={`/ships?open=${g.voyage_id}`}>{g.voyage}</Link> : g.voyage) : g.vehicle_no || "Not given"}</dd></div>
        <div><dt>Cargo</dt><dd>{g.cargo_type ?? "Not set"}</dd></div>
        {(g.temp_min != null || g.temperature != null) && <div><dt>Temperature</dt><dd>{g.temperature == null ? "Not reported" : <span className={h.hot ? "bad" : "good"}>{g.temperature}°C{h.hot ? ", outside the range" : ", in range"}</span>}{g.temp_min != null && <div className="small muted">Allowed {g.temp_min} to {g.temp_max}°C</div>}</dd></div>}
      </dl>
      <Loaded view={view}>{(l: Any) => <Rest l={l} g={g} />}</Loaded>
    </div>
    <footer className="mon-acts noprint">
        {can("track.update", "alert.work") && g.partner_id && <Button icon={<MessageCircleQuestion size={16} />} onClick={() => setForm("ask")}>Ask the partner</Button>}
        {update && <><Button icon={<NotebookPen size={16} />} onClick={() => setForm("add")}>Add an update</Button><Button icon={<ScanText size={16} />} onClick={() => setForm("read")}>Read a message</Button></>}
        {can("track.update", "inbox.work") && l?.vendor_id && <Button icon={<Send size={16} />} onClick={() => setForm("tell")}>Tell the vendor</Button>}
        {can("track.update", "dispatch.release") && <Button icon={<PackageCheck size={16} />} onClick={() => setForm("finish")}>Finish this leg</Button>}
        <Link className="btn" href={`/loads/${g.load_id}`}>Open the load</Link>
    </footer>
    {form === "ask" && <Say title={`Ask ${g.partner} for an update`} label="Message" confirm="Send message" min={5} onClose={close} value={`Hello, please send the current place, any problem and the expected arrival for ${g.ref}${g.vehicle_no ? `, ${g.vehicle_no}` : ""}, ${g.from} to ${g.to}.`} onSay={async (body) => { const r = await act("partner.ask", { leg_id: g.id, body }, { quiet: true, reload: both }); if (r) await tell("ask_update", g.partner); return r; }} />}
    {form === "tell" && <Say title={`Tell ${l.booking?.vendor ?? "the vendor"}`} text="The QA agent checks this message before it goes. Leave out partners, costs and other vendors." label="Message" confirm="Send message" min={5} onClose={close} value={vendorText(g, l)} onSay={async (body) => { const r = await act("vendor.tell", { load_id: g.load_id, body }, { quiet: true, reload: both }); if (r) await tell("progress", l.booking?.vendor ?? "the vendor"); return r; }} />}
    {form === "add" && <Add g={g} start={fix} onClose={close} reload={both} />}
    {form === "read" && <Read g={g} l={l} onClose={close} reload={both} onFix={(r) => { setFix(r); setForm("add"); }} />}
    {form === "finish" && <Finish g={g} onClose={close} done={async () => { await both(); back(); }} />}
  </section>;
}
/** Only what the vendor may know: their own cargo, where it is and when it arrives. */
const vendorText = (g: Any, l: Any) => { const h = health(g), e = l.enquiries?.find((x: Any) => x.vendor_id === l.vendor_id), why = h.stuck && !h.hot && EVENT[g.last_type] ? ` It is ${EVENT[g.last_type].toLowerCase()} and we are following it up.` : ""; return `Hello, an update on your cargo${e ? ` (${e.ref})` : ""}: ${l.cargo_text || l.title}. It is on the way from ${short(g.from)} to ${short(g.to)} by ${MODE[g.mode].toLowerCase()}, expected on ${dateTime(g.eta)}.${g.late_hours >= 1 ? ` This is about ${span(g.late_hours)} later than planned.` : ""}${why}`; };

function Rest({ l, g }: { l: Any; g: Any }) {
  const legs = (l.legs as Any[]).filter((x) => x.load_id === g.load_id), next = legs.find((x) => x.seq > g.seq && ["planned", "released"].includes(x.status)), spare = next?.planned_start ? (+new Date(next.planned_start) - +new Date(g.eta)) / 36e5 : null, news = (l.events as Any[]).filter((x) => x.leg_id === g.id).slice(0, 3), alerts = (l.alerts as Any[]).filter((a) => a.status !== "resolved" && (!a.leg_id || a.leg_id === g.id)), end = l.deliver_by && !next ? (+new Date(`${l.deliver_by}T18:30:00Z`) - +new Date(g.eta)) / 36e5 : null, asked = l.messages.find((m: Any) => m.direction === "out" && m.purpose === "ask_update"), told = l.messages.find((m: Any) => m.direction === "out" && m.purpose === "progress");
  return <>
    {alerts.length > 0 && <div className="stack tight">{alerts.map((a) => <div key={a.id} className="note"><div className="grow stack tight"><div className="row wrap tight"><SeverityBadge severity={a.severity} /><b className="strong">{a.title.replace(`${g.ref}: `, "")}</b></div>{a.suggestion && <span>{a.suggestion}</span>}</div></div>)}</div>}
    <div className="stack tight"><h3>What comes next</h3>
      {next ? <><p>By {BY[next.mode] ?? next.mode} from {short(next.from)} to {short(next.to)}{next.voyage ? ` on ${next.voyage}` : ""}, leaving {dateTime(next.planned_start)}.</p>{spare != null && (spare < 0 ? <Note tone="serious">This leg arrives {span(-spare)} after the next one should leave. Book a later one or speed this up.</Note> : <p className="small muted">{span(spare)} between arriving and leaving{spare < 12 ? ". That is tight." : "."}</p>)}</>
        : <><p>This is the last leg.{l.deliver_by ? ` Deliver by ${date(l.deliver_by)}.` : ""}</p>{end != null && (end < 0 ? <Note tone="serious">It arrives about {span(-end)} after the promised date.</Note> : <p className="small muted">{span(end)} to spare.</p>)}</>}</div>
    <div className="stack tight"><h3>Latest news</h3>{news.length ? <ul className="stack tight">{news.map((n) => <li key={n.id} className="small"><b className="strong">{EVENT[n.type] ?? n.type}{n.place ? `, ${short(n.place)}` : ""}{n.temperature != null ? `, ${n.temperature}°C` : ""}</b> <span className="muted">{ago(n.at)}, {SOURCE[n.source] ?? n.source}</span>{n.note && n.note !== "Example update" && <div className="pre muted">{n.note}</div>}</li>)}</ul> : <p className="small muted">Nothing yet.</p>}
      {asked && <p className="small muted">Partner asked {ago(asked.received_at).replace(/^now$/, "just now")}: {NOTSENT[asked.delivery] ?? asked.delivery}.</p>}{told && <p className="small muted">Vendor told {ago(told.received_at).replace(/^now$/, "just now")}: {NOTSENT[told.delivery] ?? told.delivery}.</p>}
      {["not connected", "failed", "no address"].includes(asked?.delivery) && phone(l, g) && <p className="small">Call them on <a href={`tel:${phone(l, g).replace(/\s/g, "")}`}>{phone(l, g)}</a></p>}</div></>;
}
const phone = (l: Any, g: Any): string => { const x = l.legs.find((y: Any) => y.id === g.id); return x?.driver_phone || x?.partner_phone || ""; };

const KINDS = ["position", "picked_up", "arrived", "customs_hold", "customs_cleared", "port_wait", "border_wait", "breakdown", "delay", "damage", "condition", "note"];
function Add({ g, start, onClose, reload }: { g: Any; start: Any; onClose: () => void; reload: () => unknown }) {
  const { lists } = useApp(), act = useAct(), [f, setF] = useState({ type: start?.type && KINDS.includes(start.type) ? start.type : "position", place: start?.place ?? "", spot: "", eta: toBox(start?.eta), temperature: start?.temperature ?? "", note: "" }), set = (k: string) => (e: Any) => setF({ ...f, [k]: e.target.value }), [bad, setBad] = useState("");
  const save = async () => { let lat = null, lon = null; if (f.spot.trim()) { const m = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(f.spot); if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) { setBad("Write it as two numbers, such as 18.95, 72.95"); return; } lat = +m[1]; lon = +m[2]; } if (await act("track.add", { leg_id: g.id, type: f.type, place: f.place, lat, lon, eta: fromBox(f.eta), temperature: f.temperature, note: f.note }, { done: "Update added", reload })) onClose(); };
  return <Modal title={`Add an update for ${g.ref}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={save}>Add update</Button></>}>
    <div className="grid g2"><Field label="What happened"><select value={f.type} onChange={set("type")}>{KINDS.map((k) => <option key={k} value={k}>{EVENT[k]}</option>)}</select></Field>
      <Field label="Place" hint="A place from the list also moves the marker."><input list="mon-places" value={f.place} onChange={set("place")} /><datalist id="mon-places">{lists.places.map((p: Any) => <option key={p.id} value={p.name} />)}</datalist></Field>
      <Field label="New arrival time" hint={`Now ${dateTime(g.eta)}. Leave empty if it has not changed.`}><input type="datetime-local" value={f.eta} onChange={set("eta")} /></Field>
      <Field label="Temperature in °C" hint={g.temp_min != null ? `Allowed ${g.temp_min} to ${g.temp_max}` : "Only if it was reported."}><input type="number" step="0.1" inputMode="text" value={f.temperature} onChange={set("temperature")} /></Field>
      <Field label="Exact position" hint={bad ? <span className="bad">{bad}</span> : "Latitude and longitude, if you have them."}><input aria-invalid={!!bad} placeholder="18.95, 72.95" value={f.spot} onChange={(e) => { setBad(""); set("spot")(e); }} /></Field></div>
    <Field label="Note"><textarea rows={3} value={f.note} onChange={set("note")} /></Field></Modal>;
}
function Read({ g, l, onClose, reload, onFix }: { g: Any; l: Any; onClose: () => void; reload: () => unknown; onFix: (r: Any) => void }) {
  const { can } = useApp(), act = useAct(), [body, setBody] = useState(""), [from, setFrom] = useState<number | null>(null), [r, setR] = useState<Any>(null), inbox = useView(can("inbox.view") ? "inbox" : null, { tab: "updates", limit: 200 });
  const waiting = ((inbox.data as Any)?.rows ?? []).filter((m: Any) => m.load_id === g.load_id && m.status === "new"), full = (m: Any) => l?.messages.find((x: Any) => x.id === m.id)?.body ?? m.preview;
  if (r) return <Modal title="This is what was read" onClose={onClose} footer={<><Button onClick={() => onFix(r)}>Correct it</Button><Button kind="primary" onClick={onClose}>Looks right</Button></>}>
    <dl className="facts"><div><dt>What happened</dt><dd>{EVENT[r.type] ?? r.type}</dd></div><div><dt>Place</dt><dd>{r.place || "Not mentioned"}</dd></div><div><dt>New arrival</dt><dd>{r.eta ? dateTime(r.eta) : "Not mentioned"}</dd></div><div><dt>Temperature</dt><dd>{r.temperature != null ? `${r.temperature}°C` : "Not mentioned"}</dd></div></dl><div className="note"><span className="pre">{body}</span></div><QaStamp stamp={r.stamp} /><p className="small muted">It has been added to {g.ref}. If something is wrong, choose “Correct it” and add the right details.</p></Modal>;
  return <Modal title={`Read a message about ${g.ref}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={body.trim().length < 3} onClick={async () => { const x = await act("track.read", { leg_id: g.id, body, message_id: from }, { done: "Message read and added", reload }); if (x) setR(x); }}>Read and add</Button></>}>
    {waiting.map((m: Any) => <div key={m.id} className="note"><div className="grow stack tight"><span><b className="strong">{m.partner ?? m.sender_name}</b> <span className="muted">wrote {ago(m.received_at)}</span></span><span className="pre">{full(m)}</span></div><Button small onClick={() => { setBody(full(m)); setFrom(m.id); }}>Use this</Button></div>)}
    <Field label="The partner's message" hint="Paste it as it came, in any language. The tracking agent reads it and the QA agent checks the result."><textarea autoFocus rows={6} value={body} onChange={(e) => { setBody(e.target.value); setFrom(null); }} /></Field></Modal>;
}
function Finish({ g, onClose, done }: { g: Any; onClose: () => void; done: () => unknown }) {
  const act = useAct(), [f, setF] = useState({ received_by: "", note: "" });
  return <Modal title={`Has it reached ${short(g.to)}?`} onClose={onClose} footer={<><Button onClick={onClose}>Not yet</Button><Button kind="primary" onClick={async () => { const r = await act("leg.finish", { id: g.id, ...f }, { done: (x) => (x?.delivered ? `${g.ref} is delivered` : `Leg finished in ${short(g.to)}`) }); if (r) { onClose(); await done(); } }}>Yes, finish this leg</Button></>}>
    <p className="muted">This marks leg {g.seq} of {g.of_legs} of {g.ref} as arrived now. It can't be undone here.{g.seq < g.of_legs ? " The next leg can then be released." : ""}</p><Field label="Received by" hint="The name of the person who took the cargo, if you know it."><input value={f.received_by} onChange={(e) => setF({ ...f, received_by: e.target.value })} /></Field><Field label="Note"><textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></Modal>;
}
export function ChosenShip({ s, back }: { s: Any; back: () => void }) {
  const { can } = useApp(), soon = s.next && hoursTo(s.next.eta) > 0 && s.where === `At ${s.next.name}`;
  return <section className="panel mon-chosen" aria-label={s.name}><header><Button small icon={<ArrowLeft size={16} />} title="Back to the list" onClick={back} /><h2 className="cut">{s.name}</h2><MarkerIcon mode={s.mode} tone="info" estimated={s.source !== "VesselFinder"} /></header><div className="body stack">
    <div className="row wrap tight"><Badge tone={s.free_t > 0 ? "info" : ""}>{s.free_t > 0 ? `${num(s.free_t)} t free` : "Full"}</Badge><Badge plain>{s.loads} of your loads aboard</Badge></div>
    <dl className="facts mon-facts"><div><dt>Where</dt><dd>{soon ? `Due at ${short(s.next.name)}` : s.where}</dd></div><div><dt>Next stop</dt><dd>{s.next ? <>{short(s.next.name)}<div className="small muted">{dateTime(s.next.eta)}</div></> : "None"}</dd></div><div><dt>Partner</dt><dd>{s.partner ?? "None"}</dd></div><div><dt>Position</dt><dd>{s.source === "VesselFinder" ? `Reported ${ago(s.position_at)}` : "Estimated from its timetable"}</dd></div></dl>
    {can("plan.edit", "plan.approve", "load.view_all") && <Link className="btn primary" href={`/ships?open=${s.id}`}>{can("plan.edit", "plan.approve") && s.free_t > 0 ? "See which loads fit" : "See stops and cargo"}</Link>}</div></section>;
}
