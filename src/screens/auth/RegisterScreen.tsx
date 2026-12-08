import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { CheckCircle2, Mail, MessageSquareText, Pencil } from "lucide-react-native";
import { ENV } from "../../config/env";
import { errorMessage } from "../../api/errors";
import { useActivationStatus, useRegisterPartner, useValidateReferringEmployee } from "../../api/hooks";
import { AuthLayout } from "../../components/auth/AuthLayout";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  InfoRow,
  SectionCard,
  StepProgress,
  useToast,
} from "../../components/ui";
import { StatusTimeline } from "../../components/onboarding/StatusTimeline";
import { savePendingActivation } from "../../onboarding/pendingActivation";
import { useTheme } from "../../theme/ThemeProvider";
import { codeView, deliveryLine } from "../../utils/activation";
import { withTimeout } from "../../utils/timeout";
import {
  INITIAL_REGISTRATION,
  companyErrors,
  contactErrors,
  normalizeIndianMobile,
  referenceCode,
  type RegistrationField,
  type RegistrationFieldErrors,
  type RegistrationForm,
} from "../../utils/validation";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

const SUBMIT_TIMEOUT_MS = 30_000;
/** How long to wait for the registration code to show up before saying it hasn't. */
const CODE_WAIT_MS = 20_000;

interface SubmittedPartner {
  channelPartnerId: string;
  companyName: string;
  contactPerson: string;
  mobileNumber: string;
  emailId: string;
}

export function RegisterScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const registerMutation = useRegisterPartner();

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<RegistrationForm>(INITIAL_REGISTRATION);
  const [errors, setErrors] = useState<RegistrationFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitted, setSubmitted] = useState<SubmittedPartner | null>(null);

  // Debounced employee ID lookup matching useEmployeeIdCheck
  const rawReferral = (form.referralCode ?? "").trim();
  const [settledReferral, setSettledReferral] = useState(rawReferral);
  useEffect(() => {
    const t = setTimeout(() => setSettledReferral(rawReferral), 400);
    return () => clearTimeout(t);
  }, [rawReferral]);

  const employeeQuery = useValidateReferringEmployee(settledReferral || null);
  const employeeLookup = employeeQuery.data;

  // "unavailable" doesn't block the form: the server validates the ID again on submit.
  const employeeStatus: "idle" | "checking" | "valid" | "invalid" | "unavailable" = !rawReferral
    ? "idle"
    : settledReferral !== rawReferral
      ? "checking"
      : employeeLookup
        ? employeeLookup.valid && employeeLookup.employee
          ? "valid"
          : "invalid"
        : employeeQuery.problem
          ? "unavailable"
          : "checking";

  const updateField = (field: RegistrationField, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
    setSubmitError("");
  };

  const validateStep1 = (): boolean => {
    const found: RegistrationFieldErrors = {
      ...contactErrors(form),
      ...(employeeStatus === "invalid"
        ? {
            referralCode: employeeLookup?.message || "This employee ID isn't active. Check it or leave it blank.",
          }
        : {}),
    };
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const handleContinue = () => {
    if (employeeStatus === "checking") {
      toast.info("Checking the employee ID…", "Try again in a second.");
      return;
    }
    if (validateStep1()) setStep(2);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    const step2Errs = companyErrors(form);
    if (Object.keys(step2Errs).length > 0) {
      setErrors(step2Errs);
      return;
    }

    const cleanMobile = normalizeIndianMobile(form.mobileNumber);
    const trimmedReferral = form.referralCode?.trim();
    const hasReferral = Boolean(trimmedReferral);
    const companyName = form.companyName.trim() || form.contactPerson.trim();

    setSubmitting(true);
    setSubmitError("");
    try {
      const request = registerMutation({
        companyName,
        contactPerson: form.contactPerson.trim(),
        mobileNumber: cleanMobile,
        emailId: form.emailId.trim(),
        alternateContactNumber: form.alternateContactNumber.trim() || undefined,
        // Office address is collected later in Profile -> Office address
        address: "",
        city: "",
        state: "",
        pincode: "",
        origin: ENV.portalWebUrl,
        registrationType: hasReferral ? "referral" : "non_referral",
        referringEmployeeId: hasReferral ? trimmedReferral : undefined,
      });
      const res = await withTimeout(
        request,
        SUBMIT_TIMEOUT_MS,
        "The server hasn't confirmed your application. It may still arrive, so check Track application status with your mobile number before submitting again.",
      );

      // Lets the activation screen resume here if the app is closed (number only, no code).
      void savePendingActivation(res.mobileNumber);
      setSubmitted({
        channelPartnerId: res.channelPartnerId,
        companyName: res.companyName,
        contactPerson: res.contactPerson,
        mobileNumber: res.mobileNumber,
        emailId: res.emailId,
      });
      toast.success("Application submitted");
    } catch (err) {
      const msg = errorMessage(err, "Couldn't submit the application. Please try again.");
      setSubmitError(msg);
      toast.error("Application not submitted", msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <RegistrationSuccess
        submitted={submitted}
        onActivate={() => navigation.replace("Activate", { mobile: submitted.mobileNumber, mode: "otp" })}
        onEmail={() => navigation.replace("Activate", { mobile: submitted.mobileNumber, mode: "mail" })}
        onStatus={() => navigation.replace("ApplicationStatus", { identifier: submitted.mobileNumber })}
        onSignIn={() => navigation.replace("Login", { identifier: submitted.mobileNumber })}
      />
    );
  }

  return (
    <AuthLayout
      title="Become a partner"
      subtitle={step === 1 ? "Step 1 of 2 · Your contact details" : "Step 2 of 2 · Company and review"}
      onBack={() => (step === 2 ? setStep(1) : navigation.goBack())}
      backLabel={step === 2 ? "Back to contact details" : "Back"}
      testID="register-screen"
    >
      <StepProgress steps={[{ label: "Contact details" }, { label: "Company & submit" }]} current={step - 1} />

      {step === 1 ? (
        <AppCard style={styles.card}>
          <AppInput
            label="Your full name"
            required
            placeholder="As on your PAN"
            autoCapitalize="words"
            autoComplete="name"
            value={form.contactPerson}
            onChangeText={(v) => updateField("contactPerson", v)}
            error={errors.contactPerson}
          />

          <AppInput
            label="Mobile number"
            required
            prefixText="+91"
            placeholder="10-digit number"
            keyboardType="phone-pad"
            autoComplete="tel-national"
            maxLength={10}
            monospace
            value={form.mobileNumber}
            onChangeText={(v) => updateField("mobileNumber", v.replace(/\D/g, "").slice(0, 10))}
            error={errors.mobileNumber}
            hint="We'll send a verification code here."
          />

          <AppInput
            label="Email"
            required
            placeholder="name@agency.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            value={form.emailId}
            onChangeText={(v) => updateField("emailId", v)}
            error={errors.emailId}
            hint="Your activation link is sent here."
          />

          <AppInput
            label="Alternate mobile"
            placeholder="Optional"
            keyboardType="phone-pad"
            maxLength={12}
            monospace
            value={form.alternateContactNumber}
            onChangeText={(v) => updateField("alternateContactNumber", v.replace(/\D/g, ""))}
          />

          <View style={styles.referral}>
            <AppInput
              label="Referred by a Manju employee?"
              placeholder="Employee ID (optional)"
              autoCapitalize="characters"
              autoCorrect={false}
              value={form.referralCode}
              onChangeText={(v) => updateField("referralCode", v)}
              error={errors.referralCode}
              hint={employeeStatus === "idle" ? "Leave blank if nobody referred you." : undefined}
            />
            {employeeStatus === "checking" ? (
              <View style={styles.refStatus}>
                <ActivityIndicator size="small" color={colors.foregroundMuted} />
                <AppText variant="caption" tone="secondary">
                  Checking employee ID…
                </AppText>
              </View>
            ) : employeeStatus === "unavailable" ? (
              <View style={styles.refStatus}>
                <AppText variant="caption" tone="warning" style={styles.flex1}>
                  Couldn't check this ID right now. It will be checked when you submit.
                </AppText>
                <AppButton title="Check again" variant="ghost" compact onPress={employeeQuery.retry} />
              </View>
            ) : employeeStatus === "valid" && employeeLookup?.employee ? (
              <View style={styles.refStatus}>
                <CheckCircle2 size={15} color={colors.success} />
                <AppText variant="caption" tone="success">
                  {employeeLookup.employee.name} · {employeeLookup.employee.designation}
                </AppText>
              </View>
            ) : null}
          </View>

          <AppButton title="Continue" onPress={handleContinue} />
        </AppCard>
      ) : (
        <>
          <AppCard style={styles.card}>
            <AppInput
              label="Company or agency name"
              placeholder="Registered company, agency or firm"
              value={form.companyName}
              onChangeText={(v) => updateField("companyName", v)}
              error={errors.companyName}
              hint="Leave blank if you're registering as an individual."
            />
          </AppCard>

          <SectionCard
            title="Check your details"
            action={
              <AppButton
                title="Edit"
                variant="ghost"
                compact
                icon={<Pencil size={15} color={colors.accentPrimary} />}
                onPress={() => setStep(1)}
              />
            }
          >
            <View>
              <InfoRow label="Name" value={form.contactPerson} />
              <InfoRow label="Mobile" value={`+91 ${form.mobileNumber}`} mono />
              <InfoRow label="Email" value={form.emailId} />
              {form.alternateContactNumber ? (
                <InfoRow label="Alternate mobile" value={form.alternateContactNumber} mono />
              ) : null}
              <InfoRow
                label="Referred by"
                value={
                  rawReferral
                    ? employeeStatus === "valid" && employeeLookup?.employee
                      ? `${employeeLookup.employee.name} (${rawReferral})`
                      : rawReferral
                    : "Nobody"
                }
                divider={false}
              />
            </View>
            <AppText variant="caption" tone="secondary">
              After you submit we'll email an activation link and text a verification code. You can add your office
              address later in Profile.
            </AppText>
          </SectionCard>

          {submitError ? (
            <AppText variant="bodySmall" tone="error" accessibilityLiveRegion="polite">
              {submitError}
            </AppText>
          ) : null}

          <View style={styles.step2Actions}>
            <AppButton
              title="Back"
              variant="secondary"
              onPress={() => setStep(1)}
              disabled={submitting}
              style={styles.backBtn}
            />
            <AppButton title="Submit application" onPress={handleSubmit} loading={submitting} style={styles.submitBtn} />
          </View>
        </>
      )}
    </AuthLayout>
  );
}

function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!user || !domain) return email;
  return `${user.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, user.length - 2)))}@${domain}`;
}

/**
 * After registration: what was requested (not "delivered"), where, and the one next step.
 * The mobile code's live state comes from the server; nothing here holds a code or link.
 */
function RegistrationSuccess({
  submitted,
  onActivate,
  onEmail,
  onStatus,
  onSignIn,
}: {
  submitted: SubmittedPartner;
  onActivate: () => void;
  onEmail: () => void;
  onStatus: () => void;
  onSignIn: () => void;
}) {
  const { colors } = useTheme();
  const { data: status, problem, retry } = useActivationStatus(submitted.mobileNumber);
  const code = status?.state === "pending" ? status.code : null;
  const view = codeView(code, Date.now());
  const masked = status?.state === "pending" ? status.maskedMobile : `+91 ${submitted.mobileNumber}`;

  const waitingForCode = Boolean(status) && view.kind === "none";
  const [codeOverdue, setCodeOverdue] = useState(false);
  useEffect(() => {
    if (!waitingForCode) {
      setCodeOverdue(false);
      return;
    }
    const t = setTimeout(() => setCodeOverdue(true), CODE_WAIT_MS);
    return () => clearTimeout(t);
  }, [waitingForCode]);

  const codeLine =
    !status && problem === "server"
      ? "We couldn't confirm that a code was sent. Open Enter mobile code and tap Send code, or use the email link."
      : !status && problem === "timeout"
        ? "The server isn't responding, so we can't confirm your code. Check your connection."
        : !status
          ? "Checking your code…"
          : view.kind === "none"
            ? codeOverdue
              ? "No code has been sent yet. Open Enter mobile code and tap Send code."
              : "Requesting your code…"
            : deliveryLine(view);
  const codeWarning = (!status && problem !== null) || view.kind === "failed" || codeOverdue;

  return (
    <AuthLayout
      title="Application submitted"
      subtitle={`Thanks, ${submitted.contactPerson}. Activate your account to continue.`}
      testID="register-success"
    >
      <AppCard style={styles.card}>
        <View style={styles.successRow}>
          <View style={[styles.successIcon, { backgroundColor: colors.successLight }]}>
            <CheckCircle2 size={20} color={colors.success} />
          </View>
          <View style={styles.flex1}>
            <AppText variant="heading">{submitted.companyName || submitted.contactPerson}</AppText>
            <AppText variant="mono" tone="secondary">
              {referenceCode(submitted.channelPartnerId)}
            </AppText>
          </View>
        </View>

        <View style={styles.channel} accessibilityLiveRegion="polite" testID="register-success-code">
          <MessageSquareText size={18} color={colors.accentPrimary} />
          <View style={styles.flex1}>
            <AppText variant="bodySmall">6-digit code to {masked}</AppText>
            <AppText variant="caption" tone={codeWarning ? "warning" : "secondary"}>
              {codeLine}
            </AppText>
            {!status && problem ? (
              <AppButton title="Check again" variant="ghost" compact onPress={retry} />
            ) : null}
          </View>
        </View>
        <View style={styles.channel}>
          <Mail size={18} color={colors.accentPrimary} />
          <View style={styles.flex1}>
            <AppText variant="bodySmall">Activation link to {maskEmail(submitted.emailId)}</AppText>
            <AppText variant="caption" tone="secondary">
              Email requested. Check your inbox and spam folder.
            </AppText>
          </View>
        </View>
      </AppCard>

      <SectionCard title="Next steps">
        <StatusTimeline
          current={2}
          currentTitle="Activate your account"
          currentDescription="Enter the mobile code, or open the email link, and create your password. Then upload your documents for review."
        />
      </SectionCard>

      <View style={styles.actionStack}>
        <AppButton
          title="Enter mobile code"
          onPress={onActivate}
          icon={<MessageSquareText size={16} color="#FFFFFF" />}
          accessibilityHint="Opens activation with your registered mobile number filled in"
          testID="register-success-activate"
        />
        <AppButton title="Use the email link instead" variant="secondary" onPress={onEmail} />
        <AppButton title="Track application status" variant="ghost" onPress={onStatus} />
        <AppButton title="Back to sign in" variant="ghost" onPress={onSignIn} />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  channel: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  card: {
    gap: 16,
    padding: 18,
  },
  flex1: { flex: 1 },
  referral: {
    gap: 6,
  },
  refStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 2,
  },
  step2Actions: {
    flexDirection: "row",
    gap: 10,
  },
  backBtn: { flex: 1 },
  submitBtn: { flex: 2 },
  successRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  successIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  actionStack: {
    gap: 10,
  },
});
