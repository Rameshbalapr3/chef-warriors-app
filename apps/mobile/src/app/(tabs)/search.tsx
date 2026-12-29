import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BottomFloatingCartBar } from '@/components/ui/BottomFloatingBar';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { MenuCardSkeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/StateViews';
import { ProductCard } from '@/features/menu/ProductCard';
import {
  useCategoriesQuery,
  useProductsQuery,
  useRestaurantSettingsQuery,
} from '@/features/menu/hooks';
import { getEffectiveProductPricePaise } from '@/lib/money';
import { productRequiresCustomization } from '@/services/menuService';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import type { DietaryLabel, Product } from '@/types/database';

type MenuSortMode = 'default' | 'price_asc' | 'price_desc' | 'prep_asc';

const SORT_CYCLE: { mode: MenuSortMode; label: string }[] = [
  { mode: 'default', label: 'Sort' },
  { mode: 'price_asc', label: 'Price: Low' },
  { mode: 'price_desc', label: 'Price: High' },
  { mode: 'prep_asc', label: 'Fastest' },
];

export default function MenuSearchScreen() {
  const { colors } = useAppTheme();
  const { horizontalPadding, gridColumns } = useResponsive();
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [dietFilter, setDietFilter] = useState<DietaryLabel | null>(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [bestsellersOnly, setBestsellersOnly] = useState(false);
  const [offersOnly, setOffersOnly] = useState(false);
  const [sortMode, setSortMode] = useState<MenuSortMode>('default');
  const [searchFocused, setSearchFocused] = useState(false);

  const settingsQuery = useRestaurantSettingsQuery();
  const categoriesQuery = useCategoriesQuery();
  const productsQuery = useProductsQuery({
    categoryId: selectedCategoryId,
    search: query,
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const filteredProducts = useMemo(() => {
    const filtered = (productsQuery.data ?? []).filter((p) => {
      if (dietFilter === 'veg') {
        if (p.dietary_label !== 'veg' && p.dietary_label !== 'vegan') return false;
      } else if (dietFilter && p.dietary_label !== dietFilter) {
        return false;
      }
      if (onlyAvailable && !p.is_available) return false;
      if (bestsellersOnly && !p.is_featured) return false;
      if (offersOnly && !(p.offer_price_paise !== null && p.offer_price_paise < p.price_paise)) {
        return false;
      }
      return true;
    });

    if (sortMode === 'default') return filtered;

    return [...filtered].sort((a, b) => {
      if (sortMode === 'price_asc') {
        return getEffectiveProductPricePaise(a) - getEffectiveProductPricePaise(b);
      }
      if (sortMode === 'price_desc') {
        return getEffectiveProductPricePaise(b) - getEffectiveProductPricePaise(a);
      }
      return (a.prep_time_minutes ?? 999) - (b.prep_time_minutes ?? 999);
    });
  }, [productsQuery.data, dietFilter, onlyAvailable, bestsellersOnly, offersOnly, sortMode]);

  const currency = settingsQuery.data?.currency ?? 'INR';
  const cartItems = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const cartCount = selectCartCount(cartItems);
  const cartSubtotal = selectCartSubtotalPaise(cartItems);
  const isRefreshing =
    settingsQuery.isRefetching || categoriesQuery.isRefetching || productsQuery.isRefetching;

  const hasActiveFilters = Boolean(
    query.trim() ||
      selectedCategoryId ||
      dietFilter ||
      onlyAvailable ||
      bestsellersOnly ||
      offersOnly ||
      sortMode !== 'default',
  );

  const selectedCategoryName = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId)?.name ?? null,
    [categories, selectedCategoryId],
  );

  const { simpleCartItemByProductId, totalCartQtyByProductId } = useMemo(() => {
    const simpleMap = new Map<string, { key: string; quantity: number }>();
    const totalMap = new Map<string, number>();
    for (const item of cartItems) {
      totalMap.set(item.productId, (totalMap.get(item.productId) ?? 0) + item.quantity);
      if (!item.variantId && item.addons.length === 0 && !item.specialInstructions) {
        simpleMap.set(item.productId, { key: item.key, quantity: item.quantity });
      }
    }
    return { simpleCartItemByProductId: simpleMap, totalCartQtyByProductId: totalMap };
  }, [cartItems]);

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

  const clearAllFilters = () => {
    setQuery('');
    setSelectedCategoryId(null);
    setDietFilter(null);
    setOnlyAvailable(false);
    setBestsellersOnly(false);
    setOffersOnly(false);
    setSortMode('default');
  };

  const cycleSortMode = () => {
    const idx = SORT_CYCLE.findIndex((s) => s.mode === sortMode);
    const next = SORT_CYCLE[(idx + 1) % SORT_CYCLE.length];
    setSortMode(next.mode);
  };

  const currentSortLabel = SORT_CYCLE.find((s) => s.mode === sortMode)?.label ?? 'Sort';

  const onRefresh = () => {
    void settingsQuery.refetch();
    void categoriesQuery.refetch();
    void productsQuery.refetch();
  };

  return (
    <ScreenContainer>
      <View style={[styles.headerSurface, { paddingHorizontal: horizontalPadding, borderBottomColor: colors.border }]}>
        <View style={styles.titleRow}>
          <View>
            <Text style={[styles.screenTitle, { color: colors.text }]}>Full Menu</Text>
            <Text style={[styles.screenSubtitle, { color: colors.textMuted }]}>
              {filteredProducts.length}{' '}
              {filteredProducts.length === 1 ? 'dish available' : 'dishes available'}
            </Text>
          </View>
          {hasActiveFilters ? (
            <Pressable
              onPress={clearAllFilters}
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              style={[styles.resetPill, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="refresh-outline" size={14} color={colors.primary} />
              <Text style={[styles.resetText, { color: colors.primary }]}>Reset</Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={[
            styles.searchInputRow,
            AppShadows.xs,
            {
              backgroundColor: colors.surface,
              borderColor: searchFocused ? colors.primary : colors.borderStrong,
              borderWidth: searchFocused ? 1.5 : 1,
            },
          ]}>
          <Ionicons
            name="search"
            size={19}
            color={searchFocused ? colors.primary : colors.textMuted}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search menu items..."
            placeholderTextColor={colors.textMuted}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            style={[styles.input, { color: colors.text }]}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={19} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {categories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.horizontalScroll}
            contentContainerStyle={styles.categoriesRow}>
            <Pressable
              onPress={() => setSelectedCategoryId(null)}
              accessibilityRole="button"
              style={[
                styles.categoryChip,
                {
                  backgroundColor: selectedCategoryId === null ? colors.primary : colors.surface,
                  borderColor: selectedCategoryId === null ? colors.primary : colors.borderStrong,
                },
              ]}>
              <Text
                style={[
                  styles.categoryText,
                  { color: selectedCategoryId === null ? '#FFFFFF' : colors.text },
                ]}>
                All Categories
              </Text>
            </Pressable>
            {categories.map((cat) => {
              const active = selectedCategoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setSelectedCategoryId(cat.id)}
                  accessibilityRole="button"
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderColor: active ? colors.primary : colors.borderStrong,
                    },
                  ]}>
                  <Text style={[styles.categoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.horizontalScroll}
          contentContainerStyle={styles.filtersRow}>
          {(['veg', 'non_veg'] as DietaryLabel[]).map((label) => {
            const active = dietFilter === label;
            return (
              <Pressable
                key={label}
                onPress={() => setDietFilter(active ? null : label)}
                accessibilityRole="button"
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surface,
                    borderColor: active ? colors.primary : colors.borderStrong,
                  },
                ]}>
                <DietaryBadge label={label} size="sm" />
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? colors.primary : colors.textSecondary },
                  ]}>
                  {label === 'veg' ? 'Veg Only' : 'Non-Veg'}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setOnlyAvailable((prev) => !prev)}
            accessibilityRole="button"
            style={[
              styles.filterChip,
              {
                backgroundColor: onlyAvailable ? colors.successSoft : colors.surface,
                borderColor: onlyAvailable ? colors.success : colors.borderStrong,
              },
            ]}>
            <Ionicons
              name={onlyAvailable ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={15}
              color={onlyAvailable ? colors.success : colors.textMuted}
            />
            <Text
              style={[
                styles.filterText,
                { color: onlyAvailable ? colors.success : colors.textSecondary },
              ]}>
              In Stock
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setBestsellersOnly((prev) => !prev)}
            accessibilityRole="button"
            style={[
              styles.filterChip,
              {
                backgroundColor: bestsellersOnly ? colors.primarySoft : colors.surface,
                borderColor: bestsellersOnly ? colors.primary : colors.borderStrong,
              },
            ]}>
            <Ionicons
              name="flame-outline"
              size={14}
              color={bestsellersOnly ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.filterText,
                { color: bestsellersOnly ? colors.primary : colors.textSecondary },
              ]}>
              Bestsellers
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setOffersOnly((prev) => !prev)}
            accessibilityRole="button"
            style={[
              styles.filterChip,
              {
                backgroundColor: offersOnly ? colors.primarySoft : colors.surface,
                borderColor: offersOnly ? colors.primary : colors.borderStrong,
              },
            ]}>
            <Ionicons
              name="pricetag-outline"
              size={14}
              color={offersOnly ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.filterText,
                { color: offersOnly ? colors.primary : colors.textSecondary },
              ]}>
              Offers
            </Text>
          </Pressable>

          <Pressable
            onPress={cycleSortMode}
            accessibilityRole="button"
            accessibilityLabel="Sort menu items"
            style={[
              styles.filterChip,
              {
                backgroundColor: sortMode !== 'default' ? colors.primarySoft : colors.surface,
                borderColor: sortMode !== 'default' ? colors.primary : colors.borderStrong,
              },
            ]}>
            <Ionicons
              name="swap-vertical-outline"
              size={14}
              color={sortMode !== 'default' ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.filterText,
                { color: sortMode !== 'default' ? colors.primary : colors.textSecondary },
              ]}>
              {currentSortLabel}
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      <FlatList
        key={`search-menu-${gridColumns}`}
        data={filteredProducts}
        numColumns={gridColumns}
        keyExtractor={(item) => item.id}
        style={styles.flatList}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={gridColumns > 1 ? styles.gridRow : undefined}
        contentContainerStyle={[
          styles.listContent,
          { paddingHorizontal: horizontalPadding },
          cartCount > 0 ? { paddingBottom: 112 } : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item, index }) => {
          const cartEntry = simpleCartItemByProductId.get(item.id);
          return (
            <FadeInView delay={Math.min(index, 6) * 35} offsetY={10}>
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
            return (
              <View style={styles.skeletonStack}>
                <MenuCardSkeleton />
                <MenuCardSkeleton />
                <MenuCardSkeleton />
              </View>
            );
          }
          if (productsQuery.error || categoriesQuery.error) {
            return (
              <ErrorState
                message="Could not load menu items. Check your connection and try again."
                onRetry={onRefresh}
              />
            );
          }
          const activeParts: string[] = [];
          if (dietFilter === 'veg') activeParts.push('Veg');
          if (dietFilter === 'non_veg') activeParts.push('Non-Veg');
          if (bestsellersOnly) activeParts.push('Bestsellers');
          if (offersOnly) activeParts.push('Offers');
          if (onlyAvailable) activeParts.push('In Stock');
          if (selectedCategoryName) activeParts.push(`in ${selectedCategoryName}`);
          if (query.trim()) activeParts.push(`for "${query.trim()}"`);

          return (
            <EmptyState
              icon="search-outline"
              title="No matching dishes"
              message={
                activeParts.length > 0
                  ? `No dishes found (${activeParts.join(' • ')}).`
                  : 'Try a different keyword or clear your filters.'
              }
              actionLabel={hasActiveFilters ? 'Clear Filters' : undefined}
              onAction={hasActiveFilters ? clearAllFilters : undefined}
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
  headerSurface: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.md,
    gap: AppSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    width: '100%',
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  screenTitle: {
    ...AppTypography.h1,
  },
  screenSubtitle: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.pill,
  },
  resetText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    height: 48,
    borderRadius: AppRadius.lg,
    width: '100%',
  },
  input: {
    flex: 1,
    minWidth: 0,
    ...AppTypography.body,
  },
  horizontalScroll: {
    width: '100%',
    maxWidth: '100%',
    flexGrow: 0,
  },
  categoriesRow: {
    gap: AppSpacing.sm,
    paddingRight: AppSpacing.sm,
  },
  categoryChip: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  categoryText: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  filtersRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    paddingRight: AppSpacing.sm,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 2,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  filterText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  flatList: {
    flex: 1,
    width: '100%',
    minWidth: 0,
  },
  listContent: {
    paddingTop: AppSpacing.sm,
    paddingBottom: 32,
    flexGrow: 1,
    width: '100%',
  },
  gridRow: {
    gap: AppSpacing.md,
  },
  gridCardItem: {
    flex: 1,
  },
  skeletonStack: {
    gap: AppSpacing.md,
  },
});
