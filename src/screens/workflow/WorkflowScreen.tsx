import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check } from "lucide-react-native";
import { useProtectionSettings } from "../../api/hooks";
import { useLeadAccess } from "../../hooks/useLeadAccess";
import { AppText, NoticeBanner, ScreenHeader, SectionCard, StatusChip } from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS } from "../../theme/tokens";

export function WorkflowScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { initialDays, svExtensionDays, engagementThresholdDays, isLoading } = useProtectionSettings();
  const totalDays = initialDays + svExtensionDays;
  const { viaException } = useLeadAccess();

  // Days come from MMS settings (cp.protection.*); nothing here is hard-coded policy.
  const steps: Array<{ title: string; who: string; text: string; tag?: string }> = [
    { title: "Register", who: "You", text: "Sign up with your contact details. Mobile and email are checked for duplicates." },
    { title: "Activate your account", who: "You", text: "Use the activation link or a mobile OTP, then set your password." },
    { title: "Add documents & bank", who: "You", text: "Upload the requested KYC documents and your bank details." },
    { title: "Manager review", who: "Channel Partner Manager", text: "Your manager checks your documents and approves the account." },
    {
      title: "Submit leads",
      who: "You",
      text: viaException
        ? `Your CPM has allowed you to add leads before your documents are approved, so you can do this step now. Each new customer is checked for duplicates. Accepted leads are protected for ${initialDays} days.`
        : `Each new customer is checked for duplicates. Accepted leads are protected for ${initialDays} days.`,
      tag: `${initialDays} days`,
    },
    { title: "Telecaller follow-up", who: "Manju sales team", text: "The sales team calls the customer and schedules a site visit." },
    {
      title: "Site visit",
      who: "Site team",
      text: `A completed site visit extends protection by ${svExtensionDays} days (${totalDays} days in total).`,
      tag: `+${svExtensionDays} days`,
    },
    { title: "Booking & commission", who: "Sales & accounts", text: "When the customer books, your commission is processed as per the project rule." },
  ];

  const capabilities = [
    "Submit and import customer leads",
    `See protection days left on every lead (${initialDays} + ${svExtensionDays} days after a site visit)`,
    "Follow telecaller progress and the activity timeline",
    "Check project commission rules and estimate payouts",
    "Upload documents and keep bank details up to date",
    "Get alerts for approvals and expiring protection",
  ];

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader title="How it works" subtitle="Partner journey and lead protection" onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <NoticeBanner
          tone="purple"
          title={
            isLoading
              ? "Loading current protection rules…"
              : `New leads: ${initialDays} days · after site visit: +${svExtensionDays} days`
          }
          description={
            isLoading
              ? undefined
              : `Inactive customers become available again after ${engagementThresholdDays} days without engagement. Rules come from Manju's live settings.`
          }
        />

        <SectionCard title="Your journey" description="From registration to commission">
          <View>
            {steps.map((s, i) => {
              const last = i === steps.length - 1;
              return (
                <View key={s.title} style={styles.step} accessible accessibilityLabel={`Step ${i + 1}: ${s.title}. ${s.text}`}>
                  <View style={styles.rail}>
                    <View style={[styles.num, { backgroundColor: colors.accentLight }]}>
                      <Text style={[styles.numText, { color: colors.accentPrimary }]}>{i + 1}</Text>
                    </View>
                    {!last ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
                  </View>
                  <View style={[styles.stepBody, !last ? styles.stepGap : null]}>
                    <View style={styles.stepHead}>
                      <AppText variant="subheading" style={styles.flex}>
                        {s.title}
                      </AppText>
                      {s.tag && !isLoading ? <StatusChip label={s.tag} tone="violet" /> : null}
                    </View>
                    <AppText variant="caption" tone="muted">
                      {s.who}
                    </AppText>
                    <AppText variant="bodySmall" tone="secondary">
                      {s.text}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </SectionCard>

        <SectionCard title="What you can do in the app">
          <View style={styles.capList}>
            {capabilities.map((c) => (
              <View key={c} style={styles.capRow}>
                <Check size={16} color={colors.success} strokeWidth={2.4} />
                <AppText variant="bodySmall" style={styles.flex}>
                  {c}
                </AppText>
              </View>
            ))}
          </View>
        </SectionCard>

        <AppText variant="caption" tone="muted" align="center">
          Site visits and bookings are confirmed by Manju's sales team. Your app updates automatically.
        </AppText>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: DIMENS.screenPaddingH, gap: 14 },
  step: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center", width: 28 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  numText: { fontFamily: FONTS.monoSemibold, fontSize: 13 },
  line: { width: 2, flex: 1, marginVertical: 4, borderRadius: 1 },
  stepBody: { flex: 1, gap: 3, paddingTop: 3 },
  stepGap: { paddingBottom: 16 },
  stepHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  capList: { gap: 10 },
  capRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
});
