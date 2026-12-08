/**
 * Display helpers for leads. They only translate server fields into plain-language labels;
 * every decision (status, days left, expiry, eligibility) comes from the backend response.
 * Wording follows the Channel Partner web portal (features/leads/lead-status.tsx and
 * import-leads-view.tsx) so partners see the same terms on web and mobile.
 */
import type { DuplicateCheckCategory, TrackedLead } from "../types/api";

export type LeadTone = "green" | "blue" | "amber" | "red" | "violet" | "gray";

type LeadLike = Pick<
  TrackedLead,
  | "protectionStatus"
  | "isExpired"
  | "daysLeft"
  | "protectionExpiresAt"
  | "hasSiteVisit"
  | "initialProtectionDays"
  | "siteVisitExtensionDays"
> & { isExpiringSoon?: boolean };

export function formatDayMonthYear(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return new Date(ms).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** True while the server still counts this lead as protected for the partner. */
export function isLeadActive(lead: LeadLike): boolean {
  if (lead.protectionStatus === "booked") return true;
  if (lead.isExpired) return false;
  return !["protection_expired", "released", "lost"].includes(lead.protectionStatus);
}

/** Protection stage chip: label + tone. */
export function protectionStage(
  lead: LeadLike,
  svExtensionDays?: number,
): { label: string; tone: LeadTone } {
  switch (lead.protectionStatus) {
    case "booked":
      return { label: "Booked", tone: "violet" };
    case "released":
      return { label: "Released", tone: "gray" };
    case "lost":
      return { label: "Lost", tone: "gray" };
    case "protection_expired":
      return { label: "Expired", tone: "red" };
    default:
      break;
  }
  if (lead.isExpired) return { label: "Expired", tone: "red" };
  if (lead.protectionStatus === "extended" || lead.protectionStatus === "sv_conducted" || lead.hasSiteVisit) {
    const ext = lead.siteVisitExtensionDays ?? svExtensionDays;
    return { label: ext ? `Extended · +${ext}d` : "Extended", tone: "blue" };
  }
  const days = lead.initialProtectionDays;
  return { label: days ? `Protected · ${days}d` : "Protected", tone: "green" };
}

/** Countdown line shown on cards and the detail screen. */
export function protectionCountdown(lead: LeadLike): {
  primary: string;
  secondary?: string;
  tone: LeadTone;
} {
  if (lead.protectionStatus === "booked") {
    return { primary: "Permanent credit", secondary: "Booking recorded", tone: "violet" };
  }
  if (!isLeadActive(lead)) {
    return {
      primary: "Protection ended",
      secondary: lead.protectionExpiresAt ? `Ended ${formatDayMonthYear(lead.protectionExpiresAt)}` : undefined,
      tone: "red",
    };
  }
  const d = Math.max(0, lead.daysLeft);
  return {
    primary: `${d} ${d === 1 ? "day" : "days"} left`,
    secondary: `Until ${formatDayMonthYear(lead.protectionExpiresAt)}`,
    tone: d <= 7 ? "amber" : "green",
  };
}

/** What the partner should do next, in one sentence. */
export function leadNextAction(lead: LeadLike, svExtensionDays?: number): string {
  if (lead.protectionStatus === "booked") return "Booked. No action needed from you.";
  if (lead.protectionStatus === "lost") return "Marked as lost by the sales team.";
  if (!isLeadActive(lead)) {
    return "Protection has ended. You can submit this customer again if they are still interested.";
  }
  const until = formatDayMonthYear(lead.protectionExpiresAt);
  if (!lead.hasSiteVisit) {
    const ext = svExtensionDays ? ` to extend protection by ${svExtensionDays} days` : " to extend protection";
    return lead.daysLeft <= 7
      ? `Urgent: get a site visit done before ${until}${ext}.`
      : `Arrange a site visit${ext}.`;
  }
  return `Site visit done. Follow up for booking before ${until}.`;
}

/** Site-visit status text. */
export function siteVisitLabel(lead: Pick<TrackedLead, "hasSiteVisit" | "siteVisitStatus">): {
  label: string;
  tone: LeadTone;
} {
  if (lead.hasSiteVisit) return { label: "Site visit done", tone: "green" };
  if (lead.siteVisitStatus && lead.siteVisitStatus.trim()) {
    return { label: `Site visit: ${lead.siteVisitStatus}`, tone: "blue" };
  }
  return { label: "Site visit pending", tone: "gray" };
}

/** Plain-language explanation of a server duplicate-check category. */
export function duplicateCategoryCopy(
  category: DuplicateCheckCategory | null | undefined,
  initialDays?: number,
): { title: string; tone: LeadTone; explanation: string } {
  switch (category) {
    case "NEW_LEAD":
      return {
        title: "New customer — you can submit",
        tone: "green",
        explanation: initialDays
          ? `No active lead found. It will be protected under your account for ${initialDays} days.`
          : "No active lead found. It will be protected under your account.",
      };
    case "EXISTING_LEAD":
      return {
        title: "Known customer — you can submit",
        tone: "blue",
        explanation: "This customer was enquired before but is not protected right now, so you can register them.",
      };
    case "EXISTING_PARTNER_LEAD":
      return {
        title: "Already registered by another partner",
        tone: "violet",
        explanation: "This customer is protected under another channel partner's account.",
      };
    case "PROTECTED_LEAD_COLLISION":
      return {
        title: "Customer is already protected",
        tone: "red",
        explanation: "This customer has an active protection, site visit window or booking with Manju Groups.",
      };
    case "DUPLICATE_WITHIN_FILE":
      return {
        title: "Repeated in file",
        tone: "amber",
        explanation: "Only one row per customer mobile number can be imported.",
      };
    case "INVALID_MOBILE":
      return {
        title: "Mobile number not accepted",
        tone: "red",
        explanation: "Use a 10-digit Indian mobile number starting with 6, 7, 8 or 9.",
      };
    case "INVALID_PROJECT":
      return {
        title: "Project not available",
        tone: "amber",
        explanation: "Pick an active project from the list.",
      };
    default:
      return { title: "Check result", tone: "gray", explanation: "" };
  }
}

/** Initials for avatar fallbacks. */
export function initialsOf(name?: string | null): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}
