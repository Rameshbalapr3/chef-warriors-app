import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { calculateCartItemLineTotalPaise, formatPaise } from '@/lib/money';
import {
  fetchAddresses,
  formatAddressSummary,
  resolveActiveAddress,
} from '@/services/addressService';
import { fetchCheckoutReviewPreview } from '@/services/checkoutService';
import { createOrder } from '@/services/orderService';
import {
  selectCartCount,
  selectCartSubtotalPaise,
  toCheckoutItemsPayload,
  useCartStore,
} from '@/store/cartStore';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PaymentMethod } from '@/types/database';

function makeIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `cw-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CheckoutScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();

  const items = useCartStore((s) => s.items);
  const clearCart = useCartStore((s) => s.clearCart);
  const selectedAddressId = useUiStore((s) => s.selectedAddressId);
  const appliedCouponCode = useUiStore((s) => s.appliedCouponCode);
  const setAppliedCouponCode = useUiStore((s) => s.setAppliedCouponCode);

  const [couponInput, setCouponInput] = useState(appliedCouponCode ?? '');
  const [couponInputError, setCouponInputError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [orderNotes, setOrderNotes] = useState('');
  const [confirmedReview, setConfirmedReview] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const submitLockRef = useRef(false);

  const settingsQuery = useRestaurantSettingsQuery();
  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
    enabled: Boolean(user?.id),
  });

  const addresses = useMemo(() => addressesQuery.data ?? [], [addressesQuery.data]);
  const activeAddress = useMemo(
    () => resolveActiveAddress(addresses, selectedAddressId),
    [addresses, selectedAddressId],
  );

  const checkoutPayload = useMemo(() => toCheckoutItemsPayload(items), [items]);
  const itemCount = selectCartCount(items);
  const cartSubtotalPaise = selectCartSubtotalPaise(items);

  const reviewQuery = useQuery({
    queryKey: [
      'checkout-review',
      user?.id,
      checkoutPayload,
      cartSubtotalPaise,
      activeAddress?.id ?? null,
      appliedCouponCode ?? null,
      paymentMethod,
    ],
    queryFn: () =>
      fetchCheckoutReviewPreview({
        items: checkoutPayload,
        subtotalPaise: cartSubtotalPaise,
        address: activeAddress,
        couponCode: appliedCouponCode,
        paymentMethod,
      }),
    enabled: Boolean(user?.id) && items.length > 0,
    retry: false,
  });

  if (!user) {
    return <RequireAuth redirectTo="/checkout">{null}</RequireAuth>;
  }

  if (items.length === 0) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="bag-handle-outline"
          title="Your cart is empty"
          message="Add dishes before proceeding to checkout."
          actionLabel="Continue Shopping"
          onAction={() => router.replace('/(tabs)')}
        />
      </ScreenContainer>
    );
  }

  if (settingsQuery.isLoading || addressesQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Preparing checkout review..." />
      </ScreenContainer>
    );
  }

  if (settingsQuery.isError || addressesQuery.isError) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load checkout rules or saved addresses."
          onRetry={() => {
            void settingsQuery.refetch();
            void addressesQuery.refetch();
            void reviewQuery.refetch();
          }}
        />
      </ScreenContainer>
    );
  }

  const currency = reviewQuery.data?.currency ?? settingsQuery.data?.currency ?? 'INR';
  const totals = reviewQuery.data?.totals;
  const eligibility = reviewQuery.data?.eligibility;
  const paymentOptions = reviewQuery.data?.payment_options;
  const unavailableProducts = reviewQuery.data?.unavailableProductNames ?? [];
  const reviewErrorMessage = reviewQuery.error instanceof Error ? reviewQuery.error.message : null;

  const handleApplyCoupon = () => {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) {
      setCouponInputError('Enter a promo code to apply.');
      return;
    }
    setCouponInputError(null);
    setSubmitError(null);
    setIdempotencyKey(makeIdempotencyKey());
    setAppliedCouponCode(trimmed);
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setCouponInputError(null);
    setSubmitError(null);
    setIdempotencyKey(makeIdempotencyKey());
    setAppliedCouponCode(null);
  };

  const canPlaceOrder =
    Boolean(activeAddress) &&
    Boolean(totals) &&
    Boolean(reviewQuery.data?.valid) &&
    !reviewErrorMessage &&
    confirmedReview &&
    paymentMethod === 'cod' &&
    paymentOptions?.cod_enabled !== false &&
    !isPlacingOrder;

  const handlePlaceOrder = async () => {
    if (submitLockRef.current || isPlacingOrder) {
      return;
    }
    if (!activeAddress) {
      setSubmitError('Please select or add a delivery address.');
      return;
    }
    if (!confirmedReview) {
      setSubmitError('Please confirm your order review checkbox before placing the order.');
      return;
    }
    if (paymentMethod !== 'cod') {
      setSubmitError('Online payment will be enabled in the next phase. Please select Cash on Delivery.');
      return;
    }
    if (paymentOptions?.cod_enabled === false) {
      setSubmitError(
        paymentOptions.cod_max_order_paise != null &&
          totals &&
          totals.total_paise > paymentOptions.cod_max_order_paise
          ? `Cash on Delivery is available up to ${formatPaise(paymentOptions.cod_max_order_paise, currency)}.`
          : 'Cash on Delivery is currently disabled by the restaurant.',
      );
      return;
    }

    submitLockRef.current = true;
    setIsPlacingOrder(true);
    setSubmitError(null);

    try {
      const result = await createOrder({
        idempotencyKey,
        items: checkoutPayload,
        addressId: activeAddress.id,
        couponCode: appliedCouponCode,
        paymentMethod: 'cod',
        notes: orderNotes,
      });

      clearCart();
      setAppliedCouponCode(null);
      await qc.invalidateQueries({ queryKey: ['orders', user.id] });
      router.replace({
        pathname: '/order/[id]',
        params: { id: result.order.id, confirmed: '1' },
      });
    } catch (err) {
      // Preserve cart contents when order creation fails so user can retry or adjust items
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to place order. Your cart was preserved.',
      );
    } finally {
      submitLockRef.current = false;
      setIsPlacingOrder(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      {/* 1. Restaurant Availability & Delivery Eligibility */}
      {eligibility ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor:
                eligibility.restaurantOpen && eligibility.deliveryEligible
                  ? colors.border
                  : colors.danger,
            },
          ]}>
          <View style={styles.statusHeader}>
            <Ionicons
              name={eligibility.restaurantOpen ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={eligibility.restaurantOpen ? colors.success : colors.danger}
            />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {settingsQuery.data?.name ?? 'Kitchen'} • {eligibility.restaurantStatusLabel}
            </Text>
          </View>
          <Text
            style={[
              styles.eligibilityText,
              {
                color: eligibility.deliveryEligible ? colors.textSecondary : colors.danger,
              },
            ]}>
            {eligibility.deliveryEligibilityMessage}
          </Text>
          {settingsQuery.data && settingsQuery.data.delivery_enabled !== false ? (
            <Text style={[styles.orderItemMeta, { color: colors.textMuted }]}>
              Est. {settingsQuery.data.estimated_prep_minutes ?? 20}m prep •{' '}
              {settingsQuery.data.estimated_delivery_minutes ?? 35}m delivery
            </Text>
          ) : null}
          {eligibility.minimumOrderMessage ? (
            <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
              <Text style={[styles.warnText, { color: colors.warning }]}>
                {eligibility.minimumOrderMessage}
              </Text>
            </View>
          ) : null}
          {unavailableProducts.length > 0 ? (
            <View style={[styles.warnBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.warnText, { color: colors.danger }]}>
                Unavailable item(s): {unavailableProducts.join(', ')}. Return to Cart to update.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 2. Delivery Address */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Delivery Address</Text>
          <Pressable
            onPress={() => router.push({ pathname: '/address', params: { selectMode: '1' } })}
            accessibilityRole="button"
            accessibilityLabel={activeAddress ? 'Change delivery address' : 'Select delivery address'}>
            <Text style={[styles.actionLink, { color: colors.primary }]}>
              {activeAddress ? 'Change' : 'Select Address'}
            </Text>
          </Pressable>
        </View>

        {activeAddress ? (
          <View style={styles.addressBody}>
            <Text style={[styles.addressLabel, { color: colors.text }]}>
              {activeAddress.label} • {activeAddress.recipient_name}
            </Text>
            <Text style={[styles.addressLine, { color: colors.textSecondary }]}>
              {formatAddressSummary(activeAddress)}
            </Text>
            <Text style={[styles.addressPhone, { color: colors.textMuted }]}>
              Phone: {activeAddress.phone}
            </Text>
          </View>
        ) : (
          <AppButton
            title="Add Delivery Address"
            variant="secondary"
            onPress={() => router.push('/address/form')}
          />
        )}
      </View>

      {/* 3. Cart Items Review */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Order Items ({itemCount})
          </Text>
          <Pressable
            onPress={() => router.push('/cart')}
            accessibilityRole="button"
            accessibilityLabel="Edit Cart">
            <Text style={[styles.actionLink, { color: colors.primary }]}>Edit Cart</Text>
          </Pressable>
        </View>

        {items.map((item) => {
          const lineTotal = calculateCartItemLineTotalPaise(
            item.unitPricePaise,
            item.addonsUnitTotalPaise,
            item.quantity,
          );
          return (
            <View
              key={item.key}
              style={[styles.orderItemRow, { borderTopColor: colors.border }]}>
              <View style={styles.orderItemInfo}>
                <View style={styles.orderItemTitleRow}>
                  <DietaryBadge label={item.dietaryLabel} />
                  <Text style={[styles.orderItemName, { color: colors.text }]}>
                    {item.quantity} × {item.productName}
                  </Text>
                </View>
                {item.variantName ? (
                  <Text style={[styles.orderItemMeta, { color: colors.textSecondary }]}>
                    Variant: {item.variantName}
                  </Text>
                ) : null}
                {item.addons.length > 0 ? (
                  <Text style={[styles.orderItemMeta, { color: colors.textSecondary }]}>
                    Add-ons: {item.addons.map((a) => a.name).join(', ')}
                  </Text>
                ) : null}
                {item.specialInstructions ? (
                  <Text style={[styles.orderItemMeta, { color: colors.textMuted }]}>
                    Note: &ldquo;{item.specialInstructions}&rdquo;
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.orderItemPrice, { color: colors.text }]}>
                {formatPaise(lineTotal, currency)}
              </Text>
            </View>
          );
        })}
      </View>

      {/* 4. Promo Code */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Promo Code</Text>
        <View style={styles.couponRow}>
          <TextInput
            value={couponInput}
            onChangeText={(text) => {
              setCouponInput(text);
              setCouponInputError(null);
            }}
            placeholder="Enter promo code"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            style={[
              styles.couponInput,
              { backgroundColor: colors.background, color: colors.text, borderColor: colors.border },
            ]}
          />
          <AppButton
            title={appliedCouponCode ? 'Update' : 'Apply'}
            fullWidth={false}
            variant="secondary"
            onPress={handleApplyCoupon}
          />
        </View>
        {couponInputError ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>{couponInputError}</Text>
        ) : null}
        {appliedCouponCode ? (
          <View style={styles.couponAppliedRow}>
            <Text style={[styles.appliedTag, { color: colors.success }]}>
              {reviewQuery.data?.coupon?.message ?? `Checking ${appliedCouponCode}...`}
            </Text>
            <Pressable
              onPress={handleRemoveCoupon}
              accessibilityRole="button"
              accessibilityLabel="Remove coupon">
              <Text style={[styles.removeCoupon, { color: colors.danger }]}>Remove</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {reviewErrorMessage ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{reviewErrorMessage}</Text>
        </View>
      ) : null}

      {/* 5. Delivery / Kitchen Notes */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Order Instructions</Text>
        <TextInput
          value={orderNotes}
          onChangeText={setOrderNotes}
          placeholder="Optional delivery or packaging notes"
          placeholderTextColor={colors.textMuted}
          maxLength={240}
          style={[
            styles.notesInput,
            { backgroundColor: colors.background, color: colors.text, borderColor: colors.border },
          ]}
        />
      </View>

      {/* 6. Payment Method (COD active; Razorpay deferred to next milestone) */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Payment Method</Text>

        <Pressable
          onPress={() => setPaymentMethod('cod')}
          disabled={paymentOptions?.cod_enabled === false}
          accessibilityRole="button"
          accessibilityLabel="Cash on Delivery"
          style={[
            styles.payOption,
            {
              borderColor: paymentMethod === 'cod' ? colors.primary : colors.border,
              backgroundColor: paymentMethod === 'cod' ? colors.primarySoft : colors.surface,
              opacity: paymentOptions?.cod_enabled === false ? 0.5 : 1,
            },
          ]}>
          <Ionicons
            name={paymentMethod === 'cod' ? 'radio-button-on' : 'radio-button-off'}
            size={20}
            color={paymentMethod === 'cod' ? colors.primary : colors.textMuted}
          />
          <View style={styles.payCopy}>
            <Text style={[styles.payTitle, { color: colors.text }]}>Cash on Delivery (COD)</Text>
            <Text style={[styles.paySub, { color: colors.textSecondary }]}>
              {paymentOptions?.cod_enabled === false
                ? paymentOptions.cod_max_order_paise != null &&
                  totals &&
                  totals.total_paise > paymentOptions.cod_max_order_paise
                  ? `Cash on Delivery is available up to ${formatPaise(paymentOptions.cod_max_order_paise, currency)}`
                  : 'Cash on Delivery is currently disabled by the restaurant'
                : 'Pay upon delivery after server-verified order confirmation'}
            </Text>
          </View>
        </Pressable>

        <View
          style={[
            styles.payOption,
            {
              borderColor: colors.border,
              backgroundColor: colors.surfaceMuted,
              opacity: 0.65,
            },
          ]}>
          <Ionicons name="radio-button-off" size={20} color={colors.textMuted} />
          <View style={styles.payCopy}>
            <Text style={[styles.payTitle, { color: colors.text }]}>
              Pay Online (Razorpay — Coming Next)
            </Text>
            <Text style={[styles.paySub, { color: colors.textSecondary }]}>
              Online payment integration will be enabled in the next phase.
            </Text>
          </View>
        </View>
      </View>

      {/* 7. Complete Price Breakdown */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Price Breakdown</Text>
        {reviewQuery.isLoading ? (
          <Text style={[styles.addressLine, { color: colors.textSecondary }]}>
            Calculating charges from store rules...
          </Text>
        ) : totals ? (
          <View style={styles.billRows}>
            <BillRow label="Item Subtotal" value={formatPaise(totals.subtotal_paise, currency)} />
            <BillRow
              label="Discount"
              value={
                totals.discount_paise > 0
                  ? `-${formatPaise(totals.discount_paise, currency)}`
                  : formatPaise(0, currency)
              }
              highlight={totals.discount_paise > 0}
            />
            <BillRow
              label="Delivery Fee"
              value={
                totals.delivery_fee_paise === 0
                  ? 'FREE'
                  : formatPaise(totals.delivery_fee_paise, currency)
              }
            />
            <BillRow
              label="Packaging Fee"
              value={formatPaise(totals.packaging_fee_paise, currency)}
            />
            <BillRow
              label={
                settingsQuery.data?.tax_inclusive ? 'Taxes (Included)' : 'Applicable Taxes'
              }
              value={formatPaise(totals.tax_paise, currency)}
            />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <BillRow
              label="Final Payable Amount"
              value={formatPaise(totals.total_paise, currency)}
              bold
            />
          </View>
        ) : (
          <Text style={[styles.addressLine, { color: colors.textSecondary }]}>
            Resolve validation errors above to view the final payable breakdown.
          </Text>
        )}
      </View>

      {/* 8. Final Review Confirmation & Place Order */}
      <Pressable
        onPress={() => {
          setConfirmedReview((prev) => !prev);
          setSubmitError(null);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: confirmedReview }}
        accessibilityLabel="Confirm order review"
        style={[
          styles.confirmRow,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Ionicons
          name={confirmedReview ? 'checkbox' : 'square-outline'}
          size={22}
          color={confirmedReview ? colors.primary : colors.textMuted}
        />
        <Text style={[styles.confirmText, { color: colors.text }]}>
          I have reviewed my {itemCount} item(s), delivery address (
          {activeAddress?.label ?? 'none'}), and price breakdown.
        </Text>
      </Pressable>

      {submitError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{submitError}</Text>
        </View>
      ) : null}

      <View style={styles.placeOrderSection}>
        <AppButton
          title={
            totals
              ? `Place COD Order • ${formatPaise(totals.total_paise, currency)}`
              : 'Place COD Order'
          }
          loading={isPlacingOrder}
          disabled={!canPlaceOrder}
          onPress={handlePlaceOrder}
        />
        <Text style={[styles.milestoneNote, { color: colors.textMuted }]}>
          Final prices, availability, and coupon rules are verified securely on the server.
        </Text>
      </View>
    </ScreenContainer>
  );
}

function BillRow({
  label,
  value,
  bold = false,
  highlight = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.billRow}>
      <Text
        style={[
          bold ? styles.billTotalLabel : styles.billLabel,
          { color: bold ? colors.text : colors.textSecondary },
        ]}>
        {label}
      </Text>
      <Text
        style={[
          bold ? styles.billTotalValue : styles.billValue,
          { color: highlight ? colors.success : colors.text },
        ]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  eligibilityText: {
    ...AppTypography.bodySmall,
  },
  warnBox: {
    padding: AppSpacing.sm,
    borderRadius: AppRadius.sm,
  },
  warnText: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: { ...AppTypography.title },
  actionLink: { ...AppTypography.bodySmall, fontWeight: '700' },
  addressBody: { gap: 2 },
  addressLabel: { ...AppTypography.body, fontWeight: '600' },
  addressLine: { ...AppTypography.bodySmall },
  addressPhone: { ...AppTypography.caption },
  orderItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    paddingTop: AppSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  orderItemInfo: {
    flex: 1,
    gap: 2,
  },
  orderItemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  orderItemName: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
    flexShrink: 1,
  },
  orderItemMeta: {
    ...AppTypography.caption,
  },
  orderItemPrice: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  couponRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    alignItems: 'center',
  },
  couponInput: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    ...AppTypography.body,
  },
  couponAppliedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  appliedTag: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  removeCoupon: { ...AppTypography.caption, fontWeight: '700' },
  notesInput: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    ...AppTypography.body,
  },
  payOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  payCopy: { flex: 1, gap: 2 },
  payTitle: { ...AppTypography.body, fontWeight: '600' },
  paySub: { ...AppTypography.caption },
  billRows: { gap: AppSpacing.xs },
  billRow: { flexDirection: 'row', justifyContent: 'space-between' },
  billLabel: { ...AppTypography.bodySmall },
  billValue: { ...AppTypography.bodySmall, fontWeight: '600' },
  billTotalLabel: { ...AppTypography.title },
  billTotalValue: { ...AppTypography.h3 },
  divider: { height: 1, marginVertical: AppSpacing.xs },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  confirmText: { ...AppTypography.bodySmall, flex: 1 },
  errorBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: { ...AppTypography.bodySmall },
  placeOrderSection: {
    gap: AppSpacing.xs,
    paddingBottom: AppSpacing.xl,
  },
  milestoneNote: {
    ...AppTypography.caption,
    textAlign: 'center',
  },
});
