/**
 * Domain DTOs for the Channel Partner mobile app.
 * Aligned with R:\channel-partner\lib\api\types.ts and origin/dev Convex validators.
 */
import type { GenericId } from "convex/values";

export type TableName =
  | "channelPartners"
  | "channelPartnerLeads"
  | "channelPartnerDocuments"
  | "channelPartnerBankDetails"
  | "channelPartnerNotifications"
  | "channelPartnerStaff";

export type Id<T extends TableName> = GenericId<T>;

export type PartnerStatus =
  | "registered"
  | "activation_pending"
  | "activated"
  | "documents_pending"
  | "under_review"
  | "approved"
  | "rejected"
  | "suspended"
  | "deactivated";

export type BusinessType = "individual" | "company" | "agency";

export interface Partner {
  _id: Id<"channelPartners">;
  _creationTime: number;
  companyName: string;
  contactPerson: string;
  mobileNumber: string;
  emailId: string;
  alternateContactNumber?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  lat?: number;
  lng?: number;
  businessType?: BusinessType;
  yearsInBusiness?: number;
  numberOfSalesExecutives?: number;
  officeAddress?: string;
  gstNumber?: string;
  pan?: string;
  reraRegistration?: string;
  website?: string;
  existingRealEstateAssociations?: string;
  status: PartnerStatus;
  reviewedByStaffName?: string;
  reviewedAt?: number;
  rejectionReason?: string;
  correctionRequestNote?: string;
  correctionRequestedAt?: number;
  lastEditedAt?: number;
  lastEditedSummary?: string;
  hasPendingProfileChanges?: boolean;
  /** Per-agency exception set in MMS: leads allowed while documents are pending (default off). */
  allowLeadsWhileDocumentsPending?: boolean;
  modifiedFields?: string[];
  pendingFieldChanges?: string;
  referenceId?: string;
  profileImageUrl?: string;
  profileImageStorageId?: string;
  isVerifiedEmail?: boolean;
  isVerifiedMobile?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type StaffRole = "cpm" | "cp_head" | "super_admin";
export type SessionRole = "channel_partner" | StaffRole;

export interface PartnerStaff {
  _id: Id<"channelPartnerStaff">;
  name: string;
  email: string;
  mobileNumber: string;
  role: StaffRole;
  designation: string;
  isActive: boolean;
}

/** The server's lead-submission decision (cpAuth:getSessionUser); absent on older backends. */
export type LeadAccessDecision =
  | { allowed: true; via: "approved" | "documents_optional" | "agency_exception" }
  | { allowed: false; code: string; message: string };

export type SessionUser =
  | { role: "channel_partner"; partner: Partner; staff: null; leadAccess?: LeadAccessDecision }
  | { role: StaffRole; partner: null; staff: PartnerStaff };

export type LeadProtectionStatus =
  | "cp_registered"
  | "protected"
  | "sv_conducted"
  | "extended"
  | "protection_expired"
  | "released"
  | "booked"
  | "lost";

export interface LeadTimelineEvent {
  id: string;
  date: string;
  day: string;
  time: string;
  timestamp: number;
  title: string;
  description: string;
  actor: string;
  actorRole: string;
  stage: string;
  badgeColor: string;
}

export interface Lead {
  _id: Id<"channelPartnerLeads">;
  _creationTime: number;
  channelPartnerId: Id<"channelPartners">;
  leadName: string;
  mobileNumber: string;
  alternateNumber?: string;
  email?: string;
  location?: string;
  budget?: string;
  requirement?: string;
  propertyType?: string;
  preferredProjectId: string;
  preferredProjectName: string;
  executiveName?: string;
  remarks?: string;
  source: string;
  leadSourceDetails?: string;
  protectionStatus: LeadProtectionStatus;
  protectionExpiresAt: number;
  initialProtectionDays: number;
  hasSiteVisit: boolean;
  siteVisitConductedAt?: number;
  siteVisitExtensionDays?: number;
  airixLeadId?: string;
  irisLeadId?: string;
  crmReferenceNumber?: string;
  telecallerName?: string;
  telecallerDesignation?: string;
  telecallerStage?: string;
  lastCallNotes?: string;
  lastCallTimestamp?: number;
  nextFollowUpDate?: string;
  siteVisitStatus?: string;
  siteVisitDate?: string;
  timeline?: LeadTimelineEvent[];
  createdAt: number;
  updatedAt: number;
}

export interface LeadWithCountdown extends Lead {
  daysLeft: number;
  isExpired: boolean;
}

export interface TrackedLead extends LeadWithCountdown {
  totalLockDays: number;
  percentElapsed: number;
  isExpiringSoon?: boolean;
  crmReferenceNumber?: string;
}

export interface LeadTrackerStats {
  total: number;
  active: number;
  svConducted: number;
  converted: number;
  expiringSoon: number;
}

export interface LeadTrackerResult {
  leads: TrackedLead[];
  stats: LeadTrackerStats;
}

export type DocumentType =
  | "profile_image"
  | "selfie"
  | "pan_card"
  | "cancelled_cheque"
  | "rera_certificate"
  | "gst_certificate"
  | "business_card"
  | "other";

export interface PartnerDocument {
  _id: Id<"channelPartnerDocuments">;
  _creationTime: number;
  channelPartnerId?: Id<"channelPartners">;
  documentType: string;
  fileName: string;
  fileUrl?: string;
  storageId?: string;
  fileSize?: string;
  contentType?: string;
  size?: number;
  status: string;
  uploadedAt?: number;
  createdAt?: number;
  pendingFileName?: string;
  pendingFileUrl?: string;
  pendingStorageId?: string;
  pendingFileSize?: string;
  pendingUploadedAt?: number;
}

export interface BankDetails {
  _id: Id<"channelPartnerBankDetails">;
  channelPartnerId?: Id<"channelPartners">;
  accountHolderName?: string;
  accountName?: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch?: string;
  isVerified?: boolean;
  verifiedByName?: string;
  verifiedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PartnerNotification {
  _id: Id<"channelPartnerNotifications">;
  _creationTime: number;
  recipientType: "channel_partner" | "staff";
  recipientId: string;
  recipientName: string;
  recipientContact: string;
  subject: string;
  message: string;
  channel: "sms" | "email" | "portal";
  senderName: string;
  senderRole: string;
  sentAt: number;
  notificationType?: string;
  category?: string;
  isRead?: boolean;
  actionUrl?: string;
  relatedEntityId?: string;
}

export interface NotificationList {
  notifications: PartnerNotification[];
  unreadCount: number;
}

export type ApplicationStatusResult =
  | null
  | { found: false; message: string }
  | {
      found: true;
      partnerId?: string;
      companyName?: string;
      contactPerson?: string;
      mobileNumber?: string;
      emailId?: string;
      city?: string;
      state?: string;
      status?: PartnerStatus;
      currentStep?: number;
      stepTitle?: string;
      stepDescription?: string;
      rejectionReason?: string;
      submittedAt?: number;
    };

export type ActivationTokenResult =
  | { valid: false; reason: string }
  | {
      valid: true;
      partnerId: Id<"channelPartners">;
      companyName: string;
      contactPerson: string;
      mobileNumber: string;
      emailId: string;
      status: PartnerStatus;
    };

export type LoginResult =
  | {
      success: true;
      sessionToken: string;
      role: "channel_partner";
      userName: string;
      companyName: string;
      partnerId: Id<"channelPartners">;
      status: PartnerStatus;
      redirectUrl: string;
    }
  | {
      success: true;
      sessionToken: string;
      role: StaffRole;
      userName: string;
      designation: string;
      redirectUrl: string;
    };

/** The newest activation code on a number, as `cpActivationOtp:getActivationStatus` reports it. */
export interface ActivationCodeStatus {
  /** pending = being handed to SMS/WhatsApp; accepted = a provider accepted it (not proof of arrival). */
  delivery: "pending" | "accepted" | "failed";
  sms: boolean;
  whatsapp: boolean;
  sentAt: number;
  expiresAt: number;
  consumed: boolean;
  lockedUntil?: number;
  attemptsRemaining: number;
  /** Earliest time the server accepts a resend (cooldown, or lockout end). */
  resendAvailableAt: number;
  resendsUsed: number;
  maxResends: number;
  sessionEndsAt: number;
}

/** What the activation screen may show for a number. Never contains a code or token. */
export type ActivationStatus =
  | { state: "invalid_number" | "not_found" | "already_active" | "awaiting_screening" }
  | { state: "blocked"; status: "rejected" | "suspended" | "deactivated" }
  | {
      state: "pending";
      maskedMobile: string;
      maskedEmail?: string;
      contactPerson: string;
      code: ActivationCodeStatus | null;
    };

export interface ActivationResult {
  success: true;
  sessionToken: string;
  channelPartnerId: Id<"channelPartners">;
  role?: "channel_partner";
  redirectUrl: string;
  message: string;
}

export type DuplicateCheckCategory =
  | "NEW_LEAD"
  | "DUPLICATE_WITHIN_FILE"
  | "EXISTING_LEAD"
  | "EXISTING_PARTNER_LEAD"
  | "PROTECTED_LEAD_COLLISION"
  | "INVALID_MOBILE"
  | "INVALID_PROJECT";

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  status?: "valid" | "duplicate" | "invalid";
  category?: DuplicateCheckCategory;
  eligible?: boolean;
  reason?: string;
  suggestedFix?: string;
  mobileNormalized?: string;
}

export type SubmitLeadResult =
  | {
      success: true;
      leadId: Id<"channelPartnerLeads">;
      protectionDays: number;
      protectionExpiresAt: number;
      message: string;
    }
  | {
      success: false;
      isDuplicate: true;
      error: "LEAD_DUPLICATE_BLOCKED";
      /** Which rule blocked it (sent by backends with the import changes). */
      category?: DuplicateCheckCategory;
      /** The protected lead is this partner's own: "Already in your leads". */
      alreadyYours?: boolean;
      reason: string;
      message: string;
    };

/** One row of cpLeads:checkLeadDuplicatesBatch, in the order sent. */
export interface BatchDuplicateCheckResult extends DuplicateCheckResult {
  mobileNumber: string;
  normalizedMobile?: string;
  alternateNumber?: string;
  /** The protected lead is this partner's own: "Already in your leads". */
  alreadyYours?: boolean;
}

export interface MmsProject {
  id: string;
  name: string;
  location?: string;
  status: "active" | "ongoing" | "in-progress";
  propertyTypes?: string[];
  pricePerSqft?: number | string | null;
  totalUnits?: number | null;
  availableUnits?: number | string | null;
  commissionPercentage?: number | null;
}

export interface ProjectCommissionItem {
  projectId: string;
  projectName: string;
  /** Only present when the server / MMS catalog provides one. */
  location?: string;
  status: string;
  ratePerSqft?: number;
  commissionPerSqft?: number;
  effectivePercentage?: number;
  commissionType: "percentage" | "fixed" | "percentage_plus_fixed";
  rate: number | null;
  /** null when the server did not send a fixed amount. */
  fixedAmount: number | null;
  /** false = no project rule yet ("Not configured", pending Super Admin setup). */
  isConfigured: boolean;
  calculationBasis: string;
  trigger: string;
  commissionUnit: string;
  ruleStatus: string;
  basePlotValue?: number | null;
  /** Server estimate; only kept for configured projects. */
  estimatedRupees?: number | null;
  updatedAt?: number;
  updatedBy?: string;
}

export interface CommissionMetrics {
  totalActiveProjects: number;
  configuredCount: number;
  unconfiguredCount: number;
  lastUpdatedAt?: number;
  lastUpdatedBy?: string;
}
