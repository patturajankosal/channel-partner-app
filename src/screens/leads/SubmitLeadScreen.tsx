import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ShieldAlert, ShieldCheck } from "lucide-react-native";
import { errorMessage } from "../../api/errors";
import {
  useCheckLeadDuplicate,
  useMmsProjects,
  useProtectionSettings,
  useSubmitLead,
} from "../../api/hooks";
import { useAuth } from "../../auth/AuthContext";
import { ImportLeadsPanel } from "../../components/leads/ImportLeadsPanel";
import { ProjectPickerSheet } from "../../components/leads/ProjectPickerSheet";
import {
  AppButton,
  AppInput,
  AppText,
  KeyboardScreen,
  NoticeBanner,
  OptionSheet,
  ScreenHeader,
  SectionCard,
  SegmentedTabs,
  SelectField,
  chipColors,
  useToast,
} from "../../components/ui";
import type { ChipTone } from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { duplicateCategoryCopy } from "../../utils/leadPresentation";
import { leadAccessRejection, submitBlockedReason } from "../../utils/partnerRules";
import { LeadPermissionNotice } from "../../components/leads/LeadPermissionNotice";
import { useLeadAccess } from "../../hooks/useLeadAccess";
import {
  formatDateShort,
  normalizeIndianMobile,
  validateLeadForm,
  type LeadFieldErrors,
} from "../../utils/validation";
import type { AppStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AppStackParamList, "SubmitLead">;

// Values are what the backend/web portal store; labels are display only.
const PROPERTY_TYPES = [
  { value: "Plot", label: "Residential Villa Plot" },
  { value: "Villa", label: "Individual Villa" },
  { value: "Commercial", label: "Commercial Plot" },
  { value: "Apartment", label: "Apartment / Flat" },
];

const BUDGETS = [
  { value: "15-30 Lakhs", label: "15 - 30 Lakhs" },
  { value: "30-50 Lakhs", label: "30 - 50 Lakhs" },
  { value: "50-75 Lakhs", label: "50 - 75 Lakhs" },
  { value: "75 Lakhs - 1 Crore", label: "75 Lakhs - 1 Crore" },
  { value: "1 Crore+", label: "Above 1 Crore" },
];

const TIMELINES = [
  { value: "Immediate Investment", label: "Immediate Investment (This Month)" },
  { value: "Ready to Build in 3 Months", label: "Ready to Build in 3 Months" },
  { value: "Long-term Wealth Creation", label: "Long-term Wealth Creation (1+ Yr)" },
  { value: "NRI Remote Purchase", label: "NRI Remote Purchase" },
];

const labelFor = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? v;

type PickerKind = "project" | "propertyType" | "budget" | "requirement" | null;

export function SubmitLeadScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { partner, partnerId } = useAuth();
  const {
    projects,
    projectOptions,
    isLoading: projectsLoading,
    error: projectsError,
    refresh: refreshProjects,
  } = useMmsProjects();
  const { initialDays } = useProtectionSettings();
  const submitLead = useSubmitLead();

  const [entryMode, setEntryMode] = useState<"manual" | "import">(
    route.params?.mode === "import" ? "import" : "manual",
  );

  const [leadName, setLeadName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [alternateNumber, setAlternateNumber] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [preferredProjectId, setPreferredProjectId] = useState("");
  const [preferredProjectName, setPreferredProjectName] = useState("");
  const [propertyType, setPropertyType] = useState("");
  const [budget, setBudget] = useState("");
  const [requirement, setRequirement] = useState("");
  const [executiveName, setExecutiveName] = useState("");
  const [remarks, setRemarks] = useState("");

  const [errors, setErrors] = useState<LeadFieldErrors>({});
  const [serverRejection, setServerRejection] = useState<{ title: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [picker, setPicker] = useState<PickerKind>(null);

  const leadAccess = useLeadAccess();
  const canSubmitLeads = leadAccess.canSubmitLeads;
  const editable = canSubmitLeads && !submitting;

  // Server-side duplicate check (cpLeads.checkDuplicate) once mobile + project are set.
  const preCheck = useCheckLeadDuplicate(partnerId, mobileNumber, preferredProjectId, alternateNumber);
  const checkRequested = Boolean(partnerId && mobileNumber.length === 10 && preferredProjectId);
  const checking = checkRequested && preCheck === undefined;
  const preCheckBlocked = Boolean(
    checkRequested && preCheck && (preCheck.isDuplicate || preCheck.status === "invalid" || preCheck.eligible === false),
  );
  const checkCopy = preCheck ? duplicateCategoryCopy(preCheck.category, initialDays) : null;

  const handleSubmit = async () => {
    if (submitting) return;
    if (!partnerId) {
      toast.error("Your session has ended. Please sign in again.");
      return;
    }
    if (!canSubmitLeads) {
      toast.error(leadAccess.blockedReason ?? submitBlockedReason(partner?.status));
      return;
    }

    const fieldErrors = validateLeadForm({ leadName, mobileNumber, preferredProjectId });
    setErrors(fieldErrors);
    const firstErr = Object.values(fieldErrors)[0];
    if (firstErr) {
      toast.error("Check the highlighted fields", firstErr);
      return;
    }

    if (preCheckBlocked && preCheck?.reason) {
      setServerRejection({ title: "The server did not accept this lead", message: preCheck.reason });
      toast.error("This customer can't be registered", preCheck.reason);
      return;
    }

    setSubmitting(true);
    setServerRejection(null);
    try {
      const res = await submitLead({
        channelPartnerId: partnerId,
        leadName: leadName.trim(),
        mobileNumber: normalizeIndianMobile(mobileNumber),
        alternateNumber: alternateNumber.trim() || undefined,
        email: email.trim() || undefined,
        location: location.trim() || undefined,
        budget: budget || undefined,
        requirement: requirement || undefined,
        propertyType: propertyType || undefined,
        preferredProjectId,
        preferredProjectName,
        source: "channel_partner",
        executiveName: executiveName.trim() || undefined,
        remarks: remarks.trim() || undefined,
      });

      if (!res.success) {
        const cleanReason =
          res.reason ||
          (res.message ? res.message.replace("LEAD_DUPLICATE_BLOCKED: ", "") : "This customer is already registered.");
        setServerRejection({ title: "The server did not accept this lead", message: cleanReason });
        toast.error("Lead not submitted", cleanReason);
        return;
      }

      toast.success(
        res.message,
        `Protected for ${res.protectionDays} days, until ${formatDateShort(res.protectionExpiresAt)}.`,
      );
      navigation.goBack();
    } catch (err) {
      const msg = errorMessage(err, "Couldn't submit the lead. Check your connection and try again.");
      const accessChanged = leadAccessRejection(msg);
      if (accessChanged) {
        // Permission changed after this screen opened (exception switched off, account status
        // changed). The session update disables the form too; say why this lead was refused.
        setServerRejection({
          title: accessChanged.title,
          message: `${accessChanged.message}\n\nServer message: ${accessChanged.serverMessage}`,
        });
        toast.error(accessChanged.title, accessChanged.serverMessage);
      } else if (msg.includes("LEAD_DUPLICATE_BLOCKED")) {
        const clean = msg.replace(/LEAD_DUPLICATE_BLOCKED:\s*/i, "");
        setServerRejection({ title: "The server did not accept this lead", message: clean });
        toast.error("Lead not submitted", clean);
      } else {
        setServerRejection({ title: "The server did not accept this lead", message: msg });
        toast.error("Lead not submitted", msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const footer =
    entryMode === "manual" ? (
      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + 12, backgroundColor: colors.surfacePrimary, borderTopColor: colors.border },
        ]}
      >
        <AppButton
          title={submitting ? "Submitting…" : `Submit and protect for ${initialDays} days`}
          loading={submitting}
          disabled={!canSubmitLeads || preCheckBlocked || checking}
          onPress={handleSubmit}
          testID="submit-lead"
        />
        {preCheckBlocked ? (
          <AppText variant="caption" tone="error" style={styles.center}>
            This customer can't be registered — see the check result above.
          </AppText>
        ) : null}
      </View>
    ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        title="New lead"
        subtitle={`Register a customer to protect them for ${initialDays} days`}
        onBack={() => navigation.goBack()}
      />

      <KeyboardScreen footer={footer}>
        <SegmentedTabs<"manual" | "import">
          items={[
            { value: "manual", label: "One customer" },
            { value: "import", label: "Import leads" },
          ]}
          selected={entryMode}
          onSelect={setEntryMode}
        />

        <LeadPermissionNotice onOpenDocuments={() => navigation.navigate("Documents")} />

        {serverRejection && entryMode === "manual" ? (
          <NoticeBanner tone="red" title={serverRejection.title} description={serverRejection.message} />
        ) : null}

        {entryMode === "import" ? (
          <ImportLeadsPanel
            partnerId={partnerId}
            canSubmitLeads={canSubmitLeads}
            projects={projects}
            projectsLoaded={!projectsLoading && !projectsError}
            projectsLoading={projectsLoading}
            initialDays={initialDays}
            onViewLeads={() => navigation.navigate("MainTabs", { screen: "LeadsTab" })}
          />
        ) : (
          <>
            <SectionCard title="Customer">
              <AppInput
                label="Full name"
                required
                placeholder="As the customer would say it"
                autoCapitalize="words"
                value={leadName}
                editable={editable}
                onChangeText={(v) => {
                  setLeadName(v);
                  setErrors((p) => ({ ...p, leadName: undefined }));
                }}
                error={errors.leadName}
              />
              <AppInput
                label="Mobile number"
                required
                prefixText="+91"
                placeholder="10-digit mobile"
                keyboardType="phone-pad"
                maxLength={10}
                monospace
                value={mobileNumber}
                editable={editable}
                onChangeText={(v) => {
                  setMobileNumber(v.replace(/\D/g, "").slice(0, 10));
                  setErrors((p) => ({ ...p, mobileNumber: undefined }));
                  setServerRejection(null);
                }}
                error={errors.mobileNumber}
                testID="lead-mobile"
              />
              <AppInput
                label="Alternate number"
                placeholder="Optional"
                keyboardType="phone-pad"
                maxLength={12}
                monospace
                value={alternateNumber}
                editable={editable}
                onChangeText={(v) => setAlternateNumber(v.replace(/\D/g, ""))}
              />
              <AppInput
                label="Email"
                placeholder="Optional"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                editable={editable}
                onChangeText={setEmail}
              />
              <AppInput
                label="City or area"
                placeholder="Optional"
                value={location}
                editable={editable}
                onChangeText={setLocation}
              />
            </SectionCard>

            <SectionCard title="Project">
              <SelectField
                label="Preferred project"
                required
                value={preferredProjectName}
                placeholder={projectsLoading ? "Loading projects…" : "Choose a project"}
                error={errors.preferredProjectId}
                disabled={!editable}
                onPress={() => setPicker("project")}
              />

              {/* Server duplicate check result */}
              {checkRequested ? (
                checking ? (
                  <View style={[styles.check, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
                    <ActivityIndicator size="small" color={colors.accentPrimary} />
                    <AppText variant="bodySmall" tone="secondary" style={styles.flex1}>
                      Checking whether this customer is already registered…
                    </AppText>
                  </View>
                ) : preCheck && checkCopy ? (
                  <DuplicateCheckCard
                    blocked={preCheckBlocked}
                    title={checkCopy.title}
                    tone={preCheckBlocked && checkCopy.tone === "green" ? "red" : checkCopy.tone}
                    reason={preCheck.reason || checkCopy.explanation}
                    suggestedFix={preCheck.suggestedFix}
                  />
                ) : null
              ) : (
                <AppText variant="caption" tone="muted">
                  Enter the mobile number and project to check if this customer is already registered.
                </AppText>
              )}

              <SelectField
                label="Property type"
                value={propertyType ? labelFor(PROPERTY_TYPES, propertyType) : ""}
                placeholder="Optional"
                disabled={!editable}
                onPress={() => setPicker("propertyType")}
              />
              <SelectField
                label="Budget"
                value={budget ? labelFor(BUDGETS, budget) : ""}
                placeholder="Optional"
                disabled={!editable}
                onPress={() => setPicker("budget")}
              />
              <SelectField
                label="Buying timeline"
                value={requirement ? labelFor(TIMELINES, requirement) : ""}
                placeholder="Optional"
                disabled={!editable}
                onPress={() => setPicker("requirement")}
              />
            </SectionCard>

            <SectionCard title="Notes">
              <AppInput
                label="Your sales executive"
                placeholder="Optional"
                value={executiveName}
                editable={editable}
                onChangeText={setExecutiveName}
              />
              <AppInput
                label="Remarks"
                placeholder="Visit plans or preferences (optional)"
                multiline
                value={remarks}
                editable={editable}
                onChangeText={setRemarks}
              />
            </SectionCard>
          </>
        )}
      </KeyboardScreen>

      <ProjectPickerSheet
        visible={picker === "project"}
        options={projectOptions}
        selected={preferredProjectId}
        loading={projectsLoading}
        onRefresh={refreshProjects}
        onClose={() => setPicker(null)}
        onSelect={(opt) => {
          setPreferredProjectId(opt.value);
          setPreferredProjectName(opt.name);
          setErrors((p) => ({ ...p, preferredProjectId: undefined }));
          setServerRejection(null);
        }}
      />
      <OptionSheet
        visible={picker === "propertyType"}
        title="Property type"
        options={PROPERTY_TYPES}
        selected={propertyType}
        onSelect={setPropertyType}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === "budget"}
        title="Budget"
        options={BUDGETS}
        selected={budget}
        onSelect={setBudget}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === "requirement"}
        title="Buying timeline"
        options={TIMELINES}
        selected={requirement}
        onSelect={setRequirement}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

function DuplicateCheckCard({
  blocked,
  title,
  tone,
  reason,
  suggestedFix,
}: {
  blocked: boolean;
  title: string;
  tone: ChipTone;
  reason?: string;
  suggestedFix?: string;
}) {
  const { colors } = useTheme();
  const c = chipColors(colors, tone);
  const Icon = blocked ? ShieldAlert : ShieldCheck;
  return (
    <View
      accessibilityRole={blocked ? "alert" : undefined}
      testID="duplicate-check"
      style={[styles.check, { backgroundColor: c.bg, borderColor: c.fg }]}
    >
      <Icon size={18} color={c.fg} />
      <View style={styles.flex1}>
        <AppText variant="subheading">{title}</AppText>
        {reason ? (
          <AppText variant="bodySmall" tone="secondary">
            {reason}
          </AppText>
        ) : null}
        {suggestedFix ? (
          <AppText variant="caption" tone="primary" style={styles.mt4}>
            What you can do: {suggestedFix}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex1: { flex: 1 },
  center: { textAlign: "center" },
  mt4: { marginTop: 4 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  check: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
});
