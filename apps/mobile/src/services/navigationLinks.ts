import type { Coordinates } from "../../../../packages/contracts/src/trip";

export function buildNavigationUrl(
  provider: "waze" | "google-maps",
  destination: Coordinates,
): string {
  if (provider === "waze") {
    const query = new URLSearchParams({
      ll: `${destination.latitude},${destination.longitude}`,
      navigate: "yes",
    });
    return `https://waze.com/ul?${query.toString()}`;
  }

  const query = new URLSearchParams({
    api: "1",
    destination: `${destination.latitude},${destination.longitude}`,
    travelmode: "driving",
  });
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}
