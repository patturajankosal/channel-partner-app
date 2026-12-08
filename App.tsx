import React from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ConvexProvider } from "convex/react";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { convexClient } from "./src/api/client";
import { AuthProvider } from "./src/auth/AuthContext";
import { ToastProvider } from "./src/components/ui";
import { AppErrorBoundary } from "./src/components/ui/AppErrorBoundary";
import { AppNavigator } from "./src/navigation/AppNavigator";
import { ThemeProvider, useTheme } from "./src/theme/ThemeProvider";

// Dev-only interaction harness (never enabled in release bundles: __DEV__ is false there).
const UI_HARNESS = __DEV__ && process.env.EXPO_PUBLIC_UI_HARNESS === "1";
const UI_GALLERY = __DEV__ && process.env.EXPO_PUBLIC_UI_HARNESS === "gallery";
const UI_ACTIVATION = __DEV__ && process.env.EXPO_PUBLIC_UI_HARNESS === "activation";

function ThemedRoot() {
  const { isDark } = useTheme();
  if (UI_GALLERY) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UiGallery } = require("./src/dev/UiGallery") as typeof import("./src/dev/UiGallery");
    return (
      <>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          <UiGallery />
        </ToastProvider>
      </>
    );
  }
  if (UI_ACTIVATION) {
    // Real auth screens against a simulated backend: no network, no real SMS, no stored session.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ActivationHarness } = require("./src/dev/ActivationHarness") as typeof import("./src/dev/ActivationHarness");
    return (
      <>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          <ActivationHarness />
        </ToastProvider>
      </>
    );
  }
  if (UI_HARNESS) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UiHarness } = require("./src/dev/UiHarness") as typeof import("./src/dev/UiHarness");
    return (
      <>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          <UiHarness />
        </ToastProvider>
      </>
    );
  }
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <ToastProvider>
        <AppErrorBoundary>
          <AuthProvider>
            <AppNavigator />
          </AuthProvider>
        </AppErrorBoundary>
      </ToastProvider>
    </>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    "Inter-Regular": require("./assets/fonts/inter_regular.ttf"),
    "Inter-Medium": require("./assets/fonts/inter_medium.ttf"),
    "Inter-SemiBold": require("./assets/fonts/inter_semibold.ttf"),
    "Inter-Bold": require("./assets/fonts/inter_bold.ttf"),
    "GeistMono-Regular": require("./assets/fonts/geist_mono_regular.ttf"),
    "GeistMono-SemiBold": require("./assets/fonts/geist_mono_semibold.ttf"),
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="small" color="#7C3AED" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ConvexProvider client={convexClient}>
        <ThemeProvider>
          <ThemedRoot />
        </ThemeProvider>
      </ConvexProvider>
    </SafeAreaProvider>
  );
}
