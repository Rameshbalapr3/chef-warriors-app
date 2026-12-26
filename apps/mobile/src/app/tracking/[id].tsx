import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import {
  ORDER_STATUS_META,
  buildOrderTimeline,
} from '@/features/orders/orderStatus';
import { useOrderDetailRealtime } from '@/features/orders/useOrderRealtime';
import { TrackingMap } from '@/features/tracking/TrackingMap';
import { fetchOrderDetail } from '@/services/orderService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const DRIVER_WAITING_MESSAGE =
  'Driver location is only shared while your order is out for delivery.';

export default function TrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();
  const settingsQuery = useRestaurantSettingsQuery();

  const userId = user?.id;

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
    return <RequireAuth redirectTo={id ? `/tracking/${id}` : '/(tabs)/orders'}>{null}</RequireAuth>;
  }

  if (detailQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading live tracking..." />
      </ScreenContainer>
    );
  }

  if (detailQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load live tracking right now."
          onRetry={() => void detailQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const order = detailQuery.data?.order;
  const history = detailQuery.data?.history ?? [];
  const driverLocation = detailQuery.data?.latestDriverLocation ?? null;

  if (!order || order.user_id !== user.id) {
    return (
      <ScreenContainer>
        <EmptyState
          title="Order not found"
          message="No matching order was found for your account."
          actionLabel="My Orders"
          onAction={() => router.replace('/(tabs)/orders')}
        />
      </ScreenContainer>
    );
  }

  const settings = settingsQuery.data;
  const restaurantCoords =
    settings?.latitude && settings?.longitude
      ? { latitude: settings.latitude, longitude: settings.longitude, title: settings.name }
      : null;

  const destinationCoords =
    order.address_snapshot.latitude && order.address_snapshot.longitude
      ? {
          latitude: order.address_snapshot.latitude,
          longitude: order.address_snapshot.longitude,
          title: `${order.address_snapshot.label} (${order.address_snapshot.locality || order.address_snapshot.city})`,
        }
      : null;

  const { stages, terminalEvent } = buildOrderTimeline(order, history);
  const statusMeta = ORDER_STATUS_META[order.status];
  const lastUpdatedAt = driverLocation?.recorded_at ?? order.updated_at;

  const addressParts = [
    order.address_snapshot.address_line.replace(/\n+/g, ', '),
    order.address_snapshot.locality,
    order.address_snapshot.city,
    order.address_snapshot.postal_code,
  ]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);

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
      {/* Honest Map / Live Location Banner (only real coordinates, never fake tracking) */}
      <TrackingMap
        restaurantCoords={restaurantCoords}
        destinationCoords={destinationCoords}
        driverLocation={order.status === 'out_for_delivery' ? driverLocation : null}
        statusMessage={
          order.status === 'delivered'
            ? 'Your order has been delivered.'
            : terminalEvent
              ? `Tracking stopped: ${terminalEvent.label}.`
              : DRIVER_WAITING_MESSAGE
        }
      />

      {/* Current Status Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: terminalEvent ? colors.dangerSoft : colors.surface,
            borderColor: terminalEvent ? colors.danger : colors.border,
          },
        ]}>
        <Text style={[styles.orderNum, { color: colors.textMuted }]}>{order.order_number}</Text>
        <Text
          style={[
            styles.statusHeadline,
            { color: terminalEvent ? colors.danger : colors.text },
          ]}>
          {statusMeta.label}
        </Text>
        <Text style={[styles.updatedText, { color: colors.textSecondary }]}>
          Last updated: {new Date(lastUpdatedAt).toLocaleString()}
        </Text>
        {terminalEvent?.reason ? (
          <Text style={[styles.reasonText, { color: colors.danger }]}>
            Reason: {terminalEvent.reason}
          </Text>
        ) : null}
        {!driverLocation && !terminalEvent && order.status !== 'delivered' ? (
          <View
            style={[
              styles.honestBanner,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}>
            <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
            <Text style={[styles.honestText, { color: colors.textSecondary }]}>
              {DRIVER_WAITING_MESSAGE}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Live 6-Stage Order Timeline + Cancelled / Rejected handling */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Live Order Stages</Text>
        {stages.map((stage) => (
          <View key={stage.status} style={styles.timelineRow}>
            <Ionicons
              name={
                stage.completed
                  ? 'checkmark-circle'
                  : stage.isCurrent
                    ? 'radio-button-on'
                    : 'ellipse-outline'
              }
              size={20}
              color={
                stage.completed
                  ? colors.success
                  : stage.isCurrent
                    ? colors.primary
                    : colors.textMuted
              }
            />
            <View style={styles.timelineCopy}>
              <Text
                style={[
                  styles.timelineLabel,
                  { color: stage.completed ? colors.text : colors.textMuted },
                ]}>
                {stage.label}
              </Text>
              {stage.timestamp ? (
                <Text style={[styles.timelineTime, { color: colors.textSecondary }]}>
                  {new Date(stage.timestamp).toLocaleTimeString()}
                </Text>
              ) : null}
            </View>
          </View>
        ))}

        {terminalEvent ? (
          <View style={styles.timelineRow}>
            <Ionicons name="close-circle" size={20} color={colors.danger} />
            <View style={styles.timelineCopy}>
              <Text style={[styles.timelineLabel, { color: colors.danger }]}>
                {terminalEvent.label}
              </Text>
              {terminalEvent.timestamp ? (
                <Text style={[styles.timelineTime, { color: colors.textSecondary }]}>
                  {new Date(terminalEvent.timestamp).toLocaleTimeString()}
                </Text>
              ) : null}
              {terminalEvent.reason ? (
                <Text style={[styles.timelineTime, { color: colors.danger }]}>
                  {terminalEvent.reason}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {/* Destination */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Delivering To</Text>
        <Text style={[styles.meta, { color: colors.text }]}>
          {order.address_snapshot.label} • {order.address_snapshot.recipient_name}
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {addressParts.join(', ')}
        </Text>
      </View>

      <AppButton
        title="View Order Details & Receipt"
        variant="outline"
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  orderNum: { ...AppTypography.caption, fontWeight: '700' },
  statusHeadline: { ...AppTypography.h2 },
  updatedText: { ...AppTypography.caption },
  reasonText: { ...AppTypography.bodySmall, fontWeight: '600' },
  honestBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  honestText: { ...AppTypography.bodySmall, flex: 1 },
  sectionTitle: { ...AppTypography.title },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingVertical: AppSpacing.xs,
  },
  timelineCopy: { flex: 1 },
  timelineLabel: { ...AppTypography.body, fontWeight: '600' },
  timelineTime: { ...AppTypography.caption },
  meta: { ...AppTypography.bodySmall },
});
