import { describe, expect, it } from "vitest";
import { buildNavigationUrl } from "./navigationLinks";

describe("buildNavigationUrl", () => {
  const destination = { latitude: -33.8688, longitude: 151.2093 };

  it("builds a Waze universal link that falls back to the web", () => {
    expect(buildNavigationUrl("waze", destination)).toBe(
      "https://waze.com/ul?ll=-33.8688%2C151.2093&navigate=yes",
    );
  });

  it("builds a Google Maps directions link that falls back to the web", () => {
    expect(buildNavigationUrl("google-maps", destination)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=-33.8688%2C151.2093&travelmode=driving",
    );
  });

  it("encodes coordinate separators without changing their values", () => {
    const url = buildNavigationUrl("google-maps", {
      latitude: 0.00001,
      longitude: -0.00001,
    });

    expect(url).toContain("destination=0.00001%2C-0.00001");
    expect(new URL(url).searchParams.get("destination")).toBe(
      "0.00001,-0.00001",
    );
  });
});
