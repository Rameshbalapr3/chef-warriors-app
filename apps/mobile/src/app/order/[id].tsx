import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import {
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  isOrderActive,
} from '@/features/orders/orderStatus';
import { useOrderDetailRealtime } from '@/features/orders/useOrderRealtime';
import { formatPaise } from '@/lib/money';
import { registerExpoPushToken } from '@/services/notificationsService';
import { fetchOrderDetail } from '@/services/orderService';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function OrderDetailScreen() {
  const { id, confirmed } = useLocalSearchParams<{ id: string; confirmed?: string }>();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();

  const userId = user?.id;
  const orderNotificationsEnabled = useUiStore((s) => s.orderNotificationsEnabled);

  useEffect(() => {
    if (confirmed !== '1' || !userId || !orderNotificationsEnabled) return;
    void registerExpoPushToken(userId, { promptIfNeeded: true }).catch(() => {});
  }, [confirmed, orderNotificationsEnabled, userId]);

  const detailQuery = useQuery({
    queryKey: ['order-detail', id, userId],
    queryFn: () => fetchOrderDetail(id!, userId!),
    enabled: Boolean(id && userId),
    refetchOnMount: 'always',
  });

  const handleRealtimeRefresh = useCallback(() => {
    if (!id || !userId) return;
    void qc.invalidateQueries({ queryKey: ['order-detail', id, userId] });
  }, [id, qc, userId]);

  useOrderDetailRealtime(id, userId, handleRealtimeRefresh);

  if (!user) {
    return <RequireAuth redirectTo={id ? `/order/${id}` : '/(tabs)/orders'}>{null}</RequireAuth>;
  }

  if (detailQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading order details..." />
      </ScreenContainer>
    );
  }

  if (detailQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load order details."
          onRetry={() => void detailQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const order = detailQuery.data?.order;
  const history = detailQuery.data?.history ?? [];

  if (!order || order.user_id !== user.id) {
    return (
      <ScreenContainer>
        <EmptyState
          title="Order not found"
          message="This order is unavailable or belongs to another account."
          actionLabel="View My Orders"
          onAction={() => router.replace('/(tabs)/orders')}
        />
      </ScreenContainer>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status];
  const badgePalette = {
    info: { bg: colors.primarySoft, text: colors.primary },
    warning: { bg: colors.warningSoft, text: colors.warning },
    success: { bg: colors.successSoft, text: colors.success },
    danger: { bg: colors.dangerSoft, text: colors.danger },
  }[statusMeta.tone];

  const addressParts = [
    order.address_snapshot.address_line.replace(/\n+/g, ', '),
    order.address_snapshot.landmark,
    order.address_snapshot.locality,
    order.address_snapshot.city,
    order.address_snapshot.state,
    order.address_snapshot.postal_code,
  ]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);

  const active = isOrderActive(order.status);

  return (
    <ScreenContainer
      scrollable
      refreshControl={
        <RefreshControl
          refreshing={detailQuery.isRefetching}
          onRefresh={() => void detailQuery.refetch()}
          tintColor={colors.primary}
        />
      }>
      {confirmed === '1' ? (
        <View
          style={[
            styles.confirmBanner,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Ionicons name="checkmark-circle" size={24} color={colors.success} />
          <View style={styles.confirmCopy}>
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              Order Confirmed!
            </Text>
            <Text style={[styles.confirmSub, { color: colors.textSecondary }]}>
              Your order {order.order_number} has been placed successfully.
            </Text>
          </View>
        </View>
      ) : null}

      {/* Header Summary */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.headerTopRow}>
          <Text style={[styles.orderNumber, { color: colors.text }]}>{order.order_number}</Text>
          <View style={[styles.statusBadge, { backgroundColor: badgePalette.bg }]}>
            <Text style={[styles.statusBadgeText, { color: badgePalette.text }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>
        <Text style={[styles.meta, { color: colors.textMuted }]}>Order ID: {order.id}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Placed on {new Date(order.placed_at).toLocaleString()}
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Payment: {PAYMENT_METHOD_LABELS[order.payment_method]} •{' '}
          {PAYMENT_STATUS_LABELS[order.payment_status]}
        </Text>
        {order.notes ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            Order note: &ldquo;{order.notes}&rdquo;
          </Text>
        ) : null}
        {order.cancellation_reason || order.rejection_reason ? (
          <View
            style={[
              styles.reasonBox,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}>
            <Text style={[styles.reasonText, { color: colors.danger }]}>
              Reason: {order.rejection_reason ?? order.cancellation_reason}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.ctaGroup}>
        <AppButton
          title={active ? 'Track Live Status' : 'View Status Timeline'}
          onPress={() => router.push({ pathname: '/tracking/[id]', params: { id: order.id } })}
        />
        <AppButton
          title="My Orders"
          variant="outline"
          onPress={() => router.replace('/(tabs)/orders')}
        />
      </View>

      {/* Items Snapshot */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Ordered Items</Text>
        {(order.order_items ?? []).map((item) => (
          <View key={item.id} style={styles.itemRow}>
            <View style={styles.itemCopy}>
              <View style={styles.itemTitleRow}>
                <DietaryBadge label={item.dietary_label} />
                <Text style={[styles.itemName, { color: colors.text }]}>
                  {item.quantity} × {item.product_name}
                </Text>
              </View>
              {item.variant_name ? (
                <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                  Variant: {item.variant_name}
                </Text>
              ) : null}
              {item.addons_snapshot?.length > 0 ? (
                <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                  Add-ons: {item.addons_snapshot.map((a) => a.name).join(', ')}
                </Text>
              ) : null}
              {item.special_instructions ? (
                <Text style={[styles.itemMeta, { color: colors.textMuted }]}>
                  Note: &ldquo;{item.special_instructions}&rdquo;
                </Text>
              ) : null}
            </View>
            <Text style={[styles.itemTotal, { color: colors.text }]}>
              {formatPaise(item.line_total_paise, order.currency)}
            </Text>
          </View>
        ))}
      </View>

      {/* Address Snapshot */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Delivery Address</Text>
        <Text style={[styles.meta, { color: colors.text }]}>
          {order.address_snapshot.label ? `${order.address_snapshot.label} • ` : ''}
          {order.address_snapshot.recipient_name} ({order.address_snapshot.phone})
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {addressParts.join(', ')}
        </Text>
        {order.address_snapshot.delivery_instructions ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            Instructions: {order.address_snapshot.delivery_instructions}
          </Text>
        ) : null}
      </View>

      {/* Receipt Breakdown */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Payment Summary</Text>
        <SummaryRow label="Subtotal" value={formatPaise(order.subtotal_paise, order.currency)} />
        {order.discount_paise > 0 ? (
          <SummaryRow
            label={`Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}`}
            value={`-${formatPaise(order.discount_paise, order.currency)}`}
          />
        ) : null}
        <SummaryRow
          label="Delivery Fee"
          value={
            order.delivery_fee_paise === 0
              ? 'FREE'
              : formatPaise(order.delivery_fee_paise, order.currency)
          }
        />
        {order.packaging_fee_paise > 0 ? (
          <SummaryRow
            label="Packaging Fee"
            value={formatPaise(order.packaging_fee_paise, order.currency)}
          />
        ) : null}
        <SummaryRow label="Taxes" value={formatPaise(order.tax_paise, order.currency)} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SummaryRow
          label="Final Amount"
          value={formatPaise(order.total_paise, order.currency)}
          bold
        />
      </View>

      {/* Complete Order Status History */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Order Status History</Text>
        {history.length > 0 ? (
          history.map((entry) => {
            const entryMeta = ORDER_STATUS_META[entry.new_status];
            return (
              <View key={entry.id} style={styles.historyRow}>
                <Ionicons name="time-outline" size={16} color={colors.primary} />
                <View style={styles.historyCopy}>
                  <Text style={[styles.historyStatus, { color: colors.text }]}>
                    {entryMeta?.label ?? entry.new_status}
                  </Text>
                  <Text style={[styles.historyTime, { color: colors.textSecondary }]}>
                    {new Date(entry.created_at).toLocaleString()}
                  </Text>
                  {entry.note ? (
                    <Text style={[styles.historyNote, { color: colors.textMuted }]}>
                      {entry.note}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })
        ) : (
          <View style={styles.historyRow}>
            <Ionicons name="time-outline" size={16} color={colors.primary} />
            <View style={styles.historyCopy}>
              <Text style={[styles.historyStatus, { color: colors.text }]}>
                {statusMeta.label}
              </Text>
              <Text style={[styles.historyTime, { color: colors.textSecondary }]}>
                {new Date(order.placed_at).toLocaleString()}
              </Text>
            </View>
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

function SummaryRow({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.summaryRow}>
      <Text style={[bold ? styles.boldText : styles.meta, { color: colors.textSecondary }]}>
        {label}
      </Text>
      <Text style={[bold ? styles.boldText : styles.meta, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  confirmBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
  },
  confirmCopy: { flex: 1, gap: 2 },
  confirmTitle: { ...AppTypography.h3 },
  confirmSub: { ...AppTypography.bodySmall },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.xs,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  orderNumber: { ...AppTypography.h2 },
  statusBadge: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  statusBadgeText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  meta: { ...AppTypography.bodySmall },
  reasonBox: {
    marginTop: AppSpacing.xs,
    padding: AppSpacing.sm,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
  },
  reasonText: { ...AppTypography.bodySmall, fontWeight: '600' },
  ctaGroup: { gap: AppSpacing.sm },
  sectionTitle: { ...AppTypography.title, marginBottom: AppSpacing.xs },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    paddingVertical: AppSpacing.xs,
  },
  itemCopy: { flex: 1, gap: 2 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.xs },
  itemName: { ...AppTypography.body, fontWeight: '600', flexShrink: 1 },
  itemMeta: { ...AppTypography.caption },
  itemTotal: { ...AppTypography.body, fontWeight: '600' },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: AppSpacing.xs,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  boldText: { ...AppTypography.title },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    paddingVertical: AppSpacing.xs,
  },
  historyCopy: { flex: 1, gap: 2 },
  historyStatus: { ...AppTypography.bodySmall, fontWeight: '700' },
  historyTime: { ...AppTypography.caption },
  historyNote: { ...AppTypography.caption },
});
