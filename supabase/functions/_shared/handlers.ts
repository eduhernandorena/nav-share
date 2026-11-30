import { isValidCoordinates, type Coordinates } from "../../../packages/contracts/src/trip.ts";

const LOCATION_FRESHNESS_MS = 30_000;
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-max-age": "86400",
};

export interface EdgeFunctionDependencies {
  env: Record<string, string>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

interface AuthenticatedUser {
  id: string;
}

function jsonResponse(
  body: unknown,
  status: number,
  publicResponse = false,
): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...CORS_HEADERS,
  });
  if (publicResponse) {
    headers.set("referrer-policy", "no-referrer");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function publicError(message: string, status: number): Response {
  return jsonResponse({ error: message }, status, true);
}

function requestError(message: string, status: number): Response {
  return jsonResponse({ error: message }, status);
}

function getFetch(dependencies: EdgeFunctionDependencies): typeof fetch {
  return dependencies.fetchImpl ?? fetch;
}

function requiredEnv(
  dependencies: EdgeFunctionDependencies,
  key: string,
): string {
  const value = dependencies.env[key];
  if (!value) {
    throw new Error(`Missing ${key}`);
  }
  return value;
}

function getSupabaseUrl(dependencies: EdgeFunctionDependencies): URL {
  const url = new URL(requiredEnv(dependencies, "SUPABASE_URL"));
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("Supabase URL must use HTTPS");
  }
  return url;
}

function apiUrl(base: URL, path: string): URL {
  return new URL(path.replace(/^\//, ""), `${base.href.replace(/\/+$/, "")}/`);
}

function serviceHeaders(dependencies: EdgeFunctionDependencies): Headers {
  const key = requiredEnv(dependencies, "SUPABASE_SERVICE_ROLE_KEY");
  return new Headers({
    apikey: key,
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  });
}

async function authenticate(
  request: Request,
  dependencies: EdgeFunctionDependencies,
): Promise<AuthenticatedUser | null> {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }

  const base = getSupabaseUrl(dependencies);
  const response = await getFetch(dependencies)(apiUrl(base, "/auth/v1/user"), {
    headers: {
      apikey: requiredEnv(dependencies, "SUPABASE_ANON_KEY"),
      authorization: `Bearer ${match[1]}`,
    },
  });
  if (!response.ok) {
    return null;
  }

  const user: unknown = await response.json();
  if (
    typeof user !== "object"
    || user === null
    || !("id" in user)
    || !isUuid(user.id)
  ) {
    return null;
  }
  return { id: user.id };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function isUuid(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function parseCoordinates(value: unknown): Coordinates | null {
  return isValidCoordinates(value) ? value : null;
}

async function requestRows<T>(
  dependencies: EdgeFunctionDependencies,
  path: string,
  init: RequestInit,
): Promise<T[]> {
  const base = getSupabaseUrl(dependencies);
  const headers = serviceHeaders(dependencies);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  const response = await getFetch(dependencies)(apiUrl(base, path), {
    ...init,
    headers,
  });
  if (!response.ok) {
    throw new Error("Supabase request failed");
  }
  const text = await response.text();
  if (text.length === 0) {
    return [];
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (Array.isArray(body)) {
    return body as T[];
  }
  if (typeof body === "string") {
    return [body as T];
  }
  return body && typeof body === "object" ? [body as T] : [];
}

function rpcStatus(result: { status: string } | string | undefined): string | undefined {
  return typeof result === "string" ? result : result?.status;
}

function endpointMethod(
  request: Request,
  publicEndpoint = false,
): Response | null {
  if (request.method === "OPTIONS") {
    const headers = new Headers({
      "cache-control": "no-store",
      ...CORS_HEADERS,
    });
    if (publicEndpoint) headers.set("referrer-policy", "no-referrer");
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return publicEndpoint
      ? publicError("Method not allowed", 405)
      : requestError("Method not allowed", 405);
  }
  return null;
}

function freshTimestamp(recordedAt: string, now: Date): boolean {
  const timestamp = Date.parse(recordedAt);
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  const age = now.getTime() - timestamp;
  return age >= 0 && age <= LOCATION_FRESHNESS_MS;
}

function generateShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function buildShareUrl(dependencies: EdgeFunctionDependencies, token: string): string {
  const viewerUrl = new URL(requiredEnv(dependencies, "PUBLIC_VIEWER_URL"));
  if (
    viewerUrl.protocol !== "https:"
    || viewerUrl.username
    || viewerUrl.password
    || viewerUrl.search
    || viewerUrl.hash
  ) {
    throw new Error("Public viewer URL must be an HTTPS origin or base path");
  }
  const basePath = viewerUrl.pathname.replace(/\/+$/, "");
  return `${viewerUrl.origin}${basePath}/t/${encodeURIComponent(token)}`;
}

export function createStartTripHandler(
  dependencies: EdgeFunctionDependencies,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const methodError = endpointMethod(request);
    if (methodError) return methodError;
    try {
      const user = await authenticate(request, dependencies);
      if (!user) return requestError("Authentication required", 401);

      const body = await readJson(request);
      const origin = parseCoordinates(body?.origin);
      const destination = parseCoordinates(body?.destination);
      if (!origin || !destination) {
        return requestError("Valid origin and destination coordinates are required", 400);
      }

      const token = generateShareToken();
      const shareUrl = buildShareUrl(dependencies, token);
      const rows = await requestRows<{ id: string }>(
        dependencies,
        "/rest/v1/trips?select=id",
        {
          method: "POST",
          headers: { prefer: "return=representation" },
          body: JSON.stringify({
            owner_id: user.id,
            origin_latitude: origin.latitude,
            origin_longitude: origin.longitude,
            destination_latitude: destination.latitude,
            destination_longitude: destination.longitude,
            share_token_hash: await hashToken(token),
            status: "active",
          }),
        },
      );
      if (!rows[0] || !isUuid(rows[0].id)) {
        return requestError("Unable to start trip", 500);
      }
      return jsonResponse({
        tripId: rows[0].id,
        shareUrl,
      }, 201);
    } catch {
      return requestError("Unable to start trip", 500);
    }
  };
}

export function createUpdateLocationHandler(
  dependencies: EdgeFunctionDependencies,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const methodError = endpointMethod(request);
    if (methodError) return methodError;
    try {
      const user = await authenticate(request, dependencies);
      if (!user) return requestError("Authentication required", 401);

      const body = await readJson(request);
      const coordinates = parseCoordinates(body?.coordinates);
      if (
        !isUuid(body?.tripId)
        || !coordinates
        || typeof body?.sequence !== "number"
        || !Number.isSafeInteger(body.sequence)
        || body.sequence < 1
      ) {
        return requestError("Valid tripId, coordinates, and positive sequence are required", 400);
      }

      const rows = await requestRows<{ status: string }>(
        dependencies,
        "/rest/v1/rpc/record_trip_location",
        {
          method: "POST",
          body: JSON.stringify({
            p_trip_id: body.tripId,
            p_owner_id: user.id,
            p_sequence: body.sequence,
            p_latitude: coordinates.latitude,
            p_longitude: coordinates.longitude,
          }),
        },
      );
      const result = rpcStatus(rows[0]);
      if (result === "not_found") return requestError("Trip not found", 404);
      if (result === "ended") return requestError("Trip has ended", 409);
      if (result !== "updated" && result !== "ignored") {
        return requestError("Unable to update location", 500);
      }
      return jsonResponse({ status: result }, 200);
    } catch {
      return requestError("Unable to update location", 500);
    }
  };
}

export function createGetSharedTripHandler(
  dependencies: EdgeFunctionDependencies,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const methodError = endpointMethod(request, true);
    if (methodError) return methodError;
    try {
      const body = await readJson(request);
      if (typeof body?.token !== "string" || body.token.length === 0 || body.token.length > 128) {
        return publicError("Trip not found", 404);
      }
      const tokenHash = await hashToken(body.token);
      const results = await requestRows<unknown>(
        dependencies,
        "/rest/v1/rpc/get_shared_trip",
        {
          method: "POST",
          body: JSON.stringify({ p_token_hash: tokenHash }),
        },
      );
      const trip = results[0];
      if (typeof trip !== "object" || trip === null || Array.isArray(trip)) {
        return publicError("Trip not found", 404);
      }
      const sharedTrip = trip as Record<string, unknown>;
      if (sharedTrip.status === "ended") {
        return jsonResponse({ status: "ended" }, 200, true);
      }
      const origin = parseCoordinates(sharedTrip.origin);
      const destination = parseCoordinates(sharedTrip.destination);
      if (
        sharedTrip.status !== "active"
        || !isUuid(sharedTrip.tripId)
        || !origin
        || !destination
      ) {
        return publicError("Trip not found", 404);
      }

      const now = dependencies.now?.() ?? new Date();
      const location =
        typeof sharedTrip.location === "object"
          && sharedTrip.location !== null
          && !Array.isArray(sharedTrip.location)
          ? sharedTrip.location as Record<string, unknown>
          : null;
      const locationCoordinates = parseCoordinates(location?.coordinates);
      const locationRecordedAt = location?.recordedAt;
      const locationSequence = location?.sequence;
      const freshLocation =
        location
          && locationCoordinates
          && typeof locationRecordedAt === "string"
          && typeof locationSequence === "number"
          && Number.isSafeInteger(locationSequence)
          && locationSequence > 0
          && freshTimestamp(locationRecordedAt, now)
          ? {
            coordinates: locationCoordinates,
            recordedAt: locationRecordedAt,
            sequence: locationSequence,
          }
          : null;
      return jsonResponse({
        status: "active" as const,
        tripId: sharedTrip.tripId,
        origin,
        destination,
        location: freshLocation,
      }, 200, true);
    } catch {
      return publicError("Unable to read trip", 500);
    }
  };
}

export function createEndTripHandler(
  dependencies: EdgeFunctionDependencies,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const methodError = endpointMethod(request);
    if (methodError) return methodError;
    try {
      const user = await authenticate(request, dependencies);
      if (!user) return requestError("Authentication required", 401);

      const body = await readJson(request);
      if (!isUuid(body?.tripId)) {
        return requestError("A valid tripId is required", 400);
      }

      const rows = await requestRows<{ status: string }>(
        dependencies,
        "/rest/v1/rpc/end_trip",
        {
          method: "POST",
          body: JSON.stringify({
            p_trip_id: body.tripId,
            p_owner_id: user.id,
          }),
        },
      );
      const result = rpcStatus(rows[0]);
      if (result === "not_found") return requestError("Trip not found", 404);
      if (result !== "ended") return requestError("Unable to end trip", 500);
      return jsonResponse({ status: "ended" }, 200);
    } catch {
      return requestError("Unable to end trip", 500);
    }
  };
}

export function readRuntimeEnv(): Record<string, string> {
  const names = [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "PUBLIC_VIEWER_URL",
  ];
  return Object.fromEntries(
    names.map((name) => [name, Deno.env.get(name) ?? ""]),
  );
}
