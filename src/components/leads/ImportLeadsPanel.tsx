/**
 * New lead → Import leads.
 *
 * 1. Choose: a CSV or Excel file, or a Google Sheet (shared link, or exported and picked).
 *    The sample Excel sheet shows the columns; only Lead Name and Phone Number are required.
 * 2. Preview: every row of the file with its result: ready, already in your leads,
 *    duplicate, or needs fixing (spreadsheet row number, name, masked mobile, reason, fix).
 *    Duplicates and protection come from the server (cpLeads:checkLeadDuplicatesBatch).
 * 3. Import: after confirmation, only the ready rows are sent, one by one, through
 *    cpLeads:submitLead (the manual entry path), which checks every rule again as it saves.
 * 4. Results from the server's answers, with a report to share or save.
 */
import React, { useMemo, useRef, useState, useEffect } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useConvex } from "convex/react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Link2,
  RotateCcw,
  Share2,
  Table2,
} from "lucide-react-native";
import { fn } from "../../api/functions";
import { useSubmitLead } from "../../api/hooks";
import type { Id, MmsProject } from "../../types/api";
import {
  AppButton,
  AppInput,
  AppText,
  BottomSheetModal,
  ConfirmDialog,
  FilterChips,
  MetricTile,
  NoticeBanner,
  SectionCard,
  StatusChip,
  useToast,
  type ChipTone,
} from "../ui";
import { useTheme } from "../../theme/ThemeProvider";
import {
  importFileKind,
  mapImportColumns,
  missingRequiredColumns,
  readImportFile,
} from "../../utils/leadImport/columns";
import {
  fetchGoogleSheetCsv,
  openFile,
  readFileBytes,
  saveToChosenFolder,
  shareFileIos,
  shareText,
  writeCacheFile,
} from "../../utils/leadImport/device";
import { GOOGLE_SHEETS_EXPORT_STEPS, googleSheetExportUrl } from "../../utils/leadImport/googleSheets";
import {
  importProblemMessage,
  partialImportMessage,
  SERVER_CHECK_FAILED,
  type ImportProblem,
} from "../../utils/leadImport/messages";
import {
  applyServerCheck,
  checkImportRows,
  importReportCsv,
  maskMobile,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  NO_PROJECT,
  previewCounts,
  resultCounts,
  SERVER_CHECK_BATCH,
  serverCheckRequest,
  submitOutcome,
  NOT_SENT_AFTER_REVOKE,
  type ImportRow,
} from "../../utils/leadImport/rows";
import { buildSampleWorkbook, SAMPLE_FILE_NAME, XLSX_MIME } from "../../utils/leadImport/sample";

type Stage = "choose" | "reading" | "preview" | "importing" | "done";
type Filter = "all" | "ready" | "blocked" | "imported";
type SourceSheet = null | "google" | "sample";

const ROW_PAGE = 40;
const SUBMIT_TIMEOUT_MS = 30000;

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("IMPORT_TIMEOUT")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

const rowChip = (row: ImportRow): { label: string; tone: ChipTone } => {
  switch (row.result) {
    case "imported":
      return { label: "Imported", tone: "green" };
    case "existing":
      return { label: "Already yours", tone: "blue" };
    case "duplicate":
      return { label: "Duplicate", tone: "amber" };
    case "failed":
      return { label: "Failed", tone: "red" };
    case "pending":
      return { label: "Pending", tone: "violet" };
  }
  switch (row.state) {
    case "ready":
      return { label: "Ready", tone: "green" };
    case "existing":
      return { label: "Already yours", tone: "blue" };
    case "duplicate":
      return { label: "Duplicate", tone: "amber" };
    default:
      return { label: "Needs fixing", tone: "red" };
  }
};

export function ImportLeadsPanel({
  partnerId,
  canSubmitLeads,
  projects,
  projectsLoaded,
  projectsLoading,
  initialDays,
  onViewLeads,
}: {
  partnerId: Id<"channelPartners"> | null | undefined;
  canSubmitLeads: boolean;
  projects: MmsProject[];
  projectsLoaded: boolean;
  /** The active project list is still being fetched: the sample and the checks wait for it. */
  projectsLoading: boolean;
  initialDays: number;
  onViewLeads: () => void;
}) {
  const { colors } = useTheme();
  const toast = useToast();
  const convex = useConvex();
  const submitLead = useSubmitLead();
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const [stage, setStage] = useState<Stage>("choose");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [serverCheckFailed, setServerCheckFailed] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [filter, setFilter] = useState<Filter>("all");
  const [visibleRows, setVisibleRows] = useState(ROW_PAGE);
  const [sheet, setSheet] = useState<SourceSheet>(null);
  const [confirming, setConfirming] = useState(false);
  const [googleLink, setGoogleLink] = useState("");
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  /** The server's refusal when lead permission ended during the import; null otherwise. */
  const [accessRevoked, setAccessRevoked] = useState<string | null>(null);

  const counts = useMemo(() => previewCounts(rows), [rows]);
  const results = useMemo(() => resultCounts(rows), [rows]);
  const attempted = useMemo(() => rows.filter((r) => r.result).length, [rows]);

  const reset = () => {
    setAccessRevoked(null);
    setStage("choose");
    setRows([]);
    setFileName("");
    setProblem(null);
    setServerCheckFailed(false);
    setFilter("all");
    setVisibleRows(ROW_PAGE);
  };

  const fail = (name: string, p: ImportProblem) => {
    setStage("choose");
    setRows([]);
    setProblem(importProblemMessage(name, p));
  };

  /** Reads, checks on the phone, then asks the server about every row that passed. */
  const processBytes = async (name: string, kind: "csv" | "xlsx", bytes: Uint8Array) => {
    setFileName(name);
    setProblem(null);
    setServerCheckFailed(false);
    setFilter("all");
    setVisibleRows(ROW_PAGE);
    setStage("reading");
    let sheetData;
    try {
      sheetData = readImportFile(kind, bytes);
    } catch {
      return fail(name, { kind: "unreadable" });
    }
    if (!sheetData || sheetData.rows.length === 0) return fail(name, { kind: "no_rows" });
    const columns = mapImportColumns(sheetData.headers);
    const missing = missingRequiredColumns(columns);
    if (missing.length) return fail(name, { kind: "missing_headings", missing });
    if (sheetData.rows.length > MAX_IMPORT_ROWS) return fail(name, { kind: "too_many_rows", rows: sheetData.rows.length });

    let checked = checkImportRows(sheetData, columns, projects, projectsLoaded);
    const toAsk = checked.filter((r) => r.state === "ready");
    if (partnerId && toAsk.length) {
      setProgress({ done: 0, total: toAsk.length });
      try {
        for (let i = 0; i < toAsk.length; i += SERVER_CHECK_BATCH) {
          const batch = toAsk.slice(i, i + SERVER_CHECK_BATCH);
          const res = await withTimeout(
            convex.query(fn.leads.checkDuplicatesBatch, { channelPartnerId: partnerId, leads: batch.map(serverCheckRequest) }),
            SUBMIT_TIMEOUT_MS,
          );
          checked = applyServerCheck(checked, Array.isArray(res) ? res : []);
          if (!mounted.current) return;
          setProgress({ done: Math.min(i + batch.length, toAsk.length), total: toAsk.length });
        }
      } catch {
        setServerCheckFailed(true);
      }
    }
    if (!mounted.current) return;
    setRows(checked);
    setStage("preview");
  };

  const pickFile = async (accept: "csv" | "excel" | "any") => {
    setSheet(null);
    if (!canSubmitLeads) return;
    // The file's content decides how it is read; the type list only filters the picker.
    // Files shared through chat apps often arrive as application/octet-stream.
    const types = {
      csv: ["text/csv", "text/comma-separated-values", "application/csv", "text/plain", "text/tab-separated-values", "application/octet-stream"],
      excel: [XLSX_MIME, "application/vnd.ms-excel", "application/octet-stream"],
      any: ["text/csv", "text/comma-separated-values", "application/csv", "text/plain", XLSX_MIME, "application/vnd.ms-excel", "application/octet-stream"],
    }[accept];
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: types,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const name = asset.name || "file";
      if (asset.size && asset.size > MAX_IMPORT_FILE_BYTES) return fail(name, { kind: "too_large" });
      setStage("reading");
      setFileName(name);
      const bytes = await readFileBytes(asset.uri);
      if (bytes.length > MAX_IMPORT_FILE_BYTES) return fail(name, { kind: "too_large" });
      const kind = importFileKind(name, asset.mimeType, bytes.subarray(0, 8));
      if (kind === "xls") return fail(name, { kind: "xls" });
      if (kind === "unsupported") return fail(name, { kind: "unsupported" });
      await processBytes(name, kind, bytes);
    } catch {
      fail(fileName || "The file", { kind: "unreadable" });
    }
  };

  const importGoogleLink = async () => {
    const link = googleSheetExportUrl(googleLink);
    if (!link.ok) {
      setGoogleError(link.error);
      return;
    }
    setGoogleError(null);
    setBusyAction("google");
    try {
      const bytes = await fetchGoogleSheetCsv(link.exportUrl, MAX_IMPORT_FILE_BYTES);
      setSheet(null);
      await processBytes("Google Sheet", "csv", bytes);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setGoogleError(message === "FILE_TOO_LARGE" ? importProblemMessage("The Google Sheet", { kind: "too_large" }) : message);
    } finally {
      setBusyAction(null);
    }
  };

  const sampleBytes = () => buildSampleWorkbook(projects);

  const saveSample = async () => {
    setBusyAction("sample-save");
    try {
      const outcome = await saveToChosenFolder(SAMPLE_FILE_NAME, XLSX_MIME, sampleBytes());
      if (outcome === "saved") {
        setSheet(null);
        toast.success("Sample saved", `${SAMPLE_FILE_NAME} is in the folder you chose.`);
      }
    } catch {
      toast.error("Couldn't save the sample", "Choose another folder, such as Downloads, and try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const openSample = async () => {
    setBusyAction("sample-open");
    try {
      const file = await writeCacheFile(SAMPLE_FILE_NAME, sampleBytes());
      if (Platform.OS === "ios") await shareFileIos(file, SAMPLE_FILE_NAME);
      else await openFile(file, XLSX_MIME, SAMPLE_FILE_NAME);
      setSheet(null);
    } catch (err) {
      toast.error(
        Platform.OS === "ios" ? "Couldn't share the sample" : "No app to open Excel files",
        Platform.OS === "ios"
          ? "Try again in a moment."
          : "Install Google Sheets or Microsoft Excel, or use Save to phone.",
      );
    } finally {
      setBusyAction(null);
    }
  };

  const shareReport = async () => {
    const csv = importReportCsv(rows);
    const name = `Lead_Import_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      if (Platform.OS === "ios") await shareFileIos(await writeCacheFile(name, csv), name);
      else await shareText(csv, name);
    } catch {
      toast.error("Couldn't share the report", "Try again in a moment.");
    }
  };

  const saveReport = async () => {
    const name = `Lead_Import_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      const outcome = await saveToChosenFolder(name, "text/csv", importReportCsv(rows));
      if (outcome === "saved") toast.success("Report saved", `${name} is in the folder you chose.`);
    } catch {
      toast.error("Couldn't save the report", "Choose another folder, such as Downloads, and try again.");
    }
  };

  /** Sends the ready rows one by one; each answer from the server becomes that row's result. */
  const runImport = async () => {
    setConfirming(false);
    if (!partnerId || !canSubmitLeads) return;
    const ready = rows.filter((r) => r.state === "ready");
    if (!ready.length) return;
    setStage("importing");
    setProgress({ done: 0, total: ready.length });
    let current = rows;
    let stoppedByRevoke = false;
    setAccessRevoked(null);
    for (let i = 0; i < ready.length; i++) {
      const row = ready[i];
      let outcome;
      try {
        const res = await withTimeout(
          submitLead({
            channelPartnerId: partnerId,
            leadName: row.leadName,
            mobileNumber: row.mobile,
            alternateNumber: row.alternateNumber,
            email: row.email,
            location: row.location,
            budget: row.budget,
            requirement: row.requirement,
            propertyType: row.propertyType,
            preferredProjectId: row.projectId || NO_PROJECT.id,
            preferredProjectName: row.projectId ? row.projectName : NO_PROJECT.name,
            source: "channel_partner",
            executiveName: row.executiveName,
            remarks: row.remarks,
          }),
          SUBMIT_TIMEOUT_MS,
        );
        outcome = submitOutcome(res);
      } catch (err) {
        outcome = submitOutcome(undefined, err);
      }
      const { accessRevoked: revoked, ...rowOutcome } = outcome;
      current = current.map((r) => (r.rowNumber === row.rowNumber ? { ...r, ...rowOutcome } : r));
      if (revoked) {
        // Lead permission ended mid-import: every later row would be refused the same way.
        const unsent = new Set(ready.slice(i + 1).map((r) => r.rowNumber));
        current = current.map((r) => (unsent.has(r.rowNumber) ? { ...r, ...NOT_SENT_AFTER_REVOKE } : r));
      }
      if (!mounted.current) return;
      setRows(current);
      setProgress({ done: i + 1, total: ready.length });
      if (revoked) {
        stoppedByRevoke = true;
        setAccessRevoked(rowOutcome.reason ?? "");
        break;
      }
    }
    setStage("done");
    setFilter("all");
    setVisibleRows(ROW_PAGE);
    const done = resultCounts(current);
    if (stoppedByRevoke)
      toast.error("Lead submissions were switched off", "The import stopped. See the rows below.");
    else if (done.imported === ready.length) toast.success(`${done.imported} leads imported`, `Each is protected for ${initialDays} days.`);
    else if (done.imported > 0) toast.info("Import finished with some rows not imported", "See each row's reason below.");
    else toast.error("No leads were imported", "See each row's reason below.");
  };

  const filtered = rows.filter((r) => {
    if (filter === "all") return true;
    if (filter === "ready") return stage === "done" ? false : r.state === "ready";
    if (filter === "imported") return r.result === "imported";
    return stage === "done" ? r.result !== "imported" : r.state !== "ready";
  });

  // ── Choose ───────────────────────────────────────────────────────────────
  if (stage === "choose") {
    return (
      <>
        <SectionCard title="Import leads" description="Add many customers at once from a spreadsheet.">
          <View style={[styles.note, { backgroundColor: colors.surfaceSecondary }]}>
            <AppText variant="bodySmall">
              Only <AppText variant="bodySmall" style={styles.bold}>Lead Name</AppText> and{" "}
              <AppText variant="bodySmall" style={styles.bold}>Phone Number</AppText> are needed. Project and the other
              columns are optional. Up to {MAX_IMPORT_ROWS} rows per file.
            </AppText>
          </View>
          <AppButton
            title="Download sample Excel sheet"
            variant="secondary"
            icon={<Download size={16} color={colors.foregroundPrimary} />}
            onPress={() => setSheet("sample")}
            testID="import-sample"
          />
        </SectionCard>

        {problem ? <NoticeBanner tone="red" title="This file can't be imported" description={problem} /> : null}

        <SectionCard
          title="Choose where your leads are"
          description={projectsLoading ? "Getting the active project list…" : undefined}
        >
          <SourceOption
            icon={<FileText size={20} color={colors.accentPrimary} />}
            title="CSV file"
            description=".csv saved from Excel, Google Sheets or another app"
            disabled={!canSubmitLeads || projectsLoading}
            onPress={() => pickFile("csv")}
            testID="import-csv"
          />
          <SourceOption
            icon={<FileSpreadsheet size={20} color={colors.accentPrimary} />}
            title="Excel file"
            description=".xlsx workbook; the first sheet is imported"
            disabled={!canSubmitLeads || projectsLoading}
            onPress={() => pickFile("excel")}
            testID="import-excel"
          />
          <SourceOption
            icon={<Table2 size={20} color={colors.accentPrimary} />}
            title="Google Sheets"
            description="A shared link, or a sheet downloaded as Excel or CSV"
            disabled={!canSubmitLeads || projectsLoading}
            onPress={() => {
              setGoogleError(null);
              setSheet("google");
            }}
            testID="import-google"
          />
        </SectionCard>

        <BottomSheetModal
          visible={sheet === "sample"}
          onClose={() => setSheet(null)}
          title="Sample Excel sheet"
          subtitle="Lead columns with a sample row, how to fill each one, and the active projects"
        >
          {Platform.OS === "android" ? (
            <AppButton
              title="Save to phone"
              icon={<Download size={16} color={colors.onAccent} />}
              loading={busyAction === "sample-save" || projectsLoading}
              onPress={saveSample}
              accessibilityHint="Choose a folder, such as Downloads"
              testID="sample-save"
            />
          ) : null}
          <AppButton
            title={Platform.OS === "ios" ? "Save or share" : "Open in a spreadsheet app"}
            variant={Platform.OS === "ios" ? "primary" : "secondary"}
            icon={<Share2 size={16} color={Platform.OS === "ios" ? colors.onAccent : colors.foregroundPrimary} />}
            loading={busyAction === "sample-open" || projectsLoading}
            onPress={openSample}
            testID="sample-open"
          />
          {projectsLoading ? (
            <AppText variant="caption" tone="muted">
              Getting the active project list for the Projects sheet…
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted">
            Fill in your customers, replace the sample row, save it as .xlsx or CSV, then choose it here.
          </AppText>
        </BottomSheetModal>

        <BottomSheetModal
          visible={sheet === "google"}
          onClose={() => setSheet(null)}
          title="Import from Google Sheets"
          subtitle="Two ways, both without signing in to Google"
        >
          <AppText variant="subheading">A. Download the sheet, then choose it</AppText>
          {GOOGLE_SHEETS_EXPORT_STEPS.map((step, i) => (
            <AppText key={step} variant="bodySmall" tone="secondary">
              {i + 1}. {step}
            </AppText>
          ))}
          <AppButton
            title="Choose downloaded file"
            variant="secondary"
            icon={<FileSpreadsheet size={16} color={colors.foregroundPrimary} />}
            onPress={() => pickFile("any")}
            testID="google-pick"
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <AppText variant="subheading">B. Paste a link shared as "Anyone with the link"</AppText>
          <AppInput
            label="Google Sheets link"
            placeholder="https://docs.google.com/spreadsheets/d/…"
            autoCapitalize="none"
            keyboardType="url"
            value={googleLink}
            onChangeText={(v) => {
              setGoogleLink(v);
              setGoogleError(null);
            }}
            error={googleError ?? undefined}
            testID="google-link"
          />
          <AppButton
            title="Import from link"
            icon={<Link2 size={16} color={colors.onAccent} />}
            loading={busyAction === "google"}
            disabled={!googleLink.trim()}
            onPress={importGoogleLink}
            testID="google-import"
          />
          <AppText variant="caption" tone="muted">
            The tab open in the link is imported (the first tab if none). Private sheets cannot be read from a link: use A.
          </AppText>
        </BottomSheetModal>
      </>
    );
  }

  // ── Reading / checking / importing ───────────────────────────────────────
  if (stage === "reading" || stage === "importing") {
    const label =
      stage === "importing"
        ? `Importing ${progress.done} of ${progress.total}…`
        : progress.total
          ? `Checking ${progress.done} of ${progress.total} rows with the server…`
          : "Reading the file…";
    return (
      <SectionCard title={fileName || "Import leads"}>
        <View style={styles.busy}>
          <ActivityIndicator color={colors.accentPrimary} />
          <AppText variant="body" tone="secondary" style={styles.flex1} testID="import-progress">
            {label}
          </AppText>
        </View>
        {stage === "importing" ? (
          <AppText variant="caption" tone="muted">
            Keep this screen open until the import finishes. Each lead is checked again on the server as it is saved.
          </AppText>
        ) : null}
      </SectionCard>
    );
  }

  // ── Preview / results ────────────────────────────────────────────────────
  const isDone = stage === "done";
  const chips = isDone
    ? [
        { value: "all" as Filter, label: "All rows", count: rows.length },
        { value: "imported" as Filter, label: "Imported", count: results.imported },
        { value: "blocked" as Filter, label: "Not imported", count: rows.length - results.imported },
      ]
    : [
        { value: "all" as Filter, label: "All rows", count: rows.length },
        { value: "ready" as Filter, label: "Ready", count: counts.ready },
        { value: "blocked" as Filter, label: "Not importable", count: rows.length - counts.ready },
      ];

  return (
    <>
      <SectionCard
        title={fileName}
        description={isDone ? "Import finished. Results are from the server." : `${rows.length} ${rows.length === 1 ? "row" : "rows"} found`}
        action={
          <StatusChip
            label={isDone ? (results.imported ? "Imported" : "Not imported") : "Preview"}
            tone={isDone ? (results.imported ? "green" : "red") : "blue"}
            dot
          />
        }
      >
        {isDone ? (
          <>
            <View style={styles.kpiRow}>
              <MetricTile label="Imported" value={results.imported} tone="green" style={styles.flex1} />
              <MetricTile label="Already yours" value={results.existing} tone="blue" style={styles.flex1} />
              <MetricTile label="Duplicate" value={results.duplicate} tone="amber" style={styles.flex1} />
            </View>
            <View style={styles.kpiRow}>
              <MetricTile label="Failed" value={results.failed} tone="red" style={styles.flex1} />
              <MetricTile label="Pending" value={results.pending} tone="violet" style={styles.flex1} />
              <MetricTile label="Need fixing" value={results.skipped} tone="gray" style={styles.flex1} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.kpiRow}>
              <MetricTile label="Ready" value={counts.ready} tone="green" style={styles.flex1} />
              <MetricTile label="Already yours" value={counts.existing} tone="blue" style={styles.flex1} />
            </View>
            <View style={styles.kpiRow}>
              <MetricTile label="Duplicate" value={counts.duplicate} tone="amber" style={styles.flex1} />
              <MetricTile label="Need fixing" value={counts.invalid} tone="red" style={styles.flex1} />
            </View>
          </>
        )}

        {isDone && accessRevoked !== null ? (
          <NoticeBanner
            tone="red"
            title="Lead submissions are no longer allowed"
            description={`The import stopped because your account can't add leads right now. Your CPM may have switched off lead submissions while your documents are pending, or your account status changed. Rows not saved are listed below.${accessRevoked ? `\n\nServer message: ${accessRevoked}` : ""}`}
          />
        ) : null}
        {isDone && attempted > 0 && results.imported < attempted && accessRevoked === null ? (
          <NoticeBanner
            tone="amber"
            title="Partly imported"
            description={partialImportMessage(results.imported, attempted, results.pending)}
          />
        ) : null}
        {!isDone && serverCheckFailed ? (
          <NoticeBanner tone="amber" title="Duplicates not checked yet" description={SERVER_CHECK_FAILED} />
        ) : null}
        {!isDone && counts.ready === 0 ? (
          <NoticeBanner
            tone="red"
            title="No row can be imported"
            description="Fix the rows below in your file, or remove the ones already registered, then choose it again."
          />
        ) : null}

        <View style={styles.actions}>
          {!isDone && counts.ready > 0 ? (
            <AppButton
              title={`Import ${counts.ready} ${counts.ready === 1 ? "lead" : "leads"}`}
              disabled={!canSubmitLeads}
              onPress={() => setConfirming(true)}
              testID="import-commit"
            />
          ) : null}
          {isDone && results.imported > 0 ? (
            <AppButton title="View my leads" icon={<CheckCircle2 size={16} color={colors.onAccent} />} onPress={onViewLeads} />
          ) : null}
          <View style={styles.kpiRow}>
            <AppButton
              title="Share report"
              variant="secondary"
              compact
              icon={<Share2 size={15} color={colors.foregroundPrimary} />}
              onPress={shareReport}
              style={styles.flex1}
              testID="import-report"
            />
            {Platform.OS === "android" ? (
              <AppButton
                title="Save report"
                variant="secondary"
                compact
                icon={<Download size={15} color={colors.foregroundPrimary} />}
                onPress={saveReport}
                style={styles.flex1}
              />
            ) : null}
          </View>
          <AppButton
            title={isDone ? "Import another file" : "Choose another file"}
            variant="ghost"
            compact
            icon={<RotateCcw size={15} color={colors.foregroundPrimary} />}
            onPress={reset}
          />
        </View>
      </SectionCard>

      <SectionCard title={isDone ? "Every row" : "Every row of the file"}>
        <FilterChips
          items={chips}
          selected={filter}
          onSelect={(v) => {
            setFilter(v);
            setVisibleRows(ROW_PAGE);
          }}
        />
        {filtered.slice(0, visibleRows).map((row) => (
          <RowCard key={row.rowNumber} row={row} />
        ))}
        {filtered.length === 0 ? (
          <AppText variant="bodySmall" tone="muted">
            No rows here.
          </AppText>
        ) : null}
        {filtered.length > visibleRows ? (
          <AppButton
            title={`Show more (${filtered.length - visibleRows} left)`}
            variant="ghost"
            compact
            onPress={() => setVisibleRows((n) => n + ROW_PAGE)}
          />
        ) : null}
      </SectionCard>

      <ConfirmDialog
        visible={confirming}
        title={`Import ${counts.ready} ${counts.ready === 1 ? "lead" : "leads"}?`}
        message={`Each is registered and protected for ${initialDays} days. ${
          rows.length - counts.ready > 0
            ? `${rows.length - counts.ready} other ${rows.length - counts.ready === 1 ? "row is" : "rows are"} not sent.`
            : ""
        }`.trim()}
        confirmLabel="Import"
        onConfirm={runImport}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

function SourceOption({
  icon,
  title,
  description,
  disabled,
  onPress,
  testID,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.source,
        { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      {icon}
      <View style={styles.flex1}>
        <AppText variant="subheading">{title}</AppText>
        <AppText variant="caption" tone="secondary">
          {description}
        </AppText>
      </View>
    </Pressable>
  );
}

function RowCard({ row }: { row: ImportRow }) {
  const { colors } = useTheme();
  const chip = rowChip(row);
  const message = row.result && row.result !== "imported" ? row.resultMessage : row.result === "imported" ? row.resultMessage : row.reason;
  const fix = row.result === "imported" ? undefined : row.fix;
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID={`import-row-${row.rowNumber}`}>
      <View style={styles.rowHead}>
        <AppText variant="mono" tone="muted">
          Row {row.rowNumber}
        </AppText>
        <AppText variant="subheading" numberOfLines={1} style={styles.flex1}>
          {row.leadName || "No name"}
        </AppText>
        <StatusChip label={chip.label} tone={chip.tone} />
      </View>
      <AppText variant="caption" tone="secondary">
        {maskMobile(row.mobileInput)}
        {row.projectInput ? ` · ${row.projectName}` : " · No project"}
      </AppText>
      {message ? (
        <AppText variant="bodySmall" tone={row.state === "invalid" || row.result === "failed" ? "error" : "secondary"}>
          {message}
        </AppText>
      ) : null}
      {fix ? (
        <AppText variant="caption" tone="primary">
          Fix: {fix}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  bold: { fontWeight: "700" },
  note: { borderRadius: 12, padding: 12 },
  kpiRow: { flexDirection: "row", gap: 8 },
  actions: { gap: 10 },
  busy: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  source: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 14 },
  row: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8 },
});
