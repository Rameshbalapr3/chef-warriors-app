import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { triggerTapHaptic } from '@/lib/haptics';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'dark';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = true,
  leftIcon,
  rightIcon,
  style,
  accessibilityLabel,
}: AppButtonProps) {
  const { colors } = useAppTheme();
  const isDisabled = disabled || loading;

  const containerColors: Record<
    ButtonVariant,
    { bg: string; pressedBg: string; border?: string; text: string; elevated?: boolean }
  > = {
    primary: {
      bg: colors.primary,
      pressedBg: colors.primaryPressed,
      text: colors.primaryText,
      elevated: true,
    },
    secondary: {
      bg: colors.primarySoft,
      pressedBg: colors.primaryBorder,
      border: colors.primaryBorder,
      text: colors.primary,
    },
    outline: {
      bg: colors.surface,
      pressedBg: colors.surfaceMuted,
      border: colors.borderStrong,
      text: colors.text,
    },
    danger: {
      bg: colors.danger,
      pressedBg: colors.danger,
      text: '#FFFFFF',
      elevated: true,
    },
    ghost: {
      bg: 'transparent',
      pressedBg: colors.surfaceMuted,
      text: colors.primary,
    },
    dark: {
      bg: colors.darkSurface,
      pressedBg: colors.text,
      text: colors.darkSurfaceText,
      elevated: true,
    },
  };

  const sizeStyles: Record<ButtonSize, { minHeight: number; paddingHorizontal: number; fontSize: number }> = {
    sm: { minHeight: 38, paddingHorizontal: AppSpacing.md, fontSize: 13.5 },
    md: { minHeight: 50, paddingHorizontal: AppSpacing.lg, fontSize: 15 },
    lg: { minHeight: 54, paddingHorizontal: AppSpacing.xl, fontSize: 15.5 },
  };

  const palette = containerColors[variant];
  const dims = sizeStyles[size];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={() => {
        if (!isDisabled) triggerTapHaptic('light');
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        palette.elevated && !isDisabled ? AppShadows.sm : null,
        {
          minHeight: dims.minHeight,
          paddingHorizontal: dims.paddingHorizontal,
          backgroundColor: pressed && !isDisabled ? palette.pressedBg : palette.bg,
          borderColor: palette.border ?? 'transparent',
          borderWidth: palette.border ? 1 : 0,
          opacity: isDisabled ? 0.52 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.text} size="small" />
      ) : (
        <View style={styles.contentRow}>
          {leftIcon ? <Ionicons name={leftIcon} size={18} color={palette.text} /> : null}
          <Text
            style={[styles.text, { color: palette.text, fontSize: dims.fontSize }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}>
            {title}
          </Text>
          {rightIcon ? <Ionicons name={rightIcon} size={18} color={palette.text} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  fullWidth: {
    width: '100%',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.sm,
    minWidth: 0,
    flexShrink: 1,
  },
  text: {
    ...AppTypography.button,
    flexShrink: 1,
  },
});
