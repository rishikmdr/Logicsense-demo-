import { query, type Row } from "../db";
import { along, pathFor, type Pt } from "../geo";
import { outside } from "./send";

const g = globalThis as unknown as { __lsShips?: { ok: boolean; message: string; at: number } };
export const shipStatus = g.__lsShips ??= { ok: true, message: "", at: 0 };
const EVERY = 30 * 60_000, AFTER_FAILURE = 5 * 60_000;
/** An IMO number ends in a check digit. One wrong number would make the service refuse the whole list. */
export const validImo = (n: string) => /^\d{7}$/.test(n) && [7, 6, 5, 4, 3, 2].reduce((s, w, i) => s + w * +n[i], 0) % 10 === +n[6];
const validMmsi = (n: string) => /^\d{9}$/.test(n);
/** Ships are looked up at VesselFinder when a key is set. Each ship is asked about at most every 30 minutes, because the service charges per lookup. */
export async function ships(): Promise<void> {
  if (!outside.ships()) return;
  const all = (await query("select id, name, imo, mmsi from voyages where status='open' and mode='sea' and (imo<>'' or mmsi<>'') order by id")).map((v) => ({ id: v.id as number, name: v.name as string, imo: v.imo.replace(/\D/g, "") as string, mmsi: v.mmsi.replace(/\D/g, "") as string }));
  if (!all.length) return;
  // When each ship was last asked about is kept in the database, so restarts and second servers don't pay twice.
  const [s] = await query("select value from settings where key='ships_asked'"), asked: Record<string, number> = s?.value ?? {}, now = Date.now();
  const good = all.filter((v) => validImo(v.imo) || validMmsi(v.mmsi)), bad = all.filter((v) => !good.includes(v)), due = good.filter((v) => !(now - (asked[v.id] ?? 0) < EVERY)).slice(0, 50);
  const mark = (at: number) => query("insert into settings(key,value,updated_at) values ('ships_asked',$1,now()) on conflict (key) do update set value=excluded.value, updated_at=now()", [JSON.stringify(Object.fromEntries(all.flatMap((v) => { const t = due.includes(v) ? at : asked[v.id]; return t ? [[v.id, t]] : []; })))]);
  const wrong = bad.length ? `${bad[0].name} has an IMO or MMSI number that isn't valid.` : "";
  if (!due.length) return;
  await mark(now);
  try {
    const u = new URL("https://api.vesselfinder.com/vessels"), imo = due.filter((v) => validImo(v.imo)).map((v) => v.imo), mmsi = due.filter((v) => !validImo(v.imo)).map((v) => v.mmsi);
    u.searchParams.set("userkey", process.env.VESSELFINDER_KEY!); u.searchParams.set("format", "json"); if (imo.length) u.searchParams.set("imo", imo.join(",")); if (mmsi.length) u.searchParams.set("mmsi", mmsi.join(","));
    const r = await fetch(u, { signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error("The ship tracking service could not be reached."); });
    const body = await r.json().catch(() => null);
    // The service reports most problems with a normal 200 answer that holds an "error" text.
    const problem = String(body?.error ?? r.headers.get("x-api-error") ?? "").slice(0, 200);
    if (problem) throw new Error(/userkey/i.test(problem) ? "The ship tracking service refused the key. Check VESSELFINDER_KEY." : `The ship tracking service said: ${problem}`);
    if (!r.ok) throw new Error(`The ship tracking service answered ${r.status}.`);
    if (!Array.isArray(body)) throw new Error("The ship tracking service sent an unexpected answer.");
    for (const { AIS: a } of body as { AIS?: Row }[]) {
      if (!a || a.LATITUDE == null || a.LONGITUDE == null || !(Math.abs(+a.LATITUDE) <= 90) || !(Math.abs(+a.LONGITUDE) <= 180)) continue;
      const v = due.find((x) => (validImo(x.imo) && String(a.IMO) === x.imo) || (validMmsi(x.mmsi) && String(a.MMSI) === x.mmsi)); if (!v) continue;
      const at = new Date(String(a.TIMESTAMP).replace(" UTC", "Z").replace(" ", "T")); if (isNaN(+at) || +at > now + 3_600_000) continue;
      await query("update voyages set lat=$2, lon=$3, position_at=$4, position_source='VesselFinder' where id=$1", [v.id, a.LATITUDE, a.LONGITUDE, at]);
      await query("update legs set lat=$2, lon=$3, last_update_at=greatest(last_update_at,$4), position_source='VesselFinder' where voyage_id=$1 and status in ('moving','held') and mode='sea'", [v.id, a.LATITUDE, a.LONGITUDE, at]);
    }
    shipStatus.ok = !wrong; shipStatus.message = wrong; shipStatus.at = Date.now();
  } catch (e: any) {
    await mark(now - EVERY + AFTER_FAILURE);
    shipStatus.ok = false; shipStatus.message = String(e?.message ?? e).replaceAll(process.env.VESSELFINDER_KEY!, "hidden"); shipStatus.at = Date.now(); console.error(JSON.stringify({ level: "error", at: "ships", message: shipStatus.message }));
  }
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
