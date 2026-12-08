import { describe, expect, it } from "vitest";
import {
  calculateEstimatedCommission,
  computeProtectionProgress,
  evaluateDuplicateDecision,
} from "../utils/leadRules";

describe("duplicate lead handling & protection/commission helpers", () => {
  it("allows NEW_LEAD / eligible check results", () => {
    const decision = evaluateDuplicateDecision({
      isDuplicate: false,
      status: "valid",
      category: "NEW_LEAD",
      eligible: true,
    });

    expect(decision.blocked).toBe(false);
    expect(decision.category).toBe("NEW_LEAD");
    expect(decision.message).toBeNull();
  });

  it("blocks PROTECTED_LEAD_COLLISION and surfaces authoritative backend reason", () => {
    const decision = evaluateDuplicateDecision({
      isDuplicate: true,
      status: "duplicate",
      category: "PROTECTED_LEAD_COLLISION",
      eligible: false,
      reason: "Lead already protected by another active Channel Partner for 18 more days.",
    });

    expect(decision.blocked).toBe(true);
    expect(decision.category).toBe("PROTECTED_LEAD_COLLISION");
    expect(decision.message).toContain("18 more days");
  });

  it("blocks invalid numbers or projects from server check", () => {
    const decision = evaluateDuplicateDecision({
      isDuplicate: false,
      status: "invalid",
      category: "INVALID_MOBILE",
      eligible: false,
      reason: "Enter a valid 10-digit Indian mobile number.",
    });

    expect(decision.blocked).toBe(true);
    expect(decision.category).toBe("INVALID_MOBILE");
  });

  it("calculates percentage, fixed, and combined commissions accurately", () => {
    expect(
      calculateEstimatedCommission(2_500_000, {
        commissionType: "percentage",
        rate: 2.5,
        fixedAmount: 0,
      }),
    ).toBe(62_500);

    expect(
      calculateEstimatedCommission(2_500_000, {
        commissionType: "fixed",
        rate: null,
        fixedAmount: 50_000,
      }),
    ).toBe(50_000);

    expect(
      calculateEstimatedCommission(3_000_000, {
        commissionType: "percentage_plus_fixed",
        rate: 1.5,
        fixedAmount: 25_000,
      }),
    ).toBe(70_000);
  });

  it("computes protection bar tone & bounds properly", () => {
    expect(
      computeProtectionProgress({
        protectionStatus: "booked",
        daysLeft: 0,
        totalLockDays: 75,
        isExpired: false,
      }),
    ).toEqual({ percentRemaining: 100, tone: "violet" });

    expect(
      computeProtectionProgress({
        protectionStatus: "protected",
        daysLeft: 5,
        totalLockDays: 30,
        isExpired: false,
      }).tone,
    ).toBe("amber");

    expect(
      computeProtectionProgress({
        protectionStatus: "protection_expired",
        daysLeft: -2,
        totalLockDays: 30,
        isExpired: true,
      }),
    ).toEqual({ percentRemaining: 0, tone: "red" });
  });
});
