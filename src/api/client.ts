import { ConvexReactClient } from "convex/react";
import { ENV } from "../config/env";

/**
 * Convex's default logger sends every failed call to console.error, which covers the app
 * with a red box in development, even when the screen already handles the error. Keep the
 * lines in the Metro log without raising an overlay.
 */
const logger = {
  logVerbose: () => {},
  log: (...args: unknown[]) => console.log(...args),
  warn: (...args: unknown[]) => console.log("[convex warn]", ...args),
  error: (...args: unknown[]) => console.log("[convex error]", ...args),
};

/**
 * Shared Convex React Native client connected to the configured MMS Convex deployment.
 * `unsavedChangesWarning: false` avoids browser-only beforeunload listeners in React Native.
 */
export const convexClient = new ConvexReactClient(ENV.convexUrl, {
  unsavedChangesWarning: false,
  logger,
});
