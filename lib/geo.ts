export type Pt = [number, number]; // lat, lon
const rad = Math.PI / 180;
export function km(a: Pt, b: Pt) {
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** Main shipping lanes as a small network, so ship lines follow the sea instead of crossing land. For display and rough distance, not navigation. */
const SEA: Record<string, Pt> = {
  gujarat: [21.5, 68.5], mumbai: [18.6, 71.8], konkan: [14, 73], kanyakumari: [7.3, 77], colomboS: [5.6, 80.3], bengalW: [13, 81.5], bengalN: [19, 87.5], chittagong: [21.3, 91], andaman: [6.2, 94.5], malaccaN: [5.2, 98], malaccaM: [2.9, 100.8], singapore: [1.2, 103.9], vietnam: [8, 107.5], southChina: [14, 112.5], taiwan: [24, 119.6], shanghai: [30.6, 123],
  oman: [22.8, 60.5], hormuz: [26.3, 56.7], gulf: [26.3, 52], arabian: [14.5, 57], aden: [12.4, 47], bab: [12.5, 43.3], redS: [17, 40.2], redN: [25, 35.8], suezS: [29.6, 32.6], suezN: [31.5, 32.4], medE: [33.8, 27], medM: [36.6, 14], medW: [37.4, 3], gibraltar: [35.9, -6], portugal: [40, -10.3], biscay: [48.5, -6.3], channel: [50.2, -1], dover: [51.1, 1.6], northSea: [53.6, 5],
  somalia: [4, 50], mombasaE: [-4, 41.5], darE: [-7, 41], comoros: [-12, 42.5], mozambique: [-18, 40], maputoE: [-26.5, 34.5], durbanE: [-30.5, 32], cape: [-35.5, 19], namibia: [-22, 9], gulfGuinea: [0, 3], lagosS: [5.6, 3.4], temaS: [5, 0], westAfrica: [4, -9.5], dakar: [14.5, -18.6], canary: [28.5, -14.5], brazil: [-8, -33.5], santosE: [-25, -44.5],
  azores: [40, -35], newYork: [40.1, -72], florida: [27, -79.5], keys: [24.3, -81.5], houston: [28.5, -94.3], midIndian: [-5, 72], southIndian: [-28, 90], perth: [-34.5, 113.5], bass: [-39.3, 145], sydney: [-34.4, 152], japan: [34, 142], pacificN: [45, 180], pacificE: [40, -140], la: [33.3, -119.5],
};
const LANES: [string, string][] = [["gujarat", "mumbai"], ["mumbai", "konkan"], ["konkan", "kanyakumari"], ["kanyakumari", "colomboS"], ["colomboS", "bengalW"], ["bengalW", "bengalN"], ["bengalN", "chittagong"], ["colomboS", "andaman"], ["bengalN", "andaman"], ["bengalW", "andaman"], ["andaman", "malaccaN"], ["malaccaN", "malaccaM"], ["malaccaM", "singapore"], ["singapore", "vietnam"], ["vietnam", "southChina"], ["southChina", "taiwan"], ["taiwan", "shanghai"],
  ["gujarat", "oman"], ["mumbai", "oman"], ["oman", "hormuz"], ["hormuz", "gulf"], ["gujarat", "arabian"], ["mumbai", "arabian"], ["konkan", "arabian"], ["kanyakumari", "arabian"], ["arabian", "aden"], ["oman", "arabian"], ["aden", "bab"], ["bab", "redS"], ["redS", "redN"], ["redN", "suezS"], ["suezS", "suezN"], ["suezN", "medE"], ["medE", "medM"], ["medM", "medW"], ["medW", "gibraltar"], ["gibraltar", "portugal"], ["portugal", "biscay"], ["biscay", "channel"], ["channel", "dover"], ["dover", "northSea"],
  ["arabian", "somalia"], ["mumbai", "somalia"], ["konkan", "somalia"], ["aden", "somalia"], ["kanyakumari", "somalia"], ["somalia", "mombasaE"], ["mombasaE", "darE"], ["darE", "comoros"], ["comoros", "mozambique"], ["mozambique", "maputoE"], ["maputoE", "durbanE"], ["durbanE", "cape"], ["cape", "namibia"], ["namibia", "gulfGuinea"], ["gulfGuinea", "lagosS"], ["gulfGuinea", "temaS"], ["lagosS", "temaS"], ["temaS", "westAfrica"], ["gulfGuinea", "westAfrica"], ["westAfrica", "dakar"], ["dakar", "canary"], ["canary", "gibraltar"], ["canary", "portugal"], ["westAfrica", "brazil"], ["namibia", "santosE"], ["cape", "santosE"], ["brazil", "santosE"], ["dakar", "brazil"],
  ["gibraltar", "azores"], ["portugal", "azores"], ["azores", "newYork"], ["biscay", "newYork"], ["newYork", "florida"], ["azores", "florida"], ["florida", "keys"], ["keys", "houston"], ["colomboS", "midIndian"], ["midIndian", "comoros"], ["midIndian", "durbanE"], ["andaman", "midIndian"], ["colomboS", "southIndian"], ["andaman", "southIndian"], ["southIndian", "perth"], ["perth", "bass"], ["bass", "sydney"], ["shanghai", "japan"], ["japan", "pacificN"], ["pacificN", "pacificE"], ["pacificE", "la"]];
const near = (p: Pt, n: number) => Object.entries(SEA).map(([k, v]) => [k, km(p, v)] as const).sort((a, b) => a[1] - b[1]).slice(0, n);

const cache = new Map<string, Pt[]>();
export function seaRoute(a: Pt, b: Pt): Pt[] {
  const key = `${a}|${b}`, hit = cache.get(key); if (hit) return hit;
  const dist = new Map<string, number>(), prev = new Map<string, string>(), open = new Set<string>(), goal = new Map(near(b, 2));
  for (const [k, d] of near(a, 2)) { dist.set(k, d); open.add(k); }
  while (open.size) {
    const u = [...open].reduce((x, y) => (dist.get(x)! <= dist.get(y)! ? x : y)); open.delete(u);
    for (const [x, y] of LANES) { const v = x === u ? y : y === u ? x : null; if (!v) continue; const d = dist.get(u)! + km(SEA[u], SEA[v]); if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, u); open.add(v); } }
  }
  let end = "", best = Infinity; for (const [k, d] of goal) { const t = (dist.get(k) ?? Infinity) + d; if (t < best) { best = t; end = k; } }
  const path: Pt[] = []; for (let k: string | undefined = end; k; k = prev.get(k)) path.unshift(SEA[k]);
  const direct = km(a, b), route = direct < 350 || !path.length ? [a, b] : [a, ...path, b];
  if (cache.size > 2000) cache.clear(); cache.set(key, route); return route;
}
export const lineLength = (p: Pt[]) => p.slice(1).reduce((s, q, i) => s + km(p[i], q), 0);
export function pathFor(mode: string, a: Pt, b: Pt): Pt[] {
  if (mode === "sea") return seaRoute(a, b);
  if (mode === "air") { const mid: Pt = [(a[0] + b[0]) / 2 + Math.min(12, Math.abs(a[1] - b[1]) / 8), (a[1] + b[1]) / 2]; return [0, .125, .25, .375, .5, .625, .75, .875, 1].map((t) => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * mid[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * mid[1] + t * t * b[1]] as Pt); }
  return [a, b];
}
export function along(path: Pt[], t: number): Pt {
  const total = lineLength(path); let left = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < path.length; i++) { const d = km(path[i - 1], path[i]); if (left <= d || i === path.length - 1) { const f = d ? Math.min(1, left / d) : 0; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f]; } left -= d; }
  return path[0];
}
/** Roads and railways are longer than a straight line. */
export const travelKm = (mode: string, a: Pt, b: Pt) => mode === "sea" ? lineLength(seaRoute(a, b)) : km(a, b) * (mode === "air" ? 1.05 : 1.27);
