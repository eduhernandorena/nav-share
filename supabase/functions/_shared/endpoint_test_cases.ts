import assert from "node:assert/strict";
import {
  createEndTripHandler,
  createGetSharedTripHandler,
  createStartTripHandler,
  createUpdateLocationHandler,
  type EdgeFunctionDependencies,
} from "./handlers.ts";

const env = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  PUBLIC_VIEWER_URL: "https://viewer.example",
};
const ownerUserId = "10000000-0000-4000-8000-000000000001";

interface GatewayOptions {
  user?: { id: string } | null;
  sharedTrip?: unknown;
  recordResult?: { status: string } | string;
  endResult?: { status: string };
}

function createGateway(options: GatewayOptions = {}) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });

    if (url.pathname.endsWith("/auth/v1/user")) {
      return options.user
        ? Response.json(options.user)
        : Response.json({ message: "Invalid JWT" }, { status: 401 });
    }

    if (url.pathname.endsWith("/rest/v1/rpc/record_trip_location")) {
      return typeof options.recordResult === "string"
        ? new Response(options.recordResult)
        : Response.json(options.recordResult ?? { status: "updated" });
    }

    if (url.pathname.endsWith("/rest/v1/rpc/end_trip")) {
      return Response.json(options.endResult ?? { status: "ended" });
    }

    if (url.pathname.endsWith("/rest/v1/rpc/get_shared_trip")) {
      return Response.json(options.sharedTrip ?? null);
    }

    if (url.pathname.endsWith("/rest/v1/trips") && init.method === "POST") {
      return Response.json([{ id: "00000000-0000-4000-8000-000000000001" }]);
    }

    return Response.json({ message: `Unexpected request: ${url.pathname}` }, { status: 500 });
  };

  const dependencies: EdgeFunctionDependencies = {
    env,
    fetchImpl,
    now: () => new Date("2026-11-30T12:00:00.000Z"),
  };

  return { calls, dependencies };
}

function request(
  body: unknown,
  authorization?: string,
): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization) headers.set("authorization", authorization);
  return new Request("https://functions.example/function", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function json(response: Response): Promise<any> {
  return await response.json();
}

const activeTrip = {
  id: "00000000-0000-4000-8000-000000000001",
  status: "active",
  origin_latitude: 42.1,
  origin_longitude: -71.2,
  destination_latitude: 43.2,
  destination_longitude: -72.3,
};

export const endpointTestCases: Array<{
  name: string;
  run: () => Promise<void>;
}> = [
  {
    name: "requires a valid Supabase user for start, update, and end",
    run: async () => {
      const { dependencies } = createGateway();
      const calls = [
        createStartTripHandler(dependencies)(request({
          origin: { latitude: 42, longitude: -71 },
          destination: { latitude: 43, longitude: -72 },
        }, "Bearer invalid-token")),
        createUpdateLocationHandler(dependencies)(request({
          tripId: activeTrip.id,
          sequence: 1,
          coordinates: { latitude: 42, longitude: -71 },
        }, "Bearer invalid-token")),
        createEndTripHandler(dependencies)(request({ tripId: activeTrip.id }, "Bearer invalid-token")),
      ];

      for (const response of await Promise.all(calls)) {
        assert.equal(response.status, 401);
      }
    },
  },
  {
    name: "rejects a malformed user identity returned by the authentication service",
    run: async () => {
      const { calls, dependencies } = createGateway({ user: { id: "not-a-uuid" } });
      const response = await createStartTripHandler(dependencies)(request({
        origin: { latitude: 42, longitude: -71 },
        destination: { latitude: 43, longitude: -72 },
      }, "Bearer owner-token"));

      assert.equal(response.status, 401);
      assert.equal(calls.some(({ init }) => init.method === "POST"), false);
    },
  },
  {
    name: "creates an HTTPS bearer link and stores only its SHA-256 token hash",
    run: async () => {
      const { calls, dependencies } = createGateway({ user: { id: ownerUserId } });
      const response = await createStartTripHandler(dependencies)(request({
        origin: { latitude: 42.1, longitude: -71.2 },
        destination: { latitude: 43.2, longitude: -72.3 },
      }, "Bearer owner-token"));
      const body = await json(response);
      const tripInsert = calls.find(({ init }) => init.method === "POST");
      const stored = JSON.parse(String(tripInsert?.init.body));
      const shareToken = new URL(body.shareUrl).pathname.split("/").pop() ?? "";
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(shareToken),
      );
      const expectedHash = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");

      assert.equal(response.status, 201);
      assert.equal(body.tripId, activeTrip.id);
      assert.equal(new URL(body.shareUrl).protocol, "https:");
      assert.ok(body.shareUrl.startsWith("https://viewer.example/t/"));
      assert.match(shareToken, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(stored.share_token_hash, expectedHash);
      assert.equal(stored.owner_id, ownerUserId);
      assert.equal("share_token" in stored, false);
    },
  },
  {
    name: "rejects invalid coordinates before writing a trip",
    run: async () => {
      const { calls, dependencies } = createGateway({ user: { id: ownerUserId } });
      const response = await createStartTripHandler(dependencies)(request({
        origin: { latitude: 90.01, longitude: 0 },
        destination: { latitude: 43, longitude: -72 },
      }, "Bearer owner-token"));

      assert.equal(response.status, 400);
      assert.equal(calls.some(({ init }) => init.method === "POST"), false);
    },
  },
  {
    name: "rejects invalid location coordinates and non-positive sequences",
    run: async () => {
      const { calls, dependencies } = createGateway({ user: { id: ownerUserId } });
      const handler = createUpdateLocationHandler(dependencies);
      const invalidCoordinate = await handler(request({
        tripId: activeTrip.id,
        sequence: 1,
        coordinates: { latitude: 0, longitude: 180.1 },
      }, "Bearer owner-token"));
      const invalidSequence = await handler(request({
        tripId: activeTrip.id,
        sequence: 0,
        coordinates: { latitude: 0, longitude: 0 },
      }, "Bearer owner-token"));

      assert.equal(invalidCoordinate.status, 400);
      assert.equal(invalidSequence.status, 400);
      assert.equal(calls.some(({ url }) => url.pathname.endsWith("/rpc/record_trip_location")), false);
    },
  },
  {
    name: "passes a valid sequence to the atomic location-update procedure",
    run: async () => {
      const { calls, dependencies } = createGateway({
        user: { id: ownerUserId },
        recordResult: { status: "ignored" },
      });
      const response = await createUpdateLocationHandler(dependencies)(request({
        tripId: activeTrip.id,
        sequence: 7,
        coordinates: { latitude: 42.5, longitude: -71.5 },
      }, "Bearer owner-token"));
      const rpcCall = calls.find(({ url }) => url.pathname.endsWith("/rpc/record_trip_location"));
      const payload = JSON.parse(String(rpcCall?.init.body));

      assert.equal(response.status, 200);
      assert.equal(payload.p_sequence, 7);
      assert.equal(payload.p_owner_id, ownerUserId);
      assert.deepEqual(await json(response), { status: "ignored" });
    },
  },
  {
    name: "accepts the scalar text response returned by the PostgREST procedure",
    run: async () => {
      const { dependencies } = createGateway({
        user: { id: ownerUserId },
        recordResult: "updated",
      });
      const response = await createUpdateLocationHandler(dependencies)(request({
        tripId: activeTrip.id,
        sequence: 8,
        coordinates: { latitude: 42.6, longitude: -71.6 },
      }, "Bearer owner-token"));

      assert.equal(response.status, 200);
      assert.deepEqual(await json(response), { status: "updated" });
    },
  },
  {
    name: "does not accept a location update after the trip has ended",
    run: async () => {
      const { dependencies } = createGateway({
        user: { id: ownerUserId },
        recordResult: { status: "ended" },
      });
      const response = await createUpdateLocationHandler(dependencies)(request({
        tripId: activeTrip.id,
        sequence: 9,
        coordinates: { latitude: 42.7, longitude: -71.7 },
      }, "Bearer owner-token"));

      assert.equal(response.status, 409);
      assert.deepEqual(await json(response), { error: "Trip has ended" });
    },
  },
  {
    name: "returns an uncached not-found response for an invalid public link",
    run: async () => {
      const { calls, dependencies } = createGateway();
      const response = await createGetSharedTripHandler(dependencies)(request({ token: "invalid" }));
      const body = await json(response);
      const rpcCall = calls.find(({ url }) => url.pathname.endsWith("/rpc/get_shared_trip"));
      const payload = JSON.parse(String(rpcCall?.init.body));

      assert.equal(response.status, 404);
      assert.equal("coordinates" in body, false);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(payload.p_token_hash, /^[0-9a-f]{64}$/);
      assert.notEqual(payload.p_token_hash, "invalid");
      assert.equal(calls.filter(({ url }) => url.pathname.includes("/rest/v1/trips")).length, 0);
    },
  },
  {
    name: "supports browser preflight for the public trip endpoint",
    run: async () => {
      const { calls, dependencies } = createGateway();
      const response = await createGetSharedTripHandler(dependencies)(new Request(
        "https://functions.example/function",
        {
          method: "OPTIONS",
          headers: {
            origin: "https://viewer.example",
            "access-control-request-method": "POST",
            "access-control-request-headers": "content-type",
          },
        },
      ));

      assert.equal(response.status, 204);
      assert.equal(response.headers.get("access-control-allow-origin"), "*");
      assert.match(response.headers.get("access-control-allow-methods") ?? "", /POST/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.equal(calls.length, 0);
    },
  },
  {
    name: "returns only ended status for a revoked public link",
    run: async () => {
      const { dependencies } = createGateway({
        sharedTrip: { status: "ended" },
      });
      const response = await createGetSharedTripHandler(dependencies)(request({ token: "known-token" }));

      assert.equal(response.status, 200);
      assert.deepEqual(await json(response), { status: "ended" });
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    },
  },
  {
    name: "withholds stale locations while retaining active trip coordinates",
    run: async () => {
      const { dependencies } = createGateway({
        sharedTrip: {
          status: "active",
          tripId: activeTrip.id,
          origin: { latitude: 42.1, longitude: -71.2 },
          destination: { latitude: 43.2, longitude: -72.3 },
          location: {
            coordinates: { latitude: 42.4, longitude: -71.4 },
            recordedAt: "2026-11-30T11:59:29.000Z",
            sequence: 4,
          },
        },
      });
      const response = await createGetSharedTripHandler(dependencies)(request({ token: "known-token" }));

      assert.deepEqual(await json(response), {
        status: "active",
        tripId: activeTrip.id,
        origin: { latitude: 42.1, longitude: -71.2 },
        destination: { latitude: 43.2, longitude: -72.3 },
        location: null,
      });
    },
  },
  {
    name: "returns fresh latest position with the server-recorded timestamp",
    run: async () => {
      const { dependencies } = createGateway({
        sharedTrip: {
          status: "active",
          tripId: activeTrip.id,
          origin: { latitude: 42.1, longitude: -71.2 },
          destination: { latitude: 43.2, longitude: -72.3 },
          location: {
            coordinates: { latitude: 42.4, longitude: -71.4 },
            recordedAt: "2026-11-30T11:59:45.000Z",
            sequence: 4,
          },
        },
      });
      const response = await createGetSharedTripHandler(dependencies)(request({ token: "known-token" }));

      assert.deepEqual(await json(response), {
        status: "active",
        tripId: activeTrip.id,
        origin: { latitude: 42.1, longitude: -71.2 },
        destination: { latitude: 43.2, longitude: -72.3 },
        location: {
          coordinates: { latitude: 42.4, longitude: -71.4 },
          recordedAt: "2026-11-30T11:59:45.000Z",
          sequence: 4,
        },
      });
    },
  },
  {
    name: "treats a location exactly 30 seconds old as fresh",
    run: async () => {
      const { dependencies } = createGateway({
        sharedTrip: {
          status: "active",
          tripId: activeTrip.id,
          origin: { latitude: 42.1, longitude: -71.2 },
          destination: { latitude: 43.2, longitude: -72.3 },
          location: {
            coordinates: { latitude: 42.4, longitude: -71.4 },
            recordedAt: "2026-11-30T11:59:30.000Z",
            sequence: 4,
          },
        },
      });
      const response = await createGetSharedTripHandler(dependencies)(request({ token: "known-token" }));
      const body = await json(response);

      assert.deepEqual(body.location, {
        coordinates: { latitude: 42.4, longitude: -71.4 },
        recordedAt: "2026-11-30T11:59:30.000Z",
        sequence: 4,
      });
    },
  },
  {
    name: "keeps repeated trip-ending requests idempotently ended",
    run: async () => {
      const { calls, dependencies } = createGateway({
        user: { id: ownerUserId },
        endResult: { status: "ended" },
      });
      const handler = createEndTripHandler(dependencies);
      const first = await handler(request({ tripId: activeTrip.id }, "Bearer owner-token"));
      const second = await handler(request({ tripId: activeTrip.id }, "Bearer owner-token"));

      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.deepEqual(await json(first), { status: "ended" });
      assert.deepEqual(await json(second), { status: "ended" });
      assert.equal(
        calls.filter(({ url }) => url.pathname.endsWith("/rpc/end_trip")).length,
        2,
      );
    },
  },
];
