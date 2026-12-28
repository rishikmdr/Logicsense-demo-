"use client";
import { useMemo, useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { ago, Badge, Button, Empty, Field, Modal, Note, Panel, Table, useApp, useQuery, type Any } from "@/components/ui";
import { Check, CopyBox, FormModal, listOf, useForm, useSave } from "./form";

const WORDS = "amber anchor basil birch cedar cloud copper coral cotton delta ember fern flint garnet harbor hazel indigo island jasmine jute kettle lagoon lantern lemon linen maple marble meadow mint morning ocean olive orchid paper pepper pine planet quartz rain river saffron sand silver spruce stone summer tamarind teak thunder tulip velvet walnut willow winter yarrow".split(" ");
/** Easy to read out over the phone, hard to guess, and replaced the first time it is used. */
const pick = (n: number) => { const max = Math.floor(2 ** 32 / n) * n, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= max); return b[0] % n; };
export const firstPassword = () => [...Array(4)].map(() => WORDS[pick(WORDS.length)]).join("-") + "-" + (1000 + pick(9000));
const locked = (u: Any) => !!u.locked_until && +new Date(u.locked_until) > Date.now();

export function People({ d, reload }: { d: Any; reload: () => Promise<void> }) {
  const { user } = useApp(), [q, setQ] = useQuery(), text = q.get("q") ?? "", persona = q.get("persona") ?? "", state = q.get("state") ?? "", edit = q.get("edit"), [given, setGiven] = useState<{ name: string; email: string; password: string; fresh: boolean } | null>(null);
  const rows = useMemo(() => d.users.filter((u: Any) => (!text || `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(text.toLowerCase())) && (!persona || u.personas.some((p: Any) => String(p.id) === persona)) && (!state || (state === "off" ? !u.active : u.active))), [d.users, text, persona, state]);
  const open = edit === "new" ? {} : edit ? d.users.find((u: Any) => String(u.id) === edit) : null;
  return <><div className="row wrap">
      <input type="search" aria-label="Find a person" placeholder="Find by name, email or phone" style={{ maxWidth: 300 }} value={text} onChange={(e) => setQ({ q: e.target.value })} />
      <select aria-label="Persona" style={{ width: "auto" }} value={persona} onChange={(e) => setQ({ persona: e.target.value })}><option value="">Every persona</option>{d.personas.map((p: Any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select aria-label="Access" style={{ width: "auto" }} value={state} onChange={(e) => setQ({ state: e.target.value })}><option value="">With or without access</option><option value="on">Can sign in</option><option value="off">Access stopped</option></select>
      <span className="grow" /><Button kind="primary" icon={<Plus size={17} />} onClick={() => setQ({ edit: "new" })}>Add a person</Button></div>
    <Panel pad={false}><Table rows={rows} onRow={(u: Any) => setQ({ edit: String(u.id) })} cols={[
      { key: "name", label: "Name", render: (u: Any) => u.name + (u.id === user.id ? " (you)" : "") },
      { key: "personas", label: "Personas", render: (u: Any) => u.personas.map((p: Any) => p.name).join(", ") || <span className="warn">None, so nothing opens</span>, sort: (u: Any) => u.personas[0]?.name },
      { key: "branch", label: "Branch", render: (u: Any) => u.branch ?? "No branch" }, { key: "email", label: "Email" },
      { key: "last_login_at", label: "Last signed in", render: (u: Any) => (u.last_login_at ? ago(u.last_login_at) : "Never") },
      { key: "active", label: "Access", render: (u: Any) => (!u.active ? <Badge tone="bad">Stopped</Badge> : locked(u) ? <Badge tone="warn">Locked for 15 minutes</Badge> : <Badge tone="good">Can sign in</Badge>), sort: (u: Any) => (u.active ? 1 : 0) }]}
      empty={<Empty title="Nobody matches">Change the search or the filters.</Empty>} /></Panel>
    {open && <Person key={edit} u={open} d={d} reload={reload} onClose={() => setQ({ edit: null })} onGiven={setGiven} />}
    {given && <Modal title={given.fresh ? `${given.name} can now sign in` : `New password for ${given.name}`} onClose={() => setGiven(null)} footer={<button className="btn primary" onClick={() => setGiven(null)}>I have passed it on</button>}>
      <Note tone="warn">This password is shown only once. Give it to {given.name} in person or by phone. They choose their own the first time they sign in.</Note>
      <CopyBox label="Email" text={given.email} /><CopyBox label="First password" text={given.password} /></Modal>}</>;
}
function Person({ u, d, reload, onClose, onGiven }: { u: Any; d: Any; reload: () => Promise<void>; onClose: () => void; onGiven: (g: Any) => void }) {
  const { user, ask } = useApp(), { save, error, busy } = useSave(reload), me = u.id === user.id;
  const [f, set] = useForm({ name: u.name ?? "", email: u.email ?? "", phone: u.phone ?? "", branch_id: u.branch_id ?? "", persona_ids: (u.personas ?? []).map((p: Any) => p.id) as number[] });
  const send = async (more: Any, done: string) => save("user.save", { id: u.id ?? null, ...f, active: u.active ?? true, password: "", ...more }, done);
  const submit = async () => {
    if (u.id) { if (await send({}, `${f.name} saved`)) onClose(); return; }
    const password = firstPassword(); if (await send({ password }, `${f.name} added`)) { onClose(); onGiven({ name: f.name.trim(), email: f.email.trim().toLowerCase(), password, fresh: true }); }
  };
  const reset = async () => { if (!(await ask({ title: `Give ${u.name} a new password?`, text: "Their old password stops working and they are signed out everywhere.", confirm: "Make a new password" }))) return; const password = firstPassword(); if (await send({ password }, "New password made")) { onClose(); onGiven({ name: f.name.trim(), email: f.email.trim().toLowerCase(), password, fresh: false }); } };
  const access = async () => { if (u.active && !(await ask({ title: `Stop access for ${u.name}?`, text: "They are signed out now and can't sign in again. Their work and history stay. Hand their open loads to someone else.", confirm: "Stop access", danger: true }))) return; if (await send({ active: !u.active }, u.active ? `${u.name} can no longer sign in` : `${u.name} can sign in again`)) onClose(); };
  const chosen = d.personas.filter((p: Any) => f.persona_ids.includes(p.id)), rights = new Set(chosen.filter((p: Any) => p.active).flatMap((p: Any) => p.permissions)).size;
  return <FormModal title={u.id ? u.name : "Add a person"} onClose={onClose} onSave={submit} label={u.id ? "Save person" : "Add person"} error={error} busy={busy} watch={f}>
    {u.id && !u.active && <Note tone="warn">Access is stopped. This person can't sign in.</Note>}
    <div className="grid g2"><Field label="Name"><input required minLength={2} maxLength={80} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Email" hint="They sign in with this."><input required type="email" autoComplete="off" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
      <Field label="Phone"><input type="tel" autoComplete="off" maxLength={40} value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
      <Field label="Branch"><select value={f.branch_id} onChange={(e) => set({ branch_id: e.target.value ? Number(e.target.value) : "" })}><option value="">No branch</option>{d.branches.filter((b: Any) => b.active || b.id === u.branch_id).map((b: Any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field></div>
    <fieldset><legend className="strong" style={{ fontSize: 14 }}>Personas</legend><p className="small muted">With more than one, the person gets everything that any of them allows.</p>
      {d.personas.filter((p: Any) => p.active || f.persona_ids.includes(p.id)).map((p: Any) => <Check key={p.id} on={f.persona_ids.includes(p.id)} set={(v) => set({ persona_ids: v ? [...f.persona_ids, p.id] : f.persona_ids.filter((x) => x !== p.id) })} hint={p.description}>{p.name}{!p.active && " (switched off, so it gives nothing)"}</Check>)}
      <p className="small muted" aria-live="polite">{chosen.length ? `${listOf(chosen.map((p: Any) => p.name))}: ${rights} permissions in all.` : "Choose at least one."}</p></fieldset>
    {u.id ? <div className="row wrap">{!me && <Button icon={<KeyRound size={16} />} disabled={busy} onClick={reset}>Reset password</Button>}{!me && <Button kind={u.active ? "danger" : ""} disabled={busy} onClick={access}>{u.active ? "Stop access" : "Give access back"}</Button>}</div> : <p className="small muted">LogiSense makes a first password when you add them, and shows it to you once.</p>}
  </FormModal>;
}
