import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { calculateCartItemLineTotalPaise, formatPaise } from '@/lib/money';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

export default function CartScreen() {
  const { colors } = useAppTheme();
  const { isCompactPhone, horizontalPadding } = useResponsive();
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

  const thumbSize = isCompactPhone ? 62 : 76;

  const stickyCheckoutFooter = (
    <View
      style={[
        styles.stickyFooter,
        AppShadows.floating,
        {
          paddingHorizontal: horizontalPadding,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}>
      <AppButton
        title={`Proceed to Checkout • ${formatPaise(subtotalPaise, currency)}`}
        rightIcon="arrow-forward"
        onPress={() => router.push('/checkout')}
      />
      <AppButton
        title="Continue Shopping"
        variant="ghost"
        size="sm"
        onPress={() => router.replace('/(tabs)')}
      />
    </View>
  );

  return (
    <ScreenContainer
      scrollable
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      stickyFooter={stickyCheckoutFooter}>
      <View style={styles.topRow}>
        <View style={styles.countGroup}>
          <View style={[styles.bagBadge, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="bag-handle" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.heading, { color: colors.text }]}>
            {totalCount} {totalCount === 1 ? 'item' : 'items'} in cart
          </Text>
        </View>

        <Pressable
          onPress={clearCart}
          accessibilityRole="button"
          accessibilityLabel="Clear Cart"
          style={({ pressed }) => [
            styles.clearPill,
            { backgroundColor: colors.dangerSoft, opacity: pressed ? 0.75 : 1 },
          ]}>
          <Ionicons name="trash-outline" size={14} color={colors.danger} />
          <Text style={[styles.clearText, { color: colors.danger }]}>Clear Cart</Text>
        </Pressable>
      </View>

      {settingsQuery.isError ? (
        <View
          style={[
            styles.warningBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}>
          <Ionicons name="alert-circle" size={18} color={colors.warning} />
          <Text style={[styles.warningText, { color: colors.text }]}>
            Unable to refresh store settings. Showing cached item prices.
          </Text>
          <Pressable onPress={() => void settingsQuery.refetch()} accessibilityRole="button">
            <Text style={[styles.retryLink, { color: colors.primary }]}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.itemsStack}>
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
                AppShadows.xs,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <View style={styles.itemBodyRow}>
                {item.imageUrl ? (
                  <Image
                    source={{ uri: item.imageUrl }}
                    style={[styles.thumb, { width: thumbSize, height: thumbSize }]}
                    contentFit="cover"
                  />
                ) : (
                  <View
                    style={[
                      styles.thumbPlaceholder,
                      {
                        width: thumbSize,
                        height: thumbSize,
                        backgroundColor: colors.surfaceTint,
                        borderColor: colors.border,
                      },
                    ]}>
                    <Ionicons name="restaurant" size={isCompactPhone ? 20 : 24} color={colors.primary} />
                  </View>
                )}

                <View style={styles.itemInfo}>
                  <View style={styles.itemHeader}>
                    <View style={styles.itemTitleRow}>
                      <DietaryBadge label={item.dietaryLabel} size="sm" />
                      <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
                        {item.productName}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => removeItem(item.key)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.productName}`}
                      style={[styles.removeBtn, { backgroundColor: colors.surfaceMuted }]}>
                      <Ionicons name="close" size={16} color={colors.textMuted} />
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
                    <View style={[styles.noteBox, { backgroundColor: colors.surfaceTint }]}>
                      <Ionicons name="chatbox-ellipses-outline" size={12} color={colors.textMuted} />
                      <Text style={[styles.itemNote, { color: colors.textSecondary }]}>
                        &ldquo;{item.specialInstructions}&rdquo;
                      </Text>
                    </View>
                  ) : null}

                  <Text style={[styles.unitPrice, { color: colors.textMuted }]}>
                    {formatPaise(unitCombinedPaise, currency)} each
                  </Text>
                </View>
              </View>

              <View style={[styles.itemBottom, { borderTopColor: colors.border }]}>
                <View style={styles.controlsLeft}>
                  <QuantityStepper
                    size="sm"
                    variant="tinted"
                    quantity={item.quantity}
                    onDecrement={() => updateQuantity(item.key, item.quantity - 1)}
                    onIncrement={() => updateQuantity(item.key, item.quantity + 1)}
                    decreaseLabel={`Decrease ${item.productName} quantity`}
                    increaseLabel={`Increase ${item.productName} quantity`}
                  />

                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/product/[id]',
                        params: { id: item.productId, editKey: item.key },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item.productName} customizations`}
                    style={[
                      styles.editBtn,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
                    ]}>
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
      </View>

      <View
        style={[
          styles.summaryCard,
          AppShadows.xs,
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
        <View style={[styles.noteBanner, { backgroundColor: colors.surfaceTint }]}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
          <Text style={[styles.serverNote, { color: colors.textSecondary }]}>
            Delivery fee, taxes, promo codes, and live availability are calculated at checkout.
          </Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xl,
    gap: AppSpacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  countGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  bagBadge: {
    width: 32,
    height: 32,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    ...AppTypography.h3,
  },
  clearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.pill,
  },
  clearText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  warningText: {
    ...AppTypography.caption,
    flex: 1,
  },
  retryLink: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  itemsStack: {
    gap: AppSpacing.md,
  },
  itemCard: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  itemBodyRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: AppRadius.md,
  },
  thumbPlaceholder: {
    width: 76,
    height: 76,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    ...AppTypography.title,
    flexShrink: 1,
  },
  removeBtn: {
    width: 26,
    height: 26,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMeta: {
    ...AppTypography.bodySmall,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 4,
    borderRadius: AppRadius.xs,
    alignSelf: 'flex-start',
  },
  itemNote: {
    ...AppTypography.caption,
    fontWeight: '500',
    fontStyle: 'italic',
  },
  unitPrice: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  itemBottom: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingTop: AppSpacing.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  controlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.sm + 2,
    height: 34,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
  },
  editBtnText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  lineTotal: {
    ...AppTypography.h3,
    fontWeight: '800',
  },
  summaryCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    ...AppTypography.bodyMedium,
  },
  summaryValue: {
    ...AppTypography.h2,
    fontWeight: '800',
  },
  noteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
  },
  serverNote: {
    ...AppTypography.caption,
    fontWeight: '500',
    flex: 1,
  },
  stickyFooter: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.sm,
    borderTopWidth: 1,
    gap: AppSpacing.xs,
    width: '100%',
  },
});
