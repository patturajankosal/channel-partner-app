import React from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, X } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";

export function BottomSheetModal({
  visible,
  onClose,
  title,
  subtitle,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.backdrop}
      >
        <Pressable style={styles.scrim} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfacePrimary,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>
          <View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
            <View style={styles.titleCol}>
              <Text style={[styles.title, { color: colors.foregroundPrimary }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.subtitle, { color: colors.foregroundSecondary }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
              hitSlop={10}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceSecondary }]}
            >
              <X size={18} color={colors.foregroundPrimary} />
            </Pressable>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.48)",
  },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    overflow: "hidden",
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  titleCol: {
    flex: 1,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 17,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    padding: 18,
    gap: 14,
  },
});

export interface OptionItem<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

/** Single-select list in a bottom sheet (replaces ad-hoc picker modals). */
export function OptionSheet<T extends string>({
  visible,
  title,
  subtitle,
  options,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: OptionItem<T>[];
  selected?: T | null;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={title} subtitle={subtitle}>
      <View style={optStyles.list} accessibilityRole="radiogroup">
        {options.map((opt) => {
          const active = opt.value === selected;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                onSelect(opt.value);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={({ pressed }) => [
                optStyles.row,
                {
                  backgroundColor: active
                    ? colors.accentLight
                    : pressed
                      ? colors.surfaceSecondary
                      : "transparent",
                },
              ]}
            >
              <View style={optStyles.textCol}>
                <Text
                  style={[
                    optStyles.label,
                    { color: colors.foregroundPrimary, fontFamily: active ? FONTS.semibold : FONTS.medium },
                  ]}
                >
                  {opt.label}
                </Text>
                {opt.description ? (
                  <Text style={[optStyles.desc, { color: colors.foregroundSecondary }]}>{opt.description}</Text>
                ) : null}
              </View>
              {active ? <Check size={18} color={colors.accentPrimary} strokeWidth={2.4} /> : null}
            </Pressable>
          );
        })}
      </View>
    </BottomSheetModal>
  );
}

const optStyles = StyleSheet.create({
  list: { gap: 2, marginHorizontal: -6 },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  textCol: { flex: 1, gap: 2 },
  label: { fontSize: 15 },
  desc: { fontFamily: FONTS.regular, fontSize: 12.5, lineHeight: 17 },
});
