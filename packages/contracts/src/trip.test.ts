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

  it.each([
    undefined,
    null,
    0,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    true,
    {},
    [],
  ])(
    "rejects a status with the wrong type: %s",
    (value) => {
      expect(isTripStatus(value)).toBe(false);
    },
  );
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

  it.each([undefined, null, "coordinates", 1, true, []])(
    "rejects a non-coordinate object: %s",
    (value) => {
      expect(isValidCoordinates(value)).toBe(false);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects a non-finite latitude: %s",
    (latitude) => {
      expect(isValidCoordinates({ latitude, longitude: 0 })).toBe(false);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects a non-finite longitude: %s",
    (longitude) => {
      expect(isValidCoordinates({ latitude: 0, longitude })).toBe(false);
    },
  );

  it.each([
    { latitude: "1", longitude: 0 },
    { latitude: null, longitude: 0 },
    { latitude: 0, longitude: "1" },
    { latitude: 0, longitude: null },
    { latitude: true, longitude: 0 },
    { latitude: 0, longitude: false },
  ])("rejects coordinates with a non-number value: %o", (coordinates) => {
    expect(isValidCoordinates(coordinates)).toBe(false);
  });
});
