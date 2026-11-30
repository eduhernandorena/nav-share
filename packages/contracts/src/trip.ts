export type TripStatus = "active" | "ended";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface TripLocation {
  coordinates: Coordinates;
  recordedAt: string;
  sequence: number;
}

export interface StartTripInput {
  origin: Coordinates;
  destination: Coordinates;
}

export interface UpdateLocationInput {
  tripId: string;
  sequence: number;
  coordinates: Coordinates;
}

export type SharedTrip =
  | {
      status: "active";
      tripId: string;
      origin: Coordinates;
      destination: Coordinates;
      location: TripLocation | null;
    }
  | { status: "ended" };

export function isTripStatus(value: unknown): value is TripStatus {
  return value === "active" || value === "ended";
}

export function isValidCoordinates(value: unknown): value is Coordinates {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const coordinates = value as Partial<Coordinates>;
  return (
    typeof coordinates.latitude === "number" &&
    Number.isFinite(coordinates.latitude) &&
    coordinates.latitude >= -90 &&
    coordinates.latitude <= 90 &&
    typeof coordinates.longitude === "number" &&
    Number.isFinite(coordinates.longitude) &&
    coordinates.longitude >= -180 &&
    coordinates.longitude <= 180
  );
}
