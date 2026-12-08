import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Bell, FileText, GitBranch, LogOut, User } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useNotifications } from "../../api/hooks";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppButton,
  AppCard,
  AppText,
  Avatar,
  ConfirmDialog,
  InfoRow,
  ListRow,
  PartnerStatusBadge,
  ScreenHeader,
  SectionHeader,
  SegmentedTabs,
  StatusChip,
  useTabBarInset,
  cardSurface,
} from "../../components/ui";
import { ENV } from "../../config/env";
import type { AppStackParamList } from "../../navigation/types";
import { useTheme, type ThemePreference } from "../../theme/ThemeProvider";
import { DIMENS } from "../../theme/tokens";
import { referenceCode } from "../../utils/validation";

export function WorkspaceHubScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { colors, isDark, preference, setPreference } = useTheme();
  const tabBarInset = useTabBarInset();
  const { token, partner, signOut } = useAuth();

  const notifData = useNotifications(token, {});
  const unreadCount = notifData?.unreadCount ?? 0;

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  const iconColor = colors.foregroundSecondary;
  const displayName = partner ? partner.companyName || partner.contactPerson : "";

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="More"
        title="Account & settings"
        subtitle="Your profile, documents, alerts and app preferences"
        subtitleLines={1}
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {partner ? (
          <View style={[styles.identity, cardSurface(colors)]} testID="more-account-card">
            <LinearGradient
              colors={isDark ? ["#0B2A3A", "#141416"] : ["#E6F0FC", "#FFFFFF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <Pressable
              onPress={() => navigation.navigate("Profile", { tab: "basic" })}
              accessibilityRole="button"
              accessibilityLabel={`${displayName}. Open profile`}
              style={({ pressed }) => [styles.identityTop, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Avatar name={partner.contactPerson || displayName} uri={partner.profileImageUrl} size={64} tone="blue" />
              <View style={styles.identityText}>
                <AppText variant="title" numberOfLines={2}>
                  {displayName}
                </AppText>
                {partner.companyName && partner.contactPerson && partner.companyName !== partner.contactPerson ? (
                  <AppText variant="bodySmall" tone="secondary" numberOfLines={1}>
                    {partner.contactPerson}
                  </AppText>
                ) : null}
                {partner.mobileNumber ? (
                  <AppText variant="mono" tone="secondary" numberOfLines={1}>
                    +91 {partner.mobileNumber}
                  </AppText>
                ) : null}
              </View>
            </Pressable>
            <View style={styles.badgeRow}>
              <PartnerStatusBadge status={partner.status} />
              <StatusChip label={referenceCode(partner._id)} tone="gray" />
            </View>
            <View style={styles.identityActions}>
              <AppButton
                title="View profile"
                compact
                variant="secondary"
                icon={<User size={16} color={colors.foregroundPrimary} />}
                onPress={() => navigation.navigate("Profile", { tab: "basic" })}
                style={styles.flex1}
                testID="more-open-profile"
              />
              <AppButton
                title="Documents"
                compact
                variant="secondary"
                icon={<FileText size={16} color={colors.foregroundPrimary} />}
                onPress={() => navigation.navigate("Documents")}
                style={styles.flex1}
              />
            </View>
          </View>
        ) : null}

        <View style={styles.group}>
          <SectionHeader title="Account" />
          <AppCard style={styles.listCard}>
            <ListRow
              icon={<User size={17} color={iconColor} />}
              title="Profile & verification"
              subtitle="Contact, office address, business and bank details"
              onPress={() => navigation.navigate("Profile", { tab: "basic" })}
            />
            <ListRow
              icon={<FileText size={17} color={iconColor} />}
              title="Documents"
              subtitle="Upload and track KYC documents"
              divider
              onPress={() => navigation.navigate("Documents")}
            />
            <ListRow
              icon={<Bell size={17} color={iconColor} />}
              title="Notifications"
              subtitle={unreadCount > 0 ? `${unreadCount} unread` : "Protection, site visit and payout alerts"}
              trailing={unreadCount > 0 ? <StatusChip label={unreadCount > 99 ? "99+" : String(unreadCount)} tone="red" /> : undefined}
              divider
              onPress={() => navigation.navigate("Notifications")}
            />
            <ListRow
              icon={<GitBranch size={17} color={iconColor} />}
              title="How it works"
              subtitle="Partner journey and lead protection rules"
              divider
              onPress={() => navigation.navigate("Workflow")}
            />
          </AppCard>
        </View>

        <View style={styles.group}>
          <SectionHeader title="Appearance" />
          <AppCard>
            <SegmentedTabs<ThemePreference>
              selected={preference}
              onSelect={(v) => void setPreference(v)}
              items={[
                { value: "system", label: "System" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          </AppCard>
        </View>

        <View style={styles.group}>
          <SectionHeader title="App" />
          <AppCard style={styles.envCard}>
            <InfoRow
              label="Version"
              value={ENV.versionLabel}
              mono
              trailing={
                ENV.buildLabel ? <StatusChip label={ENV.buildLabel} tone={ENV.isDev ? "amber" : "blue"} /> : undefined
              }
            />
            <InfoRow label="Environment" value={ENV.appEnv} divider={false} />
          </AppCard>
        </View>

        <AppCard style={styles.listCard}>
          <ListRow
            icon={<LogOut size={18} color={colors.error} />}
            title="Sign out"
            destructive
            showChevron={false}
            onPress={() => setLogoutOpen(true)}
          />
        </AppCard>
      </ScrollView>

      <ConfirmDialog
        visible={logoutOpen}
        title="Sign out?"
        message="This ends your session on this device. You can sign back in with a mobile OTP or your password."
        confirmLabel="Sign out"
        destructive
        loading={loggingOut}
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => void confirmLogout()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: DIMENS.screenPaddingH, paddingTop: 16, gap: 18 },
  identity: {
    padding: 16,
    borderRadius: 18,
    gap: 14,
    overflow: "hidden",
  },
  identityTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  identityText: { flex: 1, minWidth: 0, gap: 3 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  identityActions: { flexDirection: "row", gap: 10 },
  flex1: { flex: 1 },
  group: { gap: 8 },
  listCard: { padding: 0, overflow: "hidden" },
  envCard: { paddingVertical: 4 },
});
