import { query, type Row } from "../db";
import { along, pathFor, type Pt } from "../geo";
import { outside } from "./send";

export const shipStatus = { ok: true, message: "", at: 0 };
/** Ships are looked up at VesselFinder when a key is set. Each ship is asked about at most every 30 minutes, because the service charges per lookup. */
export async function ships(): Promise<void> {
  if (!outside.ships()) return;
  const due = await query("select id, imo, mmsi from voyages where status='open' and mode='sea' and (imo<>'' or mmsi<>'') and (position_at is null or position_at<now()-interval '30 minutes') order by position_at nulls first limit 50");
  if (!due.length) return;
  try {
    const u = new URL("https://api.vesselfinder.com/vessels"), imo = due.map((v) => v.imo).filter(Boolean), mmsi = due.filter((v) => !v.imo).map((v) => v.mmsi);
    u.searchParams.set("userkey", process.env.VESSELFINDER_KEY!); if (imo.length) u.searchParams.set("imo", imo.join(",")); if (mmsi.length) u.searchParams.set("mmsi", mmsi.join(","));
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`The ship tracking service answered ${r.status}`);
    const list = (await r.json()) as { AIS: Row }[]; if (!Array.isArray(list)) throw new Error("The ship tracking service sent an unexpected answer");
    for (const { AIS: a } of list) {
      if (!a || !Number.isFinite(+a.LATITUDE) || !Number.isFinite(+a.LONGITUDE)) continue;
      const v = due.find((x) => (x.imo && String(a.IMO) === x.imo) || (x.mmsi && String(a.MMSI) === x.mmsi)); if (!v) continue;
      const at = new Date(String(a.TIMESTAMP).replace(" UTC", "Z").replace(" ", "T"));
      await query("update voyages set lat=$2, lon=$3, position_at=$4, position_source='VesselFinder' where id=$1", [v.id, a.LATITUDE, a.LONGITUDE, isNaN(+at) ? new Date() : at]);
      await query("update legs set lat=$2, lon=$3, last_update_at=greatest(last_update_at,$4), position_source='VesselFinder' where voyage_id=$1 and status in ('moving','held') and mode='sea'", [v.id, a.LATITUDE, a.LONGITUDE, isNaN(+at) ? new Date() : at]);
    }
    shipStatus.ok = true; shipStatus.message = ""; shipStatus.at = Date.now();
  } catch (e: any) { shipStatus.ok = false; shipStatus.message = String(e?.message ?? e).replace(/userkey=[^&\s]*/g, "userkey=hidden"); shipStatus.at = Date.now(); console.error(JSON.stringify({ level: "error", at: "ships", message: shipStatus.message })); }
}
/** The path a ship, train or truck follows through its stops, and where the timetable puts it now. */
export function timetable(v: Row, loc: Map<number, Row>): { path: Pt[]; at: Pt; next: Row | null; where: string } {
  const s = v.stops as Row[], P = (x: Row): Pt => { const l = loc.get(x.location_id)!; return [l.lat, l.lon]; }, now = Date.now(), path: Pt[] = [];
  for (let i = 1; i < s.length; i++) path.push(...pathFor(v.mode, P(s[i - 1]), P(s[i])).slice(i > 1 ? 1 : 0));
  if (now <= +new Date(s[0].etd)) return { path, at: P(s[0]), next: s[0], where: `At ${loc.get(s[0].location_id)!.name}` };
  for (let i = 1; i < s.length; i++) {
    const a = +new Date(s[i - 1].etd), b = +new Date(s[i].eta), name = loc.get(s[i].location_id)!.name;
    if (now < b) return { path, at: along(pathFor(v.mode, P(s[i - 1]), P(s[i])), (now - a) / (b - a)), next: s[i], where: `On the way to ${name}` };
    if (now <= +new Date(s[i].etd)) return { path, at: P(s[i]), next: s[i + 1] ?? null, where: `At ${name}` };
  }
  return { path, at: P(s[s.length - 1]), next: null, where: `Finished at ${loc.get(s[s.length - 1].location_id)!.name}` };
}
