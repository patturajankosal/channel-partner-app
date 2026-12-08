import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTheme } from "../theme/ThemeProvider";
import { DIMENS, FONTS } from "../theme/tokens";

interface OtpInputProps {
  value: string;
  onChange: (val: string) => void;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}

/**
 * M Connect OtpBox / Geist Mono 6-digit OTP input.
 * Uses a hidden single TextInput overlaid on 6 visual boxes for reliable paste,
 * SMS autofill, and backspace across Android and iOS keyboards.
 */
export function OtpInputLegacy({
  value,
  onChange,
  length = 6,
  disabled = false,
  invalid = false,
  autoFocus = false,
}: OtpInputProps) {
  const { colors } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const digits = value.replace(/\D/g, "").slice(0, length);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={styles.container}
      accessibilityLabel="6-digit OTP input"
    >
      <TextInput
        ref={inputRef}
        value={digits}
        onChangeText={(txt) => onChange(txt.replace(/\D/g, "").slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        editable={!disabled}
        autoFocus={autoFocus}
        caretHidden
        style={styles.hiddenInput}
      />

      <View style={styles.row}>
        {Array.from({ length }).map((_, index) => {
          const char = digits[index] ?? "";
          const isCurrent = index === digits.length && !disabled;
          const borderColor = invalid
            ? colors.error
            : char || isCurrent
              ? colors.accentPrimary
              : colors.border;

          return (
            <View
              key={index}
              style={[
                styles.box,
                {
                  backgroundColor: colors.surfacePrimary,
                  borderColor,
                  borderWidth: char || isCurrent || invalid ? 1.5 : 1,
                },
              ]}
            >
              <Text style={[styles.digit, { color: colors.foregroundPrimary }]}>
                {char}
              </Text>
            </View>
          );
        })}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    width: "100%",
  },
  hiddenInput: {
    position: "absolute",
    opacity: 0,
    width: "100%",
    height: DIMENS.otpBoxHeight,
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
});
