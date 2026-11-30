import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { isValidCoordinates, type Coordinates } from "../../../packages/contracts/src/trip";
import { startBackgroundLocation } from "../src/location/backgroundLocation";
import { createTripLifecycle } from "../src/features/trip/tripLifecycle";
import { saveActiveTrip, readActiveTrip } from "../src/features/trip/tripStorage";
import { endTrip } from "../src/services/endTripRetry";
import { shareTripLink } from "../src/services/shareTripLink";
import { startTrip } from "../src/services/tripApi";

const lifecycle = createTripLifecycle({
  requestForegroundPermission: async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    return permission.granted && permission.android?.accuracy !== "coarse";
  },
  requestBackgroundPermission: async () => {
    const permission = await Location.requestBackgroundPermissionsAsync();
    const foreground = await Location.getForegroundPermissionsAsync();
    return permission.granted && foreground.android?.accuracy !== "coarse";
  },
  getCurrentPosition: async () => {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      coordinates: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      },
      accuracy: position.coords.accuracy,
    };
  },
  createTrip: startTrip,
  saveActiveTrip,
  startBackgroundLocation,
  shareTripLink,
  endTrip,
});

function parseDestination(latitude: string, longitude: string): Coordinates | null {
  const parsed = { latitude: Number(latitude), longitude: Number(longitude) };
  return latitude.trim() && longitude.trim() && isValidCoordinates(parsed)
    ? parsed
    : null;
}

function blockedMessage(reason: string): string {
  switch (reason) {
    case "consent-required":
      return "Please agree before starting a shared trip.";
    case "invalid-destination":
      return "Enter a valid destination latitude and longitude.";
    case "foreground-permission-required":
      return "Allow location while using the app to start sharing.";
    case "background-permission-required":
      return "Allow background location so updates can continue while you navigate.";
    default:
      return "Your current location is unavailable. Check location services and try again.";
  }
}

export default function TravelerScreen() {
  const router = useRouter();
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [hasConsent, setHasConsent] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [message, setMessage] = useState("");
  const destination = useMemo(
    () => parseDestination(latitude, longitude),
    [latitude, longitude],
  );

  useEffect(() => {
    let active = true;
    void readActiveTrip().then((trip) => {
      if (active && trip) router.replace(`/trip/${encodeURIComponent(trip.tripId)}`);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [router]);

  async function onStartTrip() {
    if (!destination) {
      setMessage(blockedMessage("invalid-destination"));
      return;
    }

    setIsStarting(true);
    setMessage("");
    try {
      const result = await lifecycle.startTrip(destination, hasConsent);
      if (result.status === "blocked") {
        setMessage(blockedMessage(result.reason));
        return;
      }
      router.replace(`/trip/${encodeURIComponent(result.tripId)}`);
    } catch {
      setMessage("We could not start sharing. Check your connection and try again.");
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>LIVE TRIP LINK</Text>
        <Text style={styles.title}>Share your journey</Text>
        <Text style={styles.description}>
          Start from your current location, add a destination, then share a
          private link with people you choose.
        </Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Where are you heading?</Text>
          <Text style={styles.label}>Destination latitude</Text>
          <TextInput
            accessibilityLabel="Destination latitude"
            autoCapitalize="none"
            keyboardType="numbers-and-punctuation"
            onChangeText={setLatitude}
            placeholder="e.g. 40.7128"
            placeholderTextColor="#8291a3"
            style={styles.input}
            value={latitude}
          />
          <Text style={styles.label}>Destination longitude</Text>
          <TextInput
            accessibilityLabel="Destination longitude"
            autoCapitalize="none"
            keyboardType="numbers-and-punctuation"
            onChangeText={setLongitude}
            placeholder="e.g. -74.0060"
            placeholderTextColor="#8291a3"
            style={styles.input}
            value={longitude}
          />
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: hasConsent }}
          onPress={() => setHasConsent((consented) => !consented)}
          style={styles.consentRow}
        >
          <View style={[styles.checkbox, hasConsent && styles.checkboxChecked]}>
            {hasConsent ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.consentText}>
            I agree to share my location with anyone who receives this link.
          </Text>
        </Pressable>

        <Text style={styles.privacy}>
          Your location is requested only after you start. Only the latest
          position is kept, and ending the trip stops local updates immediately.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isStarting }}
          disabled={isStarting}
          onPress={onStartTrip}
          style={[styles.button, isStarting && styles.buttonDisabled]}
        >
          {isStarting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Start trip and share</Text>
          )}
        </Pressable>
        {message ? (
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {message}
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#f4f7fb" },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 36,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center",
  },
  eyebrow: { color: "#496a93", fontSize: 12, fontWeight: "700", letterSpacing: 1.8 },
  title: { color: "#172638", fontSize: 32, fontWeight: "800", marginTop: 8 },
  description: { color: "#526273", fontSize: 16, lineHeight: 24, marginTop: 10 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    marginTop: 28,
    padding: 20,
    shadowColor: "#20344c",
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 2,
  },
  sectionTitle: { color: "#172638", fontSize: 18, fontWeight: "700", marginBottom: 16 },
  label: { color: "#526273", fontSize: 13, fontWeight: "600", marginBottom: 7, marginTop: 4 },
  input: {
    backgroundColor: "#f6f8fb",
    borderColor: "#dce4ed",
    borderRadius: 10,
    borderWidth: 1,
    color: "#172638",
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  consentRow: { alignItems: "center", flexDirection: "row", marginTop: 22 },
  checkbox: {
    alignItems: "center",
    borderColor: "#7d8da0",
    borderRadius: 5,
    borderWidth: 1,
    height: 22,
    justifyContent: "center",
    marginRight: 12,
    width: 22,
  },
  checkboxChecked: { backgroundColor: "#2167d5", borderColor: "#2167d5" },
  checkmark: { color: "#ffffff", fontSize: 15, fontWeight: "700" },
  consentText: { color: "#27394d", flex: 1, fontSize: 14, lineHeight: 20 },
  privacy: { color: "#697a8c", fontSize: 12, lineHeight: 18, marginTop: 14 },
  button: {
    alignItems: "center",
    backgroundColor: "#2167d5",
    borderRadius: 12,
    justifyContent: "center",
    minHeight: 52,
    marginTop: 24,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  message: { color: "#9b3434", fontSize: 14, lineHeight: 20, marginTop: 14 },
});
