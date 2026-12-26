import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useProductDetailQuery, useRestaurantSettingsQuery } from '@/features/menu/hooks';
import {
  calculateCartItemLineTotalPaise,
  formatPaise,
  getVariantUnitPricePaise,
} from '@/lib/money';
import { useCartStore } from '@/store/cartStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Addon, ProductAddonGroup } from '@/types/database';

export default function ProductDetailScreen() {
  const { id, editKey } = useLocalSearchParams<{ id: string; editKey?: string }>();
  const { colors } = useAppTheme();

  const items = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const replaceItem = useCartStore((s) => s.replaceItem);

  const editingItem = useMemo(
    () => (editKey ? items.find((i) => i.key === editKey) ?? null : null),
    [editKey, items],
  );

  const settingsQuery = useRestaurantSettingsQuery();
  const productQuery = useProductDetailQuery(id ?? '');

  const product = productQuery.data ?? null;
  const currency = settingsQuery.data?.currency ?? 'INR';

  const initialAddonsMap = useMemo(() => {
    if (!editingItem || !product?.product_addon_groups?.length) {
      return {} as Record<string, string[]>;
    }
    const chosen = new Set(editingItem.addons.map((a) => a.id));
    const map: Record<string, string[]> = {};
    for (const group of product.product_addon_groups) {
      const matched = (group.addons ?? [])
        .filter((a) => a.is_available && chosen.has(a.id))
        .map((a) => a.id);
      if (matched.length > 0) {
        map[group.id] = matched;
      }
    }
    return map;
  }, [editingItem, product]);

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    editingItem?.variantId ?? null,
  );
  const [addonsOverrideByGroup, setAddonsOverrideByGroup] = useState<Record<string, string[]> | null>(
    null,
  );
  const [quantity, setQuantity] = useState<number>(editingItem?.quantity ?? 1);
  const [specialInstructions, setSpecialInstructions] = useState<string>(
    editingItem?.specialInstructions ?? '',
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const selectedAddonsByGroup = addonsOverrideByGroup ?? initialAddonsMap;

  const defaultVariantId = useMemo(() => {
    if (!product?.product_variants?.length) return null;
    const defaultVar =
      product.product_variants.find((v) => v.is_default) ?? product.product_variants[0];
    return defaultVar.id;
  }, [product]);

  const effectiveVariantId = selectedVariantId ?? defaultVariantId;

  const selectedVariant = useMemo(() => {
    if (!product?.product_variants?.length) return null;
    return (
      product.product_variants.find((v) => v.id === effectiveVariantId) ??
      product.product_variants.find((v) => v.id === defaultVariantId) ??
      null
    );
  }, [product, effectiveVariantId, defaultVariantId]);

  const selectedAddons = useMemo(() => {
    if (!product?.product_addon_groups?.length) return [];
    const chosenIds = new Set(Object.values(selectedAddonsByGroup).flat());
    const result: { id: string; groupName: string; name: string; pricePaise: number }[] = [];
    for (const group of product.product_addon_groups) {
      for (const addon of group.addons ?? []) {
        if (chosenIds.has(addon.id)) {
          result.push({
            id: addon.id,
            groupName: group.name,
            name: addon.name,
            pricePaise: addon.price_paise,
          });
        }
      }
    }
    return result;
  }, [product, selectedAddonsByGroup]);

  const toggleAddon = (group: ProductAddonGroup, addon: Addon) => {
    if (!addon.is_available) return;
    setValidationError(null);
    const base = addonsOverrideByGroup ?? initialAddonsMap;
    const current = base[group.id] ?? [];
    const exists = current.includes(addon.id);

    if (exists) {
      setAddonsOverrideByGroup({
        ...base,
        [group.id]: current.filter((x) => x !== addon.id),
      });
      return;
    }
    if (group.max_select === 1) {
      setAddonsOverrideByGroup({ ...base, [group.id]: [addon.id] });
      return;
    }
    if (current.length >= group.max_select) {
      setValidationError(`You can select up to ${group.max_select} option(s) in ${group.name}.`);
      return;
    }
    setAddonsOverrideByGroup({ ...base, [group.id]: [...current, addon.id] });
  };

  if (productQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading dish details..." />
      </ScreenContainer>
    );
  }

  if (productQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Could not load dish details."
          onRetry={() => void productQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  if (!product) {
    return (
      <ScreenContainer>
        <EmptyState
          title="Dish unavailable"
          message="This item is no longer active on the menu."
          actionLabel="Back to Menu"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  const unitPricePaise = getVariantUnitPricePaise(product, selectedVariant);
  const addonsTotalPaise = selectedAddons.reduce((sum, a) => sum + a.pricePaise, 0);
  const totalPaise = calculateCartItemLineTotalPaise(unitPricePaise, addonsTotalPaise, quantity);

  const handleSaveToCart = () => {
    setValidationError(null);
    if ((product.product_variants?.length ?? 0) > 0 && !selectedVariant) {
      setValidationError('Please select a portion/variant.');
      return;
    }

    for (const group of product.product_addon_groups ?? []) {
      const chosenCount = (selectedAddonsByGroup[group.id] ?? []).length;
      const minReq = group.is_required ? Math.max(1, group.min_select) : group.min_select;
      if (chosenCount < minReq) {
        setValidationError(`Please select at least ${minReq} option(s) in ${group.name}.`);
        return;
      }
    }

    const payload = {
      productId: product.id,
      productName: product.name,
      imageUrl: product.images?.[0] ?? null,
      dietaryLabel: product.dietary_label,
      variantId: selectedVariant?.id ?? null,
      variantName: selectedVariant?.name ?? null,
      unitPricePaise,
      addons: selectedAddons,
      quantity,
      specialInstructions,
    };

    if (editingItem) {
      replaceItem(editingItem.key, payload);
      router.replace('/cart');
      return;
    }

    addItem(payload);
    router.push('/cart');
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      {product.images?.[0] ? (
        <Image source={{ uri: product.images[0] }} style={styles.heroImage} contentFit="cover" />
      ) : (
        <View style={[styles.heroPlaceholder, { backgroundColor: colors.surfaceMuted }]}>
          <Ionicons name="fast-food-outline" size={48} color={colors.textMuted} />
        </View>
      )}

      <View style={styles.metaHeader}>
        <DietaryBadge label={product.dietary_label} showText />
        <Text style={[styles.title, { color: colors.text }]}>{product.name}</Text>
        {product.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]}>{product.description}</Text>
        ) : null}
        <Text style={[styles.basePrice, { color: colors.text }]}>
          {formatPaise(unitPricePaise, currency)}
        </Text>
      </View>

      {/* Variants */}
      {product.product_variants && product.product_variants.length > 0 ? (
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Choose Size / Variant</Text>
          {product.product_variants.map((variant) => {
            const selected = variant.id === selectedVariant?.id;
            const variantPrice = getVariantUnitPricePaise(product, variant);
            return (
              <Pressable
                key={variant.id}
                onPress={() => setSelectedVariantId(variant.id)}
                style={[
                  styles.optionRow,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primarySoft : colors.surface,
                  },
                ]}>
                <Text style={[styles.optionLabel, { color: colors.text }]}>{variant.name}</Text>
                <Text style={[styles.optionPrice, { color: colors.text }]}>
                  {formatPaise(variantPrice, currency)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Add-on Groups */}
      {(product.product_addon_groups ?? []).map((group) => {
        const minReq = group.is_required ? Math.max(1, group.min_select) : group.min_select;
        const selectedIds = selectedAddonsByGroup[group.id] ?? [];
        return (
          <View
            key={group.id}
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.groupHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{group.name}</Text>
              <Text style={[styles.groupRule, { color: colors.textMuted }]}>
                {minReq > 0
                  ? `Required • Pick ${minReq}–${group.max_select}`
                  : `Optional • Up to ${group.max_select}`}
              </Text>
            </View>
            {(group.addons ?? []).map((addon) => {
              const checked = selectedIds.includes(addon.id);
              return (
                <Pressable
                  key={addon.id}
                  onPress={() => toggleAddon(group, addon)}
                  disabled={!addon.is_available}
                  style={[
                    styles.optionRow,
                    {
                      borderColor: checked ? colors.primary : colors.border,
                      backgroundColor: checked ? colors.primarySoft : colors.surface,
                      opacity: addon.is_available ? 1 : 0.5,
                    },
                  ]}>
                  <View style={styles.addonLeft}>
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={checked ? colors.primary : colors.textMuted}
                    />
                    <DietaryBadge label={addon.dietary_label} />
                    <Text style={[styles.optionLabel, { color: colors.text }]}>
                      {addon.name}
                      {!addon.is_available ? ' (Unavailable)' : ''}
                    </Text>
                  </View>
                  <Text style={[styles.optionPrice, { color: colors.text }]}>
                    {addon.price_paise > 0
                      ? `+${formatPaise(addon.price_paise, currency)}`
                      : 'Included'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}

      {/* Special Instructions */}
      <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Cooking Instructions</Text>
        <TextInput
          value={specialInstructions}
          onChangeText={setSpecialInstructions}
          placeholder="Optional note for kitchen (e.g., less spicy, no onions)"
          placeholderTextColor={colors.textMuted}
          maxLength={200}
          multiline
          style={[
            styles.notesInput,
            { backgroundColor: colors.background, color: colors.text, borderColor: colors.border },
          ]}
        />
      </View>

      {validationError ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{validationError}</Text>
      ) : null}

      {/* Quantity & Save CTA */}
      <View style={styles.bottomBar}>
        <View style={[styles.qtyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            onPress={() => setQuantity((q) => Math.max(1, q - 1))}
            style={styles.qtyBtn}
            accessibilityLabel="Decrease quantity">
            <Ionicons name="remove" size={20} color={colors.text} />
          </Pressable>
          <Text style={[styles.qtyText, { color: colors.text }]}>{quantity}</Text>
          <Pressable
            onPress={() => setQuantity((q) => Math.min(50, q + 1))}
            style={styles.qtyBtn}
            accessibilityLabel="Increase quantity">
            <Ionicons name="add" size={20} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.ctaWrap}>
          <AppButton
            title={
              !product.is_available
                ? 'Currently Unavailable'
                : editingItem
                  ? `Update Cart • ${formatPaise(totalPaise, currency)}`
                  : `Add to Cart • ${formatPaise(totalPaise, currency)}`
            }
            disabled={!product.is_available}
            onPress={handleSaveToCart}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroImage: {
    width: '100%',
    height: 220,
    borderRadius: AppRadius.lg,
  },
  heroPlaceholder: {
    width: '100%',
    height: 180,
    borderRadius: AppRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaHeader: {
    gap: AppSpacing.xs,
  },
  title: {
    ...AppTypography.h2,
  },
  desc: {
    ...AppTypography.body,
  },
  basePrice: {
    ...AppTypography.h3,
  },
  sectionCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  groupHeader: {
    gap: 2,
  },
  sectionTitle: {
    ...AppTypography.title,
  },
  groupRule: {
    ...AppTypography.caption,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  addonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    flex: 1,
  },
  optionLabel: {
    ...AppTypography.body,
    flexShrink: 1,
  },
  optionPrice: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    padding: AppSpacing.md,
    minHeight: 72,
    textAlignVertical: 'top',
    ...AppTypography.body,
  },
  errorText: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.lg,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: AppRadius.md,
    height: 48,
  },
  qtyBtn: {
    paddingHorizontal: AppSpacing.md,
    height: '100%',
    justifyContent: 'center',
  },
  qtyText: {
    ...AppTypography.title,
    minWidth: 24,
    textAlign: 'center',
  },
  ctaWrap: {
    flex: 1,
  },
});
