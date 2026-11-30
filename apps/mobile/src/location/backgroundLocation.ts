import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import {
  BACKGROUND_LOCATION_OPTIONS,
  createBackgroundLocationService,
} from "./backgroundLocationCore";
import type { BackgroundLocationDependencies } from "./backgroundLocationCore";
import { readActiveTrip, saveActiveTrip } from "../features/trip/tripStorage";
import { updateTripLocation } from "../services/tripApi";

export const BACKGROUND_LOCATION_TASK = "live-trip-background-location";
export { BACKGROUND_LOCATION_OPTIONS };

const NATIVE_BACKGROUND_LOCATION_OPTIONS = {
  accuracy: Location.Accuracy.High,
  showsBackgroundLocationIndicator: true,
  foregroundService: {
    notificationTitle: "Live trip sharing is on",
    notificationBody: "Your location is shared with the people you chose.",
  },
};


const backgroundLocationService = createBackgroundLocationService({
  getBackgroundPermission: async () => {
    const background = await Location.getBackgroundPermissionsAsync();
    const foreground = await Location.getForegroundPermissionsAsync();
    return (
      background.granted &&
      foreground.granted &&
      foreground.android?.accuracy !== "coarse"
    );
  },
  isTaskRegistered: () => TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK),
  registerTask: (options) =>
    Location.startLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK,
      {
        ...options,
        ...NATIVE_BACKGROUND_LOCATION_OPTIONS,
      } as Parameters<typeof Location.startLocationUpdatesAsync>[1],
    ),
  unregisterTask: () => Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK),
  getActiveTrip: readActiveTrip,
  saveActiveTrip,
  updateLocation: updateTripLocation,
  now: () => new Date(),
} satisfies BackgroundLocationDependencies);

interface BackgroundLocationTaskData {
  locations: Location.LocationObject[];
}

if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask<BackgroundLocationTaskData>(
    BACKGROUND_LOCATION_TASK,
    async ({ data, error }) => {
      if (error || !data?.locations) return;
      await backgroundLocationService.processLocations(
        data.locations.map(({ coords, timestamp }) => ({
          coords: { latitude: coords.latitude, longitude: coords.longitude },
          accuracy: coords.accuracy,
          timestamp,
        })),
      );
    },
  );
}

export const startBackgroundLocation = (
  tripId: string,
): Promise<void> => backgroundLocationService.start(tripId);

export const stopBackgroundLocation = (expectedTripId?: string): Promise<void> =>
  backgroundLocationService.stop(expectedTripId);
