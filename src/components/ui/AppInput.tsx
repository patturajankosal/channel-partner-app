import React, { forwardRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { ChevronDown, Eye, EyeOff } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS, TYPE } from "../../theme/tokens";
import { AppText } from "./AppText";

export interface AppInputProps extends TextInputProps {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  prefixText?: string;
  isPassword?: boolean;
  monospace?: boolean;
  rightAccessory?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * M Connect-styled text input: 52dp min height, 12dp radius, semantic surface & border,
 * optional +91 prefix, password visibility toggle, inline hint and error.
 */
export type AppInputRef = React.ComponentRef<typeof TextInput>;

export const AppInput = forwardRef<AppInputRef, AppInputProps>(function AppInput(
  {
    label,
    required,
    error,
    hint,
    prefixText,
    isPassword,
    monospace,
    rightAccessory,
    containerStyle,
    editable = true,
    multiline,
    style,
    ...rest
  },
  ref,
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(Boolean(isPassword));

  const borderColor = error ? colors.error : focused ? colors.accentPrimary : colors.border;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? (
        <Text style={[TYPE.label, { color: colors.foregroundPrimary }]}>
          {label}
          {required ? <Text style={{ color: colors.error }}> *</Text> : null}
        </Text>
      ) : null}

      <View
        style={[
          styles.inputBox,
          {
            minHeight: multiline ? 96 : DIMENS.inputHeight,
            alignItems: multiline ? "flex-start" : "center",
            paddingVertical: multiline ? 10 : 0,
            backgroundColor: editable ? colors.surfacePrimary : colors.surfaceSecondary,
            borderColor,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}
      >
        {prefixText ? (
          <View style={[styles.prefixWrap, { borderRightColor: colors.border }]}>
            <Text style={[styles.prefixText, { color: colors.foregroundSecondary }]}>{prefixText}</Text>
          </View>
        ) : null}

        <TextInput
          ref={ref}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          accessibilityHint={error || hint}
          {...rest}
          editable={editable}
          multiline={multiline}
          secureTextEntry={isPassword ? hidden : rest.secureTextEntry}
          placeholderTextColor={colors.foregroundMuted}
          selectionColor={colors.accentPrimary}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: editable ? colors.foregroundPrimary : colors.foregroundSecondary,
              fontFamily: monospace ? FONTS.monoRegular : FONTS.regular,
              textAlignVertical: multiline ? "top" : "center",
            },
            style,
          ]}
        />

        {isPassword ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            hitSlop={8}
            style={styles.eyeBtn}
          >
            {hidden ? (
              <Eye size={19} color={colors.foregroundMuted} />
            ) : (
              <EyeOff size={19} color={colors.foregroundMuted} />
            )}
          </Pressable>
        ) : rightAccessory ? (
          <View style={styles.rightSlot}>{rightAccessory}</View>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" tone="error" style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

/** Read-only field that opens a picker sheet; visually matches AppInput. */
export function SelectField({
  label,
  required,
  value,
  placeholder,
  error,
  hint,
  disabled,
  onPress,
}: {
  label: string;
  required?: boolean;
  value?: string;
  placeholder: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[TYPE.label, { color: colors.foregroundPrimary }]}>
        {label}
        {required ? <Text style={{ color: colors.error }}> *</Text> : null}
      </Text>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || "not selected"}`}
        accessibilityHint="Opens a list of options"
        accessibilityState={{ disabled: Boolean(disabled) }}
        style={({ pressed }) => [
          styles.inputBox,
          styles.selectBox,
          {
            backgroundColor: disabled
              ? colors.surfaceSecondary
              : pressed
                ? colors.surfaceSecondary
                : colors.surfacePrimary,
            borderColor: error ? colors.error : colors.border,
            borderWidth: error ? 1.5 : 1,
          },
        ]}
      >
        <Text
          style={[
            styles.selectVal,
            { color: value ? colors.foregroundPrimary : colors.foregroundMuted },
          ]}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
        <ChevronDown size={18} color={colors.foregroundMuted} />
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="error" style={styles.errorText}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  inputBox: {
    flexDirection: "row",
    borderRadius: DIMENS.inputCorner,
    paddingHorizontal: DIMENS.inputPaddingH,
    gap: 10,
  },
  selectBox: {
    minHeight: DIMENS.inputHeight,
    alignItems: "center",
  },
  prefixWrap: {
    paddingRight: 10,
    borderRightWidth: 1,
    justifyContent: "center",
    alignSelf: "stretch",
    marginVertical: 12,
  },
  prefixText: {
    fontFamily: FONTS.medium,
    fontSize: 16,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 10,
    minHeight: 44,
  },
  selectVal: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 16,
  },
  eyeBtn: {
    minWidth: 40,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  rightSlot: {
    justifyContent: "center",
  },
  errorText: {
    fontFamily: FONTS.medium,
  },
});
