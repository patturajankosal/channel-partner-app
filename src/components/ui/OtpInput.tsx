import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputSelectionChangeEvent,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS } from "../../theme/tokens";
import {
  activeBoxIndex,
  applyOtpChange,
  endSelection,
  otpFromClipboard,
  sanitizeOtp,
  selectionForBoxTap,
  type OtpSelection,
} from "../../utils/otp";

export interface OtpInputHandle {
  focus: () => void;
  blur: () => void;
  /** Clear the code and put the cursor in the first box (e.g. after "Resend code"). */
  reset: () => void;
}

interface OtpInputProps {
  value: string;
  onChange: (val: string) => void;
  length?: number;
  /** Blocks edits (e.g. while verifying) WITHOUT dropping focus or hiding the keyboard. */
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  /** Called once when all digits are present (typed, pasted or autofilled). */
  onComplete?: (code: string) => void;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Segmented one-time-code input.
 *
 * One real TextInput (paste, SMS autofill, IME backspace) sits under the visual boxes.
 * Its native selection follows the box the user taps, so:
 *  - backspace removes exactly one digit,
 *  - tapping a filled box selects that digit and the next key replaces only it,
 *  - pasting / autofilling a full code replaces the whole value,
 *  - long-pressing the boxes pastes a code from the clipboard.
 * See src/utils/otp.ts for the editing rules and src/__tests__/otp.test.ts for coverage.
 */
export const OtpInput = forwardRef<OtpInputHandle, OtpInputProps>(function OtpInput(
  {
    value,
    onChange,
    length = 6,
    disabled = false,
    invalid = false,
    autoFocus = false,
    onComplete,
    accessibilityLabel = "Verification code",
    testID,
  },
  ref,
) {
  const { colors } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const digits = sanitizeOtp(value, length);
  const [selection, setSelection] = useState<OtpSelection>(() => endSelection(digits));
  const [focused, setFocused] = useState(false);
  // Bumped to force the native text back to `digits` when an edit is rejected (disabled).
  const [, setRejectTick] = useState(0);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const prevDigitsRef = useRef(digits);

  // External value changes (parent clears after resend, or sets a value) keep the caret sane.
  useEffect(() => {
    if (prevDigitsRef.current === digits) return;
    prevDigitsRef.current = digits;
    const sel = selectionRef.current;
    if (sel.end > digits.length || sel.start > digits.length) {
      setSelection(endSelection(digits));
    }
  }, [digits]);

  /**
   * Focus AND make sure the soft keyboard is showing. RN's focus() is a no-op when the input
   * is already focused, so after the user dismissed the keyboard (back gesture) a tap on a box
   * would otherwise do nothing visible. Re-focusing brings the keyboard back.
   */
  const focus = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    if (input.isFocused() && !Keyboard.isVisible()) {
      input.blur();
      setTimeout(() => inputRef.current?.focus(), 60);
      return;
    }
    input.focus();
  }, []);

  // autoFocus can run before the window has IME focus on Android; re-assert once mounted.
  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(focus, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focus,
      blur: () => inputRef.current?.blur(),
      reset: () => {
        prevDigitsRef.current = "";
        setSelection({ start: 0, end: 0 });
        onChange("");
        setTimeout(focus, 0);
      },
    }),
    [focus, onChange],
  );

  const commit = (nextValue: string, nextSel: OtpSelection) => {
    prevDigitsRef.current = nextValue;
    setSelection(nextSel);
    if (nextValue !== digits) {
      onChange(nextValue);
      if (nextValue.length === length && digits.length !== length) onComplete?.(nextValue);
    }
  };

  const handleChangeText = (text: string) => {
    if (disabled) {
      setRejectTick((t) => t + 1);
      return;
    }
    const result = applyOtpChange(digits, text, selectionRef.current, length);
    commit(result.value, result.selection);
    if (result.value === digits) setRejectTick((t) => t + 1);
  };

  const handleSelectionChange = (e: TextInputSelectionChangeEvent) => {
    const { start, end } = e.nativeEvent.selection;
    const s = Math.min(start, digits.length);
    const en = Math.min(end, digits.length);
    if (s !== selection.start || en !== selection.end) setSelection({ start: s, end: en });
  };

  const handleBoxPress = (index: number) => {
    setSelection(selectionForBoxTap(digits, index));
    focus();
  };

  const handlePaste = async () => {
    if (disabled) return;
    try {
      const text = await Clipboard.getStringAsync();
      const code = otpFromClipboard(text, length);
      if (code) commit(code, endSelection(code));
    } catch {
      // Clipboard unavailable: ignore, typing still works.
    }
    focus();
  };

  const active = activeBoxIndex(digits, selection, length);
  const hasRange = selection.end - selection.start === 1;

  return (
    <View
      style={styles.container}
      testID={testID}
      accessible
      accessibilityRole="none"
      accessibilityLabel={`${accessibilityLabel}, ${digits.length} of ${length} digits entered`}
      accessibilityHint="Double tap to edit. Tap a box to change that digit."
      accessibilityState={{ disabled }}
      onAccessibilityTap={focus}
    >
      <TextInput
        ref={inputRef}
        value={digits}
        selection={selection}
        onChangeText={handleChangeText}
        onSelectionChange={handleSelectionChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
        importantForAutofill="yes"
        autoCorrect={false}
        spellCheck={false}
        autoFocus={autoFocus}
        caretHidden
        contextMenuHidden
        showSoftInputOnFocus
        selectionColor="transparent"
        underlineColorAndroid="transparent"
        style={styles.hiddenInput}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />

      <View style={styles.row} pointerEvents="box-none">
        {Array.from({ length }).map((_, index) => {
          const char = digits[index] ?? "";
          const isActive = focused && !disabled && index === active;
          const isSelectedDigit = isActive && hasRange && Boolean(char);
          const borderColor = invalid
            ? colors.error
            : isActive
              ? colors.accentPrimary
              : char
                ? colors.borderStrong
                : colors.border;
          return (
            <Pressable
              key={index}
              onPress={() => handleBoxPress(index)}
              onLongPress={handlePaste}
              delayLongPress={450}
              importantForAccessibility="no"
              style={[
                styles.box,
                {
                  backgroundColor: isSelectedDigit
                    ? colors.accentLight
                    : disabled
                      ? colors.surfaceSecondary
                      : colors.surfacePrimary,
                  borderColor,
                  borderWidth: isActive || invalid ? 2 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.digit,
                  { color: disabled ? colors.foregroundSecondary : colors.foregroundPrimary },
                ]}
              >
                {char}
              </Text>
              {isActive && !char ? (
                <View style={[styles.caret, { backgroundColor: colors.accentPrimary }]} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: "relative",
    width: "100%",
  },
  hiddenInput: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: DIMENS.otpBoxHeight,
    opacity: 0,
    color: "transparent",
    fontSize: 16,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  box: {
    flex: 1,
    maxWidth: 52,
    height: DIMENS.otpBoxHeight,
    borderRadius: DIMENS.otpBoxCorner,
    alignItems: "center",
    justifyContent: "center",
  },
  digit: {
    fontFamily: FONTS.monoSemibold,
    fontSize: 22,
  },
  caret: {
    position: "absolute",
    width: 2,
    height: 24,
    borderRadius: 1,
  },
});
