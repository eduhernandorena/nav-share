import "react-native-url-polyfill/auto";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";

let client: SupabaseClient | undefined;

function getSupabaseClient(): SupabaseClient {
  if (client) return client;

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonymousKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonymousKey) {
    throw new Error("Supabase mobile configuration is missing");
  }

  client = createClient(url, anonymousKey, {
    auth: {
      storage: {
        getItem: (key) => SecureStore.getItemAsync(key),
        setItem: (key, value) => SecureStore.setItemAsync(key, value),
        removeItem: (key) => SecureStore.deleteItemAsync(key),
      },
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}

export async function ensureAnonymousSession(): Promise<Session> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;

  if (data.session?.user.is_anonymous) {
    return data.session;
  }
  if (data.session) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw signOutError;
  }

  const { data: anonymousData, error: anonymousError } =
    await supabase.auth.signInAnonymously();
  if (anonymousError) throw anonymousError;
  if (!anonymousData.session?.user.is_anonymous) {
    throw new Error("Unable to create an anonymous traveler session");
  }
  return anonymousData.session;
}

export { getSupabaseClient };
