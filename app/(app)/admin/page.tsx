"use client";
import { useEffect } from "react";
import { Loaded, PageHead, Tabs, useApp, useQuery, useView, type Any } from "@/components/ui";
import { People } from "./people";
import { Personas } from "./personas";
import { Rules } from "./rules";
import { Cargo } from "./cargo";
import { Branches, Places } from "./places";
import { Settings } from "./settings";
import { Connections } from "./connections";

const PARTS: { key: string; label: string; need: string; sub: string; show: (p: { d: Any; reload: () => Promise<void> }) => React.ReactNode }[] = [
  { key: "people", label: "People", need: "admin.people", sub: "Who can sign in, and which personas each person has.", show: (p) => <People {...p} /> },
  { key: "personas", label: "Personas", need: "admin.people", sub: "A persona is a set of permissions that your company decides. A person can have one or more.", show: (p) => <Personas {...p} /> },
  { key: "rules", label: "Rules", need: "admin.rules", sub: "What LogiSense checks, what happens when a rule is broken, and who may make an exception.", show: (p) => <Rules {...p} /> },
  { key: "cargo", label: "Cargo types", need: "admin.setup", sub: "Anything your company moves: what to ask, which papers it needs and how it may travel.", show: (p) => <Cargo {...p} /> },
  { key: "places", label: "Places", need: "admin.setup", sub: "Ports, cities, airports, rail yards and border crossings used in routes.", show: (p) => <Places {...p} /> },
  { key: "branches", label: "Branches", need: "admin.setup", sub: "Your offices. People and loads belong to a branch.", show: (p) => <Branches {...p} /> },
  { key: "settings", label: "Money and company", need: "admin.setup", sub: "Company details, exchange rates, prices, tax, targets and optional features.", show: (p) => <Settings {...p} /> },
  { key: "connections", label: "Connections", need: "admin.connections", sub: "Outside services, and access keys for your other systems.", show: (p) => <Connections {...p} /> },
];
export default function Admin() {
  const { can } = useApp(), [q, setQ] = useQuery(), parts = PARTS.filter((p) => can(p.need)), part = parts.find((p) => p.key === q.get("part")) ?? parts[0], view = useView("admin");
  useEffect(() => { document.querySelector('.page > .tabs [aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }); }, [part?.key]);
  return <><PageHead title="Administration" sub={part?.sub} />
    {parts.length > 1 && <Tabs tabs={parts} value={part.key} onChange={(k) => setQ({ part: k, edit: null, from: null, q: null })} />}
    <Loaded view={view}>{(d: Any) => part && <div className="stack" key={part.key}>{part.show({ d, reload: view.reload })}</div>}</Loaded></>;
}
