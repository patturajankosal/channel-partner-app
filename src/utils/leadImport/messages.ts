/**
 * What the partner is told when a whole file cannot be imported, or an import does not
 * finish cleanly. The web import page uses the same wording.
 */
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_ROWS } from "./rows";

export type ImportProblem =
  | { kind: "unsupported" }
  | { kind: "xls" }
  | { kind: "too_large" }
  | { kind: "too_many_rows"; rows: number }
  | { kind: "no_rows" }
  | { kind: "missing_headings"; missing: string[] }
  | { kind: "unreadable" };

export function importProblemMessage(fileName: string, problem: ImportProblem): string {
  const file = `"${fileName}"`;
  switch (problem.kind) {
    case "unsupported":
      return `${file} is not a CSV or Excel file. Choose a .csv or .xlsx file.`;
    case "xls":
      return `${file} is in the old Excel 97-2003 format (.xls). Open it in Excel or Google Sheets, save it as Excel (.xlsx) or CSV, and choose it again.`;
    case "too_large":
      return `${file} is larger than ${Math.round(MAX_IMPORT_FILE_BYTES / (1024 * 1024))} MB. Remove extra sheets, images or columns, or split it into smaller files.`;
    case "too_many_rows":
      return `${file} has ${problem.rows} lead rows. Up to ${MAX_IMPORT_ROWS} can be imported at a time: split it into files of ${MAX_IMPORT_ROWS} rows or fewer.`;
    case "no_rows":
      return `${file} has no lead rows. Add at least one customer below the heading row.`;
    case "missing_headings":
      return `${file} has no ${problem.missing.join(" and no ")} column. The first row must hold the headings (Lead Name, Phone Number); download the sample Excel sheet to see them.`;
    case "unreadable":
      return `${file} could not be read. Check that it opens in Excel or Google Sheets, save it again as .xlsx or CSV, and choose it again.`;
  }
}

export const SERVER_CHECK_FAILED =
  "The server could not be reached to check for duplicates. You can still import: every row is checked again on the server as it is saved.";

export function partialImportMessage(imported: number, attempted: number, pending: number): string {
  if (pending > 0)
    return `${imported} of ${attempted} leads were imported. ${pending} got no answer from the server in time and may still be saved: check My Leads before importing them again.`;
  return `${imported} of ${attempted} leads were imported. The rest were not: see each row's reason below and in the report.`;
}
