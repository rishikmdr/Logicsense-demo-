import type { ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser, demoMode } from "@/lib/auth";
import { Problem } from "@/lib/core";
import type { Row } from "@/lib/db";
import { read } from "@/lib/work";
import { PrintButton } from "./print-button";

export const day = (v: string | Date) => new Date(typeof v === "string" && v.length === 10 ? `${v}T06:30:00Z` : v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
export const amount = (n: number, currency = "INR") => { const t = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n)); return `${n < 0 ? "−" : ""}${currency === "INR" ? "₹" : `${currency} `}${t}`; };
/** Reads the paper through the same view, with the same permissions, as the rest of the app. */
export async function paper(view: string, params: Record<string, string>, path: string): Promise<{ d: Row } | { error: string }> {
  await headers(); const u = await currentUser(); if (!u) redirect(`/sign-in?back=${encodeURIComponent(path)}`); if (u.must_change_password) redirect("/password");
  try { return { d: (await read(view, u, params)) as Row }; } catch (e) { if (e instanceof Problem) return { error: e.message }; throw e; }
}
export const Missing = ({ text }: { text: string }) => <main className="sheet-page"><div className="sheet-bar"><div className="note bad"><div className="grow">{text}</div></div><Link className="btn" href="/">Back to LogiSense</Link></div></main>;
export function Sheet({ company, back, kind, title, stamp, children }: { company: Row; back: string; kind: string; title: string; stamp?: string; children: ReactNode }) {
  return <main className="sheet-page"><title>{`${title} · ${company.name}`}</title><div className="sheet-bar noprint"><Link className="btn" href={back}>Back to LogiSense</Link><PrintButton label={`Print ${kind.toLowerCase()}`} /></div>
    <article className="sheet">{demoMode() && <p className="example">Example. This is not a real {kind.toLowerCase()}. All names and figures are made up.</p>}
      <header className="row top between" style={{ flexWrap: "wrap", gap: 20 }}><div><h2 style={{ fontSize: 20 }}>{company.name}</h2>{company.address && <p className="muted pre">{company.address}</p>}{company.tax_id && <p className="muted">Tax number: {company.tax_id}</p>}</div><div><h1>{kind}</h1><p className="strong">{title}</p>{stamp && <p className="strong">{stamp}</p>}</div></header>
      {children}</article></main>;
}
export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="facts">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
