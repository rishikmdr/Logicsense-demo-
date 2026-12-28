"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Copy, Pencil, Plus } from "lucide-react";
import { Badge, Button, Empty, Field, Note, Panel, useApp, useQuery, type Any } from "@/components/ui";
import { NAV } from "@/components/shell";
import { HOMES, PERMISSION_LABEL, PERMISSIONS } from "@/lib/permissions";
import { HELP, NEEDS, POWERFUL, SENSITIVE } from "./permission-help";
import { Check, listOf, same, useForm, useSave } from "./form";

const ALL = PERMISSIONS.flatMap((g) => g.items.map((i) => i[0] as string));
/** The menu a person would get with these permissions, worked out from the real menu. */
export function menuFor(has: string[], features: Any) { return NAV.map((g) => ({ ...g, items: g.items.filter((i) => (!i.need || i.need.some((n) => has.includes(n))) && (!i.feature || features?.[i.feature])) })).filter((g) => g.items.length); }
const homesFor = (has: string[], features: Any) => { const open = menuFor(has, features).flatMap((g) => g.items.map((i) => i.href)); return HOMES.filter(([k]) => open.includes(`/${k}`)); };
const says = (keys: string[]) => listOf(keys.map((k) => (PERMISSION_LABEL[k] ?? k).toLowerCase()));

export function Personas({ d, reload }: { d: Any; reload: () => Promise<void> }) {
  const [q] = useQuery(), edit = q.get("edit"), from = d.personas.find((p: Any) => String(p.id) === q.get("from"));
  const p = edit && edit !== "new" ? d.personas.find((x: Any) => String(x.id) === edit) : null;
  if (edit === "new" || p) return <Editor key={`${edit}.${from?.id}`} p={p} from={from} d={d} reload={reload} />;
  return <><Note tone="info" action={<Link className="btn primary" href="/admin?part=personas&edit=new"><Plus size={17} />Add a persona</Link>}>Use any names that suit your company. To make a “Senior VP”, start from “Vice president”, change the name, and tick what is different.</Note>
    <Panel pad={false}>{d.personas.length ? <div className="rows">{d.personas.map((x: Any) => { const menu = menuFor(x.permissions, {}).flatMap((g) => g.items); return <div key={x.id} style={{ flexWrap: "wrap" }}>
      <div className="stack tight" style={{ flex: "1 1 320px" }}><div className="row wrap"><h3>{x.name}</h3>{!x.active && <Badge tone="bad">Switched off</Badge>}{x.permissions.some((k: string) => POWERFUL.includes(k)) && <Badge tone="warn">Can change access or rules</Badge>}{x.permissions.includes("profit.view") && <Badge tone="info">Sees profit</Badge>}</div>
        {x.description && <p className="muted">{x.description}</p>}<p className="small muted"><Link href={`/admin?part=people&persona=${x.id}`}>{x.people} {x.people === 1 ? "person" : "people"}</Link>, {x.permissions.length} of {ALL.length} permissions, {menu.length} menu items</p></div>
      <div className="row"><Link className="btn small" href={`/admin?part=personas&edit=${x.id}`}><Pencil size={15} />Change</Link><Link className="btn small" href={`/admin?part=personas&edit=new&from=${x.id}`}><Copy size={15} />Start a new one from this</Link></div></div>; })}</div> : <Empty title="No personas yet">Add the first one.</Empty>}</Panel></>;
}
function Editor({ p, from, d, reload }: { p: Any; from: Any; d: Any; reload: () => Promise<void> }) {
  const { lists, ask, can } = useApp(), [, setQ] = useQuery(), { save, error, busy } = useSave(reload), [baseId, setBase] = useState<number | null>(from?.id ?? null), base = p ?? d.personas.find((x: Any) => x.id === baseId);
  const begin = { name: p?.name ?? "", description: p?.description ?? "", permissions: (p ?? from)?.permissions ?? [] as string[], home: (p ?? from)?.home ?? "loads", active: p?.active ?? true };
  const [f, set] = useForm<{ name: string; description: string; permissions: string[]; home: string; active: boolean }>(begin), [q, setText] = useState(""), [first, setFirst] = useState(begin);
  const has = f.permissions, homes = homesFor(has, lists.features), home = homes.some(([k]) => k === f.home) ? f.home : homes[0]?.[0], menu = menuFor(has, lists.features), turn = (keys: string[], on: boolean) => set({ permissions: on ? [...new Set([...has, ...keys])] : has.filter((k) => !keys.includes(k)) });
  const lonely = has.filter((k) => NEEDS[k]?.length && !NEEDS[k].some((n) => has.includes(n))), added = base ? has.filter((k: string) => !base.permissions.includes(k)) : [], gone = base ? base.permissions.filter((k: string) => !has.includes(k)) : [];
  const groups = useMemo(() => PERMISSIONS.map((g) => ({ group: g.group, items: g.items.filter(([k, l]) => !q || `${l} ${HELP[k]}`.toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.items.length), [q]);
  const back = async () => { if (!same(f, first) && !(await ask({ title: "Leave without saving?", text: "Your changes to this persona will be lost.", confirm: "Leave without saving", danger: true }))) return; setQ({ edit: null, from: null }); };
  const submit = async () => { if (await save("persona.save", { id: p?.id ?? null, ...f, home: home ?? f.home }, `${f.name} saved`)) setQ({ edit: null, from: null }); };
  const remove = async () => { if (!(await ask({ title: `Remove ${p.name}?`, text: "Nobody has this persona, so nobody loses access.", confirm: "Remove persona", danger: true }))) return; if (await save("persona.remove", { id: p.id }, `${p.name} removed`)) setQ({ edit: null }); };
  const start = (id: string) => { const b = d.personas.find((x: Any) => String(x.id) === id); setBase(b?.id ?? null); const n = { ...f, permissions: b?.permissions ?? [], home: b?.home ?? "loads" }; set(n); setFirst({ ...first, permissions: n.permissions, home: n.home }); };
  return <><div className="row wrap"><button type="button" className="btn quiet" onClick={back}><ArrowLeft size={17} />All personas</button><h2 className="grow">{p ? p.name : base ? `New persona, starting from ${base.name}` : "New persona"}</h2><button type="submit" form="persona" className="btn primary" disabled={busy}>{p ? "Save persona" : "Create persona"}</button></div>
    {error && <Note tone="bad">{error}</Note>}
    {p?.people > 0 && <Note tone="info">{p.people} {p.people === 1 ? "person has" : "people have"} this persona. Changes reach {p.people === 1 ? "them" : "all of them"} as soon as you save.</Note>}
    <form id="persona" className="grid side" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="stack"><Panel title="About this persona"><div className="stack">
          {!p && <Field label="Start from" hint="Copies its permissions, so you only change what is different."><select value={baseId ?? ""} onChange={(e) => start(e.target.value)}><option value="">Nothing ticked</option>{d.personas.map((x: Any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
          <Field label="Name"><input required minLength={2} maxLength={60} placeholder="Senior VP" value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="What this person does"><input maxLength={300} placeholder="One line, so others know when to use it" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field></div></Panel>
        <Panel title={`Permissions (${has.length} of ${ALL.length})`} pad={false} actions={<input type="search" aria-label="Find a permission" placeholder="Find a permission" style={{ width: 210 }} value={q} onChange={(e) => setText(e.target.value)} />}>
          <div className="body stack loose">{groups.map((g) => { const keys = g.items.map((i) => i[0] as string), n = keys.filter((k) => has.includes(k)).length; return <fieldset key={g.group}><legend className="sr">{g.group}</legend>
            <div className="row" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 6, marginBottom: 4 }}><h3 className="grow">{g.group} <span className="small faint" style={{ fontWeight: 400 }}>{n} of {keys.length}</span></h3><button type="button" className="btn quiet small" onClick={() => turn(keys, n < keys.length)}>{n < keys.length ? "Tick all" : "Untick all"}<span className="sr"> in {g.group}</span></button></div>
            <div className="grid g2" style={{ gap: "0 22px" }}>{g.items.map(([k, label]) => <Check key={k} on={has.includes(k)} set={(v) => turn([k], v)} hint={HELP[k]}>{label}{base && has.includes(k) !== base.permissions.includes(k) && <> <Badge tone={has.includes(k) ? "good" : "warn"}>{has.includes(k) ? "Added" : "Taken away"}</Badge></>}</Check>)}</div></fieldset>; })}
            {!groups.length && <Empty title="No permission matches">Try another word.</Empty>}</div></Panel></div>
      <div className="persona-side"><Panel title="What they will get" footer={<div className="stack tight"><div role="alert">{error && <Note tone="bad">{error}</Note>}</div><button className="btn primary" disabled={busy}>{p ? "Save persona" : "Create persona"}</button>
            {p && <div className="row wrap">{can("admin.people") && <Button small disabled={busy} onClick={() => set({ active: !f.active })}>{f.active ? "Switch off" : "Switch on"}</Button>}{p.people ? <span className="small muted">To remove it, give its people another persona first.</span> : <Button small kind="danger" disabled={busy} onClick={remove}>Remove persona</Button>}</div>}</div>}>
          <div className="stack">
            {!f.active && <Note tone="warn">Switched off. People who only have this persona will see nothing after you save.</Note>}
            <Field label="First screen after signing in"><select value={home ?? ""} disabled={!homes.length} onChange={(e) => set({ home: e.target.value })}>{homes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}{!homes.length && <option value="">None yet</option>}</select></Field>
            {!homes.length && <Note tone="warn">No first screen opens with these permissions. Tick “See the inbox” or “See loads in their own branch” at least.</Note>}
            <div aria-label="Menu preview" role="region" style={{ background: "var(--side)", color: "var(--side-ink)", borderRadius: "var(--r-s)", padding: "8px 12px 12px" }}>{menu.map((g) => <div key={g.group || "top"}>{g.group && <div className="small" style={{ color: "var(--side-ink-2)", paddingTop: 8 }}>{g.group}</div>}{g.items.map((i) => <div key={i.href} className="row tight small" style={{ padding: "3px 0" }}><i.icon size={15} />{i.label}</div>)}</div>)}</div>
            {base && !same([...added, ...gone], []) && <div className="small"><b className="strong">{p ? "Your changes" : `Compared with ${base.name}`}</b>{added.length > 0 && <p>Added: {says(added)}.</p>}{gone.length > 0 && <p>Taken away: {says(gone)}.</p>}</div>}
            <p className="small">{has.includes("profit.view") ? "Sees cost, margin and profit." : has.includes("rates.manage") ? "Sees partner cost, but not profit." : "Does not see profit."} {has.includes("load.view_all") ? "Sees every branch." : has.includes("load.view") ? "Sees only their own branch." : "Does not see loads."}</p>
            {has.some((k) => POWERFUL.includes(k)) && <Note tone="warn">Can {says(has.filter((k) => POWERFUL.includes(k)))}. Give this to very few people.</Note>}
            {added.some((k: string) => SENSITIVE.includes(k)) && <Note tone="warn">You are adding a permission that shows cost or profit.</Note>}
            {lonely.length > 0 && <Note tone="warn"><div className="stack tight"><p>These do little on their own:</p><ul className="stack tight">{lonely.map((k) => <li key={k}>“{PERMISSION_LABEL[k]}” also needs “{PERMISSION_LABEL[NEEDS[k][0]]}”.</li>)}</ul><div><Button small onClick={() => turn(lonely.map((k) => NEEDS[k][0]), true)}>Tick what is missing</Button></div></div></Note>}
          </div></Panel></div>
    </form></>;
}
