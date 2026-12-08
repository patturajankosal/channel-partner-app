import React, { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
import {
  Camera,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { airixClient } from "../../api/airixClient";
import { errorMessage } from "../../api/errors";
import { useDocuments, useProtectionSettings } from "../../api/hooks";
import {
  AppButton,
  AppCard,
  AppText,
  BottomSheetModal,
  ConfirmDialog,
  IconButton,
  NoticeBanner,
  ProgressBar,
  ScreenHeader,
  SectionHeader,
  SkeletonList,
  StatusChip,
  useToast,
  type ChipTone,
} from "../../components/ui";
import { useDocumentActions, type PickedMobileFile } from "../../hooks/useDocumentActions";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS, RADIUS, SPACE } from "../../theme/tokens";
import type { DocumentType, Id, PartnerDocument } from "../../types/api";
import { formatDateShort } from "../../utils/validation";
import {
  acceptedFormatsLabel,
  awaitingReviewExplanation,
  documentSubmitState,
  hasDocumentsAwaitingReview,
  pickedImageName,
} from "../../utils/documentRules";
import { LeadAndDocumentStatus, LeadPermissionNotice } from "../../components/leads/LeadPermissionNotice";

interface DocumentCatalogItem {
  docType: DocumentType;
  title: string;
  subtitle: string;
  imageOnly: boolean;
}

const DOC_CATALOG: DocumentCatalogItem[] = [
  {
    docType: "profile_image",
    title: "Profile photo",
    subtitle: "A clear, front-facing photo. Shown on your partner profile.",
    imageOnly: true,
  },
  {
    docType: "selfie",
    title: "Verification selfie",
    subtitle: "A live selfie so your CPM can confirm your identity.",
    imageOnly: true,
  },
  {
    docType: "pan_card",
    title: "PAN card",
    subtitle: "Personal or agency PAN. Needed for commission payouts and TDS.",
    imageOnly: false,
  },
  {
    docType: "cancelled_cheque",
    title: "Cancelled cheque",
    subtitle: "Account holder name, account number and IFSC must be readable.",
    imageOnly: false,
  },
  {
    docType: "rera_certificate",
    title: "RERA certificate",
    subtitle: "State RERA agent certificate, if you have one.",
    imageOnly: false,
  },
  {
    docType: "gst_certificate",
    title: "GST certificate",
    subtitle: "Only for GST-registered firms.",
    imageOnly: false,
  },
  {
    docType: "business_card",
    title: "Business card",
    subtitle: "Your visiting card with logo and contact details.",
    imageOnly: true,
  },
];

interface DocStatusMeta {
  label: string;
  tone: ChipTone;
  explanation: string;
}

export function DocumentsScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { token, partner, partnerId } = useAuth();
  const toast = useToast();

  const docs = useDocuments(partnerId);
  const { requiredDocumentTypes, isNoDocsMandatory } = useProtectionSettings();
  const {
    upload,
    remove,
    cancelPendingRevision,
    submitForReview,
    uploadingType,
    isSubmittingReview,
  } = useDocumentActions(partnerId ?? undefined);

  const [pickerTarget, setPickerTarget] = useState<DocumentCatalogItem | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<{
    id: Id<"channelPartnerDocuments">;
    title: string;
    docType: string;
  } | null>(null);
  const [previewImage, setPreviewImage] = useState<{ title: string; uri: string } | null>(null);

  const docByType = useMemo(() => {
    const map = new Map<string, PartnerDocument>();
    for (const d of docs ?? []) {
      map.set(d.documentType, d);
    }
    return map;
  }, [docs]);

  const missingRequiredCount = useMemo(() => {
    if (isNoDocsMandatory) return 0;
    return requiredDocumentTypes.filter((req) => {
      if (req === "profile_image") {
        return !partner?.profileImageStorageId && !partner?.profileImageUrl && !docByType.get("profile_image");
      }
      return !docByType.get(req);
    }).length;
  }, [isNoDocsMandatory, requiredDocumentTypes, partner, docByType]);

  const totalUploaded = (docs?.length ?? 0) + (partner?.profileImageStorageId || partner?.profileImageUrl ? (docByType.has("profile_image") ? 0 : 1) : 0);

  const requiredItems = DOC_CATALOG.filter((d) => !isNoDocsMandatory && requiredDocumentTypes.includes(d.docType));
  const optionalItems = DOC_CATALOG.filter((d) => !requiredItems.includes(d));
  const requiredTotal = isNoDocsMandatory ? 0 : requiredDocumentTypes.length;
  const requiredDone = Math.max(0, requiredTotal - missingRequiredCount);

  const handlePickedFile = async (docType: DocumentType, file: PickedMobileFile) => {
    setPickerTarget(null);
    await upload(docType, file);
  };

  const pickFromCamera = async (item: DocumentCatalogItem) => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        toast.warning("Camera permission is needed to take a verification photo.");
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.85,
        allowsEditing: item.docType === "profile_image",
        aspect: item.docType === "profile_image" ? [1, 1] : undefined,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = pickedImageName(asset.fileName, asset.uri, `${item.docType}_${Date.now()}`);
      await handlePickedFile(item.docType, {
        uri: asset.uri,
        name,
        mimeType: asset.mimeType || "",
        size: asset.fileSize,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Could not capture photo."));
    }
  };

  const pickFromGallery = async (item: DocumentCatalogItem) => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        toast.warning("Photo library permission is needed to select an image.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
        allowsEditing: item.docType === "profile_image",
        aspect: item.docType === "profile_image" ? [1, 1] : undefined,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = pickedImageName(asset.fileName, asset.uri, `${item.docType}_${Date.now()}`);
      await handlePickedFile(item.docType, {
        uri: asset.uri,
        name,
        mimeType: asset.mimeType || "",
        size: asset.fileSize,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Could not open photo library."));
    }
  };

  const pickDocumentFile = async (item: DocumentCatalogItem) => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: item.imageOnly ? ["image/jpeg", "image/png"] : ["application/pdf", "image/jpeg", "image/png"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      await handlePickedFile(item.docType, {
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType || "application/octet-stream",
        size: asset.size,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Failed to pick file."));
    }
  };

  const openPreview = async (item: DocumentCatalogItem, uploaded: PartnerDocument | undefined, revision = false) => {
    try {
      if (item.docType === "profile_image" && partner?.profileImageUrl && !uploaded?.storageId) {
        setPreviewImage({ title: item.title, uri: partner.profileImageUrl });
        return;
      }

      if (token) {
        const res = await airixClient.getSecureDocumentPreview(item.docType, revision, token);
        if (res.success && res.data?.downloadUrl) {
          const url = res.data.downloadUrl;
          if (item.imageOnly || /\.(jpg|jpeg|png|webp)(\?|$)/i.test(res.data.fileName || "")) {
            setPreviewImage({ title: `${item.title}${revision ? " (revision)" : ""}`, uri: url });
          } else {
            await WebBrowser.openBrowserAsync(url);
          }
          return;
        }
      }

      const fallbackUrl = revision ? uploaded?.pendingFileUrl : uploaded?.fileUrl;
      if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl)) {
        await WebBrowser.openBrowserAsync(fallbackUrl);
      } else {
        toast.info("The preview is still being prepared. Try again in a moment.");
      }
    } catch (err) {
      toast.error(errorMessage(err, "Unable to preview document."));
    }
  };

  const statusFor = (docRecord: PartnerDocument | undefined, hasUpload: boolean): DocStatusMeta => {
    if (!hasUpload) {
      return { label: "Not uploaded", tone: "gray", explanation: "Nothing uploaded yet." };
    }
    if (docRecord?.pendingFileName) {
      return {
        label: "Revision in review",
        tone: "blue",
        explanation: "Your approved copy stays active until the CPM accepts the new file.",
      };
    }
    if (docRecord?.status === "verified") {
      return { label: "Approved", tone: "green", explanation: "Verified by your CPM. No action needed." };
    }
    if (docRecord?.status === "rejected") {
      return {
        label: "Rejected",
        tone: "red",
        explanation: "Your CPM could not accept this file. Upload a clearer copy.",
      };
    }
    return {
      label: "Awaiting review",
      tone: "amber",
      explanation: awaitingReviewExplanation(partner?.status),
    };
  };

  const submitState = documentSubmitState({
    partnerStatus: partner?.status,
    totalUploaded,
    missingRequiredCount,
    isNoDocsMandatory,
    hasAwaitingReview: hasDocumentsAwaitingReview(docs),
  });

  const renderDoc = (item: DocumentCatalogItem) => {
    const docRecord = docByType.get(item.docType);
    const isProfileWithImage =
      item.docType === "profile_image" &&
      !docRecord &&
      Boolean(partner?.profileImageUrl || partner?.profileImageStorageId);

    const hasUpload = Boolean(docRecord || isProfileWithImage);
    const isVerified = docRecord?.status === "verified";
    const hasRevision = Boolean(docRecord?.pendingFileName);
    const isUploading = uploadingType === item.docType;
    const status = statusFor(docRecord, hasUpload);
    const TypeIcon = item.imageOnly ? ImageIcon : FileText;

    return (
      <AppCard key={item.docType} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.typeIcon, { backgroundColor: colors.surfaceSecondary }]}>
            <TypeIcon size={18} color={colors.foregroundSecondary} />
          </View>
          <View style={styles.titleCol}>
            <AppText variant="heading" numberOfLines={1}>
              {item.title}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {item.subtitle}
            </AppText>
          </View>
        </View>

        <View style={styles.statusRow}>
          <StatusChip label={status.label} tone={status.tone} dot />
          <AppText variant="caption" tone="secondary" style={styles.flexShrink}>
            {status.explanation}
          </AppText>
        </View>

        {hasUpload ? (
          <>
            <View style={[styles.fileRow, { backgroundColor: colors.surfaceSecondary }]}>
              <Text style={[styles.fileName, { color: colors.foregroundPrimary }]} numberOfLines={1}>
                {docRecord?.fileName || "Profile photo"}
              </Text>
              {docRecord?.uploadedAt || docRecord?.createdAt ? (
                <Text style={[styles.fileDate, { color: colors.foregroundMuted }]}>
                  {formatDateShort(docRecord?.uploadedAt || docRecord?.createdAt)}
                </Text>
              ) : null}
            </View>

            <View style={styles.actions}>
              <AppButton
                title="Preview"
                variant="secondary"
                compact
                icon={<Eye size={16} color={colors.foregroundPrimary} />}
                onPress={() => void openPreview(item, docRecord, false)}
                style={styles.flex}
                accessibilityLabel={`Preview ${item.title}`}
              />
              <AppButton
                title={isUploading ? "Uploading…" : isVerified ? "Send new copy" : "Replace"}
                variant="secondary"
                compact
                loading={isUploading}
                disabled={Boolean(uploadingType) && !isUploading}
                icon={<Upload size={16} color={colors.foregroundPrimary} />}
                onPress={() => setPickerTarget(item)}
                style={styles.flex}
                accessibilityLabel={`${isVerified ? "Send a new copy of" : "Replace"} ${item.title}`}
              />
              {!isVerified && docRecord?._id ? (
                <IconButton
                  icon={<Trash2 size={18} color={colors.error} />}
                  accessibilityLabel={`Remove ${item.title}`}
                  onPress={() => setConfirmRemove({ id: docRecord._id, title: item.title, docType: item.docType })}
                />
              ) : null}
            </View>

            {hasRevision && docRecord ? (
              <NoticeBanner
                tone="blue"
                title="New copy waiting for review"
                description={docRecord.pendingFileName}
              >
                <View style={styles.revisionActions}>
                  <AppButton
                    title="Preview new copy"
                    variant="secondary"
                    compact
                    onPress={() => void openPreview(item, docRecord, true)}
                    style={styles.flex}
                  />
                  <AppButton
                    title="Cancel"
                    variant="dangerOutline"
                    compact
                    onPress={() => void cancelPendingRevision(docRecord._id, item.title)}
                    style={styles.flex}
                    accessibilityLabel={`Cancel the new copy of ${item.title}`}
                  />
                </View>
              </NoticeBanner>
            ) : null}
          </>
        ) : (
          <AppButton
            title={isUploading ? "Uploading…" : item.imageOnly ? "Add photo" : "Upload file"}
            variant="primary"
            compact
            loading={isUploading}
            disabled={Boolean(uploadingType) && !isUploading}
            icon={
              item.imageOnly ? (
                <Camera size={16} color={colors.onAccent} />
              ) : (
                <Upload size={16} color={colors.onAccent} />
              )
            }
            onPress={() => setPickerTarget(item)}
            accessibilityLabel={`Upload ${item.title}`}
          />
        )}
      </AppCard>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        title="Documents"
        subtitle="KYC files your CPM verifies"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: SPACE.xxl }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Overall progress */}
        <AppCard style={styles.summary}>
          <View style={styles.summaryTop}>
            <View style={styles.flexShrink}>
              <AppText variant="overline" tone="muted">
                {isNoDocsMandatory ? "Documents" : "Required documents"}
              </AppText>
              <Text style={[styles.summaryValue, { color: colors.foregroundPrimary }]}>
                {isNoDocsMandatory ? `${totalUploaded} uploaded` : `${requiredDone} of ${requiredTotal} done`}
              </Text>
            </View>
            {partner?.status === "approved" ? <StatusChip label="Account approved" tone="green" dot /> : null}
          </View>
          {!isNoDocsMandatory && requiredTotal > 0 ? (
            <ProgressBar
              percent={(requiredDone / requiredTotal) * 100}
              color={missingRequiredCount === 0 ? colors.success : colors.accentPrimary}
            />
          ) : null}
          <AppText variant="bodySmall" tone="secondary">
            {partner?.status === "approved"
              ? "Uploading a new copy of an approved document sends it as a revision. Your approved copy stays active until it is accepted."
              : partner?.status === "under_review"
                ? "Your documents are with the review team. New uploads are added to your application automatically."
                : isNoDocsMandatory
                ? "Documents are optional right now. Uploading them speeds up verification."
                : missingRequiredCount > 0
                  ? "Upload the required documents, then submit them for review."
                  : "All required documents are uploaded. Submit them for review."}
          </AppText>
          {/* Lead permission shown apart from document status: an exception is not approval. */}
          <LeadAndDocumentStatus />
        </AppCard>

        <LeadPermissionNotice />

        {partner?.correctionRequestNote ? (
          <NoticeBanner tone="red" title="Your CPM asked for corrections" description={partner.correctionRequestNote} />
        ) : null}

        {docs === undefined ? (
          <SkeletonList count={5} />
        ) : (
          <>
            {requiredItems.length > 0 ? (
              <View style={styles.group}>
                <SectionHeader title="Required" count={requiredItems.length} />
                {requiredItems.map(renderDoc)}
              </View>
            ) : null}
            <View style={styles.group}>
              <SectionHeader title={requiredItems.length > 0 ? "Optional" : "All documents"} count={optionalItems.length} />
              {optionalItems.map(renderDoc)}
            </View>
          </>
        )}
      </ScrollView>

      {/* Submit bar: always visible, explains why it is disabled */}
      <View
        style={[
          styles.submitBar,
          {
            backgroundColor: colors.surfacePrimary,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, SPACE.md) + SPACE.xs,
          },
        ]}
      >
        <View style={styles.submitText}>
          <AppText variant="caption" tone={submitState.blocked ? "warning" : "secondary"}>
            {submitState.caption}
          </AppText>
        </View>
        {submitState.visible ? (
          <AppButton
            title="Submit for review"
            variant="primary"
            loading={isSubmittingReview}
            disabled={!submitState.enabled || isSubmittingReview || Boolean(uploadingType)}
            icon={<Send size={16} color={colors.onAccent} />}
            onPress={() => void submitForReview()}
            accessibilityHint={submitState.enabled ? "Sends your uploaded documents to your CPM for review" : submitState.caption}
          />
        ) : null}
      </View>

      {/* File source chooser */}
      <BottomSheetModal
        visible={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        title={pickerTarget ? `Upload ${pickerTarget.title.toLowerCase()}` : "Upload document"}
        subtitle={pickerTarget ? acceptedFormatsLabel(pickerTarget.docType, pickerTarget.imageOnly) : undefined}
      >
        {pickerTarget ? (
          <View style={styles.pickerList}>
            <AppButton
              title="Take a photo"
              variant="primary"
              icon={<Camera size={18} color={colors.onAccent} />}
              onPress={() => void pickFromCamera(pickerTarget)}
            />
            <AppButton
              title="Choose from gallery"
              variant="secondary"
              icon={<ImageIcon size={18} color={colors.foregroundPrimary} />}
              onPress={() => void pickFromGallery(pickerTarget)}
            />
            {!pickerTarget.imageOnly ? (
              <AppButton
                title="Choose a PDF or file"
                variant="secondary"
                icon={<FolderOpen size={18} color={colors.foregroundPrimary} />}
                onPress={() => void pickDocumentFile(pickerTarget)}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheetModal>

      <ConfirmDialog
        visible={Boolean(confirmRemove)}
        title="Remove document?"
        message={`${confirmRemove?.title || "This document"} will be removed. You can upload it again later.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmRemove(null)}
        onConfirm={() => {
          const target = confirmRemove;
          setConfirmRemove(null);
          if (target) {
            void remove(target.id, target.title, target.docType);
          }
        }}
      />

      {/* Full-screen image preview */}
      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View
          style={[
            styles.previewOverlay,
            { paddingTop: insets.top + SPACE.md, paddingBottom: insets.bottom + SPACE.lg },
          ]}
        >
          <View style={styles.previewTop}>
            <Text style={styles.previewTitle} numberOfLines={1}>
              {previewImage?.title}
            </Text>
            <Pressable
              onPress={() => setPreviewImage(null)}
              style={styles.previewClose}
              accessibilityRole="button"
              accessibilityLabel="Close preview"
            >
              <X size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          {previewImage ? (
            <Image
              source={{ uri: previewImage.uri }}
              style={styles.previewImg}
              resizeMode="contain"
              accessibilityLabel={previewImage.title}
            />
          ) : null}
          <View style={styles.previewFooter}>
            <ShieldCheck size={15} color="#4ADE80" />
            <Text style={styles.previewHint}>Secure document preview</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  scroll: { padding: DIMENS.screenPaddingH, gap: SPACE.lg },
  summary: { gap: SPACE.md },
  summaryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.md },
  summaryValue: { fontFamily: FONTS.monoSemibold, fontSize: 22, lineHeight: 28, marginTop: 2 },
  group: { gap: SPACE.md },
  card: { gap: SPACE.md },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: SPACE.md },
  typeIcon: { width: 36, height: 36, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: SPACE.sm, flexWrap: "wrap" },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm + 2,
  },
  fileName: { flex: 1, fontFamily: FONTS.medium, fontSize: 13 },
  fileDate: { fontFamily: FONTS.monoRegular, fontSize: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: SPACE.sm },
  revisionActions: { flexDirection: "row", gap: SPACE.sm, marginTop: SPACE.sm },
  submitBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: DIMENS.screenPaddingH,
    paddingTop: SPACE.md,
    gap: SPACE.sm,
  },
  submitText: { minHeight: 18 },
  pickerList: { gap: SPACE.md },
  previewOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.94)",
    justifyContent: "space-between",
    paddingHorizontal: SPACE.lg,
    gap: SPACE.md,
  },
  previewTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.md },
  previewTitle: { color: "#FFFFFF", fontFamily: FONTS.semibold, fontSize: 16, flex: 1 },
  previewClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  previewImg: { flex: 1, width: "100%" },
  previewFooter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  previewHint: { color: "#D4D4D8", fontFamily: FONTS.medium, fontSize: 12 },
});
