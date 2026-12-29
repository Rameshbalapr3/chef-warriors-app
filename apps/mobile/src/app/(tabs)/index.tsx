import { Ionicons } from '@expo/vector-icons';
import { type InfiniteData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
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
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import type { Order, Product } from '@/types/database';

const CATEGORY_ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  'flame-outline',
  'pizza-outline',
  'cafe-outline',
  'ice-cream-outline',
  'fast-food-outline',
];

export default function HomeScreen() {
  const { colors } = useAppTheme();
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
  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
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
  const activeOrder = useMemo(() => {
    const allOrders = cachedOrdersData?.pages.flatMap((page) => page.orders) ?? [];
    return allOrders.find((order) => isOrderActive(order.status)) ?? null;
  }, [cachedOrdersData]);

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const offers = offersQuery.data ?? [];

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

            {/* 1. Delivery Location & Cart Top Bar */}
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
                  <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.badgeText}>{cartCount}</Text>
                  </View>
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
                <View style={styles.activeOrderDot} />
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
                AppShadows.xs,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.92 : 1,
                },
              ]}>
              <Ionicons name="search" size={19} color={colors.primary} />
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

            {/* 3. Elegant Restaurant Brand Card */}
            <View
              style={[
                styles.heroCard,
                AppShadows.sm,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              {settings?.banner_url ? (
                <Image
                  source={{ uri: settings.banner_url }}
                  style={[styles.heroBannerImage, { height: heroBannerHeight }]}
                  contentFit="cover"
                />
              ) : null}

              <View style={styles.heroInner}>
                <View style={styles.heroTopRow}>
                  {settings?.logo_url ? (
                    <Image
                      source={{ uri: settings.logo_url }}
                      style={[styles.brandLogo, { borderColor: colors.border }]}
                      contentFit="cover"
                      accessibilityLabel="Restaurant logo"
                    />
                  ) : (
                    <View style={[styles.brandEmblem, { backgroundColor: colors.darkSurface }]}>
                      <Ionicons name="restaurant" size={24} color="#FFFFFF" />
                    </View>
                  )}

                  <View style={styles.brandCopy}>
                    <Text style={[styles.brandName, { color: colors.text }]} numberOfLines={1}>
                      {settings?.name ?? 'Chef Warriors'}
                    </Text>
                    <Text style={[styles.branchText, { color: colors.textSecondary }]} numberOfLines={1}>
                      {settings?.branch_name ?? 'Signature Kitchen'}
                      {settings?.city ? ` • ${settings.city}` : ''}
                    </Text>
                    {settings?.tagline ? (
                      <Text style={[styles.tagline, { color: colors.textMuted }]} numberOfLines={1}>
                        {settings.tagline}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={[styles.heroDivider, { backgroundColor: colors.border }]} />

                <View style={styles.heroMetaRow}>
                  <StatusPill
                    label={openStatus.label}
                    tone={openStatus.isOpen ? 'success' : 'danger'}
                    showDot
                  />

                  {settings?.delivery_enabled !== false ? (
                    <View style={styles.metaChip}>
                      <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
                      <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
                        {settings?.estimated_prep_minutes ?? 20}–
                        {settings?.estimated_delivery_minutes ?? 35} mins
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.metaChip}>
                      <Ionicons name="pause-circle-outline" size={14} color={colors.danger} />
                      <Text style={[styles.metaChipText, { color: colors.danger }]}>
                        Delivery paused
                      </Text>
                    </View>
                  )}

                  {settings?.min_order_paise ? (
                    <View style={styles.metaChip}>
                      <Ionicons name="wallet-outline" size={14} color={colors.textSecondary} />
                      <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
                        Min {formatPaise(settings.min_order_paise, currency)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {settings ? (
                  <View style={[styles.deliveryRibbon, { backgroundColor: colors.surfaceTint }]}>
                    <Ionicons name="bicycle-outline" size={16} color={colors.primary} />
                    <Text style={[styles.deliveryRibbonText, { color: colors.textSecondary }]}>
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
                          styles.offerCard,
                          styles.offerCardFull,
                          AppShadows.sm,
                          {
                            backgroundColor: colors.darkSurface,
                            borderColor: isApplied ? colors.primary : colors.border,
                            opacity: pressed ? 0.92 : 1,
                          },
                        ]}>
                        <View style={styles.offerTop}>
                          <View style={[styles.offerCodeBadge, { backgroundColor: colors.primary }]}>
                            <Ionicons name="pricetag" size={11} color="#FFFFFF" />
                            <Text style={[styles.offerCodeText, { color: '#FFFFFF' }]}>
                              {offer.code}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.offerApplyHint,
                              { color: isApplied ? colors.success : colors.primary },
                            ]}>
                            {isApplied ? 'Applied ✓' : 'Tap to apply'}
                          </Text>
                        </View>
                        <Text style={[styles.offerTitle, { color: '#FFFFFF' }]} numberOfLines={2}>
                          {offer.title}
                        </Text>
                        {offer.min_order_paise > 0 ? (
                          <Text
                            style={[styles.offerMin, { color: 'rgba(255,255,255,0.72)' }]}
                            numberOfLines={1}>
                            Min. order {formatPaise(offer.min_order_paise, currency)}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })()
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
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
                    const cartEntry = simpleCartItemByProductId.get(item.id);
                    const requiresCustomization = productRequiresCustomization(item);

                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.featuredCard,
                          AppShadows.sm,
                          {
                            width: featuredCardWidth,
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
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
                                  { backgroundColor: colors.surfaceTint },
                                ]}>
                                <View
                                  style={[
                                    styles.featuredPlate,
                                    { backgroundColor: colors.primarySoft },
                                  ]}>
                                  <Ionicons name="flame" size={24} color={colors.primary} />
                                </View>
                              </View>
                            )}

                            <View style={styles.featuredBadgeOverlay}>
                              <DietaryBadge label={item.dietary_label} size="sm" />
                            </View>

                            {hasOffer ? (
                              <View
                                style={[
                                  styles.featuredOfferOverlay,
                                  { backgroundColor: colors.primary },
                                ]}>
                                <Text style={styles.featuredOfferText}>OFFER</Text>
                              </View>
                            ) : null}
                          </View>

                          <View style={styles.featuredInfoTop}>
                            <Text
                              style={[styles.featuredName, { color: colors.text }]}
                              numberOfLines={2}>
                              {item.name}
                            </Text>

                            {item.prep_time_minutes ? (
                              <Text style={[styles.featuredPrep, { color: colors.textMuted }]}>
                                {item.prep_time_minutes} min prep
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
                              style={[
                                styles.miniAddBtn,
                                {
                                  backgroundColor: colors.primarySoft,
                                  borderColor: colors.primaryBorder,
                                },
                              ]}>
                              <Text style={[styles.miniAddText, { color: colors.primary }]}>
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
        renderItem={({ item }) => {
          const cartEntry = simpleCartItemByProductId.get(item.id);
          return (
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
  activeOrderDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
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
    paddingLeft: AppSpacing.md,
    paddingRight: AppSpacing.xs + 2,
    height: 50,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    width: '100%',
  },
  searchPlaceholder: {
    ...AppTypography.body,
    flex: 1,
    minWidth: 0,
  },
  searchFilterBadge: {
    width: 36,
    height: 36,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    overflow: 'hidden',
    width: '100%',
  },
  heroBannerImage: {
    width: '100%',
    height: 128,
  },
  heroInner: {
    padding: AppSpacing.md,
    gap: AppSpacing.sm + 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  brandLogo: {
    width: 52,
    height: 52,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  brandEmblem: {
    width: 52,
    height: 52,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  brandName: {
    ...AppTypography.h2,
  },
  branchText: {
    ...AppTypography.bodySmall,
    fontWeight: '500',
  },
  tagline: {
    ...AppTypography.caption,
    fontWeight: '400',
  },
  heroDivider: {
    height: 1,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: AppSpacing.sm + 2,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaChipText: {
    ...AppTypography.caption,
  },
  deliveryRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
  },
  deliveryRibbonText: {
    ...AppTypography.caption,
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
  featuredPlate: {
    width: 50,
    height: 50,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
    minHeight: 36,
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
    paddingHorizontal: AppSpacing.sm + 3,
    paddingVertical: 6,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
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
});
