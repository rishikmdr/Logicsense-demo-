"use client";
/** Pieces shared by Monitoring, Ships and Partners. */
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { ago, Button, dateTime, Field, Modal, type Any, type Tone } from "@/components/ui";
import { isLate } from "@/lib/words";

/** Keeps the chosen item and filters in the address without asking the server for the page again, so a choice shows at once. */
export function useAddress(): [URLSearchParams, (change: Record<string, string | null>) => void] {
  const path = usePathname(), q = useSearchParams();
  return [q as unknown as URLSearchParams, useCallback((change) => { const n = new URLSearchParams(location.search); for (const [k, v] of Object.entries(change)) if (v == null || v === "") n.delete(k); else n.set(k, v); history.replaceState(null, "", `${path}${n.size ? `?${n}` : ""}`); }, [path])];
}
export const EVENT: Record<string, string> = { picked_up: "Picked up", departed: "Departed", position: "On the way", arrived: "Arrived", customs_hold: "Held at customs", customs_cleared: "Cleared customs", port_wait: "Waiting at port", border_wait: "Waiting at border", breakdown: "Broken down", condition: "Cargo condition", damage: "Damage reported", delay: "Delay reported", note: "Note", delivered: "Delivered" };
export const span = (h: number) => (h < 1 ? "under an hour" : h < 48 ? `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"}` : `${Math.round(h / 24)} days`);
export const hoursTo = (v: Any) => (+new Date(v) - Date.now()) / 36e5;
export const short = (place: string) => place.replace(/ \(.*/, "");

export interface Health { shape: "circle" | "diamond" | "square"; tone: Tone; flag: string; late: boolean; stuck: boolean; quiet: boolean; hot: boolean; order: number; all: { tone: Tone; text: string }[] }
/** What is wrong with a moving leg, in the order a person should care: cargo in danger, stuck, late, silent. */
export function health(g: Any): Health {
  const all: Health["all"] = [], t = g.temperature, hot = t != null && g.temp_min != null && (t < g.temp_min || t > g.temp_max), waits = ["customs_hold", "port_wait", "border_wait", "breakdown", "damage"], stuck = g.status === "held" || waits.includes(g.last_type), over = g.eta ? -hoursTo(g.eta) : 0, late = isLate(g), quiet = g.quiet_hours > g.update_every_hours;
  if (hot) all.push({ tone: "bad", text: `${t}°C, too ${t > g.temp_max ? "warm" : "cold"}` });
  if (stuck) all.push({ tone: g.last_type === "damage" ? "bad" : "serious", text: waits.includes(g.last_type) ? EVENT[g.last_type] : "Held" });
  if (late) all.push({ tone: over > 1 || g.late_hours > 24 ? "serious" : "warn", text: over > 1 ? "Should have arrived" : `${span(g.late_hours)} late` });
  if (quiet) all.push({ tone: "warn", text: `No news for ${span(g.quiet_hours)}` });
  return { shape: hot || stuck ? "square" : late ? "diamond" : "circle", tone: all[0]?.tone ?? "good", flag: all[0]?.text ?? "", late, stuck: stuck || hot, quiet, hot, order: hot ? 0 : stuck ? 1 : late ? 2 : quiet ? 3 : 4, all };
}

/** Date and time boxes always mean Indian time, like every time shown in the app. */
export const toBox = (v: Any) => (v ? new Date(+new Date(v) + 5.5 * 36e5).toISOString().slice(0, 16) : "");
export const fromBox = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : null);

/** A window with one text box. It stays open, with the words kept, until the action has really happened. */
export function Say({ title, text, label, value = "", confirm, danger, min = 3, extra, onClose, onSay }: { title: string; text?: ReactNode; label: string; value?: string; confirm: string; danger?: boolean; min?: number; extra?: ReactNode; onClose: () => void; onSay: (v: string) => Promise<unknown> }) {
  const [v, setV] = useState(value);
  return <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind={danger ? "danger" : "primary"} disabled={v.trim().length < min} onClick={async () => { if (await onSay(v.trim())) onClose(); }}>{confirm}</Button></>}>{text && <div className="muted">{text}</div>}<Field label={label}><textarea autoFocus rows={5} value={v} onChange={(e) => setV(e.target.value)} /></Field>{extra}</Modal>;
}
/** How full something is. Taken by others, by us, and free are told apart by pattern and words as well as colour. */
export function SpaceBar({ label, cap, others, ours, unit, small }: { label: string; cap: number; others: number; ours: number; unit: string; small?: boolean }) {
  const free = Math.max(0, cap - others - ours), n = (x: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(x), p = (x: number) => `${(100 * x) / (cap || 1)}%`;
  return <div className="space" role="img" aria-label={`${label}: ${n(free)} ${unit} free of ${n(cap)}. ${n(ours)} ${unit} ours, ${n(others)} ${unit} taken by others.`}><div className="row between small"><span className="muted">{label}</span><span><b className="strong">{n(free)} {unit} free</b>{!small && <span className="muted"> of {n(cap)}</span>}</span></div><div className="track"><i className="others" style={{ width: p(others) }} /><i className="ours" style={{ width: p(ours) }} /></div></div>;
}
export const When = ({ at }: { at: Any }) => <span title={dateTime(at)}>{ago(at)}</span>;
