/**
 * Which column holds which lead detail, and reading an import file into rows.
 *
 * Same headings, aliases and template columns as the web portal
 * (R:\channel-partner\features\leads\import-columns.ts), so a file prepared for one imports
 * the same way in the other. Only the lead name and the phone number are required; every
 * other column may be missing, in any order.
 */
import { parseDelimited } from "./csv";
import { readXlsxFirstSheet, type SheetGrid } from "./xlsx";
import { utf8Decode } from "./utf8";

export type ImportField =
  | "name"
  | "mobile"
  | "project"
  | "alternate"
  | "email"
  | "location"
  | "propertyType"
  | "requirement"
  | "budget"
  | "temperature"
  | "source"
  | "executive"
  | "remarks";

export type ImportColumns = Partial<Record<ImportField, number>>;

/** Template columns in order (as the web template). `*` marks the two required ones. */
export const TEMPLATE_COLUMNS: { header: string; width: number; guide: string; example: string; sample: string }[] = [
  { header: "Lead Name *", width: 24, guide: "Required. The customer's full name.", example: "Customer's full name", sample: "Sample Customer" },
  { header: "Phone Number *", width: 20, guide: "Required. 10-digit Indian mobile number starting with 6, 7, 8 or 9.", example: "9XXXXXXXXX", sample: "9000000000" },
  { header: "Project (Optional)", width: 34, guide: "Optional. Copy a name from the Projects sheet, or leave it blank.", example: "A name from the projects sheet", sample: "" },
  { header: "Alternate Number (Optional)", width: 26, guide: "Optional. A different 10-digit mobile number.", example: "8XXXXXXXXX", sample: "" },
  { header: "Email (Optional)", width: 28, guide: "Optional. A valid email address.", example: "name@domain.com", sample: "customer@example.com" },
  { header: "Location / City (Optional)", width: 24, guide: "Optional.", example: "City or area", sample: "Chennai" },
  { header: "Property Type (Optional)", width: 24, guide: "Optional.", example: "Plot, villa or apartment", sample: "Plot" },
  { header: "Requirement / BHK (Optional)", width: 28, guide: "Optional.", example: "What the customer is looking for", sample: "1200 sq ft plot" },
  { header: "Budget (Optional)", width: 20, guide: "Optional.", example: "Budget range", sample: "40-50 Lakhs" },
  { header: "Lead Temperature (Optional)", width: 26, guide: "Optional.", example: "Hot, warm or cold", sample: "Warm" },
  { header: "Notes / Remarks (Optional)", width: 36, guide: "Optional.", example: "Anything the team should know", sample: "Sample row: replace it with your customer, or delete it." },
];

/** Most specific first: "Project Name" is a project and "Alternate Phone" an alternate number. */
const HEADINGS: [ImportField, string[]][] = [
  ["alternate", ["alternatenumber", "alternatemobile", "alternatephone", "alternate", "altphone", "altmobile", "altnumber", "secondaryphone", "secondarymobile"]],
  ["email", ["email", "emailid", "emailaddress", "mail"]],
  ["executive", ["executivename", "salesexecutive", "assignedexecutive", "executive"]],
  ["project", ["preferredproject", "preferredprojectname", "projectname", "project", "propertyname"]],
  ["propertyType", ["propertytype", "plottype", "type"]],
  ["requirement", ["requirementbhk", "requirement", "bhk", "buyingtimeline", "timeline"]],
  ["budget", ["budget", "budgetrange", "pricerange"]],
  ["temperature", ["leadtemperature", "temperature", "leadpriority", "priority", "leadstatus"]],
  ["source", ["leadsource", "source", "channel"]],
  ["remarks", ["notesremarks", "notes", "remarks", "comments", "description"]],
  ["location", ["locationcity", "customerlocation", "location", "city", "address"]],
  ["name", ["leadname", "customername", "clientname", "contactname", "fullname", "contactperson", "name"]],
  ["mobile", ["mobilenumber", "phonenumber", "mobileno", "phoneno", "primarymobile", "contactnumber", "contactno", "mobile", "phone", "whatsapp", "contact"]],
];

const normalizeHeading = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/(optional|required|mandatory)/g, "");

export function mapImportColumns(headers: string[]): ImportColumns {
  const names = headers.map(normalizeHeading);
  const taken = new Set<number>();
  const columns: ImportColumns = {};
  const claim = (field: ImportField, matches: (heading: string, candidate: string) => boolean, candidates: string[]) => {
    if (columns[field] !== undefined) return;
    for (const candidate of candidates) {
      const index = names.findIndex((name, i) => !taken.has(i) && name !== "" && matches(name, candidate));
      if (index >= 0) {
        columns[field] = index;
        taken.add(index);
        return;
      }
    }
  };
  for (const [field, candidates] of HEADINGS) claim(field, (name, candidate) => name === candidate, candidates);
  for (const [field, candidates] of HEADINGS) claim(field, (name, candidate) => name.includes(candidate), candidates);
  return columns;
}

/** The required columns a file does not have, as the user knows them. */
export function missingRequiredColumns(columns: ImportColumns): string[] {
  const missing: string[] = [];
  if (columns.name === undefined) missing.push("Lead Name");
  if (columns.mobile === undefined) missing.push("Phone Number");
  return missing;
}

export interface ImportSheet {
  headers: string[];
  /** Rows with at least one value; `rowNumber` is the row as the spreadsheet shows it. */
  rows: { rowNumber: number; cells: string[] }[];
}

export type ImportFileKind = "csv" | "xlsx" | "xls" | "unsupported";

/** What a picked file is, from its name and type, and from its first bytes when given. */
export function importFileKind(name: string, mimeType?: string | null, firstBytes?: Uint8Array): ImportFileKind {
  const ext = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  const mime = (mimeType ?? "").toLowerCase();
  if (firstBytes && firstBytes.length >= 4) {
    if (firstBytes[0] === 0x50 && firstBytes[1] === 0x4b) return ext === ".xlsx" || ext === "" || mime.includes("spreadsheetml") ? "xlsx" : ext === ".csv" ? "unsupported" : "xlsx";
    // OLE2 compound file: the old Excel 97–2003 format.
    if (firstBytes[0] === 0xd0 && firstBytes[1] === 0xcf && firstBytes[2] === 0x11 && firstBytes[3] === 0xe0) return "xls";
  }
  if (ext === ".xlsx" || mime.includes("spreadsheetml")) return "xlsx";
  if (ext === ".xls" || mime === "application/vnd.ms-excel") return "xls";
  if ([".csv", ".tsv", ".txt"].includes(ext) || mime.startsWith("text/") || mime.includes("csv")) return "csv";
  return "unsupported";
}

/** Rows of a grid: the first row holds the headings; blank rows are dropped. */
export function toImportSheet(grid: SheetGrid): ImportSheet | null {
  const first = grid.findIndex((row) => row.cells.some((cell) => cell !== ""));
  if (first < 0) return null;
  return {
    headers: grid[first].cells.map((c) => c.trim()),
    rows: grid.slice(first + 1).filter((row) => row.cells.some((cell) => cell.trim() !== "")),
  };
}

/** Reads a CSV text or .xlsx workbook. Throws `XLSX_NOT_WORKBOOK` / `ZIP_*` for a damaged workbook. */
export function readImportFile(kind: "csv" | "xlsx", bytes: Uint8Array): ImportSheet | null {
  const grid = kind === "xlsx" ? readXlsxFirstSheet(bytes) : parseDelimited(utf8Decode(bytes));
  return toImportSheet(grid);
}
