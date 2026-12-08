/**
 * Secure device session storage backed by expo-secure-store (Android Keystore / iOS Keychain).
 *
 * Security rules:
 * - Never store passwords or OTPs.
 * - Never log session tokens or personal/bank details.
 */
import * as SecureStore from "expo-secure-store";
import type { Id, SessionRole } from "../types/api";

const KEYS = {
  token: "cp_session_token",
  role: "cp_user_role",
  partnerId: "cp_partner_id",
  userName: "cp_user_name",
  rememberedIdentifier: "cp_remembered_identifier",
} as const;

export interface StoredSession {
  token: string;
  role: SessionRole | null;
  partnerId: Id<"channelPartners"> | null;
  userName: string | null;
}

export async function readStoredSession(): Promise<StoredSession> {
  try {
    const [token, role, partnerId, userName] = await Promise.all([
      SecureStore.getItemAsync(KEYS.token),
      SecureStore.getItemAsync(KEYS.role),
      SecureStore.getItemAsync(KEYS.partnerId),
      SecureStore.getItemAsync(KEYS.userName),
    ]);
    return {
      token: token ?? "",
      role: (role as SessionRole | null) ?? null,
      partnerId: (partnerId as Id<"channelPartners"> | null) ?? null,
      userName: userName ?? null,
    };
  } catch {
    return { token: "", role: null, partnerId: null, userName: null };
  }
}

export async function saveStoredSession(session: {
  token: string;
  role: SessionRole;
  partnerId?: string;
  userName?: string;
}): Promise<void> {
  const ops: Promise<void>[] = [
    SecureStore.setItemAsync(KEYS.token, session.token),
    SecureStore.setItemAsync(KEYS.role, session.role),
  ];
  if (session.partnerId) {
    ops.push(SecureStore.setItemAsync(KEYS.partnerId, session.partnerId));
  }
  if (session.userName) {
    ops.push(SecureStore.setItemAsync(KEYS.userName, session.userName));
  }
  await Promise.all(ops);
}

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.token).catch(() => {}),
    SecureStore.deleteItemAsync(KEYS.role).catch(() => {}),
    SecureStore.deleteItemAsync(KEYS.partnerId).catch(() => {}),
    SecureStore.deleteItemAsync(KEYS.userName).catch(() => {}),
  ]);
}

export async function readRememberedIdentifier(): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(KEYS.rememberedIdentifier)) ?? "";
  } catch {
    return "";
  }
}

export async function saveRememberedIdentifier(identifier: string | null): Promise<void> {
  try {
    if (identifier && identifier.trim()) {
      await SecureStore.setItemAsync(KEYS.rememberedIdentifier, identifier.trim());
    } else {
      await SecureStore.deleteItemAsync(KEYS.rememberedIdentifier);
    }
  } catch {
    // Ignore storage errors
  }
}
