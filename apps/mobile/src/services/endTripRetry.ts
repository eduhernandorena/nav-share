import NetInfo from "@react-native-community/netinfo";
import * as SecureStore from "expo-secure-store";
import { clearActiveTrip, readActiveTrip } from "../features/trip/tripStorage";
import { endTripOnServer } from "./tripApi";
import { stopBackgroundLocation } from "../location/backgroundLocation";
import { createEndTripRetryService } from "./endTripRetryCore";

export { createEndTripRetryService } from "./endTripRetryCore";

const PENDING_ENDS_KEY = "live-trip-pending-ends";
const RETRY_INTERVAL_MS = 30_000;

async function readPendingEnds(): Promise<string[]> {
  const serialized = await SecureStore.getItemAsync(PENDING_ENDS_KEY);
  if (!serialized) return [];
  try {
    const value: unknown = JSON.parse(serialized);
    return Array.isArray(value)
      ? value.filter((tripId): tripId is string => typeof tripId === "string")
      : [];
  } catch {
    return [];
  }
}

async function writePendingEnds(tripIds: string[]): Promise<void> {
  if (tripIds.length === 0) {
    await SecureStore.deleteItemAsync(PENDING_ENDS_KEY);
  } else {
    await SecureStore.setItemAsync(PENDING_ENDS_KEY, JSON.stringify(tripIds));
  }
}

const retryService = createEndTripRetryService({
  stopBackgroundLocation,
  clearActiveTrip,
  readActiveTrip,
  readPendingEnds,
  writePendingEnds,
  revokeTrip: endTripOnServer,
});

let workerCleanup: (() => void) | undefined;

export const endTrip = retryService.endTrip;
export const retryPendingEnds = retryService.retryPendingEnds;

export function startPendingEndRetryWorker(): () => void {
  if (workerCleanup) return workerCleanup;

  const retryIfOnline = () => {
    void NetInfo.fetch().then((state) => {
      if (state.isConnected) return retryService.retryPendingEnds();
    }).catch(() => undefined);
  };
  const unsubscribe = NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      void retryService.retryPendingEnds().catch(() => undefined);
    }
  });
  const interval = setInterval(retryIfOnline, RETRY_INTERVAL_MS);
  retryIfOnline();

  workerCleanup = () => {
    unsubscribe();
    clearInterval(interval);
    workerCleanup = undefined;
  };
  return workerCleanup;
}
