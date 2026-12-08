import { beforeEach, describe, expect, it, vi } from "vitest";

const storeMap = new Map<string, string>();

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (key: string) => storeMap.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    storeMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    storeMap.delete(key);
  }),
}));

import { errorMessage } from "../api/errors";
import {
  clearStoredSession,
  readRememberedIdentifier,
  readStoredSession,
  saveRememberedIdentifier,
  saveStoredSession,
} from "../auth/sessionStorage";

describe("secure session storage & sanitized error messages", () => {
  beforeEach(() => {
    storeMap.clear();
  });

  it("stores session metadata in SecureStore without storing passwords or OTPs", async () => {
    await saveStoredSession({
      token: "sess_test_12345",
      role: "channel_partner",
      partnerId: "cp_partner_01",
      userName: "Manju Agency",
    });

    const loaded = await readStoredSession();
    expect(loaded.token).toBe("sess_test_12345");
    expect(loaded.role).toBe("channel_partner");
    expect(loaded.partnerId).toBe("cp_partner_01");
    expect(loaded.userName).toBe("Manju Agency");

    const keys = Array.from(storeMap.keys());
    expect(keys.some((k) => /password|otp|pin/i.test(k))).toBe(false);
  });

  it("clears all session keys on logout without dropping remembered non-secret identifier if explicitly saved", async () => {
    await saveStoredSession({
      token: "sess_abc",
      role: "channel_partner",
      partnerId: "cp_01",
    });
    await saveRememberedIdentifier("9876543210");

    await clearStoredSession();

    const loaded = await readStoredSession();
    expect(loaded.token).toBe("");
    expect(loaded.role).toBeNull();
    expect(loaded.partnerId).toBeNull();
    expect(await readRememberedIdentifier()).toBe("9876543210");
  });

  it("strips internal Convex prefixes and maps auth error codes cleanly", () => {
    const convexWrapped =
      '[CONVEX M(cpAuth:loginWithOtp)] [Request ID: 9817abcdef] Server Error Uncaught Error: Invalid OTP code. at handler (convex/cpAuth.ts:120:9)';
    expect(errorMessage(new Error(convexWrapped))).toBe("Invalid OTP code.");
    expect(errorMessage(new Error("SESSION_EXPIRED"))).toBe(
      "Your session has expired. Please sign in again.",
    );
    expect(errorMessage(new Error("ACCOUNT_SUSPENDED"))).toContain("suspended");
  });
});
