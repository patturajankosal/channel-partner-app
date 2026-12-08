import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MmsProject } from "../types/api";
import { parseDelimited } from "../utils/leadImport/csv";
import {
  importFileKind,
  mapImportColumns,
  missingRequiredColumns,
  readImportFile,
  TEMPLATE_COLUMNS,
} from "../utils/leadImport/columns";
import {
  applyServerCheck,
  checkImportRows,
  importReportCsv,
  maskMobile,
  NO_PROJECT,
  previewCounts,
  resultCounts,
  serverCheckRequest,
  submitOutcome,
  type ImportRow,
} from "../utils/leadImport/rows";
import { buildSampleWorkbook } from "../utils/leadImport/sample";
import { utf8Encode, base64Decode, base64Encode, utf8Decode } from "../utils/leadImport/utf8";
import { numberText, readXlsxFirstSheet, writeXlsx } from "../utils/leadImport/xlsx";
import { inflateRaw, readZip, writeZip } from "../utils/leadImport/zip";

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, "fixtures", name)));
const PROJECTS: MmsProject[] = [
  { id: "proj_green", name: "Manju Green Acres", status: "active" },
  { id: "proj_lake", name: "Lake View 3.0", status: "ongoing" },
];
const csvRows = (text: string, projects = PROJECTS, loaded = true) => {
  const sheet = readImportFile("csv", utf8Encode(text))!;
  return checkImportRows(sheet, mapImportColumns(sheet.headers), projects, loaded);
};

describe("CSV parsing", () => {
  it("handles quoted commas, line breaks, doubled quotes, a BOM, CRLF and blank rows", () => {
    const text =
      '﻿Lead Name,Phone Number,Notes\r\n"Priya, S",9845012345,"line one\nline two"\r\n\r\n"Ravi ""RK"" Kumar",+91 98765 43210,\r\nLast,9123456789,"x"';
    const grid = parseDelimited(text);
    expect(grid[0]).toEqual({ rowNumber: 1, cells: ["Lead Name", "Phone Number", "Notes"] });
    expect(grid[1]).toEqual({ rowNumber: 2, cells: ["Priya, S", "9845012345", "line one\nline two"] });
    expect(grid[2]).toEqual({ rowNumber: 3, cells: [""] });
    expect(grid[3]).toEqual({ rowNumber: 4, cells: ['Ravi "RK" Kumar', "+91 98765 43210", ""] });
    expect(grid[4]).toEqual({ rowNumber: 5, cells: ["Last", "9123456789", "x"] });

    const sheet = readImportFile("csv", utf8Encode(text))!;
    expect(sheet.headers).toEqual(["Lead Name", "Phone Number", "Notes"]);
    // The blank row is dropped, but every other row keeps its spreadsheet row number.
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([2, 4, 5]);
  });

  it("reads semicolon and tab separated files", () => {
    expect(parseDelimited("Name;Mobile\nA;9876543210")[1].cells).toEqual(["A", "9876543210"]);
    expect(parseDelimited("Name\tMobile\nA, B\t9876543210")[1].cells).toEqual(["A, B", "9876543210"]);
  });
});

describe("columns", () => {
  it("maps any column order and heading names; only name and phone are required", () => {
    const columns = mapImportColumns(["Remarks", "Mobile No", "Project Name", "Customer Name", "Alternate Phone"]);
    expect(columns).toMatchObject({ remarks: 0, mobile: 1, project: 2, name: 3, alternate: 4 });
    expect(missingRequiredColumns(columns)).toEqual([]);
    expect(missingRequiredColumns(mapImportColumns(["Customer Name", "City"]))).toEqual(["Phone Number"]);
    expect(missingRequiredColumns(mapImportColumns(["Foo", "Bar"]))).toEqual(["Lead Name", "Phone Number"]);
  });

  it("maps the web template headings to their fields", () => {
    const columns = mapImportColumns(TEMPLATE_COLUMNS.map((c) => c.header));
    expect(columns).toEqual({
      name: 0,
      mobile: 1,
      project: 2,
      alternate: 3,
      email: 4,
      location: 5,
      propertyType: 6,
      requirement: 7,
      budget: 8,
      temperature: 9,
      remarks: 10,
    });
  });

  it("tells file kinds apart by content first", () => {
    expect(importFileKind("leads.csv", "text/csv")).toBe("csv");
    expect(importFileKind("leads.xlsx")).toBe("xlsx");
    expect(importFileKind("export", null, new Uint8Array([0x50, 0x4b, 3, 4]))).toBe("xlsx");
    expect(importFileKind("old.xls", null, new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBe("xls");
    expect(importFileKind("photo.jpg", "image/jpeg")).toBe("unsupported");
  });
});

describe("Excel (.xlsx) parsing", () => {
  it("reads a compressed workbook with shared strings; mobile numbers stay digits", () => {
    const sheet = readImportFile("xlsx", fixture("sheetjs-template.xlsx"))!;
    expect(sheet.headers[0]).toBe("Lead Name *");
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([2, 3, 5, 6]);
    const rows = checkImportRows(sheet, mapImportColumns(sheet.headers), PROJECTS, true);
    expect(rows[0]).toMatchObject({ leadName: "Ravi Kumar", mobile: "9876543210", projectId: "proj_green", state: "ready" });
    expect(rows[1]).toMatchObject({ leadName: "Priya, S", mobile: "9845012345", projectId: NO_PROJECT.id, state: "ready" });
    expect(rows[1].remarks).toBe("Line one\nline two");
    // Stored as 919812345678 and shown by Excel as 9.20E+11: read as the full number.
    expect(rows[2]).toMatchObject({ rowNumber: 5, mobileInput: "919812345678", mobile: "9812345678", state: "ready" });
    expect(rows[3]).toMatchObject({ rowNumber: 6, state: "invalid", reason: "'Closed Phase 9' is not an active project." });
  });

  it("reads the sample after a partner filled it in Excel (number shown as 9.19877E+11)", () => {
    const sheet = readImportFile("xlsx", fixture("excel-filled-sample.xlsx"))!;
    const rows = checkImportRows(sheet, mapImportColumns(sheet.headers), PROJECTS, true);
    expect(rows.map((r) => [r.rowNumber, r.leadName, r.mobileInput, r.mobile, r.state])).toEqual([
      [2, "Excel Typed Lead", "9876511111", "9876511111", "ready"],
      [3, "Excel Number Lead", "919876522222", "9876522222", "ready"],
    ]);
  });

  it("recognises the old Excel 97-2003 format, to ask for .xlsx or CSV", () => {
    const bytes = fixture("excel-97.xls");
    expect(importFileKind("leads.xls", "application/vnd.ms-excel", bytes.subarray(0, 8))).toBe("xls");
    expect(importFileKind("renamed.xlsx", null, bytes.subarray(0, 8))).toBe("xls");
  });

  it("reads a two-column workbook in another order", () => {
    const sheet = readImportFile("xlsx", fixture("sheetjs-two-columns.xlsx"))!;
    const rows = checkImportRows(sheet, mapImportColumns(sheet.headers), PROJECTS, true);
    expect(rows.map((r) => [r.leadName, r.mobile, r.projectId, r.state])).toEqual([
      ["Two Column One", "9840012345", "proj_general", "ready"],
      ["Two Column Two", "9840012346", "proj_general", "ready"],
    ]);
  });

  it("keeps the digits of numbers written in exponent form", () => {
    expect(numberText("9.19876543210E11")).toBe("919876543210");
    expect(numberText("9.876543210E+9")).toBe("9876543210");
    expect(numberText("1.5E-3")).toBe("0.0015");
    expect(numberText("0.00123E5")).toBe("123");
    expect(numberText("2500000")).toBe("2500000");
  });

  it("rejects a file that is not a workbook", () => {
    expect(() => readXlsxFirstSheet(utf8Encode("Name,Mobile"))).toThrow("XLSX_NOT_WORKBOOK");
    expect(() => readXlsxFirstSheet(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toThrow(/ZIP_/);
  });
});

describe("zip, inflate and text helpers", () => {
  it("inflates stored, fixed and dynamic Huffman blocks (as written by zlib)", async () => {
    const { deflateRawSync, constants } = await import("node:zlib");
    const text = "Lead Name,Phone Number\n".repeat(200) + "தமிழ் ✓ \u{1F600}";
    for (const strategy of [constants.Z_DEFAULT_STRATEGY, constants.Z_FIXED]) {
      const packed = new Uint8Array(deflateRawSync(Buffer.from(text), { strategy }));
      expect(utf8Decode(inflateRaw(packed))).toBe(text);
    }
    const stored = new Uint8Array(deflateRawSync(Buffer.from(text), { level: 0 }));
    expect(utf8Decode(inflateRaw(stored))).toBe(text);
  });

  it("round-trips a zip and base64", () => {
    const files = [
      { name: "a.txt", data: utf8Encode("hello") },
      { name: "dir/b.xml", data: utf8Encode("<x>₹</x>") },
    ];
    const zip = writeZip(files);
    const back = readZip(zip);
    expect(utf8Decode(back.get("dir/b.xml")!)).toBe("<x>₹</x>");
    expect(base64Decode(base64Encode(zip))).toEqual(zip);
  });
});

describe("sample Excel sheet", () => {
  it("has the web template columns, a sample row and guidance, and imports back without creating the sample lead", () => {
    const bytes = buildSampleWorkbook([{ name: "Manju Green Acres", location: "Chennai", status: "active" }]);
    const zip = readZip(bytes);
    expect([...zip.keys()]).toEqual(
      expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"]),
    );
    const sheet = readImportFile("xlsx", bytes)!;
    expect(sheet.headers).toEqual(TEMPLATE_COLUMNS.map((c) => c.header));
    const columns = mapImportColumns(sheet.headers);
    expect(missingRequiredColumns(columns)).toEqual([]);
    const rows = checkImportRows(sheet, columns, PROJECTS, true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rowNumber: 2, state: "invalid", reason: "This is the sample row from the template." });
    const guide = utf8Decode(zip.get("xl/worksheets/sheet2.xml")!);
    expect(guide).toContain("Required");
    expect(guide).toContain("Optional");
  });

  it("a filled-in sample (rows written as text) imports every lead", () => {
    const bytes = writeXlsx([
      {
        name: "Leads",
        rows: [
          TEMPLATE_COLUMNS.map((c) => c.header),
          ["Kavitha R", "09876501234", "Lake View 3.0", "", "kavi@example.com", "", "", "", "", "Hot", "Weekend visit"],
          ["Suresh & Sons <Ltd>", "+919876501235", "", "", "", "", "", "", "", "", ""],
        ],
      },
    ]);
    const sheet = readImportFile("xlsx", bytes)!;
    const rows = checkImportRows(sheet, mapImportColumns(sheet.headers), PROJECTS, true);
    expect(rows.map((r) => [r.rowNumber, r.leadName, r.mobile, r.projectId, r.state])).toEqual([
      [2, "Kavitha R", "9876501234", "proj_lake", "ready"],
      [3, "Suresh & Sons <Ltd>", "9876501235", "proj_general", "ready"],
    ]);
    expect(rows[0].remarks).toBe("[Priority: Hot] Weekend visit");
  });
});

describe("row checks (before the server check)", () => {
  it("only name and mobile are required; a blank project uses the general bucket, never a real project", () => {
    const [row] = csvRows("Name,Mobile\nAsha,9876500001");
    expect(row).toMatchObject({ state: "ready", projectId: "proj_general", projectName: "Unassigned Project" });
    expect(serverCheckRequest(row)).toEqual({ mobileNumber: "9876500001", preferredProjectId: "proj_general" });
  });

  it("shows every row with a specific reason and fix", () => {
    const rows = csvRows(
      [
        "Lead Name,Phone Number,Project,Alternate Number,Email",
        ",9876500001,,,",
        "No Phone,,,,",
        "Bad Phone,12345,,,",
        "First,9876500002,,,",
        "Repeat,+91 98765 00002,,,",
        "Bad Project,9876500003,Old Closed Project,,",
        "Same Alt,9876500004,,9876500004,",
        "Bad Alt,9876500005,,555,",
        "Bad Email,9876500006,,,not-an-email",
        "Sample Customer,9000000000,,,",
      ].join("\n"),
    );
    expect(rows.map((r) => [r.rowNumber, r.state])).toEqual([
      [2, "invalid"],
      [3, "invalid"],
      [4, "invalid"],
      [5, "ready"],
      [6, "duplicate"],
      [7, "invalid"],
      [8, "invalid"],
      [9, "invalid"],
      [10, "invalid"],
      [11, "invalid"],
    ]);
    expect(rows[0].reason).toBe("Lead name is missing.");
    expect(rows[1].reason).toBe("Mobile number is missing.");
    expect(rows[2].reason).toBe("'12345' is not a valid Indian mobile number.");
    expect(rows[4].reason).toBe("Same mobile number as row 5 of this file.");
    expect(rows[5].reason).toBe("'Old Closed Project' is not an active project.");
    expect(rows[9].reason).toBe("This is the sample row from the template.");
    for (const row of rows.filter((r) => r.state !== "ready")) expect(row.fix).toBeTruthy();
  });

  it("an entered project cannot be checked without the project list", () => {
    const [row] = csvRows("Name,Mobile,Project\nAsha,9876500001,Manju Green Acres", [], false);
    expect(row).toMatchObject({ state: "invalid", reason: "The project list could not be loaded, so this project could not be checked." });
  });

  it("masks mobile numbers", () => {
    expect(maskMobile("+91 98765 43210")).toBe("98XXXXXX10");
    expect(maskMobile("")).toBe("No number");
    expect(maskMobile("123")).toBe("Invalid number");
  });
});

describe("server check and import results", () => {
  const base = () => csvRows("Name,Mobile\nMine,9876500011\nTheirs,9876500012\nCRM,9876500013\nNew,9876500014");

  it("merges the server verdict: own lead, another partner's, CRM protection, eligible", () => {
    const rows = applyServerCheck(base(), [
      { mobileNumber: "9876500011", normalizedMobile: "9876500011", isDuplicate: true, eligible: false, category: "EXISTING_PARTNER_LEAD", alreadyYours: true },
      { mobileNumber: "9876500012", normalizedMobile: "9876500012", isDuplicate: true, eligible: false, category: "EXISTING_PARTNER_LEAD", alreadyYours: false },
      { mobileNumber: "9876500013", normalizedMobile: "9876500013", isDuplicate: true, eligible: false, category: "PROTECTED_LEAD_COLLISION", reason: "Customer has a booking." },
      { mobileNumber: "9876500014", normalizedMobile: "9876500014", isDuplicate: false, eligible: true, category: "NEW_LEAD" },
    ]);
    expect(rows.map((r) => [r.state, r.reason])).toEqual([
      ["existing", "Already in your leads."],
      ["duplicate", "Registered by another channel partner and still protected."],
      ["duplicate", "Customer has a booking."],
      ["ready", undefined],
    ]);
    expect(previewCounts(rows)).toEqual({ total: 4, ready: 1, existing: 1, duplicate: 2, invalid: 0 });
  });

  it("knows the partner's own lead from a backend that sends no alreadyYours flag", () => {
    // Seen on the phone: the deployed backend answered with the reason only.
    const rows = applyServerCheck(base(), [
      {
        mobileNumber: "9876500011",
        normalizedMobile: "9876500011",
        isDuplicate: true,
        eligible: false,
        category: "EXISTING_PARTNER_LEAD",
        reason: "You already registered this lead for Unassigned Project. Active protection is in place.",
      },
      {
        mobileNumber: "9876500012",
        normalizedMobile: "9876500012",
        isDuplicate: true,
        eligible: false,
        category: "EXISTING_PARTNER_LEAD",
        reason: "Lead is actively protected under another Channel Partner. Cannot be claimed.",
      },
    ]);
    expect(rows.slice(0, 2).map((r) => [r.state, r.reason])).toEqual([
      ["existing", "Already in your leads."],
      ["duplicate", "Registered by another channel partner and still protected."],
    ]);
  });

  it("reads each submit answer: imported, already yours, taken meanwhile, timeout, failure", () => {
    expect(submitOutcome({ success: true, leadId: "l1" as never, protectionDays: 30, protectionExpiresAt: 0, message: "" }).result).toBe("imported");
    const reason = "You already registered this lead for Unassigned Project. Active protection is in place.";
    expect(
      submitOutcome({ success: false, isDuplicate: true, error: "LEAD_DUPLICATE_BLOCKED", reason, message: reason }),
    ).toMatchObject({ result: "existing", resultMessage: "Already in your leads." });
    expect(
      submitOutcome({
        success: false,
        isDuplicate: true,
        error: "LEAD_DUPLICATE_BLOCKED",
        category: "EXISTING_PARTNER_LEAD",
        alreadyYours: false,
        reason: "Lead is actively protected under another Channel Partner.",
        message: "",
      }),
    ).toMatchObject({ result: "duplicate" });
    expect(submitOutcome(undefined, new Error("IMPORT_TIMEOUT"))).toMatchObject({ result: "pending" });
    expect(submitOutcome(undefined, new Error("[CONVEX M(cpLeads:submitLead)] Uncaught Error: Your account is on hold."))).toMatchObject({
      result: "failed",
      resultMessage: "Your account is on hold.",
    });
  });

  it("counts results from the rows and writes a report with masked numbers", () => {
    const rows: ImportRow[] = applyServerCheck(base(), [
      { mobileNumber: "9876500011", normalizedMobile: "9876500011", isDuplicate: true, eligible: false, category: "EXISTING_PARTNER_LEAD", alreadyYours: true },
    ]);
    rows[1] = { ...rows[1], result: "imported", resultMessage: "Imported and protected for 30 days." };
    rows[2] = { ...rows[2], result: "duplicate", resultMessage: "Registered by another channel partner and still protected." };
    rows[3] = { ...rows[3], result: "pending", resultMessage: "No answer" };
    expect(resultCounts(rows)).toEqual({ imported: 1, existing: 1, duplicate: 1, failed: 0, pending: 1, skipped: 0 });
    const report = importReportCsv(rows);
    expect(report.startsWith("﻿Row,Lead name,Mobile (masked)")).toBe(true);
    expect(report).toContain("2,Mine,98XXXXXX11,,Already in your leads,Already in your leads.");
    expect(report).toContain("3,Theirs,98XXXXXX12,,Imported,,");
    expect(report).not.toContain("9876500012");
    // The report itself is a valid CSV of every row.
    expect(parseDelimited(report).filter((r) => r.cells.some(Boolean))).toHaveLength(5);
  });
});

describe("Google Sheets", () => {
  it("turns a sheet link into its CSV export link, keeping the open tab", async () => {
    const { googleSheetExportUrl } = await import("../utils/leadImport/googleSheets");
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abc";
    expect(googleSheetExportUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=12345`)).toEqual({
      ok: true,
      id,
      gid: "12345",
      exportUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=12345`,
    });
    expect(googleSheetExportUrl(`https://docs.google.com/spreadsheets/d/${id}/edit`)).toMatchObject({
      ok: true,
      exportUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`,
    });
    expect(googleSheetExportUrl("https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml").ok).toBe(false);
    expect(googleSheetExportUrl("https://evil.example.com/spreadsheets/d/" + id).ok).toBe(false);
    expect(googleSheetExportUrl("not a link").ok).toBe(false);
  });

  it("treats Google's sign-in page and error statuses as access failures", async () => {
    const { googleExportProblem } = await import("../utils/leadImport/googleSheets");
    expect(googleExportProblem(200, "text/csv; charset=utf-8", "Lead Name,Phone")).toBeNull();
    expect(googleExportProblem(200, "text/html; charset=utf-8", "<!DOCTYPE html><html>")).toBe("access");
    expect(googleExportProblem(401, null, "")).toBe("access");
    expect(googleExportProblem(404, null, "")).toBe("not_found");
    expect(googleExportProblem(500, null, "")).toBe("unavailable");
  });
});
