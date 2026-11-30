import { describe, expect, it, vi } from "vitest";
import { createEndTripRetryService } from "./endTripRetryCore";

describe("offline trip ending", () => {
  it("stops local tracking immediately and reports pending until the server confirms", async () => {
    const pending = new Set<string>();
    const order: string[] = [];
    const dependencies = {
      stopBackgroundLocation: vi.fn(async () => {
        order.push("stop-local");
      }),
      clearActiveTrip: vi.fn(async () => {
        order.push("clear-local");
      }),
      readPendingEnds: vi.fn(async () => [...pending]),
      writePendingEnds: vi.fn(async (tripIds: string[]) => {
        pending.clear();
        tripIds.forEach((tripId) => pending.add(tripId));
      }),
      revokeTrip: vi.fn(async () => {
        order.push("revoke-server");
        throw new Error("offline");
      }),
    };
    const service = createEndTripRetryService(dependencies);

    const result = await service.endTrip("trip-123");

    expect(result).toEqual({ status: "pending" });
    expect(order.slice(0, 3)).toEqual([
      "stop-local",
      "clear-local",
      "revoke-server",
    ]);
    expect(pending.has("trip-123")).toBe(true);
  });

  it("persists offline revocation and clears it after a retry is confirmed", async () => {
    const pending = new Set(["trip-123"]);
    const dependencies = {
      stopBackgroundLocation: vi.fn(async () => undefined),
      clearActiveTrip: vi.fn(async () => undefined),
      readPendingEnds: vi.fn(async () => [...pending]),
      writePendingEnds: vi.fn(async (tripIds: string[]) => {
        pending.clear();
        tripIds.forEach((tripId) => pending.add(tripId));
      }),
      revokeTrip: vi.fn(async () => undefined),
    };
    const service = createEndTripRetryService(dependencies);

    await service.retryPendingEnds();

    expect(dependencies.revokeTrip).toHaveBeenCalledWith("trip-123");
    expect(pending.size).toBe(0);
  });

  it("returns confirmed when online revocation succeeds", async () => {
    const dependencies = {
      stopBackgroundLocation: vi.fn(async () => undefined),
      clearActiveTrip: vi.fn(async () => undefined),
      readPendingEnds: vi.fn(async () => []),
      writePendingEnds: vi.fn(async () => undefined),
      revokeTrip: vi.fn(async () => undefined),
    };
    const service = createEndTripRetryService(dependencies);

    await expect(service.endTrip("trip-123")).resolves.toEqual({
      status: "confirmed",
    });
  });
});
