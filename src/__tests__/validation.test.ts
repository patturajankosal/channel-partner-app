import { describe, expect, it } from "vitest";
import {
  companyErrors,
  contactErrors,
  extractActivationToken,
  INITIAL_REGISTRATION,
  isValidIndianMobile,
  normalizeIndianMobile,
  parseRequiredDocumentTypes,
  passwordErrors,
  resolveProjectCaseInsensitive,
  validateLeadForm,
} from "../utils/validation";
import type { MmsProject } from "../types/api";

describe("registration & onboarding validation", () => {
  it("requires contactPerson, 10-digit mobile, and valid email in step 1", () => {
    const errs = contactErrors({
      ...INITIAL_REGISTRATION,
      contactPerson: "",
      mobileNumber: "98765",
      emailId: "not-an-email",
    });

    expect(errs.contactPerson).toBeDefined();
    expect(errs.mobileNumber).toBeDefined();
    expect(errs.emailId).toBeDefined();
  });

  it("passes step 1 and allows blank companyName in step 2 (individual partner registration)", () => {
    const form = {
      ...INITIAL_REGISTRATION,
      contactPerson: "Suresh Kumar",
      mobileNumber: "9876543210",
      emailId: "suresh@partner.in",
      companyName: "",
    };

    expect(contactErrors(form)).toEqual({});
    expect(companyErrors(form)).toEqual({});
  });

  it("normalizes +91 and leading zeros from Indian mobile numbers", () => {
    expect(normalizeIndianMobile("+91 98765 43210")).toBe("9876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("9876543210");
    expect(isValidIndianMobile("+91-9876543210")).toBe(true);
    expect(isValidIndianMobile("1234567890")).toBe(false);
  });

  it("enforces password length >= 6 and matching confirmation", () => {
    expect(passwordErrors("12345", "12345").password).toBeDefined();
    expect(passwordErrors("secret1", "secret2").confirm).toBeDefined();
    expect(passwordErrors("secret1", "secret1")).toEqual({});
  });

  it("extracts activation token from web deep links, app custom scheme URLs, or bare tokens", () => {
    expect(
      extractActivationToken("https://devcp-mg.theairix.com/activate?token=act_abc123&mode=mail"),
    ).toBe("act_abc123");
    expect(extractActivationToken("manjucp://activate?token=act_mobile_999")).toBe("act_mobile_999");
    expect(extractActivationToken("  act_direct_token  ")).toBe("act_direct_token");
  });

  it("parses cpSettings custom and preset document requirements", () => {
    expect(parseRequiredDocumentTypes("no_documents_mandatory")).toEqual([]);
    expect(parseRequiredDocumentTypes("custom:profile_image,selfie")).toEqual([
      "profile_image",
      "selfie",
    ]);
    expect(parseRequiredDocumentTypes("pan_and_cheque_mandatory")).toEqual([
      "pan_card",
      "cancelled_cheque",
    ]);
  });

  it("validates lead submission mandatory fields", () => {
    const errs = validateLeadForm({
      leadName: "",
      mobileNumber: "12345",
      preferredProjectId: "",
    });
    expect(errs.leadName).toBeDefined();
    expect(errs.mobileNumber).toBeDefined();
    expect(errs.preferredProjectId).toBeDefined();
  });

  it("matches project names case-insensitively across formatting differences", () => {
    const catalog: MmsProject[] = [
      { id: "p1", name: "Manju Grand City", status: "ongoing" },
      { id: "p2", name: "Kovai Hills Phase-II", status: "active" },
    ];
    expect(resolveProjectCaseInsensitive("manju grand city", catalog)?.id).toBe("p1");
    expect(resolveProjectCaseInsensitive("kovaihillsphaseii", catalog)?.id).toBe("p2");
    expect(resolveProjectCaseInsensitive("Unknown Project", catalog)).toBeNull();
  });
});
