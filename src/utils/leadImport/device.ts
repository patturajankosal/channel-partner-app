/**
 * Files on the phone for the lead import: reading a picked file, saving the sample and the
 * report, opening them in another app, and reading a shared Google Sheet.
 *
 * Uses only modules already in the app (expo-file-system and React Native's Share):
 * - Android: "Save to phone" lets the partner choose a folder (such as Downloads);
 *   "Open" hands the file to a spreadsheet app, from which it can be shared on.
 * - iOS: the share sheet offers Save to Files, Excel, Numbers, Mail, WhatsApp and more.
 */
import { Share } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { googleExportMessage, googleExportProblem } from "./googleSheets";
import { utf8Encode } from "./utf8";

export async function readFileBytes(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

/** A fresh file in the app's cache, for opening or sharing. */
export async function writeCacheFile(name: string, content: Uint8Array | string): Promise<File> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(typeof content === "string" ? utf8Encode(content) : content);
  return file;
}

/** Android: the partner picks a folder and the file is saved there. */
export async function saveToChosenFolder(
  name: string,
  mimeType: string,
  content: Uint8Array | string,
): Promise<"saved" | "cancelled"> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return "cancelled";
  }
  if (!folder) return "cancelled";
  const file = folder.createFile(name, mimeType);
  await file.write(typeof content === "string" ? utf8Encode(content) : content);
  return "saved";
}

/** Opens the file in an app that can show it. Throws `NO_APP_TO_OPEN` when there is none. */
export async function openFile(file: File, mimeType: string, title: string): Promise<void> {
  if (!(await File.canPreview(file, { mimeType }))) throw new Error("NO_APP_TO_OPEN");
  await File.preview(file, { mimeType, title });
}

/** iOS share sheet for a file (includes Save to Files). */
export async function shareFileIos(file: File, title: string): Promise<void> {
  await Share.share({ url: file.uri, title });
}

/** Shares text (the import report) through any app; works on both platforms. */
export async function shareText(text: string, title: string): Promise<void> {
  await Share.share({ message: text, title });
}

/** Reads a Google Sheet shared as "Anyone with the link" through its CSV export. */
export async function fetchGoogleSheetCsv(exportUrl: string, maxBytes: number, timeoutMs = 20000): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(exportUrl, { signal: controller.signal, headers: { Accept: "text/csv" } });
  } catch {
    throw new Error(googleExportMessage("unavailable"));
  } finally {
    clearTimeout(timer);
  }
  const text = await response.text();
  const problem = googleExportProblem(response.status, response.headers.get("content-type"), text.slice(0, 200));
  if (problem) throw new Error(googleExportMessage(problem));
  const bytes = utf8Encode(text);
  if (bytes.length > maxBytes) throw new Error("FILE_TOO_LARGE");
  return bytes;
}
