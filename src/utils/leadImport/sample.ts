/**
 * "Download sample Excel sheet": the web template's columns with one sample row, how to
 * fill each column, and the active projects a row may name.
 *
 * The first sheet is the one an import reads, so the file can be filled in and imported
 * as it is. The sample row itself is recognised and never imported (rows.ts).
 */
import type { MmsProject } from "../../types/api";
import { TEMPLATE_COLUMNS } from "./columns";
import { writeXlsx } from "./xlsx";

export const SAMPLE_FILE_NAME = "Manju_Lead_Import_Sample.xlsx";
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function buildSampleWorkbook(projects: Pick<MmsProject, "name" | "location" | "status">[]): Uint8Array {
  const guide = [
    ["How to fill the Leads sheet"],
    ["Required: Lead Name and Phone Number. Every other column is optional and may be left blank or deleted."],
    ["Keep the heading row. One customer per row. A phone number may appear only once in the file."],
    ["Project is optional. If you enter one, copy its name from the Projects sheet. Leave it blank if it is not decided."],
    ["Replace or delete the sample row before importing; it is never imported."],
    ["Up to 500 leads per file. Save as Excel (.xlsx) or CSV."],
    [],
    ["Column", "Required?", "How to fill it", "Example"],
    ...TEMPLATE_COLUMNS.map((column) => [
      column.header.replace(/\s*(\*|\(Optional\))$/, ""),
      column.header.endsWith("*") ? "Required" : "Optional",
      column.guide,
      column.example,
    ]),
  ];
  const projectRows = projects.length
    ? projects.map((p) => [p.name, p.location ?? "", p.status.toUpperCase()])
    : [["The project list could not be loaded. Leave Project blank, or check the project name in the app."]];

  return writeXlsx([
    {
      name: "Leads",
      rows: [TEMPLATE_COLUMNS.map((c) => c.header), TEMPLATE_COLUMNS.map((c) => c.sample)],
      widths: TEMPLATE_COLUMNS.map((c) => c.width),
      boldRows: [0],
    },
    { name: "Instructions", rows: guide, widths: [30, 12, 70, 32], boldRows: [0, 7] },
    { name: "Projects", rows: [["Project Name", "Location", "Status"], ...projectRows], widths: [36, 30, 14], boldRows: [0] },
  ]);
}
