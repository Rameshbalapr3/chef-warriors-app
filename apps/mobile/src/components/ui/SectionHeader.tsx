import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  overline?: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

export function SectionHeader({
  title,
  subtitle,
  overline,
  actionLabel,
  onActionPress,
}: SectionHeaderProps) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        {overline ? (
          <Text style={[styles.overline, { color: colors.primary }]}>{overline}</Text>
        ) : null}
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={({ pressed }) => [
            styles.actionPill,
            {
              backgroundColor: pressed ? colors.primaryBorder : colors.primarySoft,
            },
          ]}>
          <Text style={[styles.actionText, { color: colors.primary }]}>{actionLabel}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  overline: {
    ...AppTypography.overline,
    textTransform: 'uppercase',
  },
  title: {
    ...AppTypography.h2,
  },
  subtitle: {
    ...AppTypography.bodySmall,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.pill,
  },
  actionText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
