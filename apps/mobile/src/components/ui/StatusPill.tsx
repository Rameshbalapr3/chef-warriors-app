import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PulseBeacon } from '@/components/ui/Motion';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export type StatusTone = 'info' | 'warning' | 'success' | 'danger' | 'neutral';

interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  icon?: keyof typeof Ionicons.glyphMap;
  showDot?: boolean;
  pulse?: boolean;
}

export function StatusPill({
  label,
  tone = 'neutral',
  icon,
  showDot = false,
  pulse = true,
}: StatusPillProps) {
  const { colors } = useAppTheme();

  const palette = {
    info: { bg: colors.primarySoft, text: colors.primary },
    warning: { bg: colors.warningSoft, text: colors.warning },
    success: { bg: colors.successSoft, text: colors.success },
    danger: { bg: colors.dangerSoft, text: colors.danger },
    neutral: { bg: colors.surfaceMuted, text: colors.textSecondary },
  }[tone];

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {showDot ? <PulseBeacon color={palette.text} size={7} active={pulse} /> : null}
      {icon ? <Ionicons name={icon} size={13} color={palette.text} /> : null}
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 1,
    paddingHorizontal: AppSpacing.sm + 2,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  text: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
