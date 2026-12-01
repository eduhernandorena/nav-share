import { expect, test, type Page, type Request, type Route } from "@playwright/test";

const TOKEN = "public-viewer-test-token";
const TRIP_ID = "2aa5a472-c42f-43dd-9fb0-2e6a78384e3a";
const origin = { latitude: 37.7749, longitude: -122.4194 };
const destination = { latitude: 37.7849, longitude: -122.4094 };
const current = { latitude: 37.7799, longitude: -122.4144 };

interface FakeMapState {
  mapCount: number;
  bounds: Array<{ latitude: number; longitude: number }>;
  markers: Array<{
    title: string;
    latitude: number;
    longitude: number;
    visible: boolean;
  }>;
}

async function installFakeGoogleMaps(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = {
      mapCount: 0,
      bounds: [] as Array<{ latitude: number; longitude: number }>,
      markers: [] as Array<{
        title: string;
        latitude: number;
        longitude: number;
        visible: boolean;
      }>,
    };
    Object.defineProperty(window, "__testGoogleMaps", {
      configurable: true,
      value: state,
    });

    class FakeMap {
      constructor() {
        state.mapCount += 1;
      }

      setCenter() {}

      fitBounds(bounds: { points: Array<{ lat: number; lng: number }> }) {
        state.bounds = bounds.points.map((point) => ({
          latitude: point.lat,
          longitude: point.lng,
        }));
      }
    }

    class FakeMarker {
      private readonly markerIndex: number;

      constructor(options: {
        position: { lat: number; lng: number };
        title: string;
      }) {
        this.markerIndex = state.markers.push({
          title: options.title,
          latitude: options.position.lat,
          longitude: options.position.lng,
          visible: true,
        }) - 1;
      }

      setPosition(position: { lat: number; lng: number }) {
        state.markers[this.markerIndex].latitude = position.lat;
        state.markers[this.markerIndex].longitude = position.lng;
      }

      setMap(map: unknown) {
        state.markers[this.markerIndex].visible = map !== null;
      }

      setTitle(title: string) {
        state.markers[this.markerIndex].title = title;
      }
    }

    class FakePolyline {
      constructor() {}

      setPath() {}

      setMap() {}
    }

    class FakeLatLngBounds {
      points: Array<{ lat: number; lng: number }> = [];

      extend(point: { lat: number; lng: number }) {
        this.points.push(point);
      }
    }

    Object.defineProperty(window, "google", {
      configurable: true,
      value: {
        maps: {
          Map: FakeMap,
          Marker: FakeMarker,
          Polyline: FakePolyline,
          LatLngBounds: FakeLatLngBounds,
          MapTypeId: { ROADMAP: "roadmap" },
        },
      },
    });
  });
}

function activeTrip(recordedAt: string | null, coordinates = current) {
  return {
    status: "active",
    tripId: TRIP_ID,
    origin,
    destination,
    location: recordedAt
      ? { coordinates, recordedAt, sequence: 4 }
      : null,
  };
}

async function respondWith(
  route: Route,
  status: number,
  body: unknown,
): Promise<void> {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: {
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
    body: JSON.stringify(body),
  });
}

async function mockSharedTrip(
  page: Page,
  response: (call: number) => { status: number; body: unknown },
): Promise<Request[]> {
  await installFakeGoogleMaps(page);
  const requests: Request[] = [];
  await page.route("**/functions/v1/get-shared-trip", async (route) => {
    requests.push(route.request());
    const result = response(requests.length);
    await respondWith(route, result.status, result.body);
  });
  return requests;
}

test("fresh locations render the live map and send the bearer token without a referrer", async ({
  page,
}) => {
  const requests = await mockSharedTrip(page, () => ({
    status: 200,
    body: activeTrip(new Date().toISOString()),
  }));
  const response = await page.goto(`/t/${TOKEN}`);

  await expect(page.getByRole("status")).toHaveText("Live");
  await expect(page.getByRole("img", { name: "Google map of the shared trip" })).toBeVisible();
  await expect(page.getByText(/Last updated/i)).toBeVisible();
  expect(response?.headers()["cache-control"]).toContain("no-store");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect.poll(() => requests.length).toBe(1);

  const request = requests[0];
  expect(request.url()).not.toContain(TOKEN);
  expect(request.headers()["authorization"]).toBe(`Bearer ${TOKEN}`);
  expect(request.headers()["referer"]).toBeUndefined();
  expect(JSON.parse(request.postData() ?? "{}")).toEqual({ token: TOKEN });
  await expect.poll(async () => page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .map((marker) => marker.title),
  )).toEqual(["Origin", "Destination", "Current position"]);
  const visibleBounds = await page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.bounds,
  );
  expect(visibleBounds).toEqual([
    { latitude: origin.latitude, longitude: origin.longitude },
    { latitude: destination.latitude, longitude: destination.longitude },
    { latitude: current.latitude, longitude: current.longitude },
  ]);
});

test("locations older than 30 seconds are stale and their coordinates stay hidden", async ({
  page,
}) => {
  const staleCoordinates = { latitude: 38.9999, longitude: -120.9999 };
  await mockSharedTrip(page, () => ({
    status: 200,
    body: activeTrip(new Date(Date.now() - 30_001).toISOString(), staleCoordinates),
  }));

  await page.goto(`/t/${TOKEN}`);

  await expect(page.getByRole("status")).toHaveText("Location is stale");
  await expect(page.getByRole("img", { name: "Google map of the shared trip" })).toBeVisible();
  await expect(page.getByText("38.9999")).toHaveCount(0);
  await expect(page.getByText(/Last updated/i)).toBeVisible();
  const mapState = await page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps,
  );
  expect(mapState.markers.map((marker) => marker.title)).toEqual(["Origin", "Destination"]);
});

test("a fresh position is hidden immediately when its age exceeds 30 seconds", async ({
  page,
}) => {
  await page.clock.pauseAt(new Date("2026-11-30T12:00:30.000Z"));
  await mockSharedTrip(page, () => ({
    status: 200,
    body: activeTrip("2026-11-30T12:00:00.000Z", current),
  }));

  await page.goto(`/t/${TOKEN}`);
  await expect(page.getByRole("status")).toHaveText("Live");
  await expect.poll(async () => page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .find((marker) => marker.title === "Current position")?.visible,
  )).toBe(true);

  await page.clock.fastForward(1);

  await expect(page.getByRole("status")).toHaveText("Location is stale");
  const currentMarker = await page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .find((marker) => marker.title === "Current position"),
  );
  expect(currentMarker?.visible).toBe(false);
  expect(currentMarker?.latitude).toBe(origin.latitude);
});

test("active trips without a usable location show unavailable without a position marker", async ({
  page,
}) => {
  await mockSharedTrip(page, () => ({
    status: 200,
    body: activeTrip(null),
  }));

  await page.goto(`/t/${TOKEN}`);

  await expect(page.getByRole("status")).toHaveText("Waiting for location");
  await expect(page.getByRole("img", { name: "Google map of the shared trip" })).toBeVisible();
  await expect(page.getByText(/Last updated/i)).toHaveCount(0);
});

test("ended links show only the ended state and no map coordinates", async ({ page }) => {
  await mockSharedTrip(page, () => ({
    status: 200,
    body: { status: "ended" },
  }));

  await page.goto(`/t/${TOKEN}`);

  await expect(page.getByRole("status")).toHaveText("Trip ended");
  await expect(page.getByTestId("trip-map")).toHaveCount(0);
  await expect(page.getByText("37.7749")).toHaveCount(0);
});

test("invalid tokens show a generic unavailable state without trip details", async ({
  page,
}) => {
  await mockSharedTrip(page, () => ({
    status: 404,
    body: { error: "Trip not found" },
  }));

  await page.goto("/t/not-a-valid-token");

  await expect(page.getByRole("status")).toHaveText("Trip unavailable");
  await expect(page.getByTestId("trip-map")).toHaveCount(0);
  await expect(page.getByText("Trip not found")).toHaveCount(0);
});

test("a later 404 clears previously rendered trip details", async ({ page }) => {
  const now = new Date();
  await page.clock.pauseAt(now);
  const requests = await mockSharedTrip(page, (call) => call === 1
    ? {
      status: 200,
      body: activeTrip(now.toISOString()),
    }
    : {
      status: 404,
      body: { error: "Trip not found" },
    });

  await page.goto(`/t/${TOKEN}`);
  await expect(page.getByRole("status")).toHaveText("Live");
  await expect(page.getByText(/Last updated/i)).toBeVisible();
  await expect(page.getByTestId("trip-map")).toBeVisible();

  await page.clock.fastForward(10_000);
  await expect.poll(() => requests.length).toBe(2);

  await expect(page.getByRole("status")).toHaveText("Trip unavailable");
  await expect(page.getByText(/Last updated/i)).toHaveCount(0);
  await expect(page.getByTestId("trip-map")).toHaveCount(0);
});

test("a network failure clears previously rendered trip details", async ({ page }) => {
  const now = new Date();
  await page.clock.pauseAt(now);
  await installFakeGoogleMaps(page);
  const requests: Request[] = [];
  await page.route("**/functions/v1/get-shared-trip", async (route) => {
    requests.push(route.request());
    if (requests.length === 1) {
      await respondWith(route, 200, activeTrip(now.toISOString()));
    } else {
      await route.abort("failed");
    }
  });

  await page.goto(`/t/${TOKEN}`);
  await expect(page.getByRole("status")).toHaveText("Live");
  await expect(page.getByText(/Last updated/i)).toBeVisible();
  await expect(page.getByTestId("trip-map")).toBeVisible();

  await page.clock.fastForward(10_000);
  await expect.poll(() => requests.length).toBe(2);

  await expect(page.getByRole("status")).toHaveText("Trip unavailable");
  await expect(page.getByText(/Last updated/i)).toHaveCount(0);
  await expect(page.getByTestId("trip-map")).toHaveCount(0);
});

test("the viewer polls every ten seconds and replaces position with the latest response", async ({
  page,
}) => {
  const firstPosition = { latitude: 40.7128, longitude: -74.006 };
  const nextPosition = { latitude: 40.7138, longitude: -74.005 };
  const requests = await mockSharedTrip(page, (call) => ({
    status: 200,
    body: call < 3
      ? activeTrip(
        new Date().toISOString(),
        call === 1 ? firstPosition : nextPosition,
      )
      : activeTrip(null),
  }));

  await page.goto(`/t/${TOKEN}`);
  await expect.poll(async () => page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .some((marker) => marker.title === "Current position"
        && marker.latitude === 40.7128),
  )).toBe(true);
  await expect.poll(() => requests.length, { timeout: 12_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(async () => page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .find((marker) => marker.title === "Current position")?.latitude,
  )).toBe(nextPosition.latitude);
  await expect.poll(() => requests.length, { timeout: 12_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("status")).toHaveText("Waiting for location");
  await expect(page.getByText(/Last updated/i)).toHaveCount(0);
  const mapCount = await page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.mapCount,
  );
  expect(mapCount).toBe(1);
  const currentMarker = await page.evaluate(
    () => (window as unknown as { __testGoogleMaps: FakeMapState }).__testGoogleMaps.markers
      .find((marker) => marker.title === "Current position"),
  );
  expect(currentMarker?.visible).toBe(false);
  expect(currentMarker?.latitude).toBe(origin.latitude);
});
