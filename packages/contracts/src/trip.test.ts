import { describe, expect, it } from "vitest";
import { isTripStatus, isValidCoordinates } from "./trip";

describe("TripStatus", () => {
  it("accepts active and ended statuses", () => {
    expect(isTripStatus("active")).toBe(true);
    expect(isTripStatus("ended")).toBe(true);
  });

  it("rejects unknown statuses", () => {
    expect(isTripStatus("paused")).toBe(false);
  });
});

describe("coordinates", () => {
  it("accepts coordinates at inclusive range boundaries", () => {
    expect(isValidCoordinates({ latitude: -90, longitude: -180 })).toBe(true);
    expect(isValidCoordinates({ latitude: 90, longitude: 180 })).toBe(true);
  });

  it("rejects coordinates outside their ranges", () => {
    expect(isValidCoordinates({ latitude: -90.0001, longitude: 0 })).toBe(false);
    expect(isValidCoordinates({ latitude: 0, longitude: 180.0001 })).toBe(false);
  });
});
