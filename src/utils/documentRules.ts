import type { PartnerStatus } from "../types/api";

/**
 * Document upload and review rules shared by the Documents screen and its upload hook.
 *
 * They mirror what the MMS backend actually does (R:\manjusitedevelopment):
 * - POST /api/v1/airix/channel-partner/documents/secure (convex/mbaHttp.ts) accepts only
 *   PDF, JPEG and PNG, checked by file signature, up to 10 MB.
 * - channelPartners:uploadDocument stores a not-yet-approved partner's file as "pending";
 *   only channelPartners:submitDocumentsForReview moves the application to "under_review",
 *   which is what puts it in the MMS Partner Actions (CPM verification) queue.
 * - For an approved partner every upload goes straight to the MMS profile-change review
 *   queue (channelPartners:listPendingProfileChanges); a new copy of a verified document is
 *   held as a pending revision and the verified copy stays active.
 */

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Extensions the secure upload endpoint accepts (its signature check allows PDF, JPEG, PNG). */
const SECURE_DOCUMENT_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];
const SECURE_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png"];
/** The profile photo goes through Convex storage + updateProfileImage, which also takes WebP. */
const PROFILE_PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export interface DocumentFileInput {
  name: string;
  mimeType?: string | null;
  size?: number | null;
}

export type DocumentFileCheck =
  | { ok: true; mimeType: string; extension: string }
  | { ok: false; message: string };

function extensionOf(name: string): string {
  const parts = name.split(".");
  return parts.length > 1 ? (parts.pop() ?? "").trim().toLowerCase() : "";
}

/** Accepted formats, as shown to the partner in the file picker. */
export function acceptedFormatsLabel(docType: string, imageOnly: boolean): string {
  if (docType === "profile_image") return "JPG, PNG or WebP · up to 10 MB";
  return imageOnly ? "JPG or PNG · up to 10 MB" : "PDF, JPG or PNG · up to 10 MB";
}

/**
 * Validates a picked file before any network call. The MIME type sent to the server is
 * derived from the extension, because the secure endpoint rejects a file whose declared
 * type differs from its signature (pickers sometimes report "image/jpg" or nothing).
 */
export function checkDocumentFile(docType: string, imageOnly: boolean, file: DocumentFileInput): DocumentFileCheck {
  if (typeof file.size === "number" && file.size <= 0) {
    return { ok: false, message: "This file is empty. Please choose another file." };
  }
  if (typeof file.size === "number" && file.size > MAX_DOCUMENT_BYTES) {
    return { ok: false, message: "File is larger than 10 MB. Please choose a smaller file." };
  }
  const allowed =
    docType === "profile_image" ? PROFILE_PHOTO_EXTENSIONS : imageOnly ? SECURE_IMAGE_EXTENSIONS : SECURE_DOCUMENT_EXTENSIONS;
  const extension = extensionOf(file.name);
  if (!extension || !allowed.includes(extension)) {
    return {
      ok: false,
      message:
        docType === "profile_image"
          ? "Please choose a JPG, PNG or WebP image."
          : imageOnly
            ? "Please choose a JPG or PNG image."
            : "Unsupported format. Please upload a PDF, JPG or PNG file.",
    };
  }
  return { ok: true, extension, mimeType: MIME_BY_EXTENSION[extension] ?? file.mimeType ?? "application/octet-stream" };
}

/**
 * Whether a failed secure upload may be retried through the Convex storage fallback.
 * Only when the endpoint could not be reached or is unavailable: an authentication,
 * authorisation or validation answer is final, and retrying it through a path that does
 * not check the session would bypass that answer.
 */
export function canFallBackFromSecureUpload(result: { status?: number; error?: string }): boolean {
  if (result.status === undefined) return true; // network error or timeout
  if (result.status === 404) return true; // endpoint not deployed on this backend
  return result.status >= 500;
}

/** Partner-facing message for an error code returned by the secure upload endpoint. */
export function secureUploadErrorMessage(error: string | undefined, status?: number): string {
  const code = (error ?? "").trim();
  if (status === 401 || /UNAUTHORIZED|SESSION/.test(code)) return "Your session has expired. Please sign in again.";
  if (/ACCOUNT_SUSPENDED/.test(code)) return "Your Channel Partner account is on hold. Please contact the CPM desk.";
  if (/PARTNER_ID_MISMATCH/.test(code)) return "This upload does not belong to the signed-in account. Please sign in again.";
  if (/FILE_TOO_LARGE|REQUEST_TOO_LARGE/.test(code) || status === 413) {
    return "File is larger than 10 MB. Please choose a smaller file.";
  }
  if (/INVALID_FILE_TYPE/.test(code)) {
    return "This file isn't a valid PDF, JPG or PNG. Please choose another file.";
  }
  if (/FILE_REQUIRED/.test(code)) return "The file could not be read. Please choose it again.";
  if (/INVALID_DOCUMENT_TYPE/.test(code)) return "This document type can't be uploaded here.";
  return code || "Failed to upload document.";
}

export interface DocLike {
  documentType: string;
  status?: string;
  pendingFileName?: string;
}

export interface SubmitState {
  /** The submit action is offered at all (an approved partner with nothing new has nothing to submit). */
  visible: boolean;
  enabled: boolean;
  /** Short line shown beside the action. */
  caption: string;
  /** Caption is a warning (why the action is disabled). */
  blocked: boolean;
}

/** Documents still awaiting a decision: a first upload ("pending") or a new copy of an approved one. */
export function hasDocumentsAwaitingReview(docs: DocLike[] | undefined): boolean {
  return Boolean(docs?.some((d) => d.status === "pending" || Boolean(d.pendingFileName)));
}

/**
 * The "Submit for review" action, following channelPartners:submitDocumentsForReview and the
 * web portal's SubmitPanel:
 * - an approved partner's uploads are already with the CPM, so there is nothing to submit;
 * - an application already under review reads its documents live, so new uploads join it;
 * - a not-yet-approved partner submits once every required document is uploaded; with no
 *   required documents the backend also accepts a submission with nothing uploaded;
 * - a submission that would change nothing (every upload already decided) is disabled.
 */
export function documentSubmitState(input: {
  partnerStatus: PartnerStatus | undefined;
  totalUploaded: number;
  missingRequiredCount: number;
  isNoDocsMandatory: boolean;
  hasAwaitingReview: boolean;
}): SubmitState {
  const { partnerStatus, totalUploaded, missingRequiredCount, isNoDocsMandatory, hasAwaitingReview } = input;

  if (partnerStatus === "approved") {
    return {
      visible: false,
      enabled: false,
      blocked: false,
      caption: hasAwaitingReview
        ? "Your new uploads are already with your CPM for review."
        : "All documents are verified. Nothing to submit.",
    };
  }
  if (partnerStatus === "under_review") {
    // getPartnerActionQueue reads the partner's documents live, so a new upload is already part of
    // the application the reviewers are looking at; submitting again would change nothing.
    return {
      visible: false,
      enabled: false,
      blocked: false,
      caption: "Your application is under review. New uploads are added to it automatically.",
    };
  }
  if (partnerStatus === "rejected" || partnerStatus === "suspended" || partnerStatus === "deactivated") {
    return {
      visible: true,
      enabled: false,
      blocked: true,
      caption: "Your account can't submit documents. Please contact the CPM desk.",
    };
  }
  if (missingRequiredCount > 0) {
    return {
      visible: true,
      enabled: false,
      blocked: true,
      caption: `Upload ${missingRequiredCount} more required document${missingRequiredCount === 1 ? "" : "s"} to submit.`,
    };
  }
  if (totalUploaded === 0) {
    return isNoDocsMandatory
      ? {
          visible: true,
          enabled: true,
          blocked: false,
          caption: "Documents are optional. You can submit without uploading any.",
        }
      : { visible: true, enabled: false, blocked: true, caption: "Upload at least one document to submit." };
  }
  if (!hasAwaitingReview) {
    return {
      visible: true,
      enabled: false,
      blocked: true,
      caption: "Nothing new to submit. Upload a document or a new copy first.",
    };
  }
  return {
    visible: true,
    enabled: true,
    blocked: false,
    caption: `${totalUploaded} document${totalUploaded === 1 ? "" : "s"} ready. Your CPM is notified when you submit.`,
  };
}

/** What happens next to an uploaded file that is still awaiting a decision, by partner status. */
export function awaitingReviewExplanation(partnerStatus: PartnerStatus | undefined): string {
  if (partnerStatus === "approved") return "Sent to your CPM for review.";
  if (partnerStatus === "under_review") return "Added to your application under review.";
  return "Uploaded. Your CPM checks it after you submit documents for review.";
}

/** Toast after a successful upload, matching where the file actually went. */
export function uploadSuccessMessage(fileName: string, isRevision: boolean, partnerStatus: PartnerStatus | undefined): string {
  if (isRevision) return `New copy of ${fileName} sent for CPM review. Your approved copy stays active.`;
  if (partnerStatus === "approved") return `${fileName} uploaded and sent to your CPM for review.`;
  if (partnerStatus === "under_review") return `${fileName} uploaded and added to your application under review.`;
  return `${fileName} uploaded. Submit for review when your documents are ready.`;
}

/**
 * File name for a camera / gallery asset. The picker may re-encode the image (for example a
 * HEIC photo saved as JPEG) while keeping the original file name, so the extension of the file
 * actually returned (its URI) wins over the original name's.
 */
export function pickedImageName(fileName: string | null | undefined, uri: string, fallbackBase: string): string {
  const uriExt = extensionOf(uri.split(/[?#]/)[0].split("/").pop() ?? "");
  const original = (fileName ?? "").trim();
  const base = original ? (original.includes(".") ? original.slice(0, original.lastIndexOf(".")) : original) : fallbackBase;
  const ext = uriExt || extensionOf(original) || "jpg";
  return `${base || fallbackBase}.${ext}`;
}
