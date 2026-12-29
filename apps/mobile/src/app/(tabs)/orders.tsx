import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import {
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  isOrderActive,
} from '@/features/orders/orderStatus';
import { useCustomerOrdersRealtime } from '@/features/orders/useOrderRealtime';
import { formatPaise } from '@/lib/money';
import { ORDERS_PAGE_SIZE, fetchOrdersPage } from '@/services/orderService';
import { useCartStore } from '@/store/cartStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Order } from '@/types/database';

function formatOrderPlacedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return date.toLocaleString();
  }
}

function getOrderTotalLabel(order: Order): string {
  if (order.payment_status === 'refunded') return 'Refunded';
  if (order.payment_status === 'refund_pending') return 'Refund Pending';
  if (
    order.status === 'cancelled' ||
    order.status === 'rejected' ||
    order.status === 'payment_failed'
  ) {
    return 'Order Total';
  }
  if (
    order.payment_status === 'captured' ||
    order.payment_status === 'cod_collected' ||
    order.status === 'delivered'
  ) {
    return 'Total Paid';
  }
  return 'Total Due';
}

type OrderFilterTab = 'all' | 'active' | 'past';

interface OrderSection {
  key: 'active' | 'past';
  title: string;
  data: Order[];
}

export default function OrdersScreen() {
  const { colors } = useAppTheme();
  const { user, isLoading } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<OrderFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const addItem = useCartStore((s) => s.addItem);

  const userId = user?.id;

  const ordersQuery = useInfiniteQuery({
    queryKey: ['orders', userId],
    queryFn: ({ pageParam }) =>
      fetchOrdersPage({
        userId: userId!,
        offset: pageParam,
        limit: ORDERS_PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * ORDERS_PAGE_SIZE : undefined,
    enabled: Boolean(userId),
    refetchOnMount: 'always',
  });

  const handleRealtimeRefresh = useCallback(() => {
    if (!userId) return;
    void qc.invalidateQueries({ queryKey: ['orders', userId] });
  }, [qc, userId]);

  useCustomerOrdersRealtime(userId, handleRealtimeRefresh);

  const allOrders = useMemo(() => {
    const pages = ordersQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const combined: Order[] = [];
    for (const page of pages) {
      for (const order of page.orders) {
        if (!seen.has(order.id)) {
          seen.add(order.id);
          combined.push(order);
        }
      }
    }
    return combined.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [ordersQuery.data]);

  const totalActiveCount = useMemo(
    () => allOrders.filter((order) => isOrderActive(order.status)).length,
    [allOrders],
  );
  const totalPastCount = allOrders.length - totalActiveCount;

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allOrders;
    return allOrders.filter((order) => {
      if (order.order_number.toLowerCase().includes(q)) return true;
      return (order.order_items ?? []).some((oi) => oi.product_name.toLowerCase().includes(q));
    });
  }, [allOrders, searchQuery]);

  const activeOrders = useMemo(
    () => filteredOrders.filter((order) => isOrderActive(order.status)),
    [filteredOrders],
  );

  const pastOrders = useMemo(
    () => filteredOrders.filter((order) => !isOrderActive(order.status)),
    [filteredOrders],
  );

  const handleReorder = useCallback(
    (order: Order) => {
      const reorderable = (order.order_items ?? []).filter((oi) => Boolean(oi.product_id));
      if (reorderable.length === 0) {
        router.push({ pathname: '/order/[id]', params: { id: order.id } });
        return;
      }
      for (const oi of reorderable) {
        addItem({
          productId: oi.product_id!,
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
    },
    [addItem],
  );

  const sections = useMemo<OrderSection[]>(() => {
    const list: OrderSection[] = [];
    if ((filter === 'all' || filter === 'active') && activeOrders.length > 0) {
      list.push({
        key: 'active',
        title: `Active Orders (${activeOrders.length})`,
        data: activeOrders,
      });
    }
    if ((filter === 'all' || filter === 'past') && pastOrders.length > 0) {
      list.push({
        key: 'past',
        title: `Past Orders (${pastOrders.length})`,
        data: pastOrders,
      });
    }
    return list;
  }, [activeOrders, pastOrders, filter]);

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Restoring your session..." />
      </ScreenContainer>
    );
  }

  if (!user) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="receipt-outline"
          title="Sign in to view your orders"
          message="Track active deliveries and review past receipts after signing in."
          actionLabel="Sign In"
          onAction={() =>
            router.push({ pathname: '/(auth)/sign-in', params: { redirect: '/(tabs)/orders' } })
          }
        />
      </ScreenContainer>
    );
  }

  if (ordersQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading your orders..." />
      </ScreenContainer>
    );
  }

  if (ordersQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load your order history."
          onRetry={() => void ordersQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const filterTabs: { key: OrderFilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: allOrders.length },
    { key: 'active', label: 'Active', count: totalActiveCount },
    { key: 'past', label: 'Past', count: totalPastCount },
  ];

  return (
    <ScreenContainer>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]}>My Orders</Text>
          {totalActiveCount > 0 ? (
            <StatusPill label={`${totalActiveCount} Active`} tone="info" showDot />
          ) : null}
        </View>

        {allOrders.length >= 3 || searchQuery.trim().length > 0 ? (
          <View
            style={[
              styles.searchRow,
              { backgroundColor: colors.surface, borderColor: colors.borderStrong },
            ]}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search by order # or dish..."
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.searchInput, { color: colors.text }]}
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8} accessibilityRole="button">
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.segmentedTrack, { backgroundColor: colors.surfaceMuted }]}>
          {filterTabs.map((tab) => {
            const selected = filter === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${tab.label} orders (${tab.count})`}
                onPress={() => setFilter(tab.key)}
                style={[
                  styles.filterPill,
                  selected ? [AppShadows.xs, { backgroundColor: colors.surface }] : null,
                ]}>
                <Text
                  style={[
                    styles.filterPillText,
                    { color: selected ? colors.primary : colors.textSecondary },
                  ]}>
                  {tab.label} ({tab.count})
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={ordersQuery.isRefetching && !ordersQuery.isFetchingNextPage}
            onRefresh={() => void ordersQuery.refetch()}
            tintColor={colors.primary}
          />
        }
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item, index }) => (
          <FadeInView delay={Math.min(index, 5) * 40} offsetY={10}>
            <OrderListCard order={item} onReorder={handleReorder} />
          </FadeInView>
        )}
        ItemSeparatorComponent={() => <View style={{ height: AppSpacing.md }} />}
        SectionSeparatorComponent={() => <View style={{ height: AppSpacing.sm }} />}
        ListEmptyComponent={() => {
          const isSearching = searchQuery.trim().length > 0;
          return (
            <EmptyState
              icon="bag-outline"
              title={
                isSearching
                  ? 'No matching orders'
                  : filter === 'active'
                    ? 'No active orders'
                    : filter === 'past'
                      ? 'No past orders'
                      : 'No orders yet'
              }
              message={
                isSearching
                  ? `No orders matched "${searchQuery.trim()}".`
                  : filter === 'all'
                    ? 'Explore the menu and place your first order.'
                    : 'Try switching tabs or place a new order from the menu.'
              }
              actionLabel={isSearching ? 'Clear Search' : filter === 'all' ? 'Browse Menu' : 'Show All Orders'}
              onAction={() => {
                if (isSearching) {
                  setSearchQuery('');
                } else if (filter === 'all') {
                  router.push('/(tabs)');
                } else {
                  setFilter('all');
                }
              }}
            />
          );
        }}
        ListFooterComponent={
          ordersQuery.hasNextPage ? (
            <View style={styles.footer}>
              <AppButton
                title={ordersQuery.isFetchingNextPage ? 'Loading more...' : 'Load More Orders'}
                variant="outline"
                loading={ordersQuery.isFetchingNextPage}
                onPress={() => void ordersQuery.fetchNextPage()}
              />
            </View>
          ) : undefined
        }
      />
    </ScreenContainer>
  );
}

function OrderListCard({
  order,
  onReorder,
}: {
  order: Order;
  onReorder: (order: Order) => void;
}) {
  const { colors } = useAppTheme();
  const statusMeta = ORDER_STATUS_META[order.status];
  const active = isOrderActive(order.status);
  const canReorder =
    !active && (order.order_items ?? []).some((oi) => Boolean(oi.product_id));

  const totalItems = (order.order_items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const itemCountLabel =
    totalItems > 0 ? `${totalItems} item${totalItems === 1 ? '' : 's'}` : 'Order items';
  const itemsPreview = (order.order_items ?? [])
    .slice(0, 2)
    .map((oi) => `${oi.quantity}× ${oi.product_name}`)
    .join(', ');

  return (
    <View
      style={[
        styles.card,
        AppShadows.xs,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open order ${order.order_number}`}
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
        style={({ pressed }) => [styles.cardHeaderPress, { opacity: pressed ? 0.85 : 1 }]}>
        <View style={styles.cardTop}>
          <View style={styles.orderNumRow}>
            <View
              style={[
                styles.orderIconWrap,
                { backgroundColor: active ? colors.primarySoft : colors.surfaceMuted },
              ]}>
              <Ionicons
                name={active ? 'bicycle' : 'receipt-outline'}
                size={17}
                color={active ? colors.primary : colors.textSecondary}
              />
            </View>
            <Text style={[styles.orderNumber, { color: colors.text }]}>{order.order_number}</Text>
          </View>
          <StatusPill label={statusMeta.label} tone={statusMeta.tone} showDot={active} />
        </View>

        {itemsPreview ? (
          <Text style={[styles.itemsPreview, { color: colors.text }]} numberOfLines={1}>
            {itemsPreview}
            {(order.order_items?.length ?? 0) > 2
              ? ` +${(order.order_items?.length ?? 0) - 2} more`
              : ''}
          </Text>
        ) : null}

        <Text style={[styles.metaText, { color: colors.textSecondary }]}>
          {formatOrderPlacedAt(order.placed_at)} • {itemCountLabel}
        </Text>

        <Text style={[styles.metaText, { color: colors.textMuted }]}>
          {PAYMENT_METHOD_LABELS[order.payment_method]} •{' '}
          {PAYMENT_STATUS_LABELS[order.payment_status]}
        </Text>
      </Pressable>

      <View style={[styles.cardBottom, { borderTopColor: colors.border }]}>
        <View>
          <Text style={[styles.totalCaption, { color: colors.textMuted }]}>
            {getOrderTotalLabel(order)}
          </Text>
          <Text style={[styles.total, { color: colors.text }]}>
            {formatPaise(order.total_paise, order.currency)}
          </Text>
        </View>

        {active ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Track ${order.order_number}`}
            onPress={() => router.push({ pathname: '/tracking/[id]', params: { id: order.id } })}
            style={({ pressed }) => [
              styles.trackBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}>
            <Ionicons name="navigate" size={14} color="#FFFFFF" />
            <Text style={styles.trackBtnText}>Track Live</Text>
          </Pressable>
        ) : (
          <View style={styles.pastActionsRow}>
            {canReorder ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Reorder ${order.order_number}`}
                onPress={() => onReorder(order)}
                style={({ pressed }) => [
                  styles.reorderBtn,
                  { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                ]}>
                <Ionicons name="refresh" size={14} color="#FFFFFF" />
                <Text style={styles.trackBtnText}>Reorder</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View details for ${order.order_number}`}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
              style={({ pressed }) => [
                styles.viewBtn,
                {
                  backgroundColor: colors.primarySoft,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}>
              <Text style={[styles.viewLink, { color: colors.primary }]}>Details</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.primary} />
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.md,
    gap: AppSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  title: {
    ...AppTypography.h1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.md,
    height: 42,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    ...AppTypography.bodySmall,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: AppRadius.md,
    gap: 4,
  },
  filterPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.sm + 2,
  },
  filterPillText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  list: {
    flex: 1,
    width: '100%',
  },
  listContent: {
    padding: AppSpacing.lg,
    paddingBottom: AppSpacing.xxl,
    flexGrow: 1,
  },
  sectionHeader: {
    ...AppTypography.overline,
    textTransform: 'uppercase',
    marginBottom: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  cardHeaderPress: {
    gap: AppSpacing.xs + 1,
  },
  cardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  orderNumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    flex: 1,
    minWidth: 0,
  },
  orderIconWrap: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderNumber: {
    ...AppTypography.title,
    flexShrink: 1,
  },
  itemsPreview: {
    ...AppTypography.bodyMedium,
    marginTop: 2,
  },
  metaText: {
    ...AppTypography.bodySmall,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: AppSpacing.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  totalCaption: {
    fontSize: 11,
    fontWeight: '600',
  },
  total: {
    ...AppTypography.h3,
    fontWeight: '800',
  },
  trackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
  },
  trackBtnText: {
    color: '#FFFFFF',
    ...AppTypography.caption,
    fontWeight: '800',
  },
  pastActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
  },
  reorderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
  },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    borderRadius: AppRadius.md,
  },
  viewLink: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  footer: {
    marginTop: AppSpacing.lg,
  },
});
