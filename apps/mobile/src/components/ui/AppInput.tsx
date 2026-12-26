import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface AppInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  showPasswordToggle?: boolean;
}

export function AppInput({
  label,
  error,
  helperText,
  showPasswordToggle = false,
  secureTextEntry,
  style,
  ...rest
}: AppInputProps) {
  const { colors } = useAppTheme();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isSecure = showPasswordToggle ? !passwordVisible : Boolean(secureTextEntry);

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.border,
          },
        ]}>
        <TextInput
          placeholderTextColor={colors.textMuted}
          secureTextEntry={isSecure}
          style={[styles.input, { color: colors.text }, style]}
          {...rest}
        />
        {showPasswordToggle ? (
          <Pressable
            onPress={() => setPasswordVisible((prev) => !prev)}
            hitSlop={8}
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
        <Text style={[styles.message, { color: colors.danger }]}>{error}</Text>
      ) : helperText ? (
        <Text style={[styles.message, { color: colors.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: AppSpacing.xs,
  },
  label: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  inputWrapper: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    ...AppTypography.body,
  },
  toggleBtn: {
    paddingHorizontal: AppSpacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    ...AppTypography.caption,
  },
});
