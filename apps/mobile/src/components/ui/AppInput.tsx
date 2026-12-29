import { Ionicons } from '@expo/vector-icons';
import React, { forwardRef, useEffect, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export type AppInputRef = ComponentRef<typeof TextInput>;

interface AppInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  showPasswordToggle?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
}

let webAutofillStyleInjected = false;

function ensureWebAutofillStyle() {
  if (webAutofillStyleInjected || Platform.OS !== 'web' || typeof document === 'undefined') {
    return;
  }
  webAutofillStyleInjected = true;
  if (document.getElementById('cw-web-autofill-fix')) return;
  const style = document.createElement('style');
  style.id = 'cw-web-autofill-fix';
  style.textContent = `
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active {
      -webkit-box-shadow: 0 0 0 1000px transparent inset !important;
      transition: background-color 99999s ease-in-out 0s !important;
    }
  `;
  document.head.appendChild(style);
}

export const AppInput = forwardRef<AppInputRef, AppInputProps>(function AppInput(
  {
    label,
    error,
    helperText,
    showPasswordToggle = false,
    leftIcon,
    secureTextEntry,
    onFocus,
    onBlur,
    style,
    ...rest
  },
  ref,
) {
  const { colors } = useAppTheme();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const isSecure = showPasswordToggle ? !passwordVisible : Boolean(secureTextEntry);

  useEffect(() => {
    ensureWebAutofillStyle();
  }, []);

  const borderColor = error ? colors.danger : focused ? colors.primary : colors.borderStrong;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: focused ? colors.surface : colors.surfaceElevated,
            borderColor,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}>
        {leftIcon ? (
          <View style={styles.leftIconWrap}>
            <Ionicons
              name={leftIcon}
              size={18}
              color={error ? colors.danger : focused ? colors.primary : colors.textMuted}
            />
          </View>
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={isSecure}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            leftIcon ? styles.inputWithLeftIcon : null,
            { color: colors.text },
            style,
          ]}
          {...rest}
        />
        {showPasswordToggle ? (
          <Pressable
            onPress={() => setPasswordVisible((prev) => !prev)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? `Hide ${label}` : `Show ${label}`}
            style={styles.toggleBtn}>
            <Ionicons
              name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textMuted}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View style={styles.errorRow}>
          <Ionicons name="alert-circle" size={13} color={colors.danger} />
          <Text style={[styles.message, { color: colors.danger }]}>{error}</Text>
        </View>
      ) : helperText ? (
        <Text style={[styles.message, { color: colors.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: AppSpacing.xs + 2,
    width: '100%',
  },
  label: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  inputWrapper: {
    minHeight: 50,
    borderRadius: AppRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    overflow: 'hidden',
  },
  leftIconWrap: {
    paddingLeft: AppSpacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm + 2,
    ...AppTypography.body,
  },
  inputWithLeftIcon: {
    paddingLeft: AppSpacing.sm,
  },
  toggleBtn: {
    paddingHorizontal: AppSpacing.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  message: {
    ...AppTypography.caption,
    fontWeight: '500',
    flexShrink: 1,
  },
});
