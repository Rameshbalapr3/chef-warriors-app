import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { AnimatedProgressBar, BounceOnChange, FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { calculateCartItemLineTotalPaise, formatPaise } from '@/lib/money';
import {
  fetchAddresses,
  formatAddressSummary,
  resolveActiveAddress,
} from '@/services/addressService';
import { fetchPublicOffers } from '@/services/menuService';
import {
  CheckoutFunctionError,
  createOrder,
  validateCheckout,
} from '@/services/orderService';
import {
  selectCartCount,
  toCheckoutItemsPayload,
  useCartStore,
} from '@/store/cartStore';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const submitLockRef = useRef(false);

  const settingsQuery = useRestaurantSettingsQuery();
  const publicOffersQuery = useQuery({
    queryKey: ['public-offers'],
    queryFn: fetchPublicOffers,
  });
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
  const checkoutFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: checkoutPayload,
        addressId: activeAddress?.id ?? null,
        couponCode: appliedCouponCode ?? null,
        notes: orderNotes.trim(),
      }),
    [activeAddress?.id, appliedCouponCode, checkoutPayload, orderNotes],
  );
  const lastFingerprintRef = useRef<string>(checkoutFingerprint);

  useEffect(() => {
    if (lastFingerprintRef.current !== checkoutFingerprint) {
      lastFingerprintRef.current = checkoutFingerprint;
      setIdempotencyKey(makeIdempotencyKey());
    }
  }, [checkoutFingerprint]);

  const reviewQuery = useQuery({
    queryKey: [
      'checkout-review',
      user?.id,
      checkoutPayload,
      activeAddress?.id ?? null,
      appliedCouponCode ?? null,
    ],
    queryFn: () =>
      validateCheckout({
        items: checkoutPayload,
        addressId: activeAddress?.id ?? null,
        couponCode: appliedCouponCode ?? null,
      }),
    enabled: Boolean(user?.id) && items.length > 0 && !addressesQuery.isLoading,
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
  const paymentOptions = reviewQuery.data?.payment_options;
  const restaurantMeta = reviewQuery.data?.restaurant;
  const taxInclusive = restaurantMeta?.tax_inclusive ?? settingsQuery.data?.tax_inclusive ?? false;

  const reviewError = reviewQuery.error;
  const reviewErrorCode =
    reviewError instanceof CheckoutFunctionError ? reviewError.code : null;
  const isReviewNetworkError =
    reviewError instanceof CheckoutFunctionError ? reviewError.isNetworkError : false;
  const reviewErrorMessage = reviewError instanceof Error ? reviewError.message : null;
  const isCouponError =
    reviewErrorCode === 'INVALID_COUPON' || reviewErrorCode === 'COUPON_NOT_APPLICABLE';

  const restaurantOpen = reviewErrorCode !== 'RESTAURANT_CLOSED';
  const deliveryBlockedByServer =
    reviewErrorCode === 'DELIVERY_DISABLED' ||
    reviewErrorCode === 'OUT_OF_DELIVERY_AREA' ||
    reviewErrorCode === 'INVALID_ADDRESS';
  const deliveryEligible = Boolean(activeAddress) && !deliveryBlockedByServer;
  const deliveryMessage = deliveryBlockedByServer
    ? reviewErrorMessage ?? 'Delivery is currently unavailable for this address.'
    : !activeAddress
      ? 'Select or add a delivery address to verify serviceability.'
      : restaurantMeta?.delivery_zone_name
        ? `Delivery available to ${restaurantMeta.delivery_zone_name} (PIN ${activeAddress.postal_code}).`
        : `Delivery available to PIN ${activeAddress.postal_code}.`;

  const handleApplyCoupon = () => {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) {
      setCouponInputError('Enter a promo code to apply.');
      return;
    }
    setCouponInputError(null);
    setSubmitError(null);
    setAppliedCouponCode(trimmed);
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setCouponInputError(null);
    setSubmitError(null);
    setAppliedCouponCode(null);
  };

  const canPlaceOrder =
    Boolean(activeAddress) &&
    Boolean(totals) &&
    Boolean(reviewQuery.data?.valid) &&
    !reviewErrorMessage &&
    !reviewQuery.isFetching &&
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
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to place order. Your cart was preserved.',
      );
    } finally {
      submitLockRef.current = false;
      setIsPlacingOrder(false);
    }
  };

  const stickyFooter = (
    <View
      style={[
        styles.stickyFooter,
        AppShadows.floating,
        { backgroundColor: colors.surface, borderTopColor: colors.border },
      ]}>
      <BounceOnChange triggerKey={totals?.total_paise ?? 0}>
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
      </BounceOnChange>
      <Text style={[styles.milestoneNote, { color: colors.textMuted }]}>
        Final prices, availability, and coupon rules are verified securely on the server.
      </Text>
    </View>
  );

  const readyToPlace = Boolean(activeAddress) && Boolean(totals) && Boolean(reviewQuery.data?.valid);
  const readinessPercent = !activeAddress ? 50 : readyToPlace ? 100 : 80;

  return (
    <ScreenContainer
      scrollable
      keyboardAvoiding
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      stickyFooter={stickyFooter}>
      <FadeInView offsetY={8}>
        <View
          style={[
            styles.progressHeaderCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.progressStepsRow}>
            <Text style={[styles.progressStepLabel, { color: colors.primary }]}>1. Address</Text>
            <Text
              style={[
                styles.progressStepLabel,
                { color: activeAddress ? colors.primary : colors.textMuted },
              ]}>
              2. Payment
            </Text>
            <Text
              style={[
                styles.progressStepLabel,
                { color: readyToPlace ? colors.success : colors.textMuted },
              ]}>
              3. Place Order
            </Text>
          </View>
          <AnimatedProgressBar
            progressPercent={readinessPercent}
            trackColor={colors.surfaceMuted}
            fillColor={readyToPlace ? colors.success : colors.primary}
            height={5}
          />
        </View>
      </FadeInView>

      {/* 1. Restaurant Availability & Delivery Eligibility */}
      <FadeInView delay={40} offsetY={10}>
        <View
          style={[
            styles.card,
            AppShadows.xs,
            {
              backgroundColor: colors.surface,
              borderColor:
                restaurantOpen && deliveryEligible && !reviewErrorMessage
                  ? colors.border
                  : colors.danger,
            },
          ]}>
        <View style={styles.cardHeader}>
          <View style={styles.statusHeader}>
            <Ionicons
              name={restaurantOpen ? 'checkmark-circle' : 'alert-circle'}
              size={19}
              color={restaurantOpen ? colors.success : colors.danger}
            />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {restaurantMeta?.name ?? settingsQuery.data?.name ?? 'Kitchen'}
            </Text>
          </View>
          <StatusPill
            label={
              reviewQuery.isFetching
                ? 'Verifying...'
                : restaurantOpen
                  ? 'Open now'
                  : 'Closed'
            }
            tone={
              reviewQuery.isFetching
                ? 'info'
                : restaurantOpen
                  ? 'success'
                  : 'danger'
            }
          />
        </View>

        <Text
          style={[
            styles.eligibilityText,
            {
              color: deliveryBlockedByServer ? colors.danger : colors.textSecondary,
            },
          ]}>
          {deliveryMessage}
        </Text>

        {(restaurantMeta?.delivery_enabled ?? settingsQuery.data?.delivery_enabled) !== false ? (
          <View style={[styles.etaPill, { backgroundColor: colors.surfaceTint }]}>
            <Ionicons name="time-outline" size={14} color={colors.primary} />
            <Text style={[styles.etaText, { color: colors.textSecondary }]}>
              Est. {restaurantMeta?.estimated_prep_minutes ?? settingsQuery.data?.estimated_prep_minutes ?? 20}m prep •{' '}
              {restaurantMeta?.estimated_delivery_minutes ?? settingsQuery.data?.estimated_delivery_minutes ?? 35}m delivery
            </Text>
          </View>
        ) : null}

        {reviewErrorCode === 'MIN_ORDER_NOT_MET' && reviewErrorMessage ? (
          <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
            <Ionicons name="alert-circle" size={16} color={colors.warning} />
            <Text style={[styles.warnText, { color: colors.warning }]}>{reviewErrorMessage}</Text>
          </View>
        ) : null}
        {(reviewErrorCode === 'PRODUCT_OUT_OF_STOCK' ||
          reviewErrorCode === 'PRODUCT_UNAVAILABLE' ||
          reviewErrorCode === 'VARIANT_REQUIRED' ||
          reviewErrorCode === 'INVALID_VARIANT' ||
          reviewErrorCode === 'ADDON_MIN_REQUIRED' ||
          reviewErrorCode === 'ADDON_MAX_EXCEEDED' ||
          reviewErrorCode === 'INVALID_ADDON') &&
        reviewErrorMessage ? (
          <View style={[styles.warnBox, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="close-circle" size={16} color={colors.danger} />
            <Text style={[styles.warnText, { color: colors.danger }]}>
              {reviewErrorMessage} Return to Cart to update.
            </Text>
          </View>
        ) : null}
        </View>
      </FadeInView>

      {/* 2. Delivery Address */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.cardHeader}>
          <View style={styles.titleWithIcon}>
            <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="location" size={16} color={colors.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Delivery Address</Text>
          </View>
          <Pressable
            onPress={() => router.push({ pathname: '/address', params: { selectMode: '1' } })}
            accessibilityRole="button"
            accessibilityLabel={activeAddress ? 'Change delivery address' : 'Select delivery address'}
            style={[styles.actionPill, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.actionLink, { color: colors.primary }]}>
              {activeAddress ? 'Change' : 'Select Address'}
            </Text>
          </Pressable>
        </View>

        {activeAddress ? (
          <View style={[styles.addressBody, { backgroundColor: colors.surfaceTint }]}>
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
            leftIcon="add-circle-outline"
            onPress={() => router.push('/address/form')}
          />
        )}
      </View>

      {/* 3. Cart Items Review */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.cardHeader}>
          <View style={styles.titleWithIcon}>
            <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="fast-food" size={16} color={colors.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Order Items ({itemCount})
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/cart')}
            accessibilityRole="button"
            accessibilityLabel="Edit Cart"
            style={[styles.actionPill, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[styles.actionLink, { color: colors.primary }]}>Edit Cart</Text>
          </Pressable>
        </View>

        {items.map((item, idx) => {
          const lineTotal = calculateCartItemLineTotalPaise(
            item.unitPricePaise,
            item.addonsUnitTotalPaise,
            item.quantity,
          );
          return (
            <View
              key={item.key}
              style={[
                styles.orderItemRow,
                idx > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null,
              ]}>
              <View style={styles.orderItemInfo}>
                <View style={styles.orderItemTitleRow}>
                  <DietaryBadge label={item.dietaryLabel} size="sm" />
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
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="pricetag" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Promo Code</Text>
        </View>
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
              {
                backgroundColor: colors.surfaceElevated,
                color: colors.text,
                borderColor: colors.borderStrong,
              },
            ]}
          />
          <AppButton
            title={appliedCouponCode ? 'Update' : 'Apply'}
            fullWidth={false}
            size="sm"
            variant="secondary"
            onPress={handleApplyCoupon}
            style={styles.applyBtn}
          />
        </View>
        {(publicOffersQuery.data ?? []).length > 0 ? (
          <View style={styles.offerChipsRow}>
            {(publicOffersQuery.data ?? []).slice(0, 4).map((offer) => {
              const selected = appliedCouponCode === offer.code;
              return (
                <Pressable
                  key={offer.id}
                  onPress={() => {
                    setCouponInput(offer.code);
                    setCouponInputError(null);
                    setSubmitError(null);
                    setAppliedCouponCode(offer.code);
                  }}
                  style={[
                    styles.offerChip,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surfaceTint,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.offerChipText,
                      { color: selected ? colors.primary : colors.textSecondary },
                    ]}>
                    {offer.code} • {offer.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {couponInputError ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>{couponInputError}</Text>
        ) : null}
        {appliedCouponCode ? (
          <View
            style={[
              styles.couponAppliedRow,
              {
                backgroundColor: isCouponError
                  ? colors.dangerSoft
                  : reviewQuery.isFetching
                    ? colors.surfaceMuted
                    : colors.successSoft,
              },
            ]}>
            <Text
              style={[
                styles.appliedTag,
                {
                  color: isCouponError
                    ? colors.danger
                    : reviewQuery.isFetching
                      ? colors.textSecondary
                      : colors.success,
                },
              ]}>
              {isCouponError
                ? reviewErrorMessage
                : reviewQuery.data?.coupon?.message ?? `Validating ${appliedCouponCode}...`}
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

      {reviewErrorMessage && !isCouponError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <View style={styles.errorCopyWrap}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{reviewErrorMessage}</Text>
            {isReviewNetworkError ? (
              <AppButton
                title="Retry Validation"
                size="sm"
                variant="secondary"
                fullWidth={false}
                onPress={() => void reviewQuery.refetch()}
                style={styles.retryBtn}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* 5. Delivery / Kitchen Notes */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="document-text-outline" size={16} color={colors.textSecondary} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Order Instructions</Text>
        </View>
        <TextInput
          value={orderNotes}
          onChangeText={setOrderNotes}
          placeholder="Optional delivery or packaging notes"
          placeholderTextColor={colors.textMuted}
          maxLength={240}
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

      {/* 6. Payment Method */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="wallet" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Payment Method</Text>
        </View>

        <Pressable
          onPress={() => setPaymentMethod('cod')}
          disabled={paymentOptions?.cod_enabled === false}
          accessibilityRole="button"
          accessibilityLabel="Cash on Delivery"
          style={[
            styles.payOption,
            {
              borderColor: paymentMethod === 'cod' ? colors.primary : colors.border,
              backgroundColor: paymentMethod === 'cod' ? colors.primarySoft : colors.surfaceElevated,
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
              opacity: 0.68,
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
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="receipt" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Price Breakdown</Text>
        </View>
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
              highlight={totals.delivery_fee_paise === 0}
            />
            <BillRow
              label="Packaging Fee"
              value={formatPaise(totals.packaging_fee_paise, currency)}
            />
            <BillRow
              label={taxInclusive ? 'GST / Taxes (Included)' : 'Applicable GST / Taxes'}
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

      {submitError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{submitError}</Text>
        </View>
      ) : null}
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
  scrollContent: {
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xl,
    gap: AppSpacing.md,
  },
  progressHeaderCard: {
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  progressStepsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressStepLabel: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm + 2,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flex: 1,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  sectionIcon: {
    width: 30,
    height: 30,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eligibilityText: {
    ...AppTypography.bodySmall,
  },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.md,
    alignSelf: 'flex-start',
  },
  etaText: {
    ...AppTypography.caption,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
  },
  warnText: {
    ...AppTypography.caption,
    fontWeight: '600',
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  cardTitle: {
    ...AppTypography.title,
  },
  actionPill: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 5,
    borderRadius: AppRadius.pill,
  },
  actionLink: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  addressBody: {
    gap: 3,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
  },
  addressLabel: {
    ...AppTypography.body,
    fontWeight: '700',
  },
  addressLine: {
    ...AppTypography.bodySmall,
  },
  addressPhone: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  orderItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    paddingTop: AppSpacing.sm,
  },
  orderItemInfo: {
    flex: 1,
    gap: 2,
  },
  orderItemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
  },
  orderItemName: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
    flexShrink: 1,
  },
  orderItemMeta: {
    ...AppTypography.caption,
    fontWeight: '500',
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
    minWidth: 0,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    ...AppTypography.body,
  },
  applyBtn: {
    minHeight: 46,
    paddingHorizontal: AppSpacing.lg,
  },
  couponAppliedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
  },
  appliedTag: {
    ...AppTypography.caption,
    fontWeight: '700',
    flex: 1,
  },
  removeCoupon: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  notesInput: {
    minHeight: 48,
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
    borderWidth: 1.5,
  },
  payCopy: {
    flex: 1,
    gap: 2,
  },
  payTitle: {
    ...AppTypography.body,
    fontWeight: '700',
  },
  paySub: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  billRows: {
    gap: AppSpacing.xs + 2,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billLabel: {
    ...AppTypography.bodySmall,
  },
  billValue: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  billTotalLabel: {
    ...AppTypography.title,
  },
  billTotalValue: {
    ...AppTypography.h2,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    marginVertical: AppSpacing.xs,
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1.5,
  },
  confirmText: {
    ...AppTypography.bodySmall,
    fontWeight: '500',
    flex: 1,
  },
  offerChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.xs,
  },
  offerChip: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: AppSpacing.xs,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  offerChipText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorCopyWrap: {
    flex: 1,
    gap: AppSpacing.xs,
  },
  retryBtn: {
    alignSelf: 'flex-start',
  },
  errorText: {
    ...AppTypography.bodySmall,
    flexShrink: 1,
  },
  stickyFooter: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.sm,
    borderTopWidth: 1,
    gap: AppSpacing.xs,
    width: '100%',
  },
  milestoneNote: {
    ...AppTypography.caption,
    fontWeight: '500',
    textAlign: 'center',
  },
});
