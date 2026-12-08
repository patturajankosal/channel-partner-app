/**
 * DEV-ONLY component gallery. Rendered only when `__DEV__` and EXPO_PUBLIC_UI_HARNESS=gallery at
 * bundle time, so it is never part of a release bundle. It mounts the real GlassBottomTabBar,
 * ScreenHeader, MetricTile, LeadCard, FeatureTile, SectionCard and ListRow components with
 * clearly-labelled FIXTURE props so the signed-in visuals (floating nav clearance, long names,
 * photo fallback, light/dark) can be checked on an emulator without a partner login.
 * No network calls; nothing here is reachable from the production app.
 */
import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { BadgePercent, Bell, Clock, FileText, FileUp, Phone, Plus, Upload, User } from "lucide-react-native";
import { LeadCard, LeadCardAction } from "../components/leads/LeadCard";
import {
  AppButton,
  AppCard,
  AppText,
  Avatar,
  EmptyState,
  FilterChips,
  GlassBottomTabBar,
  IconButton,
  InfoRow,
  ListRow,
  MetricTile,
  ScreenHeader,
  SearchBar,
  SectionCard,
  SectionHeader,
  StatusChip,
  cardSurface,
  useTabBarInset,
} from "../components/ui";
import { FeatureTile } from "../screens/dashboard/DashboardScreen";
import { AddressEditor } from "../components/profile/AddressEditor";
import { useTheme } from "../theme/ThemeProvider";
import type { TrackedLead } from "../types/api";

const DAY = 86_400_000;
const NOW = Date.now();

function fixtureLead(i: number, daysLeft: number, status: TrackedLead["protectionStatus"], sv = false): TrackedLead {
  return {
    _id: `fixture-${i}`,
    _creationTime: NOW - i * DAY,
    channelPartnerId: "fixture-partner",
    leadName: ["Fixture Customer A", "Fixture Customer B", "Fixture Customer With A Very Long Name", "Fixture D"][i % 4],
    mobileNumber: `90000000${String(10 + i).slice(-2)}`,
    preferredProjectId: "fixture-project",
    preferredProjectName: i % 2 ? "Fixture Project Phase 3.0" : "Fixture Gardens",
    source: "fixture",
    protectionStatus: status,
    protectionExpiresAt: NOW + daysLeft * DAY,
    initialProtectionDays: 31,
    hasSiteVisit: sv,
    siteVisitExtensionDays: 45,
    createdAt: NOW - i * DAY,
    updatedAt: NOW - i * DAY,
    daysLeft,
    isExpired: daysLeft < 0,
    totalLockDays: sv ? 76 : 31,
    percentElapsed: 0,
    isExpiringSoon: daysLeft <= 7 && daysLeft >= 0,
    telecallerName: i === 1 ? "Fixture Telecaller" : undefined,
  } as unknown as TrackedLead;
}

const LEADS: TrackedLead[] = [
  fixtureLead(0, 31, "protected"),
  fixtureLead(1, 5, "protected"),
  fixtureLead(2, 60, "extended", true),
  fixtureLead(3, 0, "booked"),
  fixtureLead(4, -2, "protection_expired"),
  fixtureLead(5, 20, "protected"),
  fixtureLead(6, 12, "protected"),
  fixtureLead(7, 3, "protected"),
];

const Tab = createBottomTabNavigator();

function Tag() {
  return (
    <View style={styles.tag}>
      <StatusChip label="DEV GALLERY · fixture data" tone="amber" />
    </View>
  );
}

function DashboardGallery() {
  const { colors } = useTheme();
  const inset = useTabBarInset();
  const [longName, setLongName] = useState(false);
  const [photo, setPhoto] = useState<"none" | "ok" | "broken">("none");
  const name = longName ? "Fixture Realty Partners & Associates Private Limited Chennai" : "Fixture & CO";
  const uri =
    photo === "ok"
      ? Image.resolveAssetSource(require("../../assets/icon.png"))?.uri
      : photo === "broken"
        ? "https://invalid.example.invalid/photo.jpg"
        : undefined;
  return (
    <View style={[styles.flex, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="Dashboard"
        title={name}
        subtitle="Fixture Contact"
        leading={
          <Pressable style={[styles.ring, { borderColor: colors.surfacePrimary }]} accessibilityLabel="Open your profile">
            <Avatar name={name} uri={uri} size={44} tone="blue" />
          </Pressable>
        }
        rightAction={
          <IconButton icon={<Bell size={20} color={colors.foregroundPrimary} />} onPress={() => {}} accessibilityLabel="Notifications" badge={3} />
        }
      />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: inset }]}>
        <Tag />
        <View style={styles.row}>
          <AppButton title={longName ? "Short name" : "Long name"} compact variant="secondary" onPress={() => setLongName((v) => !v)} style={styles.flex} />
          <AppButton
            title={`Photo: ${photo}`}
            compact
            variant="secondary"
            onPress={() => setPhoto((p) => (p === "none" ? "ok" : p === "ok" ? "broken" : "none"))}
            style={styles.flex}
          />
        </View>
        <View style={styles.grid}>
          <MetricTile label="Protected now" value={5} hint="31-day window" tone="green" tinted onPress={() => {}} style={styles.kpi} />
          <MetricTile label="Total leads" value={5} hint="Submitted by you" onPress={() => {}} style={styles.kpi} />
          <MetricTile label="Site visits" value={0} hint="+45 days each" tone="blue" style={styles.kpi} />
          <MetricTile label="Booked" value={0} hint="Permanent credit" tone="violet" style={styles.kpi} />
        </View>
        <View style={styles.grid}>
          <FeatureTile icon={<Plus size={18} color={colors.onAccent} />} iconBg={colors.buttonPrimary} title="Register a lead" hint="Protect a buyer for 31 days" onPress={() => {}} />
          <FeatureTile icon={<FileUp size={18} color={colors.info} />} iconBg={colors.infoLight} title="Import leads" hint="Upload a spreadsheet" onPress={() => {}} />
          <FeatureTile icon={<Upload size={18} color={colors.info} />} iconBg={colors.infoLight} title="Documents" hint="KYC files" onPress={() => {}} />
          <FeatureTile icon={<BadgePercent size={18} color={colors.accentPrimary} />} iconBg={colors.accentLight} title="View project rates" hint="Commission rules" onPress={() => {}} />
        </View>
        <SectionCard title="Needs your attention" description="Act on these to keep leads protected." flush>
          <ListRow icon={<Clock size={16} color={colors.warning} />} title="Fixture Customer B · 5 days left" subtitle="Fixture Project — a site visit adds 45 days" onPress={() => {}} divider />
          <ListRow icon={<Upload size={16} color={colors.warning} />} title="Upload your KYC documents" subtitle="Needed before approval" onPress={() => {}} divider />
        </SectionCard>
        <SectionHeader title="Recent leads" count={5} actionLabel="See all" onAction={() => {}} />
        {LEADS.slice(0, 3).map((l) => (
          <LeadCard key={l._id} lead={l} compact svExtensionDays={45} onPress={() => {}} />
        ))}
      </ScrollView>
    </View>
  );
}

function LeadsGallery() {
  const { colors } = useTheme();
  const inset = useTabBarInset();
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | "protected" | "booked">("all");
  return (
    <View style={[styles.flex, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader large kicker="Leads" title="Your leads" />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: inset }]}>
        <Tag />
        <SearchBar value={q} onChangeText={setQ} placeholder="Search name, mobile or project" />
        <FilterChips
          selected={f}
          onSelect={setF}
          items={[
            { value: "all", label: "All", count: 8 },
            { value: "protected", label: "Protected", count: 5 },
            { value: "booked", label: "Booked", count: 1 },
          ]}
        />
        {LEADS.map((l, i) => (
          <LeadCard
            key={l._id}
            lead={l}
            svExtensionDays={45}
            onPress={() => {}}
            actions={
              <>
                <LeadCardAction label="Call" icon={<Phone size={16} color={colors.foregroundSecondary} />} onPress={() => {}} />
                <LeadCardAction label={i === LEADS.length - 1 ? "LAST ITEM" : "Details"} onPress={() => {}} />
              </>
            }
          />
        ))}
      </ScrollView>
    </View>
  );
}

function TrackerGallery() {
  const { colors } = useTheme();
  const inset = useTabBarInset();
  return (
    <View style={[styles.flex, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader large kicker="Tracker" title="Protection & activity" />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: inset }]}>
        <Tag />
        <View style={styles.row}>
          <MetricTile label="Protected" value={4} tone="green" style={styles.flex} />
          <MetricTile label="Expiring ≤7d" value={2} tone="amber" tinted style={styles.flex} />
        </View>
        <AppCard>
          <EmptyState title="No matching leads" description="Try a different search or stage." actionLabel="Clear search and filters" onAction={() => {}} />
        </AppCard>
      </ScrollView>
    </View>
  );
}

function RatesGallery() {
  const { colors } = useTheme();
  const inset = useTabBarInset();
  return (
    <View style={[styles.flex, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader large kicker="Rates" title="Commission" />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: inset }]}>
        <Tag />
        <SectionCard title="Fixture project" action={<StatusChip label="Configured" tone="green" dot />}>
          <InfoRow label="Rate" value="Fixture value" mono />
          <InfoRow label="Payout" value="On registration" divider={false} />
        </SectionCard>
      </ScrollView>
    </View>
  );
}

function MoreGallery() {
  const { colors } = useTheme();
  const inset = useTabBarInset();
  const [editing, setEditing] = useState(true);
  const [payload, setPayload] = useState<string | null>(null);
  const [mapTouch, setMapTouch] = useState(false);
  return (
    <View style={[styles.flex, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader large kicker="More" title="Address harness" subtitle="Real AddressEditor + live map proxy. Save only shows the payload." />
      <ScrollView
        scrollEnabled={!mapTouch}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { paddingTop: 16, paddingBottom: inset }]}
      >
        <Tag />
        {payload ? (
          <AppCard>
            <AppText variant="label">Payload that would be sent to updateAddressDetails</AppText>
            <AppText variant="mono" testID="gallery-address-payload" selectable>
              {payload}
            </AppText>
          </AppCard>
        ) : null}
        {editing ? (
          <AppCard>
            <AddressEditor
              initial={{ address: "", city: "", state: "", pincode: "" }}
              saving={false}
              onCancel={() => setEditing(false)}
              onSave={(v) => {
                setPayload(JSON.stringify(v, null, 1));
                setEditing(false);
              }}
              onMapTouch={setMapTouch}
            />
          </AppCard>
        ) : (
          <AppCard>
            <ListRow icon={<User size={17} color={colors.foregroundSecondary} />} title="Edit address again" onPress={() => setEditing(true)} />
          </AppCard>
        )}
      </ScrollView>
    </View>
  );
}

export function UiGallery() {
  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <GlassBottomTabBar {...props} moreBadgeCount={3} />}
      >
        <Tab.Screen name="DashboardTab" component={DashboardGallery} options={{ tabBarLabel: "Dashboard" }} />
        <Tab.Screen name="LeadsTab" component={LeadsGallery} options={{ tabBarLabel: "Leads" }} />
        <Tab.Screen name="TrackerTab" component={TrackerGallery} options={{ tabBarLabel: "Tracker" }} />
        <Tab.Screen name="CommissionsTab" component={RatesGallery} options={{ tabBarLabel: "Rates" }} />
        <Tab.Screen name="WorkspaceTab" component={MoreGallery} options={{ tabBarLabel: "More" }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingHorizontal: 16, paddingTop: 4, gap: 14 },
  row: { flexDirection: "row", gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpi: { flexBasis: "47%", flexGrow: 1 },
  quickRow: { flexDirection: "row", borderRadius: 16, paddingVertical: 12, paddingHorizontal: 4 },
  ring: { borderRadius: 26, borderWidth: 2 },
  tag: { flexDirection: "row" },
  flush: { padding: 0, overflow: "hidden" },
});
