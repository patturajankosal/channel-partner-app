import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Check, X } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import { StatusChip } from "../ui";

const STAGES = [
  { label: "Application submitted", detail: "Registration details received." },
  { label: "Activate your account", detail: "Set your password from the email link or SMS OTP." },
  { label: "Upload KYC documents", detail: "Upload the documents listed in the app's Documents section." },
  { label: "Document review", detail: "The Channel Partner team checks your documents." },
  { label: "Approved", detail: "You can submit leads and get protection." },
];

export function StatusTimeline({
  current,
  failed = false,
  complete = false,
  currentTitle,
  currentDescription,
}: {
  current: number;
  failed?: boolean;
  complete?: boolean;
  currentTitle?: string;
  currentDescription?: string;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.list}>
      {STAGES.map((stage, i) => {
        const step = i + 1;
        const isCurrent = step === current && !complete;
        const isDone = step < current || (complete && step <= current);
        const isFailed = isCurrent && failed;
        const isLast = step === STAGES.length;

        const circleBg = isDone
          ? colors.success
          : isFailed
            ? colors.error
            : colors.surfacePrimary;
        const circleBorder = isDone
          ? colors.success
          : isFailed
            ? colors.error
            : isCurrent
              ? colors.accentPrimary
              : colors.border;

        return (
          <View key={step} style={styles.row}>
            <View style={styles.trackCol}>
              <View
                style={[
                  styles.circle,
                  {
                    backgroundColor: circleBg,
                    borderColor: circleBorder,
                    borderWidth: isCurrent && !isDone && !isFailed ? 2 : 1,
                  },
                ]}
              >
                {isDone ? (
                  <Check size={13} color={colors.onAccent} strokeWidth={2.75} />
                ) : isFailed ? (
                  <X size={13} color={colors.onAccent} strokeWidth={2.75} />
                ) : (
                  <Text
                    style={[
                      styles.stepNum,
                      {
                        color: isCurrent ? colors.accentPrimary : colors.foregroundMuted,
                      },
                    ]}
                  >
                    {step}
                  </Text>
                )}
              </View>
              {!isLast ? (
                <View
                  style={[
                    styles.line,
                    { backgroundColor: isDone ? colors.success : colors.border },
                  ]}
                />
              ) : null}
            </View>

            <View style={styles.textCol}>
              <View style={styles.titleRow}>
                <Text
                  style={[
                    styles.title,
                    {
                      color: isFailed
                        ? colors.error
                        : isCurrent || isDone || current === 0
                          ? colors.foregroundPrimary
                          : colors.foregroundMuted,
                    },
                  ]}
                >
                  {isCurrent && currentTitle ? currentTitle : stage.label}
                </Text>
                {isCurrent && !isFailed ? <StatusChip label="You are here" tone="violet" /> : null}
              </View>
              <Text
                style={[
                  styles.detail,
                  {
                    color:
                      isCurrent || current === 0
                        ? colors.foregroundSecondary
                        : colors.foregroundMuted,
                  },
                ]}
              >
                {isCurrent && currentDescription ? currentDescription : stage.detail}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 0,
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  trackCol: {
    alignItems: "center",
    width: 26,
  },
  circle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNum: {
    fontFamily: FONTS.semibold,
    fontSize: 11,
  },
  line: {
    width: 1.5,
    flex: 1,
    minHeight: 18,
    marginVertical: 2,
  },
  textCol: {
    flex: 1,
    paddingBottom: 16,
    gap: 3,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
  },
  detail: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
  },
});
