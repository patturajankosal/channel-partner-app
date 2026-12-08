/**
 * Convex public function catalog for the Channel Partner mobile app.
 *
 * Strictly scoped to partner-facing functions matching R:\channel-partner\lib\api\functions.ts
 * and verified against R:\manjusitedevelopment (origin/dev).
 * Admin/staff-only functions (e.g. getAllPartnersBasic, recordSiteVisitConducted, markLeadBooked)
 * are intentionally omitted.
 */
import { makeFunctionReference } from "convex/server";
import type {
  ActivationResult,
  ActivationStatus,
  ActivationTokenResult,
  ApplicationStatusResult,
  BankDetails,
  BatchDuplicateCheckResult,
  BusinessType,
  DocumentType,
  DuplicateCheckResult,
  Id,
  LeadTrackerResult,
  LoginResult,
  MmsProject,
  NotificationList,
  PartnerDocument,
  PartnerStatus,
  SessionUser,
  SubmitLeadResult,
} from "../types/api";

const query = <Args extends Record<string, unknown>, Result>(name: string) =>
  makeFunctionReference<"query", Args, Result>(name);
const action = <Args extends Record<string, unknown>, Result>(name: string) =>
  makeFunctionReference<"action", Args, Result>(name);
const mutation = <Args extends Record<string, unknown>, Result>(name: string) =>
  makeFunctionReference<"mutation", Args, Result>(name);

export type OtpFailure = {
  success: false;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;
};

export type OtpRequestResult =
  | OtpFailure
  | {
      success: true;
      requestId: string;
      companyName: string;
      contactPerson: string;
      maskedMobile: string;
      message: string;
      expiresAt: number;
      resendAfterSeconds: number;
      delivery: { sms: boolean; whatsapp: boolean };
    };

type Ok = { success: true; message?: string };
type PartnerRef = { channelPartnerId: Id<"channelPartners"> };

export const fn = {
  auth: {
    getSessionUser: query<{ token: string }, SessionUser | null>("cpAuth:getSessionUser"),
    unifiedLogin: mutation<{ identifier: string; password: string }, LoginResult>("cpAuth:unifiedLogin"),
    requestLoginOtp: mutation<
      { mobileNumber: string },
      {
        success: true;
        partnerId: Id<"channelPartners">;
        companyName: string;
        contactPerson: string;
        maskedMobile: string;
        message: string;
      }
    >("cpAuth:requestLoginOtp"),
    loginWithOtp: mutation<
      { mobileNumber: string; otp: string },
      {
        success: true;
        sessionToken: string;
        role: "channel_partner";
        userName: string;
        companyName: string;
        partnerId: Id<"channelPartners">;
        status: PartnerStatus;
        redirectUrl: string;
        message?: string;
      }
    >("cpAuth:loginWithOtp"),
    logoutSession: mutation<{ token: string }, unknown>("cpAuth:logoutSession"),
    verifyActivationToken: query<{ token: string }, ActivationTokenResult>("cpAuth:verifyActivationToken"),
    activateAccountAndSetPassword: mutation<{ token: string; password: string }, ActivationResult>(
      "cpAuth:activateAccountAndSetPassword",
    ),
    requestActivationOtp: action<{ mobileNumber: string; requestId: string }, OtpRequestResult>("cpActivationOtp:request"),
    /** Delivery, expiry, attempts and resend timing for the newest code on a number. */
    getActivationStatus: query<{ mobileNumber: string }, ActivationStatus>(
      "cpActivationOtp:getActivationStatus",
    ),
    /** requestId is optional: omitted, the newest code on the number (e.g. the one sent at registration) is checked. */
    verifyActivationOtp: mutation<
      { mobileNumber: string; requestId?: string; otp: string },
      OtpFailure | { success: true; valid: true; companyName: string; contactPerson: string }
    >("cpActivationOtp:verify"),
    activateAccountWithOtp: mutation<
      { mobileNumber: string; requestId?: string; otp: string; password: string },
      OtpFailure | ActivationResult
    >("cpActivationOtp:activate"),
  },

  partners: {
    register: mutation<
      {
        companyName?: string;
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
        origin?: string;
        portalUrl?: string;
        registrationType?: "referral" | "non_referral";
        referringEmployeeId?: string;
      },
      {
        success: true;
        channelPartnerId: Id<"channelPartners">;
        companyName: string;
        contactPerson: string;
        mobileNumber: string;
        emailId: string;
        status: PartnerStatus;
        message: string;
      }
    >("channelPartners:registerChannelPartner"),
    validateReferringEmployee: query<
      { employeeId: string },
      {
        valid: boolean;
        message?: string;
        employee?: {
          staffId: string;
          name: string;
          employeeId: string;
          designation: string;
          department: string;
          roleCategory: string;
        };
      }
    >("channelPartners:validateReferringEmployee"),
    checkApplicationStatus: query<{ identifier: string }, ApplicationStatusResult>(
      "channelPartners:checkApplicationStatus",
    ),
    updateBasicDetails: mutation<
      PartnerRef & {
        companyName: string;
        contactPerson: string;
        alternateContactNumber?: string;
        address: string;
        city: string;
        state: string;
        pincode: string;
      },
      { success: boolean; isRevision?: boolean; message?: string }
    >("channelPartners:updateBasicDetails"),
    /** Token-authenticated office address + map pin update. */
    updateAddressDetails: mutation<
      {
        token: string;
        channelPartnerId?: Id<"channelPartners">;
        address: string;
        city: string;
        state: string;
        pincode: string;
        lat?: number;
        lng?: number;
      },
      { success: boolean; isRevision?: boolean; message?: string }
    >("channelPartners:updateAddressDetails"),
    updateBusinessDetails: mutation<
      PartnerRef & {
        businessType?: BusinessType;
        yearsInBusiness?: number;
        numberOfSalesExecutives?: number;
        officeAddress?: string;
        gstNumber?: string;
        pan?: string;
        reraRegistration?: string;
        website?: string;
        existingRealEstateAssociations?: string;
      },
      { success: boolean; isRevision?: boolean; message?: string }
    >("channelPartners:updateBusinessDetails"),
    getBankDetails: query<PartnerRef, BankDetails | null>("channelPartners:getBankDetails"),
    updateBankDetails: mutation<
      PartnerRef & {
        accountHolderName: string;
        bankName: string;
        accountNumber: string;
        ifsc: string;
        branch: string;
      },
      { success: boolean; isRevision?: boolean; message?: string }
    >("channelPartners:updateBankDetails"),
    updateProfileImage: mutation<
      PartnerRef & { storageId?: string; fileUrl?: string },
      { success: boolean; profileImageUrl?: string }
    >("channelPartners:updateProfileImage"),
  },

  documents: {
    list: query<PartnerRef, PartnerDocument[]>("channelPartners:listDocuments"),
    generateUploadUrl: mutation<Record<string, never>, string>("channelPartners:generateUploadUrl"),
    upload: mutation<
      PartnerRef & {
        documentType: DocumentType;
        fileName: string;
        fileUrl?: string;
        storageId?: string;
        fileSize?: string;
      },
      { success: true; isRevision?: boolean }
    >("channelPartners:uploadDocument"),
    remove: mutation<{ documentId: Id<"channelPartnerDocuments"> }, unknown>("channelPartners:removeDocument"),
    cancelPendingRevision: mutation<{ documentId: Id<"channelPartnerDocuments"> }, unknown>(
      "channelPartners:cancelPendingDocumentRevision",
    ),
    submitForReview: mutation<PartnerRef, Ok>("channelPartners:submitDocumentsForReview"),
  },

  leads: {
    /** Token-authenticated lead list with live protection countdown, milestones, and stats. */
    listWithTracker: query<{ token: string; searchTerm?: string; stageFilter?: string }, LeadTrackerResult>(
      "cpLeads:listPartnerLeadsWithTracker",
    ),
    checkDuplicate: query<
      PartnerRef & { mobileNumber: string; preferredProjectId: string; alternateNumber?: string },
      DuplicateCheckResult
    >("cpLeads:checkLeadDuplicate"),
    /** Lead import preview: the same server rules as submit, for up to a batch of rows. */
    checkDuplicatesBatch: query<
      PartnerRef & { leads: { mobileNumber: string; preferredProjectId: string; alternateNumber?: string }[] },
      BatchDuplicateCheckResult[]
    >("cpLeads:checkLeadDuplicatesBatch"),
    submit: mutation<
      PartnerRef & {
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
        source?: string;
        executiveName?: string;
        remarks?: string;
        throwOnError?: boolean;
      },
      SubmitLeadResult
    >("cpLeads:submitLead"),
    update: mutation<
      PartnerRef & {
        leadId: Id<"channelPartnerLeads">;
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
      },
      { success: boolean; leadId?: Id<"channelPartnerLeads">; isDuplicate?: boolean; reason?: string; message: string }
    >("cpLeads:updatePartnerLead"),
  },

  notifications: {
    list: query<{ token: string; categoryFilter?: string; typeFilter?: string }, NotificationList>(
      "cpNotifications:listPartnerNotifications",
    ),
    markRead: mutation<{ token: string; notificationId: Id<"channelPartnerNotifications"> }, unknown>(
      "cpNotifications:markNotificationRead",
    ),
    markAllRead: mutation<{ token: string }, { count: number }>("cpNotifications:markAllNotificationsRead"),
  },

  settings: {
    get: query<Record<string, never>, Record<string, string>>("cpSettings:getSettings"),
    projectCommissionRules: query<Record<string, never>, Record<string, unknown>>("cpSettings:getProjectCommissionRules"),
  },

  catalog: {
    eligibleProjects: query<{ limit?: number }, MmsProject[]>("mbaCatalog:eligibleProjects"),
  },
} as const;
