import { describe, expect, it } from "vitest";
import type { PartnerStatus } from "../types/api";
import { canPartnerSubmitLeads, resolveLeadAccess } from "../utils/partnerRules";

describe("lead submission gating (same rule as the web portal and convex/lib/cpLeadAccess.ts)", () => {
  it("always allows approved partners", () => {
    expect(canPartnerSubmitLeads("approved", false)).toBe(true);
    expect(canPartnerSubmitLeads("approved", true)).toBe(true);
  });
  it("allows pre-approval partners only when documents are not mandatory", () => {
    for (const s of ["activated", "documents_pending", "under_review"] as const) {
      expect(canPartnerSubmitLeads(s, true)).toBe(true);
      expect(canPartnerSubmitLeads(s, false)).toBe(false);
    }
  });
  it("never allows rejected, suspended, deactivated or unknown", () => {
    for (const s of ["rejected", "suspended", "deactivated", "registered", undefined] as const) {
      expect(canPartnerSubmitLeads(s, true)).toBe(false);
    }
  });
});

describe("per-agency exception: leads while documents are pending", () => {
  // Same table as convex/cpLeadAccessException.test.ts ("8. one decision for every client").
  const table: Array<[PartnerStatus, boolean, boolean, boolean]> = [
    ["approved", false, false, true],
    ["documents_pending", false, false, false],
    ["documents_pending", true, false, true],
    ["under_review", true, false, true],
    ["activated", true, false, true],
    ["documents_pending", false, true, true],
    ["registered", true, false, false],
    ["activation_pending", true, false, false],
    ["rejected", true, false, false],
    ["suspended", true, false, false],
    ["deactivated", true, false, false],
  ];
  it.each(table)("%s, exception %s, documents optional %s → %s", (status, exception, optional, expected) => {
    expect(canPartnerSubmitLeads(status, optional, exception)).toBe(expected);
    expect(
      resolveLeadAccess({ serverDecision: null, status, isNoDocsMandatory: optional, documentsPendingException: exception })
        .canSubmitLeads,
    ).toBe(expected);
  });

  it("marks access that comes only from the exception, so the app keeps asking for documents", () => {
    const view = resolveLeadAccess({
      serverDecision: null,
      status: "documents_pending",
      isNoDocsMandatory: false,
      documentsPendingException: true,
    });
    expect(view).toEqual({ canSubmitLeads: true, viaException: true, blockedCode: null, blockedReason: null });
    expect(
      resolveLeadAccess({ serverDecision: null, status: "approved", isNoDocsMandatory: false, documentsPendingException: true })
        .viaException,
    ).toBe(false);
  });

  it("follows the server's decision over the local copy of the rule", () => {
    // Revoked in MMS: the session already says no, even if a stale partner record still had the flag.
    expect(
      resolveLeadAccess({
        serverDecision: { allowed: false, code: "DOCUMENTS_PENDING", message: "x" },
        status: "documents_pending",
        isNoDocsMandatory: false,
        documentsPendingException: true,
      }),
    ).toMatchObject({
      canSubmitLeads: false,
      blockedCode: "DOCUMENTS_PENDING",
      blockedReason: expect.stringMatching(/Upload and submit your required documents/),
    });
    expect(
      resolveLeadAccess({
        serverDecision: { allowed: true, via: "agency_exception" },
        status: "under_review",
        isNoDocsMandatory: false,
        documentsPendingException: undefined,
      }),
    ).toEqual({ canSubmitLeads: true, viaException: true, blockedCode: null, blockedReason: null });
  });

  it("an older backend without the field keeps the previous behaviour (exception OFF)", () => {
    expect(
      resolveLeadAccess({ serverDecision: undefined, status: "documents_pending", isNoDocsMandatory: false, documentsPendingException: undefined })
        .canSubmitLeads,
    ).toBe(false);
  });
});
