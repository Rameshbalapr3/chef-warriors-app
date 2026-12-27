import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DietaryLabel } from '@/types/database';

interface DietaryBadgeProps {
  label?: DietaryLabel | null;
  showText?: boolean;
  size?: 'sm' | 'md';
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
export function DietaryBadge({ label, showText = false, size = 'md' }: DietaryBadgeProps) {
  const { colors } = useAppTheme();
  if (!label) return null;

  const toneMap: Record<DietaryLabel, string> = {
    veg: colors.veg,
    non_veg: colors.nonVeg,
    egg: colors.egg,
    vegan: colors.vegan,
  };

  const color = toneMap[label];
  const boxDim = size === 'sm' ? 14 : 16;
  const dotDim = size === 'sm' ? 6 : 8;
  const isNonVeg = label === 'non_veg';

  return (
    <View style={styles.row} accessibilityLabel={LABELS[label]}>
      <View
        style={[
          styles.box,
          {
            width: boxDim,
            height: boxDim,
            borderColor: color,
            backgroundColor: colors.surface,
          },
        ]}>
        <View
          style={[
            styles.dot,
            isNonVeg ? styles.nonVegMark : null,
            {
              width: dotDim,
              height: dotDim,
              borderRadius: isNonVeg ? 2 : dotDim / 2,
              backgroundColor: color,
            },
          ]}
        />
      </View>
      {showText ? (
        <View style={[styles.textPill, { backgroundColor: `${color}14` }]}>
          <Text style={[styles.text, { color }]}>{LABELS[label]}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
  },
  box: {
    borderWidth: 1.5,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {},
  nonVegMark: {
    transform: [{ rotate: '45deg' }],
  },
  textPill: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 2,
    borderRadius: AppRadius.pill,
  },
  text: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
