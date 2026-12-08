import type { NavigatorScreenParams } from "@react-navigation/native";
import type { TrackedLead } from "../types/api";

export type AuthStackParamList = {
  Login: { identifier?: string; notice?: string } | undefined;
  Register: undefined;
  ApplicationStatus: { identifier?: string } | undefined;
  Activate: { token?: string; mobile?: string; mode?: "mail" | "otp" } | undefined;
};

export type MainTabParamList = {
  DashboardTab: undefined;
  LeadsTab: undefined;
  TrackerTab: { leadId?: string } | undefined;
  CommissionsTab: undefined;
  WorkspaceTab: undefined;
};

export type AppStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  SubmitLead: { mode?: "manual" | "import" } | undefined;
  EditLead: { lead: TrackedLead };
  LeadDetail: { leadId: string; lead?: TrackedLead };
  Documents: undefined;
  Notifications: undefined;
  Workflow: undefined;
  Profile: { tab?: "basic" | "address" | "business" | "bank" } | undefined;
};
