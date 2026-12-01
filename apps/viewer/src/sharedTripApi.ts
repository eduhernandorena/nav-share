import {
  isValidCoordinates,
  type SharedTrip,
} from "../../../packages/contracts/src/trip";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSharedTrip(value: unknown): SharedTrip {
  if (!isRecord(value)) {
    throw new Error("Trip unavailable");
  }
  if (value.status === "ended") {
    return { status: "ended" };
  }
  if (
    value.status !== "active"
    || typeof value.tripId !== "string"
    || !isValidCoordinates(value.origin)
    || !isValidCoordinates(value.destination)
  ) {
    throw new Error("Trip unavailable");
  }

  if (value.location === null) {
    return {
      status: "active",
      tripId: value.tripId,
      origin: value.origin,
      destination: value.destination,
      location: null,
    };
  }

  if (
    !isRecord(value.location)
    || !isValidCoordinates(value.location.coordinates)
    || typeof value.location.recordedAt !== "string"
    || !Number.isSafeInteger(value.location.sequence)
    || (value.location.sequence as number) < 1
  ) {
    throw new Error("Trip unavailable");
  }

  return {
    status: "active",
    tripId: value.tripId,
    origin: value.origin,
    destination: value.destination,
    location: {
      coordinates: value.location.coordinates,
      recordedAt: value.location.recordedAt,
      sequence: value.location.sequence as number,
    },
  };
}

function getEndpoint(): { url: string; anonKey: string } {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    throw new Error("Trip unavailable");
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(supabaseUrl);
  } catch {
    throw new Error("Trip unavailable");
  }
  if (
    baseUrl.protocol !== "https:"
    && baseUrl.hostname !== "localhost"
    && baseUrl.hostname !== "127.0.0.1"
  ) {
    throw new Error("Trip unavailable");
  }

  return {
    url: new URL("/functions/v1/get-shared-trip", baseUrl).toString(),
    anonKey,
  };
}

export async function fetchSharedTrip(token: string): Promise<SharedTrip> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(token)) {
    throw new Error("Trip unavailable");
  }
  const { url, anonKey } = getEndpoint();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        apikey: anonKey,
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token }),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw new Error("Trip unavailable");
  }

  if (!response.ok) {
    throw new Error("Trip unavailable");
  }
  try {
    return parseSharedTrip(await response.json());
  } catch {
    throw new Error("Trip unavailable");
  }
}
