import React, { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import {
  Camera,
  Check,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Pencil,
  Trash2,
} from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { AddressEditor, type AddressSaveValues } from "../../components/profile/AddressEditor";
import { formatCoord, isUsablePin, savedPin } from "../../utils/geo";
import { errorMessage } from "../../api/errors";
import {
  useBankDetails,
  useDocuments,
  useProtectionSettings,
  useUpdateAddressDetails,
  useUpdateBasicDetails,
  useUpdateBankDetails,
  useUpdateBusinessDetails,
} from "../../api/hooks";
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  Avatar,
  ConfirmDialog,
  InfoRow,
  NoticeBanner,
  OptionSheet,
  PartnerStatusBadge,
  ProgressBar,
  ScreenHeader,
  SectionCard,
  SelectField,
  StatusChip,
  cardSurface,
  useToast,
} from "../../components/ui";
import { useDocumentActions } from "../../hooks/useDocumentActions";
import { LeadAndDocumentStatus, LeadPermissionNotice } from "../../components/leads/LeadPermissionNotice";
import type { AppStackParamList } from "../../navigation/types";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS, RADIUS, SPACE } from "../../theme/tokens";
import type { BusinessType } from "../../types/api";
import { referenceCode } from "../../utils/validation";
import { pickedImageName } from "../../utils/documentRules";

type ProfileTab = "basic" | "address" | "business" | "bank";
/** Scroll anchors: the editable sections plus the read-only verification and documents cards. */
type SectionKey = ProfileTab | "verify" | "docs";

const JUMP_LINKS: Array<{ key: SectionKey; label: string }> = [
  { key: "verify", label: "Checklist" },
  { key: "basic", label: "Contact" },
  { key: "address", label: "Address" },
  { key: "business", label: "Business & tax" },
  { key: "bank", label: "Bank" },
  { key: "docs", label: "Documents" },
];

/** How long a revealed bank account number stays visible before it is masked again. */
const REVEAL_MS = 20_000;

const BUSINESS_TYPES: Array<{ value: BusinessType; label: string }> = [
  { value: "individual", label: "Individual" },
  { value: "company", label: "Company" },
  { value: "agency", label: "Agency / Brokerage" },
];

const businessTypeLabel = (t?: string) => BUSINESS_TYPES.find((b) => b.value === t)?.label;

export function ProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<AppStackParamList, "Profile">>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { token, partner, partnerId } = useAuth();
  const toast = useToast();

  const docs = useDocuments(partnerId);
  const bankDetails = useBankDetails(partnerId);
  const { requiredDocumentTypes, isNoDocsMandatory } = useProtectionSettings();
  const { uploadProfilePhoto, removeProfilePhoto, uploadingType } = useDocumentActions(partnerId ?? undefined);

  const updateBasic = useUpdateBasicDetails();
  const updateAddress = useUpdateAddressDetails();
  const updateBusiness = useUpdateBusinessDetails();
  const updateBank = useUpdateBankDetails();

  /** Section being edited (only one at a time) or the section deep-linked via route params. */
  const [tab, setTab] = useState<ProfileTab>(route.params?.tab || "basic");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [businessSheetOpen, setBusinessSheetOpen] = useState(false);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);

  // Basic state
  const [companyName, setCompanyName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [alternateContactNumber, setAlternateContactNumber] = useState("");

  // Address state
  const [address, setAddress] = useState("");
  const [pincode, setPincode] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  /** True while a finger is on the address map, so the page doesn't scroll under it. */
  const [mapTouch, setMapTouch] = useState(false);

  // Business state
  const [businessType, setBusinessType] = useState<BusinessType>("agency");
  const [yearsInBusiness, setYearsInBusiness] = useState("1");
  const [salesExecs, setSalesExecs] = useState("1");
  const [pan, setPan] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [reraRegistration, setReraRegistration] = useState("");
  const [website, setWebsite] = useState("");
  const [associations, setAssociations] = useState("");

  // Bank state
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [branch, setBranch] = useState("");

  // Scroll-to-section support for route.params.tab deep links.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef<Partial<Record<SectionKey, number>>>({});
  const pendingScroll = useRef<SectionKey | null>(route.params?.tab ?? null);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    if (!showAccount) return;
    const t = setTimeout(() => setShowAccount(false), REVEAL_MS);
    return () => clearTimeout(t);
  }, [showAccount]);

  const scrollToSection = (key: SectionKey) => {
    const y = sectionY.current[key];
    if (typeof y === "number") {
      scrollRef.current?.scrollTo({
        y: Math.max(0, y - SPACE.sm),
        animated: true,
      });
      pendingScroll.current = null;
    } else {
      pendingScroll.current = key;
    }
  };

  useEffect(() => {
    if (route.params?.tab) {
      setTab(route.params.tab);
      scrollToSection(route.params.tab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.tab]);

  const onSectionLayout = (key: SectionKey) => (y: number) => {
    sectionY.current[key] = y;
    if (pendingScroll.current === key) {
      setTimeout(() => scrollToSection(key), 50);
    }
  };

  const hydrateForms = () => {
    if (!partner) return;
    setCompanyName(partner.companyName || "");
    setContactPerson(partner.contactPerson || "");
    setAlternateContactNumber(partner.alternateContactNumber || "");

    setAddress(partner.address || partner.officeAddress || "");
    setPincode(partner.pincode || "");
    setCity(partner.city || "");
    setStateName(partner.state || "");

    setBusinessType(partner.businessType || "agency");
    setYearsInBusiness(String(partner.yearsInBusiness ?? 1));
    setSalesExecs(String(partner.numberOfSalesExecutives ?? 1));
    setPan(partner.pan || "");
    setGstNumber(partner.gstNumber || "");
    setReraRegistration(partner.reraRegistration || "");
    setWebsite(partner.website || "");
    setAssociations(partner.existingRealEstateAssociations || "");

    setAccountHolderName(bankDetails?.accountHolderName || bankDetails?.accountName || partner.contactPerson || "");
    setBankName(bankDetails?.bankName || "");
    setAccountNumber("");
    setConfirmAccountNumber("");
    setIfsc(bankDetails?.ifsc || "");
    setBranch(bankDetails?.branch || "");
  };

  useEffect(() => {
    if (!editing) hydrateForms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, bankDetails, editing]);

  const checklist = useMemo(() => {
    const docTypes = new Set((docs ?? []).map((d) => d.documentType));
    if (partner?.profileImageStorageId || partner?.profileImageUrl) {
      docTypes.add("profile_image");
    }
    const docsComplete =
      requiredDocumentTypes.length === 0
        ? (docs?.length ?? 0) > 0
        : requiredDocumentTypes.every((r) => docTypes.has(r));

    return [
      {
        key: "reg",
        label: "Registered as a partner",
        done: true,
        target: null,
      },
      {
        key: "basic",
        label: "Contact details",
        done: Boolean(partner?.contactPerson && partner?.mobileNumber),
        target: "basic",
      },
      {
        key: "address",
        label: "Office address and pincode",
        done: Boolean(partner?.address && partner?.city && partner?.pincode),
        target: "address",
      },
      {
        key: "business",
        label: "Business and PAN details",
        done: Boolean(partner?.pan || partner?.businessType),
        target: "business",
      },
      {
        key: "docs",
        label: "Required KYC documents",
        done: docsComplete,
        target: "docs",
      },
      {
        key: "bank",
        label: "Bank account for commission",
        done: Boolean(bankDetails?.accountNumber && bankDetails?.ifsc),
        target: "bank",
      },
    ] as const;
  }, [partner, docs, bankDetails, requiredDocumentTypes]);

  const completedSteps = checklist.filter((c) => c.done).length;

  const docSummary = useMemo(() => {
    const list = docs ?? [];
    const types = new Set(list.map((d) => d.documentType));
    return {
      total: list.length,
      approved: list.filter((d) => d.status === "approved" || d.status === "verified").length,
      pending: list.filter((d) => d.status === "pending" || Boolean(d.pendingFileName)).length,
      rejected: list.filter((d) => d.status === "rejected").length,
      // Same rule as the Documents screen, so both screens show the same "x of y required".
      requiredTotal: isNoDocsMandatory ? 0 : requiredDocumentTypes.length,
      requiredDone: isNoDocsMandatory
        ? 0
        : requiredDocumentTypes.filter((req) =>
            req === "profile_image"
              ? Boolean(partner?.profileImageStorageId || partner?.profileImageUrl || types.has("profile_image"))
              : types.has(req),
          ).length,
    };
  }, [docs, isNoDocsMandatory, requiredDocumentTypes, partner]);

  if (!partner) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
        <ScreenHeader title="Profile" onBack={() => navigation.goBack()} />
      </View>
    );
  }

  const pickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        toast.warning("Photo library permission is needed to update your profile image.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      await uploadProfilePhoto({
        uri: a.uri,
        name: pickedImageName(a.fileName, a.uri, `avatar_${Date.now()}`),
        mimeType: a.mimeType || "",
        size: a.fileSize,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Could not update profile photo."));
    }
  };

  /** Server result → message. Approved partners get a pending revision for CPM review. */
  const toastSaved = (res: { isRevision?: boolean; message?: string } | null | undefined) => {
    if (res?.message && /no changes/i.test(res.message)) toast.info("No changes to save.");
    else if (res?.isRevision) toast.success("Sent for review", "Your CPM will verify the change before it shows here.");
    else toast.success("Saved");
  };

  const saveAddress = async (values: AddressSaveValues) => {
    if (!token) {
      toast.error("Session expired. Please sign in again.");
      return;
    }
    setSaving(true);
    try {
      const res = await updateAddress({
        token,
        channelPartnerId: partner._id,
        address: values.address,
        city: values.city,
        state: values.state,
        pincode: values.pincode,
        lat: values.pin && isUsablePin(values.pin.lat, values.pin.lng) ? values.pin.lat : undefined,
        lng: values.pin && isUsablePin(values.pin.lat, values.pin.lng) ? values.pin.lng : undefined,
      });
      toastSaved(res);
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save the address."));
    } finally {
      setSaving(false);
      setMapTouch(false);
    }
  };

  const saveCurrentTab = async () => {
    setSaving(true);
    let lastResult: { isRevision?: boolean; message?: string } | null | undefined;
    try {
      if (tab === "basic") {
        if (!contactPerson.trim()) {
          toast.error("Contact person name is required.");
          return;
        }
        lastResult = await updateBasic({
          channelPartnerId: partner._id,
          companyName: companyName.trim() || contactPerson.trim(),
          contactPerson: contactPerson.trim(),
          alternateContactNumber: alternateContactNumber.trim() || undefined,
          address: partner.address || "",
          city: partner.city || "",
          state: partner.state || "",
          pincode: partner.pincode || "",
        });
      } else if (tab === "business") {
        if (!pan.trim()) {
          toast.error("PAN number is required for commission payouts.");
          return;
        }
        lastResult = await updateBusiness({
          channelPartnerId: partner._id,
          businessType,
          yearsInBusiness: Math.max(0, Number(yearsInBusiness) || 0),
          numberOfSalesExecutives: Math.max(1, Number(salesExecs) || 1),
          officeAddress: partner.address || partner.officeAddress || address || "",
          gstNumber: gstNumber.trim().toUpperCase() || undefined,
          pan: pan.trim().toUpperCase(),
          reraRegistration: reraRegistration.trim().toUpperCase() || undefined,
          website: website.trim() || undefined,
          existingRealEstateAssociations: associations.trim() || undefined,
        });
      } else if (tab === "bank") {
        if (!accountHolderName.trim() || !bankName.trim() || !ifsc.trim() || !branch.trim()) {
          toast.error("Fill account holder name, bank name, IFSC, and branch.");
          return;
        }
        if (!accountNumber.trim()) {
          toast.error("Please enter your full bank account number to update.");
          return;
        }
        if (accountNumber.trim() !== confirmAccountNumber.trim()) {
          toast.error("Account number and confirmation do not match.");
          return;
        }
        lastResult = await updateBank({
          channelPartnerId: partner._id,
          accountHolderName: accountHolderName.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          branch: branch.trim(),
        });
      }

      toastSaved(lastResult);
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save profile changes."));
    } finally {
      setSaving(false);
    }
  };

  const maskedAccount = (acc?: string) => {
    if (!acc) return undefined;
    const s = acc.trim();
    if (s.length <= 4) return s;
    return `•••• •••• ${s.slice(-4)}`;
  };

  const startEdit = (section: ProfileTab) => {
    hydrateForms();
    setTab(section);
    setEditing(true);
  };

  const cancelEdit = () => setEditing(false);

  const isEditing = (section: ProfileTab) => editing && tab === section;

  const editAction = (section: ProfileTab, label = "Edit") =>
    isEditing(section) ? undefined : (
      <AppButton
        title={label}
        variant="secondary"
        compact
        icon={<Pencil size={14} color={colors.foregroundPrimary} />}
        onPress={() => startEdit(section)}
        disabled={editing && tab !== section}
        accessibilityLabel={`${label} ${section === "basic" ? "contact details" : section === "address" ? "office address" : section === "business" ? "business and tax details" : "bank account"}`}
      />
    );

  const hasPhoto = Boolean(partner.profileImageUrl || partner.profileImageStorageId);
  const photoBusy = uploadingType === "profile_image";
  const displayName = partner.companyName || partner.contactPerson;
  const isApproved = partner.status === "approved";
  const progressLabel = isApproved ? "Profile complete" : "Verification";

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader title="Profile" subtitle="Your details and verification" onBack={() => navigation.goBack()} />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          scrollEnabled={!mapTouch}
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + SPACE.xxl }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Identity hero: photo, partner identity, verification at a glance. */}
          <View style={[styles.hero, cardSurface(colors)]}>
            <LinearGradient
              colors={colors.mode === "dark" ? ["#0B2A3A", "#16301B"] : ["#DFF2FC", "#E9F7DF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroBand}
            />
            <View style={styles.heroBody}>
              <Pressable
                onPress={() => void pickAvatar()}
                disabled={photoBusy}
                accessibilityRole="button"
                accessibilityLabel={hasPhoto ? "Change profile photo" : "Add profile photo"}
                testID="profile-photo"
                style={[
                  styles.avatarWrap,
                  {
                    borderColor: colors.surfacePrimary,
                    backgroundColor: colors.surfacePrimary,
                  },
                ]}
              >
                <Avatar name={displayName} uri={partner.profileImageUrl} size={88} tone="blue" />
                <View
                  style={[
                    styles.cameraBadge,
                    {
                      backgroundColor: colors.buttonPrimary,
                      borderColor: colors.surfacePrimary,
                    },
                  ]}
                >
                  <Camera size={14} color={colors.onAccent} />
                </View>
              </Pressable>

              <View style={styles.heroText}>
                <AppText variant="title" numberOfLines={2} style={styles.center}>
                  {displayName}
                </AppText>
                {partner.companyName && partner.contactPerson ? (
                  <AppText variant="bodySmall" tone="secondary" numberOfLines={1} style={styles.center}>
                    {partner.contactPerson}
                  </AppText>
                ) : null}
                <Text style={[styles.mono, styles.center, { color: colors.foregroundSecondary }]} numberOfLines={1}>
                  +91 {partner.mobileNumber}
                </Text>
              </View>

              <View style={styles.badgeRow}>
                <PartnerStatusBadge status={partner.status} />
                <StatusChip label={referenceCode(partner._id)} tone="gray" />
              </View>

              <Pressable
                onPress={() => scrollToSection("verify")}
                accessibilityRole="button"
                accessibilityLabel={`${progressLabel}: ${completedSteps} of ${checklist.length} steps complete. Show checklist`}
                style={[styles.heroProgress, { backgroundColor: colors.surfaceSecondary }]}
              >
                <View style={styles.heroProgressHead}>
                  <AppText variant="label" tone="secondary">
                    {progressLabel}
                  </AppText>
                  <AppText variant="subheading" tone={completedSteps === checklist.length ? "success" : "primary"}>
                    {completedSteps} of {checklist.length}
                  </AppText>
                </View>
                <ProgressBar
                  percent={(completedSteps / checklist.length) * 100}
                  color={completedSteps === checklist.length ? colors.success : colors.info}
                  height={5}
                />
              </Pressable>

              <View style={styles.rowGap}>
                <AppButton
                  title={photoBusy ? "Uploading…" : hasPhoto ? "Change photo" : "Add photo"}
                  variant="secondary"
                  compact
                  loading={photoBusy}
                  icon={<Camera size={16} color={colors.foregroundPrimary} />}
                  onPress={() => void pickAvatar()}
                  style={styles.flex}
                />
                {hasPhoto ? (
                  <AppButton
                    title="Remove"
                    variant="dangerOutline"
                    compact
                    disabled={photoBusy}
                    icon={<Trash2 size={16} color={colors.error} />}
                    onPress={() => setConfirmRemovePhoto(true)}
                    accessibilityLabel="Remove profile photo"
                  />
                ) : null}
              </View>
            </View>
          </View>

          {/* Section shortcuts */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.jumpRow}
            style={styles.jumpScroll}
          >
            {JUMP_LINKS.map((j) => (
              <Pressable
                key={j.key}
                onPress={() => scrollToSection(j.key)}
                accessibilityRole="button"
                accessibilityLabel={`Go to ${j.label}`}
                style={({ pressed }) => [
                  styles.jumpChip,
                  {
                    backgroundColor: pressed ? colors.surfaceTertiary : colors.surfacePrimary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.jumpText, { color: colors.foregroundPrimary }]}>{j.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Status notices */}
          {/* Two separate statuses while verification runs: lead permission is not approval. */}
          <LeadAndDocumentStatus title="Account status" />
          <LeadPermissionNotice showBlocked={false} onOpenDocuments={() => navigation.navigate("Documents")} />
          {partner.status === "rejected" && partner.rejectionReason ? (
            <NoticeBanner tone="red" title="Application not approved" description={partner.rejectionReason} />
          ) : null}
          {partner.correctionRequestNote ? (
            <NoticeBanner
              tone="amber"
              title="Your CPM asked for corrections"
              description={partner.correctionRequestNote}
            />
          ) : null}
          {partner.hasPendingProfileChanges ? (
            <NoticeBanner
              tone="blue"
              title="Changes waiting for CPM approval"
              description={partner.lastEditedSummary || "Your recent profile updates are being reviewed."}
            />
          ) : null}

          {/* Verification checklist */}
          <View onLayout={(e) => onSectionLayout("verify")(e.nativeEvent.layout.y)}>
            <SectionCard
              title={isApproved ? "Profile checklist" : "Verification checklist"}
              description={
                completedSteps === checklist.length
                  ? "Everything is in place."
                  : isApproved
                    ? "Your account is approved. Complete the open items so payouts and invoices go smoothly."
                    : "Finish the open steps so your CPM can approve your account."
              }
              flush
            >
              {checklist.map((item, i) => {
                const onPress = item.done
                  ? undefined
                  : item.target === "docs"
                    ? () => navigation.navigate("Documents")
                    : item.target
                      ? () => {
                          const target = item.target as ProfileTab;
                          scrollToSection(target);
                          if (!editing) startEdit(target);
                        }
                      : undefined;
                return (
                  <Pressable
                    key={item.key}
                    onPress={onPress}
                    disabled={!onPress}
                    accessibilityRole={onPress ? "button" : undefined}
                    accessibilityLabel={`${item.label}: ${item.done ? "done" : "to do"}`}
                    style={({ pressed }) => [
                      styles.checkRow,
                      i > 0
                        ? {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.borderLight,
                          }
                        : null,
                      pressed ? { backgroundColor: colors.surfaceSecondary } : null,
                    ]}
                  >
                    {item.done ? (
                      <View style={[styles.checkDot, { backgroundColor: colors.success }]}>
                        <Check size={12} color={colors.onAccent} strokeWidth={3} />
                      </View>
                    ) : (
                      <Circle size={20} color={colors.borderStrong} />
                    )}
                    <AppText variant="bodySmall" tone={item.done ? "secondary" : "primary"} style={styles.flex}>
                      {item.label}
                    </AppText>
                    {onPress ? (
                      <>
                        <AppText variant="label" tone="accent">
                          {item.target === "docs" ? "Upload" : "Add"}
                        </AppText>
                        <ChevronRight size={16} color={colors.accentPrimary} />
                      </>
                    ) : null}
                  </Pressable>
                );
              })}
            </SectionCard>
          </View>

          {/* Basic */}
          <View onLayout={(e) => onSectionLayout("basic")(e.nativeEvent.layout.y)}>
            <SectionCard
              title="Contact details"
              description="Changes are verified by your CPM."
              action={editAction("basic")}
            >
              {isEditing("basic") ? (
                <View style={styles.formCol}>
                  <AppInput label="Company / agency name" value={companyName} onChangeText={setCompanyName} />
                  <AppInput label="Contact person" required value={contactPerson} onChangeText={setContactPerson} />
                  <AppInput
                    label="Registered mobile"
                    value={`+91 ${partner.mobileNumber}`}
                    editable={false}
                    monospace
                    hint="Contact your CPM to change your registered mobile."
                  />
                  <AppInput label="Registered email" value={partner.emailId} editable={false} />
                  <AppInput
                    label="Alternate contact number"
                    value={alternateContactNumber}
                    onChangeText={(t) => setAlternateContactNumber(t.replace(/\D/g, "").slice(0, 10))}
                    keyboardType="phone-pad"
                    prefixText="+91"
                    monospace
                  />
                  <EditActions saving={saving} onCancel={cancelEdit} onSave={() => void saveCurrentTab()} />
                </View>
              ) : (
                <View>
                  <InfoRow label="Company name" value={partner.companyName} />
                  <InfoRow label="Contact person" value={partner.contactPerson} />
                  <InfoRow label="Mobile" value={`+91 ${partner.mobileNumber}`} mono />
                  <InfoRow label="Email" value={partner.emailId} stacked />
                  <InfoRow
                    label="Alternate contact"
                    value={partner.alternateContactNumber ? `+91 ${partner.alternateContactNumber}` : undefined}
                    mono
                    divider={false}
                  />
                </View>
              )}
            </SectionCard>
          </View>

          {/* Address */}
          <View onLayout={(e) => onSectionLayout("address")(e.nativeEvent.layout.y)}>
            <SectionCard
              title="Office address"
              description="Used for KYC and dispatch."
              action={editAction("address", partner.address ? "Edit" : "Add")}
            >
              {isEditing("address") ? (
                <AddressEditor
                  initial={{
                    address: partner.address || partner.officeAddress || "",
                    city: partner.city || "",
                    state: partner.state || "",
                    pincode: partner.pincode || "",
                    lat: partner.lat,
                    lng: partner.lng,
                  }}
                  token={token ?? undefined}
                  saving={saving}
                  onCancel={() => {
                    setMapTouch(false);
                    cancelEdit();
                  }}
                  onSave={(v) => void saveAddress(v)}
                  onMapTouch={setMapTouch}
                />
              ) : (
                <View>
                  <InfoRow label="Address" value={partner.address || partner.officeAddress} stacked />
                  <InfoRow label="City / district" value={partner.city} />
                  <InfoRow label="State" value={partner.state} />
                  <InfoRow label="Pincode" value={partner.pincode} mono />
                  <InfoRow
                    label="Map location"
                    value={
                      savedPin(partner.lat, partner.lng)
                        ? `${formatCoord(partner.lat as number)}, ${formatCoord(partner.lng as number)}`
                        : "Not pinned"
                    }
                    mono={Boolean(savedPin(partner.lat, partner.lng))}
                    muted={!savedPin(partner.lat, partner.lng)}
                    divider={false}
                  />
                </View>
              )}
            </SectionCard>
          </View>

          {/* Business */}
          <View onLayout={(e) => onSectionLayout("business")(e.nativeEvent.layout.y)}>
            <SectionCard
              title="Business and tax"
              description="Used for PAN/TDS, GST invoices and RERA checks."
              action={editAction("business")}
            >
              {isEditing("business") ? (
                <View style={styles.formCol}>
                  <SelectField
                    label="Business type"
                    value={businessTypeLabel(businessType)}
                    placeholder="Select business type"
                    onPress={() => setBusinessSheetOpen(true)}
                  />
                  <AppInput
                    label="PAN"
                    required
                    value={pan}
                    onChangeText={(t) => setPan(t.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={10}
                    monospace
                    placeholder="ABCDE1234F"
                  />
                  <AppInput
                    label="GSTIN"
                    value={gstNumber}
                    onChangeText={(t) => setGstNumber(t.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={15}
                    monospace
                    hint="Optional. Only for GST-registered firms."
                  />
                  <AppInput
                    label="RERA registration"
                    value={reraRegistration}
                    onChangeText={(t) => setReraRegistration(t.toUpperCase())}
                    autoCapitalize="characters"
                    monospace
                    hint="Optional"
                  />
                  <View style={styles.twoCol}>
                    <AppInput
                      label="Years in business"
                      value={yearsInBusiness}
                      onChangeText={(t) => setYearsInBusiness(t.replace(/\D/g, ""))}
                      keyboardType="number-pad"
                      containerStyle={styles.flex}
                    />
                    <AppInput
                      label="Sales executives"
                      value={salesExecs}
                      onChangeText={(t) => setSalesExecs(t.replace(/\D/g, ""))}
                      keyboardType="number-pad"
                      containerStyle={styles.flex}
                    />
                  </View>
                  <AppInput
                    label="Website"
                    value={website}
                    onChangeText={setWebsite}
                    autoCapitalize="none"
                    keyboardType="url"
                    hint="Optional"
                  />
                  <AppInput
                    label="Real estate associations"
                    value={associations}
                    onChangeText={setAssociations}
                    hint="Optional"
                  />
                  <EditActions saving={saving} onCancel={cancelEdit} onSave={() => void saveCurrentTab()} />
                </View>
              ) : (
                <View>
                  <InfoRow
                    label="Business type"
                    value={businessTypeLabel(partner.businessType) ?? partner.businessType}
                  />
                  <InfoRow label="PAN" value={partner.pan} mono />
                  <InfoRow label="GSTIN" value={partner.gstNumber} mono />
                  <InfoRow label="RERA registration" value={partner.reraRegistration} mono />
                  <InfoRow
                    label="Years in business"
                    value={typeof partner.yearsInBusiness === "number" ? String(partner.yearsInBusiness) : undefined}
                    mono
                  />
                  <InfoRow
                    label="Sales executives"
                    value={
                      typeof partner.numberOfSalesExecutives === "number"
                        ? String(partner.numberOfSalesExecutives)
                        : undefined
                    }
                    mono
                  />
                  <InfoRow label="Website" value={partner.website} stacked />
                  <InfoRow
                    label="Associations"
                    value={partner.existingRealEstateAssociations}
                    stacked
                    divider={false}
                  />
                </View>
              )}
            </SectionCard>
          </View>

          {/* Bank */}
          <View onLayout={(e) => onSectionLayout("bank")(e.nativeEvent.layout.y)}>
            <SectionCard
              title="Bank account"
              description="Commission payouts are credited here."
              action={editAction("bank", bankDetails ? "Update" : "Add")}
            >
              <View style={[styles.secureNote, { backgroundColor: colors.surfaceSecondary }]}>
                <Lock size={15} color={colors.foregroundSecondary} />
                <AppText variant="caption" tone="secondary" style={styles.flex}>
                  The account must be in your registered partner or firm name and match your cancelled cheque.
                </AppText>
              </View>

              {isEditing("bank") ? (
                <View style={styles.formCol}>
                  <AppInput
                    label="Account holder name"
                    required
                    value={accountHolderName}
                    onChangeText={setAccountHolderName}
                  />
                  <AppInput label="Bank name" required value={bankName} onChangeText={setBankName} />
                  <AppInput
                    label="Account number"
                    required
                    value={accountNumber}
                    onChangeText={(t) => setAccountNumber(t.replace(/\s/g, ""))}
                    keyboardType="number-pad"
                    isPassword
                    monospace
                    hint="Enter the full number. It is never shown in full after saving."
                  />
                  <AppInput
                    label="Re-enter account number"
                    required
                    value={confirmAccountNumber}
                    onChangeText={(t) => setConfirmAccountNumber(t.replace(/\s/g, ""))}
                    keyboardType="number-pad"
                    monospace
                    error={
                      confirmAccountNumber.length > 0 && confirmAccountNumber !== accountNumber
                        ? "Account numbers do not match."
                        : undefined
                    }
                  />
                  <AppInput
                    label="IFSC"
                    required
                    value={ifsc}
                    onChangeText={(t) => setIfsc(t.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={11}
                    monospace
                    placeholder="SBIN0001234"
                  />
                  <AppInput label="Branch" required value={branch} onChangeText={setBranch} />
                  <EditActions saving={saving} onCancel={cancelEdit} onSave={() => void saveCurrentTab()} />
                </View>
              ) : (
                <View>
                  <InfoRow label="Account holder" value={bankDetails?.accountHolderName || bankDetails?.accountName} />
                  <InfoRow label="Bank" value={bankDetails?.bankName} />
                  <InfoRow
                    label="Account number"
                    value={
                      showAccount && bankDetails?.accountNumber
                        ? bankDetails.accountNumber.replace(/(.{4})/g, "$1 ").trim()
                        : maskedAccount(bankDetails?.accountNumber)
                    }
                    mono
                    trailing={
                      bankDetails?.accountNumber && bankDetails.accountNumber.trim().length > 4 ? (
                        <Pressable
                          onPress={() => setShowAccount((v) => !v)}
                          accessibilityRole="button"
                          accessibilityLabel={
                            showAccount ? "Hide account number" : "Show full account number for 20 seconds"
                          }
                          hitSlop={10}
                          style={styles.revealBtn}
                        >
                          {showAccount ? (
                            <EyeOff size={16} color={colors.foregroundSecondary} />
                          ) : (
                            <Eye size={16} color={colors.foregroundSecondary} />
                          )}
                        </Pressable>
                      ) : undefined
                    }
                  />
                  <InfoRow label="IFSC" value={bankDetails?.ifsc} mono />
                  <InfoRow label="Branch" value={bankDetails?.branch} />
                  <InfoRow
                    label="Verification"
                    value={
                      bankDetails
                        ? bankDetails.isVerified
                          ? `Verified${bankDetails.verifiedByName ? ` by ${bankDetails.verifiedByName}` : ""}`
                          : "Waiting for CPM check"
                        : undefined
                    }
                    divider={false}
                    trailing={
                      bankDetails ? (
                        <StatusChip
                          label={bankDetails.isVerified ? "Verified" : "Pending"}
                          tone={bankDetails.isVerified ? "green" : "amber"}
                          dot
                        />
                      ) : undefined
                    }
                  />
                </View>
              )}
            </SectionCard>
          </View>

          {/* Documents */}
          <View onLayout={(e) => onSectionLayout("docs")(e.nativeEvent.layout.y)}>
            <SectionCard
              title="Documents"
              description="KYC files reviewed by your CPM."
              action={
                <AppButton
                  title="Manage"
                  variant="secondary"
                  compact
                  icon={<FileText size={14} color={colors.foregroundPrimary} />}
                  onPress={() => navigation.navigate("Documents")}
                  accessibilityLabel="Manage documents"
                />
              }
            >
              {docs === undefined ? (
                <AppText variant="bodySmall" tone="secondary">
                  Loading documents…
                </AppText>
              ) : docSummary.total === 0 && docSummary.requiredDone === 0 ? (
                <AppText variant="bodySmall" tone="secondary">
                  No documents uploaded yet.
                </AppText>
              ) : (
                <View style={styles.chipRow}>
                  {docSummary.requiredTotal > 0 ? (
                    <StatusChip
                      label={`${docSummary.requiredDone} of ${docSummary.requiredTotal} required`}
                      tone={docSummary.requiredDone >= docSummary.requiredTotal ? "green" : "amber"}
                      dot
                    />
                  ) : (
                    <StatusChip label={`${docSummary.total} uploaded`} tone="gray" />
                  )}
                  {docSummary.approved > 0 ? (
                    <StatusChip label={`${docSummary.approved} approved`} tone="green" dot />
                  ) : null}
                  {docSummary.pending > 0 ? (
                    <StatusChip label={`${docSummary.pending} in review`} tone="blue" dot />
                  ) : null}
                  {docSummary.rejected > 0 ? (
                    <StatusChip label={`${docSummary.rejected} rejected`} tone="red" dot />
                  ) : null}
                </View>
              )}
            </SectionCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <OptionSheet<BusinessType>
        visible={businessSheetOpen}
        title="Business type"
        options={BUSINESS_TYPES}
        selected={businessType}
        onSelect={setBusinessType}
        onClose={() => setBusinessSheetOpen(false)}
      />

      <ConfirmDialog
        visible={confirmRemovePhoto}
        title="Remove profile photo?"
        message="Your initials will be shown instead until you add a new photo."
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmRemovePhoto(false)}
        onConfirm={() => {
          setConfirmRemovePhoto(false);
          void removeProfilePhoto();
        }}
      />
    </View>
  );
}

function EditActions({ saving, onCancel, onSave }: { saving: boolean; onCancel: () => void; onSave: () => void }) {
  return (
    <View style={styles.editActions}>
      <AppButton title="Cancel" variant="secondary" onPress={onCancel} disabled={saving} style={styles.flex} />
      <AppButton title="Save" variant="primary" loading={saving} onPress={onSave} style={styles.flex} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: DIMENS.screenPaddingH, gap: SPACE.lg },
  hero: { borderRadius: 20, overflow: "hidden" },
  heroBand: { height: 72 },
  heroBody: {
    alignItems: "center",
    paddingHorizontal: SPACE.lg,
    paddingBottom: SPACE.lg,
    gap: SPACE.md,
  },
  heroText: { alignSelf: "stretch", alignItems: "center", gap: 2 },
  center: { textAlign: "center" },
  heroProgress: {
    alignSelf: "stretch",
    borderRadius: RADIUS.md,
    padding: SPACE.md,
    gap: SPACE.sm,
  },
  heroProgressHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  jumpScroll: { marginHorizontal: -DIMENS.screenPaddingH },
  jumpRow: { paddingHorizontal: DIMENS.screenPaddingH, gap: SPACE.sm },
  jumpChip: {
    minHeight: 36,
    justifyContent: "center",
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  jumpText: { fontFamily: FONTS.medium, fontSize: 13 },
  revealBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
  avatarWrap: { marginTop: -48, borderRadius: 48, borderWidth: 4 },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  mono: { fontFamily: FONTS.monoRegular, fontSize: 13.5 },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: SPACE.sm,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm },
  rowGap: { flexDirection: "row", alignItems: "center", gap: SPACE.sm },
  checkRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.sm,
  },
  checkDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  formCol: { gap: SPACE.md },
  twoCol: { flexDirection: "row", gap: SPACE.sm },
  secureNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACE.sm,
    borderRadius: RADIUS.sm,
    padding: SPACE.md,
  },
  editActions: { flexDirection: "row", gap: SPACE.sm, marginTop: SPACE.xs },
});
