import { describe, expect, it, vi } from "vitest";
import { createTripLifecycle, getLocationFreshness } from "./tripLifecycle";

const destination = { latitude: 40.7, longitude: -74 };
const origin = { latitude: 40.71, longitude: -73.99 };
const currentLocation = { coordinates: origin, accuracy: 5 };

function createDependencies() {
  return {
    requestForegroundPermission: vi.fn(async () => true),
    requestBackgroundPermission: vi.fn(async () => true),
    getCurrentPosition: vi.fn(async () => currentLocation),
    createTrip: vi.fn(async () => ({
      tripId: "trip-123",
      shareUrl: "https://viewer.example/t/opaque-token",
    })),
    saveActiveTrip: vi.fn(async () => undefined),
    startBackgroundLocation: vi.fn(async () => undefined),
    shareTripLink: vi.fn(async () => undefined),
    endTrip: vi.fn(async () => ({ status: "confirmed" as const })),
  };
}

describe("trip lifecycle", () => {
  it("does not ask for permissions or create a trip without explicit consent", async () => {
    const dependencies = createDependencies();
    const lifecycle = createTripLifecycle(dependencies);

    const result = await lifecycle.startTrip(destination, false);

    expect(result).toEqual({ status: "blocked", reason: "consent-required" });
    expect(dependencies.requestForegroundPermission).not.toHaveBeenCalled();
    expect(dependencies.requestBackgroundPermission).not.toHaveBeenCalled();
    expect(dependencies.createTrip).not.toHaveBeenCalled();
    expect(dependencies.startBackgroundLocation).not.toHaveBeenCalled();
    expect(dependencies.shareTripLink).not.toHaveBeenCalled();
  });

  it("does not register or share a trip when either location permission is denied", async () => {
    const dependencies = createDependencies();
    dependencies.requestBackgroundPermission.mockResolvedValue(false);
    const lifecycle = createTripLifecycle(dependencies);

    const result = await lifecycle.startTrip(destination, true);

    expect(result).toEqual({
      status: "blocked",
      reason: "background-permission-required",
    });
    expect(dependencies.createTrip).not.toHaveBeenCalled();
    expect(dependencies.startBackgroundLocation).not.toHaveBeenCalled();
    expect(dependencies.shareTripLink).not.toHaveBeenCalled();
  });

  it("does not start a trip from an approximate current GPS fix", async () => {
    const dependencies = createDependencies();
    dependencies.getCurrentPosition.mockResolvedValue({
      coordinates: origin,
      accuracy: 500,
    });
    const lifecycle = createTripLifecycle(dependencies);

    const result = await lifecycle.startTrip(destination, true);

    expect(result).toEqual({ status: "blocked", reason: "location-unavailable" });
    expect(dependencies.createTrip).not.toHaveBeenCalled();
    expect(dependencies.startBackgroundLocation).not.toHaveBeenCalled();
  });

  it("starts from current GPS and begins tracking and sharing only after consent and permission", async () => {
    const dependencies = createDependencies();
    const lifecycle = createTripLifecycle(dependencies);

    const result = await lifecycle.startTrip(destination, true);

    expect(dependencies.createTrip).toHaveBeenCalledWith({ origin, destination });
    expect(dependencies.saveActiveTrip).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: "trip-123", sequence: 0 }),
    );
    expect(dependencies.startBackgroundLocation).toHaveBeenCalledWith("trip-123");
    expect(dependencies.shareTripLink).toHaveBeenCalledWith(
      "https://viewer.example/t/opaque-token",
    );
    expect(result).toEqual({
      status: "started",
      tripId: "trip-123",
      origin,
      destination,
    });
  });

  it("never describes a stale or unavailable location as live", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");

    expect(getLocationFreshness(null, now)).toBe("unavailable");
    expect(
      getLocationFreshness("2026-11-30T11:59:29.999Z", now),
    ).toBe("stale");
    expect(
      getLocationFreshness("2026-11-30T11:59:30.000Z", now),
    ).toBe("live");
  });

  it("delegates ending to the persistent revocation service", async () => {
    const dependencies = createDependencies();
    const lifecycle = createTripLifecycle(dependencies);

    const result = await lifecycle.endTrip("trip-123");

    expect(dependencies.endTrip).toHaveBeenCalledWith("trip-123");
    expect(result).toEqual({ status: "confirmed" });
  });
});
