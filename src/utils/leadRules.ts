import type {
  DuplicateCheckCategory,
  DuplicateCheckResult,
  ProjectCommissionItem,
  TrackedLead,
} from "../types/api";

/** Evaluates server duplicate-check responses without inventing client-only bypasses. */
export function evaluateDuplicateDecision(res?: DuplicateCheckResult | null): {
  blocked: boolean;
  category: DuplicateCheckCategory | null;
  message: string | null;
} {
  if (!res) {
    return { blocked: false, category: null, message: null };
  }
  const blocked = Boolean(res.isDuplicate || res.status === "invalid" || res.eligible === false);
  return {
    blocked,
    category: res.category ?? null,
    message: blocked ? res.reason || "Lead is blocked by server duplicate protection." : null,
  };
}

/** Computes commission payout using MMS project commission rules. */
export function calculateEstimatedCommission(
  plotValueInr: number,
  project: Pick<ProjectCommissionItem, "commissionType" | "rate" | "fixedAmount">,
  fallbackRate = 2.5,
): number {
  const value = Math.max(0, Number.isFinite(plotValueInr) ? plotValueInr : 0);
  const rate = project.rate ?? fallbackRate;
  const fixed = project.fixedAmount ?? 0;

  if (project.commissionType === "fixed") {
    return fixed;
  }
  if (project.commissionType === "percentage_plus_fixed") {
    return Math.round((value * rate) / 100) + fixed;
  }
  return Math.round((value * rate) / 100);
}

/** Computes remaining protection days ratio in 0..100 for UI progress meters. */
export function computeProtectionProgress(
  lead: Pick<TrackedLead, "protectionStatus" | "daysLeft" | "totalLockDays" | "isExpired">,
): {
  percentRemaining: number;
  tone: "green" | "amber" | "red" | "violet";
} {
  if (lead.protectionStatus === "booked") {
    return { percentRemaining: 100, tone: "violet" };
  }
  if (lead.isExpired || lead.daysLeft <= 0) {
    return { percentRemaining: 0, tone: "red" };
  }
  const total = Math.max(1, lead.totalLockDays || 30);
  const pct = Math.max(0, Math.min(100, Math.round((lead.daysLeft / total) * 100)));
  if (lead.daysLeft <= 7) {
    return { percentRemaining: pct, tone: "amber" };
  }
  return { percentRemaining: pct, tone: "green" };
}
