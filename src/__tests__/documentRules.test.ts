import { describe, expect, it } from "vitest";
import {
  awaitingReviewExplanation,
  canFallBackFromSecureUpload,
  checkDocumentFile,
  documentSubmitState,
  hasDocumentsAwaitingReview,
  pickedImageName,
  secureUploadErrorMessage,
  uploadSuccessMessage,
} from "../utils/documentRules";

describe("checkDocumentFile (matches the secure endpoint's PDF / JPEG / PNG signature check)", () => {
  it("accepts PDF, JPG and PNG statutory documents and derives the MIME type from the extension", () => {
    expect(checkDocumentFile("pan_card", false, { name: "pan.PDF", mimeType: "application/octet-stream", size: 1000 })).toEqual({
      ok: true,
      extension: "pdf",
      mimeType: "application/pdf",
    });
    // A picker reporting "image/jpg" would fail the server's declared-type == signature check.
    expect(checkDocumentFile("pan_card", false, { name: "pan.jpg", mimeType: "image/jpg", size: 1000 })).toMatchObject({
      ok: true,
      mimeType: "image/jpeg",
    });
    expect(checkDocumentFile("selfie", true, { name: "me.png", size: 1000 })).toMatchObject({ ok: true, mimeType: "image/png" });
  });

  it("rejects WebP / DOC / HEIC for documents the secure endpoint would refuse", () => {
    expect(checkDocumentFile("selfie", true, { name: "me.webp", size: 1000 }).ok).toBe(false);
    expect(checkDocumentFile("business_card", true, { name: "card.pdf", size: 1000 }).ok).toBe(false);
    expect(checkDocumentFile("pan_card", false, { name: "pan.docx", size: 1000 }).ok).toBe(false);
    expect(checkDocumentFile("pan_card", false, { name: "pan.heic", size: 1000 }).ok).toBe(false);
    expect(checkDocumentFile("pan_card", false, { name: "noextension", size: 1000 }).ok).toBe(false);
  });

  it("still accepts WebP for the profile photo, which is stored through updateProfileImage", () => {
    expect(checkDocumentFile("profile_image", true, { name: "me.webp", size: 1000 })).toMatchObject({ ok: true, mimeType: "image/webp" });
    expect(checkDocumentFile("profile_image", true, { name: "me.pdf", size: 1000 }).ok).toBe(false);
  });

  it("enforces the 10 MB limit and rejects empty files", () => {
    expect(checkDocumentFile("pan_card", false, { name: "a.pdf", size: 10 * 1024 * 1024 }).ok).toBe(true);
    expect(checkDocumentFile("pan_card", false, { name: "a.pdf", size: 10 * 1024 * 1024 + 1 })).toMatchObject({ ok: false });
    expect(checkDocumentFile("pan_card", false, { name: "a.pdf", size: 0 })).toMatchObject({ ok: false });
    // Unknown size is left to the server's own limit.
    expect(checkDocumentFile("pan_card", false, { name: "a.pdf", size: null }).ok).toBe(true);
  });
});

describe("secure upload fallback", () => {
  it("never retries a session, ownership or validation answer through the token-less path", () => {
    for (const status of [400, 401, 403, 409, 413]) {
      expect(canFallBackFromSecureUpload({ status, error: "X" })).toBe(false);
    }
  });
  it("retries only when the endpoint is unreachable, missing or unavailable", () => {
    expect(canFallBackFromSecureUpload({ error: "Unable to reach server." })).toBe(true);
    expect(canFallBackFromSecureUpload({ status: 404, error: "Not found" })).toBe(true);
    expect(canFallBackFromSecureUpload({ status: 503, error: "MBA_SERVICE_UNAVAILABLE" })).toBe(true);
  });
  it("turns endpoint codes into partner-facing messages", () => {
    expect(secureUploadErrorMessage("UNAUTHORIZED", 401)).toMatch(/session has expired/);
    expect(secureUploadErrorMessage("INVALID_FILE_TYPE", 400)).toMatch(/PDF, JPG or PNG/);
    expect(secureUploadErrorMessage("FILE_TOO_LARGE", 413)).toMatch(/10 MB/);
    expect(secureUploadErrorMessage("PARTNER_ID_MISMATCH", 403)).toMatch(/signed-in account/);
    expect(secureUploadErrorMessage("ACCOUNT_SUSPENDED", 403)).toMatch(/on hold/);
  });
});

describe("documentSubmitState (submitDocumentsForReview + web SubmitPanel rules)", () => {
  const base = { totalUploaded: 2, missingRequiredCount: 0, isNoDocsMandatory: false, hasAwaitingReview: true };

  it("blocks a not-yet-approved partner until every required document is uploaded", () => {
    const s = documentSubmitState({ ...base, partnerStatus: "documents_pending", missingRequiredCount: 1 });
    expect(s).toMatchObject({ visible: true, enabled: false, blocked: true });
    expect(s.caption).toMatch(/1 more required document to submit/);
  });

  it("allows submitting with required documents uploaded and awaiting review", () => {
    expect(documentSubmitState({ ...base, partnerStatus: "documents_pending" })).toMatchObject({ visible: true, enabled: true });
    expect(documentSubmitState({ ...base, partnerStatus: "activated" })).toMatchObject({ enabled: true });
  });

  it("allows an empty submission only when no documents are mandatory (backend approves it outright)", () => {
    expect(
      documentSubmitState({ ...base, partnerStatus: "documents_pending", totalUploaded: 0, isNoDocsMandatory: true, hasAwaitingReview: false }),
    ).toMatchObject({ enabled: true });
    expect(
      documentSubmitState({ ...base, partnerStatus: "documents_pending", totalUploaded: 0, hasAwaitingReview: false }),
    ).toMatchObject({ enabled: false, blocked: true });
  });

  it("disables a submission that would change nothing", () => {
    expect(documentSubmitState({ ...base, partnerStatus: "documents_pending", hasAwaitingReview: false })).toMatchObject({
      enabled: false,
      blocked: true,
    });
  });

  it("offers no submit to an approved partner: uploads already reach the CPM change-review queue", () => {
    const withNew = documentSubmitState({ ...base, partnerStatus: "approved" });
    expect(withNew).toMatchObject({ visible: false, enabled: false });
    expect(withNew.caption).toMatch(/already with your CPM/);
    expect(documentSubmitState({ ...base, partnerStatus: "approved", hasAwaitingReview: false }).caption).toMatch(/verified/);
  });

  it("offers no submit while the application is under review: new uploads join it", () => {
    expect(documentSubmitState({ ...base, partnerStatus: "under_review" })).toMatchObject({ visible: false, enabled: false });
  });

  it("never enables submission for rejected, suspended or deactivated accounts", () => {
    for (const partnerStatus of ["rejected", "suspended", "deactivated"] as const) {
      expect(documentSubmitState({ ...base, partnerStatus })).toMatchObject({ enabled: false, blocked: true });
    }
  });
});

describe("document review wording follows where the upload went", () => {
  it("detects first uploads and revisions awaiting a decision", () => {
    expect(hasDocumentsAwaitingReview([{ documentType: "pan_card", status: "verified" }])).toBe(false);
    expect(hasDocumentsAwaitingReview([{ documentType: "pan_card", status: "pending" }])).toBe(true);
    expect(hasDocumentsAwaitingReview([{ documentType: "pan_card", status: "verified", pendingFileName: "new.pdf" }])).toBe(true);
    expect(hasDocumentsAwaitingReview(undefined)).toBe(false);
  });

  it("explains the next step by partner status", () => {
    expect(awaitingReviewExplanation("documents_pending")).toMatch(/after you submit/);
    expect(awaitingReviewExplanation("approved")).toMatch(/Sent to your CPM/);
    expect(awaitingReviewExplanation("under_review")).toMatch(/application under review/);
  });

  it("does not tell a pre-approval partner the file is already with the CPM", () => {
    expect(uploadSuccessMessage("pan.pdf", false, "documents_pending")).toMatch(/Submit for review/);
    expect(uploadSuccessMessage("pan.pdf", false, "approved")).toMatch(/sent to your CPM/);
    expect(uploadSuccessMessage("pan.pdf", true, "approved")).toMatch(/approved copy stays active/);
  });
});

describe("pickedImageName", () => {
  it("uses the extension of the file actually returned by the picker", () => {
    expect(pickedImageName("IMG_0001.HEIC", "file:///cache/ImagePicker/abc.jpg", "selfie_1")).toBe("IMG_0001.jpg");
    expect(pickedImageName(null, "file:///cache/x.png?x=1", "selfie_1")).toBe("selfie_1.png");
    expect(pickedImageName("photo", "content://media/external/images/123", "selfie_1")).toBe("photo.jpg");
    expect(pickedImageName("scan.pdf", "content://provider/doc", "pan")).toBe("scan.pdf");
  });
});
