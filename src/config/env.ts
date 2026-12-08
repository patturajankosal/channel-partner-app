/**
 * Runtime environment configuration for the Channel Partner mobile app.
 *
 * Uses Expo public env vars (EXPO_PUBLIC_*). Never embed Convex admin keys,
 * internal service secrets, or hardcoded production credentials here.
 */

export type AppEnvironment = "development" | "staging" | "production";

const DEFAULT_DEV_CONVEX_URL = "https://dev-convex-mg.theairix.com";
const DEFAULT_DEV_CONVEX_SITE_URL = "https://dev-convex-http-mg.theairix.com";
const DEFAULT_DEV_PORTAL_URL = "https://devcp-mg.theairix.com";

function cleanUrl(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  const target = trimmed || fallback;
  return target.replace(/\/+$/, "");
}

function deriveSiteUrl(convexUrl: string, explicitSiteUrl?: string): string {
  const cleanedExplicit = (explicitSiteUrl ?? "").trim();
  if (cleanedExplicit) return cleanedExplicit.replace(/\/+$/, "");
  if (convexUrl.includes("dev-convex-mg")) return DEFAULT_DEV_CONVEX_SITE_URL;
  if (convexUrl.includes("convex-mfpl")) return "https://api-mfpl.theairix.com";
  if (convexUrl.includes(".convex.cloud")) {
    return convexUrl.replace(".convex.cloud", ".convex.site");
  }
  return DEFAULT_DEV_CONVEX_SITE_URL;
}

const convexUrl = cleanUrl(process.env.EXPO_PUBLIC_CONVEX_URL, DEFAULT_DEV_CONVEX_URL);
const convexSiteUrl = deriveSiteUrl(convexUrl, process.env.EXPO_PUBLIC_CONVEX_SITE_URL);
const portalWebUrl = cleanUrl(process.env.EXPO_PUBLIC_PORTAL_WEB_URL, DEFAULT_DEV_PORTAL_URL);
const rawEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? "development").trim().toLowerCase();
const appEnv: AppEnvironment =
  rawEnv === "production" ? "production" : rawEnv === "staging" ? "staging" : "development";

export const ENV = {
  convexUrl,
  convexSiteUrl,
  portalWebUrl,
  appEnv,
  isDev: appEnv === "development",
  buildLabel: appEnv === "production" ? "" : "QA · DEV BUILD",
  versionLabel: appEnv === "production" ? "1.0.0" : "1.0.0-qa",
} as const;
