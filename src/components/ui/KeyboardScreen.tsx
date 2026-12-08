import React, { forwardRef } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme/ThemeProvider";

/**
 * Scrollable form body that stays usable with the soft keyboard open.
 * The app runs edge-to-edge on Android, where the window is not resized for the IME, so
 * KeyboardAvoidingView shrinks the body by the keyboard height ("height" on Android,
 * "padding" on iOS). On Android a drag does not dismiss the keyboard, so long forms can
 * be scrolled while typing; on iOS the keyboard follows the drag interactively.
 */
export type KeyboardScreenRef = React.ComponentRef<typeof ScrollView>;

export const KeyboardScreen = forwardRef<KeyboardScreenRef, ScrollViewProps & {
  contentStyle?: StyleProp<ViewStyle>;
  /** Extra bottom space below content (e.g. for a fixed footer). */
  bottomInset?: number;
  /** Header rendered above the scroll area (stays fixed). */
  header?: React.ReactNode;
  footer?: React.ReactNode;
}>(function KeyboardScreen({ children, contentStyle, bottomInset = 0, header, footer, ...rest }, ref) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.windowBg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {header}
      <ScrollView
        ref={ref}
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
        showsVerticalScrollIndicator={false}
        {...rest}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: (footer ? 16 : insets.bottom + 24) + bottomInset },
          contentStyle,
        ]}
      >
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, gap: 16 },
});
