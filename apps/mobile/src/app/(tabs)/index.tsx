import { Ionicons } from '@expo/vector-icons';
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

import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import {
  ConfigNoticeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { ProductCard } from '@/features/menu/ProductCard';
import {
  useCategoriesQuery,
  useFeaturedProductsQuery,
  useProductsQuery,
  usePublicOffersQuery,
  useRestaurantSettingsQuery,
} from '@/features/menu/hooks';
import { formatPaise, getEffectiveProductPricePaise } from '@/lib/money';
import { getRestaurantOpenStatus, getTodayHoursSummary } from '@/services/menuService';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function HomeScreen() {
  const { colors } = useAppTheme();
  const { isConfigured } = useAuth();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const settingsQuery = useRestaurantSettingsQuery();
  const categoriesQuery = useCategoriesQuery();
  const featuredQuery = useFeaturedProductsQuery();
  const productsQuery = useProductsQuery({ categoryId: selectedCategoryId });
  const offersQuery = usePublicOffersQuery();

  const items = useCartStore((s) => s.items);
  const cartCount = selectCartCount(items);
  const cartSubtotal = selectCartSubtotalPaise(items);

  const settings = settingsQuery.data ?? null;
  const currency = settings?.currency ?? 'INR';
  const openStatus = useMemo(() => getRestaurantOpenStatus(settings), [settings]);
  const todayHours = useMemo(() => getTodayHoursSummary(settings), [settings]);

  const categories = categoriesQuery.data ?? [];
  const featuredProducts = featuredQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const offers = offersQuery.data ?? [];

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
        <LoadingState message="Loading kitchen menu..." />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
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
                <Text style={[styles.inlineErrorText, { color: colors.danger }]}>
                  Some store details failed to refresh. Pull down to retry.
                </Text>
              </View>
            ) : null}

            {/* Brand & Open Status Header */}
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <View style={styles.heroTopRow}>
                {settings?.logo_url ? (
                  <Image
                    source={{ uri: settings.logo_url }}
                    style={[styles.brandLogo, { borderColor: colors.border }]}
                    contentFit="cover"
                    accessibilityLabel="Restaurant logo"
                  />
                ) : null}
                <View style={styles.brandCopy}>
                  <Text style={[styles.brandName, { color: colors.text }]}>
                    {settings?.name ?? 'Chef Warriors'}
                  </Text>
                  <Text style={[styles.branchText, { color: colors.textSecondary }]}>
                    {settings?.branch_name ?? 'Single Branch'}
                    {settings?.city ? ` • ${settings.city}` : ''}
                  </Text>
                  {settings?.tagline ? (
                    <Text style={[styles.tagline, { color: colors.textMuted }]}>
                      {settings.tagline}
                    </Text>
                  ) : null}
                </View>

                <Pressable
                  onPress={() => router.push('/cart')}
                  accessibilityLabel="Open cart"
                  style={[styles.cartIconBtn, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="bag-handle-outline" size={22} color={colors.primary} />
                  {cartCount > 0 ? (
                    <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                      <Text style={styles.badgeText}>{cartCount}</Text>
                    </View>
                  ) : null}
                </Pressable>
              </View>

              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: openStatus.isOpen ? colors.successSoft : colors.dangerSoft,
                    },
                  ]}>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: openStatus.isOpen ? colors.success : colors.danger },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusLabel,
                      { color: openStatus.isOpen ? colors.success : colors.danger },
                    ]}>
                    {openStatus.label}
                  </Text>
                </View>
                {settings?.min_order_paise ? (
                  <Text style={[styles.metaNote, { color: colors.textMuted }]}>
                    Min. order {formatPaise(settings.min_order_paise, currency)}
                  </Text>
                ) : null}
              </View>

              {settings ? (
                <View style={styles.storeMetaGrid}>
                  {todayHours ? (
                    <Text style={[styles.metaNote, { color: colors.textSecondary }]}>
                      {todayHours}
                    </Text>
                  ) : null}
                  <Text style={[styles.metaNote, { color: colors.textSecondary }]}>
                    {settings.delivery_enabled === false
                      ? 'Delivery currently paused'
                      : settings.base_delivery_fee_paise === 0
                        ? 'Free delivery'
                        : settings.free_delivery_above_paise
                          ? `Delivery ${formatPaise(settings.base_delivery_fee_paise, currency)} (Free above ${formatPaise(settings.free_delivery_above_paise, currency)})`
                          : `Delivery ${formatPaise(settings.base_delivery_fee_paise, currency)}`}
                    {settings.delivery_enabled !== false
                      ? ` • Est. ${settings.estimated_prep_minutes ?? 20}m prep / ${settings.estimated_delivery_minutes ?? 35}m delivery`
                      : ''}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Search Shortcut */}
            <Pressable
              onPress={() => router.push('/(tabs)/search')}
              style={[
                styles.searchShortcut,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
              <Text style={[styles.searchPlaceholder, { color: colors.textMuted }]}>
                Browse full menu, filter by category...
              </Text>
            </Pressable>

            {/* Public Offers Strip */}
            {offers.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.offersRow}>
                {offers.map((offer) => (
                  <View
                    key={offer.id}
                    style={[
                      styles.offerCard,
                      { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                    ]}>
                    <Text style={[styles.offerCode, { color: colors.primary }]}>{offer.code}</Text>
                    <Text style={[styles.offerTitle, { color: colors.text }]} numberOfLines={1}>
                      {offer.title}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            {/* Featured Dishes Strip */}
            {selectedCategoryId === null && featuredProducts.length > 0 ? (
              <View style={styles.featuredBlock}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Featured Dishes</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.featuredRow}>
                  {featuredProducts.map((item) => {
                    const effectivePrice = getEffectiveProductPricePaise(item);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() =>
                          router.push({ pathname: '/product/[id]', params: { id: item.id } })
                        }
                        style={[
                          styles.featuredCard,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}>
                        <View style={styles.featuredTop}>
                          <DietaryBadge label={item.dietary_label} />
                          <Text style={[styles.featuredTag, { color: colors.primary }]}>
                            Featured
                          </Text>
                        </View>
                        <Text
                          style={[styles.featuredName, { color: colors.text }]}
                          numberOfLines={2}>
                          {item.name}
                        </Text>
                        <Text style={[styles.featuredPrice, { color: colors.text }]}>
                          {formatPaise(effectivePrice, currency)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* Category Chips */}
            {categories.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}>
                <Pressable
                  onPress={() => setSelectedCategoryId(null)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        selectedCategoryId === null ? colors.primary : colors.surface,
                      borderColor: selectedCategoryId === null ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: selectedCategoryId === null ? '#FFFFFF' : colors.text },
                    ]}>
                    All
                  </Text>
                </Pressable>
                {categories.map((cat) => {
                  const active = selectedCategoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCategoryId(cat.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.primary : colors.surface,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}>
                      <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.text }]}>
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <Text style={[styles.sectionTitle, { color: colors.text }]}>Menu</Text>
          </View>
        }
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            currency={currency}
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}
          />
        )}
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
              title={isConfigured ? 'No dishes found' : 'Menu awaits Supabase setup'}
              message={
                isConfigured
                  ? 'Try switching categories or pull down to refresh.'
                  : 'Connect your Supabase project and apply migrations + seed.sql to see menu items.'
              }
            />
          );
        }}
      />

      {cartCount > 0 ? (
        <Pressable
          onPress={() => router.push('/cart')}
          style={[styles.floatingCart, { backgroundColor: colors.primary }]}>
          <View>
            <Text style={styles.floatingCount}>
              {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </Text>
            <Text style={styles.floatingTotal}>{formatPaise(cartSubtotal, currency)}</Text>
          </View>
          <View style={styles.floatingCtaRow}>
            <Text style={styles.floatingCta}>View Cart</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </View>
        </Pressable>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: AppSpacing.lg,
    paddingBottom: 110,
  },
  headerBlock: {
    gap: AppSpacing.md,
    marginBottom: AppSpacing.md,
  },
  inlineError: {
    padding: AppSpacing.sm,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  inlineErrorText: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  heroCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  brandLogo: {
    width: 48,
    height: 48,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  storeMetaGrid: {
    gap: 2,
  },
  brandCopy: {
    flex: 1,
    gap: 2,
  },
  brandName: {
    ...AppTypography.h2,
  },
  branchText: {
    ...AppTypography.bodySmall,
  },
  tagline: {
    ...AppTypography.caption,
  },
  cartIconBtn: {
    width: 44,
    height: 44,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusLabel: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  metaNote: {
    ...AppTypography.caption,
  },
  searchShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  searchPlaceholder: {
    ...AppTypography.body,
  },
  offersRow: {
    gap: AppSpacing.sm,
  },
  offerCard: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    minWidth: 165,
  },
  offerCode: {
    ...AppTypography.caption,
    fontWeight: '800',
  },
  offerTitle: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  featuredBlock: {
    gap: AppSpacing.sm,
  },
  featuredRow: {
    gap: AppSpacing.sm,
  },
  featuredCard: {
    width: 175,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: AppSpacing.xs,
    justifyContent: 'space-between',
  },
  featuredTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  featuredTag: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  featuredName: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  featuredPrice: {
    ...AppTypography.title,
  },
  chipsRow: {
    gap: AppSpacing.sm,
  },
  chip: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  chipText: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  sectionTitle: {
    ...AppTypography.h3,
  },
  floatingCart: {
    position: 'absolute',
    left: AppSpacing.lg,
    right: AppSpacing.lg,
    bottom: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  floatingCount: {
    color: '#FED7AA',
    fontSize: 12,
    fontWeight: '600',
  },
  floatingTotal: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  floatingCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
  },
  floatingCta: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
