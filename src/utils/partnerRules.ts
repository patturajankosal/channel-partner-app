import type { LeadAccessDecision, PartnerStatus } from "../types/api";

/**
 * Who may submit NEW leads. The backend decides (cpLeads:submitLead, via
 * convex/lib/cpLeadAccess.ts) and sends its decision with the session
 * (cpAuth:getSessionUser → leadAccess). This copy of the rule is used only when
 * the backend does not send that decision yet, and mirrors it exactly:
 *   - approved partners can submit;
 *   - activated / documents_pending / under_review partners can submit when the
 *     global setting makes no documents mandatory, or when MMS switched on the
 *     per-agency exception "Allow lead submissions while documents are pending";
 *   - registered, activation_pending, rejected, suspended and deactivated never can.
 * The backend still enforces its own checks; this only drives UI gating.
 *
 * Lead permission and document status are two separate things here, as on the server:
 * the exception lets a partner add leads, it never approves their documents or account.
 * The web portal keeps the same rules and wording in lib/lead-access-rules.ts.
 */
export function canPartnerSubmitLeads(
  status: PartnerStatus | undefined,
  isNoDocsMandatory: boolean,
  documentsPendingException = false,
): boolean {
  if (status === "approved") return true;
  return isDocumentsInProgress(status) && (isNoDocsMandatory || documentsPendingException);
}

const isDocumentsInProgress = (status: PartnerStatus | undefined) =>
  status === "documents_pending" || status === "under_review" || status === "activated";

/** The server's reason codes (convex/lib/cpLeadAccess.ts LeadAccessCode). */
export type LeadAccessCode = "DOCUMENTS_PENDING" | "ACCOUNT_REJECTED" | "ACCOUNT_ON_HOLD" | "ACCOUNT_NOT_ACTIVATED";

export type LeadAccessView = {
  canSubmitLeads: boolean;
  /** True when access comes only from the per-agency exception (documents still pending). */
  viaException: boolean;
  /** Why adding leads is blocked, as the server put it; null when it is allowed. */
  blockedCode: LeadAccessCode | null;
  /** Why "Submit lead" is disabled; null when it is enabled. */
  blockedReason: string | null;
};

type PartnerForAccess = { status?: PartnerStatus; correctionRequestNote?: string | null } | null | undefined;

/** The server's decision when present, else the mirrored rule. */
export function resolveLeadAccess(input: {
  serverDecision: LeadAccessDecision | null | undefined;
  status: PartnerStatus | undefined;
  isNoDocsMandatory: boolean;
  documentsPendingException: boolean | undefined;
  correctionRequestNote?: string | null;
}): LeadAccessView {
  const { serverDecision, status } = input;
  const stage = documentStage({ status, correctionRequestNote: input.correctionRequestNote }, input.isNoDocsMandatory);
  const blocked = (code: LeadAccessCode): LeadAccessView => ({
    canSubmitLeads: false,
    viaException: false,
    blockedCode: code,
    blockedReason: leadBlockedNotice(code, status, stage).message,
  });
  if (serverDecision) {
    return serverDecision.allowed
      ? { canSubmitLeads: true, viaException: serverDecision.via === "agency_exception", blockedCode: null, blockedReason: null }
      : blocked(toAccessCode(serverDecision.code, status));
  }
  const exception = input.documentsPendingException === true;
  const allowed = canPartnerSubmitLeads(status, input.isNoDocsMandatory, exception);
  if (!allowed) return blocked(codeForStatus(status));
  return {
    canSubmitLeads: true,
    viaException: status !== "approved" && !input.isNoDocsMandatory && exception,
    blockedCode: null,
    blockedReason: null,
  };
}

function toAccessCode(code: string, status: PartnerStatus | undefined): LeadAccessCode {
  return code === "DOCUMENTS_PENDING" || code === "ACCOUNT_REJECTED" || code === "ACCOUNT_ON_HOLD" || code === "ACCOUNT_NOT_ACTIVATED"
    ? code
    : codeForStatus(status);
}

/** The code the server would give for a blocked status (used without a server decision). */
function codeForStatus(status: PartnerStatus | undefined): LeadAccessCode {
  if (isDocumentsInProgress(status)) return "DOCUMENTS_PENDING";
  if (status === "rejected") return "ACCOUNT_REJECTED";
  if (status === "suspended" || status === "deactivated") return "ACCOUNT_ON_HOLD";
  return "ACCOUNT_NOT_ACTIVATED";
}

// ---------------------------------------------------------------------------------------
// Document status, shown apart from lead permission.

export type DocumentStage = "approved" | "optional" | "pending" | "under_review" | "corrections_needed" | "none";

/** Where the partner's documents are. "none" for accounts outside the document stage. */
export function documentStage(partner: PartnerForAccess, documentsOptional = false): DocumentStage {
  const status = partner?.status;
  if (status === "approved") return "approved";
  if (status === "under_review") return "under_review";
  if (status === "activated" || status === "documents_pending") {
    if (partner?.correctionRequestNote?.trim()) return "corrections_needed";
    return documentsOptional ? "optional" : "pending";
  }
  return "none";
}

export type StatusTone = "green" | "amber" | "blue" | "red" | "gray";

export const DOCUMENT_STAGE_LABEL: Record<DocumentStage, string> = {
  approved: "Approved",
  optional: "Optional",
  pending: "Pending",
  under_review: "Under review",
  corrections_needed: "Corrections needed",
  none: "Not started",
};

export const DOCUMENT_STAGE_TONE: Record<DocumentStage, StatusTone> = {
  approved: "green",
  optional: "gray",
  pending: "amber",
  under_review: "blue",
  corrections_needed: "red",
  none: "gray",
};

/** "Lead submissions: …" — never says "Approved" for access that comes from the exception. */
export function leadPermissionStatus(view: LeadAccessView): { label: string; tone: StatusTone } {
  if (view.canSubmitLeads) {
    return view.viaException ? { label: "Allowed by CPM exception", tone: "green" } : { label: "Allowed", tone: "green" };
  }
  if (view.blockedCode === "DOCUMENTS_PENDING" || view.blockedCode === "ACCOUNT_NOT_ACTIVATED") {
    return { label: "Not allowed yet", tone: "amber" };
  }
  return { label: "Blocked", tone: "red" };
}

// ---------------------------------------------------------------------------------------
// Messages.

export const EXCEPTION_TITLE = "You can add and import leads now";
export const EXCEPTION_ALLOWED_MESSAGE =
  "You can add and import leads now. CPM has temporarily allowed lead submissions while your documents are pending.";
export const EXCEPTION_DOCUMENTS_MESSAGE =
  "Please upload and submit your required documents as soon as possible. Your documents are not yet approved.";

export type DocumentsAction = { label: string; kind: "upload" | "view" };

/** The notice for leads allowed by the CPM exception: what is allowed, and what is still owed. */
export function exceptionNotice(stage: DocumentStage): {
  title: string;
  allowed: string;
  documents: string;
  action: DocumentsAction;
} {
  const base = { title: EXCEPTION_TITLE, allowed: EXCEPTION_ALLOWED_MESSAGE };
  if (stage === "corrections_needed") {
    return {
      ...base,
      documents:
        "Your CPM asked for corrections to your documents. Please fix and resubmit them as soon as possible. Your documents are not yet approved.",
      action: { label: "Fix documents", kind: "upload" },
    };
  }
  if (stage === "under_review") {
    return {
      ...base,
      documents:
        "Your documents are under review and not yet approved. Check Documents in case your CPM asks for changes.",
      action: { label: "View documents", kind: "view" },
    };
  }
  return { ...base, documents: EXCEPTION_DOCUMENTS_MESSAGE, action: { label: "Upload documents", kind: "upload" } };
}

/** Why the partner cannot add leads, and what they can do about it. */
export function leadBlockedNotice(
  code: LeadAccessCode,
  status: PartnerStatus | undefined,
  stage: DocumentStage,
): { title: string; message: string; action: DocumentsAction | null } {
  switch (code) {
    case "DOCUMENTS_PENDING":
      if (stage === "under_review") {
        return {
          title: "You can add leads after document approval",
          message: "Your documents are under review. You can add and import leads once they are approved.",
          action: { label: "View documents", kind: "view" },
        };
      }
      if (stage === "corrections_needed") {
        return {
          title: "You can add leads after document approval",
          message: "Your CPM asked for corrections. Fix and resubmit your documents; you can add leads once they are approved.",
          action: { label: "Fix documents", kind: "upload" },
        };
      }
      return {
        title: "You can add leads after document approval",
        message: "Upload and submit your required documents. You can add and import leads once they are approved.",
        action: { label: "Upload documents", kind: "upload" },
      };
    case "ACCOUNT_REJECTED":
      return {
        title: "Lead submissions are blocked",
        message: "Your application was not approved, so leads can't be added. Contact the CPM desk if you have questions.",
        action: null,
      };
    case "ACCOUNT_ON_HOLD":
      return {
        title: "Lead submissions are blocked",
        message:
          status === "deactivated"
            ? "Your account is deactivated, so leads can't be added. Contact your CPM."
            : "Your account is on hold, so leads can't be added. Contact your CPM.",
        action: null,
      };
    default:
      return {
        title: "Lead submissions are not open yet",
        message:
          status === "activation_pending"
            ? "Activate your account with the link sent to your email to start adding leads."
            : "Your registration is being reviewed. You can add leads after your account is activated and approved.",
        action: null,
      };
  }
}

/** Plain reason shown next to a disabled "Submit lead" action (no server decision at hand). */
export function submitBlockedReason(status: PartnerStatus | undefined): string {
  return leadBlockedNotice(codeForStatus(status), status, documentStage({ status })).message;
}

const ACCESS_REJECTION =
  /Only Approved partners can submit leads|account has been rejected|activate your Channel Partner account|ACCOUNT_NOT_APPROVED|PARTNER_NOT_ELIGIBLE|PARTNER_NOT_ACTIVE|ACCOUNT_SUSPENDED/i;

/**
 * A submit or import refused because the partner may no longer add leads (the CPM switched
 * the exception off, or the account status changed after the screen loaded). Null for any
 * other error. The server's own words are kept so the partner can quote them to the CPM.
 */
export function leadAccessRejection(raw: string): { title: string; message: string; serverMessage: string } | null {
  if (!ACCESS_REJECTION.test(raw)) return null;
  const serverMessage = raw
    .replace(/^.*?(Uncaught Error: |Server Error\s*)/i, "")
    .replace(/\s+at [\s\S]*$/, "")
    .replace(/^Error:\s*/i, "")
    .trim();
  return {
    title: "Lead submissions are no longer allowed",
    message:
      "This lead was not saved because your account can't add leads right now. Your CPM may have switched off lead submissions while your documents are pending, or your account status changed.",
    serverMessage,
  };
}
