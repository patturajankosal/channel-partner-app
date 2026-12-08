/**
 * Delimited text (CSV, or tab / semicolon separated) as spreadsheet rows.
 *
 * RFC 4180 quoting: a quoted field may hold the delimiter, line breaks and doubled quotes.
 * A byte order mark is dropped, CRLF / LF / CR all end a row, and each row keeps the line
 * number a spreadsheet app shows for it (a field with line breaks still counts as one row).
 */
import type { SheetGrid } from "./xlsx";

/** The delimiter of the heading line: the one of , ; tab that occurs most outside quotes. */
export function detectDelimiter(text: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { ",": 0, "\t": 0, ";": 0 };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  if (counts["\t"] > counts[","] && counts["\t"] >= counts[";"]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

export function parseDelimited(input: string, delimiter = detectDelimiter(input.replace(/^﻿/, ""))): SheetGrid {
  const text = input.replace(/^﻿/, "");
  const rows: SheetGrid = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldWasQuoted = false;
  let rowNumber = 1;

  const endField = () => {
    row.push(fieldWasQuoted ? field : field.trim());
    field = "";
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    rows.push({ rowNumber, cells: row.map((c) => c.trim()) });
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.trim() === "" && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
      field = "";
    } else if (ch === delimiter) {
      endField();
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
      rowNumber += 1;
    } else {
      field += ch;
    }
  }
  if (inQuotes || field !== "" || row.length > 0) endRow();
  return rows;
}
