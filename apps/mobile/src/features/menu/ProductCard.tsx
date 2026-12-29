import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { BounceOnChange } from '@/components/ui/Motion';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { getDishVisualTheme } from '@/features/menu/dishVisuals';
import { triggerTapHaptic } from '@/lib/haptics';
import { formatPaise } from '@/lib/money';
import { productRequiresCustomization } from '@/services/menuService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import type { Product } from '@/types/database';

interface ProductCardProps {
  product: Product;
  currency?: string;
  onPress: () => void;
  inCartQuantity?: number;
  totalCartQuantity?: number;
  onQuickAdd?: () => void;
  onIncrement?: () => void;
  onDecrement?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function ProductCard({
  product,
  currency = 'INR',
  onPress,
  inCartQuantity = 0,
  totalCartQuantity,
  onQuickAdd,
  onIncrement,
  onDecrement,
  style,
}: ProductCardProps) {
  const { colors, isDark } = useAppTheme();
  const { isCompactPhone, productMediaWidth, productMediaHeight } = useResponsive();
  const dishTheme = getDishVisualTheme(product);
  const hasOffer =
    product.offer_price_paise !== null && product.offer_price_paise < product.price_paise;
  const displayPrice = hasOffer ? product.offer_price_paise! : product.price_paise;
  const discountPct = hasOffer
    ? Math.round(((product.price_paise - product.offer_price_paise!) / product.price_paise) * 100)
    : 0;
  const imageUri = product.images?.[0];
  const requiresCustomization = productRequiresCustomization(product);
  const customCartCount = totalCartQuantity ?? inCartQuantity;
  const showStepper =
    product.is_available && !requiresCustomization && inCartQuantity > 0 && onIncrement && onDecrement;

  const hasItemInCart = product.is_available && (inCartQuantity > 0 || customCartCount > 0);

  return (
    <View
      style={[
        styles.card,
        AppShadows.xs,
        {
          backgroundColor: colors.surface,
          borderColor: hasItemInCart ? colors.primaryBorder : colors.border,
          padding: isCompactPhone ? AppSpacing.sm + 2 : AppSpacing.md,
          gap: isCompactPhone ? AppSpacing.sm + 2 : AppSpacing.md,
          opacity: product.is_available ? 1 : 0.72,
        },
        style,
      ]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${formatPaise(displayPrice, currency)}`}
        style={({ pressed }) => [styles.info, { opacity: pressed ? 0.78 : 1 }]}>
        <View style={styles.headerRow}>
          <DietaryBadge label={product.dietary_label} size={isCompactPhone ? 'sm' : 'md'} />
          {product.is_featured ? (
            <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="flame" size={11} color={colors.primary} />
              <Text style={[styles.badgeText, { color: colors.primary }]}>Bestseller</Text>
            </View>
          ) : null}
          {!product.is_available ? (
            <View style={[styles.badge, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.badgeText, { color: colors.danger }]}>Sold Out</Text>
            </View>
          ) : null}
          {product.is_available && requiresCustomization && customCartCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="bag-check" size={11} color={colors.success} />
              <Text style={[styles.badgeText, { color: colors.success }]}>
                {customCartCount} in cart
              </Text>
            </View>
          ) : null}
        </View>

        <Text
          style={[styles.name, isCompactPhone ? styles.nameCompact : null, { color: colors.text }]}
          numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: colors.text }]}>
            {formatPaise(displayPrice, currency)}
          </Text>
          {hasOffer ? (
            <Text style={[styles.strikePrice, { color: colors.textMuted }]}>
              {formatPaise(product.price_paise, currency)}
            </Text>
          ) : null}
          {discountPct > 0 ? (
            <View style={[styles.discountPill, { backgroundColor: colors.successSoft }]}>
              <Text style={[styles.discountText, { color: colors.success }]}>
                {discountPct}% OFF
              </Text>
            </View>
          ) : null}
        </View>

        {product.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>
            {product.description}
          </Text>
        ) : null}

        {product.prep_time_minutes ? (
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={13} color={colors.textMuted} />
            <Text style={[styles.metaText, { color: colors.textMuted }]}>
              {product.prep_time_minutes} min prep
            </Text>
          </View>
        ) : null}
      </Pressable>

      <View style={[styles.mediaColumn, { width: productMediaWidth }]}>
        <Pressable
          onPress={onPress}
          accessibilityLabel={`View ${product.name}`}
          style={({ pressed }) => [
            styles.mediaFrame,
            {
              width: productMediaWidth,
              height: productMediaHeight,
              opacity: pressed ? 0.88 : 1,
            },
          ]}>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.image}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View
              style={[
                styles.imagePlaceholder,
                {
                  backgroundColor: isDark ? dishTheme.bgDark : dishTheme.bgLight,
                  borderColor: colors.border,
                },
              ]}>
              <View style={[styles.plateRing, { backgroundColor: dishTheme.ringColor }]}>
                <View style={[styles.plateCircle, AppShadows.xs, { backgroundColor: colors.surface }]}>
                  <Ionicons
                    name={dishTheme.icon}
                    size={isCompactPhone ? 18 : 22}
                    color={dishTheme.accent}
                  />
                </View>
              </View>
            </View>
          )}
        </Pressable>

        <BounceOnChange triggerKey={showStepper ? 'stepper' : 'add'} style={styles.ctaSlot}>
          {showStepper ? (
            <QuantityStepper
              size="sm"
              variant="tinted"
              quantity={inCartQuantity}
              onIncrement={onIncrement}
              onDecrement={onDecrement}
              increaseLabel={`Increase ${product.name}`}
              decreaseLabel={`Decrease ${product.name}`}
            />
          ) : (
            <Pressable
              onPress={() => {
                triggerTapHaptic('light');
                if (product.is_available) {
                  (onQuickAdd ?? onPress)();
                } else {
                  onPress();
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={
                product.is_available ? `Add ${product.name}` : `${product.name} sold out`
              }
              style={({ pressed }) => [
                styles.addBtn,
                AppShadows.xs,
                {
                  minWidth: isCompactPhone ? 76 : 88,
                  backgroundColor: product.is_available ? colors.surface : colors.surfaceMuted,
                  borderColor: product.is_available ? colors.primary : colors.border,
                  opacity: pressed ? 0.8 : 1,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                },
              ]}>
              <Text
                style={[
                  styles.addBtnText,
                  { color: product.is_available ? colors.primary : colors.textMuted },
                ]}>
                {product.is_available ? (requiresCustomization ? 'ADD +' : '+ ADD') : 'Sold out'}
              </Text>
            </Pressable>
          )}
        </BounceOnChange>

        {product.is_available && requiresCustomization ? (
          <Text style={[styles.customNote, { color: colors.textMuted }]}>Customisable</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    width: '100%',
    minWidth: 0,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    alignItems: 'flex-start',
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flexWrap: 'wrap',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 2,
    borderRadius: AppRadius.pill,
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  name: {
    ...AppTypography.title,
    marginTop: 1,
  },
  nameCompact: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flexWrap: 'wrap',
  },
  price: {
    ...AppTypography.title,
    fontWeight: '800',
  },
  strikePrice: {
    ...AppTypography.bodySmall,
    textDecorationLine: 'line-through',
  },
  discountPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: AppRadius.xs,
  },
  discountText: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '800',
  },
  desc: {
    ...AppTypography.bodySmall,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  mediaColumn: {
    alignItems: 'center',
    flexShrink: 0,
  },
  mediaFrame: {
    borderRadius: AppRadius.md,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: AppRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateRing: {
    width: 64,
    height: 64,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateCircle: {
    width: 44,
    height: 44,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaSlot: {
    marginTop: -15,
    alignItems: 'center',
  },
  addBtn: {
    height: 32,
    paddingHorizontal: AppSpacing.sm + 4,
    borderRadius: AppRadius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  customNote: {
    fontSize: 10.5,
    fontWeight: '500',
    marginTop: 3,
  },
});
