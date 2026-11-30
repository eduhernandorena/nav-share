import * as SecureStore from "expo-secure-store";
import { isValidCoordinates, type Coordinates } from "../../../../../packages/contracts/src/trip";

const ACTIVE_TRIP_KEY = "live-trip-active";

export interface ActiveTripRecord {
  tripId: string;
  shareUrl: string;
  origin: Coordinates;
  destination: Coordinates;
  sequence: number;
  lastLocationAt: string | null;
}

function isActiveTripRecord(value: unknown): value is ActiveTripRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<ActiveTripRecord>;
  return (
    typeof record.tripId === "string" &&
    typeof record.shareUrl === "string" &&
    isValidCoordinates(record.origin) &&
    isValidCoordinates(record.destination) &&
    Number.isSafeInteger(record.sequence) &&
    (record.sequence ?? 0) >= 0 &&
    (record.lastLocationAt === null || typeof record.lastLocationAt === "string")
  );
}

export async function readActiveTrip(): Promise<ActiveTripRecord | null> {
  const value = await SecureStore.getItemAsync(ACTIVE_TRIP_KEY);
  if (!value) return null;

  try {
    const parsed: unknown = JSON.parse(value);
    return isActiveTripRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveActiveTrip(
  trip: ActiveTripRecord,
): Promise<void> {
  await SecureStore.setItemAsync(ACTIVE_TRIP_KEY, JSON.stringify(trip));
}

export async function clearActiveTrip(tripId?: string): Promise<void> {
  if (tripId) {
    const current = await readActiveTrip();
    if (current && current.tripId !== tripId) return;
  }
  await SecureStore.deleteItemAsync(ACTIVE_TRIP_KEY);
}
