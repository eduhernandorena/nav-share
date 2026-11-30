import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockClient, mockCreateClient } = vi.hoisted(() => {
  const auth = {
    getSession: vi.fn(),
    signInAnonymously: vi.fn(),
    signOut: vi.fn(),
  };
  const client = { auth };
  return {
    mockAuth: auth,
    mockClient: client,
    mockCreateClient: vi.fn(() => client),
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: mockCreateClient,
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

vi.mock("react-native-url-polyfill/auto", () => ({}));

import { ensureAnonymousSession } from "./supabase";

describe("anonymous traveler authentication", () => {
  beforeEach(() => {
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "public-anon-key");
    mockCreateClient.mockClear();
    mockAuth.getSession.mockReset();
    mockAuth.signInAnonymously.mockReset();
    mockAuth.signOut.mockReset();
  });

  it("creates and reuses an anonymous session", async () => {
    const session = { user: { is_anonymous: true } };
    mockAuth.getSession
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockResolvedValueOnce({ data: { session }, error: null });
    mockAuth.signInAnonymously.mockResolvedValue({
      data: { session },
      error: null,
    });

    await expect(ensureAnonymousSession()).resolves.toBe(session);
    await expect(ensureAnonymousSession()).resolves.toBe(session);

    expect(mockAuth.signInAnonymously).toHaveBeenCalledOnce();
    expect(mockCreateClient).toHaveBeenCalledWith(
      "https://project.supabase.co",
      "public-anon-key",
      expect.objectContaining({
        auth: expect.objectContaining({ persistSession: true }),
      }),
    );
  });
});
