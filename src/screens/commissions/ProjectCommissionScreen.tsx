import React, { useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Calculator, Clock, MapPin, RefreshCw } from "lucide-react-native";
import { useProjectCommissions } from "../../api/hooks";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  EmptyState,
  FilterChips,
  IconButton,
  InfoRow,
  MetricTile,
  NoticeBanner,
  OptionSheet,
  ScreenHeader,
  SearchBar,
  SectionCard,
  SelectField,
  SkeletonList,
  StatusChip,
  useTabBarInset,
} from "../../components/ui";
import type { AppStackParamList } from "../../navigation/types";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS } from "../../theme/tokens";
import type { ProjectCommissionItem } from "../../types/api";
import { formatDateShort, formatInr } from "../../utils/validation";

type ConfigFilter = "all" | "configured" | "unconfigured";

/** Quick-fill values for the calculator input (user convenience only, not business data). */
const VALUE_PRESETS = [1_500_000, 2_500_000, 4_000_000, 7_500_000];

const TYPE_LABEL: Record<ProjectCommissionItem["commissionType"], string> = {
  percentage: "Percentage",
  fixed: "Fixed amount",
  percentage_plus_fixed: "Percentage + fixed",
};

/** Rate text for a configured rule, or null when the server did not send enough data. */
function rateText(p: ProjectCommissionItem): string | null {
  if (!p.isConfigured) return null;
  if (p.commissionType === "fixed") return p.fixedAmount != null ? formatInr(p.fixedAmount) : null;
  if (p.commissionType === "percentage_plus_fixed") {
    if (p.rate == null) return null;
    return `${p.rate}% + ${formatInr(p.fixedAmount ?? 0)}`;
  }
  return p.rate != null ? `${p.rate}%` : null;
}

function lakhLabel(v: number): string {
  const l = v / 100_000;
  return `₹${Number.isInteger(l) ? l : l.toFixed(1)}L`;
}

function prettyStatus(status: string): string {
  const s = status.toLowerCase();
  if (s === "in-progress") return "In progress";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Breakdown for the calculator. Only for configured rules with the needed server values. */
function computePayout(p: ProjectCommissionItem | null, value: number) {
  if (!p || !p.isConfigured) return null;
  if (p.commissionType === "fixed") {
    if (p.fixedAmount == null) return null;
    return { percentPart: 0, fixedPart: p.fixedAmount, total: p.fixedAmount };
  }
  if (p.rate == null) return null;
  const percentPart = Math.round((value * p.rate) / 100);
  const fixedPart = p.commissionType === "percentage_plus_fixed" ? (p.fixedAmount ?? 0) : 0;
  return { percentPart, fixedPart, total: percentPart + fixedPart };
}

export function ProjectCommissionScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { colors } = useTheme();
  const tabBarInset = useTabBarInset();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { projects, metrics, isLoading, isRefreshing, error, lastFetchedAt, refresh } = useProjectCommissions();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ConfigFilter>("all");
  const [calcProjectId, setCalcProjectId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [valueDigits, setValueDigits] = useState("");

  const counts = useMemo(
    () => ({
      all: projects.length,
      configured: projects.filter((p) => p.isConfigured).length,
      unconfigured: projects.filter((p) => !p.isConfigured).length,
    }),
    [projects],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter === "configured" && !p.isConfigured) return false;
      if (filter === "unconfigured" && p.isConfigured) return false;
      if (!q) return true;
      return (
        p.projectName.toLowerCase().includes(q) ||
        (p.location || "").toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q)
      );
    });
  }, [projects, filter, search]);

  const calcProject = useMemo(
    () => projects.find((p) => p.projectId === calcProjectId) ?? null,
    [projects, calcProjectId],
  );
  const dealValue = Number(valueDigits) || 0;
  const payout = computePayout(calcProject, dealValue);
  const needsValue = calcProject?.isConfigured && calcProject.commissionType !== "fixed";

  const activeCount = metrics?.totalActiveProjects ?? counts.all;
  const configuredCount = metrics?.configuredCount ?? counts.configured;
  const unconfiguredCount = metrics?.unconfiguredCount ?? counts.unconfigured;

  const openInCalculator = (p: ProjectCommissionItem) => {
    setCalcProjectId(p.projectId);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="Rates"
        title="Project commission"
        subtitle={
          lastFetchedAt
            ? `Live rules from MMS · synced ${formatDateShort(lastFetchedAt.getTime())}`
            : "Live commission rules from MMS"
        }
        rightAction={
          <IconButton
            variant="onBrand"
            icon={<RefreshCw size={18} color={colors.onHeader} />}
            onPress={() => void refresh()}
            accessibilityLabel="Refresh commission rules"
          />
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} tintColor={colors.accentPrimary} />
        }
      >
        <View style={styles.kpiRow}>
          <MetricTile label="Projects" value={activeCount} tone="violet" loading={isLoading} style={styles.kpi} />
          <MetricTile label="Configured" value={configuredCount} tone="green" loading={isLoading} style={styles.kpi} />
          <MetricTile
            label="Not configured"
            value={unconfiguredCount}
            tone="amber"
            loading={isLoading}
            style={styles.kpi}
          />
        </View>

        {error ? (
          <NoticeBanner tone="red" title="Could not load commission rules" description={error}>
            <AppButton title="Try again" variant="secondary" compact onPress={() => void refresh()} />
          </NoticeBanner>
        ) : null}

        <SectionCard
          title="Payout calculator"
          description="Estimate your commission for a project with a configured rule."
          action={<Calculator size={18} color={colors.accentPrimary} />}
        >
          <SelectField
            label="Project"
            value={calcProject?.projectName}
            placeholder={projects.length ? "Choose a project" : "No projects loaded"}
            disabled={projects.length === 0}
            onPress={() => setPickerOpen(true)}
          />
          {calcProject && !calcProject.isConfigured ? (
            <NoticeBanner
              tone="amber"
              title="Rule not configured yet"
              description="This project's commission is pending Super Admin setup. The default rule is applied by Manju at conversion, so no estimate is shown here."
            />
          ) : null}
          {calcProject?.isConfigured && !payout ? (
            <NoticeBanner
              tone="gray"
              title="Rule details incomplete"
              description="The server did not return enough rule details to estimate a payout."
            />
          ) : null}
          {needsValue ? (
            <>
              <AppInput
                label="Property value"
                value={valueDigits ? Number(valueDigits).toLocaleString("en-IN") : ""}
                onChangeText={(t) => setValueDigits(t.replace(/\D/g, "").slice(0, 12))}
                keyboardType="number-pad"
                prefixText="₹"
                monospace
                placeholder="e.g. 25,00,000"
                hint="Eligible plot / deal value in rupees."
              />
              <View style={styles.presets}>
                {VALUE_PRESETS.map((v) => {
                  const active = dealValue === v;
                  return (
                    <Pressable
                      key={v}
                      onPress={() => setValueDigits(String(v))}
                      accessibilityRole="button"
                      accessibilityLabel={`Use ${lakhLabel(v)}`}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.preset,
                        {
                          backgroundColor: active ? colors.accentLight : colors.surfaceSecondary,
                          borderColor: active ? colors.accentPrimary : colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.presetText, { color: active ? colors.accentPrimary : colors.foregroundPrimary }]}>
                        {lakhLabel(v)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          {calcProject && payout ? (
            <View style={[styles.result, { backgroundColor: colors.surfaceSecondary }]}>
              <AppText variant="overline" tone="muted">
                Estimated payout
              </AppText>
              <Text style={[styles.resultValue, { color: colors.foregroundPrimary }]} accessibilityLiveRegion="polite">
                {needsValue && dealValue === 0 ? "—" : formatInr(payout.total)}
              </Text>
              {calcProject.commissionType === "percentage_plus_fixed" ? (
                <>
                  <InfoRow label={`${calcProject.rate}% of value`} value={formatInr(payout.percentPart)} mono />
                  <InfoRow label="Fixed amount" value={formatInr(payout.fixedPart)} mono divider={false} />
                </>
              ) : null}
              <AppText variant="caption" tone="secondary">
                {[
                  calcProject.trigger === "token_advance"
                    ? "Paid on plot token advance"
                    : calcProject.trigger
                      ? "Paid on registration"
                      : null,
                  calcProject.commissionUnit || null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Final payout is confirmed by Manju accounts."}
              </AppText>
            </View>
          ) : null}
          {calcProject ? (
            <AppButton
              title="Submit a lead"
              variant="secondary"
              compact
              onPress={() => navigation.navigate("SubmitLead")}
            />
          ) : null}
        </SectionCard>

        <SearchBar value={search} onChangeText={setSearch} placeholder="Search project or location" />

        <FilterChips<ConfigFilter>
          selected={filter}
          onSelect={setFilter}
          items={[
            { value: "all", label: "All", count: counts.all },
            { value: "configured", label: "Configured", count: counts.configured },
            { value: "unconfigured", label: "Not configured", count: counts.unconfigured },
          ]}
        />

        {isLoading ? (
          <SkeletonList count={4} />
        ) : filtered.length === 0 ? (
          <AppCard>
            <EmptyState
              title={projects.length ? "No matching projects" : "No projects available"}
              description={
                projects.length
                  ? "Change the search or filter to see more projects."
                  : "Projects appear here once MMS publishes them for channel partners."
              }
              actionLabel={projects.length ? undefined : "Refresh"}
              onAction={projects.length ? undefined : () => void refresh()}
            />
          </AppCard>
        ) : (
          <View style={styles.list}>
            {filtered.map((item) => (
              <ProjectCard key={item.projectId} item={item} onCalculate={() => openInCalculator(item)} />
            ))}
          </View>
        )}
      </ScrollView>

      <OptionSheet
        visible={pickerOpen}
        title="Choose project"
        subtitle="Projects without a rule show no estimate"
        selected={calcProjectId}
        options={projects.map((p) => ({
          value: p.projectId,
          label: p.projectName,
          description: p.isConfigured ? rateText(p) ?? TYPE_LABEL[p.commissionType] : "Not configured",
        }))}
        onSelect={(v) => setCalcProjectId(v)}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

function ProjectCard({ item, onCalculate }: { item: ProjectCommissionItem; onCalculate: () => void }) {
  const { colors } = useTheme();
  const rate = rateText(item);
  const status = item.status.toLowerCase();
  const ongoing = status === "ongoing" || status === "in-progress";

  return (
    <AppCard style={[styles.card, !item.isConfigured ? { borderStyle: "dashed" } : null]}>
      <View style={styles.cardTop}>
        <View style={styles.titleCol}>
          <AppText variant="heading" numberOfLines={2}>
            {item.projectName}
          </AppText>
          {item.location ? (
            <View style={styles.locRow}>
              <MapPin size={13} color={colors.foregroundMuted} />
              <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.flexShrink}>
                {item.location}
              </AppText>
            </View>
          ) : null}
        </View>
        <StatusChip label={prettyStatus(item.status)} tone={ongoing ? "blue" : "green"} dot />
      </View>

      <View style={[styles.rateBox, { backgroundColor: colors.surfaceSecondary }]}>
        {item.isConfigured ? (
          <>
            <View style={styles.rateHead}>
              <AppText variant="caption" tone="secondary">
                {TYPE_LABEL[item.commissionType]}
              </AppText>
              <StatusChip label="Configured" tone="green" />
            </View>
            <Text style={[styles.rateValue, { color: colors.foregroundPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
              {rate ?? "Rule details pending"}
            </Text>
            {item.ratePerSqft ? (
              <InfoRow label="Project rate" value={`${formatInr(item.ratePerSqft)}/sq.ft`} mono />
            ) : null}
            {item.commissionPerSqft ? (
              <InfoRow label="Commission per sq.ft" value={`${formatInr(item.commissionPerSqft)}/sq.ft`} mono />
            ) : null}
            {item.estimatedRupees != null ? (
              <InfoRow label="Server estimate" value={formatInr(item.estimatedRupees)} mono divider={false} />
            ) : null}
          </>
        ) : (
          <View style={styles.unconfigured}>
            <StatusChip label="Not configured" tone="amber" />
            <AppText variant="caption" tone="secondary" style={styles.flexShrink}>
              Pending Super Admin setup. The default rule applies at conversion.
            </AppText>
          </View>
        )}
      </View>

      <View style={styles.cardFoot}>
        <View style={styles.footMeta}>
          {item.updatedAt ? (
            <>
              <Clock size={12} color={colors.foregroundMuted} />
              <AppText variant="caption" tone="muted">
                Updated {formatDateShort(item.updatedAt)}
              </AppText>
            </>
          ) : item.trigger ? (
            <AppText variant="caption" tone="muted">
              {item.trigger === "token_advance" ? "Paid on token advance" : "Paid on registration"}
            </AppText>
          ) : null}
        </View>
        {item.isConfigured ? (
          <AppButton
            title="Calculate"
            variant="tonal"
            compact
            icon={<Calculator size={15} color={colors.accentPrimary} />}
            onPress={onCalculate}
            accessibilityLabel={`Calculate payout for ${item.projectName}`}
          />
        ) : null}
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: DIMENS.screenPaddingH, paddingTop: 16, gap: 14 },
  kpiRow: { flexDirection: "row", gap: 8 },
  kpi: { flex: 1 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  presetText: { fontFamily: FONTS.monoSemibold, fontSize: 13 },
  result: { borderRadius: 12, padding: 14, gap: 4 },
  resultValue: { fontFamily: FONTS.monoSemibold, fontSize: 28, lineHeight: 34 },
  list: { gap: 12 },
  card: { gap: 12 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  titleCol: { flex: 1, minWidth: 0, gap: 4 },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  flexShrink: { flexShrink: 1 },
  rateBox: { borderRadius: 12, padding: 12, gap: 4 },
  rateHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  rateValue: { fontFamily: FONTS.monoSemibold, fontSize: 22, lineHeight: 28 },
  unconfigured: { gap: 8, alignItems: "flex-start" },
  cardFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  footMeta: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
});
