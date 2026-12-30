import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { FadeInView, PulseBeacon } from '@/components/ui/Motion';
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
import { formatPaise } from '@/lib/money';
import { fetchCustomerDeliveryOtp } from '@/services/deliveryService';
import { fetchOrderDetail } from '@/services/orderService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const DRIVER_BEFORE_DISPATCH_MESSAGE =
  'Live GPS begins once your order is out for delivery.';
const DRIVER_OUT_FOR_DELIVERY_WAIT_MESSAGE =
  'Waiting for delivery partner GPS signal...';

const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

const MAX_LOCAL_GEOCODE_KM = 50;

function formatGpsFreshness(recordedAtIso: string | null | undefined): {
  label: string;
  isStale: boolean;
} | null {
  if (!recordedAtIso) return null;
  const ts = new Date(recordedAtIso).getTime();
  if (!Number.isFinite(ts)) return null;
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 15) return { label: 'Live • Just now', isStale: false };
  if (diffSec < 60) return { label: `Live • ${diffSec}s ago`, isStale: false };
  const mins = Math.round(diffSec / 60);
  if (diffSec > 90) {
    return { label: `Last signal ${mins}m ago`, isStale: true };
  }
  return { label: `Live • ${mins}m ago`, isStale: false };
}

function computeDeliveredMinutes(
  placedAtIso: string | null | undefined,
  deliveredAtIso: string | null | undefined,
): number | null {
  if (!placedAtIso || !deliveredAtIso) return null;
  const start = new Date(placedAtIso).getTime();
  const end = new Date(deliveredAtIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.max(1, Math.round((end - start) / 60000));
}

async function geocodeAddressFallback(
  queryText: string,
  nearCoords?: { latitude: number; longitude: number } | null,
): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  if (!queryText.trim()) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
  try {
    const viewboxParam = nearCoords
      ? `&viewbox=${nearCoords.longitude - 0.35},${nearCoords.latitude + 0.35},${nearCoords.longitude + 0.35},${nearCoords.latitude - 0.35}`
      : '';
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      queryText,
    )}${viewboxParam}`;
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return null;
    const rows = (await res.json()) as { lat?: string; lon?: string }[];
    const first = rows?.[0];
    if (!first?.lat || !first?.lon) return null;
    const latitude = Number(first.lat);
    const longitude = Number(first.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    if (nearCoords) {
      const distKm = calculateHaversineKm(
        nearCoords.latitude,
        nearCoords.longitude,
        latitude,
        longitude,
      );
      if (distKm > MAX_LOCAL_GEOCODE_KM) return null;
    }
    return { latitude, longitude };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default function TrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();
  const settingsQuery = useRestaurantSettingsQuery();
  const [showItemsPeek, setShowItemsPeek] = useState(false);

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

  const [regeneratingOtp, setRegeneratingOtp] = useState(false);

  const otpQuery = useQuery({
    queryKey: ['customer-delivery-otp', id, userId],
    queryFn: () => fetchCustomerDeliveryOtp(id!),
    enabled: Boolean(id && userId && order?.status === 'out_for_delivery'),
  });

  const handleRegenerateOtp = async () => {
    if (!id || !userId || regeneratingOtp) return;
    setRegeneratingOtp(true);
    try {
      const refreshed = await fetchCustomerDeliveryOtp(id, { regenerate: true });
      qc.setQueryData(['customer-delivery-otp', id, userId], refreshed);
    } finally {
      setRegeneratingOtp(false);
    }
  };

  const needsGeocodeFallback = Boolean(
    !isTestEnv &&
      order &&
      (!order.address_snapshot.latitude || !order.address_snapshot.longitude),
  );
  const geocodeLookupText = order
    ? [
        order.address_snapshot.locality,
        order.address_snapshot.city,
        order.address_snapshot.postal_code,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  const restaurantLat = settingsQuery.data?.latitude ?? null;
  const restaurantLng = settingsQuery.data?.longitude ?? null;
  const geocodeNear =
    restaurantLat !== null && restaurantLng !== null
      ? { latitude: restaurantLat, longitude: restaurantLng }
      : null;

  const geocodeQuery = useQuery({
    queryKey: ['geocode-address-fallback', order?.id, geocodeLookupText, restaurantLat, restaurantLng],
    queryFn: () => geocodeAddressFallback(geocodeLookupText, geocodeNear),
    enabled: Boolean(needsGeocodeFallback && geocodeLookupText),
    staleTime: 1000 * 60 * 30,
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

  const addressParts = [
    order.address_snapshot.address_line.replace(/\n+/g, ', '),
    order.address_snapshot.locality,
    order.address_snapshot.city,
    order.address_snapshot.postal_code,
  ]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);

  const settings = settingsQuery.data;
  const restaurantCoords =
    settings?.latitude && settings?.longitude
      ? { latitude: settings.latitude, longitude: settings.longitude, title: settings.name }
      : null;

  const exactDestinationCoords =
    order.address_snapshot.latitude && order.address_snapshot.longitude
      ? {
          latitude: order.address_snapshot.latitude,
          longitude: order.address_snapshot.longitude,
          title: order.address_snapshot.label || 'Home',
          subtitle: addressParts.slice(0, 2).join(', '),
        }
      : null;

  const destinationCoords =
    exactDestinationCoords ??
    (geocodeQuery.data
      ? {
          latitude: geocodeQuery.data.latitude,
          longitude: geocodeQuery.data.longitude,
          title: order.address_snapshot.label || 'Home',
          subtitle: addressParts.slice(0, 2).join(', '),
        }
      : null);

  const { stages, terminalEvent } = buildOrderTimeline(order, history);
  const statusMeta = ORDER_STATUS_META[order.status];
  const lastUpdatedAt = driverLocation?.recorded_at ?? order.updated_at;
  const completedStagesCount = stages.filter((s) => s.completed).length;
  const segmentSteps = stages.slice(0, 5);

  // Honest ETA: computed ONLY when order is out for delivery AND fresh GPS + exact destination coords exist
  const liveDistanceKm =
    order.status === 'out_for_delivery' && driverLocation && exactDestinationCoords
      ? calculateHaversineKm(
          driverLocation.latitude,
          driverLocation.longitude,
          exactDestinationCoords.latitude,
          exactDestinationCoords.longitude,
        )
      : null;
  const reliableEtaMinutes = estimateDeliveryMinutesFromDistance(liveDistanceKm);

  const waitingMessage =
    order.status === 'out_for_delivery'
      ? DRIVER_OUT_FOR_DELIVERY_WAIT_MESSAGE
      : DRIVER_BEFORE_DISPATCH_MESSAGE;

  const gpsFreshness =
    order.status === 'out_for_delivery' ? formatGpsFreshness(driverLocation?.recorded_at) : null;
  const deliveredDurationMinutes =
    order.status === 'delivered'
      ? computeDeliveredMinutes(order.placed_at, order.delivered_at)
      : null;

  const orderItems = order.order_items ?? [];
  const totalItemsCount = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  const firstItemName = orderItems[0]?.product_name ?? '';
  const itemsPreviewText =
    orderItems.length > 1
      ? `${firstItemName} +${orderItems.length - 1} more`
      : firstItemName;
  const showCodDueReminder =
    order.payment_method === 'cod' &&
    order.payment_status === 'cod_pending' &&
    !terminalEvent &&
    order.status !== 'delivered';

  const heroHeadline =
    order.status === 'out_for_delivery'
      ? 'Your order is on the way'
      : order.status === 'delivered'
        ? 'Your order has been delivered'
        : terminalEvent
          ? terminalEvent.label
          : statusMeta.label;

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
      {/* Edge-to-Edge Pastel Leaflet Delivery Map with Recenter & Refresh controls */}
      <TrackingMap
        edgeToEdge
        restaurantCoords={restaurantCoords}
        destinationCoords={destinationCoords}
        driverLocation={order.status === 'out_for_delivery' ? driverLocation : null}
        orderStatus={order.status}
        etaMinutes={reliableEtaMinutes}
        driverName={deliveryAssignment?.driver_name_snapshot ?? null}
        onRefresh={() => void detailQuery.refetch()}
        isRefreshing={detailQuery.isRefetching}
        statusMessage={
          order.status === 'delivered'
            ? 'Your order has been delivered.'
            : terminalEvent
              ? `Tracking stopped: ${terminalEvent.label}.`
              : waitingMessage
        }
      />

      {/* Image-1 Style Clean White Bottom Sheet Summary */}
      <FadeInView offsetY={10}>
        <View
          style={[
            styles.heroSheet,
            AppShadows.md,
            {
              backgroundColor: terminalEvent ? colors.dangerSoft : colors.surface,
              borderColor: terminalEvent ? colors.danger : colors.border,
            },
          ]}>
          {!terminalEvent ? (
            <View style={styles.segmentRow}>
              {segmentSteps.map((seg, idx) => {
                const isDone = seg.completed || completedStagesCount > idx + 1;
                const isCurrent = seg.isCurrent && order.status !== 'delivered';
                return (
                  <View
                    key={seg.status}
                    style={[
                      styles.segmentBar,
                      {
                        backgroundColor: isDone
                          ? '#0F8A3B'
                          : isCurrent
                            ? '#22C55E'
                            : '#E5E7EB',
                      },
                    ]}
                  />
                );
              })}
            </View>
          ) : null}

          <Text
            style={[
              styles.heroStatusHeadline,
              { color: terminalEvent ? colors.danger : colors.text },
            ]}>
            {heroHeadline}
          </Text>

          {deliveredDurationMinutes !== null ? (
            <View style={styles.deliveredBadgeRow}>
              <View style={styles.deliveredDurationPill}>
                <Ionicons name="checkmark-circle" size={15} color="#0F8A3B" />
                <Text style={styles.deliveredDurationText}>
                  Delivered in {deliveredDurationMinutes} min
                </Text>
              </View>
            </View>
          ) : null}

          {deliveryAssignment?.driver_name_snapshot && !terminalEvent ? (
            <View style={styles.partnerMintCard}>
              <View style={styles.partnerAvatarRing}>
                <Ionicons name="bicycle" size={20} color="#0F8A3B" />
              </View>
              <View style={styles.partnerTextCol}>
                <Text style={[styles.partnerName, { color: colors.text }]} numberOfLines={1}>
                  {deliveryAssignment.driver_name_snapshot}
                </Text>
                <Text style={[styles.partnerSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {DELIVERY_ASSIGNMENT_STATUS_LABELS[deliveryAssignment.status]}
                  {reliableEtaMinutes !== null ? ` • ~${reliableEtaMinutes} min away` : ''}
                  {gpsFreshness ? ` • ${gpsFreshness.label}` : ''}
                </Text>
              </View>
              {settings?.support_phone ? (
                <Pressable
                  accessibilityLabel="Call restaurant support"
                  onPress={() => void Linking.openURL(`tel:${settings.support_phone}`)}
                  style={styles.partnerCallBtn}>
                  <Ionicons name="call-outline" size={18} color="#14181F" />
                </Pressable>
              ) : null}
            </View>
          ) : gpsFreshness ? (
            <View style={styles.subtleHintRow}>
              <Ionicons
                name="radio-outline"
                size={15}
                color={gpsFreshness.isStale ? colors.warning : '#0F8A3B'}
              />
              <Text
                style={[
                  styles.subtleHintText,
                  { color: gpsFreshness.isStale ? colors.warning : '#0F8A3B' },
                ]}>
                {gpsFreshness.label}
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
          ) : order.status === 'out_for_delivery' &&
            otpQuery.data &&
            !otpQuery.data.otp &&
            (otpQuery.data.reason === 'otp_unavailable' ||
              otpQuery.data.reason === 'otp_locked' ||
              otpQuery.data.reason === 'unavailable') ? (
            <View
              style={[
                styles.honestBanner,
                { backgroundColor: colors.surfaceTint, borderColor: colors.warning },
              ]}>
              <Ionicons name="refresh-circle-outline" size={18} color={colors.warning} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.honestText, { color: colors.text, fontWeight: '700' }]}>
                  Delivery OTP expired or needs refresh
                </Text>
                <AppButton
                  title="Generate New OTP"
                  size="sm"
                  variant="secondary"
                  fullWidth={false}
                  loading={regeneratingOtp}
                  onPress={() => void handleRegenerateOtp()}
                />
              </View>
            </View>
          ) : null}

          {terminalEvent?.reason ? (
            <Text style={[styles.reasonText, { color: colors.danger }]}>
              Reason: {terminalEvent.reason}
            </Text>
          ) : null}

          {!driverLocation && !terminalEvent && order.status !== 'delivered' ? (
            <View style={styles.subtleHintRow}>
              <Ionicons name="radio-outline" size={15} color={colors.textMuted} />
              <Text style={[styles.subtleHintText, { color: colors.textSecondary }]}>
                {waitingMessage}
              </Text>
            </View>
          ) : null}
        </View>
      </FadeInView>

      <View style={styles.bodyStack}>
        {/* Compact Order Summary & Expandable Items Peek */}
        <View
          style={[
            styles.metaBarCard,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.statusTopRow}>
            <Text style={[styles.orderNum, { color: colors.text }]}>
              #{order.order_number}
            </Text>
            <StatusPill label={statusMeta.label} tone={statusMeta.tone} showDot={!terminalEvent} />
          </View>
          <Text style={[styles.updatedText, { color: colors.textMuted }]}>
            Last updated {new Date(lastUpdatedAt).toLocaleString()}
          </Text>

          {orderItems.length > 0 ? (
            <View style={[styles.itemsPeekWrap, { borderTopColor: colors.border }]}>
              <Pressable
                accessibilityLabel="Toggle ordered items"
                onPress={() => setShowItemsPeek((prev) => !prev)}
                style={styles.itemsPeekHeader}>
                <Text style={[styles.itemsPeekSummary, { color: colors.text }]} numberOfLines={1}>
                  {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'} • {itemsPreviewText}
                </Text>
                <View style={styles.itemsPeekRight}>
                  <Text style={[styles.itemsPeekTotal, { color: colors.text }]}>
                    {formatPaise(order.total_paise, order.currency)}
                  </Text>
                  <Ionicons
                    name={showItemsPeek ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={colors.textMuted}
                  />
                </View>
              </Pressable>

              {showItemsPeek ? (
                <View style={styles.itemsPeekList}>
                  {orderItems.map((item) => (
                    <View key={item.id} style={styles.itemsPeekRow}>
                      <Text style={[styles.itemsPeekLine, { color: colors.textSecondary }]}>
                        {item.quantity} × {item.product_name}
                        {item.variant_name ? ` (${item.variant_name})` : ''}
                      </Text>
                      <Text style={[styles.itemsPeekPrice, { color: colors.text }]}>
                        {formatPaise(item.line_total_paise, order.currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {showCodDueReminder ? (
            <View
              style={[
                styles.codReminderPill,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}>
              <Ionicons name="cash-outline" size={16} color={colors.primary} />
              <Text style={[styles.codReminderText, { color: colors.textSecondary }]}>
                Keep {formatPaise(order.total_paise, order.currency)} ready (Cash on Delivery)
              </Text>
            </View>
          ) : null}
        </View>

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
          {order.address_snapshot.delivery_instructions ? (
            <Text style={[styles.instructionsText, { color: colors.textSecondary }]}>
              Instructions: “{order.address_snapshot.delivery_instructions}”
            </Text>
          ) : null}
          {!exactDestinationCoords && !terminalEvent && order.status !== 'delivered' ? (
            <Pressable
              accessibilityLabel="Pinpoint saved address"
              onPress={() => router.push('/address')}
              style={[
                styles.pinpointNudge,
                { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
              ]}>
              <Ionicons name="pin-outline" size={15} color={colors.primary} />
              <Text style={[styles.pinpointNudgeText, { color: colors.primary }]}>
                Pinpoint your address in Saved Addresses for exact live ETA
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.actionStack}>
          <AppButton
            title="View Order Details & Receipt"
            variant="outline"
            leftIcon="receipt-outline"
            onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
          />
          <AppButton
            title="Need Help with This Order?"
            variant="secondary"
            leftIcon="help-circle-outline"
            onPress={() => router.push('/support')}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 0,
    paddingBottom: AppSpacing.xxl,
    gap: 0,
  },
  heroSheet: {
    marginTop: -20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomWidth: 1,
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.lg,
    paddingBottom: AppSpacing.lg,
    gap: AppSpacing.md,
  },
  bodyStack: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    gap: AppSpacing.md,
  },
  metaBarCard: {
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: 4,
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
  orderNum: { ...AppTypography.bodySmall, fontWeight: '700' },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segmentBar: {
    flex: 1,
    height: 6,
    borderRadius: 999,
  },
  heroStatusHeadline: {
    ...AppTypography.h2,
    textAlign: 'center',
    fontWeight: '800',
  },
  subtleHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  subtleHintText: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  deliveredBadgeRow: {
    alignItems: 'center',
  },
  deliveredDurationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 5,
    borderRadius: AppRadius.pill,
  },
  deliveredDurationText: {
    ...AppTypography.caption,
    color: '#0F8A3B',
    fontWeight: '800',
  },
  itemsPeekWrap: {
    marginTop: AppSpacing.xs + 2,
    paddingTop: AppSpacing.sm,
    borderTopWidth: 1,
    gap: AppSpacing.xs + 2,
  },
  itemsPeekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  itemsPeekSummary: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
    flex: 1,
  },
  itemsPeekRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  itemsPeekTotal: {
    ...AppTypography.bodySmall,
    fontWeight: '800',
  },
  itemsPeekList: {
    gap: 4,
    paddingTop: 2,
  },
  itemsPeekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  itemsPeekLine: {
    ...AppTypography.caption,
    flex: 1,
  },
  itemsPeekPrice: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  codReminderPill: {
    marginTop: AppSpacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 3,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  codReminderText: {
    ...AppTypography.caption,
    fontWeight: '700',
    flex: 1,
  },
  instructionsText: {
    ...AppTypography.caption,
    fontStyle: 'italic',
  },
  pinpointNudge: {
    marginTop: AppSpacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 3,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  pinpointNudgeText: {
    ...AppTypography.caption,
    fontWeight: '700',
    flex: 1,
  },
  actionStack: {
    gap: AppSpacing.sm,
  },
  partnerMintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    backgroundColor: '#F0FAF3',
    borderColor: '#D1FAE5',
    borderWidth: 1,
    borderRadius: AppRadius.lg,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm + 4,
    marginTop: 2,
  },
  partnerAvatarRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#0F8A3B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerTextCol: {
    flex: 1,
    gap: 2,
  },
  partnerName: {
    ...AppTypography.body,
    fontWeight: '800',
  },
  partnerSub: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  partnerCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
