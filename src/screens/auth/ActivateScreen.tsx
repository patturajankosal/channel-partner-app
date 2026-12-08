import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { CheckCircle2, Link2, MessageSquareText } from "lucide-react-native";
import { errorMessage } from "../../api/errors";
import {
  useActivateWithOtp,
  useActivateWithToken,
  useActivationStatus,
  useActivationToken,
  useRequestActivationOtp,
  useVerifyActivationOtp,
} from "../../api/hooks";
import { useAuth } from "../../auth/AuthContext";
import { AuthLayout } from "../../components/auth/AuthLayout";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  NoticeBanner,
  OtpInput,
  StepProgress,
  useToast,
  type NoticeTone,
  type OtpInputHandle,
} from "../../components/ui";
import { clearPendingActivation, loadPendingActivation } from "../../onboarding/pendingActivation";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import {
  canEnterCode,
  channelsText,
  codeView,
  deliveryLine,
  formatCountdown,
  resendView,
  type CodeView,
} from "../../utils/activation";
import {
  extractActivationToken,
  generateRequestId,
  normalizeIndianMobile,
  passwordErrors,
  type PasswordErrors,
} from "../../utils/validation";
import { withTimeout } from "../../utils/timeout";
import type { QueryProblem } from "../../utils/watch";
import type { ActivationResult, ActivationStatus } from "../../types/api";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Activate">;
type Method = "otp" | "mail";

/** Codes that mean the code the partner verified can no longer be used: go back to the code step. */
const CODE_PROBLEMS = new Set(["INVALID_OTP", "OTP_LOCKED", "OTP_EXPIRED", "DELIVERY_UNAVAILABLE", "DELIVERY_PENDING"]);

const SEND_TIMEOUT_MS = 30_000;
const CHECK_TIMEOUT_MS = 20_000;
const ACTIVATE_TIMEOUT_MS = 25_000;
const ACTIVATE_TIMEOUT_MESSAGE =
  "We couldn't confirm that your password was saved. Try signing in with it before trying again.";

/** A code this screen requested itself, kept for when the server can't report code status. */
interface SentCode {
  requestId: string;
  expiresAt: number;
  channels: string;
}

function formatMobile(m: string) {
  return m.length === 10 ? `+91 ${m.slice(0, 5)} ${m.slice(5)}` : `+91 ${m}`;
}

/** Wall clock for countdowns; the server only sends absolute timestamps. */
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function ActivateScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const { signInWithSession } = useAuth();
  const otpRef = useRef<OtpInputHandle>(null);
  /** One network action at a time: a second tap while one is in flight does nothing. */
  const busy = useRef(false);

  const urlToken = route.params?.token ?? "";
  const paramMobile = normalizeIndianMobile(route.params?.mobile ?? "");

  const [method, setMethod] = useState<Method>(urlToken || route.params?.mode === "mail" ? "mail" : "otp");

  // ── Email link ──
  const [inputToken, setInputToken] = useState(extractActivationToken(urlToken));
  const activeToken = extractActivationToken(inputToken);
  const link = useActivationToken(activeToken || null);
  const verification = link.data;

  // ── Registered mobile ──
  const [mobile, setMobile] = useState(paramMobile.length === 10 ? paramMobile : "");
  const [mobileDraft, setMobileDraft] = useState(paramMobile);
  const [editingMobile, setEditingMobile] = useState(paramMobile.length !== 10);
  const [mobileError, setMobileError] = useState("");
  const mobileTouched = useRef(false);

  // ── Mobile code ──
  const [stage, setStage] = useState<"code" | "password">("code");
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  /** Cooldown the server returned on a refused send (e.g. the daily limit). */
  const [serverWaitUntil, setServerWaitUntil] = useState(0);
  /** Reused if a send fails on the network, so the retry cannot send a second code. */
  const retryRequestId = useRef<string | null>(null);
  const [verifiedCompany, setVerifiedCompany] = useState("");
  const [sentCode, setSentCode] = useState<SentCode | null>(null);

  // ── Password ──
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwErrors, setPwErrors] = useState<PasswordErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const statusQuery = useActivationStatus(!editingMobile && mobile ? mobile : null);
  const status = statusQuery.data;
  const statusProblem = statusQuery.problem;
  // With a working status query the server checks its newest code (including the one sent at
  // registration). Without it, name the code this screen requested.
  const codeRequestId = status ? undefined : sentCode?.requestId;
  const pending = status?.state === "pending" ? status : null;
  const now = useNow();
  const view = codeView(pending?.code, now);
  const resend = resendView(pending?.code, now, serverWaitUntil);

  const activateWithToken = useActivateWithToken();
  const requestActivationOtp = useRequestActivationOtp();
  const verifyActivationOtp = useVerifyActivationOtp();
  const activateWithOtp = useActivateWithOtp();

  // Deep links can arrive while the screen is open.
  useEffect(() => {
    if (route.params?.token) {
      setInputToken(extractActivationToken(route.params.token));
      setMethod("mail");
    } else if (route.params?.mobile) {
      const m = normalizeIndianMobile(route.params.mobile);
      if (m.length === 10) {
        setMobile(m);
        setMobileDraft(m);
        setEditingMobile(false);
        setMethod("otp");
      }
    }
  }, [route.params?.token, route.params?.mobile]);

  // Reopened without a number (e.g. from Sign in): resume the registration made on this phone.
  useEffect(() => {
    if (paramMobile.length === 10) return;
    let alive = true;
    loadPendingActivation().then((m) => {
      if (!alive || !m || mobileTouched.current) return;
      setMobile(m);
      setMobileDraft(m);
      setEditingMobile(false);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetCodeState = () => {
    setStage("code");
    setOtpCode("");
    setOtpError("");
    setServerWaitUntil(0);
    setSentCode(null);
    retryRequestId.current = null;
  };

  const confirmMobile = () => {
    mobileTouched.current = true;
    const clean = normalizeIndianMobile(mobileDraft);
    if (!/^[6-9]\d{9}$/.test(clean)) {
      setMobileError("Enter the 10-digit mobile number you registered with.");
      return;
    }
    setMobile(clean);
    setMobileError("");
    setEditingMobile(false);
    resetCodeState();
  };

  const changeMobile = () => {
    mobileTouched.current = true;
    setMobileDraft(mobile);
    setEditingMobile(true);
    resetCodeState();
  };

  const checkPasswords = () => {
    const found = passwordErrors(password, confirmPassword);
    setPwErrors(found);
    return !found.password && !found.confirm;
  };

  const finish = async (res: ActivationResult) => {
    await clearPendingActivation();
    await signInWithSession({
      token: res.sessionToken,
      role: res.role ?? "channel_partner",
      partnerId: res.channelPartnerId,
    });
    toast.success("Account activated", "Next, upload your documents for review.");
  };

  const handleSend = async () => {
    if (busy.current || !mobile) return;
    busy.current = true;
    setSending(true);
    setOtpError("");
    try {
      const requestId = retryRequestId.current ?? generateRequestId();
      retryRequestId.current = requestId;
      const res = await withTimeout(
        requestActivationOtp({ mobileNumber: mobile, requestId }),
        SEND_TIMEOUT_MS,
        "The server took too long to answer. Tap send again; the same request won't create a second code.",
      );
      if (!res.success) {
        // DELIVERY_PENDING: the same request is still running; retrying it is safe.
        if (res.code !== "DELIVERY_PENDING") retryRequestId.current = null;
        if (res.retryAfterSeconds) setServerWaitUntil(Date.now() + res.retryAfterSeconds * 1000);
        setOtpError(res.message);
        return;
      }
      retryRequestId.current = null;
      setServerWaitUntil(Date.now() + (res.resendAfterSeconds ?? 0) * 1000);
      setOtpCode("");
      otpRef.current?.reset();
      const channels = channelsText(res.delivery.sms, res.delivery.whatsapp);
      setSentCode({ requestId: res.requestId, expiresAt: res.expiresAt, channels });
      toast.success("New code requested", channels ? `Accepted for delivery by ${channels}.` : undefined);
    } catch (err) {
      // Keep retryRequestId: if the request reached the server, the retry returns the same code.
      setOtpError(errorMessage(err, "Couldn't reach the server. Check your connection and try again."));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const handleVerify = async (code = otpCode) => {
    if (busy.current) return;
    if (code.length < 6) {
      setOtpError("Enter all 6 digits of the code.");
      otpRef.current?.focus();
      return;
    }
    busy.current = true;
    setVerifying(true);
    setOtpError("");
    try {
      const res = await withTimeout(
        verifyActivationOtp({ mobileNumber: mobile, otp: code, requestId: codeRequestId }),
        CHECK_TIMEOUT_MS,
        "Couldn't check the code. Check your connection and try again.",
      );
      if (!res.success) {
        setOtpError(
          res.code === "INVALID_OTP" && res.attemptsRemaining
            ? `Incorrect code. ${res.attemptsRemaining} ${res.attemptsRemaining === 1 ? "attempt" : "attempts"} left. Tap a box to fix a digit.`
            : res.message,
        );
        otpRef.current?.focus();
        return;
      }
      setVerifiedCompany(res.companyName);
      setStage("password");
    } catch (err) {
      setOtpError(errorMessage(err, "Couldn't check the code. Check your connection and try again."));
    } finally {
      busy.current = false;
      setVerifying(false);
    }
  };

  const handleActivateWithOtp = async () => {
    if (busy.current || !checkPasswords()) return;
    busy.current = true;
    setSubmitting(true);
    try {
      const res = await withTimeout(
        activateWithOtp({ mobileNumber: mobile, otp: otpCode, password, requestId: codeRequestId }),
        ACTIVATE_TIMEOUT_MS,
        ACTIVATE_TIMEOUT_MESSAGE,
      );
      if (!res.success) {
        if (CODE_PROBLEMS.has(res.code)) {
          setStage("code");
          setOtpError(res.message);
        } else {
          toast.error(res.message);
        }
        return;
      }
      await finish(res);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't activate the account. Try again."));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitToken = async () => {
    if (busy.current) return;
    if (!activeToken) {
      toast.error("Open or paste your activation link first.");
      return;
    }
    if (!checkPasswords()) return;
    busy.current = true;
    setSubmitting(true);
    try {
      const res = await withTimeout(
        activateWithToken({ token: activeToken, password }),
        ACTIVATE_TIMEOUT_MS,
        ACTIVATE_TIMEOUT_MESSAGE,
      );
      await finish(res);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't activate the account."));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  // The OTP boxes keep the first callback they get; always run the current handler.
  const verifyRef = useRef(handleVerify);
  verifyRef.current = handleVerify;
  const onOtpComplete = useCallback((code: string) => {
    void verifyRef.current(code);
  }, []);

  const passwordFields = (
    <PasswordSetupFields
      password={password}
      confirm={confirmPassword}
      errors={pwErrors}
      onPassword={(v) => {
        setPassword(v);
        setPwErrors({});
      }}
      onConfirm={(v) => {
        setConfirmPassword(v);
        setPwErrors((p) => ({ ...p, confirm: undefined }));
      }}
    />
  );

  // ── Mobile code card ──
  const renderOtp = () => {
    if (editingMobile) {
      return (
        <>
          <AppInput
            label="Registered mobile number"
            required
            prefixText="+91"
            placeholder="10-digit number"
            keyboardType="phone-pad"
            maxLength={10}
            monospace
            value={mobileDraft}
            onChangeText={(v) => {
              mobileTouched.current = true;
              setMobileDraft(v.replace(/\D/g, "").slice(0, 10));
              setMobileError("");
            }}
            onSubmitEditing={confirmMobile}
            returnKeyType="next"
            error={mobileError}
            hint="Use the number you registered with. Continuing doesn't send a new code."
            testID="activate-mobile-input"
          />
          <AppButton title="Continue" onPress={confirmMobile} disabled={mobileDraft.length < 10} />
        </>
      );
    }

    const numberRow = (
      <View style={[styles.numberRow, { borderColor: colors.border }]}>
        <View style={styles.flex1}>
          <AppText variant="caption" tone="muted">
            Registered mobile
          </AppText>
          <Text style={[styles.numberText, { color: colors.foregroundPrimary }]}>{formatMobile(mobile)}</Text>
        </View>
        {stage === "code" ? (
          <AppButton
            title="Change"
            variant="ghost"
            compact
            onPress={changeMobile}
            disabled={sending || verifying}
            accessibilityLabel="Change mobile number"
          />
        ) : null}
      </View>
    );

    const otpEntry = (
      <>
        <OtpInput
          ref={otpRef}
          value={otpCode}
          onChange={(v) => {
            setOtpCode(v);
            if (otpError) setOtpError("");
          }}
          onComplete={onOtpComplete}
          invalid={Boolean(otpError)}
          disabled={verifying}
          autoFocus
          accessibilityLabel="Activation code"
          testID="activate-otp-input"
        />
        {otpError ? (
          <AppText variant="bodySmall" tone="error" accessibilityLiveRegion="polite" testID="activate-otp-error">
            {otpError}
          </AppText>
        ) : (
          <AppText variant="caption" tone="muted">
            Enter the code from the SMS or WhatsApp message. Tap a box to change a digit; long-press to paste.
          </AppText>
        )}
        <AppButton
          title="Verify code"
          onPress={() => void handleVerify()}
          loading={verifying}
          disabled={otpCode.length < 6 || sending}
        />
      </>
    );

    // Stays put while the account flips to active during submit, or if status stops answering.
    if (stage === "password" && (pending || statusProblem || submitting)) {
      return (
        <>
          <View style={[styles.verifiedStrip, { backgroundColor: colors.successLight }]}>
            <CheckCircle2 size={18} color={colors.success} />
            <AppText variant="bodySmall" style={styles.flex1}>
              {formatMobile(mobile)} verified{verifiedCompany ? ` · ${verifiedCompany}` : ""}
            </AppText>
          </View>
          {passwordFields}
          <View style={styles.btnRow}>
            <AppButton
              title="Back"
              variant="secondary"
              onPress={() => setStage("code")}
              disabled={submitting}
              style={styles.backBtn}
            />
            <AppButton
              title="Set password"
              onPress={handleActivateWithOtp}
              loading={submitting}
              style={styles.submitBtn}
              accessibilityHint="Activates your account and signs you in"
            />
          </View>
        </>
      );
    }

    // No status from the server: say so, and still let the partner request and check a code.
    if (!status && statusProblem) {
      const waitSec = resend.waitSec;
      const usable = Boolean(sentCode && sentCode.expiresAt > now);
      const sendTitle = sentCode ? "Send a new code" : "Send code";
      return (
        <>
          {numberRow}
          <StatusUnavailableNotice
            problem={statusProblem}
            onRetry={statusQuery.retry}
            onEmail={() => setMethod("mail")}
          />
          {sentCode && usable ? (
            <>
              <NoticeBanner
                tone="green"
                title="Code requested"
                description={`${sentCode.channels ? `Accepted for delivery by ${sentCode.channels}. ` : ""}Expires in ${formatCountdown(Math.ceil((sentCode.expiresAt - now) / 1000))}.`}
              />
              {otpEntry}
            </>
          ) : otpError ? (
            <AppText variant="bodySmall" tone="error" accessibilityLiveRegion="polite" testID="activate-otp-error">
              {otpError}
            </AppText>
          ) : null}
          <AppButton
            title={waitSec === 0 ? sendTitle : `${sendTitle} in ${formatCountdown(waitSec)}`}
            variant={usable ? "ghost" : "primary"}
            onPress={handleSend}
            loading={sending}
            disabled={waitSec > 0 || verifying}
          />
        </>
      );
    }

    if (!status) {
      return (
        <>
          {numberRow}
          <View style={styles.loadingRow} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accentPrimary} />
            <AppText variant="bodySmall" tone="secondary">
              Checking your registration…
            </AppText>
          </View>
        </>
      );
    }

    if (!pending) {
      return (
        <>
          {numberRow}
          <NotPendingNotice
            status={status}
            onSignIn={() => navigation.navigate("Login", { identifier: mobile })}
            onStatus={() => navigation.navigate("ApplicationStatus", { identifier: mobile })}
            onRegister={() => navigation.navigate("Register")}
            onChange={changeMobile}
          />
        </>
      );
    }

    const enterable = canEnterCode(view);
    const needsNewCode = !enterable && view.kind !== "locked";
    const sendLabel = view.kind === "none" ? "Send code" : "Send a new code";

    return (
      <>
        {numberRow}
        <DeliveryNotice view={view} maskedMobile={pending.maskedMobile} />

        {enterable ? (
          otpEntry
        ) : otpError ? (
          <AppText variant="bodySmall" tone="error" accessibilityLiveRegion="polite" testID="activate-otp-error">
            {otpError}
          </AppText>
        ) : null}

        {needsNewCode ? (
          <AppButton
            title={resend.canResend ? sendLabel : resend.limitReached ? "Resend limit reached" : `${sendLabel} in ${formatCountdown(resend.waitSec)}`}
            onPress={handleSend}
            loading={sending}
            disabled={!resend.canResend || verifying}
          />
        ) : null}

        <ResendRow
          show={enterable || view.kind === "locked"}
          resendLabel="Resend code"
          canResend={resend.canResend}
          waitSec={resend.waitSec}
          limitReached={resend.limitReached}
          limitResetsInSec={resend.limitResetsInSec}
          resendsLeft={resend.resendsLeft}
          sending={sending}
          disabled={verifying}
          onResend={handleSend}
        />
      </>
    );
  };

  // ── Email card ──
  const renderMail = () => {
    const sentTo = pending?.maskedEmail;
    return (
      <>
        <MethodIntro
          icon={<Link2 size={18} color={colors.accentPrimary} />}
          title="Activation link from your email"
          text={
            sentTo
              ? `We emailed a link to ${sentTo} when you registered. Open it on this phone, or paste it below.`
              : "We emailed you an activation link when you registered. Open it on this phone, or paste it below."
          }
        />
        {activeToken && link.problem ? (
          <>
            <NoticeBanner
              tone="amber"
              title="Couldn't check your link"
              description={
                link.problem === "timeout"
                  ? "The server isn't answering. Check your internet connection and try again."
                  : "The server couldn't check this link. Try again, or use the mobile code."
              }
            />
            <AppButton title="Try again" onPress={link.retry} />
            <AppButton title="Use the mobile code instead" variant="ghost" onPress={() => setMethod("otp")} />
          </>
        ) : activeToken && verification === undefined ? (
          <View style={styles.loadingRow} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accentPrimary} />
            <AppText variant="bodySmall" tone="secondary">
              Checking your link…
            </AppText>
          </View>
        ) : activeToken && verification && verification.valid ? (
          <>
            <NoticeBanner
              tone="green"
              title={verification.companyName || "Link verified"}
              description={`${verification.contactPerson ? `${verification.contactPerson} · ` : ""}+91 ${verification.mobileNumber}`}
            />
            {passwordFields}
            <AppButton
              title="Set password"
              onPress={handleSubmitToken}
              loading={submitting}
              accessibilityHint="Activates your account and signs you in"
            />
          </>
        ) : activeToken && verification && !verification.valid ? (
          <>
            <NoticeBanner
              tone="red"
              title="This link can't be used"
              description={verification.reason || "Use the mobile code instead, or ask the CPM desk for a new link."}
            />
            <AppButton title="Paste a different link" variant="secondary" onPress={() => setInputToken("")} />
            <AppButton title="Use the mobile code instead" variant="ghost" onPress={() => setMethod("otp")} />
          </>
        ) : (
          <>
            <AppInput
              label="Activation link"
              placeholder="Paste the link from your email"
              autoCapitalize="none"
              autoCorrect={false}
              value={inputToken}
              onChangeText={setInputToken}
              hint="Paste the whole link; we read the code inside it."
              testID="activate-link-input"
            />
            <AppButton title="No email? Use the mobile code" variant="ghost" compact onPress={() => setMethod("otp")} />
          </>
        )}
      </>
    );
  };

  return (
    <AuthLayout
      title="Activate your account"
      subtitle="Confirm it's you, then create your password. After that you'll upload your documents for review."
      onBack={() => navigation.goBack()}
      testID="activate-screen"
    >
      <View accessibilityRole="radiogroup" accessibilityLabel="How do you want to verify?" style={styles.methods}>
        <MethodOption
          selected={method === "otp"}
          onPress={() => setMethod("otp")}
          icon={<MessageSquareText size={18} color={method === "otp" ? colors.accentPrimary : colors.foregroundSecondary} />}
          title="Mobile code (OTP)"
          text="6-digit code by SMS and WhatsApp"
          testID="activate-method-otp"
        />
        <MethodOption
          selected={method === "mail"}
          onPress={() => setMethod("mail")}
          icon={<Link2 size={18} color={method === "mail" ? colors.accentPrimary : colors.foregroundSecondary} />}
          title="Email link"
          text="Open or paste the link we emailed"
          testID="activate-method-mail"
        />
      </View>

      <AppCard style={styles.card}>
        {method === "otp" ? (
          <>
            <StepProgress
              steps={[{ label: "Verify mobile" }, { label: "Create password" }]}
              current={stage === "password" ? 1 : 0}
            />
            {renderOtp()}
          </>
        ) : (
          renderMail()
        )}
      </AppCard>

      <AppButton title="Already activated? Sign in" variant="ghost" onPress={() => navigation.navigate("Login", {})} />
    </AuthLayout>
  );
}

function MethodOption({
  selected,
  onPress,
  icon,
  title,
  text,
  testID,
}: {
  selected: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  title: string;
  text: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${text}`}
      testID={testID}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: selected ? colors.accentLight : colors.surfacePrimary,
          borderColor: selected ? colors.accentPrimary : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.optionHead}>
        {icon}
        <View style={[styles.radio, { borderColor: selected ? colors.accentPrimary : colors.borderStrong }]}>
          {selected ? <View style={[styles.radioDot, { backgroundColor: colors.accentPrimary }]} /> : null}
        </View>
      </View>
      <AppText variant="bodySmall" style={styles.optionTitle}>
        {title}
      </AppText>
      <AppText variant="caption" tone="secondary">
        {text}
      </AppText>
    </Pressable>
  );
}

function DeliveryNotice({ view, maskedMobile }: { view: CodeView; maskedMobile: string }) {
  const { colors } = useTheme();
  const tone: NoticeTone =
    view.kind === "active"
      ? "green"
      : view.kind === "sending" || view.kind === "none"
        ? "blue"
        : view.kind === "locked"
          ? "red"
          : "amber";
  const title =
    view.kind === "active"
      ? `Code sent to ${maskedMobile}`
      : view.kind === "sending"
        ? "Sending your code"
        : view.kind === "failed"
          ? "Code not sent"
          : view.kind === "expired"
            ? "Code expired"
            : view.kind === "locked"
              ? "Too many incorrect attempts"
              : view.kind === "used"
                ? "Code already used"
                : "No code yet";
  const description =
    view.kind === "active"
      ? `${deliveryLine(view)} Expires in ${formatCountdown(view.expiresInSec)}.`
      : deliveryLine(view);
  return (
    <View accessibilityLiveRegion="polite" testID="activate-delivery">
      <NoticeBanner
        tone={tone}
        title={title}
        description={description}
        icon={view.kind === "sending" ? <ActivityIndicator size="small" color={colors.info} /> : undefined}
      />
    </View>
  );
}

function ResendRow({
  show,
  resendLabel,
  canResend,
  waitSec,
  limitReached,
  limitResetsInSec,
  resendsLeft,
  sending,
  disabled,
  onResend,
}: {
  show: boolean;
  resendLabel: string;
  canResend: boolean;
  waitSec: number;
  limitReached: boolean;
  limitResetsInSec: number;
  resendsLeft: number | null;
  sending: boolean;
  disabled: boolean;
  onResend: () => void;
}) {
  const { colors } = useTheme();
  if (!show) return null;
  return (
    <View style={[styles.resendRow, { borderTopColor: colors.border }]}>
      <View style={styles.flex1}>
        <AppText variant="caption" tone="secondary">
          Didn't get it?
        </AppText>
        {resendsLeft !== null ? (
          <AppText variant="caption" tone="muted">
            {limitReached
              ? `Resend limit reached. Try again in ${formatCountdown(limitResetsInSec)}.`
              : `${resendsLeft} ${resendsLeft === 1 ? "resend" : "resends"} left`}
          </AppText>
        ) : null}
      </View>
      {canResend ? (
        <AppButton title={resendLabel} variant="ghost" compact loading={sending} disabled={disabled} onPress={onResend} />
      ) : !limitReached ? (
        <Text
          style={[styles.cooldown, { color: colors.foregroundSecondary }]}
          accessibilityLabel={`Resend available in ${waitSec} seconds`}
        >
          Resend in {formatCountdown(waitSec)}
        </Text>
      ) : null}
    </View>
  );
}

function StatusUnavailableNotice({
  problem,
  onRetry,
  onEmail,
}: {
  problem: QueryProblem;
  onRetry: () => void;
  onEmail: () => void;
}) {
  return (
    <View accessibilityLiveRegion="polite" testID="activate-status-unavailable">
      <NoticeBanner
        tone="amber"
        title={problem === "timeout" ? "Server not responding" : "Can't check your registration"}
        description={
          problem === "timeout"
            ? "Check your internet connection, then try again."
            : "The server couldn't report your code. A code sent at registration can't be checked here, so request a new one below, or use the email link."
        }
      >
        <View style={styles.inlineBtns}>
          <AppButton title="Try again" compact variant="secondary" onPress={onRetry} />
          <AppButton title="Use email link" compact variant="ghost" onPress={onEmail} />
        </View>
      </NoticeBanner>
    </View>
  );
}

function NotPendingNotice({
  status,
  onSignIn,
  onStatus,
  onRegister,
  onChange,
}: {
  status: ActivationStatus;
  onSignIn: () => void;
  onStatus: () => void;
  onRegister: () => void;
  onChange: () => void;
}) {
  switch (status.state) {
    case "already_active":
      return (
        <NoticeBanner tone="green" title="Already activated" description="This account already has a password. Sign in with your mobile number and password.">
          <AppButton title="Sign in" compact onPress={onSignIn} />
        </NoticeBanner>
      );
    case "awaiting_screening":
      return (
        <NoticeBanner tone="blue" title="Still being screened" description="Your application is still being screened. We'll message you when you can activate.">
          <AppButton title="Track application" compact variant="secondary" onPress={onStatus} />
        </NoticeBanner>
      );
    case "blocked":
      return (
        <NoticeBanner tone="red" title="Activation unavailable" description="This account can't be activated right now. Please contact the CPM desk." />
      );
    case "not_found":
      return (
        <NoticeBanner tone="amber" title="No registration found" description="We couldn't find a registration for this number. Check it, or register as a partner.">
          <View style={styles.inlineBtns}>
            <AppButton title="Change number" compact variant="secondary" onPress={onChange} />
            <AppButton title="Register" compact variant="ghost" onPress={onRegister} />
          </View>
        </NoticeBanner>
      );
    default:
      return (
        <NoticeBanner tone="amber" title="Check the number" description="Enter a valid 10-digit Indian mobile number.">
          <AppButton title="Change number" compact variant="secondary" onPress={onChange} />
        </NoticeBanner>
      );
  }
}

function MethodIntro({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.intro}>
      <View style={[styles.introIcon, { backgroundColor: colors.accentLight }]}>{icon}</View>
      <View style={styles.flex1}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="bodySmall" tone="secondary">
          {text}
        </AppText>
      </View>
    </View>
  );
}

function PasswordSetupFields({
  password,
  confirm,
  errors,
  onPassword,
  onConfirm,
}: {
  password: string;
  confirm: string;
  errors: PasswordErrors;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
}) {
  return (
    <View style={styles.pwGroup}>
      <AppInput
        label="Create password"
        required
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        value={password}
        onChangeText={onPassword}
        hint="At least 6 characters."
        error={errors.password}
        testID="activate-password"
      />
      <AppInput
        label="Confirm password"
        required
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        value={confirm}
        onChangeText={onConfirm}
        error={errors.confirm}
        testID="activate-password-confirm"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
    padding: 18,
  },
  flex1: { flex: 1 },
  methods: {
    flexDirection: "row",
    gap: 10,
  },
  option: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    gap: 4,
    minHeight: 96,
  },
  optionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  optionTitle: {
    fontFamily: FONTS.semibold,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  intro: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  introIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  numberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 12,
    paddingVertical: 6,
  },
  numberText: {
    fontFamily: FONTS.monoSemibold,
    fontSize: 16,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  pwGroup: {
    gap: 12,
  },
  resendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    minHeight: 52,
  },
  cooldown: {
    fontFamily: FONTS.monoSemibold,
    fontSize: 13,
    paddingHorizontal: 4,
  },
  verifiedStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
  },
  inlineBtns: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  backBtn: { flex: 1 },
  submitBtn: { flex: 2 },
});
