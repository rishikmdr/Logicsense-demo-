"use client";
/** World map that works offline. Drag to move, pinch or hold Ctrl and scroll to zoom, or use the buttons and arrow keys.
 *  Trucks, trains, ships and planes each have their own picture. Late is a diamond, stuck is a square, trouble is filled in, and the words are written beside it, so colour is never the only sign.
 *  Land is painted on a canvas and only the countries in view are drawn; markers that would overlap are grouped, so hundreds stay quick. */
import { geoMercator, geoPath } from "d3-geo";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from "react";
import { Expand, Maximize2, Minus, Plus, X } from "lucide-react";
import type { Tone } from "./ui";

export interface Marker { id: string; at: [number, number]; mode: string; label: string; sub?: string; tone?: Tone; path?: [number, number][]; share?: number; /** Worked out from the timetable, not reported. A reported place carries a small dot (estimated is exactly false). */ estimated?: boolean; faint?: boolean; /** circle: as planned, diamond: late, square: stuck */ shape?: "circle" | "diamond" | "square"; /** A few words written under the marker, such as "2 days late" */ flag?: string }
export interface Place { name: string; at: [number, number]; tone?: Tone; /** Always show the name */ top?: boolean }
const COLOR: Record<string, string> = { good: "var(--dot-good)", warn: "var(--dot-warn)", serious: "var(--dot-serious)", bad: "var(--dot-bad)", info: "var(--dot-info)", "": "var(--accent)" };
const PICTURE: Record<string, string> = { sea: "M-7,1H7L4.6,6H-4.6ZM-3.5,-1V-6H2V-1", road: "M-7,-4H2V4H-7ZM3,-1.5H5.5L7.5,1V4H3Z", rail: "M-5,-7H5V4H-5ZM-3.2,-4.8V-1H3.2V-4.8ZM-6,6L-3,4M6,6L3,4", air: "M0,-8L2,-2L8,2V4L2,2V5L4,7V8L0,7L-4,8V7L-2,5V2L-8,4V2L-2,-2Z", pipeline: "M-7,-3H7V3H-7Z" };
const EDGE = { circle: "M-11.5,0A11.5,11.5 0 1 1 11.5,0A11.5,11.5 0 1 1 -11.5,0Z", diamond: "M0,-15.5L15.5,0L0,15.5L-15.5,0Z", square: "M-11.5,-11.5H11.5V11.5H-11.5Z" };
const HOT = ["bad", "serious", "warn"], ON: Record<string, string> = { bad: "#fff", serious: "#17211f", warn: "#17211f" };
const WORST = ["bad", "serious", "warn", "info", "good", ""];
function Pin({ mode, shape = "circle", tone = "", estimated }: { mode: string; shape?: Marker["shape"]; tone?: Tone; estimated?: boolean }) {
  const hot = HOT.includes(tone);
  return <><path d={EDGE[shape]} fill={hot ? COLOR[tone] : "var(--panel)"} stroke={hot ? "var(--panel)" : COLOR[tone]} strokeWidth={hot ? 1.5 : 2.4} strokeLinejoin="round" /><path d={PICTURE[mode] ?? PICTURE.road} fill={hot ? ON[tone] : "var(--ink)"} fillRule="evenodd" transform={shape === "diamond" ? "scale(.88)" : undefined} />{estimated === false && <circle cx={10} cy={10} r={4} fill="var(--accent)" stroke="var(--panel)" strokeWidth={1.6} />}</>;
}
/** The same picture as on the map, for lists and legends. */
export function MarkerIcon({ size = 30, ...p }: { mode: string; shape?: Marker["shape"]; tone?: Tone; estimated?: boolean; size?: number }) { return <svg width={size} height={size} viewBox="-17 -17 34 34" aria-hidden="true" style={{ flex: "none", display: "block" }}><Pin {...p} /></svg>; }

/* Everything is projected once onto a 1000 by 1000 square. Moving and zooming only change which part is shown. */
const SIDE = 1000, project = geoMercator().scale(SIDE / (2 * Math.PI)).translate([SIDE / 2, SIDE / 2]);
type XY = [number, number];
const spot = (p: [number, number]) => project([p[1], p[0]]) as XY;
interface Country { path: Path2D; box: [number, number, number, number]; name: string; mid: XY; wide: number }
const shapes: Record<string, Promise<Country[]>> = {};
/** Borders are Natural Earth's map as India draws it, so Jammu, Kashmir, Ladakh and Arunachal Pradesh are inside India. */
const load = (detail: "110m" | "50m") => (shapes[detail] ??= Promise.all([detail === "110m" ? import("@/lib/map/world-small.json") : import("@/lib/map/world.json"), import("topojson-client")]).then(([w, t]) => {
  const x = (w as any).default ?? w, p = geoPath(project), all = (t.feature(x, x.objects.countries) as any).features.filter((f: any) => f.properties.name !== "Antarctica") as any[];
  return all.map((f) => {
    const [[a, b], [c, d]] = p.bounds(f), parts = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map((k: any) => ({ type: "Polygon", coordinates: k })) : [f.geometry], main = parts.reduce((m: any, k: any) => (p.area(k) > p.area(m) ? k : m)), [[e], [g]] = p.bounds(main);
    return { path: new Path2D(p(f) ?? ""), box: [a, b, c, d], name: f.properties.name, mid: p.centroid(main) as XY, wide: g - e } as Country;
  });
}).catch((e) => { delete shapes[detail]; throw e; }));
/** One line, broken where it crosses the edge of the map in the Pacific. */
const trace = (l: XY[]) => l.map((p, i) => `${i && Math.abs(p[0] - l[i - 1][0]) < SIDE / 2 ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");
/** Cut a route at the marker: the part behind it and the part ahead. */
function cut(l: XY[], at: XY): [XY[], XY[]] {
  let best = Infinity, k = 0; for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay, t = Math.max(0, Math.min(1, ((at[0] - ax) * dx + (at[1] - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + dx * t - at[0], ay + dy * t - at[1]); if (d < best - 1e-9) { best = d; k = i; } }
  return [[...l.slice(0, k), at], [at, ...l.slice(k)]];
}
const INDIA: XY[] = [spot([35.5, 68]), spot([7, 97.5])], WORLD: XY[] = [spot([72, -168]), spot([-52, 178])], MAX = 80;
const plain = (name: string) => name.replace(/ \(.*/, "");
interface Group { key: string; xy: XY; of: (Marker & { xy: XY })[] }

export function WorldMap({ markers, places = [], selected, onSelect, height = 480, fit, routes = true, quick = true }: { markers: Marker[]; places?: Place[]; selected?: string | null; onSelect?: (id: string | null) => void; height?: number | string; /** Changes when the map should frame the markers again. */ fit?: string; /** Draw every route thinly, not only the chosen one. */ routes?: boolean; /** Show the India and World buttons. */ quick?: boolean }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [land, setLand] = useState<Country[]>([]), [view, setView] = useState({ x: 640, y: 440, k: 2 }), [hover, setHover] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null), [big, setBig] = useState(false), [touch, setTouch] = useState(false), [hint, setHint] = useState(false), [theme, setTheme] = useState(0), [grab, setGrab] = useState(false);
  const fingers = useRef(new Map<number, XY>()), start = useRef({ moved: false }), sized = size.w > 0;
  useEffect(() => {
    let live = true; setTouch(matchMedia("(pointer: coarse)").matches);
    load("110m").then((l) => { if (live) setLand((o) => (o.length ? o : l)); }).catch(() => {}).then(() => load("50m")).then((l) => { if (live) setLand(l); }).catch(() => {});
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); o.observe(box.current!);
    const t = new MutationObserver(() => setTheme((n) => n + 1)); t.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { live = false; o.disconnect(); t.disconnect(); };
  }, []);
  const least = Math.max(0.2, size.w / SIDE), hold = useCallback((v: { x: number; y: number; k: number }) => { const k = Math.min(MAX, Math.max(least, v.k)), hw = size.w / 2 / k, hh = size.h / 2 / k, top = 40, end = 800; return { k, x: hw * 2 >= SIDE ? SIDE / 2 : Math.min(SIDE - hw, Math.max(hw, v.x)), y: hh * 2 >= end - top ? (end + top) / 2 : Math.min(end - hh, Math.max(top + hh, v.y)) }; }, [least, size.w, size.h]);
  const frame = useCallback((pts: XY[], fill = size.w < 520 ? 0.64 : 0.78, least = 12) => { if (!pts.length || !size.w) return; const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); setOpen(null); const k = fill * Math.min(size.w / Math.max(least, x1 - x0), size.h / Math.max(least, y1 - y0)); /* on a phone the buttons cover the right edge */ setView(hold({ x: (x0 + x1) / 2 + (size.w < 520 ? 24 / k : 0), y: (y0 + y1) / 2, k })); }, [size.w, size.h, hold]);
  const all = useMemo(() => markers.map((m) => ({ ...m, xy: spot(m.at), line: m.path?.map(spot) })), [markers]), one = all.find((m) => m.id === selected);
  const everything = () => frame(all.length ? all.map((m) => m.xy) : INDIA);
  useEffect(() => { if (sized) { if (one) frame(one.line ?? [one.xy]); else everything(); } /* only when asked */ }, [fit, sized, markers.length > 0]);
  const before = useRef<string | null | undefined>(undefined);
  useEffect(() => { if (!sized || before.current === (selected ?? null)) return; before.current = selected ?? null; if (one) frame(one.line ? [...one.line, one.xy] : [one.xy, [one.xy[0] + 8, one.xy[1]], [one.xy[0] - 8, one.xy[1]]]); }, [selected, sized, !!one]);
  useEffect(() => { if (sized) setView(hold); }, [hold, sized]);
  const zoom = useCallback((f: number, cx = size.w / 2, cy = size.h / 2, dx = 0, dy = 0) => { setOpen(null); setView((v) => { const k = Math.min(MAX, Math.max(least, v.k * f)), wx = v.x + (cx - size.w / 2) / v.k, wy = v.y + (cy - size.h / 2) / v.k; return hold({ k, x: wx - (cx + dx - size.w / 2) / k, y: wy - (cy + dy - size.h / 2) / k }); }); }, [size.w, size.h, least, hold]);
  /* Wheel and pinch need listeners that may stop the page from scrolling or zooming itself. */
  useEffect(() => {
    const el = box.current!; let off: ReturnType<typeof setTimeout>;
    const wheel = (e: WheelEvent) => { if ((e.target as Element).closest(".pop")) return; if (!e.ctrlKey && !e.metaKey && !big) { setHint(true); clearTimeout(off); off = setTimeout(() => setHint(false), 1400); return; } e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004), e.clientX - r.left, e.clientY - r.top); };
    const two = (e: TouchEvent) => { if (e.touches.length > 1 || (big && !(e.target as Element).closest(".pop"))) e.preventDefault(); };
    el.addEventListener("wheel", wheel, { passive: false }); el.addEventListener("touchmove", two, { passive: false }); return () => { clearTimeout(off); el.removeEventListener("wheel", wheel); el.removeEventListener("touchmove", two); };
  }, [zoom, big]);
  useEffect(() => { if (!big && !open) return; const f = (e: KeyboardEvent) => { if (e.key === "Escape") { if (open) setOpen(null); else setBig(false); } }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [big, open]);
  useEffect(() => { if (!big) return; const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, [big]);

  /* Which markers are drawn on their own, which are grouped, and which words fit. This depends on the zoom only, so dragging costs nothing. */
  const { groups, words, names, taken } = useMemo(() => {
    const k = view.k, near = (touch ? 38 : 29) / k, rank = (m: Marker) => WORST.indexOf(m.tone ?? "") + (m.faint ? 10 : 0), groups: Group[] = [];
    for (const m of [...all].sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1))) { if (m.id === selected) continue; const g = groups.find((g) => Math.abs(g.xy[0] - m.xy[0]) < near && Math.abs(g.xy[1] - m.xy[1]) < near); if (g) g.of.push(m); else groups.push({ key: m.id, xy: m.xy, of: [m] }); }
    const taken: [number, number, number, number][] = [], free = (x: number, y: number, w: number, h: number, force = false) => { const r: [number, number, number, number] = [x, y, x + w, y + h]; if (!force && taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) return false; taken.push(r); return true; };
    const words = new Map<string, string>(), names: (Place & { xy: XY; side: number })[] = [], len = (t: string) => t.length * 6.5 + 8;
    if (one) { free(one.xy[0] * k - 19, one.xy[1] * k - 19, 38, 38, true); const t = one.flag ? `${one.label}, ${one.flag}` : one.label; free(one.xy[0] * k - len(t) / 2, one.xy[1] * k + 19, len(t), 16, true); words.set(one.id, t); }
    for (const g of groups) free(g.xy[0] * k - 14, g.xy[1] * k - 14, 28, 28, true);
    const pin = places.map((p) => ({ ...p, xy: spot(p.at) })), put = (p: Place & { xy: XY }) => { const w = len(plain(p.name)), x = p.xy[0] * k, y = p.xy[1] * k, side = [[x - 5, y - 8, w + 12], [x - w - 7, y - 8, w + 12], [x - w / 2, y - 21, w], [x - w / 2, y + 5, w]].findIndex(([a, b, c]) => free(a, b, c, 16)); if (side >= 0) names.push({ ...p, side }); };
    pin.filter((p) => p.top).forEach(put);
    for (const g of groups) { const bad = g.of.filter((m) => m.flag && !m.faint), t = g.of.length === 1 ? g.of[0].flag : bad.length ? `${bad.length} in trouble` : ""; if (t && free(g.xy[0] * k - len(t) / 2, g.xy[1] * k + 16, len(t), 15)) words.set(g.key, t); }
    if (k > 1.6) pin.filter((p) => !p.top).forEach(put);
    return { groups, words, names, taken };
  }, [all, one, selected, view.k, places, touch]);
  /* Land, borders and country names. */
  useLayoutEffect(() => {
    const c = canvas.current, g = c?.getContext("2d"); if (!c || !g || !size.w) return;
    const d = Math.min(2, devicePixelRatio || 1), W = Math.round(size.w * d), H = Math.round(size.h * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const css = getComputedStyle(document.documentElement), { x, y, k } = view, ox = size.w / 2 - x * k, oy = size.h / 2 - y * k, x0 = -ox / k, y0 = -oy / k, x1 = x0 + size.w / k, y1 = y0 + size.h / k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(k * d, 0, 0, k * d, ox * d, oy * d); g.fillStyle = css.getPropertyValue("--land"); g.strokeStyle = css.getPropertyValue("--land-line"); g.lineWidth = 0.9 / k; g.lineJoin = "round";
    const seen = land.filter((f) => f.box[0] <= x1 && f.box[2] >= x0 && f.box[1] <= y1 && f.box[3] >= y0); for (const f of seen) g.fill(f.path); for (const f of seen) g.stroke(f.path);
    g.setTransform(d, 0, 0, d, 0, 0); g.font = `500 12px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = "center"; g.fillStyle = css.getPropertyValue("--ink-3"); g.globalAlpha = 0.85;
    const busy = (cx: number, cy: number, w: number) => taken.some((t) => (cx - w / 2) < t[2] + ox && (cx + w / 2) > t[0] + ox && cy - 9 < t[3] + oy && cy + 9 > t[1] + oy);
    for (const f of seen) if (f.name && f.wide * k > f.name.length * 6.6 + 14 && !busy(f.mid[0] * k + ox, f.mid[1] * k + oy, f.name.length * 6.6)) g.fillText(f.name, f.mid[0] * k + ox, f.mid[1] * k + oy + 4); g.globalAlpha = 1;
  }, [land, view, size, theme, taken]);

  const tap = (g: Group) => {
    if (g.of.length === 1) return onSelect?.(g.of[0].id);
    const xs = g.of.map((m) => m.xy[0]), ys = g.of.map((m) => m.xy[1]), wide = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), k = 0.7 * Math.min(size.w, size.h) / Math.max(wide, 0.01);
    if (wide * MAX < 40 || k < view.k * 1.3) setOpen(g.key); else frame(g.of.map((m) => m.xy), 0.7, 1);
  };
  const kids = groups.find((g) => g.key === open && g.of.length > 1), ox = size.w / 2 - view.x * view.k, oy = size.h / 2 - view.y * view.k, tip = hover ? all.find((m) => m.id === hover) : null, hit = touch ? 21 : 17;
  const ink = { fontSize: 12, fontWeight: 600, fill: "var(--ink)", paintOrder: "stroke", stroke: "var(--panel)", strokeWidth: 3.5, strokeLinejoin: "round" } as const;
  const drawn = useMemo(() => { const k = view.k; return <>
    {names.map((p) => <g key={p.name} transform={`translate(${p.xy[0] * k},${p.xy[1] * k})`} aria-hidden="true"><circle r={3} fill="var(--panel)" stroke={p.tone ? COLOR[p.tone] : "var(--ink-3)"} strokeWidth={1.8} /><text x={[7, -7, 0, 0][p.side]} y={[4, 4, -8, 17][p.side]} textAnchor={(["start", "end", "middle", "middle"] as const)[p.side]} style={{ ...ink, fontWeight: p.top ? 600 : 450, fill: p.top ? "var(--ink)" : "var(--ink-2)" }}>{plain(p.name)}</text></g>)}
    {[...groups].reverse().map((g) => { const m = g.of[0], many = g.of.length > 1, tone = WORST.find((t) => g.of.some((x) => (x.tone ?? "") === t)) ?? "", faint = g.of.every((x) => x.faint); const word = words.get(g.key);
      return <g key={g.key} data-m="" transform={`translate(${g.xy[0] * k},${g.xy[1] * k})`} style={{ cursor: "pointer" }} opacity={faint ? 0.85 : 1} tabIndex={0} role="button" aria-label={many ? `${g.of.length} together here${g.of.some((x) => x.flag && !x.faint) ? ", some in trouble" : ""}. Open to see them.` : `${m.label}. ${m.flag ? `${m.flag}. ` : ""}${m.sub ?? ""}`} onPointerEnter={(e) => { if (e.pointerType === "mouse" && !many) setHover(m.id); }} onPointerLeave={() => setHover(null)} onFocus={(e) => { if (!many && e.currentTarget.matches(":focus-visible")) setHover(m.id); }} onBlur={() => setHover(null)} onClick={() => tap(g)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(g); } }}>
        <circle r={hit} fill="transparent" />{many ? <><circle r={18.5} fill={COLOR[tone]} fillOpacity={0.28} /><circle r={14.5} fill={HOT.includes(tone) ? COLOR[tone] : "var(--panel)"} stroke={HOT.includes(tone) ? "var(--panel)" : COLOR[tone]} strokeWidth={HOT.includes(tone) ? 1.5 : 2.6} /><text y={4.5} textAnchor="middle" style={{ fontSize: 13, fontWeight: 650, fill: ON[tone] ?? "var(--ink)" }}>{g.of.length}</text></> : <Pin mode={m.mode} shape={m.shape} tone={m.tone} estimated={m.estimated} />}
        {word && <text y={many ? 31 : 28} textAnchor="middle" style={ink}>{word}</text>}</g>; })}
    {one && <g data-m="" transform={`translate(${one.xy[0] * k},${one.xy[1] * k})`} role="img" aria-label={`Chosen: ${one.label}`}><circle r={19.5} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={2.5} /><Pin mode={one.mode} shape={one.shape} tone={one.tone} estimated={one.estimated} /><text y={33} textAnchor="middle" style={ink}>{words.get(one.id)}</text></g>}</>; }, [groups, names, words, one, view.k, hit, onSelect, size.w, size.h]);
  const lines = useMemo(() => <>{all.filter((m) => m.line && m.id !== selected && ((routes && !m.faint) || m.id === hover)).map((m) => <path key={m.id} d={trace(m.line!)} vectorEffect="non-scaling-stroke" stroke={m.id === hover ? COLOR[m.tone ?? ""] : m.flag ? COLOR[m.tone ?? ""] : "var(--ink-3)"} strokeOpacity={m.id === hover ? 1 : m.flag ? 0.55 : 0.3} strokeWidth={m.id === hover ? 2.2 : 1.3} />)}
    {one?.line && (() => { const [done, left] = cut(one.line, one.xy); return <><path d={trace(left)} vectorEffect="non-scaling-stroke" stroke="var(--accent)" strokeWidth={2.4} strokeDasharray="2 6" /><path d={trace(done)} vectorEffect="non-scaling-stroke" stroke="var(--accent)" strokeWidth={3.2} /></>; })()}</>, [all, one, selected, hover, routes]);

  const where = (e: { clientX: number; clientY: number }): XY => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e: RPointer) => { if (e.button > 0 || (e.target as Element).closest("button,.pop,.mapcard")) return; if (fingers.current.size === 0) start.current = { moved: false }; fingers.current.set(e.pointerId, where(e)); };
  const move = (e: RPointer) => {
    const was = fingers.current.get(e.pointerId); if (!was) return; const now = where(e), [a, b] = [...fingers.current.entries()].filter(([k]) => k !== e.pointerId).map(([, v]) => v).concat([was]);
    if (fingers.current.size === 1) { const dx = now[0] - was[0], dy = now[1] - was[1]; if (!start.current.moved && Math.hypot(dx, dy) < 5) return; if (!start.current.moved) { start.current.moved = true; setGrab(true); setHover(null); setOpen(null); if (e.pointerType === "mouse") box.current!.setPointerCapture(e.pointerId); } setView((v) => hold({ ...v, x: v.x - dx / v.k, y: v.y - (e.pointerType === "touch" && !big ? 0 : dy) / v.k })); }
    else if (b) { start.current.moved = true; const d0 = Math.hypot(was[0] - a[0], was[1] - a[1]) || 1, d1 = Math.hypot(now[0] - a[0], now[1] - a[1]) || 1, m0: XY = [(was[0] + a[0]) / 2, (was[1] + a[1]) / 2], m1: XY = [(now[0] + a[0]) / 2, (now[1] + a[1]) / 2]; zoom(d1 / d0, m0[0], m0[1], m1[0] - m0[0], m1[1] - m0[1]); }
    fingers.current.set(e.pointerId, now);
  };
  const up = (e: RPointer) => { if (!fingers.current.delete(e.pointerId) || fingers.current.size) return; setGrab(false); if (!start.current.moved && e.type === "pointerup" && !(e.target as Element).closest("[data-m]")) { setOpen(null); onSelect?.(null); } };
  const keys = (e: React.KeyboardEvent) => { if (e.target !== e.currentTarget) return; const s = 70 / view.k, go: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }; if (go[e.key]) { e.preventDefault(); setView((v) => hold({ ...v, x: v.x + go[e.key][0], y: v.y + go[e.key][1] })); } else if (e.key === "+" || e.key === "=") zoom(1.5); else if (e.key === "-") zoom(1 / 1.5); };
  return <div className={`map${big ? " big" : ""}`} ref={box} style={{ height: big ? undefined : height, cursor: grab ? "grabbing" : "grab" }} role="group" tabIndex={0} aria-label={`Map with ${markers.length} marker${markers.length === 1 ? "" : "s"}. Arrow keys move it, plus and minus zoom.`} onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <canvas ref={canvas} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    <svg style={{ position: "relative" }}><g transform={`translate(${ox},${oy}) scale(${view.k})`} fill="none" strokeLinecap="round" strokeLinejoin="round">{lines}</g><g transform={`translate(${ox},${oy})`}>{drawn}</g></svg>
    {tip && tip.id !== selected && <div className="tip" style={{ left: Math.max(6, Math.min(size.w - 246, tip.xy[0] * view.k + ox + 20)), top: Math.max(6, Math.min(size.h - 76, tip.xy[1] * view.k + oy - 16)), whiteSpace: "normal", width: "max-content", maxWidth: 240 }}><b className="strong">{tip.label}</b>{tip.flag && <div>{tip.flag}</div>}{tip.sub && <div className="muted">{tip.sub}</div>}</div>}
    {kids && <div className="pop" role="group" aria-label={`${kids.of.length} together here`} style={{ left: Math.max(6, Math.min(size.w - 276, kids.xy[0] * view.k + ox - 135)), top: Math.max(6, Math.min(size.h - Math.min(250, kids.of.length * 50 + 46), kids.xy[1] * view.k + oy + 22)), width: 270, maxHeight: 250 }}><div className="small muted" style={{ padding: "4px 10px" }}>{kids.of.length} together here</div>{kids.of.map((m, i) => <button key={m.id} type="button" autoFocus={!i} className="item" onClick={() => { setOpen(null); onSelect?.(m.id); }}><MarkerIcon mode={m.mode} shape={m.shape} tone={m.tone} estimated={m.estimated} size={24} /><span className="grow"><b className="strong">{m.label}</b>{m.flag && <span className="small muted"> {m.flag}</span>}</span></button>)}</div>}
    {hint && <div className="maphint" role="status">Hold Ctrl and scroll to zoom</div>}
    {quick && <div className="mapquick"><button type="button" className="btn small" onClick={() => frame(INDIA, 0.94)}>India</button><button type="button" className="btn small" onClick={() => frame(WORLD, 1)}>World</button></div>}
    <div className="maptools"><button type="button" className="btn icon small" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.7)}><Plus size={16} /></button><button type="button" className="btn icon small" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1 / 1.7)}><Minus size={16} /></button><button type="button" className="btn icon small" aria-label="Show everything" title="Show everything" onClick={() => { onSelect?.(null); everything(); }}><Maximize2 size={15} /></button><button type="button" className="btn icon small" aria-label={big ? "Close the large map" : "Make the map larger"} title={big ? "Close the large map" : "Make the map larger"} onClick={() => setBig(!big)}>{big ? <X size={16} /> : <Expand size={15} />}</button></div>
    {big && one && <div className="mapcard"><div className="grow"><b className="strong">{one.label}</b><div className="small muted">{[one.flag, one.sub].filter(Boolean).join(". ")}</div></div><button type="button" className="btn small primary" onClick={() => setBig(false)}>See details</button></div>}
  </div>;
}
