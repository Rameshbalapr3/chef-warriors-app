import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { formatPaise } from '@/lib/money';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Product } from '@/types/database';

interface ProductCardProps {
  product: Product;
  currency?: string;
  onPress: () => void;
}

export function ProductCard({ product, currency = 'INR', onPress }: ProductCardProps) {
  const { colors } = useAppTheme();
  const hasOffer =
    product.offer_price_paise !== null && product.offer_price_paise < product.price_paise;
  const displayPrice = hasOffer ? product.offer_price_paise! : product.price_paise;
  const imageUri = product.images?.[0];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatPaise(displayPrice, currency)}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.9 : product.is_available ? 1 : 0.65,
        },
      ]}>
      <View style={styles.info}>
        <View style={styles.headerRow}>
          <DietaryBadge label={product.dietary_label} />
          {product.is_featured ? (
            <View style={[styles.tag, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.tagText, { color: colors.primary }]}>Popular</Text>
            </View>
          ) : null}
          {!product.is_available ? (
            <View style={[styles.tag, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.tagText, { color: colors.danger }]}>Unavailable</Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
          {product.name}
        </Text>

        {product.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>
            {product.description}
          </Text>
        ) : null}

        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: colors.text }]}>
            {formatPaise(displayPrice, currency)}
          </Text>
          {hasOffer ? (
            <Text style={[styles.strikePrice, { color: colors.textMuted }]}>
              {formatPaise(product.price_paise, currency)}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.mediaWrap}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.image} contentFit="cover" />
        ) : (
          <View style={[styles.imagePlaceholder, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="fast-food-outline" size={28} color={colors.textMuted} />
          </View>
        )}
        <View style={[styles.addPill, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
          <Text style={[styles.addPillText, { color: colors.primary }]}>
            {product.is_available ? 'Select' : 'Sold out'}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  info: {
    flex: 1,
    gap: AppSpacing.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
    flexWrap: 'wrap',
  },
  tag: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 2,
    borderRadius: AppRadius.pill,
  },
  tagText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  name: {
    ...AppTypography.title,
  },
  desc: {
    ...AppTypography.bodySmall,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  price: {
    ...AppTypography.title,
  },
  strikePrice: {
    ...AppTypography.bodySmall,
    textDecorationLine: 'line-through',
  },
  mediaWrap: {
    width: 96,
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  image: {
    width: 96,
    height: 84,
    borderRadius: AppRadius.md,
  },
  imagePlaceholder: {
    width: 96,
    height: 84,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPill: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 4,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
    marginTop: -14,
  },
  addPillText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
