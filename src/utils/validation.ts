/**
 * Validation, normalization, parsing, and formatting helpers.
 *
 * Registration rules match R:\channel-partner\features\onboarding\registration-validation.ts
 * and server-side checks in convex/channelPartners.ts & convex/cpAuth.ts.
 */
import type { MmsProject } from "../types/api";

export interface RegistrationForm {
  companyName: string;
  contactPerson: string;
  mobileNumber: string;
  emailId: string;
  alternateContactNumber: string;
  referralCode?: string;
}

export type RegistrationField = keyof RegistrationForm;
export type RegistrationFieldErrors = Partial<Record<RegistrationField, string>>;

export const INITIAL_REGISTRATION: RegistrationForm = {
  companyName: "",
  contactPerson: "",
  mobileNumber: "",
  emailId: "",
  alternateContactNumber: "",
  referralCode: "",
};

/** Normalize Indian 10-digit mobile number (strips +91 / leading 0 / non-digits). */
export function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  while (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidIndianMobile(raw: string): boolean {
  const clean = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(clean);
}

/** Step 1 registration rules (exact parity with portal registration-validation.ts). */
export function contactErrors(f: RegistrationForm): RegistrationFieldErrors {
  const e: RegistrationFieldErrors = {};
  if (!f.contactPerson.trim()) {
    e.contactPerson = "Please enter the primary contact person's full name.";
  }
  if (f.mobileNumber.replace(/\D/g, "").length !== 10) {
    e.mobileNumber = "Please enter a valid 10-digit Indian Mobile Number.";
  }
  if (!f.emailId.trim() || !f.emailId.includes("@") || !f.emailId.includes(".")) {
    e.emailId = "Please enter a valid official email address.";
  }
  return e;
}

/** Step 2 registration rules: companyName is optional (blank registers as individual partner). */
export function companyErrors(_f: RegistrationForm): RegistrationFieldErrors {
  return {};
}

export type PasswordErrors = { password?: string; confirm?: string };

/** Password rules matching features/auth/set-password-fields.tsx. */
export function passwordErrors(password: string, confirm: string): PasswordErrors {
  if (password.length < 6) {
    return { password: "Password must be at least 6 characters." };
  }
  if (password !== confirm) {
    return { confirm: "Passwords do not match." };
  }
  return {};
}

export interface LeadFormInput {
  leadName: string;
  mobileNumber: string;
  preferredProjectId: string;
}

export type LeadFieldErrors = Partial<Record<keyof LeadFormInput, string>>;

export function validateLeadForm(form: LeadFormInput): LeadFieldErrors {
  const errors: LeadFieldErrors = {};
  if (!form.leadName.trim()) {
    errors.leadName = "Customer / Lead Name is required.";
  }
  if (!form.mobileNumber.trim() || form.mobileNumber.replace(/\D/g, "").length < 10) {
    errors.mobileNumber = "Please enter a valid 10-digit mobile number.";
  }
  if (!form.preferredProjectId) {
    errors.preferredProjectId = "Please select a Preferred Project.";
  }
  return errors;
}

/** Parse cpSettings["cp.rules.documentRequirements"] into required DocumentType keys. */
export function parseRequiredDocumentTypes(value?: string): string[] {
  if (!value || value === "no_documents_mandatory") return [];
  if (value === "pan_mandatory_others_optional" || value === "rera_optional_pan_mandatory") {
    return ["pan_card"];
  }
  if (value === "pan_and_cheque_mandatory") {
    return ["pan_card", "cancelled_cheque"];
  }
  if (value === "all_documents_mandatory") {
    return [
      "profile_image",
      "selfie",
      "pan_card",
      "cancelled_cheque",
      "rera_certificate",
      "gst_certificate",
      "business_card",
    ];
  }
  const cleanVal = value.startsWith("custom:") ? value.slice(7) : value;
  return cleanVal
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Extract activation token from either a full URL (`...?token=act_...`) or raw token string. */
export function extractActivationToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/[?&]token=([^&\s]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

export function formatInr(amount: number): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount).toLocaleString("en-IN")}`;
  }
}

export function formatDateShort(ms?: number): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export function daysUntil(expiresAtMs: number, nowMs = Date.now()): number {
  return Math.ceil((expiresAtMs - nowMs) / (1000 * 60 * 60 * 24));
}

export function referenceCode(partnerId?: string): string {
  if (!partnerId) return "CP-PENDING";
  return `CP-${partnerId.slice(-4).toUpperCase()}`;
}

export function resolveProjectCaseInsensitive(
  input: string,
  catalog: MmsProject[] = [],
): { id: string; name: string } | null {
  const raw = input.trim();
  if (!raw || catalog.length === 0) return null;
  const normalized = raw.toLowerCase();
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleaned = clean(normalized);

  const byId = catalog.find((p) => p.id.toLowerCase() === normalized);
  if (byId) return { id: byId.id, name: byId.name };

  const byExact = catalog.find((p) => p.name.trim().toLowerCase() === normalized);
  if (byExact) return { id: byExact.id, name: byExact.name };

  const byClean = catalog.find((p) => clean(p.name) === cleaned);
  if (byClean) return { id: byClean.id, name: byClean.name };

  const bySub = catalog.find((p) => {
    const pLower = p.name.toLowerCase();
    return pLower.includes(normalized) || (normalized.length >= 4 && normalized.includes(pLower));
  });
  if (bySub) return { id: bySub.id, name: bySub.name };

  return null;
}

/** Generate an RFC-4122-style UUID v4 string without requiring Web Crypto randomUUID on older RN runtimes. */
export function generateRequestId(): string {
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += "-";
    } else if (i === 14) {
      out += "4";
    } else {
      const r = Math.floor(Math.random() * 16);
      out += hex[i === 19 ? (r & 0x3) | 0x8 : r];
    }
  }
  return out;
}
