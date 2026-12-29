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

export default function MenuSearchScreen() {
  const { colors } = useAppTheme();
  const { horizontalPadding, gridColumns } = useResponsive();
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [dietFilter, setDietFilter] = useState<DietaryLabel | null>(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const settingsQuery = useRestaurantSettingsQuery();
  const categoriesQuery = useCategoriesQuery();
  const productsQuery = useProductsQuery({
    categoryId: selectedCategoryId,
    search: query,
  });

  const categories = categoriesQuery.data ?? [];

  const filteredProducts = useMemo(() => {
    return (productsQuery.data ?? []).filter((p) => {
      if (dietFilter && p.dietary_label !== dietFilter) return false;
      if (onlyAvailable && !p.is_available) return false;
      return true;
    });
  }, [productsQuery.data, dietFilter, onlyAvailable]);

  const currency = settingsQuery.data?.currency ?? 'INR';
  const cartItems = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const cartCount = selectCartCount(cartItems);
  const cartSubtotal = selectCartSubtotalPaise(cartItems);
  const isRefreshing =
    settingsQuery.isRefetching || categoriesQuery.isRefetching || productsQuery.isRefetching;

  const hasActiveFilters = Boolean(query.trim() || selectedCategoryId || dietFilter || onlyAvailable);

  const simpleCartItemByProductId = useMemo(() => {
    const map = new Map<string, { key: string; quantity: number }>();
    for (const item of cartItems) {
      if (!item.variantId && item.addons.length === 0 && !item.specialInstructions) {
        map.set(item.productId, { key: item.key, quantity: item.quantity });
      }
    }
    return map;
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
  };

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

        <View style={styles.filtersRow}>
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
        </View>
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
        renderItem={({ item }) => {
          const cartEntry = simpleCartItemByProductId.get(item.id);
          return (
            <ProductCard
              product={item}
              currency={currency}
              style={gridColumns > 1 ? styles.gridCardItem : undefined}
              inCartQuantity={cartEntry?.quantity ?? 0}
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
          return (
            <EmptyState
              icon="search-outline"
              title="No matching dishes"
              message="Try a different keyword or clear your filters."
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
    flexWrap: 'wrap',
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
