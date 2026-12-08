import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Check } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { AppButton } from "../ui/AppButton";
import { AppText } from "../ui/AppText";
import { BottomSheetModal } from "../ui/BottomSheetModal";
import { SearchBar } from "../ui/SearchBar";

export interface ProjectOption {
  value: string;
  label: string;
  name: string;
  status?: string;
}

/** Searchable list of active MMS projects (server-provided). Used by Submit and Edit lead. */
export function ProjectPickerSheet({
  visible,
  options,
  selected,
  loading,
  onSelect,
  onClose,
  onRefresh,
}: {
  visible: boolean;
  options: ProjectOption[];
  selected?: string;
  loading?: boolean;
  onSelect: (opt: ProjectOption) => void;
  onClose: () => void;
  onRefresh?: () => void;
}) {
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((p) => p.label.toLowerCase().includes(s)) : options;
  }, [options, q]);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => {
        setQ("");
        onClose();
      }}
      title="Preferred project"
      subtitle="Active projects from Manju Groups"
    >
      <SearchBar value={q} onChangeText={setQ} placeholder="Search project or location" />
      {loading && options.length === 0 ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.accentPrimary} />
          <AppText variant="bodySmall" tone="secondary">
            Loading projects…
          </AppText>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.empty}>
          <AppText variant="bodySmall" tone="secondary">
            {q ? "No project matches that search." : "No active projects are available right now."}
          </AppText>
          {onRefresh ? <AppButton title="Reload projects" compact variant="secondary" onPress={onRefresh} /> : null}
        </View>
      ) : (
        <View accessibilityRole="radiogroup" style={styles.list}>
          {filtered.map((opt) => {
            const active = opt.value === selected;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setQ("");
                  onSelect(opt);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    borderColor: active ? colors.accentPrimary : colors.border,
                    backgroundColor: active ? colors.accentLight : pressed ? colors.surfaceSecondary : colors.surfacePrimary,
                  },
                ]}
              >
                <AppText variant="body" style={styles.flex1}>
                  {opt.label}
                </AppText>
                {active ? <Check size={18} color={colors.accentPrimary} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  list: { gap: 8 },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  empty: { alignItems: "center", gap: 10, paddingVertical: 20 },
});
