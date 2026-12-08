import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, CheckCheck } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from "../../api/hooks";
import { errorMessage } from "../../api/errors";
import {
  AppButton,
  AppCard,
  AppText,
  EmptyState,
  FilterChips,
  ScreenHeader,
  SearchBar,
  SkeletonList,
  StatusChip,
  type ChipTone,
  useToast,
  cardSurface,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS } from "../../theme/tokens";
import type { PartnerNotification } from "../../types/api";
import { formatDateShort } from "../../utils/validation";

type CategoryFilter = "all" | "lead_protection" | "site_visit" | "document" | "approval" | "payment";

const CATEGORY_META: Record<string, { label: string; tone: ChipTone }> = {
  lead_protection: { label: "Protection", tone: "green" },
  site_visit: { label: "Site visit", tone: "blue" },
  document: { label: "Documents", tone: "amber" },
  approval: { label: "Approval", tone: "violet" },
  payment: { label: "Payout", tone: "green" },
};

const CHANNEL_LABEL: Record<PartnerNotification["channel"], string> = {
  sms: "SMS",
  email: "Email",
  portal: "In-app",
};

/** "Just now", "12 min ago", "3 h ago", "Yesterday", else a short date. */
function relativeTime(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return "Yesterday";
  return formatDateShort(ms);
}

export function NotificationsScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const toast = useToast();

  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const data = useNotifications(token, {
    categoryFilter: category === "all" ? undefined : category,
  });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const filtered = useMemo(() => {
    const items = data?.notifications ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (n) =>
        n.subject.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        n.senderName.toLowerCase().includes(q),
    );
  }, [data?.notifications, search]);

  const unreadCount = data?.unreadCount ?? 0;

  const handleMarkRead = async (notificationId: PartnerNotification["_id"], isRead?: boolean) => {
    if (!token || isRead) return;
    try {
      await markRead({ token, notificationId });
    } catch (err) {
      toast.error(errorMessage(err, "Could not mark alert as read."));
    }
  };

  const handleMarkAll = async () => {
    if (!token || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllRead({ token });
      toast.success("All notifications marked as read.");
    } catch (err) {
      toast.error(errorMessage(err, "Could not mark all notifications as read."));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        title="Notifications"
        subtitle={
          data === undefined ? "Loading…" : unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"
        }
        onBack={() => navigation.goBack()}
        rightAction={
          unreadCount > 0 ? (
            <AppButton
              title="Mark all read"
              variant="onBrand"
              compact
              loading={markingAll}
              icon={<CheckCheck size={16} color="#0B61CA" />}
              onPress={() => void handleMarkAll()}
            />
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <SearchBar value={search} onChangeText={setSearch} placeholder="Search notifications" />

        <FilterChips<CategoryFilter>
          selected={category}
          onSelect={setCategory}
          items={[
            { value: "all", label: "All" },
            { value: "lead_protection", label: "Protection" },
            { value: "site_visit", label: "Site visits" },
            { value: "document", label: "Documents" },
            { value: "approval", label: "Approvals" },
            { value: "payment", label: "Payouts" },
          ]}
        />

        {data === undefined ? (
          <SkeletonList count={5} />
        ) : filtered.length === 0 ? (
          <AppCard>
            <EmptyState
              icon={<Bell size={20} color={colors.foregroundMuted} />}
              title={search || category !== "all" ? "Nothing matches" : "No notifications yet"}
              description={
                search || category !== "all"
                  ? "Try a different search or category."
                  : "Updates about lead protection, site visits, documents and payouts will show up here."
              }
              actionLabel={search || category !== "all" ? "Clear filters" : undefined}
              onAction={
                search || category !== "all"
                  ? () => {
                      setSearch("");
                      setCategory("all");
                    }
                  : undefined
              }
            />
          </AppCard>
        ) : (
          <View style={styles.list}>
            {filtered.map((item) => (
              <NotificationRow key={item._id} item={item} onPress={() => void handleMarkRead(item._id, item.isRead)} />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function NotificationRow({ item, onPress }: { item: PartnerNotification; onPress: () => void }) {
  const { colors } = useTheme();
  const unread = !item.isRead;
  const cat = item.category ? CATEGORY_META[item.category] : undefined;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${item.subject}. ${item.message}. ${relativeTime(item.sentAt)}`}
      accessibilityHint={unread ? "Marks this notification as read" : undefined}
      style={({ pressed }) => [
        styles.row,
        cardSurface(colors),
        pressed ? { backgroundColor: colors.surfaceSecondary } : null,
      ]}
    >
      <View style={styles.dotCol}>
        <View style={[styles.dot, { backgroundColor: unread ? colors.accentPrimary : "transparent" }]} />
      </View>
      <View style={styles.body}>
        <View style={styles.topRow}>
          <AppText
            variant={unread ? "subheading" : "label"}
            tone={unread ? "primary" : "secondary"}
            numberOfLines={2}
            style={styles.subject}
          >
            {item.subject}
          </AppText>
          <AppText variant="caption" tone="muted">
            {relativeTime(item.sentAt)}
          </AppText>
        </View>
        <AppText variant="bodySmall" tone="secondary" numberOfLines={4}>
          {item.message}
        </AppText>
        <View style={styles.metaRow}>
          {cat ? <StatusChip label={cat.label} tone={cat.tone} /> : null}
          <StatusChip label={CHANNEL_LABEL[item.channel] ?? item.channel} tone="gray" />
          <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.sender}>
            {item.senderName}
            {item.senderRole ? ` · ${item.senderRole}` : ""}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: DIMENS.screenPaddingH, gap: 14 },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    borderRadius: 14,
    paddingVertical: 12,
    paddingRight: 14,
    minHeight: 64,
  },
  dotCol: { width: 22, alignItems: "center", paddingTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  body: { flex: 1, gap: 6 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  subject: { flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  sender: { flexShrink: 1 },
});
