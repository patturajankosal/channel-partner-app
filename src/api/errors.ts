import { TimeoutError } from "../utils/timeout";

/**
 * Extracts user-safe error messages from Convex / HTTP failures without exposing
 * internal stack traces, request IDs, tokens, or PII.
 */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  if (error instanceof TimeoutError) return error.message;
  const raw =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : typeof (error as { message?: unknown }).message === "string"
          ? String((error as { message: string }).message)
          : "";

  if (!raw.trim()) return fallback;

  // Strip Convex wrapper prefixes like "[CONVEX M(...)] [Request ID: ...] Server Error Uncaught Error: "
  let cleaned = raw
    .replace(/\[CONVEX [^\]]+\]\s*/g, "")
    .replace(/\[Request ID: [^\]]+\]\s*/g, "")
    .replace(/^Server Error\s*/i, "")
    .replace(/^Uncaught Error:\s*/i, "")
    .replace(/\s*at handler\s*\([^)]+\).*$/s, "")
    .trim();

  if (!cleaned) return fallback;
  // The app and the deployed backend are released separately: never show their internals.
  if (/could not find public function/i.test(cleaned)) {
    return "This feature isn't available on the server yet. Please try again later or contact the CPM desk.";
  }
  if (/ArgumentValidationError/i.test(cleaned)) {
    return "The server couldn't accept this request from the app. Please try again later or contact the CPM desk.";
  }
  if (cleaned === "UNAUTHORIZED" || cleaned === "SESSION_EXPIRED") {
    return "Your session has expired. Please sign in again.";
  }
  if (cleaned === "ACCOUNT_SUSPENDED") {
    return "Your Channel Partner account is temporarily suspended. Please contact the CPM desk.";
  }
  if (cleaned === "ACCOUNT_NOT_APPROVED") {
    return "Your account must be approved before performing this action.";
  }
  if (/network request failed|failed to fetch|timeout|aborted/i.test(cleaned)) {
    return "Network connection error. Please check your internet and try again.";
  }
  return cleaned;
}
