import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppRadius, AppSpacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface SkeletonBoxProps {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBox({
  width = '100%',
  height,
  borderRadius = AppRadius.sm,
  style,
}: SkeletonBoxProps) {
  const { colors } = useAppTheme();
  const [opacity] = useState(() => new Animated.Value(0.55));

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.55,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.skeleton,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function HomeSkeleton() {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.rowBetween}>
        <View style={styles.col}>
          <SkeletonBox width={140} height={14} />
          <SkeletonBox width={210} height={22} />
        </View>
        <SkeletonBox width={44} height={44} borderRadius={AppRadius.pill} />
      </View>
      <SkeletonBox width="100%" height={48} borderRadius={AppRadius.lg} />
      <SkeletonBox width="100%" height={148} borderRadius={AppRadius.xl} />
      <View style={styles.chipRow}>
        <SkeletonBox width={72} height={36} borderRadius={AppRadius.pill} />
        <SkeletonBox width={108} height={36} borderRadius={AppRadius.pill} />
        <SkeletonBox width={96} height={36} borderRadius={AppRadius.pill} />
      </View>
      <SkeletonBox width={150} height={20} />
      <MenuCardSkeleton />
      <MenuCardSkeleton />
    </View>
  );
}

export function MenuCardSkeleton() {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.cardSkeleton,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <View style={styles.cardLeft}>
        <SkeletonBox width={64} height={16} />
        <SkeletonBox width="85%" height={18} />
        <SkeletonBox width="95%" height={14} />
        <SkeletonBox width={72} height={18} />
      </View>
      <SkeletonBox width={104} height={104} borderRadius={AppRadius.md} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: AppSpacing.lg,
    gap: AppSpacing.lg,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  col: {
    gap: AppSpacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  cardSkeleton: {
    flexDirection: 'row',
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  cardLeft: {
    flex: 1,
    gap: AppSpacing.sm,
  },
});
