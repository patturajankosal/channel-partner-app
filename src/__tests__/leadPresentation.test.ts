import { describe, expect, it } from "vitest";
import {
  duplicateCategoryCopy,
  isLeadActive,
  leadNextAction,
  protectionCountdown,
  protectionStage,
} from "../utils/leadPresentation";

const DAY = 24 * 60 * 60 * 1000;
const base = {
  protectionStatus: "protected" as const,
  isExpired: false,
  daysLeft: 20,
  protectionExpiresAt: Date.UTC(2026, 11, 27),
  hasSiteVisit: false,
  initialProtectionDays: 30,
  siteVisitExtensionDays: undefined as number | undefined,
};

describe("lead presentation (labels only, server decides)", () => {
  it("labels an active protected lead with server-provided protection days", () => {
    expect(protectionStage(base)).toEqual({ label: "Protected · 30d", tone: "green" });
    expect(protectionStage({ ...base, initialProtectionDays: 21 }).label).toBe("Protected · 21d");
  });

  it("labels extended leads using the lead's own extension days, then settings", () => {
    expect(protectionStage({ ...base, protectionStatus: "extended", siteVisitExtensionDays: 45 }).label).toBe(
      "Extended · +45d",
    );
    expect(protectionStage({ ...base, hasSiteVisit: true }, 60).label).toBe("Extended · +60d");
  });

  it("treats server-expired, released and lost leads as inactive", () => {
    expect(isLeadActive({ ...base, isExpired: true })).toBe(false);
    expect(protectionStage({ ...base, isExpired: true }).tone).toBe("red");
    expect(protectionStage({ ...base, protectionStatus: "released" }).label).toBe("Released");
    expect(isLeadActive({ ...base, protectionStatus: "lost" })).toBe(false);
  });

  it("booked leads keep permanent credit even if the window passed", () => {
    const booked = { ...base, protectionStatus: "booked" as const, isExpired: false, daysLeft: 0 };
    expect(isLeadActive(booked)).toBe(true);
    expect(protectionCountdown(booked).primary).toBe("Permanent credit");
    expect(leadNextAction(booked)).toMatch(/No action needed/);
  });

  it("countdown turns amber at 7 days or less", () => {
    expect(protectionCountdown({ ...base, daysLeft: 8 }).tone).toBe("green");
    expect(protectionCountdown({ ...base, daysLeft: 7 }).tone).toBe("amber");
    expect(protectionCountdown({ ...base, daysLeft: 1 }).primary).toBe("1 day left");
  });

  it("next action asks for a site visit, urgently near expiry", () => {
    expect(leadNextAction(base, 45)).toBe("Arrange a site visit to extend protection by 45 days.");
    const soon = { ...base, daysLeft: 3, protectionExpiresAt: base.protectionExpiresAt - 17 * DAY };
    expect(leadNextAction(soon, 45)).toMatch(/^Urgent: get a site visit done before/);
    expect(leadNextAction({ ...base, hasSiteVisit: true })).toMatch(/^Site visit done/);
    expect(leadNextAction({ ...base, isExpired: true })).toMatch(/Protection has ended/);
  });

  it("explains duplicate-check categories in plain language", () => {
    expect(duplicateCategoryCopy("NEW_LEAD", 30).explanation).toContain("30 days");
    expect(duplicateCategoryCopy("PROTECTED_LEAD_COLLISION").tone).toBe("red");
    expect(duplicateCategoryCopy("EXISTING_PARTNER_LEAD").title).toBe("Already registered by another partner");
    expect(duplicateCategoryCopy(null).title).toBe("Check result");
  });
});
