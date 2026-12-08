/**
 * Importing a Google Sheet without a Google sign-in: the app has no Google integration, so
 * a sheet is read through its own CSV export link, which works only when the sheet is shared
 * as "Anyone with the link". Any other sheet is exported by the partner and picked as a file.
 */

export const GOOGLE_SHEETS_EXPORT_STEPS = [
  "Open the sheet in Google Sheets.",
  "Tap ⋮ (or File) → Share & export → Download as → Microsoft Excel (.xlsx) or CSV.",
  "Come back here and choose the downloaded file.",
];

export const GOOGLE_SHEETS_ACCESS_HELP =
  "This sheet is not shared for link access. In Google Sheets choose Share → General access → Anyone with the link (Viewer) and try again, or download it as Excel (.xlsx) or CSV and choose the file.";

export type GoogleSheetLink = { ok: true; id: string; gid?: string; exportUrl: string } | { ok: false; error: string };

/** The CSV export URL of a Google Sheets link (the tab in the link, else the first tab). */
export function googleSheetExportUrl(input: string): GoogleSheetLink {
  // Parsed by hand: React Native's URL does not implement every property on every release.
  const m = /^https:\/\/docs\.google\.com(\/[^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i.exec(input.trim());
  if (!m) {
    return /^https?:\/\//i.test(input.trim())
      ? { ok: false, error: "This is not a Google Sheets link. It should start with https://docs.google.com/spreadsheets/." }
      : { ok: false, error: "Paste the full link of the sheet, starting with https://docs.google.com/spreadsheets/." };
  }
  const [, path, query = "", hash = ""] = m;
  if (/^\/spreadsheets\/d\/e\//.test(path))
    return { ok: false, error: "This is a 'Publish to web' link. Use the sheet's own link (Share → Copy link) instead." };
  const id = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{20,})/.exec(path)?.[1];
  if (!id) return { ok: false, error: "This link does not point to a Google Sheet. Use Share → Copy link in Google Sheets." };
  const gid = /[#&]gid=(\d+)/.exec(hash)?.[1] ?? /[?&]gid=(\d+)/.exec(query)?.[1];
  const exportUrl = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
  return { ok: true, id, gid, exportUrl };
}

export type GoogleExportProblem = "access" | "not_found" | "unavailable" | null;

/**
 * What a response from the export link means. Google answers a private sheet with its
 * sign-in page (HTML) rather than an error status, so HTML is an access failure too.
 */
export function googleExportProblem(status: number, contentType: string | null, body: string): GoogleExportProblem {
  if (status === 401 || status === 403) return "access";
  if (status === 404) return "not_found";
  if (status < 200 || status >= 300) return "unavailable";
  const type = (contentType ?? "").toLowerCase();
  if (type.includes("text/html") || /^\s*<(!doctype html|html)/i.test(body)) return "access";
  return null;
}

export function googleExportMessage(problem: Exclude<GoogleExportProblem, null>): string {
  switch (problem) {
    case "access":
      return GOOGLE_SHEETS_ACCESS_HELP;
    case "not_found":
      return "Google Sheets could not find this sheet or tab. Check the link, or download the sheet and choose the file.";
    default:
      return "Google Sheets did not answer. Check your connection and try again, or download the sheet and choose the file.";
  }
}
