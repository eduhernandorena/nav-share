export interface EndTripRetryDependencies {
  stopBackgroundLocation(expectedTripId?: string): Promise<void>;
  clearActiveTrip(tripId: string): Promise<void>;
  readActiveTrip(): Promise<{ tripId: string } | null>;
  readPendingEnds(): Promise<string[]>;
  writePendingEnds(tripIds: string[]): Promise<void>;
  revokeTrip(tripId: string): Promise<void>;
}

export function createEndTripRetryService(
  dependencies: EndTripRetryDependencies,
) {
  let pendingWrites: Promise<void> = Promise.resolve();
  const inFlight = new Map<string, Promise<{ status: "confirmed" | "pending" }>>();

  async function updatePending(
    transform: (tripIds: string[]) => string[],
  ): Promise<void> {
    const write = pendingWrites.then(async () => {
      const current = await dependencies.readPendingEnds();
      await dependencies.writePendingEnds(transform(current));
    });
    pendingWrites = write.catch(() => undefined);
    return write;
  }

  async function revoke(
    tripId: string,
    localCleanupSucceeded = true,
  ): Promise<"confirmed" | "pending"> {
    try {
      await dependencies.revokeTrip(tripId);
    } catch {
      return "pending";
    }
    if (!localCleanupSucceeded) return "pending";
    try {
      await updatePending((tripIds) => tripIds.filter((id) => id !== tripId));
    } catch {
      // A repeated idempotent revoke is safe if local queue cleanup fails.
    }
    return "confirmed";
  }

  async function retryPendingEnds(): Promise<void> {
    const tripIds = await dependencies.readPendingEnds();
    await Promise.all(
      tripIds.map(async (tripId) => {
        let localCleanupSucceeded = true;
        let shouldClearActiveTrip = true;
        try {
          const activeTrip = await dependencies.readActiveTrip();
          if (activeTrip?.tripId === tripId) {
            await dependencies.stopBackgroundLocation(tripId);
          }
        } catch {
          localCleanupSucceeded = false;
          shouldClearActiveTrip = false;
        }
        if (shouldClearActiveTrip) {
          try {
            await dependencies.clearActiveTrip(tripId);
          } catch {
            localCleanupSucceeded = false;
          }
        }
        await revoke(tripId, localCleanupSucceeded);
      }),
    );
  }

  async function endTrip(
    tripId: string,
  ): Promise<{ status: "confirmed" | "pending" }> {
    const running = inFlight.get(tripId);
    if (running) return running;

    const operation = (async () => {
      let localCleanupSucceeded = true;
      let shouldClearActiveTrip = true;
      try {
        await dependencies.stopBackgroundLocation(tripId);
      } catch {
        localCleanupSucceeded = false;
        shouldClearActiveTrip = false;
      }
      if (shouldClearActiveTrip) {
        try {
          await dependencies.clearActiveTrip(tripId);
        } catch {
          localCleanupSucceeded = false;
        }
      }
      try {
        await updatePending((tripIds) =>
          tripIds.includes(tripId) ? tripIds : [...tripIds, tripId],
        );
      } catch {
        // Attempt immediate revocation even if local persistence is unavailable.
      }
      return { status: await revoke(tripId, localCleanupSucceeded) };
    })();

    inFlight.set(tripId, operation);
    try {
      return await operation;
    } finally {
      inFlight.delete(tripId);
    }
  }

  return { endTrip, retryPendingEnds };
}
