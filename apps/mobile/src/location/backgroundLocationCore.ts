import {
  isValidCoordinates,
  type Coordinates,
  type UpdateLocationInput,
} from "../../../../packages/contracts/src/trip";
import { isPreciseLocationAccuracy } from "./locationAccuracy";
import type { ActiveTripRecord } from "../features/trip/tripStorage";

const LOCATION_FRESHNESS_MS = 30_000;

export const BACKGROUND_LOCATION_OPTIONS = {
  timeInterval: 10_000,
  distanceInterval: 25,
  pausesUpdatesAutomatically: false,
};

interface LocationSample {
  coords: Coordinates;
  accuracy: number | null;
  timestamp: number;
}

export interface BackgroundLocationDependencies {
  getBackgroundPermission(): Promise<boolean>;
  isTaskRegistered(): Promise<boolean>;
  registerTask(options: typeof BACKGROUND_LOCATION_OPTIONS): Promise<void>;
  unregisterTask(): Promise<void>;
  getActiveTrip(): Promise<ActiveTripRecord | null>;
  saveActiveTrip(trip: ActiveTripRecord): Promise<void>;
  updateLocation(input: UpdateLocationInput): Promise<"updated" | "ignored">;
  now(): Date;
}

export function createBackgroundLocationService(
  dependencies: BackgroundLocationDependencies,
) {
  let updateQueue: Promise<void> = Promise.resolve();
  let lifecycleQueue: Promise<void> = Promise.resolve();

  function runLifecycleOperation<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    const work = lifecycleQueue.then(operation);
    lifecycleQueue = work.then(
      () => undefined,
      () => undefined,
    );
    return work;
  }

  async function sendLocation(sample: LocationSample): Promise<void> {
    const sampleAge = dependencies.now().getTime() - sample.timestamp;
    if (!Number.isFinite(sample.timestamp) || sampleAge > LOCATION_FRESHNESS_MS) {
      return;
    }
    if (
      !isValidCoordinates(sample.coords) ||
      !isPreciseLocationAccuracy(sample.accuracy)
    ) return;
    const activeTrip = await dependencies.getActiveTrip();
    if (!activeTrip) return;

    const sequence = activeTrip.sequence + 1;
    const nextTrip: ActiveTripRecord = { ...activeTrip, sequence };
    await dependencies.saveActiveTrip(nextTrip);

    try {
      const status = await dependencies.updateLocation({
        tripId: activeTrip.tripId,
        sequence,
        coordinates: sample.coords,
      });
      if (status !== "updated") return;
      await dependencies.saveActiveTrip({
        ...nextTrip,
        lastLocationAt: dependencies.now().toISOString(),
      });
    } catch {
      // Keep the sequence consumed so later updates cannot reuse it.
    }
  }

  return {
    start(tripId: string): Promise<void> {
      return runLifecycleOperation(async () => {
        if (!(await dependencies.getBackgroundPermission())) {
          throw new Error("Background location permission is required");
        }
        const activeTrip = await dependencies.getActiveTrip();
        if (!activeTrip || activeTrip.tripId !== tripId) {
          throw new Error("Active trip state is missing");
        }
        if (!(await dependencies.isTaskRegistered())) {
          await dependencies.registerTask(BACKGROUND_LOCATION_OPTIONS);
        }
      });
    },

    stop(expectedTripId?: string): Promise<void> {
      return runLifecycleOperation(async () => {
        if (await dependencies.isTaskRegistered()) {
          if (
            expectedTripId !== undefined &&
            (await dependencies.getActiveTrip())?.tripId !== expectedTripId
          ) return;
          await dependencies.unregisterTask();
        }
      });
    },

    processLocations(locations: LocationSample[]): Promise<void> {
      const work = updateQueue.then(async () => {
        for (const location of locations) {
          await sendLocation(location);
        }
      });
      updateQueue = work.catch(() => undefined);
      return work;
    },
  };
}
