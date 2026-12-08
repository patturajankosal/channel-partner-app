import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Check, Search, UserPlus } from "lucide-react-native";
import { errorMessage } from "../../api/errors";
import { useLogin, useLoginWithOtp, useRequestLoginOtp } from "../../api/hooks";
import { useAuth } from "../../auth/AuthContext";
import { readRememberedIdentifier, saveRememberedIdentifier } from "../../auth/sessionStorage";
import { AuthLayout } from "../../components/auth/AuthLayout";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  NoticeBanner,
  OtpInput,
  SegmentedTabs,
  useToast,
  type OtpInputHandle,
} from "../../components/ui";
import { ENV } from "../../config/env";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import { isValidIndianMobile, normalizeIndianMobile } from "../../utils/validation";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

type LoginTab = "phone" | "password";
type OtpStep = "phone" | "otp";

interface StatusNoticeState {
  tone: "blue" | "purple" | "red" | "amber";
  title: string;
  description: string;
  actionLabel?: string;
  actionType?: "activate" | "status";
  identifier?: string;
}

const RESEND_COOLDOWN_SECONDS = 30;

function formatCooldown(s: number) {
  return `0:${String(Math.max(0, s)).padStart(2, "0")}`;
}

export function LoginScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const { signInWithSession, sessionError } = useAuth();

  const requestLoginOtp = useRequestLoginOtp();
  const loginWithOtp = useLoginWithOtp();
  const unifiedLogin = useLogin();
  const otpRef = useRef<OtpInputHandle>(null);

  const [activeTab, setActiveTab] = useState<LoginTab>("phone");
  const [otpStep, setOtpStep] = useState<OtpStep>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [otpError, setOtpError] = useState("");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [statusNotice, setStatusNotice] = useState<StatusNoticeState | null>(null);

  useEffect(() => {
    const paramId = route.params?.identifier;
    if (paramId) {
      setIdentifier(paramId);
      const digits = normalizeIndianMobile(paramId);
      if (digits.length === 10) setPhone(digits);
      return;
    }
    readRememberedIdentifier().then((saved) => {
      if (saved) {
        setIdentifier(saved);
        setRememberMe(true);
      }
    });
  }, [route.params?.identifier]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const mapBackendStatusNotice = (msg: string, cleanId: string): StatusNoticeState | null => {
    if (msg.includes("Under Initial CPM Review") || msg.includes("Screening")) {
      return {
        tone: "blue",
        title: "Your application is being reviewed",
        description:
          "We received your registration and the Channel Partner team is checking it. You'll get an SMS when it is approved.",
        actionLabel: "Track application",
        actionType: "status",
        identifier: cleanId,
      };
    }
    if (msg.includes("Account Activation Pending") || msg.includes("pending activation")) {
      return {
        tone: "purple",
        title: "Activate your account first",
        description:
          "Your account doesn't have a password yet. Set one with the code sent to your mobile or the link in your email.",
        actionLabel: "Activate account",
        actionType: "activate",
        identifier: cleanId,
      };
    }
    if (msg.includes("suspended")) {
      return {
        tone: "amber",
        title: "Account on hold",
        description: "Your Channel Partner account is temporarily suspended. Please contact the CPM desk.",
        identifier: cleanId,
      };
    }
    if (msg.includes("deactivated")) {
      return {
        tone: "red",
        title: "Account deactivated",
        description: "This Channel Partner account is deactivated. Please contact Manju Groups Head Office.",
        identifier: cleanId,
      };
    }
    if (msg.includes("not approved") || msg.includes("rejected")) {
      return {
        tone: "red",
        title: "Application not approved",
        description:
          errorMessage(msg).replace(/.*Reason:/i, "Reason:") ||
          "Your application was not approved by the CPM desk.",
        identifier: cleanId,
      };
    }
    return null;
  };

  const handleSendOtp = async () => {
    if (phoneLoading) return;
    setPhoneError("");
    setStatusNotice(null);
    const cleanPhone = normalizeIndianMobile(phone);
    if (!isValidIndianMobile(cleanPhone)) {
      setPhoneError("Enter a valid 10-digit Indian mobile number, e.g. 9876543210.");
      return;
    }

    setPhoneLoading(true);
    try {
      const res = await requestLoginOtp({ mobileNumber: cleanPhone });
      if (res?.success) {
        setMaskedPhone(res.maskedMobile || `+91 ${cleanPhone.slice(0, 2)}******${cleanPhone.slice(-2)}`);
        setOtp("");
        setOtpError("");
        setOtpStep("otp");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        toast.success(res.message || "Code sent");
      }
    } catch (err) {
      const msg = errorMessage(err, "Couldn't send the code. Check the mobile number and try again.");
      const notice = mapBackendStatusNotice(msg, cleanPhone);
      if (notice) {
        setStatusNotice(notice);
      } else {
        setPhoneError(msg);
      }
    } finally {
      setPhoneLoading(false);
    }
  };

  const handleVerifyOtp = async (code?: string) => {
    if (phoneLoading) return;
    setOtpError("");
    const cleanOtp = (code ?? otp).trim();
    if (cleanOtp.length < 6) {
      setOtpError("Enter all 6 digits of the code.");
      return;
    }
    const cleanPhone = normalizeIndianMobile(phone);
    setPhoneLoading(true);
    try {
      const res = await loginWithOtp({ mobileNumber: cleanPhone, otp: cleanOtp });
      if (res?.sessionToken) {
        await signInWithSession({
          token: res.sessionToken,
          role: res.role,
          partnerId: res.partnerId,
          userName: res.userName,
        });
        toast.success(`Welcome back, ${res.userName || "Partner"}`);
      }
    } catch (err) {
      // Keep the entered digits so the partner can correct one digit instead of retyping.
      setOtpError(errorMessage(err, "That code didn't work. Check the digits or request a new code."));
      otpRef.current?.focus();
    } finally {
      setPhoneLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || phoneLoading || resending) return;
    setOtpError("");
    setResending(true);
    const cleanPhone = normalizeIndianMobile(phone);
    try {
      const res = await requestLoginOtp({ mobileNumber: cleanPhone });
      if (res?.success) {
        setCooldown(RESEND_COOLDOWN_SECONDS);
        otpRef.current?.reset();
        toast.success("New code sent", "The previous code no longer works.");
      }
    } catch (err) {
      setOtpError(errorMessage(err, "Couldn't resend the code. Try again in a moment."));
    } finally {
      setResending(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (passwordLoading) return;
    setFormError("");
    setStatusNotice(null);
    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setFormError("Enter your registered mobile number or email, and your password.");
      return;
    }

    setPasswordLoading(true);
    try {
      const res = await unifiedLogin({ identifier: cleanId, password });
      if (res?.sessionToken) {
        if (res.role !== "channel_partner") {
          toast.info("CPM and admin staff sign in on the AIRIX platform, not this app.");
          return;
        }
        await saveRememberedIdentifier(rememberMe ? cleanId : null);
        await signInWithSession({
          token: res.sessionToken,
          role: res.role,
          partnerId: res.partnerId,
          userName: res.userName,
        });
        toast.success(`Welcome back, ${res.userName || "Partner"}`);
      }
    } catch (err) {
      const msg = errorMessage(err, "Mobile/email or password is incorrect.");
      const notice = mapBackendStatusNotice(msg, cleanId);
      if (notice) {
        setStatusNotice(notice);
      } else {
        setFormError(msg);
      }
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleNoticeAction = () => {
    if (!statusNotice) return;
    if (statusNotice.actionType === "activate") {
      const cleanPhone = normalizeIndianMobile(statusNotice.identifier ?? "");
      navigation.navigate("Activate", {
        mobile: cleanPhone || statusNotice.identifier,
        mode: "otp",
      });
    } else if (statusNotice.actionType === "status") {
      navigation.navigate("ApplicationStatus", { identifier: statusNotice.identifier });
    }
  };

  const noticeBlock = statusNotice ? (
    <NoticeBanner tone={statusNotice.tone} title={statusNotice.title} description={statusNotice.description}>
      {statusNotice.actionLabel ? (
        <AppButton
          title={statusNotice.actionLabel}
          onPress={handleNoticeAction}
          compact
          style={styles.noticeBtn}
        />
      ) : null}
    </NoticeBanner>
  ) : null;

  // ── Step 2: enter the code ──────────────────────────────────────────────
  if (activeTab === "phone" && otpStep === "otp") {
    return (
      <AuthLayout
        title="Enter the code"
        subtitle={`We sent a 6-digit code by SMS to ${maskedPhone}.`}
        onBack={() => {
          setOtpStep("phone");
          setOtp("");
          setOtpError("");
        }}
        backLabel="Change mobile number"
        testID="login-otp-screen"
      >
        <AppCard style={styles.card}>
          <View style={styles.otpBlock}>
            <OtpInput
              ref={otpRef}
              value={otp}
              onChange={(v) => {
                setOtp(v);
                if (otpError) setOtpError("");
              }}
              invalid={Boolean(otpError)}
              disabled={phoneLoading}
              autoFocus
              accessibilityLabel="Login code"
              testID="login-otp-input"
            />
            {otpError ? (
              <AppText variant="bodySmall" tone="error" accessibilityLiveRegion="polite">
                {otpError}
              </AppText>
            ) : (
              <AppText variant="caption" tone="muted">
                Tap a box to change that digit. Long-press to paste a copied code.
              </AppText>
            )}
          </View>

          <AppButton
            title="Verify and sign in"
            onPress={() => handleVerifyOtp()}
            loading={phoneLoading}
            disabled={otp.length < 6}
            testID="login-verify"
          />

          <View style={[styles.resendRow, { borderTopColor: colors.border }]}>
            <AppText variant="bodySmall" tone="secondary">
              Didn't get the code?
            </AppText>
            {cooldown > 0 ? (
              <Text style={[styles.cooldown, { color: colors.foregroundSecondary }]}>
                Resend in {formatCooldown(cooldown)}
              </Text>
            ) : (
              <AppButton
                title="Resend code"
                variant="ghost"
                compact
                loading={resending}
                disabled={phoneLoading}
                onPress={handleResendOtp}
              />
            )}
          </View>
        </AppCard>

        <AppButton
          title="Use a different mobile number"
          variant="secondary"
          onPress={() => {
            setOtpStep("phone");
            setOtp("");
            setOtpError("");
          }}
        />
      </AuthLayout>
    );
  }

  // ── Step 1: choose method ───────────────────────────────────────────────
  return (
    <AuthLayout
      title="Sign in"
      subtitle="Use a one-time code on your registered mobile, or your password."
      testID="login-screen"
      footer={
        <>
          <View style={styles.footerRow}>
            <FooterLink
              icon={<UserPlus size={18} color={colors.accentPrimary} />}
              title="New partner?"
              action="Register"
              onPress={() => navigation.navigate("Register")}
            />
            <FooterLink
              icon={<Search size={18} color={colors.foregroundSecondary} />}
              title="Applied already?"
              action="Track status"
              onPress={() => navigation.navigate("ApplicationStatus", {})}
            />
          </View>
          {ENV.isDev ? (
            <Text style={[styles.qaHostNote, { color: colors.foregroundMuted }]}>
              Development backend · {ENV.convexUrl.replace(/^https?:\/\//, "")}
            </Text>
          ) : null}
        </>
      }
    >
      {sessionError ? <NoticeBanner tone="amber" title="You were signed out" description={sessionError} /> : null}
      {noticeBlock}

      <AppCard style={styles.card}>
        <SegmentedTabs<LoginTab>
          items={[
            { value: "phone", label: "Mobile OTP" },
            { value: "password", label: "Password" },
          ]}
          selected={activeTab}
          onSelect={(tab) => {
            setActiveTab(tab);
            setFormError("");
            setPhoneError("");
            setOtpError("");
            setStatusNotice(null);
          }}
        />

        {activeTab === "phone" ? (
          <View style={styles.formBlock}>
            <AppInput
              label="Registered mobile number"
              required
              prefixText="+91"
              placeholder="10-digit number"
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel-national"
              maxLength={10}
              monospace
              value={phone}
              onChangeText={(txt) => {
                setPhone(txt.replace(/\D/g, "").slice(0, 10));
                setPhoneError("");
              }}
              onSubmitEditing={handleSendOtp}
              returnKeyType="send"
              error={phoneError}
              hint="We'll text you a 6-digit code."
              testID="login-phone"
            />
            <AppButton
              title="Send code"
              onPress={handleSendOtp}
              loading={phoneLoading}
              disabled={phone.replace(/\D/g, "").length !== 10}
              testID="login-send-otp"
            />
          </View>
        ) : (
          <View style={styles.formBlock}>
            <AppInput
              label="Mobile number or email"
              required
              placeholder="Registered mobile or email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="username"
              textContentType="username"
              value={identifier}
              onChangeText={(txt) => {
                setIdentifier(txt);
                setFormError("");
              }}
              returnKeyType="next"
              error={formError && !identifier.trim() ? "Required" : undefined}
            />

            <AppInput
              label="Password"
              required
              isPassword
              placeholder="Your password"
              autoComplete="current-password"
              textContentType="password"
              value={password}
              onChangeText={(txt) => {
                setPassword(txt);
                setFormError("");
              }}
              onSubmitEditing={handlePasswordSubmit}
              returnKeyType="go"
              error={formError && !password ? "Required" : undefined}
            />

            <Pressable
              onPress={() => setRememberMe((r) => !r)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              accessibilityLabel="Remember my mobile or email on this device"
              style={styles.rememberRow}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: rememberMe ? colors.buttonPrimary : colors.borderStrong,
                    backgroundColor: rememberMe ? colors.buttonPrimary : colors.surfacePrimary,
                  },
                ]}
              >
                {rememberMe ? <Check size={13} color={colors.onAccent} strokeWidth={3} /> : null}
              </View>
              <AppText variant="bodySmall" tone="secondary">
                Remember my mobile / email
              </AppText>
            </Pressable>

            {formError && identifier.trim() && password ? (
              <NoticeBanner tone="red" title="Couldn't sign in" description={formError} />
            ) : null}

            <AppButton title="Sign in" onPress={handlePasswordSubmit} loading={passwordLoading} />

            <AppButton
              title="Forgot or never set a password?"
              variant="ghost"
              compact
              onPress={() => navigation.navigate("Activate", {})}
              accessibilityHint="Opens account activation where you can set a password"
            />
          </View>
        )}
      </AppCard>
    </AuthLayout>
  );
}

function FooterLink({
  icon,
  title,
  action,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  action: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title} ${action}`}
      style={({ pressed }) => [
        styles.footerBtn,
        { backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary, borderColor: colors.border },
      ]}
    >
      {icon}
      <View style={styles.footerText}>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="label" numberOfLines={1}>
          {action}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
    padding: 18,
  },
  formBlock: {
    gap: 14,
  },
  otpBlock: {
    gap: 10,
  },
  noticeBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    alignSelf: "flex-start",
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  resendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    minHeight: 54,
  },
  cooldown: {
    fontFamily: FONTS.monoSemibold,
    fontSize: 13,
  },
  footerRow: {
    flexDirection: "row",
    gap: 10,
  },
  footerBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  footerText: {
    flex: 1,
  },
  qaHostNote: {
    fontFamily: FONTS.monoRegular,
    fontSize: 11,
    textAlign: "center",
  },
});
