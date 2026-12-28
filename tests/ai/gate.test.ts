import { beforeAll, describe, expect, it } from "vitest";
import { TODAY } from "./kit";
/* The real path: reading, the QA gate and the record in a database held in memory. No Claude key, so the built-in reader does the work. */
describe("the built-in reader behind the QA gate", () => {
  beforeAll(() => { delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN; delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL; process.env.DEMO_DATA = "off"; });
  it("passes and is stamped", async () => {
    const { readMessage, readUpdate, judge } = await import("../../lib/ai/reader"), { toAsked, toLoad } = await import("./score");
    const a = await readMessage("Tiles and more", "40 MT ceramic tiles and 15 MT sanitary ware, Ahmedabad to Jebel Ali, ready 9 January. Rate please", TODAY);
    expect(a.by).toBe("built-in reader"); expect(a.stamp.qa).toBe("passed"); expect(a.reading.ready_on).toBe("2027-01-09"); expect(a.reading.cargo_text).toContain("15 MT sanitary ware");
    const u = await readUpdate("Vessel berthed, ETA Mombasa now 3 Jan", TODAY); expect(u.stamp?.qa).toBe("passed"); expect(u.eta).toBe("2027-01-03");
    const t = "100 tipper trucks 6x4 Pune to Mombasa, ready 15 January", j = await judge(toAsked("20 tippers 6x4 Pune to Mombasa ready 15 Jan"), [toLoad(t)], []); expect(j.verdict).toBe("same"); expect(j.stamp?.qa).toBe("passed");
  }, 120_000);
});
