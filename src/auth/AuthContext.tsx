import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useMutation, useQuery } from "convex/react";
import { fn } from "../api/functions";
import { setAirixSessionTokenProvider } from "../api/airixClient";
import type { Id, LeadAccessDecision, Partner, SessionRole } from "../types/api";
import { clearStoredSession, readStoredSession, saveStoredSession } from "./sessionStorage";

export type AuthStatus = "bootstrapping" | "unauthenticated" | "authenticated";

interface AuthContextValue {
  status: AuthStatus;
  token: string;
  partner: Partner | null;
  /** cpAuth:getSessionUser's lead-submission decision, when the backend provides it. */
  leadAccess: LeadAccessDecision | null;
  partnerId: Id<"channelPartners"> | undefined;
  isSessionValidating: boolean;
  sessionError: string | null;
  signInWithSession: (session: {
    token: string;
    role: SessionRole;
    partnerId?: string;
    userName?: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  status: "bootstrapping",
  token: "",
  partner: null,
  leadAccess: null,
  partnerId: undefined,
  isSessionValidating: false,
  sessionError: null,
  signInWithSession: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState("");
  const [storedPartnerId, setStoredPartnerId] = useState<Id<"channelPartners"> | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const logoutMutation = useMutation(fn.auth.logoutSession);

  // Keep airixClient synchronized with the current in-memory token without touching plain storage.
  useEffect(() => {
    setAirixSessionTokenProvider(() => token);
  }, [token]);

  useEffect(() => {
    let active = true;
    readStoredSession()
      .then((stored) => {
        if (!active) return;
        setToken(stored.token);
        setStoredPartnerId(stored.partnerId);
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Validate stored token with authoritative backend cpAuth:getSessionUser
  const session = useQuery(fn.auth.getSessionUser, ready && token ? { token } : "skip");

  const clearingRef = useRef(false);

  const clearInvalidSession = useCallback(async (reason?: string) => {
    if (clearingRef.current) return;
    clearingRef.current = true;
    try {
      await clearStoredSession();
      setToken("");
      setStoredPartnerId(null);
      if (reason) setSessionError(reason);
    } finally {
      clearingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ready || !token) return;
    if (session === null) {
      void clearInvalidSession("Your session expired or was signed out. Please sign in again.");
      return;
    }
    if (session && session.role !== "channel_partner") {
      // Mobile app is strictly for Channel Partners; reject internal staff sessions safely.
      void clearInvalidSession("Internal staff accounts must sign in on the AIRIX CRM platform.");
    }
  }, [ready, token, session, clearInvalidSession]);

  // Re-check SecureStore token validity on foreground transition if needed
  const appStateRef = useRef<string>(AppState.currentState || "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const wasBackground = appStateRef.current.match(/inactive|background/);
      appStateRef.current = nextState || "active";
      if (wasBackground && nextState === "active" && token && session === null) {
        void clearInvalidSession("Your session has expired. Please sign in again.");
      }
    });
    return () => sub.remove();
  }, [token, session, clearInvalidSession]);

  const signInWithSession = useCallback(
    async (next: { token: string; role: SessionRole; partnerId?: string; userName?: string }) => {
      if (next.role !== "channel_partner") {
        throw new Error("Internal CPM and Administrative staff must sign in via the AIRIX Platform.");
      }
      setSessionError(null);
      await saveStoredSession(next);
      setStoredPartnerId((next.partnerId as Id<"channelPartners"> | undefined) ?? null);
      setToken(next.token);
    },
    [],
  );

  const signOut = useCallback(async () => {
    const activeToken = token;
    setSessionError(null);
    setToken("");
    setStoredPartnerId(null);
    await clearStoredSession();
    if (activeToken) {
      try {
        await logoutMutation({ token: activeToken });
      } catch {
        // Local session is already cleared; ignore network errors during logout.
      }
    }
  }, [token, logoutMutation]);

  const partner = session?.role === "channel_partner" ? session.partner : null;
  // The server's lead-submission decision; null on backends that do not send it yet.
  const leadAccess = session?.role === "channel_partner" ? (session.leadAccess ?? null) : null;
  const partnerId = (partner?._id ?? storedPartnerId ?? undefined) as Id<"channelPartners"> | undefined;

  let status: AuthStatus = "unauthenticated";
  if (!ready) {
    status = "bootstrapping";
  } else if (!token) {
    status = "unauthenticated";
  } else if (session === undefined) {
    status = "bootstrapping";
  } else if (session === null || session.role !== "channel_partner") {
    status = "unauthenticated";
  } else {
    status = "authenticated";
  }

  return (
    <AuthContext.Provider
      value={{
        status,
        token,
        partner,
        leadAccess,
        partnerId,
        isSessionValidating: Boolean(ready && token && session === undefined),
        sessionError,
        signInWithSession,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
