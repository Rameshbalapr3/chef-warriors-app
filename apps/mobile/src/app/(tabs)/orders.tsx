import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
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
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Order } from '@/types/database';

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

  const activeOrders = useMemo(
    () => allOrders.filter((order) => isOrderActive(order.status)),
    [allOrders],
  );

  const pastOrders = useMemo(
    () => allOrders.filter((order) => !isOrderActive(order.status)),
    [allOrders],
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
    { key: 'active', label: 'Active', count: activeOrders.length },
    { key: 'past', label: 'Past', count: pastOrders.length },
  ];

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>My Orders</Text>
        <View style={styles.filterRow}>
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
                  {
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.filterPillText,
                    { color: selected ? colors.primaryText : colors.textSecondary },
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
        contentContainerStyle={styles.listContent}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={ordersQuery.isRefetching && !ordersQuery.isFetchingNextPage}
            onRefresh={() => void ordersQuery.refetch()}
            tintColor={colors.primary}
          />
        }
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => <OrderListCard order={item} />}
        ItemSeparatorComponent={() => <View style={{ height: AppSpacing.md }} />}
        SectionSeparatorComponent={() => <View style={{ height: AppSpacing.sm }} />}
        ListEmptyComponent={() => (
          <EmptyState
            icon="bag-outline"
            title={
              filter === 'active'
                ? 'No active orders'
                : filter === 'past'
                  ? 'No past orders'
                  : 'No orders yet'
            }
            message={
              filter === 'all'
                ? 'Explore the menu and place your first order.'
                : 'Try switching tabs or place a new order from the menu.'
            }
            actionLabel={filter === 'all' ? 'Browse Menu' : 'Show All Orders'}
            onAction={() =>
              filter === 'all' ? router.push('/(tabs)') : setFilter('all')
            }
          />
        )}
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

function OrderListCard({ order }: { order: Order }) {
  const { colors } = useAppTheme();
  const statusMeta = ORDER_STATUS_META[order.status];
  const active = isOrderActive(order.status);

  const badgePalette = {
    info: { bg: colors.primarySoft, text: colors.primary },
    warning: { bg: colors.warningSoft, text: colors.warning },
    success: { bg: colors.successSoft, text: colors.success },
    danger: { bg: colors.dangerSoft, text: colors.danger },
  }[statusMeta.tone];

  const totalItems = (order.order_items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const itemCountLabel =
    totalItems > 0 ? `${totalItems} item${totalItems === 1 ? '' : 's'}` : 'Order items';

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open order ${order.order_number}`}
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
        style={styles.cardHeaderPress}>
        <View style={styles.cardTop}>
          <Text style={[styles.orderNumber, { color: colors.text }]}>{order.order_number}</Text>
          <View style={[styles.statusBadge, { backgroundColor: badgePalette.bg }]}>
            <Text style={[styles.statusText, { color: badgePalette.text }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>

        <Text style={[styles.metaText, { color: colors.textSecondary }]}>
          {new Date(order.placed_at).toLocaleString()} • {itemCountLabel}
        </Text>

        <Text style={[styles.metaText, { color: colors.textMuted }]}>
          {PAYMENT_METHOD_LABELS[order.payment_method]} •{' '}
          {PAYMENT_STATUS_LABELS[order.payment_status]}
        </Text>
      </Pressable>

      <View style={styles.cardBottom}>
        <Text style={[styles.total, { color: colors.text }]}>
          {formatPaise(order.total_paise, order.currency)}
        </Text>
        {active ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Track ${order.order_number}`}
            onPress={() => router.push({ pathname: '/tracking/[id]', params: { id: order.id } })}
            style={[styles.trackBtn, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.trackBtnText, { color: colors.primary }]}>Track Live</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View details for ${order.order_number}`}
            onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}>
            <Text style={[styles.viewLink, { color: colors.primary }]}>View Details</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    gap: AppSpacing.sm,
  },
  title: {
    ...AppTypography.h2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  filterPill: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 2,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  filterPillText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  listContent: {
    padding: AppSpacing.lg,
    flexGrow: 1,
  },
  sectionHeader: {
    ...AppTypography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.xs,
  },
  cardHeaderPress: {
    gap: AppSpacing.xs,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderNumber: {
    ...AppTypography.title,
  },
  statusBadge: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  statusText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  metaText: {
    ...AppTypography.bodySmall,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: AppSpacing.xs,
  },
  total: {
    ...AppTypography.title,
  },
  trackBtn: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 2,
    borderRadius: AppRadius.sm,
  },
  trackBtnText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  viewLink: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  footer: {
    marginTop: AppSpacing.lg,
  },
});
