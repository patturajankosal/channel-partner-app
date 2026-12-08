/**
 * Reading the first sheet of an .xlsx workbook as text, and writing a small workbook.
 *
 * Every cell is read as text. A number keeps all its digits, so a mobile number that
 * Excel shows as 9.19877E+11 is read as 919876543210 (as the web import does).
 */
import { isZip, readZip, writeZip } from "./zip";
import { utf8Decode, utf8Encode } from "./utf8";

export type SheetGrid = { rowNumber: number; cells: string[] }[];

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** XML text → plain text: entities, character references and Excel's _xHHHH_ escapes. */
export function xmlText(raw: string): string {
  return raw
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
      if (ref[0] === "#") {
        const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      return ENTITY[ref.toLowerCase()] ?? whole;
    })
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

const escapeXml = (text: string) =>
  text
    // Characters XML 1.0 does not allow, as Excel itself would drop them.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The text of every <t> in a fragment, skipping phonetic runs (<rPh>). */
function richText(fragment: string): string {
  const withoutPhonetic = fragment.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "");
  let text = "";
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  for (let m = re.exec(withoutPhonetic); m; m = re.exec(withoutPhonetic)) text += xmlText(m[1]);
  return text;
}

/**
 * A number as Excel stored it ("9.19876543210E11", "9876543210", "2500000.5") as the
 * digits a person would type. Whole numbers never become exponent notation.
 */
export function numberText(raw: string): string {
  const value = raw.trim();
  const m = /^([+-]?)(\d*)(?:\.(\d*))?[eE]([+-]?\d+)$/.exec(value);
  if (!m) return value;
  const [, sign, intPart, fracPart = "", expText] = m;
  let digits = intPart + fracPart;
  // Position of the decimal point within `digits`.
  let point = intPart.length + parseInt(expText, 10);
  const leadingZeros = digits.length - digits.replace(/^0+/, "").length;
  digits = digits.slice(leadingZeros);
  point -= leadingZeros;
  if (!digits) return "0";
  let out: string;
  if (point <= 0) out = "0." + "0".repeat(-point) + digits;
  else if (point >= digits.length) out = digits + "0".repeat(point - digits.length);
  else out = digits.slice(0, point) + "." + digits.slice(point);
  if (out.includes(".")) out = out.replace(/0+$/, "").replace(/\.$/, "");
  return sign === "-" ? "-" + out : out;
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? "";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function attribute(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag) ?? new RegExp(`\\s${name}='([^']*)'`).exec(tag);
  return m ? xmlText(m[1]) : undefined;
}

/** Resolves a relationship target against the part it belongs to (xl/workbook.xml). */
function partPath(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const segment of target.split("/")) {
    if (segment === "..") parts.pop();
    else if (segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

/**
 * The first sheet of an .xlsx workbook, as text cells by spreadsheet row number.
 * Throws `XLSX_NOT_WORKBOOK` for a file that is not an .xlsx workbook.
 */
export function readXlsxFirstSheet(bytes: Uint8Array): SheetGrid {
  if (!isZip(bytes)) throw new Error("XLSX_NOT_WORKBOOK");
  const isPart = (name: string) =>
    name === "xl/workbook.xml" ||
    name === "xl/_rels/workbook.xml.rels" ||
    name === "xl/sharedStrings.xml" ||
    /^xl\/worksheets\/[^/]+\.xml$/.test(name);
  const files = readZip(bytes, isPart);
  const text = (name: string) => {
    const data = files.get(name);
    return data ? utf8Decode(data) : undefined;
  };
  const workbook = text("xl/workbook.xml");
  if (!workbook) throw new Error("XLSX_NOT_WORKBOOK");

  // First sheet in workbook order → its part through the workbook relationships.
  const firstSheet = /<(?:\w+:)?sheet\b[^>]*>/.exec(workbook)?.[0];
  const relId = firstSheet ? attribute(firstSheet, "r:id") ?? attribute(firstSheet, "[\\w]+:id") : undefined;
  let sheetPath = "xl/worksheets/sheet1.xml";
  const rels = text("xl/_rels/workbook.xml.rels");
  if (relId && rels) {
    const relRe = /<(?:\w+:)?Relationship\b[^>]*>/g;
    for (let m = relRe.exec(rels); m; m = relRe.exec(rels)) {
      if (attribute(m[0], "Id") === relId) {
        const target = attribute(m[0], "Target");
        if (target) sheetPath = partPath("xl/workbook.xml", target);
        break;
      }
    }
  }
  const sheet = text(sheetPath) ?? text([...files.keys()].find((n) => n.startsWith("xl/worksheets/")) ?? "");
  if (!sheet) throw new Error("XLSX_NOT_WORKBOOK");

  const shared: string[] = [];
  const sharedXml = text("xl/sharedStrings.xml");
  if (sharedXml) {
    const siRe = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
    for (let m = siRe.exec(sharedXml); m; m = siRe.exec(sharedXml)) shared.push(m[1] ? richText(m[1]) : "");
  }

  const grid: SheetGrid = [];
  const rowRe = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
  let lastRow = 0;
  for (let rm = rowRe.exec(sheet); rm; rm = rowRe.exec(sheet)) {
    const rowNumber = Number(attribute(` ${rm[1]}`, "r")) || lastRow + 1;
    lastRow = rowNumber;
    const cells: string[] = [];
    const body = rm[2] ?? "";
    const cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    let lastCol = -1;
    for (let cm = cellRe.exec(body); cm; cm = cellRe.exec(body)) {
      const attrs = ` ${cm[1]}`;
      const ref = attribute(attrs, "r");
      const col = ref ? columnIndex(ref) : lastCol + 1;
      lastCol = col;
      const type = attribute(attrs, "t") ?? "n";
      const inner = cm[2] ?? "";
      const v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
      let value = "";
      if (type === "s") value = v !== undefined ? shared[Number(v)] ?? "" : "";
      else if (type === "inlineStr") value = richText(/<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/.exec(inner)?.[1] ?? "");
      else if (type === "b") value = v === "1" ? "TRUE" : v === "0" ? "FALSE" : "";
      else if (type === "n") value = v !== undefined ? numberText(xmlText(v)) : "";
      else value = v !== undefined ? xmlText(v) : ""; // str (formula text), e (error), d (ISO date)
      if (col >= 0 && col < 200) cells[col] = value.trim();
    }
    grid.push({ rowNumber, cells: Array.from(cells, (c) => c ?? "") });
  }
  return grid;
}

// ── Writing ─────────────────────────────────────────────────────────────────

export type WorkbookSheet = {
  name: string;
  rows: string[][];
  /** Column widths in characters. */
  widths?: number[];
  /** Rows (0-based) shown in bold, such as headings. */
  boldRows?: number[];
};

const columnName = (index: number) => {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

/**
 * A workbook whose cells are all text (inline strings with the "@" text format), so a
 * phone number typed into the sheet stays text in Excel, Google Sheets and Numbers.
 */
export function writeXlsx(sheets: WorkbookSheet[]): Uint8Array {
  const file = (name: string, xml: string) => ({ name, data: utf8Encode(xml) });
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rns = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

  const sheetXml = (sheet: WorkbookSheet) => {
    const bold = new Set(sheet.boldRows ?? []);
    const width = Math.max(1, ...sheet.rows.map((r) => r.length));
    const cols = sheet.widths?.length
      ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1" style="1"/>`).join("")}</cols>`
      : "";
    const rows = sheet.rows
      .map((row, r) => {
        const cells = row
          .map((value, c) =>
            value === ""
              ? ""
              : `<c r="${columnName(c)}${r + 1}" t="inlineStr" s="${bold.has(r) ? 2 : 1}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`,
          )
          .join("");
        return `<row r="${r + 1}">${cells}</row>`;
      })
      .join("");
    const dimension = `A1:${columnName(width - 1)}${Math.max(1, sheet.rows.length)}`;
    return `${head}<worksheet ${ns} ${rns}><dimension ref="${dimension}"/><sheetViews><sheetView workbookViewId="0"${
      sheets[0] === sheet ? ' tabSelected="1"' : ""
    }><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
  };

  const names = sheets.map((s) => s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  return writeZip([
    file(
      "[Content_Types].xml",
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join("")}</Types>`,
    ),
    file(
      "_rels/.rels",
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    file(
      "xl/workbook.xml",
      `${head}<workbook ${ns} ${rns}><bookViews><workbookView activeTab="0"/></bookViews><sheets>${names
        .map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ),
    file(
      "xl/_rels/workbook.xml.rels",
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    file(
      "xl/styles.xml",
      `${head}<styleSheet ${ns}><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
    ...sheets.map((sheet, i) => file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheet))),
  ]);
}
