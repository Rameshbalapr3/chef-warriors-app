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

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { ProductCard } from '@/features/menu/ProductCard';
import {
  useCategoriesQuery,
  useProductsQuery,
  useRestaurantSettingsQuery,
} from '@/features/menu/hooks';
import { formatPaise } from '@/lib/money';
import { selectCartCount, selectCartSubtotalPaise, useCartStore } from '@/store/cartStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DietaryLabel } from '@/types/database';

export default function MenuSearchScreen() {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [dietFilter, setDietFilter] = useState<DietaryLabel | null>(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);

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
  const cartCount = selectCartCount(cartItems);
  const cartSubtotal = selectCartSubtotalPaise(cartItems);
  const isRefreshing =
    settingsQuery.isRefetching || categoriesQuery.isRefetching || productsQuery.isRefetching;

  const onRefresh = () => {
    void settingsQuery.refetch();
    void categoriesQuery.refetch();
    void productsQuery.refetch();
  };

  return (
    <ScreenContainer>
      <View style={styles.searchBarWrap}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>Full Menu</Text>

        <View
          style={[
            styles.searchInputRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search menu items..."
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text }]}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {categories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoriesRow}>
            <Pressable
              onPress={() => setSelectedCategoryId(null)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: selectedCategoryId === null ? colors.primary : colors.surface,
                  borderColor: selectedCategoryId === null ? colors.primary : colors.border,
                },
              ]}>
              <Text
                style={[
                  styles.filterText,
                  { color: selectedCategoryId === null ? '#FFFFFF' : colors.textSecondary },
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
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}>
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
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}>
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
            style={[
              styles.filterChip,
              {
                backgroundColor: onlyAvailable ? colors.primarySoft : colors.surface,
                borderColor: onlyAvailable ? colors.primary : colors.border,
              },
            ]}>
            <Text
              style={[
                styles.filterText,
                { color: onlyAvailable ? colors.primary : colors.textSecondary },
              ]}>
              In Stock
            </Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={filteredProducts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          cartCount > 0 ? { paddingBottom: 110 } : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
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
            return <LoadingState message="Loading menu items..." />;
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
  searchBarWrap: {
    padding: AppSpacing.lg,
    paddingBottom: AppSpacing.sm,
    gap: AppSpacing.sm,
  },
  screenTitle: {
    ...AppTypography.h2,
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    minHeight: 46,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    ...AppTypography.body,
  },
  categoriesRow: {
    gap: AppSpacing.sm,
  },
  filtersRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    flexWrap: 'wrap',
  },
  filterChip: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 2,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  filterText: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  listContent: {
    padding: AppSpacing.lg,
    paddingTop: AppSpacing.sm,
    flexGrow: 1,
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
