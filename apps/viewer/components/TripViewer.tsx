"use client";

import { useEffect, useState } from "react";
import type { SharedTrip } from "../../../packages/contracts/src/trip";
import { TripMap } from "./TripMap";
import { TripStatus, type TripStatusKind } from "./TripStatus";
import { getFreshness } from "../src/locationFreshness";
import { fetchSharedTrip } from "../src/sharedTripApi";

const POLL_INTERVAL_MS = 10_000;

interface TripViewerProps {
  token: string;
}

export function TripViewer({ token }: TripViewerProps) {
  const [trip, setTrip] = useState<SharedTrip | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let disposed = false;
    let inFlight = false;

    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const sharedTrip = await fetchSharedTrip(token);
        if (disposed) return;
        setTrip(sharedTrip);
        if (sharedTrip.status === "ended") {
          setLastUpdatedAt(null);
        } else if (sharedTrip.location) {
          setLastUpdatedAt(sharedTrip.location.recordedAt);
        } else {
          setLastUpdatedAt(null);
        }
        setLoadState("ready");
      } catch {
        if (!disposed) {
          setTrip(null);
          setLastUpdatedAt(null);
          setLoadState("failed");
        }
      } finally {
        inFlight = false;
        if (!disposed) setNow(new Date());
      }
    };

    void refresh();
    const timer = window.setInterval(() => {
      setNow(new Date());
      void refresh();
    }, POLL_INTERVAL_MS);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [token]);

  const liveLocationTimestamp = trip?.status === "active"
    ? trip.location?.recordedAt ?? null
    : null;

  useEffect(() => {
    if (
      !liveLocationTimestamp
      || getFreshness(liveLocationTimestamp, now) !== "live"
    ) {
      return;
    }

    const expiresAt = Date.parse(liveLocationTimestamp) + 30_001;
    const timer = window.setTimeout(
      () => setNow(new Date()),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [liveLocationTimestamp, now]);

  let status: TripStatusKind = "loading";
  let currentPosition = null;
  let activeTrip: Extract<SharedTrip, { status: "active" }> | null = null;

  if (trip?.status === "ended") {
    status = "ended";
  } else if (trip?.status === "active") {
    activeTrip = trip;
    const locationFreshness = trip.location
      ? getFreshness(trip.location.recordedAt, now)
      : lastUpdatedAt
        ? getFreshness(lastUpdatedAt, now) === "unavailable"
          ? "unavailable"
          : "stale"
        : "unavailable";
    status = locationFreshness;
    if (locationFreshness === "live" && trip.location) {
      currentPosition = trip.location.coordinates;
    }
  } else if (loadState === "failed") {
    status = "not-found";
  }

  return (
    <main className="viewer-shell">
      <article className="viewer-card">
        <header className="viewer-header">
          <h1>Live trip</h1>
          <p>Follow the journey with location updates shared by the traveler.</p>
        </header>

        <TripStatus
          status={status}
          recordedAt={lastUpdatedAt}
          now={now}
        />

        {activeTrip && (
          <>
            <div className="trip-summary">
              <span>Trip route</span>
              <strong>Origin to destination</strong>
            </div>
            <TripMap
              origin={activeTrip.origin}
              destination={activeTrip.destination}
              currentPosition={currentPosition}
            />
            <p className="privacy-note">
              The current position is shown only while its update is less than 30 seconds old.
            </p>
          </>
        )}

        {status === "ended" && (
          <p className="viewer-message">
            This trip has ended. Its origin, destination, and location are no longer available.
          </p>
        )}
        {status === "not-found" && (
          <p className="viewer-message">
            This trip link is invalid or no longer available.
          </p>
        )}
      </article>
    </main>
  );
}
