import { describe, expect, it } from "vitest";
import { getFreshness } from "./locationFreshness";

describe("getFreshness", () => {
  const now = new Date("2026-11-30T16:45:30.000Z");

  it("keeps a location exactly 30 seconds old live", () => {
    expect(getFreshness("2026-11-30T16:45:00.000Z", now)).toBe("live");
  });

  it("marks a location more than 30 seconds old stale", () => {
    expect(getFreshness("2026-11-30T16:44:59.999Z", now)).toBe("stale");
  });

  it.each([
    ["missing timestamp", null],
    ["invalid timestamp", "not-a-timestamp"],
    ["future timestamp", "2026-11-30T16:45:30.001Z"],
  ])("returns unavailable for a %s", (_description, recordedAt) => {
    expect(getFreshness(recordedAt, now)).toBe("unavailable");
  });
});
