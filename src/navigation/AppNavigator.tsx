import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { DarkTheme, DefaultTheme, NavigationContainer, type LinkingOptions } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { useNotifications } from "../api/hooks";
import { GlassBottomTabBar, OfflineBanner } from "../components/ui";
import { ActivateScreen } from "../screens/auth/ActivateScreen";
import { ApplicationStatusScreen } from "../screens/auth/ApplicationStatusScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import { ProjectCommissionScreen } from "../screens/commissions/ProjectCommissionScreen";
import { DashboardScreen } from "../screens/dashboard/DashboardScreen";
import { DocumentsScreen } from "../screens/documents/DocumentsScreen";
import { EditLeadScreen } from "../screens/leads/EditLeadScreen";
import { LeadsScreen } from "../screens/leads/LeadsScreen";
import { SubmitLeadScreen } from "../screens/leads/SubmitLeadScreen";
import { NotificationsScreen } from "../screens/notifications/NotificationsScreen";
import { ProfileScreen } from "../screens/profile/ProfileScreen";
import { LeadDetailScreen } from "../screens/tracker/LeadDetailScreen";
import { LeadTrackerScreen } from "../screens/tracker/LeadTrackerScreen";
import { WorkflowScreen } from "../screens/workflow/WorkflowScreen";
import { WorkspaceHubScreen } from "../screens/workspace/WorkspaceHubScreen";
import { useIntroState } from "../onboarding/introState";
import { QUERY_TIMEOUT_MS } from "../utils/watch";
import { IntroScreen } from "../screens/onboarding/IntroScreen";
import { useTheme } from "../theme/ThemeProvider";
import { FONTS } from "../theme/tokens";
import type { AppStackParamList, AuthStackParamList, MainTabParamList } from "./types";

const BRAND_MARK = require("../../assets/brand-mark.png");

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const authLinking: LinkingOptions<AuthStackParamList> = {
  prefixes: ["manjucp://", "https://devcp-mg.theairix.com", "https://cp-mg.theairix.com"],
  config: {
    screens: {
      Login: "login",
      Register: "register",
      ApplicationStatus: "status",
      Activate: "activate",
    },
  },
};

function MainTabs() {
  const { token } = useAuth();
  const notifData = useNotifications(token, {});
  const unreadCount = notifData?.unreadCount ?? 0;

  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <GlassBottomTabBar {...props} moreBadgeCount={unreadCount} />}
    >
      <Tab.Screen name="DashboardTab" component={DashboardScreen} options={{ tabBarLabel: "Dashboard" }} />
      <Tab.Screen name="LeadsTab" component={LeadsScreen} options={{ tabBarLabel: "Leads" }} />
      <Tab.Screen name="TrackerTab" component={LeadTrackerScreen} options={{ tabBarLabel: "Tracker" }} />
      <Tab.Screen name="CommissionsTab" component={ProjectCommissionScreen} options={{ tabBarLabel: "Rates" }} />
      <Tab.Screen name="WorkspaceTab" component={WorkspaceHubScreen} options={{ tabBarLabel: "More" }} />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { status } = useAuth();
  const { colors, isDark } = useTheme();
  const intro = useIntroState();

  // Returning users who are already signed in never see the first-launch introduction.
  useEffect(() => {
    if (status === "authenticated" && intro.state === "show") intro.markDone();
  }, [status, intro]);

  const navTheme = isDark
    ? {
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          background: colors.windowBg,
          card: colors.surfacePrimary,
          text: colors.foregroundPrimary,
          border: colors.border,
          primary: colors.accentPrimary,
        },
      }
    : {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: colors.windowBg,
          card: colors.surfacePrimary,
          text: colors.foregroundPrimary,
          border: colors.border,
          primary: colors.accentPrimary,
        },
      };

  const waiting = status === "bootstrapping" || (status !== "authenticated" && intro.state === "loading");
  // The session check retries by itself; after a while, say why the splash is still up.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), QUERY_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [waiting]);

  if (waiting) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.windowBg }]}>
        <Image source={BRAND_MARK} style={styles.brandMark} resizeMode="contain" />
        <Text style={[styles.splashTitle, { color: colors.foregroundPrimary }]}>Manju Channel Partner</Text>
        <Text style={[styles.splashSub, styles.splashNote, { color: colors.foregroundSecondary }]}>
          {slow
            ? "Can't reach the server yet. Check your internet connection; we'll keep trying."
            : "Checking your secure session…"}
        </Text>
        <ActivityIndicator size="small" color={colors.accentPrimary} style={styles.spinner} />
      </View>
    );
  }

  if (status !== "authenticated" && intro.state === "show") {
    return <IntroScreen onDone={intro.markDone} />;
  }

  return (
    <View style={styles.root}>
      {status === "authenticated" ? (
        <NavigationContainer theme={navTheme}>
          {/* Every signed-in screen starts with the blue brand header, so status-bar icons are light. */}
          <StatusBar style="light" />
          <AppStack.Navigator screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
            <AppStack.Screen name="MainTabs" component={MainTabs} />
            <AppStack.Screen name="SubmitLead" component={SubmitLeadScreen} />
            <AppStack.Screen name="EditLead" component={EditLeadScreen} />
            <AppStack.Screen name="LeadDetail" component={LeadDetailScreen} />
            <AppStack.Screen name="Documents" component={DocumentsScreen} />
            <AppStack.Screen name="Notifications" component={NotificationsScreen} />
            <AppStack.Screen name="Workflow" component={WorkflowScreen} />
            <AppStack.Screen name="Profile" component={ProfileScreen} />
          </AppStack.Navigator>
        </NavigationContainer>
      ) : (
        <NavigationContainer theme={navTheme} linking={authLinking}>
          <AuthStack.Navigator
            screenOptions={{ headerShown: false, animation: "slide_from_right" }}
            initialRouteName="Login"
          >
            <AuthStack.Screen name="Login" component={LoginScreen} />
            <AuthStack.Screen name="Register" component={RegisterScreen} />
            <AuthStack.Screen name="ApplicationStatus" component={ApplicationStatusScreen} />
            <AuthStack.Screen name="Activate" component={ActivateScreen} />
          </AuthStack.Navigator>
        </NavigationContainer>
      )}
      {/* Single app-wide offline indicator, floated over content (screens must not add their own). */}
      <OfflineBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splashNote: { textAlign: "center", paddingHorizontal: 32 },
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  brandMark: {
    width: 156,
    height: 56,
    marginBottom: 12,
  },
  splashTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
  },
  splashSub: {
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
  spinner: {
    marginTop: 12,
  },
});
