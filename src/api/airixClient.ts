/**
 * AIRIX HTTP Client for React Native.
 *
 * Calls authenticated Convex HTTP endpoints on ENV.convexSiteUrl (convex/mbaHttp.ts & convex/http.ts):
 * - GET  /api/v1/airix/projects
 * - GET  /api/v1/airix/commissions/project-rules
 * - POST /api/v1/airix/channel-partner/documents/secure
 * - GET  /api/v1/airix/channel-partner/documents/secure/:documentType/preview
 * - GET  /api/v1/airix/location/pincode  (with fallback to /api/pincode)
 * - GET  /api/v1/airix/location/autocomplete
 * - POST/GET /api/v1/airix/channel-partner/leads/import-job*
 */
import { ENV } from "../config/env";
import type { CommissionMetrics, MmsProject, ProjectCommissionItem } from "../types/api";

export interface AirixApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  status?: number;
}

export interface ProjectCatalogResponse {
  success: boolean;
  projects?: MmsProject[];
  page?: MmsProject[];
  isDone?: boolean;
  nextCursor?: string | null;
  error?: string;
}

export interface CommissionRulesPayload {
  projects: ProjectCommissionItem[];
  metrics: CommissionMetrics;
  auditHistory?: Array<{
    id: string;
    timestamp: number;
    actorName: string;
    actorRole: string;
    description: string;
  }>;
  defaultRate?: number;
}

export interface SecureDocumentUploadResponse {
  success: boolean;
  storageId?: string;
  isRevision?: boolean;
  previewPath?: string;
  error?: string;
}

export interface DocumentPreviewResponse {
  success: boolean;
  fileName?: string;
  downloadUrl?: string;
  error?: string;
}

export interface PostOfficeEntry {
  Name: string;
  District: string;
  State: string;
  Pincode: string;
}

export interface PincodeLookupResult {
  status: string;
  offices: PostOfficeEntry[];
}

export interface ImportLeadItem {
  leadName: string;
  mobileNumber: string;
  alternateNumber?: string;
  email?: string;
  preferredProjectId?: string;
  preferredProjectName?: string;
  propertyType?: string;
  budget?: string;
  requirement?: string;
  location?: string;
  remarks?: string;
}

export interface ImportJobSummaryResponse {
  success: boolean;
  jobId: string;
  fileName: string;
  status: "validating" | "validated" | "committing" | "committed" | "partially_failed";
  total: number;
  counts: {
    staged?: number;
    valid?: number;
    duplicate?: number;
    invalid?: number;
    committed?: number;
    failed?: number;
  };
  rows: Array<{
    rowNumber: number;
    lead: ImportLeadItem;
    status: "staged" | "valid" | "duplicate" | "invalid" | "committed" | "failed";
    reason?: string;
    leadId?: string;
  }>;
  nextCursor?: number | null;
  error?: string;
}

let sessionTokenProvider: () => string = () => "";

export function setAirixSessionTokenProvider(provider: () => string) {
  sessionTokenProvider = provider;
}

const REQUEST_TIMEOUT_MS = 15_000;

async function airixFetch<T>(
  endpoint: string,
  options: RequestInit & { token?: string; timeoutMs?: number } = {},
): Promise<AirixApiResponse<T>> {
  const baseUrl = ENV.convexSiteUrl.replace(/\/+$/, "");
  const url = `${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  const token = options.token ?? sessionTokenProvider();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Portal-Source": "CP_MOBILE_APP",
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const contentType = res.headers.get("content-type") ?? "";
    let resultData: Record<string, unknown> | null = null;
    if (contentType.includes("application/json")) {
      resultData = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    } else {
      const text = await res.text().catch(() => "");
      resultData = text ? { text } : null;
    }

    if (!res.ok) {
      const errMsg =
        (typeof resultData?.message === "string" && resultData.message) ||
        (typeof resultData?.error === "string" && resultData.error) ||
        `Request failed (HTTP ${res.status})`;
      return { success: false, status: res.status, error: errMsg };
    }

    const payload = (resultData?.data ?? resultData) as T;
    return {
      success: true,
      status: res.status,
      data: payload,
      message: typeof resultData?.message === "string" ? resultData.message : undefined,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      success: false,
      error: isAbort
        ? "Request timed out. Please check your connection and try again."
        : "Unable to reach server. Please check your internet connection.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface MobileFileUploadInput {
  uri: string;
  name: string;
  mimeType: string;
  channelPartnerId: string;
  documentType: string;
}

export const airixClient = {
  async getProjectsCatalog(
    status: "eligible" | "ongoing" | "active" | "in-progress" = "eligible",
    limit = 100,
    cursor?: string,
    token?: string,
  ): Promise<AirixApiResponse<ProjectCatalogResponse>> {
    const cursorParam = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    return airixFetch<ProjectCatalogResponse>(
      `/api/v1/airix/projects?status=${encodeURIComponent(status)}&limit=${limit}${cursorParam}`,
      { method: "GET", token },
    );
  },

  async getProjectCommissionRules(token?: string): Promise<AirixApiResponse<CommissionRulesPayload>> {
    return airixFetch<CommissionRulesPayload>("/api/v1/airix/commissions/project-rules", {
      method: "GET",
      token,
    });
  },

  async uploadSecureDocument(
    input: MobileFileUploadInput,
    token?: string,
  ): Promise<AirixApiResponse<SecureDocumentUploadResponse>> {
    const form = new FormData();
    form.append("channelPartnerId", input.channelPartnerId);
    form.append("documentType", input.documentType);
    // React Native FormData accepts { uri, name, type }
    form.append("file", {
      uri: input.uri,
      name: input.name,
      type: input.mimeType,
    } as unknown as Blob);

    return airixFetch<SecureDocumentUploadResponse>("/api/v1/airix/channel-partner/documents/secure", {
      method: "POST",
      body: form,
      headers: {
        "X-Channel-Partner-Id": input.channelPartnerId,
      },
      token,
      timeoutMs: 45_000,
    });
  },

  async getSecureDocumentPreview(
    documentType: string,
    revision = false,
    token?: string,
  ): Promise<AirixApiResponse<DocumentPreviewResponse>> {
    const query = revision ? "?revision=pending" : "";
    return airixFetch<DocumentPreviewResponse>(
      `/api/v1/airix/channel-partner/documents/secure/${encodeURIComponent(documentType)}/preview${query}`,
      { method: "GET", token },
    );
  },

  async lookupPincode(pin: string, token?: string): Promise<PincodeLookupResult> {
    const clean = pin.replace(/\D/g, "").slice(0, 6);
    if (!/^\d{6}$/.test(clean)) return { status: "Error", offices: [] };

    const parseIndiaPostArray = (arr: unknown): PincodeLookupResult => {
      if (!Array.isArray(arr) || arr.length === 0) return { status: "Error", offices: [] };
      const first = arr[0] as { Status?: string; PostOffice?: PostOfficeEntry[] };
      return {
        status: first?.Status ?? "Error",
        offices: Array.isArray(first?.PostOffice) ? first.PostOffice : [],
      };
    };

    const primary = await airixFetch<unknown>(
      `/api/v1/airix/location/pincode?pin=${encodeURIComponent(clean)}`,
      { method: "GET", token, timeoutMs: 10_000 },
    );

    if (primary.success && primary.data) {
      const candidate = Array.isArray(primary.data)
        ? primary.data
        : (primary.data as { data?: unknown })?.data;
      const parsed = parseIndiaPostArray(candidate);
      if (parsed.offices.length > 0) return parsed;
    }

    // Fallback to direct Convex /api/pincode proxy (India Post upstream can take 10-15s)
    const fallback = await airixFetch<unknown>(`/api/pincode?pin=${encodeURIComponent(clean)}`, {
      method: "GET",
      token: "",
      timeoutMs: 25_000,
    });
    if (fallback.success) {
      return parseIndiaPostArray(fallback.data);
    }
    return { status: "Error", offices: [] };
  },

  async createImportJob(
    fileName: string,
    leads: ImportLeadItem[],
    idempotencyKey: string,
    token?: string,
  ): Promise<AirixApiResponse<ImportJobSummaryResponse>> {
    return airixFetch<ImportJobSummaryResponse>("/api/v1/airix/channel-partner/leads/import-job", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ fileName, leads }),
      token,
      timeoutMs: 30_000,
    });
  },

  async getImportJobStatus(
    jobId: string,
    limit = 50,
    cursor = 0,
    token?: string,
  ): Promise<AirixApiResponse<ImportJobSummaryResponse>> {
    return airixFetch<ImportJobSummaryResponse>(
      `/api/v1/airix/channel-partner/leads/import-job/${encodeURIComponent(jobId)}?limit=${limit}&cursor=${cursor}`,
      { method: "GET", token },
    );
  },

  async commitImportJob(jobId: string, token?: string): Promise<AirixApiResponse<ImportJobSummaryResponse>> {
    return airixFetch<ImportJobSummaryResponse>(
      `/api/v1/airix/channel-partner/leads/import-job/${encodeURIComponent(jobId)}/commit`,
      { method: "POST", body: JSON.stringify({}), token },
    );
  },
};
