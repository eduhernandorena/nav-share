export const MAX_PRECISE_LOCATION_ERROR_METERS = 100;

export function isPreciseLocationAccuracy(
  accuracy: number | null | undefined,
): boolean {
  return (
    typeof accuracy === "number" &&
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= MAX_PRECISE_LOCATION_ERROR_METERS
  );
}
