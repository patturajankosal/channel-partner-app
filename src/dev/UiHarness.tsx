/**
 * DEV-ONLY UI harness. Rendered only when `__DEV__` and EXPO_PUBLIC_UI_HARNESS=1 at bundle time,
 * so it is never part of a release bundle. Used to reproduce and verify OTP keyboard behaviour
 * on an emulator without sending real SMS OTPs to partner phone numbers.
 * No network calls are made here: verify/resend are simulated locally.
 */
import React, { useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppButton, AppCard, AppText, OtpInput, SegmentedTabs, type OtpInputHandle } from "../components/ui";
import { useTheme } from "../theme/ThemeProvider";
import { OtpInputLegacy } from "./OtpInputLegacy";

const HARNESS_VALID_CODE = "246810";

export function UiHarness() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [impl, setImpl] = useState<"new" | "legacy">("new");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const otpRef = useRef<OtpInputHandle>(null);

  const push = (line: string) => setLog((l) => [line, ...l].slice(0, 8));

  const onChange = (v: string) => {
    push(`onChange "${v}"`);
    setOtp(v);
    setError("");
  };

  const verify = () => {
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      if (otp === HARNESS_VALID_CODE) {
        push("verify OK");
        setError("");
      } else {
        push("verify FAILED");
        setError("Invalid verification code. Check the digits and try again.");
      }
    }, 900);
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.windowBg }}
      contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16 }]}
      keyboardShouldPersistTaps="handled"
    >
      <AppText variant="overline" tone="accent">
        Dev harness · OTP input
      </AppText>
      <SegmentedTabs
        items={[
          { value: "new", label: "Fixed component" },
          { value: "legacy", label: "Legacy component" },
        ]}
        selected={impl}
        onSelect={(v) => {
          setImpl(v);
          setOtp("");
          setError("");
          setLog([]);
        }}
      />
      <AppCard style={styles.card}>
        <AppText variant="title">Enter code</AppText>
        <AppText variant="bodySmall" tone="secondary">
          Simulated: {HARNESS_VALID_CODE} verifies, anything else fails.
        </AppText>
        {impl === "new" ? (
          <OtpInput
            ref={otpRef}
            value={otp}
            onChange={onChange}
            invalid={Boolean(error)}
            disabled={busy}
            autoFocus
          />
        ) : (
          <OtpInputLegacy
            key={`legacy-${resetKey}`}
            value={otp}
            onChange={onChange}
            invalid={Boolean(error)}
            disabled={busy}
            autoFocus
          />
        )}
        {error ? (
          <AppText variant="caption" tone="error">
            {error}
          </AppText>
        ) : null}
        <AppButton title="Verify" onPress={verify} loading={busy} disabled={otp.length < 6} />
        <AppButton
          title="Resend (clears code)"
          variant="secondary"
          onPress={() => {
            setError("");
            if (impl === "new") otpRef.current?.reset();
            else {
              setOtp("");
              setResetKey((k) => k + 1);
            }
            push("resend");
          }}
        />
        <AppButton
          title="Copy SMS text to clipboard"
          variant="ghost"
          onPress={async () => {
            await Clipboard.setStringAsync("Your Manju CP verification code is 135790. Do not share it.");
            push("clipboard set");
          }}
        />
      </AppCard>
      <View style={styles.log}>
        <AppText variant="mono" tone="secondary">
          value="{otp}" len={otp.length}
        </AppText>
        {log.map((l, i) => (
          <AppText key={i} variant="mono" tone="muted">
            {l}
          </AppText>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 14 },
  card: { gap: 14 },
  log: { gap: 2, paddingHorizontal: 4 },
});
