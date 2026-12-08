import React from "react";
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Check, ChevronRight, X } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import { AppText } from "./AppText";
import { chipColors, type ChipTone } from "./StatusChip";
import { cardSurface } from "./surface";

/**
 * KPI tile: the number is the hero. A tone dot names the meaning (green = protected,
 * amber = needs action, blue = site visits, violet = booked, gray = neutral); `tinted`
 * fills the tile with the tone for the one figure that matters most on a screen.
 */
export function MetricTile({
  label,
  value,
  hint,
  tone = "gray",
  tinted = false,
  icon,
  onPress,
  style,
  loading = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: ChipTone;
  tinted?: boolean;
  icon?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  const t = chipColors(colors, tone);
  const dot = tone === "gray" ? colors.foregroundMuted : t.fg;
  const filled = tinted && tone !== "gray";
  const body = (
    <>
      <View style={styles.tileTop}>
        {icon ?? <View style={[styles.toneDot, { backgroundColor: dot }]} />}
        <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.tileLabel}>
          {label}
        </AppText>
        {onPress ? <ChevronRight size={14} color={colors.foregroundMuted} /> : null}
      </View>
      <Text
        style={[styles.metricValue, { color: filled ? t.fg : colors.foregroundPrimary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {loading ? "–" : String(value)}
      </Text>
      {hint ? (
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {hint}
        </AppText>
      ) : null}
    </>
  );
  const surface: ViewStyle = filled
    ? { backgroundColor: t.bg, borderWidth: 0 }
    : cardSurface(colors);
  const boxStyle = [styles.tile, surface, style];
  const a11y = `${label}: ${loading ? "loading" : value}${hint ? `. ${hint}` : ""}`;
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        style={({ pressed }) => [boxStyle, pressed ? { opacity: 0.85 } : null]}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={boxStyle} accessible accessibilityLabel={a11y}>
      {body}
    </View>
  );
}

/** Horizontal progress meter (0..100). */
export function ProgressBar({
  percent,
  color,
  height = 6,
  style,
}: {
  percent: number;
  color?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: colors.surfaceTertiary }, style]}
    >
      <View
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: height / 2,
          backgroundColor: color ?? colors.accentPrimary,
        }}
      />
    </View>
  );
}

/** Label/value line for read-only details. Long values wrap under the label (`stacked`). */
export function InfoRow({
  label,
  value,
  mono = false,
  stacked = false,
  divider = true,
  muted = false,
  trailing,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
  stacked?: boolean;
  divider?: boolean;
  /** Render the value in muted tone (e.g. "Not added"). */
  muted?: boolean;
  trailing?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const shown = value && value.trim() ? value : "Not added";
  const isPlaceholder = muted || !value || !value.trim();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${shown}`}
      style={[
        stacked ? styles.infoStacked : styles.infoRow,
        divider ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border } : null,
      ]}
    >
      <AppText variant="caption" tone="secondary" style={stacked ? undefined : styles.infoLabel}>
        {label}
      </AppText>
      <View style={stacked ? styles.infoValueStacked : styles.infoValue}>
        <Text
          style={[
            mono ? styles.monoValue : styles.textValue,
            { color: isPlaceholder ? colors.foregroundMuted : colors.foregroundPrimary },
            stacked ? null : styles.rightAlign,
          ]}
          selectable={!isPlaceholder}
        >
          {shown}
        </Text>
        {trailing}
      </View>
    </View>
  );
}

/** Circle avatar: uploaded photo when available, otherwise initials. */
export function Avatar({
  name,
  uri,
  size = 44,
  tone = "violet",
}: {
  name?: string;
  uri?: string | null;
  size?: number;
  tone?: ChipTone;
}) {
  const { colors } = useTheme();
  const t = chipColors(colors, tone);
  const [failedUri, setFailedUri] = React.useState<string | null>(null);
  const initials =
    (name || "?")
      .trim()
      .split(/\s+/)
      // Skip tokens like "&", "-" or "(" so "Patturajan & CO" gives "PC", not "P&".
      .filter((p) => /^[\p{L}\p{N}]/u.test(p))
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join("") || "?";
  if (uri && failedUri !== uri) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailedUri(uri)}
        accessibilityIgnoresInvertColors
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceSecondary }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: t.bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: FONTS.semibold, fontSize: Math.round(size * 0.36), color: t.fg }}>
        {initials}
      </Text>
    </View>
  );
}

export interface StepItem {
  label: string;
}

/**
 * Compact horizontal stepper. `current` is the 0-based index of the active step;
 * steps before it render as done. `failed` marks the active step red.
 */
export function StepProgress({
  steps,
  current,
  failed = false,
  complete = false,
}: {
  steps: StepItem[];
  current: number;
  failed?: boolean;
  complete?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.stepRow}
      accessible
      accessibilityLabel={
        complete
          ? `All ${steps.length} steps complete`
          : `Step ${Math.min(current + 1, steps.length)} of ${steps.length}: ${steps[Math.min(current, steps.length - 1)]?.label}`
      }
    >
      {steps.map((s, i) => {
        const done = complete || i < current;
        const active = !complete && i === current;
        const isFailed = active && failed;
        const fill = done ? colors.success : isFailed ? colors.error : active ? colors.accentPrimary : colors.surfacePrimary;
        const border = done ? colors.success : isFailed ? colors.error : active ? colors.accentPrimary : colors.borderStrong;
        return (
          <React.Fragment key={s.label}>
            <View style={styles.stepItem}>
              {i > 0 ? (
                <View
                  style={[
                    styles.stepHalf,
                    styles.stepHalfLeft,
                    { backgroundColor: complete || i <= current ? colors.success : colors.border },
                  ]}
                />
              ) : null}
              {i < steps.length - 1 ? (
                <View
                  style={[
                    styles.stepHalf,
                    styles.stepHalfRight,
                    { backgroundColor: done ? colors.success : colors.border },
                  ]}
                />
              ) : null}
              <View style={[styles.stepCircle, { backgroundColor: fill, borderColor: border }]}>
                {done ? (
                  <Check size={12} color={colors.onAccent} strokeWidth={3} />
                ) : isFailed ? (
                  <X size={12} color={colors.onAccent} strokeWidth={3} />
                ) : (
                  <Text
                    style={[
                      styles.stepNum,
                      { color: active ? colors.onAccent : colors.foregroundMuted },
                    ]}
                  >
                    {i + 1}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  {
                    color: active || done ? colors.foregroundPrimary : colors.foregroundMuted,
                    fontFamily: active ? FONTS.semibold : FONTS.medium,
                  },
                ]}
                numberOfLines={2}
              >
                {s.label}
              </Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 2,
  },
  tileTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tileLabel: {
    flex: 1,
  },
  toneDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  metricValue: {
    fontFamily: FONTS.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
  },
  track: {
    width: "100%",
    overflow: "hidden",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 11,
  },
  infoStacked: {
    paddingVertical: 10,
    gap: 3,
  },
  infoLabel: {
    flexShrink: 0,
    maxWidth: "45%",
    paddingTop: 1,
  },
  infoValue: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
  },
  infoValueStacked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  textValue: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  monoValue: {
    fontFamily: FONTS.monoRegular,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  rightAlign: {
    textAlign: "right",
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  stepItem: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 2,
  },
  stepHalf: {
    position: "absolute",
    top: 11,
    height: 2,
    width: "50%",
  },
  stepHalfLeft: {
    left: 0,
  },
  stepHalfRight: {
    right: 0,
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNum: {
    fontFamily: FONTS.semibold,
    fontSize: 11,
  },
  stepLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: "center",
  },
});
