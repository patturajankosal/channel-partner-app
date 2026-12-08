/**
 * Pure editing logic for the segmented OTP input (src/components/ui/OtpInput.tsx).
 *
 * The component keeps ONE real TextInput (so paste, SMS autofill and IME backspace work)
 * behind six visual boxes. The previous implementation hid the caret and always left the
 * native cursor at the end, so tapping box 2 and pressing backspace removed the LAST digit,
 * and correcting an early digit meant deleting the whole code. These helpers make the
 * native selection follow the box the user touches and keep edits to one digit.
 */

export interface OtpSelection {
  start: number;
  end: number;
}

export interface OtpChangeResult {
  value: string;
  selection: OtpSelection;
  /** True when a whole code arrived at once (paste / SMS autofill). */
  filledAtOnce: boolean;
}

export function sanitizeOtp(text: string, length: number): string {
  return (text || "").replace(/\D/g, "").slice(0, length);
}

/** Selection that represents "cursor after the last entered digit". */
export function endSelection(value: string): OtpSelection {
  return { start: value.length, end: value.length };
}

/**
 * Selection to apply when the user taps box `index`.
 * A filled box is selected so the next key replaces exactly that digit and backspace
 * removes only that digit. Tapping an empty box puts the cursor after the last digit.
 */
export function selectionForBoxTap(value: string, index: number): OtpSelection {
  if (index >= 0 && index < value.length) return { start: index, end: index + 1 };
  return endSelection(value);
}

/** Index of the box to highlight for the given selection. */
export function activeBoxIndex(value: string, selection: OtpSelection, length: number): number {
  const pos = Math.max(0, Math.min(selection.start, value.length));
  return Math.min(pos, length - 1);
}

function commonPrefix(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[i] === b[i]) i++;
  return i;
}

function commonSuffix(a: string, b: string, prefix: number): number {
  const max = Math.min(a.length, b.length) - prefix;
  let i = 0;
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

/**
 * Turn the raw text reported by the native input into the next OTP value + selection.
 *
 * @param prev       current (already sanitized) OTP value
 * @param rawNext    text from onChangeText (may contain non-digits or exceed `length`)
 * @param selection  selection before the edit (where the user was editing)
 */
export function applyOtpChange(
  prev: string,
  rawNext: string,
  selection: OtpSelection,
  length: number,
): OtpChangeResult {
  const next = (rawNext || "").replace(/\D/g, "");
  const selStart = Math.max(0, Math.min(selection.start, prev.length));
  const selEnd = Math.max(selStart, Math.min(selection.end, prev.length));

  // Work out where the edit happened and what was inserted. Prefer the known selection
  // (unambiguous with repeated digits like "112233"); fall back to a prefix/suffix diff.
  let at: number;
  let inserted: string;
  let removed: number;
  const head = prev.slice(0, selStart);
  const tail = prev.slice(selEnd);
  if (
    selStart === selEnd &&
    selStart > 0 &&
    next === prev.slice(0, selStart - 1) + prev.slice(selStart)
  ) {
    // Backspace with a plain cursor: the digit before the cursor was removed.
    at = selStart - 1;
    inserted = "";
    removed = 1;
  } else if (
    next.length >= head.length + tail.length &&
    next.startsWith(head) &&
    next.endsWith(tail) &&
    !(selStart === selEnd && next.length < prev.length)
  ) {
    at = selStart;
    inserted = next.slice(selStart, next.length - tail.length);
    removed = selEnd - selStart;
  } else {
    const prefix = commonPrefix(prev, next);
    const suffix = commonSuffix(prev, next, prefix);
    at = prefix;
    inserted = next.slice(prefix, next.length - suffix);
    removed = prev.length - prefix - suffix;
  }

  // Paste or SMS autofill: a whole code arrived in one change. Replace everything.
  if (inserted.length >= length) {
    const value = inserted.slice(0, length);
    return { value, selection: endSelection(value), filledAtOnce: true };
  }

  // Pure deletion (backspace / cut): remove only what the input removed.
  if (inserted.length === 0) {
    const value = (prev.slice(0, at) + prev.slice(at + removed)).slice(0, length);
    const pos = Math.min(at, value.length);
    return { value, selection: { start: pos, end: pos }, filledAtOnce: false };
  }

  let value: string;
  if (prev.length - removed + inserted.length <= length) {
    // Normal typing, or a selected digit replaced by the new one.
    value = prev.slice(0, at) + inserted + prev.slice(at + removed);
  } else {
    // Code already full and nothing was selected: overwrite the digit(s) at the cursor
    // instead of pushing the last digit off the end.
    const pos = Math.min(at, length - inserted.length);
    value = prev.slice(0, pos) + inserted + prev.slice(pos + inserted.length);
    at = pos;
  }
  value = value.slice(0, length);
  const cursor = Math.min(at + inserted.length, value.length);

  // Keep correcting forward: after replacing a selected digit, select the next filled box so
  // the following key press replaces it too (one digit at a time, never the whole code).
  const nextSelection =
    cursor < value.length && selEnd - selStart === 1
      ? { start: cursor, end: cursor + 1 }
      : { start: cursor, end: cursor };
  return { value, selection: nextSelection, filledAtOnce: false };
}

/** Extract an OTP from clipboard text (e.g. "Your OTP is 123456"). */
export function otpFromClipboard(text: string, length: number): string | null {
  const exact = new RegExp(`(?:^|\\D)(\\d{${length}})(?:\\D|$)`).exec(text || "");
  if (exact) return exact[1];
  const digits = (text || "").replace(/\D/g, "");
  return digits.length === length ? digits : null;
}
