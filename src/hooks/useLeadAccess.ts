import { useAuth } from "../auth/AuthContext";
import { useProtectionSettings } from "../api/hooks";
import {
  documentStage,
  resolveLeadAccess,
  type DocumentStage,
  type LeadAccessView,
} from "../utils/partnerRules";

/**
 * Whether the signed-in partner may submit new leads, for every lead entry point
 * (Dashboard New Lead, Leads, Submit Lead incl. import, Tracker shortcut).
 * Follows the backend's decision live: an exception switched on or off in MMS shows here
 * through the session subscription, and submitLead re-checks it on the server.
 */
export function useLeadAccess(): LeadAccessView {
  const { partner, leadAccess } = useAuth();
  const { isNoDocsMandatory } = useProtectionSettings();
  return resolveLeadAccess({
    serverDecision: leadAccess,
    status: partner?.status,
    isNoDocsMandatory,
    documentsPendingException: partner?.allowLeadsWhileDocumentsPending,
    correctionRequestNote: partner?.correctionRequestNote,
  });
}

/** Lead permission and, separately, where the partner's documents are. */
export function useLeadPermission(): LeadAccessView & { documents: DocumentStage } {
  const { partner } = useAuth();
  const { isNoDocsMandatory } = useProtectionSettings();
  const access = useLeadAccess();
  return { ...access, documents: documentStage(partner, isNoDocsMandatory) };
}
