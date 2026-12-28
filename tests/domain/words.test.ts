import { expect, it } from "vitest";
import { holdRange } from "../../lib/words";
it.each([["2 to 8", 2, 8], ["2-8 C", 2, 8], ["2°C – 8°C", 2, 8], ["+15 to +25", 15, 25], ["-18", -21, -15], [-18, -21, -15], ["-25 to -18", -25, -18], ["minus 20 to minus 18", -20, -18], ["-2-4", -2, 4], ["keep cool", 1, 9], [undefined, 1, 9]])("keeps cargo agreed at %s between %s and %s", (agreed, min, max) => {
  expect(holdRange(agreed, 1, 9)).toEqual({ temp_min: min, temp_max: max });
});
