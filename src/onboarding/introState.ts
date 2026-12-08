import { useCallback, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";

/** Set once the first-launch introduction has been completed on this device. */
const INTRO_SEEN_KEY = "cp_intro_seen_v1";

export type IntroState = "loading" | "show" | "done";

/**
 * Local-only flag for the first-launch walkthrough. A read failure counts as "seen", so a
 * storage problem never blocks sign-in.
 */
export function useIntroState() {
  const [state, setState] = useState<IntroState>("loading");

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(INTRO_SEEN_KEY)
      .then((v) => alive && setState(v === "1" ? "done" : "show"))
      .catch(() => alive && setState("done"));
    return () => {
      alive = false;
    };
  }, []);

  const markDone = useCallback(() => {
    setState("done");
    SecureStore.setItemAsync(INTRO_SEEN_KEY, "1").catch(() => {});
  }, []);

  return { state, markDone };
}
