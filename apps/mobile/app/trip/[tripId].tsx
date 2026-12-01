import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getLocationFreshness } from "../../src/features/trip/tripLifecycle";
import { clearActiveTrip, readActiveTrip, type ActiveTripRecord } from "../../src/features/trip/tripStorage";
import { endTrip } from "../../src/services/endTripRetry";
import { buildNavigationUrl } from "../../src/services/navigationLinks";
import { shareTripLink } from "../../src/services/shareTripLink";

function locationLabel(activeTrip: ActiveTripRecord): string {
  const freshness = getLocationFreshness(activeTrip.lastLocationAt);
  if (freshness === "live") return "Location is live";
  if (freshness === "stale") return "Location is stale";
  return "Location unavailable";
}

export default function ActiveTripScreen() {
  const router = useRouter();
  const { tripId: routeTripId } = useLocalSearchParams<{ tripId: string }>();
  const tripId = Array.isArray(routeTripId) ? routeTripId[0] : routeTripId;
  const [activeTrip, setActiveTrip] = useState<ActiveTripRecord | null>(null);
  const [isEnding, setIsEnding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [endStatus, setEndStatus] = useState<"confirmed" | "pending" | null>(null);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const savedTrip = await readActiveTrip();
      if (savedTrip && savedTrip.tripId === tripId) {
        setActiveTrip(savedTrip);
      } else {
        setActiveTrip(null);
      }
    } catch {
      setActiveTrip(null);
    } finally {
      setIsLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 5_000);
    return () => clearInterval(interval);
  }, [refresh]);

  async function onShareAgain() {
    if (!activeTrip) return;
    try {
      await shareTripLink(activeTrip.shareUrl);
      setMessage("");
    } catch {
      setMessage("The share sheet could not be opened. Try again.");
    }
  }

  async function onNavigate(provider: "waze" | "google-maps") {
    if (!activeTrip) return;
    try {
      await Linking.openURL(buildNavigationUrl(provider, activeTrip.destination));
      setMessage("");
    } catch {
      setMessage("The navigation app could not be opened. Try again.");
    }
  }

  async function onEndTrip() {
    if (!activeTrip || isEnding) return;
    const activeTripId = activeTrip.tripId;
    setIsEnding(true);
    setEndStatus("pending");
    setActiveTrip(null);
    setMessage("");
    try {
      const result = await endTrip(activeTripId);
      setEndStatus(result.status);
    } catch {
      await clearActiveTrip(activeTripId);
      setEndStatus("pending");
    } finally {
      setIsEnding(false);
    }
  }

  if (endStatus) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>TRIP ENDED</Text>
          <Text style={styles.title}>Your trip has ended</Text>
          <Text style={styles.body}>
            {endStatus === "confirmed"
              ? "Location updates have stopped and the link is revoked."
              : "Location updates have stopped on this device. Revocation is pending and will retry when this app is open and online."}
          </Text>
          <Pressable onPress={() => router.replace("/")} style={styles.button}>
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Loading trip…</Text>
        </View>
      </View>
    );
  }

  if (!activeTrip) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Trip unavailable</Text>
          <Text style={styles.body}>
            This trip is no longer active on this device.
          </Text>
          <Pressable onPress={() => router.replace("/")} style={styles.button}>
            <Text style={styles.buttonText}>Back to start</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const freshness = getLocationFreshness(activeTrip.lastLocationAt);
  const statusColor =
    freshness === "live" ? "#147a50" : freshness === "stale" ? "#976311" : "#6b7785";

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>LIVE TRIP LINK</Text>
        <Text style={styles.title}>Trip in progress</Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.status, { color: statusColor }]}>
            {locationLabel(activeTrip)}
          </Text>
        </View>
        <Text style={styles.body}>
          {freshness === "live"
            ? "Your latest location update is recent."
            : freshness === "stale"
              ? "The latest update is more than 30 seconds old. Recipients will not see it as live."
              : "Waiting for the first location update. The link will not show a live position yet."}
        </Text>
        <View style={styles.destination}>
          <Text style={styles.destinationLabel}>Destination</Text>
          <Text style={styles.coordinates}>
            {activeTrip.destination.latitude.toFixed(5)}, {activeTrip.destination.longitude.toFixed(5)}
          </Text>
        </View>
        <Text style={styles.destinationLabel}>Navigate with</Text>
        <View style={styles.navigationRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onNavigate("waze")}
            style={styles.navigationButton}
          >
            <Text style={styles.navigationButtonText}>Waze</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onNavigate("google-maps")}
            style={styles.navigationButton}
          >
            <Text style={styles.navigationButtonText}>Google Maps</Text>
          </Pressable>
        </View>
        <Pressable onPress={onShareAgain} style={styles.button}>
          <Text style={styles.buttonText}>Share link again</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isEnding }}
          disabled={isEnding}
          onPress={onEndTrip}
          style={styles.endButton}
        >
          <Text style={styles.endButtonText}>
            {isEnding ? "Ending trip…" : "End trip"}
          </Text>
        </Pressable>
        {message ? <Text style={styles.error}>{message}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    backgroundColor: "#f4f7fb",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    maxWidth: 520,
    padding: 24,
    shadowColor: "#20344c",
    shadowOpacity: 0.07,
    shadowRadius: 16,
    width: "100%",
    elevation: 3,
  },
  eyebrow: { color: "#496a93", fontSize: 12, fontWeight: "700", letterSpacing: 1.7 },
  title: { color: "#172638", fontSize: 28, fontWeight: "800", marginTop: 8 },
  statusRow: { alignItems: "center", flexDirection: "row", marginTop: 20 },
  statusDot: { borderRadius: 5, height: 10, marginRight: 8, width: 10 },
  status: { fontSize: 15, fontWeight: "700" },
  body: { color: "#596a7b", fontSize: 15, lineHeight: 23, marginTop: 12 },
  destination: {
    backgroundColor: "#f5f8fc",
    borderRadius: 12,
    marginTop: 22,
    padding: 16,
  },
  destinationLabel: { color: "#617387", fontSize: 12, fontWeight: "700" },
  coordinates: { color: "#20344c", fontSize: 16, fontWeight: "600", marginTop: 5 },
  navigationRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  navigationButton: {
    alignItems: "center",
    backgroundColor: "#eaf1fb",
    borderRadius: 12,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  navigationButtonText: { color: "#2167d5", fontSize: 15, fontWeight: "700" },
  button: {
    alignItems: "center",
    backgroundColor: "#2167d5",
    borderRadius: 12,
    justifyContent: "center",
    minHeight: 50,
    marginTop: 24,
  },
  buttonText: { color: "#ffffff", fontSize: 15, fontWeight: "700" },
  endButton: {
    alignItems: "center",
    backgroundColor: "#fff1f0",
    borderRadius: 12,
    justifyContent: "center",
    minHeight: 48,
    marginTop: 12,
  },
  endButtonText: { color: "#a63b34", fontSize: 15, fontWeight: "700" },
  error: { color: "#9b3434", fontSize: 14, marginTop: 14 },
});
