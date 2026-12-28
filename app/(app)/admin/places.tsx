"use client";
import { Plus } from "lucide-react";
import { Badge, Button, Empty, Field, Panel, Table, useQuery, type Any } from "@/components/ui";
import { Check, FormModal, useForm, useSave } from "./form";

const KIND: Record<string, string> = { port: "Sea port", city: "City", airport: "Airport", rail: "Rail yard", border: "Border crossing" };
export function Places({ d, reload }: { d: Any; reload: () => Promise<void> }) {
  const [q, setQ] = useQuery(), text = q.get("q") ?? "", kind = q.get("kind") ?? "", edit = q.get("edit"), rows = d.places.filter((p: Any) => (!kind || p.kind === kind) && (!text || `${p.name} ${p.country} ${p.code} ${p.aliases.join(" ")}`.toLowerCase().includes(text.toLowerCase())));
  const open = edit === "new" ? { name: "", country: "India", kind: "city", code: "", lat: "", lon: "", aliases: [], active: true } : edit ? d.places.find((p: Any) => String(p.id) === edit) : null;
  return <><div className="row wrap"><input type="search" aria-label="Find a place" placeholder="Find by place, country or code" style={{ maxWidth: 300 }} value={text} onChange={(e) => setQ({ q: e.target.value })} /><select aria-label="Kind of place" style={{ width: "auto" }} value={kind} onChange={(e) => setQ({ kind: e.target.value })}><option value="">Every kind</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><span className="grow" /><Button kind="primary" icon={<Plus size={17} />} onClick={() => setQ({ edit: "new" })}>Add a place</Button></div>
    <Panel pad={false}><Table rows={rows} onRow={(p: Any) => setQ({ edit: String(p.id) })} cols={[{ key: "name", label: "Place" }, { key: "country", label: "Country" }, { key: "kind", label: "Kind", render: (p: Any) => KIND[p.kind] }, { key: "code", label: "Code" }, { key: "aliases", label: "Also written as", render: (p: Any) => p.aliases.join(", "), hideOnPhone: true }, { key: "active", label: "Status", render: (p: Any) => <Badge tone={p.active ? "good" : ""}>{p.active ? "In use" : "Hidden"}</Badge> }]} empty={<Empty title="No place matches">Try another word, or add the place.</Empty>} /></Panel>
    {open && <Place key={edit} p={open} reload={reload} onClose={() => setQ({ edit: null })} />}</>;
}
function Place({ p, reload, onClose }: { p: Any; reload: () => Promise<void>; onClose: () => void }) {
  const { save, error, busy } = useSave(reload), [f, set] = useForm<Any>({ ...p, aliases: p.aliases.join(", ") });
  return <FormModal title={p.id ? p.name : "Add a place"} onClose={onClose} label="Save place" error={error} busy={busy} watch={f} onSave={async () => { if (await save("place.save", { ...f, aliases: f.aliases.split(",").map((x: string) => x.trim()).filter(Boolean) }, `${f.name} saved`)) onClose(); }}>
    <div className="grid g2"><Field label="Name"><input required minLength={2} maxLength={80} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field><Field label="Country"><input required minLength={2} maxLength={60} value={f.country} onChange={(e) => set({ country: e.target.value })} /></Field>
      <Field label="Kind"><select value={f.kind} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label="Code" hint="The official port or airport code, if it has one."><input maxLength={10} value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
      <Field label="Latitude" hint="For example 18.95. Used for the map and distances."><input required type="number" step="any" min={-90} max={90} value={f.lat} onChange={(e) => set({ lat: e.target.value })} /></Field><Field label="Longitude" hint="For example 72.95. Right-click a place in an online map to see both."><input required type="number" step="any" min={-180} max={180} value={f.lon} onChange={(e) => set({ lon: e.target.value })} /></Field></div>
    <Field label="Also written as" hint="Other names vendors use, with commas between. This helps LogiSense read their messages."><input value={f.aliases} placeholder="bombay, jnpt, nhava sheva" onChange={(e) => set({ aliases: e.target.value })} /></Field>
    <Check on={f.active} set={(active) => set({ active })} hint="Untick to hide it from new loads and rates.">In use</Check></FormModal>;
}
export function Branches({ d, reload }: { d: Any; reload: () => Promise<void> }) {
  const [q, setQ] = useQuery(), edit = q.get("edit"), open = edit === "new" ? { name: "", city: "", active: true } : edit ? d.branches.find((b: Any) => String(b.id) === edit) : null;
  return <><div className="row"><span className="grow" /><Button kind="primary" icon={<Plus size={17} />} onClick={() => setQ({ edit: "new" })}>Add a branch</Button></div>
    <Panel pad={false}><Table rows={d.branches} onRow={(b: Any) => setQ({ edit: String(b.id) })} cols={[{ key: "name", label: "Branch" }, { key: "city", label: "City" }, ...(d.users ? [{ key: "people", label: "People", render: (b: Any) => d.users.filter((u: Any) => u.active && u.branch_id === b.id).length }] : []), { key: "active", label: "Status", render: (b: Any) => <Badge tone={b.active ? "good" : ""}>{b.active ? "Open" : "Closed"}</Badge> }]} empty={<Empty title="No branches yet">Add your first office.</Empty>} /></Panel>
    {open && <Branch key={edit} b={open} reload={reload} onClose={() => setQ({ edit: null })} />}</>;
}
function Branch({ b, reload, onClose }: { b: Any; reload: () => Promise<void>; onClose: () => void }) {
  const { save, error, busy } = useSave(reload), [f, set] = useForm<Any>(b);
  return <FormModal title={b.id ? b.name : "Add a branch"} onClose={onClose} label="Save branch" error={error} busy={busy} watch={f} onSave={async () => { if (await save("branch.save", f, `${f.name} saved`)) onClose(); }}>
    <Field label="Name"><input required minLength={2} maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field><Field label="City"><input maxLength={60} value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field><Check on={f.active} set={(active) => set({ active })} hint="Untick when the office closes. Its loads and people stay.">Open</Check></FormModal>;
}
