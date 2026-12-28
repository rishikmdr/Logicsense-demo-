"use client";
/** Shared pieces for the load board and the load page. */
import { createContext, useContext, useState, type ReactNode } from "react";
import { quantityText } from "@/lib/words";
import { EVENT_TYPES } from "@/lib/catalog";
import { Button, Modal, MODE, type Any, type Tone } from "./ui";

/** Results: the command's answer when it worked, "approval" when it now waits for someone else, null when it did not happen. */
export type Run = (name: string, args?: Any, o?: { done?: string | ((r: Any) => string); reason?: string; quiet?: boolean }) => Promise<Any>;
export interface LoadPage { l: Any; me: number; run: Run; open: (kind: string, x?: Any) => void; go: (tab: string) => void; reload: () => Promise<unknown>; can: (...p: string[]) => boolean; seesCost: boolean; seesBills: boolean; done: boolean; batch: boolean; split: boolean }
export const LoadCtx = createContext<LoadPage | null>(null);
export const useLoad = () => useContext(LoadCtx)!;

export const OPEN_STAGES = ["enquiry", "quoted", "booked", "planned", "moving", "delivered", "invoiced"];
export const FINISHED = ["closed", "lost", "cancelled"];
/** Is this load at least this far along? */
export const reached = (stage: string, at: string) => OPEN_STAGES.concat("closed").indexOf(stage) >= OPEN_STAGES.indexOf(at);
export const quantity = (l: Any) => quantityText(l);
export const EVENT: Record<string, string> = Object.fromEntries(EVENT_TYPES);
export const BAD_EVENT = ["customs_hold", "port_wait", "border_wait", "breakdown", "damage", "delay"];
export const LEG: Record<string, [string, Tone]> = { planned: ["Not started", ""], released: ["Released", "info"], moving: ["Moving", "good"], held: ["Held", "bad"], done: ["Finished", "good"], cancelled: ["Removed", ""] };
export const SPEAK: Record<string, string> = { email: "Email", whatsapp: "WhatsApp", phone: "Phone", file: "File", form: "Web form", sms: "SMS", other: "Other" };
/** What really happened to an outgoing message. */
export const SENT: Record<string, string> = { sent: "Sent", delivered: "Delivered", sending: "Being sent", waiting: "Waiting to be sent", failed: "Could not be sent", example: "Example company, so not really sent", "not connected": "Not sent, because this channel is not connected yet", "no address": "Not sent, because there is no address", "not checked": "Held back by the QA agent" };
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"];
export const missingOf = (l: Any): string[] => [!l.cargo_type_id && "cargo type", !l.origin_id && "start", !l.dest_id && "destination", !l.ready_on && "ready date"].filter(Boolean) as string[];
/** Short place name: "Mumbai (Nhava Sheva)" reads as "Mumbai" where space is tight. */
export const short = (s?: string | null) => (s ?? "").replace(/ \(.*\)/, "");
export const where = (g: Any, stage: string) => !g ? (stage === "delivered" || stage === "invoiced" || stage === "closed" ? "Delivered" : "Not moving yet") : g.status === "planned" ? `Leg ${g.seq} of ${g.of} not started` : `${MODE[g.mode] ?? g.mode}, leg ${g.seq} of ${g.of}, to ${short(g.to)}`;
export const latest = (l: Any) => l.quotes.find((q: Any) => ["ready", "sent", "accepted"].includes(q.status)) ?? null;
export const day0 = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
/** Date and time boxes always mean Indian time, whatever clock the computer uses. */
export const toBox = (v: Any) => (v ? new Date(v).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(" ", "T") : "");
export const fromBox = (v: string) => (v ? `${v}:00+05:30` : "");
export const mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** The open vendors on this load, latest enquiry each. */
export function vendorsOf(l: Any): Any[] { const m = new Map<number, Any>(); for (const e of l.enquiries) if (e.vendor_id && !["withdrawn", "lost"].includes(e.status)) m.set(e.vendor_id, e); return [...m.values()]; }

/** Everything that would stop, or need approval for, a leg leaving. The server checks again. */
/** The leg that came back and has not been sent again yet. The cargo is where that leg started. */
export function cameBack(l: Any, loadId: number = l.id): Any | null {
  const own = l.legs.filter((g: Any) => g.load_id === loadId);
  return own.findLast((g: Any, i: number) => g.outcome === "returned" && own[i + 1]?.from_id !== g.from_id) ?? null;
}
export function releaseBlocks(l: Any, g: Any | null, partner?: Any): { stop: string[]; ask: string[] } {
  const stop: string[] = [], ask: string[] = [], out = (d: Any) => d.expires_on && d.expires_on < day0(), bad = (legal: boolean) => l.docs.filter((d: Any) => d.phase === "dispatch" && d.legal === legal && (d.status !== "verified" || out(d))).map((d: Any) => d.kind + (out(d) ? " (expired)" : d.status === "received" ? " (not verified)" : d.status === "rejected" ? " (rejected)" : " (missing)"));
  const legal = bad(true), own = bad(false), checks = l.checks.filter((k: Any) => k.phase === "dispatch" && !k.done).map((k: Any) => k.name.toLowerCase());
  if (legal.length) stop.push(`Legal papers: ${legal.join(", ")}.`); if (own.length) ask.push(`Company papers: ${own.join(", ")}.`); if (checks.length) ask.push(`Checks not done: ${checks.join(", ")}.`);
  if (g) {
    if (!g.partner_id) stop.push("No partner has been chosen for this leg."); const before = l.legs.find((x: Any) => x.load_id === g.load_id && x.seq < g.seq && x.status !== "done"); if (before) stop.push(`Leg ${before.seq} is not finished yet.`); const back = cameBack(l, g.load_id); if (back && back.seq < g.seq) stop.push(`The cargo came back to ${short(back.from)}. Add a leg from there first.`);
    if (partner) { stop.push(...(partner.problems?.stop ?? [])); ask.push(...(partner.problems?.checks ?? [])); }
    if (l.allocations.some((a: Any) => a.leg_id === g.id && a.status === "proposed")) stop.push("The shared space has not been approved yet.");
  }
  const b = l.booking; if (b?.payment_basis === "advance" && l.invoices.length) { const paid = l.invoices.filter((i: Any) => i.kind === "advance" && i.status !== "cancelled").reduce((n: number, i: Any) => n + i.paid, 0); if (paid < b.advance_required) ask.push("The advance has not been received."); }
  return { stop, ask };
}

/** A window with a form. It stays open, with everything typed, when the action does not go through. */
export function Form({ title, action, submit, onClose, children, ready = true, wide, danger }: { title: ReactNode; action: string; submit: () => Promise<Any>; onClose: () => void; children: ReactNode; ready?: boolean; wide?: boolean; danger?: boolean }) {
  return <Modal title={title} onClose={onClose} wide={wide} footer={<><button className="btn" onClick={onClose}>Cancel</button><Button kind={danger ? "danger" : "primary"} disabled={!ready} onClick={async () => { if (await submit()) onClose(); }}>{action}</Button></>}>{children}</Modal>;
}
export function useFields<T extends Record<string, Any>>(start: T): [T, (change: Partial<T>) => void] { const [v, set] = useState<T>(start); return [v, (c) => set((o: T) => ({ ...o, ...c }))]; }
export const Tick = ({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: ReactNode }) => <label className="check"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>;
export const lines = (s: string) => s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
