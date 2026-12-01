import type { LocationFreshness } from "../src/locationFreshness";

export type TripStatusKind =
  | LocationFreshness
  | "ended"
  | "not-found"
  | "loading";

interface TripStatusProps {
  status: TripStatusKind;
  recordedAt: string | null;
  now: Date;
}

const STATUS_LABELS: Record<TripStatusKind, string> = {
  live: "Live",
  stale: "Location is stale",
  unavailable: "Waiting for location",
  ended: "Trip ended",
  "not-found": "Trip unavailable",
  loading: "Loading trip",
};

function formatAge(recordedAt: string, now: Date): string | null {
  const timestamp = Date.parse(recordedAt);
  const currentTime = now.getTime();
  if (!Number.isFinite(timestamp) || !Number.isFinite(currentTime) || timestamp > currentTime) {
    return null;
  }

  const seconds = Math.floor((currentTime - timestamp) / 1_000);
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

export function TripStatus({ status, recordedAt, now }: TripStatusProps) {
  const age = recordedAt ? formatAge(recordedAt, now) : null;

  return (
    <div className="trip-status-block">
      <p className={`trip-status trip-status--${status}`} role="status">
        <span className="trip-status__dot" aria-hidden="true" />
        {STATUS_LABELS[status]}
      </p>
      {age && (
        <p className="last-updated">
          <time dateTime={recordedAt ?? undefined}>Last updated {age}</time>
        </p>
      )}
    </div>
  );
}
