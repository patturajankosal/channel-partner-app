import { describe, expect, it } from "vitest";
import type { LeadAccessDecision, PartnerStatus } from "../types/api";
import { NOT_SENT_AFTER_REVOKE, submitOutcome } from "../utils/leadImport/rows";
import {
  DOCUMENT_STAGE_LABEL,
  EXCEPTION_ALLOWED_MESSAGE,
  EXCEPTION_DOCUMENTS_MESSAGE,
  documentStage,
  exceptionNotice,
  leadAccessRejection,
  leadBlockedNotice,
  leadPermissionStatus,
  resolveLeadAccess,
} from "../utils/partnerRules";

/** What a partner sees, given the server's session decision (cpAuth:getSessionUser → leadAccess). */
function view(
  status: PartnerStatus,
  serverDecision: LeadAccessDecision | undefined,
  extra: { correctionRequestNote?: string; optional?: boolean } = {},
) {
  const access = resolveLeadAccess({
    serverDecision,
    status,
    isNoDocsMandatory: extra.optional ?? false,
    documentsPendingException: undefined,
    correctionRequestNote: extra.correctionRequestNote,
  });
  const documents = documentStage({ status, correctionRequestNote: extra.correctionRequestNote }, extra.optional);
  return { access, documents, leads: leadPermissionStatus(access), docsLabel: DOCUMENT_STAGE_LABEL[documents] };
}

const EXCEPTION: LeadAccessDecision = { allowed: true, via: "agency_exception" };
const pendingDocs = (status: string): LeadAccessDecision => ({
  allowed: false,
  code: "DOCUMENTS_PENDING",
  message: `Your Channel Partner account is currently '${status}'. Only Approved partners can submit leads.`,
});

describe("lead permission and document status are shown separately", () => {
  it("approved: leads allowed, documents approved, no exception notice", () => {
    const v = view("approved", { allowed: true, via: "approved" });
    expect(v.access).toMatchObject({ canSubmitLeads: true, viaException: false });
    expect(v.leads.label).toBe("Allowed");
    expect(v.docsLabel).toBe("Approved");
  });

  it("exception ON, documents pending: allowed by CPM exception, documents still Pending (never Approved)", () => {
    const v = view("documents_pending", EXCEPTION);
    expect(v.access).toMatchObject({ canSubmitLeads: true, viaException: true, blockedCode: null });
    expect(v.leads).toEqual({ label: "Allowed by CPM exception", tone: "green" });
    expect(v.docsLabel).toBe("Pending");
    const notice = exceptionNotice(v.documents);
    expect(notice.allowed).toBe(
      "You can add and import leads now. CPM has temporarily allowed lead submissions while your documents are pending.",
    );
    expect(notice.documents).toBe(
      "Please upload and submit your required documents as soon as possible. Your documents are not yet approved.",
    );
    expect(notice.action).toEqual({ label: "Upload documents", kind: "upload" });
    expect(JSON.stringify(notice)).not.toMatch(/locked|activate lead protection/i);
  });

  it("exception ON, under review: allowed, documents Under review, not approved", () => {
    const v = view("under_review", EXCEPTION);
    expect(v.leads.label).toBe("Allowed by CPM exception");
    expect(v.docsLabel).toBe("Under review");
    const notice = exceptionNotice(v.documents);
    expect(notice.allowed).toBe(EXCEPTION_ALLOWED_MESSAGE);
    expect(notice.documents).toMatch(/under review and not yet approved/);
  });

  it("exception ON, corrections requested: documents show Corrections needed", () => {
    const v = view("documents_pending", EXCEPTION, { correctionRequestNote: "PAN copy is blurred" });
    expect(v.docsLabel).toBe("Corrections needed");
    expect(exceptionNotice(v.documents)).toMatchObject({ action: { label: "Fix documents" } });
  });

  it("exception OFF: the existing document gate, with the documents action", () => {
    const v = view("documents_pending", pendingDocs("documents_pending"));
    expect(v.access).toMatchObject({ canSubmitLeads: false, viaException: false, blockedCode: "DOCUMENTS_PENDING" });
    expect(v.leads.label).toBe("Not allowed yet");
    expect(v.docsLabel).toBe("Pending");
    expect(leadBlockedNotice("DOCUMENTS_PENDING", "documents_pending", v.documents)).toMatchObject({
      action: { label: "Upload documents" },
    });
    const review = view("under_review", pendingDocs("under_review"));
    expect(review.access.blockedReason).toBe(
      "Your documents are under review. You can add and import leads once they are approved.",
    );
  });

  it("revoked: a session that turns from exception to blocked disables leads at once", () => {
    const before = view("documents_pending", EXCEPTION);
    const after = view("documents_pending", pendingDocs("documents_pending"));
    expect(before.access.canSubmitLeads).toBe(true);
    expect(after.access.canSubmitLeads).toBe(false);
    expect(after.access.viaException).toBe(false);
  });

  it("inactive accounts are blocked with their own reason, never the documents action", () => {
    const cases: Array<[PartnerStatus, string, RegExp]> = [
      ["rejected", "ACCOUNT_REJECTED", /not approved/],
      ["suspended", "ACCOUNT_ON_HOLD", /on hold/],
      ["deactivated", "ACCOUNT_ON_HOLD", /deactivated/],
      ["activation_pending", "ACCOUNT_NOT_ACTIVATED", /Activate your account/],
    ];
    for (const [status, code, reason] of cases) {
      const v = view(status, { allowed: false, code, message: "server" });
      expect(v.access).toMatchObject({ canSubmitLeads: false, viaException: false, blockedCode: code });
      expect(v.access.blockedReason).toMatch(reason);
      expect(leadBlockedNotice(v.access.blockedCode!, status, v.documents).action).toBeNull();
      expect(v.leads.label).not.toMatch(/Allowed/);
    }
    // An old flag on a suspended account changes nothing: the server says no, and so does the app.
    expect(
      resolveLeadAccess({ serverDecision: undefined, status: "suspended", isNoDocsMandatory: false, documentsPendingException: true })
        .canSubmitLeads,
    ).toBe(false);
  });

  it("documents optional by policy: allowed normally, documents Optional", () => {
    const v = view("documents_pending", { allowed: true, via: "documents_optional" }, { optional: true });
    expect(v.access.viaException).toBe(false);
    expect(v.leads.label).toBe("Allowed");
    expect(v.docsLabel).toBe("Optional");
  });

  it("exact wording asked for in the exception state", () => {
    expect(EXCEPTION_DOCUMENTS_MESSAGE).toBe(
      "Please upload and submit your required documents as soon as possible. Your documents are not yet approved.",
    );
  });
});

describe("a submission refused because permission changed", () => {
  const serverText =
    "Uncaught Error: Your Channel Partner account is currently 'documents_pending'. Only Approved partners can submit leads.";

  it("recognises the server's refusal and keeps its words", () => {
    expect(leadAccessRejection(serverText)).toEqual({
      title: "Lead submissions are no longer allowed",
      message: expect.stringMatching(/not saved/),
      serverMessage: "Your Channel Partner account is currently 'documents_pending'. Only Approved partners can submit leads.",
    });
    expect(leadAccessRejection("Your Channel Partner account has been rejected. Reason: \"x\"")).not.toBeNull();
    expect(leadAccessRejection("LEAD_DUPLICATE_BLOCKED: already registered")).toBeNull();
    expect(leadAccessRejection("Network request failed")).toBeNull();
  });

  it("an import row refused this way stops the import; later rows are marked not sent", () => {
    const outcome = submitOutcome(undefined, new Error(serverText));
    expect(outcome).toMatchObject({ result: "failed", accessRevoked: true });
    expect(outcome.resultMessage).toMatch(/no longer allowed/);
    expect(NOT_SENT_AFTER_REVOKE.resultMessage).toMatch(/^Not sent/);
    expect(submitOutcome(undefined, new Error("LEAD_DUPLICATE_BLOCKED: x")).accessRevoked).toBeUndefined();
  });
});
