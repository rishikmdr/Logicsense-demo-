import { expect, it } from "vitest";
import { holdRange } from "../../lib/words";
it.each([["2 to 8", 2, 8], ["2-8 C", 2, 8], ["2°C – 8°C", 2, 8], ["+15 to +25", 15, 25], ["-18", -21, -15], [-18, -21, -15], ["-25 to -18", -25, -18], ["minus 20 to minus 18", -20, -18], ["-2-4", -2, 4], ["keep cool", 1, 9], [undefined, 1, 9]])("keeps cargo agreed at %s between %s and %s", (agreed, min, max) => {
  expect(holdRange(agreed, 1, 9)).toEqual({ temp_min: min, temp_max: max });
});
import { shortCargo } from "../../lib/words";
it.each([["137 MT steel coils from Raipur to Colombo, ready 9 Jan, deliver by 5 Feb. Also i", "Steel coils"], ["40 units of tractors from Pune to Mombasa.", "Tractors"], ["Ceramic tiles. Also in this message: 15 MT sanitary ware", "Ceramic tiles"], ["TMT bars 12 mm", "TMT bars 12 mm"], ["20 ft container of toys", "20 ft container of toys"], ["100", "100"], ["", ""],
  ["Second hand excavators model 320D with buckets, spare tracks and two hydraulic breakers", "Second hand excavators model 320D with buckets, spare tracks"]])("names the cargo in %s", (text, short) => { expect(shortCargo(text)).toBe(short); });
it("reads the weight of one piece as a detail, not as another item", async () => {
  const { readOffline } = await import("../../lib/ai/reader"), r = readOffline("137 MT steel coils from Raipur to Colombo, ready 9 Jan. Each coil 12 MT. Pls quote urgently", "2026-12-28");
  expect(r).toMatchObject({ quantity: 137, cargo_text: expect.not.stringContaining("Also in this message") }); expect(r.answers).toContainEqual({ key: "piece", value: "12" });
});
