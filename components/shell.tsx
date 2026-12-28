"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot, Building2, CalendarDays, ClipboardList, Clock, Coins, Gavel, Globe2, Handshake, Inbox, KeyRound, LogOut, Menu, MessageCircleQuestion, Moon, Package, Receipt, Search, Settings, Ship, Sun, Tag, Truck, Users } from "lucide-react";
import { AppProvider, useApp, type Any } from "./ui";
import type { User } from "@/lib/core";

interface Item { href: string; label: string; icon: typeof Inbox; need?: string[]; count?: string; hot?: boolean; feature?: string }
export const NAV: { group: string; items: Item[] }[] = [
  { group: "", items: [{ href: "/day", label: "My day", icon: CalendarDays, need: ["load.view", "inbox.view"] }, { href: "/company", label: "Company", icon: Building2, need: ["company.view"] }, { href: "/ask", label: "Ask", icon: MessageCircleQuestion, need: ["ai.ask"] }] },
  { group: "Enquiries", items: [{ href: "/inbox", label: "Inbox", icon: Inbox, need: ["inbox.view"], count: "inbox" }, { href: "/enquiries", label: "Enquiries", icon: ClipboardList, need: ["load.view"] }, { href: "/decisions", label: "Decisions", icon: Gavel, need: ["match.confirm", "match.settle", "price.approve_low", "plan.approve", "booking.override", "credit.change", "money.approve_bill"], count: "decisions" }] },
  { group: "Loads", items: [{ href: "/loads", label: "Load board", icon: Package, need: ["load.view", "load.view_all"] }, { href: "/monitor", label: "Monitoring", icon: Globe2, need: ["load.view", "load.view_all"], count: "alerts", hot: true }, { href: "/ships", label: "Ships and sharing", icon: Ship, need: ["plan.edit", "plan.approve", "load.view_all"] }] },
  { group: "Business", items: [{ href: "/money", label: "Money", icon: Coins, need: ["money.view"] }, { href: "/vendors", label: "Vendors", icon: Handshake, need: ["price.quote", "vendor.manage", "money.view"] }, { href: "/partners", label: "Partners", icon: Users, need: ["load.view", "partner.manage"] }, { href: "/rates", label: "Rate card", icon: Tag, need: ["rates.manage"] }, { href: "/fleet", label: "Own fleet", icon: Truck, need: ["fleet.manage"], feature: "fleet" }] },
  { group: "Company", items: [{ href: "/agents", label: "AI agents", icon: Bot }, { href: "/handover", label: "Shift handover", icon: Clock, need: ["handover.write"] }, { href: "/history", label: "History", icon: Receipt, need: ["history.view"] }, { href: "/admin", label: "Administration", icon: Settings, need: ["admin.people", "admin.rules", "admin.setup", "admin.connections"] }] },
];
export function Shell({ user, demo, memory, children }: { user: User; demo: boolean; memory: boolean; children: ReactNode }) { return <AppProvider user={user}><Frame demo={demo} memory={memory}>{children}</Frame></AppProvider>; }
function Frame({ demo, memory, children }: { demo: boolean; memory: boolean; children: ReactNode }) {
  const { user, can, counts, lists } = useApp(), path = usePathname(), [open, setOpen] = useState(false); useEffect(() => setOpen(false), [path]);
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => (!i.need || can(...i.need)) && (!i.feature || lists.features?.[i.feature])) })).filter((g) => g.items.length), all = groups.flatMap((g) => g.items), on = (h: string) => path === h || path.startsWith(h + "/");
  const quick = [`/${user.home}`, "/inbox", "/loads", "/monitor", "/company", "/money", "/decisions", "/agents", "/admin"].filter((h, i, a) => a.indexOf(h) === i).map((h) => all.find((x) => x.href === h)).filter((x): x is Item => !!x).slice(0, 4);
  const link = (i: Item) => <Link key={i.href} href={i.href} aria-current={on(i.href) ? "page" : undefined}><i.icon size={18} /><span>{i.label}</span>{i.count && counts[i.count] ? <span className={`n${i.hot ? " hot" : ""}`}>{counts[i.count]}</span> : null}</Link>;
  return <div className="shell">
    {open && <button className="veil" aria-label="Close the menu" onClick={() => setOpen(false)} />}
    <aside className="side" data-open={open}><Link href={`/${user.home}`} className="brand"><img src="/icon.svg" width={28} height={28} alt="" />LogiSense</Link><nav aria-label="Main">{groups.map((g) => <div key={g.group}>{g.group && <div className="group">{g.group}</div>}{g.items.map(link)}</div>)}</nav></aside>
    <div className="main">
      {demo && <div className="demo noprint"><span>Example company. All names and figures are made up.{memory ? " This web copy keeps changes only for a while, then starts again." : ""}</span></div>}
      <div className="topbar noprint"><button className="btn icon menubtn" aria-label="Open the menu" onClick={() => setOpen(true)}><Menu size={20} /></button><Find /><span className="grow" /><Me demo={demo} /></div>
      <main className="page">{children}</main>
    </div>
    <nav className="bottomnav noprint" aria-label="Quick links">{quick.map((i) => <Link key={i.href} href={i.href} aria-current={on(i.href) ? "page" : undefined}><i.icon size={20} /><span>{i.label}</span></Link>)}<button onClick={() => setOpen(true)}><Menu size={20} /><span>More</span></button></nav>
  </div>;
}
function useOutside(close: () => void) { const ref = useRef<HTMLDivElement>(null); useEffect(() => { const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; document.addEventListener("mousedown", f); document.addEventListener("keydown", k); return () => { document.removeEventListener("mousedown", f); document.removeEventListener("keydown", k); }; }, []); return ref; }
const KIND: Record<string, typeof Inbox> = { load: Package, vendor: Handshake, partner: Users, ship: Ship };
function Find() {
  const router = useRouter(), [t, setT] = useState(""), [hits, setHits] = useState<Any[] | null>(null), [on, setOn] = useState(0), input = useRef<HTMLInputElement>(null), ref = useOutside(() => setHits(null));
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/input|textarea|select/i.test((e.target as HTMLElement).tagName))) { e.preventDefault(); input.current?.focus(); } }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  useEffect(() => { if (t.trim().length < 2) { setHits(null); return; } let live = true; const x = setTimeout(() => fetch(`/api/view/search?q=${encodeURIComponent(t)}`).then((r) => r.json()).then((r) => { if (live) { setHits(Array.isArray(r) ? r : []); setOn(0); } }).catch(() => {}), 160); return () => { live = false; clearTimeout(x); }; }, [t]);
  const go = (h: Any) => { setHits(null); setT(""); router.push(h.href); };
  return <div className="find" ref={ref}><Search size={17} /><input ref={input} type="search" aria-label="Find a load, vendor, partner or ship" placeholder="Find a load, vendor, partner or ship" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (!hits?.length) return; if (e.key === "ArrowDown") { e.preventDefault(); setOn((i) => Math.min(hits.length - 1, i + 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setOn((i) => Math.max(0, i - 1)); } if (e.key === "Enter") go(hits[on]); }} />
    {hits && <div className="pop" style={{ left: 0, right: 0, top: "calc(100% + 6px)" }}>{hits.map((h, i) => { const I = KIND[h.kind] ?? Package; return <button key={`${h.kind}${h.id}`} className="item" data-on={i === on} onClick={() => go(h)}><I size={16} /><span className="grow cut"><b className="strong">{h.title}</b> <span className="muted">{h.sub}</span></span></button>; })}{!hits.length && <div className="empty small">Nothing found for “{t}”.</div>}</div>}</div>;
}
function Me({ demo }: { demo: boolean }) {
  const { user, lists, toast } = useApp(), [open, setOpen] = useState(false), ref = useOutside(() => setOpen(false)), [dark, setDark] = useState(false); useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const swap = () => { const t = dark ? "light" : "dark"; document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); setDark(!dark); };
  const as = async (id: number) => { const r = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ demo: id }) }); const b = await r.json(); if (r.ok) location.href = `/${b.home}`; else toast(b.error, true); };
  const seen = new Set<string>(), one = demo ? (lists.people as Any[]).filter((p) => p.personas && !seen.has(p.personas) && seen.add(p.personas)) : [];
  return <><button className="btn icon quiet" title={dark ? "Light theme" : "Dark theme"} aria-label={dark ? "Light theme" : "Dark theme"} onClick={swap}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
    <div ref={ref} style={{ position: "relative" }}><button className="btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}><span className="cut" style={{ maxWidth: 150 }}>{user.name.replace(" Example", "")}</span></button>
      {open && <div className="pop" style={{ right: 0, top: "calc(100% + 6px)", width: 290 }}><div style={{ padding: "8px 10px" }}><b className="strong">{user.name}</b><div className="small muted">{user.personas.join(", ")}{user.branch ? `, ${user.branch}` : ""}</div></div>
        {demo && <><div className="small faint" style={{ padding: "6px 10px 2px" }}>See the app as</div>{one.map((p) => <button key={p.id} className="item" data-on={p.id === user.id} onClick={() => as(p.id)}><span className="grow">{p.personas}</span><span className="small faint">{p.name.replace(" Example", "")}</span></button>)}<hr style={{ border: 0, borderTop: "1px solid var(--line)" }} /></>}
        <Link href="/password"><KeyRound size={16} />Change password</Link><button className="item" onClick={async () => { await fetch("/api/auth", { method: "DELETE" }); location.href = "/sign-in"; }}><LogOut size={16} />Sign out</button></div>}</div></>;
}
