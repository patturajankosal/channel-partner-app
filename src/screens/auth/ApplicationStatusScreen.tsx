import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SearchX } from "lucide-react-native";
import { useApplicationStatus } from "../../api/hooks";
import { AuthLayout } from "../../components/auth/AuthLayout";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  EmptyState,
  InfoRow,
  NoticeBanner,
  PartnerStatusBadge,
  SectionCard,
  SkeletonList,
  StatusChip,
} from "../../components/ui";
import { StatusTimeline } from "../../components/onboarding/StatusTimeline";
import { useTheme } from "../../theme/ThemeProvider";
import { formatDateShort, referenceCode } from "../../utils/validation";
import type { AuthStackParamList } from "../../navigation/types";
import type { PartnerStatus } from "../../types/api";

type Props = NativeStackScreenProps<AuthStackParamList, "ApplicationStatus">;

/** One plain sentence telling the applicant what happens next for each server status. */
function nextStepCopy(status?: PartnerStatus): { tone: "blue" | "purple" | "green" | "red" | "amber"; title: string; text: string } | null {
  switch (status) {
    case "registered":
      return { tone: "blue", title: "Nothing to do yet", text: "The Channel Partner team is reviewing your registration. You'll get an SMS when it's approved." };
    case "activation_pending":
      return { tone: "purple", title: "Next: activate your account", text: "Set your password using the email link or a one-time code on your mobile." };
    case "activated":
    case "documents_pending":
      return { tone: "amber", title: "Next: upload your documents", text: "Sign in and open Documents to upload the required KYC files." };
    case "under_review":
      return { tone: "blue", title: "Documents under review", text: "We're checking your documents. You'll be notified when the review is done." };
    case "approved":
      return { tone: "green", title: "You're approved", text: "Sign in to submit leads and track their protection." };
    case "rejected":
      return { tone: "red", title: "Application not approved", text: "See the reason below. Contact the CPM desk if you have questions." };
    case "suspended":
      return { tone: "amber", title: "Account on hold", text: "Please contact the CPM desk." };
    case "deactivated":
      return { tone: "red", title: "Account deactivated", text: "Please contact Manju Groups Head Office." };
    default:
      return null;
  }
}

export function ApplicationStatusScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const initial = route.params?.identifier ?? "";

  const [inputIdentifier, setInputIdentifier] = useState(initial);
  const [queryIdentifier, setQueryIdentifier] = useState(initial);
  const [inputError, setInputError] = useState("");

  useEffect(() => {
    if (route.params?.identifier) {
      setInputIdentifier(route.params.identifier);
      setQueryIdentifier(route.params.identifier);
    }
  }, [route.params?.identifier]);

  const statusQuery = useApplicationStatus(queryIdentifier.trim() || null);
  const result = statusQuery.data;

  const handleTrack = () => {
    const clean = inputIdentifier.trim();
    if (!clean) {
      setInputError("Enter your registered mobile number or email.");
      return;
    }
    setInputError("");
    setQueryIdentifier(clean);
  };

  const next = result && result.found ? nextStepCopy(result.status) : null;

  return (
    <AuthLayout
      title="Application status"
      subtitle="Check where your Channel Partner application stands."
      onBack={() => navigation.goBack()}
      testID="status-screen"
    >
      <AppCard style={styles.card}>
        <AppInput
          label="Mobile number or email"
          placeholder="Used when you registered"
          autoCapitalize="none"
          autoCorrect={false}
          value={inputIdentifier}
          onChangeText={(txt) => {
            setInputIdentifier(txt);
            setInputError("");
          }}
          onSubmitEditing={handleTrack}
          returnKeyType="search"
          error={inputError}
        />
        <View style={styles.btnRow}>
          <AppButton title="Check status" onPress={handleTrack} style={styles.flex1} />
          {queryIdentifier ? (
            <AppButton
              title="Clear"
              variant="secondary"
              onPress={() => {
                setInputIdentifier("");
                setQueryIdentifier("");
              }}
            />
          ) : null}
        </View>
      </AppCard>

      {!queryIdentifier ? (
        <SectionCard title="How approval works" description="Five stages from registration to submitting leads.">
          <StatusTimeline current={0} />
        </SectionCard>
      ) : statusQuery.problem ? (
        <NoticeBanner
          tone="amber"
          title={statusQuery.problem === "timeout" ? "Server not responding" : "Couldn't check the status"}
          description={
            statusQuery.problem === "timeout"
              ? "Check your internet connection, then try again."
              : "The server couldn't look up this application. Try again shortly."
          }
        >
          <AppButton title="Try again" compact style={styles.noticeBtn} onPress={statusQuery.retry} />
        </NoticeBanner>
      ) : result === undefined ? (
        <SkeletonList count={3} />
      ) : !result || !result.found ? (
        <AppCard>
          <EmptyState
            icon={<SearchX size={22} color={colors.foregroundMuted} />}
            title="No application found"
            description={`Nothing matches "${queryIdentifier}". Check the number or email, or register as a new partner.`}
            actionLabel="Register"
            onAction={() => navigation.navigate("Register")}
          />
        </AppCard>
      ) : (
        <>
          <AppCard style={styles.card}>
            <View style={styles.headerRow}>
              <View style={styles.flex1}>
                <AppText variant="title" numberOfLines={2}>
                  {result.companyName || result.contactPerson || "Your application"}
                </AppText>
                {result.partnerId ? (
                  <AppText variant="mono" tone="secondary">
                    {referenceCode(result.partnerId)}
                  </AppText>
                ) : null}
              </View>
              <PartnerStatusBadge status={result.status} />
            </View>
            <View>
              <InfoRow label="Contact person" value={result.contactPerson} />
              <InfoRow label="Mobile" value={result.mobileNumber ? `+91 ${result.mobileNumber}` : undefined} mono />
              <InfoRow label="Email" value={result.emailId} />
              <InfoRow label="Submitted" value={result.submittedAt ? formatDateShort(result.submittedAt) : undefined} divider={false} />
            </View>
          </AppCard>

          {next ? (
            <NoticeBanner tone={next.tone} title={next.title} description={next.text}>
              {result.status === "activation_pending" && result.mobileNumber ? (
                <AppButton
                  title="Activate account"
                  compact
                  style={styles.noticeBtn}
                  onPress={() =>
                    navigation.navigate("Activate", { mobile: result.mobileNumber, mode: "otp" })
                  }
                />
              ) : null}
              {result.status && ["approved", "activated", "documents_pending", "under_review"].includes(result.status) ? (
                <AppButton
                  title="Sign in"
                  compact
                  style={styles.noticeBtn}
                  onPress={() => navigation.navigate("Login", { identifier: result.mobileNumber })}
                />
              ) : null}
            </NoticeBanner>
          ) : null}

          {result.status === "rejected" && result.rejectionReason ? (
            <NoticeBanner tone="red" title="Reason given" description={result.rejectionReason} />
          ) : null}

          <SectionCard
            title="Progress"
            action={
              <StatusChip
                label={result.status === "approved" ? "Complete" : `Stage ${result.currentStep ?? 1} of 5`}
                tone={result.status === "approved" ? "green" : "gray"}
              />
            }
          >
            <StatusTimeline
              current={result.currentStep ?? 1}
              failed={result.status === "rejected"}
              complete={result.status === "approved"}
              currentTitle={result.stepTitle}
              currentDescription={result.stepDescription}
            />
          </SectionCard>
        </>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 18,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
  },
  flex1: { flex: 1 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  noticeBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
  },
});
