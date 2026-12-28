"use client";
import { useState } from "react";
import { Lock } from "lucide-react";
import { Badge, Field, Note, Panel, Segments, useQuery, type Any, type Tone } from "@/components/ui";
import { PERMISSION_LABEL, PERMISSIONS } from "@/lib/permissions";
import { listOf, same, useForm, useSave } from "./form";

const MODES: Record<string, [string, Tone, string]> = { off: ["Off", "", "Not checked at all."], warn: ["Warn", "warn", "The person sees a warning and can carry on."], approval: ["Needs approval", "info", "Someone with the permission below can go ahead with a reason. Anyone else has to ask them."], stop: ["Stop", "bad", "Nobody can go past this."] };
/** These watch the clock and raise an alert, so there is no action to stop or approve. */
const WATCH = ["reply_time", "silent_partner", "late_leg", "expiring_papers"], UNIT: Record<string, string> = { hours: "Hours", percent: "Percent", days: "Days" };
const choices = (r: Any) => (WATCH.includes(r.key) ? ["off", "warn"] : r.key === "space_approval" ? ["off", "approval"] : ["off", "warn", "approval", "stop"]);
const word = (r: Any, m: string) => (WATCH.includes(r.key) && m === "warn" ? "Raise an alert" : MODES[m][0]);
const explain = (r: Any, m: string) => (WATCH.includes(r.key) ? (m === "off" ? "Nobody is told." : "An alert appears for the people who handle it.") : MODES[m][2]);

export function Rules({ d, reload }: { d: Any; reload: () => Promise<void> }) {
  const [q, setQ] = useQuery(), text = q.get("q") ?? "", open = q.get("edit"), rows = d.rules.filter((r: Any) => !text || `${r.name} ${r.description}`.toLowerCase().includes(text.toLowerCase())), areas = [...new Set(rows.map((r: Any) => r.area))] as string[];
  return <><div className="row wrap"><input type="search" aria-label="Find a rule" placeholder="Find a rule" style={{ maxWidth: 300 }} value={text} onChange={(e) => setQ({ q: e.target.value })} /><span className="small muted">Every change is kept in the history.</span></div>
    {areas.map((a) => <Panel key={a} title={a} pad={false}><div>{rows.filter((r: Any) => r.area === a).map((r: Any) => <Rule key={r.key} r={r} d={d} reload={reload} open={open === r.key} toggle={(v) => setQ({ edit: v ? r.key : null })} />)}</div></Panel>)}
    {!areas.length && <Panel><p className="muted">No rule matches “{text}”.</p></Panel>}</>;
}
function Rule({ r, d, reload, open, toggle }: { r: Any; d: Any; reload: () => Promise<void>; open: boolean; toggle: (v: boolean) => void }) {
  const numbers = Object.entries(r.params ?? {}).map(([k, v]) => `${v} ${k === "percent" ? "%" : v === 1 ? k.replace(/s$/, "") : k}`).join(", ").replace(" %", "%");
  return <div style={{ borderBottom: "1px solid var(--line)", padding: "12px 16px" }}><div className="row top wrap"><div className="stack tight" style={{ flex: "1 1 300px" }}><h3>{r.name}</h3><p className="muted small">{r.description}</p>
      {r.mode === "approval" && <p className="small">May be allowed by anyone who can “{PERMISSION_LABEL[r.override_permission] ?? "nobody yet"}”.</p>}</div>
    <div className="row wrap">{numbers && <span className="small strong nowrap">{numbers}</span>}<Badge tone={MODES[r.mode][1]}>{word(r, r.mode)}</Badge>
      {r.fixed ? <span className="row tight small muted"><Lock size={15} />Locked</span> : <button type="button" className="btn small" aria-expanded={open} onClick={() => toggle(!open)}>{open ? "Close" : "Change"}<span className="sr"> {r.name}</span></button>}</div></div>
    {r.fixed && <div style={{ marginTop: 10 }}><Note>This rule is locked because the law requires these papers. Moving cargo without them can mean fines or seized goods, so nobody can switch it off, not even an administrator. Which papers are needed is set for each cargo type.</Note></div>}
    {open && !r.fixed && <Edit r={r} d={d} reload={reload} done={() => toggle(false)} />}</div>;
}
function Edit({ r, d, reload, done }: { r: Any; d: Any; reload: () => Promise<void>; done: () => void }) {
  const { save, error, busy } = useSave(reload), start = { mode: r.mode as string, params: r.params as Record<string, Any>, override_permission: r.override_permission as string }, [f, set] = useForm(start), [first] = useState(start);
  const who = d.personas?.filter((p: Any) => p.active && p.permissions.includes(f.override_permission)).map((p: Any) => p.name), looser = ["off", "warn"].includes(f.mode) && ["approval", "stop"].includes(r.mode);
  return <form className="stack" style={{ marginTop: 14, maxWidth: 760 }} onSubmit={async (e) => { e.preventDefault(); if (await save("rule.save", { key: r.key, ...f }, `${r.name}: saved`)) done(); }}>
    <div className="stack tight"><Segments label="What happens" value={f.mode} onChange={(mode) => set({ mode })} options={choices(r).map((m) => ({ key: m, label: word(r, m) }))} /><p className="small muted" aria-live="polite">{explain(r, f.mode)}</p></div>
    {f.mode !== "off" && (Object.keys(f.params).length > 0 || f.mode === "approval") && <div className="grid g2">{Object.keys(f.params).map((k) => <Field key={k} label={UNIT[k] ?? k}><input required type="number" min={0} max={k === "percent" ? 100 : 1000} step="any" value={f.params[k]} onChange={(e) => set({ params: { ...f.params, [k]: e.target.value } })} /></Field>)}
      {f.mode === "approval" && <Field label="Who may allow it" hint={who && f.override_permission ? (who.length ? `Personas with this today: ${listOf(who)}.` : "No persona has this permission yet, so nobody could allow it.") : undefined}><select required value={f.override_permission} onChange={(e) => set({ override_permission: e.target.value })}><option value="">Choose a permission</option>{PERMISSIONS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}</select></Field>}</div>}
    {looser && <Note tone="warn">This makes the rule looser. {f.mode === "off" ? "Nobody will be told when it is broken." : "People can carry on without asking anyone."}</Note>}
    <div role="alert">{error && <Note tone="bad">{error}</Note>}</div>
    <div className="row"><button className="btn primary" disabled={busy || same(f, first)}>Save rule</button><button type="button" className="btn" onClick={done}>Cancel</button></div></form>;
}
