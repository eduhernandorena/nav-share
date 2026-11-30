import { useEffect } from "react";
import { Stack } from "expo-router";
import { startPendingEndRetryWorker } from "../src/services/endTripRetry";

export default function RootLayout() {
  useEffect(() => startPendingEndRetryWorker(), []);

  return <Stack screenOptions={{ headerShown: false }} />;
}
