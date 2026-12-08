import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { errorMessage } from "../../api/errors";
import { useMmsProjects, useUpdateLead } from "../../api/hooks";
import { useAuth } from "../../auth/AuthContext";
import { ProjectPickerSheet } from "../../components/leads/ProjectPickerSheet";
import {
  AppButton,
  AppInput,
  AppText,
  KeyboardScreen,
  NoticeBanner,
  ScreenHeader,
  SectionCard,
  SelectField,
  useToast,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { normalizeIndianMobile, validateLeadForm, type LeadFieldErrors } from "../../utils/validation";
import type { AppStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AppStackParamList, "EditLead">;

export function EditLeadScreen({ navigation, route }: Props) {
  const { lead } = route.params;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { partnerId } = useAuth();
  const { projectOptions, isLoading: projectsLoading, refresh: refreshProjects } = useMmsProjects();
  const updateLead = useUpdateLead();

  const [leadName, setLeadName] = useState(lead.leadName);
  const [mobileNumber, setMobileNumber] = useState(lead.mobileNumber);
  const [alternateNumber, setAlternateNumber] = useState(lead.alternateNumber ?? "");
  const [email, setEmail] = useState(lead.email ?? "");
  const [location, setLocation] = useState(lead.location ?? "");
  const [preferredProjectId, setPreferredProjectId] = useState(lead.preferredProjectId);
  const [preferredProjectName, setPreferredProjectName] = useState(lead.preferredProjectName);
  const [executiveName, setExecutiveName] = useState(lead.executiveName ?? "");
  const [remarks, setRemarks] = useState(lead.remarks ?? "");

  const [errors, setErrors] = useState<LeadFieldErrors>({});
  const [serverRejection, setServerRejection] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [projectSheetOpen, setProjectSheetOpen] = useState(false);

  const mobileChanged = normalizeIndianMobile(mobileNumber) !== normalizeIndianMobile(lead.mobileNumber);
  const projectChanged = preferredProjectId !== lead.preferredProjectId;

  const handleSave = async () => {
    if (submitting || !partnerId) return;
    const found = validateLeadForm({ leadName, mobileNumber, preferredProjectId });
    setErrors(found);
    const first = Object.values(found)[0];
    if (first) {
      toast.error("Check the highlighted fields", first);
      return;
    }

    setSubmitting(true);
    setServerRejection(null);
    try {
      const res = await updateLead({
        channelPartnerId: partnerId,
        leadId: lead._id,
        leadName: leadName.trim(),
        mobileNumber: normalizeIndianMobile(mobileNumber),
        alternateNumber: alternateNumber.trim() || undefined,
        email: email.trim() || undefined,
        location: location.trim() || undefined,
        budget: lead.budget,
        requirement: lead.requirement,
        propertyType: lead.propertyType,
        preferredProjectId,
        preferredProjectName,
        executiveName: executiveName.trim() || undefined,
        remarks: remarks.trim() || undefined,
      });

      if (!res.success || res.isDuplicate) {
        const clean = res.reason || res.message || "Another active lead already uses this number for this project.";
        setServerRejection(clean);
        toast.error("Changes not saved", clean);
        return;
      }

      toast.success("Lead updated");
      navigation.goBack();
    } catch (err) {
      const msg = errorMessage(err, "Couldn't save the changes. Check your connection and try again.");
      const clean = msg.replace(/LEAD_DUPLICATE_BLOCKED:\s*/i, "");
      setServerRejection(clean);
      toast.error("Changes not saved", clean);
    } finally {
      setSubmitting(false);
    }
  };

  const footer = (
    <View
      style={[
        styles.footer,
        { paddingBottom: insets.bottom + 12, backgroundColor: colors.surfacePrimary, borderTopColor: colors.border },
      ]}
    >
      <AppButton title={submitting ? "Saving…" : "Save changes"} loading={submitting} onPress={handleSave} />
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader title="Edit lead" subtitle={lead.leadName} onBack={() => navigation.goBack()} />
      <KeyboardScreen footer={footer}>
        {serverRejection ? (
          <NoticeBanner tone="red" title="The server did not accept these changes" description={serverRejection} />
        ) : null}

        <SectionCard title="Customer">
          <AppInput
            label="Full name"
            required
            autoCapitalize="words"
            value={leadName}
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
            keyboardType="phone-pad"
            maxLength={10}
            monospace
            value={mobileNumber}
            onChangeText={(v) => {
              setMobileNumber(v.replace(/\D/g, "").slice(0, 10));
              setErrors((p) => ({ ...p, mobileNumber: undefined }));
              setServerRejection(null);
            }}
            error={errors.mobileNumber}
            hint={mobileChanged ? "The new number will be checked for duplicates when you save." : undefined}
          />
          <AppInput
            label="Alternate number"
            placeholder="Optional"
            keyboardType="phone-pad"
            maxLength={12}
            monospace
            value={alternateNumber}
            onChangeText={(v) => setAlternateNumber(v.replace(/\D/g, ""))}
          />
          <AppInput
            label="Email"
            placeholder="Optional"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
          <AppInput label="City or area" placeholder="Optional" value={location} onChangeText={setLocation} />
        </SectionCard>

        <SectionCard title="Project and notes">
          <SelectField
            label="Preferred project"
            required
            value={preferredProjectName}
            placeholder="Choose a project"
            error={errors.preferredProjectId}
            hint={projectChanged ? "The new project will be checked for duplicates when you save." : undefined}
            onPress={() => setProjectSheetOpen(true)}
          />
          <AppInput label="Your sales executive" placeholder="Optional" value={executiveName} onChangeText={setExecutiveName} />
          <AppInput label="Remarks" placeholder="Optional" multiline value={remarks} onChangeText={setRemarks} />
        </SectionCard>

        <AppText variant="caption" tone="muted" style={styles.note}>
          Protection dates and status are managed by Manju Groups and don't change when you edit details.
        </AppText>
      </KeyboardScreen>

      <ProjectPickerSheet
        visible={projectSheetOpen}
        options={projectOptions}
        selected={preferredProjectId}
        loading={projectsLoading}
        onRefresh={refreshProjects}
        onClose={() => setProjectSheetOpen(false)}
        onSelect={(opt) => {
          setPreferredProjectId(opt.value);
          setPreferredProjectName(opt.name);
          setErrors((p) => ({ ...p, preferredProjectId: undefined }));
          setServerRejection(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  note: { paddingHorizontal: 4 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
