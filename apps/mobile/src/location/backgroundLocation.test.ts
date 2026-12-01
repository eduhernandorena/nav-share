import { describe, expect, it, vi } from "vitest";
import {
  BACKGROUND_LOCATION_OPTIONS,
  createBackgroundLocationService,
} from "./backgroundLocationCore";

function activeTrip() {
  return {
    tripId: "trip-123",
    shareUrl: "https://viewer.example/t/token",
    origin: { latitude: 40, longitude: -74 },
    destination: { latitude: 41, longitude: -73 },
    sequence: 0,
    lastLocationAt: null,
  };
}

describe("background location", () => {
  it("uses the approved background update cadence", () => {
    expect(BACKGROUND_LOCATION_OPTIONS).toMatchObject({
      timeInterval: 10_000,
      distanceInterval: 25,
    });
  });

  it("does not register background updates without a granted background permission", async () => {
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => false),
      isTaskRegistered: vi.fn(async () => false),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => activeTrip()),
      saveActiveTrip: vi.fn(async () => undefined),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await expect(service.start("trip-123")).rejects.toThrow(
      "Background location permission is required",
    );

    expect(dependencies.registerTask).not.toHaveBeenCalled();
  });

  it("does not stop background updates for a different active trip", async () => {
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => ({
        ...activeTrip(),
        tripId: "trip-B",
      })),
      saveActiveTrip: vi.fn(async () => undefined),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await service.stop("trip-A");

    expect(dependencies.unregisterTask).not.toHaveBeenCalled();
  });

  it("keeps replacement trip tracking registered when it starts during unregister", async () => {
    let activeTripId = "trip-A";
    let taskRegistered = true;
    let finishUnregister!: () => void;
    const unregisterGate = new Promise<void>((resolve) => {
      finishUnregister = resolve;
    });
    let unregisterStarted!: () => void;
    const unregisterStartedSignal = new Promise<void>((resolve) => {
      unregisterStarted = resolve;
    });
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => taskRegistered),
      registerTask: vi.fn(async () => {
        taskRegistered = true;
      }),
      unregisterTask: vi.fn(async () => {
        unregisterStarted();
        await unregisterGate;
        taskRegistered = false;
      }),
      getActiveTrip: vi.fn(async () => ({
        ...activeTrip(),
        tripId: activeTripId,
      })),
      saveActiveTrip: vi.fn(async () => undefined),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    const stoppingTripA = service.stop("trip-A");
    await unregisterStartedSignal;
    activeTripId = "trip-B";
    const startingTripB = service.start("trip-B");
    for (let turn = 0; turn < 4; turn++) {
      await Promise.resolve();
    }

    finishUnregister();
    await Promise.all([stoppingTripA, startingTripB]);

    expect(taskRegistered).toBe(true);
    expect(dependencies.registerTask).toHaveBeenCalledTimes(1);
  });

  it("serializes concurrent callbacks with increasing persisted sequences", async () => {
    const trip = activeTrip();
    const sequences: number[] = [];
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => ({ ...trip })),
      saveActiveTrip: vi.fn(async (value: typeof trip) => {
        Object.assign(trip, value);
      }),
      updateLocation: vi.fn(async ({ sequence }: { sequence: number }) => {
        sequences.push(sequence);
        return "updated" as const;
      }),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);
    const first = {
      coords: { latitude: 40.1, longitude: -73.9 },
      accuracy: 5,
      timestamp: Date.parse("2026-11-30T11:59:59.000Z"),
    };
    const second = {
      coords: { latitude: 40.2, longitude: -73.8 },
      accuracy: 5,
      timestamp: Date.parse("2026-11-30T12:00:00.000Z"),
    };

    await Promise.all([
      service.processLocations([first]),
      service.processLocations([second]),
    ]);

    expect(sequences).toEqual([1, 2]);
    expect(trip.sequence).toBe(2);
    expect(trip.lastLocationAt).toBe("2026-11-30T12:00:00.000Z");
  });

  it("sends no updates after the active trip has been cleared", async () => {
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => null),
      saveActiveTrip: vi.fn(async () => undefined),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await service.processLocations([{
      coords: { latitude: 40.1, longitude: -73.9 },
      accuracy: 5,
      timestamp: Date.now(),
    }]);

    expect(dependencies.updateLocation).not.toHaveBeenCalled();
  });

  it("does not upload or mark an approximate background fix as live", async () => {
    const trip = activeTrip();
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => ({ ...trip })),
      saveActiveTrip: vi.fn(async (value: typeof trip) => {
        Object.assign(trip, value);
      }),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await service.processLocations([{
      coords: { latitude: 40.1, longitude: -73.9 },
      accuracy: 500,
      timestamp: Date.now(),
    }]);

    expect(dependencies.updateLocation).not.toHaveBeenCalled();
    expect(trip.lastLocationAt).toBeNull();
  });

  it("does not upload a background fix older than the viewer freshness window", async () => {
    const trip = activeTrip();
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => ({ ...trip })),
      saveActiveTrip: vi.fn(async (value: typeof trip) => {
        Object.assign(trip, value);
      }),
      updateLocation: vi.fn(async () => "updated" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await service.processLocations([{
      coords: { latitude: 40.1, longitude: -73.9 },
      accuracy: 5,
      timestamp: Date.parse("2026-11-30T11:59:29.999Z"),
    }]);

    expect(dependencies.updateLocation).not.toHaveBeenCalled();
    expect(trip.lastLocationAt).toBeNull();
  });

  it("does not mark a server-ignored sequence as a fresh location", async () => {
    const trip = activeTrip();
    const dependencies = {
      getBackgroundPermission: vi.fn(async () => true),
      isTaskRegistered: vi.fn(async () => true),
      registerTask: vi.fn(async () => undefined),
      unregisterTask: vi.fn(async () => undefined),
      getActiveTrip: vi.fn(async () => ({ ...trip })),
      saveActiveTrip: vi.fn(async (value: typeof trip) => {
        Object.assign(trip, value);
      }),
      updateLocation: vi.fn(async () => "ignored" as const),
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    };
    const service = createBackgroundLocationService(dependencies);

    await service.processLocations([{
      coords: { latitude: 40.1, longitude: -73.9 },
      accuracy: 5,
      timestamp: Date.now(),
    }]);

    expect(trip.sequence).toBe(1);
    expect(trip.lastLocationAt).toBeNull();
  });
});
