import { describe, expect, it } from "vitest";
import {
  activeBoxIndex,
  applyOtpChange,
  endSelection,
  otpFromClipboard,
  sanitizeOtp,
  selectionForBoxTap,
} from "../utils/otp";

const L = 6;
const cursor = (n: number) => ({ start: n, end: n });

/** Simulate what Android's EditText reports for a key press at a selection. */
function nativeType(prev: string, sel: { start: number; end: number }, key: string) {
  return prev.slice(0, sel.start) + key + prev.slice(sel.end);
}
function nativeBackspace(prev: string, sel: { start: number; end: number }) {
  if (sel.start !== sel.end) return prev.slice(0, sel.start) + prev.slice(sel.end);
  if (sel.start === 0) return prev;
  return prev.slice(0, sel.start - 1) + prev.slice(sel.start);
}

describe("OTP input editing (regression: whole code removed / digits not editable)", () => {
  it("typing fills boxes left to right", () => {
    let value = "";
    let sel = cursor(0);
    for (const d of "123456") {
      const r = applyOtpChange(value, nativeType(value, sel, d), sel, L);
      value = r.value;
      sel = r.selection;
    }
    expect(value).toBe("123456");
    expect(sel).toEqual(endSelection("123456"));
  });

  it("backspace at the end removes exactly one digit", () => {
    const r = applyOtpChange("123456", nativeBackspace("123456", cursor(6)), cursor(6), L);
    expect(r.value).toBe("12345");
    expect(r.selection).toEqual(cursor(5));
  });

  it("repeated backspace removes one digit per press (never the whole code)", () => {
    let value = "123456";
    let sel = cursor(6);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = applyOtpChange(value, nativeBackspace(value, sel), sel, L);
      value = r.value;
      sel = r.selection;
      seen.push(value);
    }
    expect(seen).toEqual(["12345", "1234", "123"]);
  });

  it("tapping a filled box selects that digit", () => {
    expect(selectionForBoxTap("123456", 2)).toEqual({ start: 2, end: 3 });
    expect(selectionForBoxTap("12", 4)).toEqual(cursor(2));
    expect(activeBoxIndex("123456", { start: 2, end: 3 }, L)).toBe(2);
    expect(activeBoxIndex("123456", cursor(6), L)).toBe(5);
  });

  it("tap box 3 then type replaces only that digit and the rest stays", () => {
    const sel = selectionForBoxTap("123456", 2);
    const r = applyOtpChange("123456", nativeType("123456", sel, "9"), sel, L);
    expect(r.value).toBe("129456");
    // the next filled box is selected so the user can keep correcting
    expect(r.selection).toEqual({ start: 3, end: 4 });
  });

  it("tap box 1 then backspace removes only the first digit (old bug removed the last)", () => {
    const sel = selectionForBoxTap("123456", 0);
    const r = applyOtpChange("123456", nativeBackspace("123456", sel), sel, L);
    expect(r.value).toBe("23456");
    expect(r.selection).toEqual(cursor(0));
  });

  it("typing into a full code with a bare cursor overwrites instead of being dropped", () => {
    const r = applyOtpChange("123456", nativeType("123456", cursor(0), "9"), cursor(0), L);
    expect(r.value).toBe("923456");
    expect(r.selection).toEqual(cursor(1));
  });

  it("is unambiguous with repeated digits", () => {
    const sel = selectionForBoxTap("112233", 3);
    const r = applyOtpChange("112233", nativeType("112233", sel, "9"), sel, L);
    expect(r.value).toBe("112933");
    const b = applyOtpChange("111111", nativeBackspace("111111", cursor(3)), cursor(3), L);
    expect(b.value).toBe("11111");
    expect(b.selection).toEqual(cursor(2));
  });

  it("paste / SMS autofill of a full code replaces everything", () => {
    const r = applyOtpChange("12", nativeType("12", cursor(2), "987654"), cursor(2), L);
    expect(r.value).toBe("987654");
    expect(r.filledAtOnce).toBe(true);
    const spaced = applyOtpChange("", "Your OTP is 4 5 6 7 8 9", cursor(0), L);
    expect(spaced.value).toBe("456789");
  });

  it("strips non-digits typed from a non-numeric keyboard", () => {
    const r = applyOtpChange("12", "12a", cursor(2), L);
    expect(r.value).toBe("12");
    expect(sanitizeOtp(" 1-2 3 ", L)).toBe("123");
  });

  it("extracts a code from clipboard text", () => {
    expect(otpFromClipboard("Your Manju OTP is 482913. Valid 5 min", L)).toBe("482913");
    expect(otpFromClipboard("48 29 13", L)).toBe("482913");
    expect(otpFromClipboard("call 9876543210", L)).toBeNull();
  });
});
