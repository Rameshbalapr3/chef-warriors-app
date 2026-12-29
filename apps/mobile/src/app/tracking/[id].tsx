import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AnimatedProgressBar, FadeInView, PulseBeacon } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import {
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  calculateHaversineKm,
  estimateDeliveryMinutesFromDistance,
} from '@/features/delivery/deliveryStatus';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import {
  ORDER_STATUS_META,
  buildOrderTimeline,
} from '@/features/orders/orderStatus';
import { useOrderDetailRealtime } from '@/features/orders/useOrderRealtime';
import { TrackingMap } from '@/features/tracking/TrackingMap';
import { fetchCustomerDeliveryOtp } from '@/services/deliveryService';
import { fetchOrderDetail } from '@/services/orderService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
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
    void qc.invalidateQueries({ queryKey: ['customer-delivery-otp', id, userId] });
  }, [id, qc, userId]);

  useOrderDetailRealtime(id, userId, handleRealtimeRefresh);

  const order = detailQuery.data?.order;
  const history = detailQuery.data?.history ?? [];
  const driverLocation = detailQuery.data?.latestDriverLocation ?? null;
  const deliveryAssignment = detailQuery.data?.deliveryAssignment ?? null;

  const otpQuery = useQuery({
    queryKey: ['customer-delivery-otp', id, userId],
    queryFn: () => fetchCustomerDeliveryOtp(id!),
    enabled: Boolean(id && userId && order?.status === 'out_for_delivery'),
  });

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
  const completedStagesCount = stages.filter((s) => s.completed).length;
  const trackingProgressPercent =
    stages.length > 0 ? Math.round((completedStagesCount / stages.length) * 100) : 0;

  // Honest ETA: computed ONLY when order is out for delivery AND fresh GPS + destination coords exist
  const liveDistanceKm =
    order.status === 'out_for_delivery' && driverLocation && destinationCoords
      ? calculateHaversineKm(
          driverLocation.latitude,
          driverLocation.longitude,
          destinationCoords.latitude,
          destinationCoords.longitude,
        )
      : null;
  const reliableEtaMinutes = estimateDeliveryMinutesFromDistance(liveDistanceKm);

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
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={detailQuery.isRefetching}
          onRefresh={() => void detailQuery.refetch()}
          tintColor={colors.primary}
        />
      }>
      {/* Honest Map / Live Location Banner */}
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
      <FadeInView offsetY={10}>
        <View
          style={[
            styles.card,
            AppShadows.sm,
            {
              backgroundColor: terminalEvent ? colors.dangerSoft : colors.surface,
              borderColor: terminalEvent ? colors.danger : colors.border,
            },
          ]}>
          <View style={styles.statusTopRow}>
            <Text style={[styles.orderNum, { color: colors.textMuted }]}>{order.order_number}</Text>
            <StatusPill label={statusMeta.label} tone={statusMeta.tone} showDot={!terminalEvent} />
          </View>
          <Text
            style={[
              styles.statusHeadline,
              { color: terminalEvent ? colors.danger : colors.text },
            ]}>
            {statusMeta.label}
          </Text>
          {!terminalEvent ? (
            <AnimatedProgressBar
              progressPercent={trackingProgressPercent}
              trackColor={colors.surfaceMuted}
              fillColor={order.status === 'delivered' ? colors.success : colors.primary}
              height={6}
            />
          ) : null}
          <Text style={[styles.updatedText, { color: colors.textSecondary }]}>
            Last updated: {new Date(lastUpdatedAt).toLocaleString()}
          </Text>
          {reliableEtaMinutes !== null ? (
            <Text style={[styles.updatedText, { color: colors.success, fontWeight: '700' }]}>
              Estimated arrival: ~{reliableEtaMinutes} mins ({liveDistanceKm} km away)
            </Text>
          ) : null}
          {deliveryAssignment?.driver_name_snapshot && !terminalEvent ? (
            <View
              style={[
                styles.honestBanner,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}>
              <Ionicons name="bicycle-outline" size={18} color={colors.primary} />
              <Text style={[styles.honestText, { color: colors.text }]}>
                Partner: {deliveryAssignment.driver_name_snapshot} •{' '}
                {DELIVERY_ASSIGNMENT_STATUS_LABELS[deliveryAssignment.status]}
              </Text>
            </View>
          ) : null}
          {order.status === 'out_for_delivery' && otpQuery.data?.available && otpQuery.data.otp ? (
            <View
              style={[
                styles.honestBanner,
                { backgroundColor: colors.primarySoft, borderColor: colors.primary },
              ]}>
              <Ionicons name="key-outline" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.honestText, { color: colors.text, fontWeight: '800' }]}>
                  Delivery OTP: {otpQuery.data.otp}
                </Text>
                <Text style={[styles.updatedText, { color: colors.textSecondary }]}>
                  Share this OTP with your delivery partner at handover.
                </Text>
              </View>
            </View>
          ) : null}
          {terminalEvent?.reason ? (
            <Text style={[styles.reasonText, { color: colors.danger }]}>
              Reason: {terminalEvent.reason}
            </Text>
          ) : null}
          {!driverLocation && !terminalEvent && order.status !== 'delivered' ? (
            <View
              style={[
                styles.honestBanner,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}>
              <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
              <Text style={[styles.honestText, { color: colors.textSecondary }]}>
                {DRIVER_WAITING_MESSAGE}
              </Text>
            </View>
          ) : null}
        </View>
      </FadeInView>

      {/* Live 6-Stage Order Timeline */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Live Order Stages</Text>
        <View style={styles.timelineStack}>
          {stages.map((stage, idx) => {
            const isLast = idx === stages.length - 1 && !terminalEvent;
            const nodeColor = stage.completed
              ? colors.success
              : stage.isCurrent
                ? colors.primary
                : colors.borderStrong;
            const lineColor = stage.completed ? colors.success : colors.border;

            return (
              <View key={stage.status} style={styles.timelineRow}>
                <View style={styles.timelineRail}>
                  <View
                    style={[
                      styles.timelineNode,
                      {
                        backgroundColor: stage.completed
                          ? colors.successSoft
                          : stage.isCurrent
                            ? colors.primarySoft
                            : colors.surfaceMuted,
                        borderColor: nodeColor,
                      },
                    ]}>
                    {stage.completed ? (
                      <Ionicons name="checkmark" size={14} color={nodeColor} />
                    ) : stage.isCurrent ? (
                      <PulseBeacon color={nodeColor} size={8} />
                    ) : (
                      <Ionicons name="ellipse-outline" size={10} color={nodeColor} />
                    )}
                  </View>
                  {!isLast ? (
                    <View style={[styles.timelineConnector, { backgroundColor: lineColor }]} />
                  ) : null}
                </View>

                <View style={styles.timelineCopy}>
                  <Text
                    style={[
                      styles.timelineLabel,
                      { color: stage.completed || stage.isCurrent ? colors.text : colors.textMuted },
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
            );
          })}

          {terminalEvent ? (
            <View style={styles.timelineRow}>
              <View style={styles.timelineRail}>
                <View
                  style={[
                    styles.timelineNode,
                    { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                  ]}>
                  <Ionicons name="close" size={14} color={colors.danger} />
                </View>
              </View>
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
      </View>

      {/* Destination */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.destHeader}>
          <View style={[styles.destIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="location" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Delivering To</Text>
        </View>
        <Text style={[styles.destRecipient, { color: colors.text }]}>
          {order.address_snapshot.label} • {order.address_snapshot.recipient_name}
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {addressParts.join(', ')}
        </Text>
      </View>

      <AppButton
        title="View Order Details & Receipt"
        variant="outline"
        leftIcon="receipt-outline"
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xxl,
    gap: AppSpacing.md,
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  orderNum: { ...AppTypography.caption, fontWeight: '700' },
  statusHeadline: { ...AppTypography.h1 },
  updatedText: { ...AppTypography.caption, fontWeight: '500' },
  reasonText: { ...AppTypography.bodySmall, fontWeight: '600' },
  honestBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    marginTop: 2,
  },
  honestText: { ...AppTypography.bodySmall, flex: 1 },
  sectionTitle: { ...AppTypography.h3 },
  timelineStack: {
    marginTop: AppSpacing.xs,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: AppSpacing.md,
  },
  timelineRail: {
    width: 26,
    alignItems: 'center',
  },
  timelineNode: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineConnector: {
    width: 2,
    flex: 1,
    minHeight: 16,
    marginVertical: 2,
  },
  timelineCopy: {
    flex: 1,
    paddingBottom: AppSpacing.md,
    gap: 2,
    justifyContent: 'center',
  },
  timelineLabel: { ...AppTypography.body, fontWeight: '700' },
  timelineTime: { ...AppTypography.caption, fontWeight: '500' },
  destHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  destIcon: {
    width: 30,
    height: 30,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destRecipient: { ...AppTypography.body, fontWeight: '700' },
  meta: { ...AppTypography.bodySmall },
});
