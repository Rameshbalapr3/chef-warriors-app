import { Ionicons } from '@expo/vector-icons';
import { type InfiniteData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BottomFloatingCartBar } from '@/components/ui/BottomFloatingBar';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { BounceOnChange, FadeInView, PulseBeacon } from '@/components/ui/Motion';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { HomeSkeleton } from '@/components/ui/Skeleton';
import {
  ConfigNoticeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import { ProductCard } from '@/features/menu/ProductCard';
import { getDishVisualTheme } from '@/features/menu/dishVisuals';
import {
  useCategoriesQuery,
  useFeaturedProductsQuery,
  useProductsQuery,
  usePublicOffersQuery,
  useRestaurantSettingsQuery,
} from '@/features/menu/hooks';
import { ORDER_STATUS_META, isOrderActive } from '@/features/orders/orderStatus';
import { formatPaise, getEffectiveProductPricePaise } from '@/lib/money';
import { fetchAddresses, resolveActiveAddress } from '@/services/addressService';
import { resolveDeliveryEligibilityAndZoneFee } from '@/services/checkoutService';
import {
  getRestaurantOpenStatus,
  getTodayHoursSummary,
  productRequiresCustomization,
} from '@/services/menuService';
import { fetchOrdersPage } from '@/services/orderService';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import type { Order, Product } from '@/types/database';

const CATEGORY_ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  'flame',
  'pizza',
  'cafe',
  'ice-cream',
  'fast-food',
];

export default function HomeScreen() {
  const { colors, isDark } = useAppTheme();
  const qc = useQueryClient();
  const {
    horizontalPadding,
    gridColumns,
    featuredCardWidth,
    offerCardWidth,
    categoryItemWidth,
    heroBannerHeight,
  } = useResponsive();
  const { isConfigured, user } = useAuth();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [offersOnly, setOffersOnly] = useState(false);

  const selectedAddressId = useUiStore((s) => s.selectedAddressId);
  const appliedCouponCode = useUiStore((s) => s.appliedCouponCode);
  const setAppliedCouponCode = useUiStore((s) => s.setAppliedCouponCode);

  const settingsQuery = useRestaurantSettingsQuery();
  const categoriesQuery = useCategoriesQuery();
  const featuredQuery = useFeaturedProductsQuery();
  const productsQuery = useProductsQuery({ categoryId: selectedCategoryId });
  const offersQuery = usePublicOffersQuery();
  const offersScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offersPausedRef = useRef(false);
  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
    enabled: Boolean(user?.id),
  });
  const recentOrdersQuery = useQuery({
    queryKey: ['orders-recent-home', user?.id],
    queryFn: () => fetchOrdersPage({ userId: user!.id, offset: 0, limit: 3 }),
    enabled: Boolean(user?.id),
  });

  const items = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const cartCount = selectCartCount(items);
  const cartSubtotal = selectCartSubtotalPaise(items);

  const settings = settingsQuery.data ?? null;
  const currency = settings?.currency ?? 'INR';
  const openStatus = useMemo(() => getRestaurantOpenStatus(settings), [settings]);
  const todayHours = useMemo(() => getTodayHoursSummary(settings), [settings]);
  const activeAddress = useMemo(
    () => resolveActiveAddress(addressesQuery.data ?? [], selectedAddressId),
    [addressesQuery.data, selectedAddressId],
  );
  const deliveryCheck = useMemo(() => {
    if (!settings || !activeAddress) return null;
    return resolveDeliveryEligibilityAndZoneFee({ settings, address: activeAddress });
  }, [activeAddress, settings]);

  const cachedOrdersData = user?.id
    ? qc.getQueryData<InfiniteData<{ orders: Order[]; hasMore: boolean }>>(['orders', user.id])
    : undefined;
  const recentFetchedOrders = useMemo(() => recentOrdersQuery.data?.orders ?? [], [recentOrdersQuery.data]);
  const combinedOrders = useMemo(() => {
    const cached = cachedOrdersData?.pages.flatMap((page) => page.orders) ?? [];
    return cached.length > 0 ? cached : recentFetchedOrders;
  }, [cachedOrdersData, recentFetchedOrders]);
  const activeOrder = useMemo(
    () => combinedOrders.find((order) => isOrderActive(order.status)) ?? null,
    [combinedOrders],
  );
  const lastReorderableOrder = useMemo(
    () =>
      combinedOrders.find(
        (order) =>
          order.status !== 'cancelled' &&
          order.status !== 'rejected' &&
          order.status !== 'payment_failed' &&
          (order.order_items ?? []).some((oi) => Boolean(oi.product_id)),
      ) ?? null,
    [combinedOrders],
  );

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const offers = useMemo(() => offersQuery.data ?? [], [offersQuery.data]);

  // Smooth auto-sliding offers carousel when multiple deals are active
  useEffect(() => {
    const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';
    if (isTestEnv || offers.length <= 1) return;
    let activeIdx = 0;
    const stepWidth = offerCardWidth + AppSpacing.md;
    const timer = setInterval(() => {
      if (offersPausedRef.current) return;
      activeIdx = (activeIdx + 1) % offers.length;
      offersScrollRef.current?.scrollTo({ x: activeIdx * stepWidth, animated: true });
    }, 4500);
    return () => clearInterval(timer);
  }, [offerCardWidth, offers.length]);

  const matchesQuickFilters = (p: Product) => {
    if (vegOnly && p.dietary_label !== 'veg' && p.dietary_label !== 'vegan') {
      return false;
    }
    if (offersOnly && !(p.offer_price_paise !== null && p.offer_price_paise < p.price_paise)) {
      return false;
    }
    return true;
  };

  const featuredProducts = useMemo(
    () => (featuredQuery.data ?? []).filter(matchesQuickFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [featuredQuery.data, vegOnly, offersOnly],
  );

  const products = useMemo(
    () => (productsQuery.data ?? []).filter(matchesQuickFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [productsQuery.data, vegOnly, offersOnly],
  );

  const hasOfferDishes = useMemo(
    () =>
      (productsQuery.data ?? []).some(
        (p) => p.offer_price_paise !== null && p.offer_price_paise < p.price_paise,
      ),
    [productsQuery.data],
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  // Quick-add helper for simple products + total quantity badge for customisable items
  const { simpleCartItemByProductId, totalCartQtyByProductId } = useMemo(() => {
    const simpleMap = new Map<string, { key: string; quantity: number }>();
    const totalMap = new Map<string, number>();
    for (const item of items) {
      totalMap.set(item.productId, (totalMap.get(item.productId) ?? 0) + item.quantity);
      if (!item.variantId && item.addons.length === 0 && !item.specialInstructions) {
        simpleMap.set(item.productId, { key: item.key, quantity: item.quantity });
      }
    }
    return { simpleCartItemByProductId: simpleMap, totalCartQtyByProductId: totalMap };
  }, [items]);

  const handleQuickReorder = () => {
    if (!lastReorderableOrder) return;
    for (const oi of lastReorderableOrder.order_items ?? []) {
      if (!oi.product_id) continue;
      addItem({
        productId: oi.product_id,
        productName: oi.product_name,
        imageUrl: null,
        dietaryLabel: oi.dietary_label,
        variantId: oi.variant_id,
        variantName: oi.variant_name,
        unitPricePaise: oi.unit_price_paise,
        addons: (oi.addons_snapshot ?? []).map((a) => ({
          id: a.addon_id,
          groupName: a.group_name,
          name: a.name,
          pricePaise: a.price_paise,
        })),
        quantity: oi.quantity,
        specialInstructions: oi.special_instructions ?? undefined,
      });
    }
    router.push('/cart');
  };

  const handleQuickAddOrOpen = (product: Product) => {
    if (!product.is_available || productRequiresCustomization(product)) {
      router.push({ pathname: '/product/[id]', params: { id: product.id } });
      return;
    }
    addItem({
      productId: product.id,
      productName: product.name,
      imageUrl: product.images?.[0] ?? null,
      dietaryLabel: product.dietary_label,
      variantId: null,
      variantName: null,
      unitPricePaise: getEffectiveProductPricePaise(product),
      addons: [],
      quantity: 1,
    });
  };

  const isRefreshing =
    settingsQuery.isRefetching ||
    categoriesQuery.isRefetching ||
    featuredQuery.isRefetching ||
    productsQuery.isRefetching ||
    offersQuery.isRefetching;

  const hasInitialLoading =
    settingsQuery.isLoading && categoriesQuery.isLoading && productsQuery.isLoading;

  const hasAnyError =
    settingsQuery.isError || categoriesQuery.isError || productsQuery.isError;

  const onRefresh = () => {
    void settingsQuery.refetch();
    void categoriesQuery.refetch();
    void featuredQuery.refetch();
    void productsQuery.refetch();
    void offersQuery.refetch();
  };

  if (hasInitialLoading) {
    return (
      <ScreenContainer>
        <HomeSkeleton />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <FlatList
        key={`home-menu-${gridColumns}`}
        data={products}
        numColumns={gridColumns}
        keyExtractor={(item) => item.id}
        style={styles.flatList}
        ListHeaderComponentStyle={styles.listHeaderWrap}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={gridColumns > 1 ? styles.gridRow : undefined}
        contentContainerStyle={[
          styles.listContent,
          { padding: horizontalPadding },
          cartCount > 0 ? { paddingBottom: 112 } : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {!isConfigured ? <ConfigNoticeBanner /> : null}

            {hasAnyError && products.length > 0 ? (
              <View
                style={[
                  styles.inlineError,
                  { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                ]}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={[styles.inlineErrorText, { color: colors.danger }]}>
                  Some store details failed to refresh. Pull down to retry.
                </Text>
              </View>
            ) : null}

            {/* 1. Elevated Top Utility + Search + Filter Card */}
            <View
              style={[
                styles.topUtilitySheet,
                AppShadows.sm,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
            <View style={styles.topUtilityRow}>
              <Pressable
                onPress={() =>
                  router.push(
                    user
                      ? { pathname: '/address', params: { selectMode: '1' } }
                      : { pathname: '/(auth)/sign-in', params: { redirect: '/address' } },
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Select delivery location"
                style={({ pressed }) => [
                  styles.locationSelector,
                  { opacity: pressed ? 0.78 : 1 },
                ]}>
                <View style={[styles.locationPinWrap, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="location" size={18} color={colors.primary} />
                </View>
                <View style={styles.locationCopy}>
                  <View style={styles.locationLabelRow}>
                    <Text style={[styles.locationOverline, { color: colors.primary }]}>
                      {activeAddress ? `DELIVER TO ${activeAddress.label.toUpperCase()}` : 'DELIVERY LOCATION'}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color={colors.primary} />
                  </View>
                  <Text style={[styles.locationValue, { color: colors.text }]} numberOfLines={1}>
                    {activeAddress
                      ? `${activeAddress.locality || activeAddress.city}, ${activeAddress.postal_code}`
                      : settings?.city
                        ? `Choose address • ${settings.city}`
                        : 'Choose your delivery address'}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={() => router.push('/cart')}
                accessibilityRole="button"
                accessibilityLabel="Open cart"
                style={({ pressed }) => [
                  styles.cartIconBtn,
                  AppShadows.xs,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}>
                <Ionicons name="bag-handle-outline" size={20} color={colors.text} />
                {cartCount > 0 ? (
                  <BounceOnChange triggerKey={cartCount} style={[styles.badge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.badgeText}>{cartCount}</Text>
                  </BounceOnChange>
                ) : null}
              </Pressable>
            </View>

            {/* 1b. Delivery Zone Warning (when selected address is outside delivery area) */}
            {deliveryCheck && !deliveryCheck.deliveryEligible ? (
              <Pressable
                onPress={() => router.push({ pathname: '/address', params: { selectMode: '1' } })}
                accessibilityRole="button"
                style={[
                  styles.deliveryAlertStrip,
                  { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                ]}>
                <Ionicons name="warning-outline" size={16} color={colors.warning} />
                <Text style={[styles.deliveryAlertText, { color: colors.text }]} numberOfLines={2}>
                  {deliveryCheck.deliveryEligibilityMessage}
                </Text>
                <Text style={[styles.deliveryAlertAction, { color: colors.primary }]}>Change</Text>
              </Pressable>
            ) : null}

            {/* 1c. Live Active Order Strip (from cached orders when present) */}
            {activeOrder ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/tracking/[id]', params: { id: activeOrder.id } })
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.activeOrderStrip,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}>
                <View style={styles.activeOrderDotWrap}>
                  <PulseBeacon color="#16A34A" size={8} />
                </View>
                <Text style={[styles.activeOrderStripText, { color: colors.text }]} numberOfLines={1}>
                  Order #{activeOrder.order_number} • {ORDER_STATUS_META[activeOrder.status].label}
                </Text>
                <Text style={[styles.deliveryAlertAction, { color: colors.primary }]}>Track</Text>
              </Pressable>
            ) : null}

            {/* 2. Search Bar Shortcut */}
            <Pressable
              onPress={() => router.push('/(tabs)/search')}
              accessibilityRole="button"
              accessibilityLabel="Search menu"
              style={({ pressed }) => [
                styles.searchShortcut,
                AppShadows.sm,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.92 : 1,
                  transform: [{ scale: pressed ? 0.99 : 1 }],
                },
              ]}>
              <View style={[styles.searchIconPill, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="search" size={17} color={colors.primary} />
              </View>
              <Text style={[styles.searchPlaceholder, { color: colors.textMuted }]} numberOfLines={1}>
                Search dishes, bowls, beverages...
              </Text>
              <View style={[styles.searchFilterBadge, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons name="options-outline" size={15} color={colors.textSecondary} />
              </View>
            </Pressable>

            {/* 2b. Quick Dietary & Offers Filter Bar */}
            <View style={styles.quickFilterBar}>
              <Pressable
                onPress={() => setVegOnly((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel="Filter veg dishes"
                style={[
                  styles.vegTogglePill,
                  {
                    backgroundColor: vegOnly ? colors.successSoft : colors.surface,
                    borderColor: vegOnly ? colors.veg : colors.borderStrong,
                  },
                ]}>
                <DietaryBadge label="veg" size="sm" />
                <Text
                  style={[
                    styles.vegToggleText,
                    { color: vegOnly ? colors.veg : colors.textSecondary },
                  ]}>
                  Veg Only
                </Text>
              </Pressable>

              {hasOfferDishes || offersOnly ? (
                <Pressable
                  onPress={() => setOffersOnly((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel="Filter offers"
                  style={[
                    styles.vegTogglePill,
                    {
                      backgroundColor: offersOnly ? colors.primarySoft : colors.surface,
                      borderColor: offersOnly ? colors.primary : colors.borderStrong,
                    },
                  ]}>
                  <Ionicons
                    name="pricetag-outline"
                    size={13}
                    color={offersOnly ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.vegToggleText,
                      { color: offersOnly ? colors.primary : colors.textSecondary },
                    ]}>
                    Offers
                  </Text>
                </Pressable>
              ) : null}

              {vegOnly || offersOnly || selectedCategoryId ? (
                <Pressable
                  onPress={() => {
                    setVegOnly(false);
                    setOffersOnly(false);
                    setSelectedCategoryId(null);
                  }}
                  accessibilityRole="button"
                  style={[
                    styles.vegTogglePill,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}>
                  <Ionicons name="close" size={13} color={colors.textSecondary} />
                  <Text style={[styles.vegToggleText, { color: colors.textSecondary }]}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            </View>

            {/* 3. Signature Dark-Roast Culinary Brand Showcase Card */}
            <FadeInView delay={60} offsetY={10}>
              <View
                style={[
                  styles.heroCard,
                  AppShadows.md,
                  { backgroundColor: colors.darkSurface, borderColor: 'rgba(255,255,255,0.08)' },
                ]}>
                <View style={styles.heroGlowTopRight} pointerEvents="none" />
                <View style={styles.heroGlowBottomLeft} pointerEvents="none" />

                {settings?.banner_url ? (
                  <Image
                    source={{ uri: settings.banner_url }}
                    style={[styles.heroBannerImage, { height: Math.min(heroBannerHeight, 108) }]}
                    contentFit="cover"
                  />
                ) : null}

                <View style={styles.heroInner}>
                  <View style={styles.heroTopRow}>
                    {settings?.logo_url ? (
                      <Image
                        source={{ uri: settings.logo_url }}
                        style={[styles.brandLogo, { borderColor: 'rgba(255,255,255,0.18)' }]}
                        contentFit="cover"
                        accessibilityLabel="Restaurant logo"
                      />
                    ) : (
                      <View style={[styles.brandEmblem, { backgroundColor: colors.primary }]}>
                        <Ionicons name="restaurant" size={22} color="#FFFFFF" />
                      </View>
                    )}

                    <View style={styles.brandCopy}>
                      <Text style={styles.brandNameLight} numberOfLines={1}>
                        {settings?.name ?? 'Chef Warriors'}
                      </Text>
                      <Text style={styles.branchTextLight} numberOfLines={1}>
                        {settings?.branch_name ?? 'Signature Kitchen'}
                        {settings?.city ? ` • ${settings.city}` : ''}
                      </Text>
                      {settings?.tagline ? (
                        <Text style={styles.taglineLight} numberOfLines={1}>
                          {settings.tagline}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.heroMetaRow}>
                    <StatusPill
                      label={openStatus.label}
                      tone={openStatus.isOpen ? 'success' : 'danger'}
                      showDot
                    />

                    {settings?.delivery_enabled !== false ? (
                      <View style={styles.heroDarkChip}>
                        <Ionicons name="time-outline" size={13} color="#FDBA74" />
                        <Text style={styles.heroDarkChipText}>
                          {settings?.estimated_prep_minutes ?? 20}–
                          {settings?.estimated_delivery_minutes ?? 35} mins
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.heroDarkChip}>
                        <Ionicons name="pause-circle-outline" size={13} color="#FCA5A5" />
                        <Text style={[styles.heroDarkChipText, { color: '#FCA5A5' }]}>
                          Delivery paused
                        </Text>
                      </View>
                    )}

                    {settings?.min_order_paise ? (
                      <View style={styles.heroDarkChip}>
                        <Ionicons name="wallet-outline" size={13} color="#FDBA74" />
                        <Text style={styles.heroDarkChipText}>
                          Min {formatPaise(settings.min_order_paise, currency)}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {settings ? (
                    <View style={styles.deliveryRibbonDark}>
                      <Ionicons name="bicycle" size={15} color="#FB923C" />
                      <Text style={styles.deliveryRibbonTextDark} numberOfLines={2}>
                        {(() => {
                          const effectiveFee =
                            deliveryCheck?.deliveryEligible &&
                            deliveryCheck.zoneDeliveryFeePaise !== null
                              ? deliveryCheck.zoneDeliveryFeePaise
                              : settings.base_delivery_fee_paise;
                          if (effectiveFee === 0) return 'Free delivery on all orders';
                          if (settings.free_delivery_above_paise) {
                            return `Delivery ${formatPaise(effectiveFee, currency)} • Free above ${formatPaise(settings.free_delivery_above_paise, currency)}`;
                          }
                          return `Delivery ${formatPaise(effectiveFee, currency)}`;
                        })()}
                        {todayHours ? ` • ${todayHours}` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </FadeInView>

            {/* 4. Promotional Offers Strip */}
            {offers.length > 0 ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  overline="OFFERS FOR YOU"
                  title="Deals & Promo Codes"
                />
                {offers.length === 1 ? (
                  (() => {
                    const offer = offers[0];
                    const isApplied = appliedCouponCode === offer.code;
                    return (
                      <Pressable
                        key={offer.id}
                        onPress={() => setAppliedCouponCode(isApplied ? null : offer.code)}
                        accessibilityRole="button"
                        accessibilityLabel={`Promo code ${offer.code}`}
                        style={({ pressed }) => [
                          styles.offerTicket,
                          AppShadows.sm,
                          {
                            backgroundColor: colors.surface,
                            borderColor: isApplied ? colors.primary : colors.primaryBorder,
                            opacity: pressed ? 0.92 : 1,
                            transform: [{ scale: pressed ? 0.985 : 1 }],
                          },
                        ]}>
                        <View style={[styles.offerAccentStrip, { backgroundColor: colors.primary }]} />
                        <View style={[styles.ticketNotchLeft, { backgroundColor: colors.background, borderColor: isApplied ? colors.primary : colors.primaryBorder }]} />
                        <View style={[styles.ticketNotchRight, { backgroundColor: colors.background, borderColor: isApplied ? colors.primary : colors.primaryBorder }]} />
                        <View style={styles.offerTicketBody}>
                          <View style={styles.offerTop}>
                            <View style={[styles.offerCodeBadge, { backgroundColor: colors.primarySoft }]}>
                              <Ionicons name="pricetag" size={11} color={colors.primary} />
                              <Text style={[styles.offerCodeText, { color: colors.primary }]}>
                                {offer.code}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.offerActionPill,
                                {
                                  backgroundColor: isApplied ? colors.successSoft : colors.primary,
                                },
                              ]}>
                              <Text
                                style={[
                                  styles.offerApplyHint,
                                  { color: isApplied ? colors.success : '#FFFFFF' },
                                ]}>
                                {isApplied ? 'Applied ✓' : 'Tap to apply'}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.offerTitle, { color: colors.text }]} numberOfLines={2}>
                            {offer.title}
                          </Text>
                          {offer.min_order_paise > 0 ? (
                            <Text
                              style={[styles.offerMin, { color: colors.textSecondary }]}
                              numberOfLines={1}>
                              Valid on orders above {formatPaise(offer.min_order_paise, currency)}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })()
                ) : (
                  <ScrollView
                    ref={offersScrollRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    onTouchStart={() => {
                      offersPausedRef.current = true;
                    }}
                    onScrollBeginDrag={() => {
                      offersPausedRef.current = true;
                    }}
                    onScrollEndDrag={() => {
                      offersPausedRef.current = false;
                    }}
                    style={styles.horizontalScroll}
                    contentContainerStyle={styles.offersRow}>
                    {offers.map((offer, idx) => {
                      const isApplied = appliedCouponCode === offer.code;
                      const isDarkCard = idx % 2 === 0;
                      const cardBg = isDarkCard ? colors.darkSurface : colors.primarySoft;
                      const titleColor = isDarkCard ? '#FFFFFF' : colors.text;
                      const subColor = isDarkCard ? 'rgba(255,255,255,0.72)' : colors.textSecondary;
                      const codeBg = isDarkCard ? colors.primary : colors.surface;
                      const codeColor = isDarkCard ? '#FFFFFF' : colors.primary;

                      return (
                        <Pressable
                          key={offer.id}
                          onPress={() =>
                            setAppliedCouponCode(isApplied ? null : offer.code)
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`Promo code ${offer.code}`}
                          style={({ pressed }) => [
                            styles.offerCard,
                            AppShadows.sm,
                            {
                              width: offerCardWidth,
                              backgroundColor: cardBg,
                              borderColor: isApplied ? colors.primary : colors.border,
                              opacity: pressed ? 0.92 : 1,
                            },
                          ]}>
                          <View style={styles.offerTop}>
                            <View style={[styles.offerCodeBadge, { backgroundColor: codeBg }]}>
                              <Ionicons name="pricetag" size={11} color={codeColor} />
                              <Text style={[styles.offerCodeText, { color: codeColor }]}>
                                {offer.code}
                              </Text>
                            </View>
                            <Text
                              style={[
                                styles.offerApplyHint,
                                { color: isApplied ? colors.success : codeColor },
                              ]}>
                              {isApplied ? 'Applied ✓' : 'Tap to apply'}
                            </Text>
                          </View>
                          <Text style={[styles.offerTitle, { color: titleColor }]} numberOfLines={2}>
                            {offer.title}
                          </Text>
                          {offer.min_order_paise > 0 ? (
                            <Text style={[styles.offerMin, { color: subColor }]} numberOfLines={1}>
                              Min. order {formatPaise(offer.min_order_paise, currency)}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            ) : null}

            {/* 4b. 1-Tap Order Again Card for Returning Customers */}
            {lastReorderableOrder && selectedCategoryId === null ? (
              <View
                style={[
                  styles.reorderCard,
                  AppShadows.xs,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}>
                <View style={styles.reorderCopy}>
                  <Text style={[styles.reorderEyebrow, { color: colors.primary }]}>
                    ORDER AGAIN IN 1 TAP
                  </Text>
                  <Text style={[styles.reorderItems, { color: colors.text }]} numberOfLines={1}>
                    {(lastReorderableOrder.order_items ?? [])
                      .map((oi) => `${oi.quantity}× ${oi.product_name}`)
                      .join(', ')}
                  </Text>
                  <Text style={[styles.reorderSub, { color: colors.textMuted }]}>
                    Last order {lastReorderableOrder.order_number} •{' '}
                    {formatPaise(lastReorderableOrder.total_paise, currency)}
                  </Text>
                </View>
                <Pressable
                  onPress={handleQuickReorder}
                  accessibilityRole="button"
                  accessibilityLabel="Reorder previous meal"
                  style={({ pressed }) => [
                    styles.reorderBtn,
                    { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                  ]}>
                  <Ionicons name="repeat" size={14} color="#FFFFFF" />
                  <Text style={styles.reorderBtnText}>Reorder</Text>
                </Pressable>
              </View>
            ) : null}

            {/* 5. Category Visual Tiles */}
            {categories.length > 0 ? (
              <View style={styles.sectionBlock}>
                <SectionHeader title="What are you craving?" />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.horizontalScroll}
                  contentContainerStyle={styles.categoriesRow}>
                  <Pressable
                    onPress={() => setSelectedCategoryId(null)}
                    accessibilityRole="button"
                    accessibilityLabel="All categories"
                    style={[styles.categoryItem, { width: categoryItemWidth }]}>
                    <View
                      style={[
                        styles.categoryCircle,
                        AppShadows.xs,
                        {
                          backgroundColor:
                            selectedCategoryId === null ? colors.primary : colors.surface,
                          borderColor:
                            selectedCategoryId === null ? colors.primary : colors.border,
                        },
                      ]}>
                      <Ionicons
                        name="grid"
                        size={24}
                        color={selectedCategoryId === null ? '#FFFFFF' : colors.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.categoryName,
                        {
                          color: selectedCategoryId === null ? colors.primary : colors.text,
                          fontWeight: selectedCategoryId === null ? '700' : '600',
                        },
                      ]}
                      numberOfLines={2}>
                      All Dishes
                    </Text>
                  </Pressable>

                  {categories.map((cat, idx) => {
                    const active = selectedCategoryId === cat.id;
                    const fallbackIcon = CATEGORY_ICONS[idx % CATEGORY_ICONS.length];
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setSelectedCategoryId(cat.id)}
                        accessibilityRole="button"
                        accessibilityLabel={cat.name}
                        style={[styles.categoryItem, { width: categoryItemWidth }]}>
                        <View
                          style={[
                            styles.categoryCircle,
                            AppShadows.xs,
                            {
                              backgroundColor: active ? colors.primarySoft : colors.surface,
                              borderColor: active ? colors.primary : colors.border,
                              borderWidth: active ? 2 : 1,
                            },
                          ]}>
                          {cat.image_url ? (
                            <Image
                              source={{ uri: cat.image_url }}
                              style={styles.categoryImg}
                              contentFit="cover"
                            />
                          ) : (
                            <Ionicons
                              name={fallbackIcon}
                              size={24}
                              color={colors.primary}
                            />
                          )}
                        </View>
                        <Text
                          style={[
                            styles.categoryName,
                            {
                              color: active ? colors.primary : colors.text,
                              fontWeight: active ? '700' : '600',
                            },
                          ]}
                          numberOfLines={2}>
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* 6. Best Sellers & Recommended Dishes */}
            {selectedCategoryId === null && featuredProducts.length > 0 ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  overline="RECOMMENDED"
                  title="Best Sellers"
                  actionLabel="See all"
                  onActionPress={() => router.push('/(tabs)/search')}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.horizontalScroll}
                  contentContainerStyle={styles.featuredRow}>
                  {featuredProducts.map((item) => {
                    const effectivePrice = getEffectiveProductPricePaise(item);
                    const hasOffer =
                      item.offer_price_paise !== null &&
                      item.offer_price_paise < item.price_paise;
                    const discountPct = hasOffer
                      ? Math.round(
                          ((item.price_paise - item.offer_price_paise!) / item.price_paise) * 100,
                        )
                      : 0;
                    const cartEntry = simpleCartItemByProductId.get(item.id);
                    const customCartCount = totalCartQtyByProductId.get(item.id) ?? 0;
                    const requiresCustomization = productRequiresCustomization(item);
                    const dishTheme = getDishVisualTheme(item);

                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.featuredCard,
                          AppShadows.sm,
                          {
                            width: featuredCardWidth,
                            backgroundColor: colors.surface,
                            borderColor:
                              customCartCount > 0 ? colors.primaryBorder : colors.border,
                          },
                        ]}>
                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/product/[id]', params: { id: item.id } })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={item.name}
                          style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}>
                          <View style={styles.featuredMedia}>
                            {item.images?.[0] ? (
                              <Image
                                source={{ uri: item.images[0] }}
                                style={styles.featuredImg}
                                contentFit="cover"
                              />
                            ) : (
                              <View
                                style={[
                                  styles.featuredImgPlaceholder,
                                  {
                                    backgroundColor: isDark
                                      ? dishTheme.bgDark
                                      : dishTheme.bgLight,
                                  },
                                ]}>
                                <View
                                  style={[
                                    styles.featuredPlateOuter,
                                    { backgroundColor: dishTheme.ringColor },
                                  ]}>
                                  <View
                                    style={[
                                      styles.featuredPlate,
                                      AppShadows.xs,
                                      { backgroundColor: colors.surface },
                                    ]}>
                                    <Ionicons
                                      name={dishTheme.icon}
                                      size={22}
                                      color={dishTheme.accent}
                                    />
                                  </View>
                                </View>
                              </View>
                            )}

                            <View style={styles.featuredBadgeOverlay}>
                              <DietaryBadge label={item.dietary_label} size="sm" />
                            </View>

                            {discountPct > 0 ? (
                              <View
                                style={[
                                  styles.featuredOfferOverlay,
                                  { backgroundColor: colors.primary },
                                ]}>
                                <Text style={styles.featuredOfferText}>
                                  {discountPct}% OFF
                                </Text>
                              </View>
                            ) : null}

                            {item.prep_time_minutes ? (
                              <View style={styles.featuredPrepOverlay}>
                                <Ionicons name="time-outline" size={11} color="#FFFFFF" />
                                <Text style={styles.featuredPrepOverlayText}>
                                  {item.prep_time_minutes}m
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <View style={styles.featuredInfoTop}>
                            <Text
                              style={[styles.featuredName, { color: colors.text }]}
                              numberOfLines={2}>
                              {item.name}
                            </Text>
                            {requiresCustomization ? (
                              <Text style={[styles.featuredCustomTag, { color: colors.textMuted }]}>
                                {customCartCount > 0 ? `${customCartCount} in cart • Customisable` : 'Customisable'}
                              </Text>
                            ) : null}
                          </View>
                        </Pressable>

                        <View style={styles.featuredBottom}>
                          <View>
                            <Text style={[styles.featuredPrice, { color: colors.text }]}>
                              {formatPaise(effectivePrice, currency)}
                            </Text>
                            {hasOffer ? (
                              <Text style={[styles.featuredStrike, { color: colors.textMuted }]}>
                                {formatPaise(item.price_paise, currency)}
                              </Text>
                            ) : null}
                          </View>

                          {!requiresCustomization && cartEntry && item.is_available ? (
                            <QuantityStepper
                              size="sm"
                              variant="tinted"
                              quantity={cartEntry.quantity}
                              onIncrement={() =>
                                updateQuantity(cartEntry.key, cartEntry.quantity + 1)
                              }
                              onDecrement={() =>
                                updateQuantity(cartEntry.key, cartEntry.quantity - 1)
                              }
                            />
                          ) : (
                            <Pressable
                              onPress={() => handleQuickAddOrOpen(item)}
                              accessibilityRole="button"
                              accessibilityLabel={`Add ${item.name}`}
                              style={({ pressed }) => [
                                styles.miniAddBtn,
                                {
                                  backgroundColor: item.is_available
                                    ? colors.primary
                                    : colors.surfaceMuted,
                                  opacity: pressed ? 0.85 : 1,
                                  transform: [{ scale: pressed ? 0.94 : 1 }],
                                },
                              ]}>
                              <Text
                                style={[
                                  styles.miniAddText,
                                  { color: item.is_available ? '#FFFFFF' : colors.textMuted },
                                ]}>
                                {item.is_available ? '+ Add' : 'Out'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* 7. Popular & Full Menu Header */}
            <View style={styles.menuSectionHeader}>
              <SectionHeader
                title={selectedCategory ? selectedCategory.name : 'Popular & Kitchen Menu'}
                subtitle={
                  products.length > 0
                    ? `${products.length} ${products.length === 1 ? 'dish' : 'dishes'} available`
                    : undefined
                }
                actionLabel={selectedCategory ? 'All Dishes' : undefined}
                onActionPress={selectedCategory ? () => setSelectedCategoryId(null) : undefined}
              />
            </View>
          </View>
        }
        renderItem={({ item, index }) => {
          const cartEntry = simpleCartItemByProductId.get(item.id);
          return (
            <FadeInView delay={Math.min(index, 6) * 40} offsetY={10}>
              <ProductCard
                product={item}
                currency={currency}
                style={gridColumns > 1 ? styles.gridCardItem : undefined}
                inCartQuantity={cartEntry?.quantity ?? 0}
                totalCartQuantity={totalCartQtyByProductId.get(item.id) ?? 0}
                onQuickAdd={() => handleQuickAddOrOpen(item)}
                onIncrement={
                  cartEntry ? () => updateQuantity(cartEntry.key, cartEntry.quantity + 1) : undefined
                }
                onDecrement={
                  cartEntry ? () => updateQuantity(cartEntry.key, cartEntry.quantity - 1) : undefined
                }
                onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}
              />
            </FadeInView>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: AppSpacing.md }} />}
        ListEmptyComponent={() => {
          if (productsQuery.isLoading) {
            return <LoadingState message="Loading kitchen menu..." />;
          }
          if (productsQuery.error) {
            return (
              <ErrorState
                message="Could not load menu items. Check your connection and try again."
                onRetry={onRefresh}
              />
            );
          }
          return (
            <EmptyState
              icon="restaurant-outline"
              title={isConfigured ? 'No dishes match' : 'Menu awaits Supabase setup'}
              message={
                isConfigured
                  ? 'Try switching categories or clearing the Veg Only filter.'
                  : 'Connect your Supabase project and apply migrations + seed.sql to see menu items.'
              }
              actionLabel={vegOnly || offersOnly || selectedCategoryId ? 'Show All Dishes' : undefined}
              onAction={
                vegOnly || offersOnly || selectedCategoryId
                  ? () => {
                    setVegOnly(false);
                    setOffersOnly(false);
                    setSelectedCategoryId(null);
                  }
                  : undefined
              }
            />
          );
        }}
      />

      <BottomFloatingCartBar
        itemCount={cartCount}
        subtotalPaise={cartSubtotal}
        currency={currency}
        onPress={() => router.push('/cart')}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flatList: {
    flex: 1,
    width: '100%',
    minWidth: 0,
  },
  listHeaderWrap: {
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  listContent: {
    paddingBottom: 32,
    width: '100%',
  },
  gridRow: {
    gap: AppSpacing.md,
  },
  gridCardItem: {
    flex: 1,
  },
  headerBlock: {
    gap: AppSpacing.md + 2,
    marginBottom: AppSpacing.sm,
    width: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  deliveryAlertStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  deliveryAlertText: {
    ...AppTypography.caption,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
  },
  deliveryAlertAction: {
    ...AppTypography.caption,
    fontWeight: '800',
  },
  activeOrderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  activeOrderDotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeOrderStripText: {
    ...AppTypography.caption,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
  quickFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
  },
  horizontalScroll: {
    width: '100%',
    maxWidth: '100%',
    flexGrow: 0,
  },
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  inlineErrorText: {
    ...AppTypography.caption,
    flex: 1,
  },
  topUtilitySheet: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm + 2,
    width: '100%',
  },
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    width: '100%',
  },
  locationSelector: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm + 2,
  },
  locationPinWrap: {
    width: 38,
    height: 38,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  locationLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  locationOverline: {
    ...AppTypography.overline,
  },
  locationValue: {
    ...AppTypography.title,
  },
  cartIconBtn: {
    width: 44,
    height: 44,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  searchShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingLeft: AppSpacing.xs + 2,
    paddingRight: AppSpacing.xs + 2,
    height: 48,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
    width: '100%',
  },
  searchIconPill: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    ...AppTypography.bodySmall,
    flex: 1,
    minWidth: 0,
  },
  searchFilterBadge: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    overflow: 'hidden',
    width: '100%',
    position: 'relative',
  },
  heroGlowTopRight: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(232, 93, 4, 0.22)',
  },
  heroGlowBottomLeft: {
    position: 'absolute',
    bottom: -50,
    left: -25,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
  },
  heroBannerImage: {
    width: '100%',
    height: 108,
  },
  heroInner: {
    padding: AppSpacing.md + 2,
    gap: AppSpacing.sm + 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  brandLogo: {
    width: 50,
    height: 50,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  brandEmblem: {
    width: 50,
    height: 50,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  brandNameLight: {
    ...AppTypography.h2,
    color: '#FFFFFF',
  },
  branchTextLight: {
    ...AppTypography.bodySmall,
    color: 'rgba(255, 255, 255, 0.78)',
    fontWeight: '500',
  },
  taglineLight: {
    ...AppTypography.caption,
    color: 'rgba(255, 255, 255, 0.56)',
    fontWeight: '400',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: AppSpacing.xs + 2,
  },
  heroDarkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.sm + 2,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  heroDarkChipText: {
    ...AppTypography.caption,
    color: '#FAF7F2',
  },
  deliveryRibbonDark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  deliveryRibbonTextDark: {
    ...AppTypography.caption,
    color: 'rgba(255, 255, 255, 0.84)',
    fontWeight: '500',
    flex: 1,
    minWidth: 0,
  },
  sectionBlock: {
    gap: AppSpacing.sm + 2,
    width: '100%',
    minWidth: 0,
  },
  offersRow: {
    gap: AppSpacing.md,
    paddingRight: AppSpacing.sm,
  },
  offerCard: {
    width: 248,
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.xs + 2,
  },
  offerCardFull: {
    width: '100%',
  },
  offerTicket: {
    width: '100%',
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    overflow: 'hidden',
    position: 'relative',
  },
  offerAccentStrip: {
    width: 6,
  },
  ticketNotchLeft: {
    position: 'absolute',
    left: -7,
    top: '50%',
    marginTop: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    zIndex: 2,
  },
  ticketNotchRight: {
    position: 'absolute',
    right: -7,
    top: '50%',
    marginTop: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    zIndex: 2,
  },
  offerTicketBody: {
    flex: 1,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    gap: AppSpacing.xs + 2,
  },
  offerActionPill: {
    paddingHorizontal: AppSpacing.sm + 2,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  offerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  offerCodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 3,
    borderRadius: AppRadius.xs,
  },
  offerCodeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  offerApplyHint: {
    fontSize: 11,
    fontWeight: '700',
  },
  offerTitle: {
    ...AppTypography.title,
  },
  offerMin: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  categoriesRow: {
    gap: AppSpacing.md,
    paddingRight: AppSpacing.sm,
  },
  categoryItem: {
    width: 78,
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
  },
  categoryCircle: {
    width: 58,
    height: 58,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  categoryImg: {
    width: '100%',
    height: '100%',
  },
  categoryName: {
    ...AppTypography.caption,
    textAlign: 'center',
  },
  featuredRow: {
    gap: AppSpacing.md,
    paddingRight: AppSpacing.sm,
  },
  featuredCard: {
    width: 186,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  featuredMedia: {
    width: '100%',
    height: 102,
    position: 'relative',
  },
  featuredImg: {
    width: '100%',
    height: '100%',
  },
  featuredImgPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredPlateOuter: {
    width: 72,
    height: 72,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredPlate: {
    width: 48,
    height: 48,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredPrepOverlay: {
    position: 'absolute',
    bottom: AppSpacing.xs + 2,
    left: AppSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: AppRadius.pill,
    backgroundColor: 'rgba(26, 22, 20, 0.72)',
  },
  featuredPrepOverlayText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  featuredBadgeOverlay: {
    position: 'absolute',
    top: AppSpacing.sm,
    left: AppSpacing.sm,
  },
  featuredOfferOverlay: {
    position: 'absolute',
    top: AppSpacing.sm,
    right: AppSpacing.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: AppRadius.xs,
  },
  featuredOfferText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  featuredInfoTop: {
    paddingHorizontal: AppSpacing.md,
    paddingTop: AppSpacing.md,
    gap: AppSpacing.xs,
  },
  featuredName: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
    minHeight: 34,
  },
  featuredCustomTag: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  featuredPrep: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  featuredBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.xs,
    paddingHorizontal: AppSpacing.md,
    paddingBottom: AppSpacing.md,
    paddingTop: AppSpacing.xs,
    marginTop: 'auto',
  },
  featuredPrice: {
    ...AppTypography.title,
    fontWeight: '800',
  },
  featuredStrike: {
    fontSize: 11.5,
    textDecorationLine: 'line-through',
  },
  miniAddBtn: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 7,
    borderRadius: AppRadius.pill,
  },
  miniAddText: {
    fontSize: 12,
    fontWeight: '800',
  },
  menuSectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
    width: '100%',
  },
  vegTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 7,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  vegToggleText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  reorderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    borderWidth: 1,
    borderRadius: AppRadius.xl,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm + 2,
  },
  reorderCopy: {
    flex: 1,
    gap: 2,
  },
  reorderEyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  reorderItems: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  reorderSub: {
    ...AppTypography.caption,
  },
  reorderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 8,
    borderRadius: AppRadius.pill,
  },
  reorderBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
});
