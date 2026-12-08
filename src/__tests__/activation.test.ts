import { describe, expect, it } from "vitest";
import type { ActivationCodeStatus } from "../types/api";
import {
  canEnterCode,
  channelsText,
  codeView,
  deliveryLine,
  formatCountdown,
  resendView,
} from "../utils/activation";

const T0 = 1_800_000_000_000;
function code(over: Partial<ActivationCodeStatus> = {}): ActivationCodeStatus {
  return {
    delivery: "accepted",
    sms: true,
    whatsapp: true,
    sentAt: T0,
    expiresAt: T0 + 600_000,
    consumed: false,
    attemptsRemaining: 3,
    resendAvailableAt: T0 + 30_000,
    resendsUsed: 0,
    maxResends: 3,
    sessionEndsAt: T0 + 600_000,
    ...over,
  };
}

describe("codeView", () => {
  it("no code yet", () => {
    expect(codeView(null, T0)).toEqual({ kind: "none" });
    expect(canEnterCode(codeView(null, T0))).toBe(false);
  });

  it("the registration code can be entered straight away, with a live expiry", () => {
    const v = codeView(code(), T0 + 61_000);
    expect(v).toMatchObject({ kind: "active", expiresInSec: 539, attemptsRemaining: 3 });
    expect(canEnterCode(v)).toBe(true);
  });

  it("a code still being handed to the provider can be typed but says so", () => {
    const v = codeView(code({ delivery: "pending" }), T0);
    expect(v.kind).toBe("sending");
    expect(canEnterCode(v)).toBe(true);
    expect(deliveryLine(v)).toMatch(/Sending/);
  });

  it("failed, expired, locked and used codes cannot be entered", () => {
    expect(codeView(code({ delivery: "failed" }), T0).kind).toBe("failed");
    expect(codeView(code(), T0 + 600_000).kind).toBe("expired");
    expect(codeView(code({ lockedUntil: T0 + 900_000 }), T0)).toEqual({ kind: "locked", unlockInSec: 900 });
    expect(codeView(code({ consumed: true }), T0).kind).toBe("used");
    for (const v of ["failed", "expired", "used"] as const)
      expect(canEnterCode({ kind: v } as never)).toBe(false);
  });

  it("a lockout that has ended no longer blocks", () => {
    expect(codeView(code({ lockedUntil: T0 - 1 }), T0).kind).toBe("active");
  });
});

describe("deliveryLine never claims delivery", () => {
  it.each([
    [true, true, "SMS and WhatsApp"],
    [true, false, "SMS"],
    [false, true, "WhatsApp"],
  ])("sms=%s whatsapp=%s", (sms, whatsapp, words) => {
    const line = deliveryLine(codeView(code({ sms, whatsapp }), T0));
    expect(line).toContain(`Accepted for delivery by ${words}`);
    expect(line).not.toMatch(/delivered/i);
  });
  it("channelsText is empty when nothing accepted", () => {
    expect(channelsText(false, false)).toBe("");
  });
});

describe("resendView", () => {
  it("first send is allowed when there is no code", () => {
    expect(resendView(null, T0)).toMatchObject({ canResend: true, resendsLeft: null });
  });

  it("waits for the cooldown after the registration code", () => {
    expect(resendView(code(), T0 + 10_000)).toMatchObject({ canResend: false, waitSec: 20, resendsLeft: 3 });
    expect(resendView(code(), T0 + 30_000)).toMatchObject({ canResend: true, waitSec: 0 });
  });

  it("a server-reported wait (e.g. daily limit) wins over the cooldown", () => {
    expect(resendView(code(), T0 + 30_000, T0 + 3_630_000)).toMatchObject({ canResend: false, waitSec: 3600 });
  });

  it("stops at the session limit until the session ends", () => {
    const used = code({ resendsUsed: 3, sessionEndsAt: T0 + 600_000 });
    expect(resendView(used, T0 + 60_000)).toMatchObject({
      canResend: false,
      limitReached: true,
      resendsLeft: 0,
      limitResetsInSec: 540,
    });
    expect(resendView(used, T0 + 600_000)).toMatchObject({ canResend: true, limitReached: false, resendsLeft: 3 });
  });

  it("a lockout blocks resends until it ends", () => {
    const locked = code({ lockedUntil: T0 + 900_000, resendAvailableAt: T0 + 900_000 });
    expect(resendView(locked, T0 + 100_000)).toMatchObject({ canResend: false, waitSec: 800 });
  });
});

describe("formatCountdown", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [600, "10:00"],
    [-3, "0:00"],
  ])("%s → %s", (s, out) => expect(formatCountdown(s)).toBe(out));
});
