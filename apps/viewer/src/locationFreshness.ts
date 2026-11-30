const LOCATION_FRESHNESS_MS = 30_000;

export type LocationFreshness = "live" | "stale" | "unavailable";

export function getFreshness(
  recordedAt: string | null,
  now: Date,
): LocationFreshness {
  if (recordedAt === null || !Number.isFinite(now.getTime())) {
    return "unavailable";
  }

  const timestamp = Date.parse(recordedAt);
  if (!Number.isFinite(timestamp)) {
    return "unavailable";
  }

  const age = now.getTime() - timestamp;
  if (age < 0) {
    return "unavailable";
  }

  return age > LOCATION_FRESHNESS_MS ? "stale" : "live";
}
