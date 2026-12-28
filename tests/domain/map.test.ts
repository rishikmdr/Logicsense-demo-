import { geoContains } from "d3-geo"; import { feature } from "topojson-client"; import { expect, it } from "vitest"; import { LOCATIONS } from "../../lib/catalog";
import large from "../../lib/map/world.json"; import small from "../../lib/map/world-small.json";
it.each([["small", small], ["large", large]])("the %s map shows India's official border", (_, w: any) => {
  const all = (feature(w, w.objects.countries) as any).features as any[], at = (lat: number, lon: number) => all.filter((f) => geoContains(f, [lon, lat])).map((f) => f.properties.name).join();
  for (const [lat, lon] of [[34.37, 73.47], [35.92, 74.31], [35.2, 79.5], [35.4, 77.1], [27.59, 91.87], [27.1, 93.6], [34.08, 74.8], [34.16, 77.58], [28.61, 77.2]]) expect(at(lat, lon), `${lat},${lon}`).toBe("India");
  expect([at(31.55, 74.34), at(33.7, 73.05), at(29.65, 91.1), at(27.7, 85.3)]).toEqual(["Pakistan", "Pakistan", "China", "Nepal"]);
});
