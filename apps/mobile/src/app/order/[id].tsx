import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { DietaryBadge } from '@/components/ui/DietaryBadge';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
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
import { fetchRestaurantSettings } from '@/services/menuService';
import { registerExpoPushToken } from '@/services/notificationsService';
import { fetchOrderDetail } from '@/services/orderService';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function OrderDetailScreen() {
  const { id, confirmed } = useLocalSearchParams<{ id: string; confirmed?: string }>();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();

  const userId = user?.id;
  const orderNotificationsEnabled = useUiStore((s) => s.orderNotificationsEnabled);
  const [selectedStars, setSelectedStars] = useState<number>(0);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [ratingSaved, setRatingSaved] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['restaurant-settings'],
    queryFn: fetchRestaurantSettings,
  });

  useEffect(() => {
    if (!id) return;
    void AsyncStorage.getItem(`cw-order-rating-${id}`).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { stars?: number; tag?: string | null };
        if (parsed.stars && parsed.stars >= 1) {
          setSelectedStars(parsed.stars);
          setSelectedTag(parsed.tag ?? null);
          setRatingSaved(true);
        }
      } catch {
        // Ignore malformed local rating
      }
    });
  }, [id]);

  const handleSaveRating = (stars: number, tag: string | null) => {
    setSelectedStars(stars);
    setSelectedTag(tag);
    setRatingSaved(true);
    if (id) {
      void AsyncStorage.setItem(`cw-order-rating-${id}`, JSON.stringify({ stars, tag }));
    }
  };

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
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={detailQuery.isRefetching}
          onRefresh={() => void detailQuery.refetch()}
          tintColor={colors.primary}
        />
      }>
      {confirmed === '1' ? (
        <FadeInView offsetY={14} duration={360}>
          <View
            style={[
              styles.confirmCard,
              AppShadows.sm,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <View style={[styles.confirmRing, { backgroundColor: colors.surface }]}>
              <Ionicons name="checkmark-circle" size={34} color={colors.success} />
            </View>
            <View style={styles.confirmCopy}>
              <Text style={[styles.confirmTitle, { color: colors.text }]}>
                Order Confirmed!
              </Text>
              <Text style={[styles.confirmSub, { color: colors.textSecondary }]}>
                Your order {order.order_number} has been placed successfully.
              </Text>
            </View>
          </View>
        </FadeInView>
      ) : null}

      {/* Header Summary */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.headerTopRow}>
          <Text style={[styles.orderNumber, { color: colors.text }]}>{order.order_number}</Text>
          <StatusPill label={statusMeta.label} tone={statusMeta.tone} showDot={active} />
        </View>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Placed on {new Date(order.placed_at).toLocaleString()}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="wallet-outline" size={15} color={colors.textMuted} />
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Payment:{' '}
            {PAYMENT_METHOD_LABELS[order.payment_method] ===
            PAYMENT_STATUS_LABELS[order.payment_status]
              ? PAYMENT_METHOD_LABELS[order.payment_method]
              : `${PAYMENT_METHOD_LABELS[order.payment_method]} • ${PAYMENT_STATUS_LABELS[order.payment_status]}`}
          </Text>
        </View>
        {order.notes ? (
          <View style={[styles.notePill, { backgroundColor: colors.surfaceTint }]}>
            <Ionicons name="chatbox-ellipses-outline" size={14} color={colors.textMuted} />
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Order note: &ldquo;{order.notes}&rdquo;
            </Text>
          </View>
        ) : null}
        {order.cancellation_reason || order.rejection_reason ? (
          <View
            style={[
              styles.reasonBox,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}>
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={[styles.reasonText, { color: colors.danger }]}>
              Reason: {order.rejection_reason ?? order.cancellation_reason}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.ctaGroup}>
        <AppButton
          title={active ? 'Track Live Status' : 'View Status Timeline'}
          leftIcon="navigate-outline"
          onPress={() => router.push({ pathname: '/tracking/[id]', params: { id: order.id } })}
        />
        <AppButton
          title="My Orders"
          variant="outline"
          onPress={() => router.replace('/(tabs)/orders')}
        />
        {settingsQuery.data?.support_phone ? (
          <AppButton
            title="Need Help? Call Kitchen"
            variant="ghost"
            size="sm"
            leftIcon="call-outline"
            onPress={() => void Linking.openURL(`tel:${settingsQuery.data!.support_phone}`)}
          />
        ) : null}
      </View>

      {order.status === 'delivered' ? (
        <View
          style={[
            styles.card,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.titleWithIcon}>
            <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="star" size={16} color={colors.primary} />
            </View>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Rate Your Meal</Text>
          </View>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <Pressable
                key={star}
                onPress={() => handleSaveRating(star, selectedTag)}
                accessibilityRole="button"
                accessibilityLabel={`Rate ${star} stars`}
                hitSlop={6}>
                <Ionicons
                  name={star <= selectedStars ? 'star' : 'star-outline'}
                  size={28}
                  color={star <= selectedStars ? '#F59E0B' : colors.textMuted}
                />
              </Pressable>
            ))}
          </View>
          <View style={styles.tagRow}>
            {['Fresh Food', 'Fast Delivery', 'Great Taste'].map((tag) => {
              const activeTag = selectedTag === tag;
              return (
                <Pressable
                  key={tag}
                  onPress={() => handleSaveRating(selectedStars || 5, tag)}
                  style={[
                    styles.feedbackTag,
                    {
                      backgroundColor: activeTag ? colors.primarySoft : colors.surfaceTint,
                      borderColor: activeTag ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.itemMeta,
                      { color: activeTag ? colors.primary : colors.textSecondary, fontWeight: '700' },
                    ]}>
                    {tag}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {ratingSaved ? (
            <Text style={[styles.itemMeta, { color: colors.success, fontWeight: '700' }]}>
              Thanks for rating {selectedStars}/5{selectedTag ? ` • ${selectedTag}` : ''}!
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Items Snapshot */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="fast-food" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Ordered Items</Text>
        </View>

        {(order.order_items ?? []).map((item, idx) => (
          <View
            key={item.id}
            style={[
              styles.itemRow,
              idx > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null,
            ]}>
            <View style={styles.itemCopy}>
              <View style={styles.itemTitleRow}>
                <DietaryBadge label={item.dietary_label} size="sm" />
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
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="location" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Delivery Address</Text>
        </View>
        <Text style={[styles.recipientMeta, { color: colors.text }]}>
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
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Payment Summary</Text>
        </View>
        <SummaryRow label="Subtotal" value={formatPaise(order.subtotal_paise, order.currency)} />
        {order.discount_paise > 0 ? (
          <SummaryRow
            label={`Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}`}
            value={`-${formatPaise(order.discount_paise, order.currency)}`}
            highlight
          />
        ) : null}
        <SummaryRow
          label="Delivery Fee"
          value={
            order.delivery_fee_paise === 0
              ? 'FREE'
              : formatPaise(order.delivery_fee_paise, order.currency)
          }
          highlight={order.delivery_fee_paise === 0}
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
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.titleWithIcon}>
          <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="time" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Order Status History</Text>
        </View>

        {history.length > 0 ? (
          history.map((entry, idx) => {
            const entryMeta = ORDER_STATUS_META[entry.new_status];
            const isLast = idx === history.length - 1;
            return (
              <View key={entry.id} style={styles.historyRow}>
                <View style={styles.timelineRail}>
                  <View style={[styles.timelineDot, { backgroundColor: colors.primary }]} />
                  {!isLast ? (
                    <View style={[styles.timelineLine, { backgroundColor: colors.borderStrong }]} />
                  ) : null}
                </View>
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
            <View style={styles.timelineRail}>
              <View style={[styles.timelineDot, { backgroundColor: colors.primary }]} />
            </View>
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
  highlight = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.summaryRow}>
      <Text
        style={[
          bold ? styles.boldLabel : styles.meta,
          { color: bold ? colors.text : colors.textSecondary },
        ]}>
        {label}
      </Text>
      <Text
        style={[
          bold ? styles.boldValue : styles.metaValue,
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
    paddingBottom: AppSpacing.xxl,
    gap: AppSpacing.md,
  },
  confirmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  confirmRing: {
    width: 48,
    height: 48,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCopy: { flex: 1, gap: 2 },
  confirmTitle: { ...AppTypography.h2 },
  confirmSub: { ...AppTypography.bodySmall },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  headerTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  orderNumber: { ...AppTypography.h2, flexShrink: 1 },
  orderIdText: { ...AppTypography.caption, fontWeight: '500' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
  },
  meta: { ...AppTypography.bodySmall, flexShrink: 1 },
  metaValue: { ...AppTypography.bodySmall, fontWeight: '600' },
  recipientMeta: { ...AppTypography.body, fontWeight: '700' },
  notePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
  },
  reasonBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  reasonText: { ...AppTypography.bodySmall, fontWeight: '600', flex: 1 },
  ctaGroup: { gap: AppSpacing.sm },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    marginBottom: AppSpacing.xxs,
  },
  sectionIcon: {
    width: 30,
    height: 30,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { ...AppTypography.title },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    paddingTop: AppSpacing.sm,
  },
  itemCopy: { flex: 1, gap: 2 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.xs + 2 },
  itemName: { ...AppTypography.body, fontWeight: '700', flexShrink: 1 },
  itemMeta: { ...AppTypography.caption, fontWeight: '500' },
  itemTotal: { ...AppTypography.body, fontWeight: '700' },
  divider: {
    height: 1,
    marginVertical: AppSpacing.xs,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  boldLabel: { ...AppTypography.title },
  boldValue: { ...AppTypography.h2, fontWeight: '800' },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: AppSpacing.md,
  },
  timelineRail: {
    width: 16,
    alignItems: 'center',
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
  },
  historyCopy: {
    flex: 1,
    gap: 2,
    paddingBottom: AppSpacing.md,
  },
  historyStatus: { ...AppTypography.bodySmall, fontWeight: '700' },
  historyTime: { ...AppTypography.caption, fontWeight: '500' },
  historyNote: { ...AppTypography.caption },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.xs,
  },
  feedbackTag: {
    paddingHorizontal: AppSpacing.sm + 2,
    paddingVertical: 5,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
});
