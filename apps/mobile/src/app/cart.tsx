import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { calculateCartItemLineTotalPaise, formatPaise } from '@/lib/money';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function CartScreen() {
  const { colors } = useAppTheme();
  const settingsQuery = useRestaurantSettingsQuery();
  const currency = settingsQuery.data?.currency ?? 'INR';

  const items = useCartStore((s) => s.items);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const hydrationError = useCartStore((s) => s.hydrationError);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);

  const totalCount = selectCartCount(items);
  const subtotalPaise = selectCartSubtotalPaise(items);

  if (!hasHydrated) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading your cart..." />
      </ScreenContainer>
    );
  }

  if (hydrationError) {
    return (
      <ScreenContainer>
        <ErrorState
          title="Could not restore cart"
          message={hydrationError}
          onRetry={() => {
            useCartStore.getState().setHydrationError(null);
            void useCartStore.persist.rehydrate();
          }}
        />
      </ScreenContainer>
    );
  }

  if (items.length === 0) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="bag-handle-outline"
          title="Your cart is empty"
          message="Add dishes from the menu to start your order."
          actionLabel="Continue Shopping"
          onAction={() => router.replace('/(tabs)')}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scrollable>
      <View style={styles.topRow}>
        <Text style={[styles.heading, { color: colors.text }]}>
          {totalCount} {totalCount === 1 ? 'item' : 'items'} in cart
        </Text>
        <Pressable onPress={clearCart} accessibilityRole="button" accessibilityLabel="Clear Cart">
          <Text style={[styles.clearText, { color: colors.danger }]}>Clear Cart</Text>
        </Pressable>
      </View>

      {settingsQuery.isError ? (
        <View
          style={[
            styles.warningBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
          <Text style={[styles.warningText, { color: colors.text }]}>
            Unable to refresh store settings. Showing cached item prices.
          </Text>
          <Pressable onPress={() => void settingsQuery.refetch()}>
            <Text style={[styles.retryLink, { color: colors.primary }]}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {items.map((item) => {
        const lineTotal = calculateCartItemLineTotalPaise(
          item.unitPricePaise,
          item.addonsUnitTotalPaise,
          item.quantity,
        );
        const unitCombinedPaise = item.unitPricePaise + item.addonsUnitTotalPaise;

        return (
          <View
            key={item.key}
            style={[
              styles.itemCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.itemBodyRow}>
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumbPlaceholder, { backgroundColor: colors.surfaceMuted }]}>
                  <Ionicons name="fast-food-outline" size={22} color={colors.textMuted} />
                </View>
              )}

              <View style={styles.itemInfo}>
                <View style={styles.itemHeader}>
                  <View style={styles.itemTitleRow}>
                    <DietaryBadge label={item.dietaryLabel} />
                    <Text style={[styles.itemName, { color: colors.text }]}>{item.productName}</Text>
                  </View>
                  <Pressable
                    onPress={() => removeItem(item.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.productName}`}>
                    <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                  </Pressable>
                </View>

                {item.variantName ? (
                  <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                    Variant: {item.variantName}
                  </Text>
                ) : null}

                {item.addons.length > 0 ? (
                  <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                    Add-ons: {item.addons.map((a) => a.name).join(', ')}
                  </Text>
                ) : null}

                {item.specialInstructions ? (
                  <Text style={[styles.itemNote, { color: colors.textMuted }]}>
                    Note: &ldquo;{item.specialInstructions}&rdquo;
                  </Text>
                ) : null}

                <Text style={[styles.unitPrice, { color: colors.textMuted }]}>
                  {formatPaise(unitCombinedPaise, currency)} each
                </Text>
              </View>
            </View>

            <View style={styles.itemBottom}>
              <View style={styles.controlsLeft}>
                <View style={[styles.qtyBox, { borderColor: colors.border }]}>
                  <Pressable
                    onPress={() => updateQuantity(item.key, item.quantity - 1)}
                    style={styles.qtyBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${item.productName} quantity`}>
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </Pressable>
                  <Text style={[styles.qtyText, { color: colors.text }]}>{item.quantity}</Text>
                  <Pressable
                    onPress={() => updateQuantity(item.key, item.quantity + 1)}
                    style={styles.qtyBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${item.productName} quantity`}>
                    <Ionicons name="add" size={16} color={colors.text} />
                  </Pressable>
                </View>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/product/[id]',
                      params: { id: item.productId, editKey: item.key },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${item.productName} customizations`}
                  style={[styles.editBtn, { borderColor: colors.border }]}>
                  <Ionicons name="options-outline" size={14} color={colors.primary} />
                  <Text style={[styles.editBtnText, { color: colors.primary }]}>Edit</Text>
                </Pressable>
              </View>

              <Text style={[styles.lineTotal, { color: colors.text }]}>
                {formatPaise(lineTotal, currency)}
              </Text>
            </View>
          </View>
        );
      })}

      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
            Subtotal ({totalCount} {totalCount === 1 ? 'item' : 'items'})
          </Text>
          <Text style={[styles.summaryValue, { color: colors.text }]}>
            {formatPaise(subtotalPaise, currency)}
          </Text>
        </View>
        <Text style={[styles.serverNote, { color: colors.textMuted }]}>
          Delivery fee, taxes, discounts, and live availability will be calculated at checkout.
        </Text>
      </View>

      <View style={styles.actionsStack}>
        <AppButton
          title={`Proceed to Checkout • ${formatPaise(subtotalPaise, currency)}`}
          onPress={() => router.push('/checkout')}
        />
        <AppButton
          title="Continue Shopping"
          variant="outline"
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heading: { ...AppTypography.h3 },
  clearText: { ...AppTypography.bodySmall, fontWeight: '700' },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  warningText: { ...AppTypography.caption, flex: 1 },
  retryLink: { ...AppTypography.caption, fontWeight: '700' },
  itemCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  itemBodyRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: AppRadius.md,
  },
  thumbPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: {
    flex: 1,
    gap: 3,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
    flex: 1,
  },
  itemName: { ...AppTypography.title, flexShrink: 1 },
  itemMeta: { ...AppTypography.bodySmall },
  itemNote: { ...AppTypography.caption, fontStyle: 'italic' },
  unitPrice: { ...AppTypography.caption },
  itemBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  controlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: AppRadius.sm,
  },
  qtyBtn: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 2,
  },
  qtyText: {
    ...AppTypography.body,
    fontWeight: '700',
    minWidth: 20,
    textAlign: 'center',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: AppSpacing.xs + 2,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
  },
  editBtnText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  lineTotal: {
    ...AppTypography.title,
  },
  summaryCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: { ...AppTypography.body },
  summaryValue: { ...AppTypography.h3 },
  serverNote: { ...AppTypography.caption },
  actionsStack: {
    gap: AppSpacing.sm,
    paddingBottom: AppSpacing.lg,
  },
});
