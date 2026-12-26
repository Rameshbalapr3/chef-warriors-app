import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DietaryLabel } from '@/types/database';

interface DietaryBadgeProps {
  label?: DietaryLabel | null;
  showText?: boolean;
}

const LABELS: Record<DietaryLabel, string> = {
  veg: 'Veg',
  non_veg: 'Non-Veg',
  egg: 'Egg',
  vegan: 'Vegan',
};

/**
 * Renders a dietary indicator ONLY when explicitly supplied by backend product data.
 */
export function DietaryBadge({ label, showText = false }: DietaryBadgeProps) {
  const { colors } = useAppTheme();
  if (!label) return null;

  const toneMap: Record<DietaryLabel, string> = {
    veg: colors.veg,
    non_veg: colors.nonVeg,
    egg: colors.egg,
    vegan: colors.vegan,
  };

  const color = toneMap[label];

  return (
    <View style={styles.row} accessibilityLabel={LABELS[label]}>
      <View style={[styles.box, { borderColor: color }]}>
        <View style={[styles.dot, { backgroundColor: color }]} />
      </View>
      {showText ? <Text style={[styles.text, { color }]}>{LABELS[label]}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  box: {
    width: 16,
    height: 16,
    borderWidth: 1.5,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  text: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
});
