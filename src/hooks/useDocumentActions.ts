import { useState } from "react";
import { airixClient } from "../api/airixClient";
import { errorMessage } from "../api/errors";
import {
  useCancelDocumentRevision,
  useGenerateUploadUrl,
  useRemoveDocument,
  useSubmitDocumentsForReview,
  useUpdateProfileImage,
  useUploadDocument,
} from "../api/hooks";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ui";
import { ENV } from "../config/env";
import type { DocumentType, Id } from "../types/api";
import {
  MAX_DOCUMENT_BYTES,
  canFallBackFromSecureUpload,
  checkDocumentFile,
  secureUploadErrorMessage,
  uploadSuccessMessage,
} from "../utils/documentRules";

export const MAX_FILE_BYTES = MAX_DOCUMENT_BYTES;

export interface PickedMobileFile {
  uri: string;
  name: string;
  mimeType: string;
  size?: number | null;
}

/** Document types that only take a photo (the picker offers no PDF for them). */
const IMAGE_ONLY_TYPES = new Set<string>(["profile_image", "selfie", "business_card"]);

export function useDocumentActions(partnerId: Id<"channelPartners"> | undefined) {
  const { token, partner } = useAuth();
  const toast = useToast();
  const uploadDocument = useUploadDocument();
  const removeDocument = useRemoveDocument();
  const submitDocuments = useSubmitDocumentsForReview();
  const cancelRevision = useCancelDocumentRevision();
  const updateProfileImage = useUpdateProfileImage();
  const generateUploadUrl = useGenerateUploadUrl();

  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const uploadViaConvexStorage = async (file: PickedMobileFile, mimeType: string): Promise<string | undefined> => {
    const postUrl = await generateUploadUrl({});
    if (!postUrl) return undefined;
    const localRes = await fetch(file.uri);
    const blob = await localRes.blob();
    const uploadRes = await fetch(postUrl, {
      method: "POST",
      headers: { "Content-Type": mimeType },
      body: blob,
    });
    if (!uploadRes.ok) return undefined;
    const json = (await uploadRes.json().catch(() => null)) as { storageId?: string } | null;
    return json?.storageId;
  };

  const uploadProfilePhoto = async (file: PickedMobileFile) => {
    if (!partnerId) return;
    if (uploadingType) {
      toast.info("Please wait for the current upload to finish.");
      return;
    }
    const check = checkDocumentFile("profile_image", true, file);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }

    const mimeType = check.mimeType;
    setUploadingType("profile_image");
    try {
      const storageId = await uploadViaConvexStorage(file, mimeType);
      if (!storageId) {
        throw new Error("The photo could not be uploaded. Please check your connection and try again.");
      }
      const base = ENV.convexSiteUrl.replace(/\/+$/, "");
      const fileUrl = `${base}/api/storage/files/${encodeURIComponent(storageId)}`;
      await updateProfileImage({
        channelPartnerId: partnerId,
        storageId,
        fileUrl,
      });
      toast.success("Profile photo updated.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update profile photo."));
    } finally {
      setUploadingType(null);
    }
  };

  const removeProfilePhoto = async () => {
    if (!partnerId) return;
    try {
      await updateProfileImage({
        channelPartnerId: partnerId,
        storageId: undefined,
        fileUrl: undefined,
      });
      toast.success("Profile photo removed.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to remove profile photo."));
    }
  };

  const upload = async (docType: DocumentType, file: PickedMobileFile) => {
    if (!partnerId) return;
    if (docType === "profile_image") {
      await uploadProfilePhoto(file);
      return;
    }
    if (uploadingType) {
      toast.info("Please wait for the current upload to finish.");
      return;
    }
    const check = checkDocumentFile(docType, IMAGE_ONLY_TYPES.has(docType), file);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }

    const mimeType = check.mimeType;
    setUploadingType(docType);
    try {
      // 1. Primary path: secure AIRIX HTTP upload endpoint (validates Bearer session + file signature)
      if (token) {
        const secureRes = await airixClient.uploadSecureDocument(
          {
            uri: file.uri,
            name: file.name,
            mimeType,
            channelPartnerId: String(partnerId),
            documentType: docType,
          },
          token,
        );

        if (secureRes.success) {
          toast.success(uploadSuccessMessage(file.name, Boolean(secureRes.data?.isRevision), partner?.status));
          return;
        }

        // A session, ownership or file answer is final. Only an unreachable or unavailable
        // endpoint may be retried through Convex storage, which does not check the session.
        if (!canFallBackFromSecureUpload(secureRes)) {
          throw new Error(secureUploadErrorMessage(secureRes.error, secureRes.status));
        }
      }

      // 2. Fallback path: Convex generated upload URL + uploadDocument mutation
      const storageId = await uploadViaConvexStorage(file, mimeType);
      if (!storageId) {
        // Never record a document row without a stored file.
        throw new Error("The file could not be uploaded. Please check your connection and try again.");
      }
      const base = ENV.convexSiteUrl.replace(/\/+$/, "");
      const fileUrl = `${base}/api/storage/files/${encodeURIComponent(storageId)}`;
      const result = (await uploadDocument({
        channelPartnerId: partnerId,
        documentType: docType,
        fileName: file.name,
        storageId,
        fileUrl,
        fileSize: typeof file.size === "number" ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : undefined,
      })) as { isRevision?: boolean } | null;

      toast.success(uploadSuccessMessage(file.name, Boolean(result?.isRevision), partner?.status));
    } catch (err) {
      toast.error(errorMessage(err, "Failed to upload document."));
    } finally {
      setUploadingType(null);
    }
  };

  const remove = async (docId: Id<"channelPartnerDocuments">, title: string, docType?: string) => {
    try {
      if (docType === "profile_image" || title.toLowerCase().includes("profile")) {
        await removeProfilePhoto();
        return;
      }
      await removeDocument({ documentId: docId });
      toast.success(`Removed ${title}.`);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to remove document."));
    }
  };

  const cancelPendingRevision = async (docId: Id<"channelPartnerDocuments">, title: string) => {
    try {
      await cancelRevision({ documentId: docId });
      toast.success(`Cancelled the new copy of ${title}. Your approved copy stays active.`);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to cancel revision."));
    }
  };

  const submitForReview = async () => {
    if (!partnerId || isSubmittingReview) return;
    setIsSubmittingReview(true);
    try {
      const result = (await submitDocuments({ channelPartnerId: partnerId })) as { message?: string } | null;
      // The backend decides what a submission did (review started, added to an open review,
      // nothing to do, or approved outright when documents are optional); show its answer.
      toast.success(result?.message || "Documents submitted for CPM review.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to submit documents for review."));
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return {
    upload,
    uploadProfilePhoto,
    removeProfilePhoto,
    remove,
    cancelPendingRevision,
    submitForReview,
    uploadingType,
    isSubmittingReview,
  };
}
