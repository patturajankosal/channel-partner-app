import type { ActivationCodeStatus } from "../types/api";

/**
 * Pure helpers for the activation screen. All times come from the server as absolute
 * timestamps; the screen passes its own clock in so countdowns tick without refetching.
 */

export type CodeView =
  /** No code has been issued to this number yet. */
  | { kind: "none" }
  /** Being handed to the SMS/WhatsApp providers right now. */
  | { kind: "sending" }
  /** Neither provider accepted it. */
  | { kind: "failed" }
  | {
      kind: "active";
      sms: boolean;
      whatsapp: boolean;
      sentAt: number;
      expiresInSec: number;
      attemptsRemaining: number;
    }
  | { kind: "expired" }
  | { kind: "locked"; unlockInSec: number }
  | { kind: "used" };

export function secondsUntil(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

export function codeView(code: ActivationCodeStatus | null | undefined, now: number): CodeView {
  if (!code) return { kind: "none" };
  if (code.consumed) return { kind: "used" };
  if (code.lockedUntil && code.lockedUntil > now)
    return { kind: "locked", unlockInSec: secondsUntil(code.lockedUntil, now) };
  if (code.expiresAt <= now) return { kind: "expired" };
  if (code.delivery === "pending") return { kind: "sending" };
  if (code.delivery === "failed") return { kind: "failed" };
  return {
    kind: "active",
    sms: code.sms,
    whatsapp: code.whatsapp,
    sentAt: code.sentAt,
    expiresInSec: secondsUntil(code.expiresAt, now),
    attemptsRemaining: code.attemptsRemaining,
  };
}

export interface ResendView {
  /** True when a send/resend request would not be refused for timing reasons. */
  canResend: boolean;
  /** Seconds until the cooldown (or lockout) ends; 0 when free. */
  waitSec: number;
  /** Resends left in the current activation session; null before any code exists. */
  resendsLeft: number | null;
  /** Session resend limit reached: no resend until `limitResetsInSec`. */
  limitReached: boolean;
  limitResetsInSec: number;
}

/**
 * Resend timing. `serverWaitUntil` is a cooldown the server returned on a refused request
 * (e.g. the daily limit), which can be later than what the status query knows about.
 */
export function resendView(
  code: ActivationCodeStatus | null | undefined,
  now: number,
  serverWaitUntil = 0,
): ResendView {
  const serverWait = secondsUntil(serverWaitUntil, now);
  if (!code)
    return {
      canResend: serverWait === 0,
      waitSec: serverWait,
      resendsLeft: null,
      limitReached: false,
      limitResetsInSec: 0,
    };
  const sessionOpen = code.sessionEndsAt > now;
  const resendsLeft = sessionOpen ? Math.max(0, code.maxResends - code.resendsUsed) : code.maxResends;
  const limitReached = sessionOpen && resendsLeft === 0;
  const waitSec = Math.max(serverWait, secondsUntil(code.resendAvailableAt, now));
  return {
    canResend: !limitReached && waitSec === 0,
    waitSec,
    resendsLeft,
    limitReached,
    limitResetsInSec: limitReached ? secondsUntil(code.sessionEndsAt, now) : 0,
  };
}

/** "m:ss" for countdowns. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Which channels accepted the code, in words. */
export function channelsText(sms: boolean, whatsapp: boolean): string {
  if (sms && whatsapp) return "SMS and WhatsApp";
  if (sms) return "SMS";
  if (whatsapp) return "WhatsApp";
  return "";
}

/**
 * One honest line about delivery. "Accepted" means a provider took the message; we cannot
 * confirm it reached the phone, so the copy never says "delivered".
 */
export function deliveryLine(view: CodeView): string {
  switch (view.kind) {
    case "none":
      return "No code has been sent to this number yet.";
    case "sending":
      return "Sending your code by SMS and WhatsApp…";
    case "failed":
      return "We couldn't hand your code to SMS or WhatsApp. Request a new code.";
    case "active":
      return `Accepted for delivery by ${channelsText(view.sms, view.whatsapp)}. It usually arrives within a minute.`;
    case "expired":
      return "Your last code has expired. Request a new one.";
    case "locked":
      return `Too many incorrect attempts. You can try again in ${formatCountdown(view.unlockInSec)}.`;
    case "used":
      return "That code has already been used.";
  }
}

/** True when a code can be typed and checked now. */
export function canEnterCode(view: CodeView): boolean {
  return view.kind === "active" || view.kind === "sending";
}
