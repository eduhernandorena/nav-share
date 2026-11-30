import type {
  StartTripInput,
  UpdateLocationInput,
} from "../../../../packages/contracts/src/trip";
import { ensureAnonymousSession, getSupabaseClient } from "./supabase";

interface StartedTrip {
  tripId: string;
  shareUrl: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function startTrip(input: StartTripInput): Promise<StartedTrip> {
  await ensureAnonymousSession();
  const { data, error } = await getSupabaseClient().functions.invoke<unknown>(
    "start-trip",
    { body: input },
  );
  if (error) throw error;
  if (
    !isRecord(data) ||
    typeof data.tripId !== "string" ||
    typeof data.shareUrl !== "string"
  ) {
    throw new Error("The server returned an invalid trip response");
  }

  const shareUrl = new URL(data.shareUrl);
  if (shareUrl.protocol !== "https:") {
    throw new Error("The server returned an insecure trip link");
  }
  return { tripId: data.tripId, shareUrl: shareUrl.toString() };
}

export async function updateTripLocation(
  input: UpdateLocationInput,
): Promise<"updated" | "ignored"> {
  await ensureAnonymousSession();
  const { data, error } = await getSupabaseClient().functions.invoke<unknown>(
    "update-location",
    { body: input },
  );
  if (error) throw error;
  if (!isRecord(data) || (data.status !== "updated" && data.status !== "ignored")) {
    throw new Error("The server did not accept the location update");
  }
  return data.status;
}

export async function endTripOnServer(tripId: string): Promise<void> {
  await ensureAnonymousSession();
  const { data, error } = await getSupabaseClient().functions.invoke<unknown>(
    "end-trip",
    { body: { tripId } },
  );
  if (error) throw error;
  if (!isRecord(data) || data.status !== "ended") {
    throw new Error("The server did not confirm trip revocation");
  }
}
