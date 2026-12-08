/**
 * DEV-ONLY activation harness. Rendered only when `__DEV__` and EXPO_PUBLIC_UI_HARNESS=activation
 * at bundle time, so it is never part of a release bundle.
 *
 * Runs the REAL Register / Activate / Login / ApplicationStatus screens against an in-memory
 * stand-in for the Convex backend that follows the same activation rules as
 * cpActivationOtp.ts (registration sends the first code, newest-code verify, 30 s cooldown,
 * 3 resends per 10-minute session, 3 attempts then 15-minute lockout, pending → accepted
 * delivery). No network calls, no real SMS/WhatsApp. The "simulated inbox" stands in for the
 * partner's phone. Auth is NOT provided, so signing in here never touches a stored session.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ConvexProvider } from "convex/react";
import { getFunctionName } from "convex/server";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Clipboard from "expo-clipboard";
import { ActivateScreen } from "../screens/auth/ActivateScreen";
import { ApplicationStatusScreen } from "../screens/auth/ApplicationStatusScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import type { AuthStackParamList } from "../navigation/types";

const MIN = 60_000;
const TTL = 10 * MIN;
const COOLDOWN = 30_000;
const LOCKOUT = 15 * MIN;
const MAX_RESENDS = 3;
const MAX_ATTEMPTS = 3;
const SEND_MS = 2500;

type Partner = {
  id: string;
  mobile: string;
  email: string;
  contactPerson: string;
  companyName: string;
  status: string;
  hasPassword: boolean;
  emailToken: string;
  lastSentAt: number;
};
type Row = {
  phone: string;
  requestId: string;
  code: string;
  createdAt: number;
  expiresAt: number;
  delivery: "pending" | "accepted" | "failed";
  sms: boolean;
  whatsapp: boolean;
  failedAttempts: number;
  lockedUntil?: number;
  consumedAt?: number;
  resendCount: number;
  sessionStartedAt: number;
};
export type HarnessLog = { at: number; text: string };

const fail = (code: string, message: string, extra: Record<string, unknown> = {}) => ({
  success: false as const,
  code,
  message,
  ...extra,
});
const mask = (m: string) => `+91 ${m.slice(0, 2)}******${m.slice(-2)}`;
const maskEmail = (e: string) => {
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}***@${d}`;
};
const phone10 = (raw: string) => {
  const d = String(raw ?? "").replace(/\D/g, "");
  const last = d.slice(-10);
  return /^[6-9]\d{9}$/.test(last) ? last : null;
};

class FakeBackend {
  partners: Partner[] = [];
  rows: Row[] = [];
  log: HarnessLog[] = [];
  failNextSend = false;
  networkErrorNextCall = false;
  onChange: () => void = () => {};

  private emit(text?: string) {
    if (text) this.log = [{ at: Date.now(), text }, ...this.log].slice(0, 30);
    this.onChange();
  }
  private partnerBy(phone: string) {
    return this.partners.find((p) => p.mobile === phone);
  }
  private latest(phone: string) {
    const rows = this.rows.filter((r) => r.phone === phone);
    return rows[rows.length - 1];
  }
  private eligible(p?: Partner) {
    return Boolean(p && p.status === "activation_pending" && !p.hasPassword);
  }
  /** Inserts a pending code and simulates the provider accepting (or failing) it. */
  private issue(p: Partner, requestId: string, session: Pick<Row, "sessionStartedAt" | "resendCount" | "failedAttempts">) {
    const now = Date.now();
    const row: Row = {
      phone: p.mobile,
      requestId,
      code: String(Math.floor(100000 + Math.random() * 900000)),
      createdAt: now,
      expiresAt: now + TTL,
      delivery: "pending",
      sms: false,
      whatsapp: false,
      ...session,
    };
    this.rows.push(row);
    p.lastSentAt = now;
    const willFail = this.failNextSend;
    this.failNextSend = false;
    this.emit(`code issued (${requestId.startsWith("sys") ? "registration" : "resend"}) – sending…`);
    return new Promise<Row>((resolve) =>
      setTimeout(() => {
        row.delivery = willFail ? "failed" : "accepted";
        row.sms = !willFail;
        row.whatsapp = !willFail;
        this.emit(willFail ? "provider REJECTED the code" : `inbox: SMS+WhatsApp code ${row.code}`);
        resolve(row);
      }, SEND_MS),
    );
  }
  private receipt(row: Row, p: Partner) {
    return {
      success: true as const,
      requestId: row.requestId,
      companyName: p.companyName,
      contactPerson: p.contactPerson,
      maskedMobile: mask(row.phone),
      message: "OTP accepted for delivery via SMS and WhatsApp.",
      expiresAt: row.expiresAt,
      resendAfterSeconds: 30,
      delivery: { sms: row.sms, whatsapp: row.whatsapp },
    };
  }
  private check(args: { mobileNumber: string; otp: string }) {
    const phone = phone10(args.mobileNumber);
    if (!phone || !/^\d{6}$/.test(args.otp)) return { error: fail("INVALID_REQUEST", "Enter a valid mobile number and 6-digit OTP.") };
    const row = this.latest(phone);
    const now = Date.now();
    if (!row) return { error: fail("OTP_EXPIRED", "No active code for this number. Tap Resend OTP to get a new one.") };
    if (row.lockedUntil && row.lockedUntil > now)
      return { error: fail("OTP_LOCKED", "Too many incorrect attempts. Please wait 15 minutes.", { retryAfterSeconds: Math.ceil((row.lockedUntil - now) / 1000) }) };
    if (row.consumedAt || row.expiresAt <= now) return { error: fail("OTP_EXPIRED", "OTP expired or was replaced. Please request a fresh code.") };
    if (row.delivery === "pending") return { error: fail("DELIVERY_PENDING", "Your code is still being sent. Try again in a few seconds.", { retryAfterSeconds: 3 }) };
    if (row.delivery !== "accepted") return { error: fail("DELIVERY_UNAVAILABLE", "OTP has not been accepted for delivery. Please request a fresh code.") };
    const p = this.partnerBy(phone);
    if (!this.eligible(p)) return { error: fail("ACTIVATION_UNAVAILABLE", "Account is no longer awaiting activation. Please contact the CPM desk.") };
    if (row.code !== args.otp) {
      row.failedAttempts += 1;
      const locked = row.failedAttempts >= MAX_ATTEMPTS;
      if (locked) row.lockedUntil = now + LOCKOUT;
      this.emit(`wrong code (${row.failedAttempts}/${MAX_ATTEMPTS})`);
      return {
        error: fail(locked ? "OTP_LOCKED" : "INVALID_OTP", locked ? "Too many incorrect attempts. Please wait 15 minutes." : "Incorrect OTP. Please try again.", {
          attemptsRemaining: Math.max(0, MAX_ATTEMPTS - row.failedAttempts),
        }),
      };
    }
    return { row, partner: p! };
  }

  query(name: string, args: Record<string, unknown>): unknown {
    switch (name) {
      case "cpActivationOtp:getActivationStatus": {
        const phone = phone10(String(args.mobileNumber));
        if (!phone) return { state: "invalid_number" };
        const p = this.partnerBy(phone);
        if (!p) return { state: "not_found" };
        if (["rejected", "suspended", "deactivated"].includes(p.status)) return { state: "blocked", status: p.status };
        if (p.hasPassword || p.status !== "activation_pending") return { state: p.status === "registered" ? "awaiting_screening" : "already_active" };
        const row = this.latest(phone);
        const base = { state: "pending", maskedMobile: mask(phone), maskedEmail: maskEmail(p.email), contactPerson: p.contactPerson };
        if (!row) return { ...base, code: null };
        return {
          ...base,
          code: {
            delivery: row.delivery,
            sms: row.sms,
            whatsapp: row.whatsapp,
            sentAt: row.createdAt,
            expiresAt: row.expiresAt,
            consumed: Boolean(row.consumedAt),
            lockedUntil: row.lockedUntil,
            attemptsRemaining: Math.max(0, MAX_ATTEMPTS - row.failedAttempts),
            resendAvailableAt: Math.max(Math.max(row.createdAt, p.lastSentAt) + COOLDOWN, row.lockedUntil ?? 0),
            resendsUsed: row.resendCount,
            maxResends: MAX_RESENDS,
            sessionEndsAt: row.sessionStartedAt + TTL,
          },
        };
      }
      case "cpAuth:verifyActivationToken": {
        const p = this.partners.find((x) => x.emailToken === args.token);
        if (!p || p.hasPassword) return { valid: false, reason: "This activation link is invalid or has already been used." };
        return { valid: true, partnerId: p.id, companyName: p.companyName, contactPerson: p.contactPerson, mobileNumber: p.mobile, emailId: p.email, status: p.status };
      }
      case "channelPartners:validateReferringEmployee":
        return { valid: false, message: "Referral lookup is not simulated in the harness." };
      case "channelPartners:checkApplicationStatus":
        return null;
      default:
        return undefined;
    }
  }

  async mutation(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case "channelPartners:registerChannelPartner": {
        const mobile = phone10(String(args.mobileNumber));
        if (!mobile) throw new Error("Enter a valid 10-digit Indian mobile number.");
        if (this.partnerBy(mobile)) throw new Error("A partner is already registered with this mobile number. Sign in or activate instead.");
        const p: Partner = {
          id: `harness${this.partners.length + 1}`,
          mobile,
          email: String(args.emailId),
          contactPerson: String(args.contactPerson),
          companyName: String(args.companyName || args.contactPerson),
          status: "activation_pending",
          hasPassword: false,
          emailToken: `act_harness_${this.partners.length + 1}`,
          lastSentAt: 0,
        };
        this.partners.push(p);
        this.emit(`registered +91 ${mobile}; email link token ${p.emailToken}`);
        // Registration schedules the first code itself (cpActivationOtp.sendSystemOtp).
        setTimeout(() => void this.issue(p, `sys_${Date.now()}`, { sessionStartedAt: Date.now(), resendCount: 0, failedAttempts: 0 }), 300);
        return {
          success: true,
          channelPartnerId: p.id,
          companyName: p.companyName,
          contactPerson: p.contactPerson,
          mobileNumber: mobile,
          emailId: p.email,
          status: "activation_pending",
          message: "Registration submitted. An activation email and a 6-digit mobile code have been requested.",
        };
      }
      case "cpActivationOtp:verify": {
        const c = this.check(args as { mobileNumber: string; otp: string });
        this.emit();
        if ("error" in c && c.error) return c.error;
        this.emit("code verified");
        return { success: true, valid: true, companyName: c.partner!.companyName, contactPerson: c.partner!.contactPerson };
      }
      case "cpActivationOtp:activate": {
        const pw = String(args.password ?? "");
        if (pw.length < 6) return fail("INVALID_PASSWORD", "Password must contain 6–256 characters.");
        const c = this.check(args as { mobileNumber: string; otp: string });
        if ("error" in c && c.error) {
          this.emit();
          return c.error;
        }
        c.row!.consumedAt = Date.now();
        c.partner!.hasPassword = true;
        c.partner!.status = "documents_pending";
        this.emit("ACTIVATED via mobile OTP → status documents_pending (not approved)");
        return { success: true, sessionToken: "harness-session", channelPartnerId: c.partner!.id, role: "channel_partner", redirectUrl: "/dashboard/documents", message: "Account verified & password set successfully!" };
      }
      case "cpAuth:activateAccountAndSetPassword": {
        const p = this.partners.find((x) => x.emailToken === args.token);
        if (!p || p.hasPassword) throw new Error("This activation link is invalid or has already been used.");
        p.hasPassword = true;
        p.status = "documents_pending";
        this.emit("ACTIVATED via email link → status documents_pending (not approved)");
        return { success: true, sessionToken: "harness-session", channelPartnerId: p.id, role: "channel_partner", redirectUrl: "/dashboard/documents", message: "Account activated." };
      }
      default:
        throw new Error(`Harness: ${name} is not simulated.`);
    }
  }

  async action(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (name !== "cpActivationOtp:request") throw new Error(`Harness: ${name} is not simulated.`);
    const lostResponse = this.networkErrorNextCall;
    this.networkErrorNextCall = false;
    const phone = phone10(String(args.mobileNumber));
    const requestId = String(args.requestId ?? "");
    if (!phone || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)) return fail("INVALID_REQUEST", "Enter a valid Indian mobile number.");
    const p = this.partnerBy(phone);
    if (!this.eligible(p)) return fail("ACTIVATION_UNAVAILABLE", "Mobile activation is unavailable. Please check your application status or contact the CPM desk.");
    const now = Date.now();
    const existing = this.rows.find((r) => r.phone === phone && r.requestId === requestId);
    const latest = this.latest(phone);
    if (existing) {
      if (existing !== latest || existing.consumedAt || existing.expiresAt <= now)
        return fail("OTP_EXPIRED", "This request is no longer active. Request a fresh OTP with a new request ID.");
      this.emit("retry of the same request: no second send");
      if (existing.delivery === "pending") return fail("DELIVERY_PENDING", "Your code is still being sent.", { retryAfterSeconds: 3 });
      return this.receipt(existing, p!);
    }
    if (latest?.lockedUntil && latest.lockedUntil > now)
      return fail("OTP_LOCKED", "Too many incorrect attempts. Please wait before requesting a new OTP.", { retryAfterSeconds: Math.ceil((latest.lockedUntil - now) / 1000) });
    const sameSession = latest && now - latest.sessionStartedAt < TTL;
    if (sameSession && latest.resendCount >= MAX_RESENDS)
      return fail("RESEND_LIMIT", "Three resends have been used. Please wait until the activation session expires.", { retryAfterSeconds: Math.ceil((latest.sessionStartedAt + TTL - now) / 1000) });
    if (now - p!.lastSentAt < COOLDOWN)
      return fail("RATE_LIMITED", "Please wait before requesting another OTP.", { retryAfterSeconds: Math.ceil((p!.lastSentAt + COOLDOWN - now) / 1000) });
    const sending = this.issue(p!, requestId, {
      sessionStartedAt: sameSession ? latest.sessionStartedAt : now,
      resendCount: sameSession ? latest.resendCount + 1 : 0,
      failedAttempts: sameSession ? latest.failedAttempts : 0,
    });
    if (lostResponse) {
      this.emit("network dropped the response (the send still happened)");
      throw new Error("Network request failed");
    }
    const row = await sending;
    if (row.delivery === "failed") return fail("DELIVERY_FAILED", "We couldn't send the code by SMS or WhatsApp. Please try again.");
    return this.receipt(row, p!);
  }

  expireLatest() {
    const row = this.rows[this.rows.length - 1];
    if (row) {
      row.expiresAt = Date.now();
      this.emit("latest code expired (simulated)");
    }
  }
}

/** Minimal ConvexReactClient stand-in: just the surface the hooks use. */
class FakeConvexClient {
  private listeners = new Set<() => void>();
  private cache = new Map<string, unknown>();
  constructor(private backend: FakeBackend) {
    backend.onChange = () => {
      this.cache.clear();
      this.listeners.forEach((l) => l());
    };
  }
  watchQuery(query: unknown, args?: Record<string, unknown>) {
    const name = getFunctionName(query as never);
    const key = name + JSON.stringify(args ?? {});
    return {
      onUpdate: (cb: () => void) => {
        this.listeners.add(cb);
        return () => {
          this.listeners.delete(cb);
        };
      },
      localQueryResult: () => {
        if (!this.cache.has(key)) this.cache.set(key, this.backend.query(name, args ?? {}));
        return this.cache.get(key);
      },
      journal: () => undefined,
      localQueryLogs: () => undefined,
    };
  }
  async query(query: unknown, args?: Record<string, unknown>) {
    return this.backend.query(getFunctionName(query as never), args ?? {});
  }
  async mutation(ref: unknown, args?: Record<string, unknown>) {
    await new Promise((r) => setTimeout(r, 350));
    return this.backend.mutation(getFunctionName(ref as never), args ?? {});
  }
  async action(ref: unknown, args?: Record<string, unknown>) {
    await new Promise((r) => setTimeout(r, 350));
    return this.backend.action(getFunctionName(ref as never), args ?? {});
  }
  connectionState() {
    return { hasInflightRequests: false, isWebSocketConnected: true, timeOfOldestInflightRequest: null, hasEverConnected: true, connectionCount: 1, connectionRetries: 0, inflightMutations: 0, inflightActions: 0 };
  }
  subscribeToConnectionState() {
    return () => {};
  }
}

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function ActivationHarness() {
  const backend = useMemo(() => new FakeBackend(), []);
  const client = useMemo(() => new FakeConvexClient(backend), [backend]);
  const [, setTick] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const prev = backend.onChange;
    backend.onChange = () => {
      prev();
      setTick((t) => t + 1);
    };
  }, [backend]);

  const latest = backend.rows[backend.rows.length - 1];
  const inbox = latest && latest.delivery === "accepted" ? latest.code : null;

  return (
    <ConvexProvider client={client as never}>
      <View style={styles.root}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="Register">
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
            <Stack.Screen name="ApplicationStatus" component={ApplicationStatusScreen} />
            <Stack.Screen name="Activate" component={ActivateScreen} />
          </Stack.Navigator>
        </NavigationContainer>

        <View pointerEvents="box-none" style={styles.devWrap}>
          {open ? (
            <View style={styles.panel} testID="harness-panel">
              <Text style={styles.panelTitle}>DEV harness · simulated backend (no real SMS)</Text>
              <Text style={styles.inbox} testID="harness-inbox">
                Simulated phone inbox: {inbox ?? "—"}
              </Text>
              {backend.partners.map((p) => (
                <Text key={p.id} style={styles.small}>
                  +91 {p.mobile} · {p.status} · link token {p.emailToken}
                </Text>
              ))}
              <View style={styles.btns}>
                <DevBtn label="Copy code" onPress={() => inbox && void Clipboard.setStringAsync(inbox)} />
                <DevBtn label={backend.failNextSend ? "Next send FAILS ✓" : "Fail next send"} onPress={() => { backend.failNextSend = !backend.failNextSend; setTick((t) => t + 1); }} />
                <DevBtn label={backend.networkErrorNextCall ? "Next resend drops ✓" : "Drop next resend"} onPress={() => { backend.networkErrorNextCall = !backend.networkErrorNextCall; setTick((t) => t + 1); }} />
                <DevBtn label="Expire code" onPress={() => backend.expireLatest()} />
                <DevBtn label="Close" onPress={() => setOpen(false)} />
              </View>
              {backend.log.slice(0, 6).map((l, i) => (
                <Text key={i} style={styles.small}>
                  {new Date(l.at).toLocaleTimeString()} {l.text}
                </Text>
              ))}
            </View>
          ) : (
            <Pressable onPress={() => setOpen(true)} style={styles.pill} testID="harness-open">
              <Text style={styles.pillText}>DEV {inbox ? `· ${inbox}` : ""}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </ConvexProvider>
  );
}

function DevBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.devBtn}>
      <Text style={styles.devBtnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  devWrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "flex-end", padding: 8 },
  pill: { backgroundColor: "#111827", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, opacity: 0.85 },
  pillText: { color: "#FDE68A", fontSize: 11, fontWeight: "700" },
  panel: { alignSelf: "stretch", backgroundColor: "rgba(17,24,39,0.95)", borderRadius: 12, padding: 10, gap: 3 },
  panelTitle: { color: "#FDE68A", fontSize: 11, fontWeight: "700" },
  inbox: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  small: { color: "#D1D5DB", fontSize: 10 },
  btns: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 4 },
  devBtn: { backgroundColor: "#374151", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  devBtnText: { color: "#FFFFFF", fontSize: 11 },
});
