import * as SecureStore from "expo-secure-store";
import { normalizeIndianMobile } from "../utils/validation";

/**
 * The mobile number of a registration on this device that is not activated yet, so the
 * activation screen can pick up where the partner left off after the app is closed.
 * Only the number is kept: never a code, a link or a token.
 */
const KEY = "cp_pending_activation_v1";
/** Same lifetime as the activation email link. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function savePendingActivation(mobileNumber: string): Promise<void> {
  const mobile = normalizeIndianMobile(mobileNumber);
  if (mobile.length !== 10) return;
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify({ mobile, savedAt: Date.now() }));
  } catch {
    // Storage is a convenience only.
  }
}

export async function loadPendingActivation(): Promise<string | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { mobile?: unknown; savedAt?: unknown };
    if (typeof parsed.mobile !== "string" || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) {
      await clearPendingActivation();
      return null;
    }
    return normalizeIndianMobile(parsed.mobile).length === 10 ? parsed.mobile : null;
  } catch {
    return null;
  }
}

export async function clearPendingActivation(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // ignore
  }
}
