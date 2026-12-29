import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { BounceOnChange, FadeInView } from '@/components/ui/Motion';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useProductDetailQuery, useRestaurantSettingsQuery } from '@/features/menu/hooks';
import {
  calculateCartItemLineTotalPaise,
  formatPaise,
  getVariantUnitPricePaise,
} from '@/lib/money';
import { useCartStore } from '@/store/cartStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import type { Addon, ProductAddonGroup } from '@/types/database';

const QUICK_INSTRUCTION_CHIPS = ['Less spicy', 'No onions', 'Extra cutlery', 'Pack separately'];

export default function ProductDetailScreen() {
  const { id, editKey } = useLocalSearchParams<{ id: string; editKey?: string }>();
  const { colors } = useAppTheme();
  const { isCompactPhone, horizontalPadding, productHeroHeight, galleryImageWidth } =
    useResponsive();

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

  const isQuickChipActive = (chip: string) =>
    specialInstructions
      .split(',')
      .map((part) => part.trim().toLowerCase())
      .includes(chip.toLowerCase());

  const toggleQuickInstruction = (chip: string) => {
    const parts = specialInstructions
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const existsIdx = parts.findIndex((p) => p.toLowerCase() === chip.toLowerCase());
    if (existsIdx >= 0) {
      parts.splice(existsIdx, 1);
      setSpecialInstructions(parts.join(', '));
      return;
    }
    const next = [...parts, chip].join(', ');
    if (next.length <= 200) {
      setSpecialInstructions(next);
    }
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
  const usesBaseOffer =
    (!selectedVariant || selectedVariant.price_paise === null || selectedVariant.price_paise === undefined) &&
    product.offer_price_paise !== null &&
    product.offer_price_paise < product.price_paise;
  const strikePricePaise = usesBaseOffer
    ? Math.max(0, product.price_paise + (selectedVariant?.price_delta_paise ?? 0))
    : null;
  const hasOffer = strikePricePaise !== null && strikePricePaise > unitPricePaise;
  const discountPct = hasOffer
    ? Math.round(((strikePricePaise - unitPricePaise) / strikePricePaise) * 100)
    : 0;
  const existingCartQty = editingItem
    ? 0
    : items
        .filter((i) => i.productId === product.id)
        .reduce((sum, i) => sum + i.quantity, 0);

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

  const stickyBottomBar = (
    <View
      style={[
        styles.stickyFooterWrap,
        AppShadows.floating,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}>
      {validationError ? (
        <View
          style={[
            styles.stickyErrorRow,
            { backgroundColor: colors.dangerSoft, borderBottomColor: colors.danger },
          ]}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{validationError}</Text>
        </View>
      ) : addonsTotalPaise > 0 ? (
        <View style={[styles.breakdownRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.breakdownText, { color: colors.textSecondary }]}>
            Base {formatPaise(unitPricePaise, currency)} + Add-ons{' '}
            {formatPaise(addonsTotalPaise, currency)}
            {quantity > 1 ? ` × ${quantity}` : ''}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.stickyBar,
          {
            paddingHorizontal: horizontalPadding,
            gap: isCompactPhone ? AppSpacing.sm : AppSpacing.md,
          },
        ]}>
        <QuantityStepper
          size={isCompactPhone ? 'sm' : 'md'}
          quantity={quantity}
          onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
          onIncrement={() => setQuantity((q) => Math.min(50, q + 1))}
          decreaseLabel="Decrease quantity"
          increaseLabel="Increase quantity"
        />
        <BounceOnChange triggerKey={totalPaise} style={styles.ctaWrap}>
          <AppButton
            size={isCompactPhone ? 'sm' : 'md'}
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
        </BounceOnChange>
      </View>
    </View>
  );

  return (
    <ScreenContainer
      scrollable
      keyboardAvoiding
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      stickyFooter={stickyBottomBar}>
      {/* Hero Dish Photo */}
      <View style={styles.heroWrap}>
        {product.images && product.images.length > 1 ? (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.heroGallery}>
            {product.images.map((uri, idx) => (
              <Image
                key={`${uri}-${idx}`}
                source={{ uri }}
                style={[styles.heroImageWide, { width: galleryImageWidth, height: productHeroHeight }]}
                contentFit="cover"
              />
            ))}
          </ScrollView>
        ) : product.images?.[0] ? (
          <Image
            source={{ uri: product.images[0] }}
            style={[styles.heroImage, { height: productHeroHeight }]}
            contentFit="cover"
            transition={250}
          />
        ) : (
          <View
            style={[
              styles.heroPlaceholder,
              {
                height: Math.min(productHeroHeight, 128),
                backgroundColor: colors.surfaceTint,
                borderColor: colors.border,
              },
            ]}>
            <View style={[styles.heroPlateCircle, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="restaurant" size={30} color={colors.primary} />
            </View>
            <Text style={[styles.heroPlaceholderText, { color: colors.textMuted }]}>
              Freshly prepared to order
            </Text>
          </View>
        )}

        <View style={styles.heroBadgesRow}>
          {product.is_featured ? (
            <StatusPill label="Bestseller" tone="info" icon="flame" />
          ) : null}
          {discountPct > 0 ? (
            <StatusPill label={`${discountPct}% OFF`} tone="success" icon="pricetag" />
          ) : null}
          {existingCartQty > 0 ? (
            <StatusPill label={`${existingCartQty} in cart`} tone="success" icon="bag-check" />
          ) : null}
          {!product.is_available ? (
            <StatusPill label="Sold Out" tone="danger" />
          ) : null}
        </View>
      </View>

      {/* Product Info Card */}
      <FadeInView offsetY={10}>
        <View
          style={[
            styles.infoCard,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
        <View style={styles.metaTopRow}>
          <DietaryBadge label={product.dietary_label} showText />
          {product.prep_time_minutes ? (
            <View style={[styles.prepPill, { backgroundColor: colors.surfaceMuted }]}>
              <Ionicons name="time-outline" size={13} color={colors.textSecondary} />
              <Text style={[styles.prepText, { color: colors.textSecondary }]}>
                {product.prep_time_minutes} min prep
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.title, { color: colors.text }]}>{product.name}</Text>

        <View style={styles.priceRow}>
          <Text style={[styles.basePrice, { color: colors.text }]}>
            {formatPaise(unitPricePaise, currency)}
          </Text>
          {hasOffer && strikePricePaise !== null ? (
            <Text style={[styles.strikePrice, { color: colors.textMuted }]}>
              {formatPaise(strikePricePaise, currency)}
            </Text>
          ) : null}
        </View>

        {product.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]}>{product.description}</Text>
        ) : null}
      </View>
      </FadeInView>

      {/* Variants */}
      {product.product_variants && product.product_variants.length > 0 ? (
        <View
          style={[
            styles.sectionCard,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.groupHeaderRow}>
            <View style={styles.groupHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Choose Size / Variant
              </Text>
              <Text style={[styles.groupRule, { color: colors.textMuted }]}>
                Select 1 portion size
              </Text>
            </View>
            <StatusPill
              label={selectedVariant ? 'Selected ✓' : 'Required'}
              tone={selectedVariant ? 'success' : 'info'}
            />
          </View>

          {product.product_variants.map((variant) => {
            const selected = variant.id === selectedVariant?.id;
            const variantPrice = getVariantUnitPricePaise(product, variant);
            return (
              <Pressable
                key={variant.id}
                onPress={() => {
                  setValidationError(null);
                  setSelectedVariantId(variant.id);
                }}
                accessibilityRole="button"
                style={[
                  styles.optionRow,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primarySoft : colors.surfaceElevated,
                  },
                ]}>
                <View style={styles.optionLeft}>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? colors.primary : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.optionLabel,
                      { color: colors.text, fontWeight: selected ? '700' : '500' },
                    ]}>
                    {variant.name}
                  </Text>
                </View>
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
        const isSingle = group.max_select === 1;
        const isRequiredGroup = minReq > 0;
        const isSatisfied = selectedIds.length >= minReq;
        const showMissingHighlight = Boolean(validationError && isRequiredGroup && !isSatisfied);
        return (
          <View
            key={group.id}
            style={[
              styles.sectionCard,
              AppShadows.xs,
              {
                backgroundColor: colors.surface,
                borderColor: showMissingHighlight ? colors.danger : colors.border,
              },
            ]}>
            <View style={styles.groupHeaderRow}>
              <View style={styles.groupHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{group.name}</Text>
                <Text style={[styles.groupRule, { color: colors.textMuted }]}>
                  {minReq > 0
                    ? `Pick ${minReq}–${group.max_select}`
                    : `Select up to ${group.max_select}`}
                </Text>
              </View>
              <StatusPill
                label={
                  isRequiredGroup ? (isSatisfied ? 'Selected ✓' : 'Required') : 'Optional'
                }
                tone={
                  isRequiredGroup ? (isSatisfied ? 'success' : 'info') : 'neutral'
                }
              />
            </View>

            {(group.addons ?? []).map((addon) => {
              const checked = selectedIds.includes(addon.id);
              const iconName = isSingle
                ? checked
                  ? 'radio-button-on'
                  : 'radio-button-off'
                : checked
                  ? 'checkbox'
                  : 'square-outline';

              return (
                <Pressable
                  key={addon.id}
                  onPress={() => toggleAddon(group, addon)}
                  disabled={!addon.is_available}
                  accessibilityRole="button"
                  style={[
                    styles.optionRow,
                    {
                      borderColor: checked ? colors.primary : colors.border,
                      backgroundColor: checked ? colors.primarySoft : colors.surfaceElevated,
                      opacity: addon.is_available ? 1 : 0.48,
                    },
                  ]}>
                  <View style={styles.optionLeft}>
                    <Ionicons
                      name={iconName}
                      size={20}
                      color={checked ? colors.primary : colors.textMuted}
                    />
                    <DietaryBadge label={addon.dietary_label} size="sm" />
                    <Text
                      style={[
                        styles.optionLabel,
                        { color: colors.text, fontWeight: checked ? '700' : '500' },
                      ]}>
                      {addon.name}
                      {!addon.is_available ? ' (Unavailable)' : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.optionPrice,
                      { color: addon.price_paise > 0 ? colors.text : colors.success },
                    ]}>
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
      <View
        style={[
          styles.sectionCard,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.groupHeaderRow}>
          <View style={styles.groupHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Cooking Instructions
            </Text>
            <Text style={[styles.groupRule, { color: colors.textMuted }]}>
              Optional request for the chef
            </Text>
          </View>
          <Text style={[styles.charCounter, { color: colors.textMuted }]}>
            {specialInstructions.length}/200
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickChipsRow}>
          {QUICK_INSTRUCTION_CHIPS.map((chip) => {
            const active = isQuickChipActive(chip);
            return (
              <Pressable
                key={chip}
                onPress={() => toggleQuickInstruction(chip)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}>
                <Ionicons
                  name={active ? 'checkmark' : 'add'}
                  size={13}
                  color={active ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.quickChipText,
                    {
                      color: active ? colors.primary : colors.textSecondary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}>
                  {chip}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <TextInput
          value={specialInstructions}
          onChangeText={setSpecialInstructions}
          placeholder="e.g., Less spicy, no onions, extra napkins..."
          placeholderTextColor={colors.textMuted}
          maxLength={200}
          multiline
          style={[
            styles.notesInput,
            {
              backgroundColor: colors.surfaceElevated,
              color: colors.text,
              borderColor: colors.borderStrong,
            },
          ]}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xxl,
    gap: AppSpacing.md,
  },
  heroWrap: {
    width: '100%',
    gap: AppSpacing.sm,
  },
  heroGallery: {
    width: '100%',
    borderRadius: AppRadius.xl,
  },
  heroImage: {
    width: '100%',
    height: 240,
    borderRadius: AppRadius.xl,
  },
  heroImageWide: {
    width: 340,
    height: 240,
    borderRadius: AppRadius.xl,
    marginRight: AppSpacing.sm,
  },
  heroPlaceholder: {
    width: '100%',
    height: 128,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.xs + 2,
  },
  heroPlateCircle: {
    width: 58,
    height: 58,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlaceholderText: {
    ...AppTypography.caption,
  },
  heroBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: AppSpacing.xs + 2,
  },
  infoCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  prepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.sm + 2,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  prepText: {
    ...AppTypography.caption,
  },
  title: {
    ...AppTypography.h1,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  basePrice: {
    ...AppTypography.h2,
    fontWeight: '800',
  },
  strikePrice: {
    ...AppTypography.body,
    textDecorationLine: 'line-through',
  },
  desc: {
    ...AppTypography.body,
    lineHeight: 22,
  },
  sectionCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm + 2,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  groupHeader: {
    flex: 1,
    gap: 2,
  },
  sectionTitle: {
    ...AppTypography.h3,
  },
  groupRule: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  charCounter: {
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
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    flex: 1,
    minWidth: 0,
  },
  optionLabel: {
    ...AppTypography.body,
    flexShrink: 1,
  },
  optionPrice: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  quickChipsRow: {
    gap: AppSpacing.sm,
    paddingVertical: 2,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  quickChipText: {
    ...AppTypography.caption,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    padding: AppSpacing.md,
    minHeight: 76,
    textAlignVertical: 'top',
    ...AppTypography.body,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
    flex: 1,
  },
  stickyFooterWrap: {
    borderTopWidth: 1,
    width: '100%',
  },
  stickyErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  breakdownRow: {
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  breakdownText: {
    ...AppTypography.caption,
    fontWeight: '600',
    textAlign: 'center',
  },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    width: '100%',
  },
  ctaWrap: {
    flex: 1,
  },
});
