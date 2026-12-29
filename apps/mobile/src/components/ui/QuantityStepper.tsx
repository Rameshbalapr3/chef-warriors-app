import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BounceOnChange } from '@/components/ui/Motion';
import { triggerTapHaptic } from '@/lib/haptics';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

interface QuantityStepperProps {
  quantity: number;
  onDecrement: () => void;
  onIncrement: () => void;
  decreaseLabel?: string;
  increaseLabel?: string;
  size?: 'sm' | 'md';
  variant?: 'surface' | 'tinted';
  maxQuantity?: number;
}

export function QuantityStepper({
  quantity,
  onDecrement,
  onIncrement,
  decreaseLabel = 'Decrease quantity',
  increaseLabel = 'Increase quantity',
  size = 'md',
  variant = 'surface',
  maxQuantity = 50,
}: QuantityStepperProps) {
  const { colors } = useAppTheme();
  const { isCompactPhone } = useResponsive();
  const isSmall = size === 'sm';
  const isTinted = variant === 'tinted';

  const bg = isTinted ? colors.primarySoft : colors.surface;
  const border = isTinted ? colors.primaryBorder : colors.borderStrong;
  const iconColor = isTinted ? colors.primary : colors.text;
  const textColor = isTinted ? colors.primary : colors.text;

  const btnPadding = isSmall ? (isCompactPhone ? 6 : AppSpacing.sm + 1) : AppSpacing.md;

  return (
    <View
      style={[
        styles.box,
        {
          height: isSmall ? 34 : 46,
          backgroundColor: bg,
          borderColor: border,
          borderRadius: isSmall ? AppRadius.sm : AppRadius.md,
        },
      ]}>
      <Pressable
        onPress={() => {
          triggerTapHaptic('light');
          onDecrement();
        }}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={decreaseLabel}
        style={({ pressed }) => [
          styles.btn,
          {
            paddingHorizontal: btnPadding,
            opacity: pressed ? 0.6 : 1,
          },
        ]}>
        <Ionicons name="remove" size={isSmall ? 15 : 18} color={iconColor} />
      </Pressable>
      <BounceOnChange triggerKey={quantity}>
        <Text
          style={[
            isSmall ? styles.qtySmall : styles.qty,
            { color: textColor, minWidth: isSmall ? 18 : 24 },
          ]}>
          {quantity}
        </Text>
      </BounceOnChange>
      <Pressable
        onPress={() => {
          triggerTapHaptic('light');
          onIncrement();
        }}
        disabled={quantity >= maxQuantity}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={increaseLabel}
        style={({ pressed }) => [
          styles.btn,
          {
            paddingHorizontal: btnPadding,
            opacity: quantity >= maxQuantity ? 0.4 : pressed ? 0.6 : 1,
          },
        ]}>
        <Ionicons name="add" size={isSmall ? 15 : 18} color={iconColor} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
  btn: {
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  qty: {
    ...AppTypography.title,
    textAlign: 'center',
  },
  qtySmall: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
    textAlign: 'center',
  },
});
