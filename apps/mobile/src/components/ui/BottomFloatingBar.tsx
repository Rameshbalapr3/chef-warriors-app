import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BounceOnChange, FadeInView } from '@/components/ui/Motion';
import { triggerTapHaptic } from '@/lib/haptics';
import { formatPaise } from '@/lib/money';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

interface BottomFloatingCartBarProps {
  itemCount: number;
  subtotalPaise: number;
  currency?: string;
  onPress: () => void;
  ctaLabel?: string;
}

export function BottomFloatingCartBar({
  itemCount,
  subtotalPaise,
  currency = 'INR',
  onPress,
  ctaLabel = 'View Cart',
}: BottomFloatingCartBarProps) {
  const { colors } = useAppTheme();
  const { horizontalPadding, isCompactPhone } = useResponsive();
  if (itemCount <= 0) return null;

  return (
    <View style={[styles.wrapper, { left: horizontalPadding, right: horizontalPadding }]} pointerEvents="box-none">
      <FadeInView offsetY={16} duration={220}>
        <Pressable
          onPress={() => {
            triggerTapHaptic('light');
            onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${ctaLabel}, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}, ${formatPaise(subtotalPaise, currency)}`}
          style={({ pressed }) => [
            styles.bar,
            AppShadows.floating,
            {
              backgroundColor: colors.primary,
              transform: [{ scale: pressed ? 0.985 : 1 }],
            },
          ]}>
          <View style={styles.left}>
            {!isCompactPhone ? (
              <BounceOnChange triggerKey={itemCount}>
                <View style={styles.countBadge}>
                  <Ionicons name="bag-handle" size={16} color="#FFFFFF" />
                </View>
              </BounceOnChange>
            ) : null}
            <View style={styles.copy}>
              <Text style={styles.countText} numberOfLines={1}>
                {itemCount} {itemCount === 1 ? 'ITEM' : 'ITEMS'} ADDED
              </Text>
              <Text style={styles.totalText} numberOfLines={1}>
                {formatPaise(subtotalPaise, currency)}{' '}
                <Text style={styles.plusTax}>+ taxes</Text>
              </Text>
            </View>
          </View>

          <View style={styles.ctaPill}>
            <Text style={[styles.ctaText, { color: colors.primary }]} numberOfLines={1}>
              {ctaLabel}
            </Text>
            <Ionicons name="arrow-forward" size={15} color={colors.primary} />
          </View>
        </Pressable>
      </FadeInView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: AppSpacing.md,
  },
  bar: {
    borderRadius: AppRadius.lg,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm + 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm + 2,
    flex: 1,
    minWidth: 0,
  },
  countBadge: {
    width: 38,
    height: 38,
    borderRadius: AppRadius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  countText: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  totalText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
  },
  plusTax: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.82)',
  },
  ctaPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm + 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  ctaText: {
    ...AppTypography.bodySmall,
    fontWeight: '800',
  },
});
