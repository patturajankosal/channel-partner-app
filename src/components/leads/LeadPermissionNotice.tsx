import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { FileUp, FolderOpen, ShieldCheck } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useLeadPermission } from "../../hooks/useLeadAccess";
import { useTheme } from "../../theme/ThemeProvider";
import {
  DOCUMENT_STAGE_LABEL,
  DOCUMENT_STAGE_TONE,
  exceptionNotice,
  leadBlockedNotice,
  leadPermissionStatus,
  type DocumentsAction,
} from "../../utils/partnerRules";
import { AppButton, AppText, NoticeBanner, SectionCard, StatusChip } from "../ui";

/**
 * The partner's lead permission, as the server decided it:
 * - leads allowed only by the CPM exception → what they may do now, and that their documents
 *   are still owed (never "approved"), with the documents action;
 * - leads blocked → why, and the documents action when documents are what is missing;
 * - leads allowed normally → nothing.
 */
export function LeadPermissionNotice({
  onOpenDocuments,
  showBlocked = true,
  style,
}: {
  /** Opens Documents; leave out on the Documents screen itself. */
  onOpenDocuments?: () => void;
  /** Off where the screen already explains a blocked state its own way. */
  showBlocked?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { partner } = useAuth();
  const { colors } = useTheme();
  const access = useLeadPermission();
  if (!partner) return null;

  if (access.canSubmitLeads && access.viaException) {
    const notice = exceptionNotice(access.documents);
    return (
      <NoticeBanner
        tone="blue"
        title={notice.title}
        icon={<ShieldCheck size={18} color={colors.info} />}
        style={style}
      >
        <AppText variant="bodySmall" tone="secondary">
          {notice.allowed}
        </AppText>
        <AppText variant="bodySmall" style={styles.strong}>
          {notice.documents}
        </AppText>
        {onOpenDocuments ? <DocumentsButton action={notice.action} onPress={onOpenDocuments} /> : null}
      </NoticeBanner>
    );
  }

  if (!access.canSubmitLeads && showBlocked && access.blockedCode) {
    const notice = leadBlockedNotice(access.blockedCode, partner.status, access.documents);
    return (
      <NoticeBanner
        tone={access.blockedCode === "DOCUMENTS_PENDING" ? "amber" : "red"}
        title={notice.title}
        description={notice.message}
        style={style}
      >
        {notice.action && onOpenDocuments ? (
          <DocumentsButton action={notice.action} onPress={onOpenDocuments} secondary />
        ) : null}
      </NoticeBanner>
    );
  }
  return null;
}

/** Two separate statuses: "Lead submissions" and "Documents". Hidden once the account is approved. */
export function LeadAndDocumentStatus({
  title,
  description,
  style,
}: {
  /** Shows the rows in their own card with this title. */
  title?: string;
  description?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const access = useLeadPermission();
  if (access.documents === "approved" || access.documents === "none") return null;
  const leads = leadPermissionStatus(access);
  const rows = (
    <View style={[styles.rows, title ? undefined : style]} accessibilityRole="summary">
      <View style={styles.row}>
        <AppText variant="bodySmall" tone="secondary">
          Lead submissions
        </AppText>
        <StatusChip label={leads.label} tone={leads.tone} dot />
      </View>
      <View style={styles.row}>
        <AppText variant="bodySmall" tone="secondary">
          Documents
        </AppText>
        <StatusChip label={DOCUMENT_STAGE_LABEL[access.documents]} tone={DOCUMENT_STAGE_TONE[access.documents]} dot />
      </View>
    </View>
  );
  return title ? (
    <SectionCard title={title} description={description} style={style}>
      {rows}
    </SectionCard>
  ) : (
    rows
  );
}

function DocumentsButton({
  action,
  onPress,
  secondary = false,
}: {
  action: DocumentsAction;
  onPress: () => void;
  secondary?: boolean;
}) {
  const { colors } = useTheme();
  const color = secondary ? colors.foregroundPrimary : colors.onAccent;
  return (
    <AppButton
      title={action.label}
      compact
      variant={secondary ? "secondary" : "primary"}
      icon={action.kind === "upload" ? <FileUp size={16} color={color} /> : <FolderOpen size={16} color={color} />}
      onPress={onPress}
      style={styles.button}
      testID="lead-permission-documents"
    />
  );
}

const styles = StyleSheet.create({
  strong: { fontWeight: "600" },
  button: { alignSelf: "flex-start", marginTop: 8 },
  rows: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
});
