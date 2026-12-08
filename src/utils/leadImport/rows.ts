/**
 * Lead import rows: checking each row, merging the server's verdict, the import results,
 * the counts and the report. Every row of the file is kept and shown, with its reason.
 *
 * Row checks and their order match the web import (features/leads/import-leads-view.tsx);
 * duplicates and protection are decided by the server (cpLeads:checkLeadDuplicatesBatch
 * before the import, cpLeads:submitLead row by row during it).
 */
import type { BatchDuplicateCheckResult, MmsProject, SubmitLeadResult } from "../../types/api";
import { leadAccessRejection } from "../partnerRules";
import { isValidIndianMobile, normalizeIndianMobile, resolveProjectCaseInsensitive } from "../validation";
import { TEMPLATE_COLUMNS, type ImportColumns, type ImportSheet } from "./columns";

/** Same limit as the import job API and the web portal. */
export const MAX_IMPORT_ROWS = 500;
/** Largest file read on the phone. */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
/** Rows per server duplicate check, kept small to stay inside one query's read limits. */
export const SERVER_CHECK_BATCH = 20;

/** The backend's "no project" bucket (as the web import sends it); never a real project. */
export const NO_PROJECT = { id: "proj_general", name: "Unassigned Project" } as const;

const SAMPLE_NAME = TEMPLATE_COLUMNS[0].sample;
const SAMPLE_MOBILE = TEMPLATE_COLUMNS[1].sample;

export type RowState = "ready" | "existing" | "duplicate" | "invalid";
export type RowResult = "imported" | "existing" | "duplicate" | "failed" | "pending";

export interface ImportRow {
  rowNumber: number;
  leadName: string;
  mobileInput: string;
  /** 10-digit number as the backend normalizes it ("" when there is none). */
  mobile: string;
  alternateNumber?: string;
  email?: string;
  location?: string;
  propertyType?: string;
  requirement?: string;
  budget?: string;
  executiveName?: string;
  remarks?: string;
  projectInput: string;
  projectId: string;
  projectName: string;
  state: RowState;
  /** What is wrong, in a sentence; absent for a ready row. */
  reason?: string;
  /** What to change in the file. */
  fix?: string;
  result?: RowResult;
  resultMessage?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "98XXXXXX10": enough to find the row, not the whole number. */
export function maskMobile(raw: string): string {
  const digits = normalizeIndianMobile(raw);
  if (digits.length < 6) return raw.trim() ? "Invalid number" : "No number";
  return `${digits.slice(0, 2)}${"X".repeat(digits.length - 4)}${digits.slice(-2)}`;
}

/**
 * Every row of the sheet with the checks made on the phone: name, mobile, a mobile repeated
 * in the file, project (optional; an entered one must be active), alternate number, email.
 */
export function checkImportRows(
  sheet: ImportSheet,
  columns: ImportColumns,
  projects: MmsProject[],
  projectsLoaded: boolean,
): ImportRow[] {
  const seen = new Map<string, number>();
  return sheet.rows.map(({ rowNumber, cells }) => {
    const cell = (index: number | undefined) => (index === undefined ? "" : (cells[index] ?? "").trim());
    const leadName = cell(columns.name);
    const mobileInput = cell(columns.mobile);
    const projectInput = cell(columns.project);
    const alternate = cell(columns.alternate);
    const email = cell(columns.email);
    const temperature = cell(columns.temperature);
    const notes = cell(columns.remarks);
    const mobile = normalizeIndianMobile(mobileInput);
    const alternateNormalized = alternate ? normalizeIndianMobile(alternate) : "";
    const project = projectInput ? resolveProjectCaseInsensitive(projectInput, projects) : NO_PROJECT;

    let state: RowState = "ready";
    let reason: string | undefined;
    let fix: string | undefined;
    const invalid = (why: string, how: string) => {
      state = "invalid";
      reason = why;
      fix = how;
    };

    if (!leadName) invalid("Lead name is missing.", "Enter the customer's name in the Lead Name column.");
    else if (!mobileInput) invalid("Mobile number is missing.", "Enter a 10-digit mobile number in the Phone Number column.");
    else if (!isValidIndianMobile(mobile))
      invalid(
        `'${mobileInput}' is not a valid Indian mobile number.`,
        "Use 10 digits starting with 6, 7, 8 or 9 (+91 or a leading 0 is fine).",
      );
    else if (seen.has(mobile)) {
      state = "duplicate";
      reason = `Same mobile number as row ${seen.get(mobile)} of this file.`;
      fix = "Keep one row per customer; delete or correct the repeated row.";
    } else if (leadName === SAMPLE_NAME && mobile === SAMPLE_MOBILE)
      invalid("This is the sample row from the template.", "Replace it with your customer's details, or delete it.");
    else if (!project)
      invalid(
        projectsLoaded
          ? `'${projectInput}' is not an active project.`
          : "The project list could not be loaded, so this project could not be checked.",
        projectsLoaded
          ? "Use a name from the Projects sheet of the sample, or leave the project blank."
          : "Try again when online, or leave the project blank.",
      );
    else if (alternate && alternateNormalized === mobile)
      invalid("Alternate number is the same as the mobile number.", "Enter a different alternate number, or leave it blank.");
    else if (alternate && !isValidIndianMobile(alternateNormalized))
      invalid(`Alternate number '${alternate}' is not a valid mobile number.`, "Correct it, or leave it blank.");
    else if (email && !EMAIL.test(email)) invalid(`'${email}' is not a valid email address.`, "Correct it (name@domain.com), or leave it blank.");

    if (mobile && isValidIndianMobile(mobile) && !seen.has(mobile)) seen.set(mobile, rowNumber);

    const remarks = temperature ? (notes ? `[Priority: ${temperature}] ${notes}` : `[Priority: ${temperature}]`) : notes;
    return {
      rowNumber,
      leadName,
      mobileInput,
      mobile,
      alternateNumber: alternate || undefined,
      email: email || undefined,
      location: cell(columns.location) || undefined,
      propertyType: cell(columns.propertyType) || undefined,
      requirement: cell(columns.requirement) || undefined,
      budget: cell(columns.budget) || undefined,
      executiveName: cell(columns.executive) || undefined,
      remarks: remarks || undefined,
      projectInput,
      projectId: project?.id ?? "",
      projectName: project?.name ?? projectInput,
      state,
      reason,
      fix,
    };
  });
}

/** What the server check is asked for each row that passed the checks above. */
export function serverCheckRequest(row: ImportRow) {
  return {
    mobileNumber: row.mobile,
    preferredProjectId: row.projectId || NO_PROJECT.id,
    ...(row.alternateNumber ? { alternateNumber: row.alternateNumber } : {}),
  };
}

/** The server's reason when the protected lead is the partner's own (backends before alreadyYours). */
const OWN_LEAD_REASON = /You already registered this lead/i;

/** A server verdict (checkLeadDuplicatesBatch or a declined submitLead) as the user reads it. */
export function describeServerDecision(decision: {
  category?: string;
  alreadyYours?: boolean;
  reason?: string;
  suggestedFix?: string;
}): { state: RowState; reason: string; fix: string } {
  // A backend without the alreadyYours flag still says so in its reason.
  const yours = decision.alreadyYours ?? OWN_LEAD_REASON.test(decision.reason ?? "");
  if (yours)
    return { state: "existing", reason: "Already in your leads.", fix: "Nothing to do: it is already protected for you." };
  switch (decision.category) {
    case "DUPLICATE_WITHIN_FILE":
      return { state: "duplicate", reason: "Same mobile number as another row of this file.", fix: "Keep one row per customer." };
    case "EXISTING_PARTNER_LEAD":
      return {
        state: "duplicate",
        reason: "Registered by another channel partner and still protected.",
        fix: "This customer cannot be claimed while the other partner's protection lasts.",
      };
    case "PROTECTED_LEAD_COLLISION":
    case "EXISTING_LEAD":
      return {
        state: "duplicate",
        reason: decision.reason || "Customer is already active with Manju (CRM, site visit or booking).",
        fix: decision.suggestedFix || "This customer cannot be registered again now.",
      };
    case "INVALID_PROJECT":
      return {
        state: "invalid",
        reason: decision.reason || "The project is not an active project.",
        fix: "Use a name from the Projects sheet of the sample, or leave the project blank.",
      };
    case "INVALID_MOBILE":
      return { state: "invalid", reason: decision.reason || "Invalid mobile number.", fix: decision.suggestedFix || "Correct the number." };
    default:
      return {
        state: "duplicate",
        reason: decision.reason || "Already registered, so it cannot be imported.",
        fix: decision.suggestedFix || "Check this customer in your leads.",
      };
  }
}

/** Merges the server check into the rows it was asked about (matched by mobile number). */
export function applyServerCheck(rows: ImportRow[], results: BatchDuplicateCheckResult[]): ImportRow[] {
  const byMobile = new Map<string, BatchDuplicateCheckResult>();
  for (const r of results) byMobile.set(r.normalizedMobile || normalizeIndianMobile(r.mobileNumber), r);
  return rows.map((row) => {
    if (row.state !== "ready") return row;
    const check = byMobile.get(row.mobile);
    if (!check || check.eligible) return row;
    return { ...row, ...describeServerDecision(check) };
  });
}

/** A ready row the import did not send, because lead permission ended before its turn. */
export const NOT_SENT_AFTER_REVOKE = {
  result: "failed" as const,
  resultMessage: "Not sent: lead submissions were switched off for your account before this row was imported.",
  reason: "Lead submissions were switched off before this row was imported.",
  fix: "Import it again when your CPM allows lead submissions or your documents are approved.",
};

/** The import outcome of one row from submitLead's answer, or from the error it threw. */
export function submitOutcome(
  res: SubmitLeadResult | undefined,
  error?: unknown,
): Pick<ImportRow, "result" | "resultMessage"> & { reason?: string; fix?: string; accessRevoked?: boolean } {
  if (error !== undefined) {
    const message = error instanceof Error ? error.message : String(error);
    // Lead permission ended during the import (CPM switched the exception off, or the account
    // status changed): this row was refused, and no later row can be saved either.
    const accessChanged = leadAccessRejection(message);
    if (accessChanged)
      return {
        result: "failed",
        resultMessage: `Not saved: lead submissions are no longer allowed for your account. Server message: ${accessChanged.serverMessage}`,
        reason: accessChanged.serverMessage,
        fix: "Ask your CPM about lead submissions, or finish your documents, then import this row again.",
        accessRevoked: true,
      };
    if (/IMPORT_TIMEOUT|timed out|network|offline|connection/i.test(message))
      return {
        result: "pending",
        resultMessage: "No answer from the server in time. It may still be saved: check My Leads before importing this row again.",
      };
    const clean = message.replace(/^.*?(Uncaught Error: |Server Error\s*)/i, "").replace(/\s+at .*$/s, "").trim();
    return { result: "failed", resultMessage: clean || "The server could not save this lead.", reason: clean, fix: "Correct the row and import it again." };
  }
  if (res?.success) return { result: "imported", resultMessage: `Imported and protected for ${res.protectionDays || 30} days.` };
  if (res && !res.success) {
    const decision = describeServerDecision({
      category: res.category,
      alreadyYours: res.alreadyYours ?? OWN_LEAD_REASON.test(res.reason),
      reason: res.reason,
    });
    return {
      result: decision.state === "existing" ? "existing" : "duplicate",
      resultMessage: decision.reason,
      reason: decision.reason,
      fix: decision.fix,
    };
  }
  return { result: "pending", resultMessage: "The server did not confirm this row. Check My Leads before importing it again." };
}

export interface PreviewCounts {
  total: number;
  ready: number;
  existing: number;
  duplicate: number;
  invalid: number;
}

export function previewCounts(rows: ImportRow[]): PreviewCounts {
  const counts = { total: rows.length, ready: 0, existing: 0, duplicate: 0, invalid: 0 };
  for (const row of rows) counts[row.state]++;
  return counts;
}

export interface ResultCounts {
  imported: number;
  existing: number;
  duplicate: number;
  failed: number;
  pending: number;
  /** Rows not sent: invalid, or duplicates found before the import. */
  skipped: number;
}

export function resultCounts(rows: ImportRow[]): ResultCounts {
  const counts = { imported: 0, existing: 0, duplicate: 0, failed: 0, pending: 0, skipped: 0 };
  for (const row of rows) {
    if (row.result) counts[row.result]++;
    else if (row.state === "existing") counts.existing++;
    else if (row.state === "duplicate") counts.duplicate++;
    else counts.skipped++;
  }
  return counts;
}

/** One line per row of the file, for the user to save or share (mobile numbers masked). */
export function importReportCsv(rows: ImportRow[]): string {
  const quote = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const status = (row: ImportRow) => {
    switch (row.result) {
      case "imported":
        return "Imported";
      case "existing":
        return "Already in your leads";
      case "duplicate":
        return "Duplicate - not imported";
      case "failed":
        return "Failed";
      case "pending":
        return "Pending - check My Leads";
    }
    return row.state === "ready"
      ? "Ready"
      : row.state === "existing"
        ? "Already in your leads"
        : row.state === "duplicate"
          ? "Duplicate - not imported"
          : "Needs correction - not imported";
  };
  const lines = [["Row", "Lead name", "Mobile (masked)", "Project", "Status", "Reason", "How to fix"]];
  for (const row of rows) {
    lines.push([
      String(row.rowNumber),
      row.leadName,
      maskMobile(row.mobileInput),
      row.projectInput ? row.projectName : "",
      status(row),
      row.resultMessage && row.result !== "imported" ? row.resultMessage : (row.reason ?? ""),
      row.result === "imported" ? "" : (row.fix ?? ""),
    ]);
  }
  return "﻿" + lines.map((line) => line.map(quote).join(",")).join("\r\n") + "\r\n";
}
