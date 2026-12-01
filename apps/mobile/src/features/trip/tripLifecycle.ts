import {
  isValidCoordinates,
  type Coordinates,
  type StartTripInput,
} from "../../../../../packages/contracts/src/trip";
import { isPreciseLocationAccuracy } from "../../location/locationAccuracy";
import type { ActiveTripRecord } from "./tripStorage";

export type EndTripResult = { status: "confirmed" | "pending" };

export type TripStartResult =
  | {
      status: "blocked";
      reason:
        | "consent-required"
        | "invalid-destination"
        | "foreground-permission-required"
        | "background-permission-required"
        | "location-unavailable";
    }
  | {
      status: "started";
      tripId: string;
      origin: Coordinates;
      destination: Coordinates;
    };

export interface TripLifecycleDependencies {
  requestForegroundPermission(): Promise<boolean>;
  requestBackgroundPermission(): Promise<boolean>;
  getCurrentPosition(): Promise<{
    coordinates: Coordinates;
    accuracy: number | null;
  }>;
  createTrip(input: StartTripInput): Promise<{ tripId: string; shareUrl: string }>;
  saveActiveTrip(trip: ActiveTripRecord): Promise<void>;
  startBackgroundLocation(tripId: string): Promise<void>;
  shareTripLink(url: string): Promise<void>;
  endTrip(tripId: string): Promise<EndTripResult>;
}

export function getLocationFreshness(
  lastLocationAt: string | null,
  now: Date = new Date(),
): "live" | "stale" | "unavailable" {
  if (!lastLocationAt) return "unavailable";
  const timestamp = Date.parse(lastLocationAt);
  if (!Number.isFinite(timestamp)) return "unavailable";

  const age = now.getTime() - timestamp;
  if (age < 0) return "unavailable";
  return age <= 30_000 ? "live" : "stale";
}

export function createTripLifecycle(dependencies: TripLifecycleDependencies) {
  return {
    async startTrip(
      destination: Coordinates,
      hasConsent: boolean,
    ): Promise<TripStartResult> {
      if (!hasConsent) return { status: "blocked", reason: "consent-required" };
      if (!isValidCoordinates(destination)) {
        return { status: "blocked", reason: "invalid-destination" };
      }

      if (!(await dependencies.requestForegroundPermission())) {
        return {
          status: "blocked",
          reason: "foreground-permission-required",
        };
      }
      if (!(await dependencies.requestBackgroundPermission())) {
        return {
          status: "blocked",
          reason: "background-permission-required",
        };
      }

      let currentLocation: { coordinates: Coordinates; accuracy: number | null };
      try {
        currentLocation = await dependencies.getCurrentPosition();
      } catch {
        return { status: "blocked", reason: "location-unavailable" };
      }
      if (
        !isValidCoordinates(currentLocation.coordinates) ||
        !isPreciseLocationAccuracy(currentLocation.accuracy)
      ) {
        return { status: "blocked", reason: "location-unavailable" };
      }
      const origin = currentLocation.coordinates;

      const trip = await dependencies.createTrip({ origin, destination });
      const activeTrip: ActiveTripRecord = {
        tripId: trip.tripId,
        shareUrl: trip.shareUrl,
        origin,
        destination,
        sequence: 0,
        lastLocationAt: null,
      };

      try {
        await dependencies.saveActiveTrip(activeTrip);
        await dependencies.startBackgroundLocation(trip.tripId);
        await dependencies.shareTripLink(trip.shareUrl);
      } catch (error) {
        await dependencies.endTrip(trip.tripId).catch(() => undefined);
        throw error;
      }

      return {
        status: "started",
        tripId: trip.tripId,
        origin,
        destination,
      };
    },

    endTrip(tripId: string): Promise<EndTripResult> {
      return dependencies.endTrip(tripId);
    },
  };
}
