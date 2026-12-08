import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { airixClient } from "./airixClient";
import { fn } from "./functions";
import { useAuth } from "../auth/AuthContext";
import { parseRequiredDocumentTypes, resolveProjectCaseInsensitive } from "../utils/validation";
import { followWatch, type QueryState } from "../utils/watch";
import type { CommissionMetrics, Id, MmsProject, ProjectCommissionItem } from "../types/api";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";

type PartnerId = Id<"channelPartners"> | null | undefined;

/**
 * A live query that reports failure and silence instead of throwing or loading forever.
 * `data` and `problem` are both empty while loading, or when `args` is null (skipped).
 * See utils/watch.ts.
 */
export function useSafeQuery<Query extends FunctionReference<"query">>(
  ref: Query,
  args: FunctionArgs<Query> | null,
) {
  const convex = useConvex();
  const key = args === null ? null : JSON.stringify(args);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<QueryState<FunctionReturnType<Query>> & { key: string | null }>({
    key: null,
    data: undefined,
    problem: null,
  });

  useEffect(() => {
    if (key === null) return;
    setState({ key, data: undefined, problem: null });
    const watch = convex.watchQuery(ref, ...([JSON.parse(key)] as never));
    return followWatch<FunctionReturnType<Query>>(watch, (next) => setState({ key, ...next }));
  }, [convex, ref, key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // A result for earlier arguments must never be shown for the current ones.
  const current = key !== null && state.key === key;

  return {
    data: current ? state.data : undefined,
    problem: current ? state.problem : null,
    retry,
  };
}

// ── Auth ────────────────────────────────────────────────────────────────────
export const useLogin = () => useMutation(fn.auth.unifiedLogin);
export const useRequestLoginOtp = () => useMutation(fn.auth.requestLoginOtp);
export const useLoginWithOtp = () => useMutation(fn.auth.loginWithOtp);
export const useActivationToken = (token: string | null | undefined) =>
  useSafeQuery(fn.auth.verifyActivationToken, token ? { token } : null);
export const useActivateWithToken = () => useMutation(fn.auth.activateAccountAndSetPassword);
export const useActivationStatus = (mobileNumber: string | null | undefined) =>
  useSafeQuery(fn.auth.getActivationStatus, mobileNumber ? { mobileNumber } : null);
export const useRequestActivationOtp = () => useAction(fn.auth.requestActivationOtp);
export const useVerifyActivationOtp = () => useMutation(fn.auth.verifyActivationOtp);
export const useActivateWithOtp = () => useMutation(fn.auth.activateAccountWithOtp);

// ── Partner ─────────────────────────────────────────────────────────────────
export const useRegisterPartner = () => useMutation(fn.partners.register);
export const useValidateReferringEmployee = (employeeId: string | null | undefined) =>
  useSafeQuery(fn.partners.validateReferringEmployee, employeeId ? { employeeId } : null);
export const useApplicationStatus = (identifier: string | null | undefined) =>
  useSafeQuery(fn.partners.checkApplicationStatus, identifier ? { identifier } : null);
export const useUpdateBasicDetails = () => useMutation(fn.partners.updateBasicDetails);
export const useUpdateAddressDetails = () => useMutation(fn.partners.updateAddressDetails);
export const useUpdateBusinessDetails = () => useMutation(fn.partners.updateBusinessDetails);
export const useBankDetails = (channelPartnerId: PartnerId) =>
  useQuery(fn.partners.getBankDetails, channelPartnerId ? { channelPartnerId } : "skip");
export const useUpdateBankDetails = () => useMutation(fn.partners.updateBankDetails);
export const useUpdateProfileImage = () => useMutation(fn.partners.updateProfileImage);

// ── Documents ───────────────────────────────────────────────────────────────
export const useDocuments = (channelPartnerId: PartnerId) =>
  useQuery(fn.documents.list, channelPartnerId ? { channelPartnerId } : "skip");
export const useGenerateUploadUrl = () => useMutation(fn.documents.generateUploadUrl);
export const useUploadDocument = () => useMutation(fn.documents.upload);
export const useRemoveDocument = () => useMutation(fn.documents.remove);
export const useCancelDocumentRevision = () => useMutation(fn.documents.cancelPendingRevision);
export const useSubmitDocumentsForReview = () => useMutation(fn.documents.submitForReview);

// ── Leads (strictly token-scoped for list/tracker) ──────────────────────────
export const useLeadTracker = (
  token: string | null | undefined,
  filters: { searchTerm?: string; stageFilter?: string } = {},
) => useQuery(fn.leads.listWithTracker, token ? { token, ...filters } : "skip");

export const useCheckLeadDuplicate = (
  channelPartnerId: PartnerId,
  mobileNumber: string,
  preferredProjectId: string,
  alternateNumber?: string,
) => {
  const cleanPhone = mobileNumber.replace(/\D/g, "");
  const shouldCheck = Boolean(channelPartnerId && cleanPhone.length === 10 && preferredProjectId);
  return useQuery(
    fn.leads.checkDuplicate,
    shouldCheck
      ? {
          channelPartnerId: channelPartnerId!,
          mobileNumber: cleanPhone,
          preferredProjectId,
          alternateNumber: alternateNumber?.trim() || undefined,
        }
      : "skip",
  );
};

export const useSubmitLead = () => useMutation(fn.leads.submit);
export const useUpdateLead = () => useMutation(fn.leads.update);

// ── Notifications (token-scoped) ────────────────────────────────────────────
export const useNotifications = (
  token: string | null | undefined,
  filters: { categoryFilter?: string; typeFilter?: string } = {},
) => useQuery(fn.notifications.list, token ? { token, ...filters } : "skip");
export const useMarkNotificationRead = () => useMutation(fn.notifications.markRead);
export const useMarkAllNotificationsRead = () => useMutation(fn.notifications.markAllRead);

// ── Settings ────────────────────────────────────────────────────────────────
export const useCpSettings = () => useQuery(fn.settings.get, {});

export function useProtectionSettings() {
  const settings = useCpSettings();
  const initialDays = parseInt(settings?.["cp.protection.initialDays"] || "30", 10) || 30;
  const svExtensionDays = parseInt(settings?.["cp.protection.svExtensionDays"] || "45", 10) || 45;
  const engagementThresholdDays =
    parseInt(settings?.["cp.protection.engagementThresholdDays"] || "30", 10) || 30;
  const docRequirement = settings?.["cp.rules.documentRequirements"] || "no_documents_mandatory";
  const requiredDocumentTypes = useMemo(() => parseRequiredDocumentTypes(docRequirement), [docRequirement]);
  const approvalHierarchy = settings?.["cp.rules.approvalHierarchy"] || "cpm_and_cp_head";

  return {
    initialDays,
    svExtensionDays,
    engagementThresholdDays,
    docRequirement,
    requiredDocumentTypes,
    isNoDocsMandatory: requiredDocumentTypes.length === 0,
    approvalHierarchy,
    settings,
    isLoading: settings === undefined,
  };
}

// ── Projects Catalog (MMS AIRIX HTTP API + Convex reactive fallback) ────────
let cachedProjects: MmsProject[] | null = null;
let lastProjectsSyncMs = 0;
const PROJECTS_TTL_MS = 30_000;

export function useMmsProjects() {
  const { token } = useAuth();
  const convex = useConvex();
  const [projects, setProjects] = useState<MmsProject[]>(() => cachedProjects ?? []);
  const [isLoading, setIsLoading] = useState(!cachedProjects || cachedProjects.length === 0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(
    () => (lastProjectsSyncMs ? new Date(lastProjectsSyncMs) : null),
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncProjects = useCallback(
    async (force = false) => {
      if (!token) return;
      const stale = Date.now() - lastProjectsSyncMs > PROJECTS_TTL_MS;
      if (!force && cachedProjects && cachedProjects.length > 0 && !stale) {
        setProjects(cachedProjects);
        setIsLoading(false);
        return;
      }

      if (cachedProjects && cachedProjects.length > 0) {
        setIsSyncing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const map = new Map<string, MmsProject>();
        const res = await airixClient.getProjectsCatalog("eligible", 100, undefined, token);
        const list = res.data?.projects ?? res.data?.page ?? [];
        if (res.success && Array.isArray(list)) {
          for (const p of list) {
            if (p?.id && ["active", "ongoing", "in-progress"].includes(p.status)) {
              map.set(p.id, p);
            }
          }
        }

        // Fallback to discrete statuses if combined call returned empty
        if (map.size === 0) {
          for (const st of ["active", "ongoing", "in-progress"] as const) {
            const pageRes = await airixClient.getProjectsCatalog(st, 50, undefined, token);
            const items = pageRes.data?.projects ?? pageRes.data?.page ?? [];
            if (pageRes.success && Array.isArray(items)) {
              for (const p of items) {
                if (p?.id && ["active", "ongoing", "in-progress"].includes(p.status)) {
                  map.set(p.id, p);
                }
              }
            }
          }
        }

        // Fallback to Convex public query mbaCatalog:eligibleProjects if HTTP proxy failed
        if (map.size === 0) {
          const convexList = await convex.query(fn.catalog.eligibleProjects, { limit: 100 });
          if (Array.isArray(convexList)) {
            for (const p of convexList) {
              if (p?.id && ["active", "ongoing", "in-progress"].includes(p.status)) {
                map.set(p.id, p);
              }
            }
          }
        }

        const result = Array.from(map.values());
        cachedProjects = result;
        lastProjectsSyncMs = Date.now();
        if (mountedRef.current) {
          setProjects(result);
          setLastSyncTime(new Date(lastProjectsSyncMs));
          setError(null);
        }
      } catch (err) {
        if (mountedRef.current && (!cachedProjects || cachedProjects.length === 0)) {
          setError(err instanceof Error ? err.message : "Failed to load active MMS projects.");
        }
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
          setIsSyncing(false);
        }
      }
    },
    [token, convex],
  );

  useEffect(() => {
    void syncProjects();
  }, [syncProjects]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && Date.now() - lastProjectsSyncMs > 15_000) {
        void syncProjects(true);
      }
    });
    return () => sub.remove();
  }, [syncProjects]);

  const projectOptions = useMemo(
    () =>
      projects.map((p) => ({
        value: p.id,
        label: p.location ? `${p.name} (${p.location})` : p.name,
        name: p.name,
        status: p.status,
      })),
    [projects],
  );

  const resolveProject = useCallback(
    (input: string) => resolveProjectCaseInsensitive(input, projects),
    [projects],
  );

  return {
    projects,
    projectOptions,
    isLoading,
    isSyncing,
    isEmpty: !isLoading && projects.length === 0,
    error,
    lastSyncTime,
    resolveProject,
    refresh: () => syncProjects(true),
  };
}

// ── Project Commissions (MMS AIRIX HTTP API + Convex fallback) ──────────────
let cachedCommissionProjects: ProjectCommissionItem[] | null = null;
let cachedCommissionMetrics: CommissionMetrics | null = null;
let cachedCommissionTs = 0;

export function useProjectCommissions() {
  const { token } = useAuth();
  const convex = useConvex();
  const [projects, setProjects] = useState<ProjectCommissionItem[]>(() => cachedCommissionProjects ?? []);
  const [metrics, setMetrics] = useState<CommissionMetrics | null>(() => cachedCommissionMetrics);
  // Default rate as reported by the server (null when not provided). Never assumed client-side.
  const [defaultRate, setDefaultRate] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(!cachedCommissionProjects || cachedCommissionProjects.length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<Date | null>(
    () => (cachedCommissionTs ? new Date(cachedCommissionTs) : null),
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(
    async (force = false) => {
      if (!token) return;
      const isFresh = Date.now() - cachedCommissionTs < PROJECTS_TTL_MS;
      if (!force && cachedCommissionProjects && cachedCommissionProjects.length > 0 && isFresh) {
        setProjects(cachedCommissionProjects);
        setMetrics(cachedCommissionMetrics);
        setIsLoading(false);
        return;
      }

      if (cachedCommissionProjects && cachedCommissionProjects.length > 0) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        let rawPayload: {
          projects?: ProjectCommissionItem[];
          metrics?: CommissionMetrics;
          defaultRate?: number;
        } | null = null;

        const res = await airixClient.getProjectCommissionRules(token);
        if (res.success && res.data && Array.isArray(res.data.projects)) {
          rawPayload = res.data;
        } else {
          // Fallback directly to Convex cpSettings:getProjectCommissionRules if HTTP endpoint fails
          const fallback = (await convex.query(fn.settings.projectCommissionRules, {})) as {
            projects?: ProjectCommissionItem[];
            metrics?: CommissionMetrics;
            defaultRate?: number;
          } | null;
          if (fallback && Array.isArray(fallback.projects)) {
            rawPayload = fallback;
          } else {
            throw new Error(res.error || "Failed to retrieve project commission rates.");
          }
        }

        const apiProjects = rawPayload.projects ?? [];
        // Server values only: no invented location, rate, fixed amount or estimate.
        // A project without a configured rule stays "Not configured" (web portal parity).
        const mapped: ProjectCommissionItem[] = apiProjects.map((p) => {
          const isConfigured = Boolean(p.isConfigured);
          const commissionType = p.commissionType || "percentage";
          const rate = typeof p.rate === "number" ? p.rate : null;
          const fixedAmount = typeof p.fixedAmount === "number" ? p.fixedAmount : null;
          const basePlotValue = typeof p.basePlotValue === "number" ? p.basePlotValue : null;
          const estimatedRupees =
            isConfigured && typeof p.estimatedRupees === "number" ? p.estimatedRupees : null;
          const location = typeof p.location === "string" && p.location.trim() ? p.location.trim() : undefined;

          return {
            ...p,
            location,
            status: p.status || "active",
            commissionType,
            rate,
            fixedAmount,
            isConfigured,
            calculationBasis: p.calculationBasis || "",
            trigger: p.trigger || "",
            commissionUnit: p.commissionUnit || "",
            ruleStatus: p.ruleStatus || "",
            basePlotValue,
            estimatedRupees,
          };
        });

        const nextMetrics: CommissionMetrics = rawPayload.metrics ?? {
          totalActiveProjects: mapped.length,
          configuredCount: mapped.filter((x) => x.isConfigured).length,
          unconfiguredCount: mapped.filter((x) => !x.isConfigured).length,
        };

        cachedCommissionProjects = mapped;
        cachedCommissionMetrics = nextMetrics;
        cachedCommissionTs = Date.now();

        if (mountedRef.current) {
          setProjects(mapped);
          setMetrics(nextMetrics);
          setDefaultRate(typeof rawPayload.defaultRate === "number" ? rawPayload.defaultRate : null);
          setLastFetchedAt(new Date(cachedCommissionTs));
          setError(null);
        }
      } catch (err) {
        if (mountedRef.current && (!cachedCommissionProjects || cachedCommissionProjects.length === 0)) {
          setError(err instanceof Error ? err.message : "Failed to load project commission rules.");
        }
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [token, convex],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Commission rules are read over HTTP (no live subscription): pick up rate changes made in
  // MMS when the app returns to the foreground, like the projects catalog above.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && Date.now() - cachedCommissionTs > 15_000) {
        void loadData(true);
      }
    });
    return () => sub.remove();
  }, [loadData]);

  return {
    projects,
    metrics,
    defaultRate,
    isLoading,
    isRefreshing,
    error,
    lastFetchedAt,
    refresh: () => loadData(true),
  };
}
