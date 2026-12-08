import React from "react";
import { StyleSheet, View } from "react-native";
import { AlertTriangle } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { AppButton } from "./AppButton";
import { AppText } from "./AppText";

/**
 * Last-resort boundary around the navigator. Convex `useQuery` rethrows server errors during
 * render; without a boundary one failing query would blank the whole app. "Try again" remounts
 * the tree, which re-subscribes every query.
 */
export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; attempt: number }
> {
  state = { error: null as Error | null, attempt: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (__DEV__) console.warn("AppErrorBoundary caught", error);
  }

  private retry = () => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));

  render() {
    if (this.state.error) return <ErrorFallback onRetry={this.retry} />;
    return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
  }
}

function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: colors.windowBg }]} accessibilityRole="alert">
      <View style={[styles.icon, { backgroundColor: colors.warningLight }]}>
        <AlertTriangle size={26} color={colors.warning} />
      </View>
      <AppText variant="title" style={styles.center}>
        Something went wrong
      </AppText>
      <AppText variant="body" tone="secondary" style={styles.center}>
        This screen couldn't load. Check your connection and try again. Your data is safe.
      </AppText>
      <AppButton title="Try again" onPress={onRetry} style={styles.btn} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 12 },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  center: { textAlign: "center" },
  btn: { alignSelf: "stretch", marginTop: 8 },
});
