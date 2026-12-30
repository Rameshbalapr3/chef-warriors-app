import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, RefreshControl, StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import {
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  DELIVERY_STATUS_TONE,
  buildExternalMapsUrl,
  isActiveDeliveryAssignmentStatus,
} from '@/features/delivery/deliveryStatus';
import { useDeliveryStaffRealtime } from '@/features/delivery/useDeliveryRealtime';
import { triggerTapHaptic } from '@/lib/haptics';
import { formatPaise } from '@/lib/money';
import {
  fetchMyDeliveryAssignments,
  fetchMyDeliveryStaffProfile,
  performDeliveryAction,
  setDeliveryAvailability,
} from '@/services/deliveryService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const REJECT_REASON_CHIPS = [
  'Too far from my zone',
  'Bike / vehicle issue',
  'Ending shift now',
  'Phone battery low',
];

function playNewDeliveryAlertTone(): void {
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio context restrictions
  }
}

export default function DeliveryDashboardScreen() {
  const { colors } = useAppTheme();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const driverId = user?.id;

  const [togglingAvail, setTogglingAvail] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectOrderId, setRejectOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [alertMuted, setAlertMuted] = useState(false);
  const prevPendingCountRef = useRef<number | null>(null);

  const staffQuery = useQuery({
    queryKey: ['delivery-staff-profile', driverId],
    queryFn: () => fetchMyDeliveryStaffProfile(driverId!),
    enabled: Boolean(driverId),
  });

  const assignmentsQuery = useQuery({
    queryKey: ['delivery-assignments', driverId],
    queryFn: () => fetchMyDeliveryAssignments(driverId!),
    enabled: Boolean(driverId),
    refetchOnMount: 'always',
  });

  const refreshAll = useCallback(() => {
    if (!driverId) return;
    void qc.invalidateQueries({ queryKey: ['delivery-staff-profile', driverId] });
    void qc.invalidateQueries({ queryKey: ['delivery-assignments', driverId] });
  }, [driverId, qc]);

  useDeliveryStaffRealtime(driverId, refreshAll);

  const items = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const staffProfile = staffQuery.data;

  const pendingAssignments = useMemo(
    () => items.filter((item) => item.assignment.status === 'assigned'),
    [items],
  );

  useEffect(() => {
    if (
      prevPendingCountRef.current !== null &&
      pendingAssignments.length > prevPendingCountRef.current &&
      !alertMuted
    ) {
      triggerTapHaptic('medium');
      playNewDeliveryAlertTone();
    }
    prevPendingCountRef.current = pendingAssignments.length;
  }, [alertMuted, pendingAssignments.length]);

  useEffect(() => {
    if (pendingAssignments.length === 0 || alertMuted || typeof jest !== 'undefined') {
      return;
    }
    const interval = setInterval(() => {
      triggerTapHaptic('medium');
      playNewDeliveryAlertTone();
    }, 5000);
    return () => {
      clearInterval(interval);
    };
  }, [alertMuted, pendingAssignments.length]);
  const acceptedActive = useMemo(
    () =>
      items.filter(
        (item) =>
          item.assignment.status !== 'assigned' &&
          isActiveDeliveryAssignmentStatus(item.assignment.status),
      ),
    [items],
  );
  const completedCount = useMemo(
    () => items.filter((item) => item.assignment.status === 'delivered').length,
    [items],
  );
  const todayCodCollectedPaise = useMemo(() => {
    const today = new Date();
    return items.reduce((sum, { assignment, order }) => {
      if (assignment.status !== 'delivered' || order.payment_method !== 'cod') return sum;
      const deliveredIso = assignment.delivered_at ?? order.delivered_at ?? assignment.updated_at;
      if (!deliveredIso) return sum;
      const d = new Date(deliveredIso);
      const isToday =
        d.getFullYear() === today.getFullYear() &&
        d.getMonth() === today.getMonth() &&
        d.getDate() === today.getDate();
      return isToday ? sum + order.total_paise : sum;
    }, 0);
  }, [items]);

  const isOnlineOrBusy =
    staffProfile?.availability_status === 'available' ||
    staffProfile?.availability_status === 'busy';

  const handleToggleAvailability = async (nextAvailable: boolean) => {
    setTogglingAvail(true);
    setActionError(null);
    try {
      await setDeliveryAvailability(nextAvailable ? 'available' : 'offline');
      refreshAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update duty status.');
    } finally {
      setTogglingAvail(false);
    }
  };

  const handleAccept = async (orderId: string) => {
    setActionBusyId(orderId);
    setActionError(null);
    try {
      await performDeliveryAction({ action: 'accept', orderId });
      refreshAll();
      router.push({ pathname: '/delivery/[id]', params: { id: orderId } });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to accept assignment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectOrderId) return;
    setActionBusyId(rejectOrderId);
    setActionError(null);
    try {
      await performDeliveryAction({
        action: 'reject',
        orderId: rejectOrderId,
        reason: rejectReason.trim(),
      });
      setRejectOrderId(null);
      setRejectReason('');
      refreshAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reject assignment.');
    } finally {
      setActionBusyId(null);
    }
  };

  if (assignmentsQuery.isLoading && items.length === 0) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading delivery dashboard..." />
      </ScreenContainer>
    );
  }

  if (assignmentsQuery.error && items.length === 0) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load delivery assignments."
          onRetry={() => void assignmentsQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      scrollable
      contentStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={assignmentsQuery.isRefetching || staffQuery.isRefetching}
          onRefresh={refreshAll}
          tintColor={colors.primary}
        />
      }>
      {/* Header + Duty Status */}
      <FadeInView offsetY={8}>
        <View
          style={[
            styles.card,
            AppShadows.sm,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>DELIVERY PARTNER MODE</Text>
              <Text style={[styles.title, { color: colors.text }]}>
                {profile?.full_name || 'Delivery Partner'}
              </Text>
            </View>
            <StatusPill
              label={
                staffProfile?.availability_status === 'busy'
                  ? 'On Delivery'
                  : isOnlineOrBusy
                    ? 'Available'
                    : 'Offline'
              }
              tone={
                staffProfile?.availability_status === 'busy'
                  ? 'warning'
                  : isOnlineOrBusy
                    ? 'success'
                    : 'danger'
              }
              showDot
            />
          </View>

          <View style={[styles.dutyRow, { borderTopColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.metaBold, { color: colors.text }]}>
                Duty Availability
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {isOnlineOrBusy
                  ? 'Admin can assign new orders to you.'
                  : 'Go available to receive delivery assignments.'}
              </Text>
            </View>
            <Switch
              value={isOnlineOrBusy}
              disabled={togglingAvail || staffProfile?.availability_status === 'busy'}
              onValueChange={(val) => void handleToggleAvailability(val)}
              trackColor={{ false: colors.borderStrong, true: colors.successSoft }}
              thumbColor={isOnlineOrBusy ? colors.success : colors.textMuted}
            />
          </View>
        </View>
      </FadeInView>

      {/* Summary Stats */}
      <View style={styles.statsRow}>
        <View
          style={[
            styles.statBox,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Text style={[styles.statNum, { color: colors.primary }]}>
            {pendingAssignments.length + acceptedActive.length}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Active Queue</Text>
        </View>
        <View
          style={[
            styles.statBox,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Text style={[styles.statNum, { color: colors.success }]}>{completedCount}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Completed</Text>
        </View>
        <View
          style={[
            styles.statBox,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Text style={[styles.statNum, { color: colors.text }]}>
            {formatPaise(todayCodCollectedPaise)}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>COD Cash to Submit</Text>
        </View>
      </View>

      {actionError ? (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.meta, { color: colors.danger, fontWeight: '700' }]}>
            {actionError}
          </Text>
        </View>
      ) : null}

      {/* New Assigned Orders awaiting Accept/Reject */}
      {pendingAssignments.length > 0 ? (
        <View style={styles.section}>
          <View
            style={[
              styles.alertBanner,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}>
            <Ionicons name="notifications" size={18} color={colors.primary} />
            <Text style={[styles.metaBold, { color: colors.primary, flex: 1 }]}>
              New Delivery Assigned — Tap Accept to start!
            </Text>
            <Pressable
              onPress={() => setAlertMuted((m) => !m)}
              accessibilityRole="button"
              accessibilityLabel={alertMuted ? 'Unmute alert' : 'Mute alert'}
              style={[
                styles.reasonChip,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.chipText, { color: colors.textSecondary }]}>
                {alertMuted ? 'Muted' : 'Mute'}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            New Delivery Assignment ({pendingAssignments.length})
          </Text>
          {pendingAssignments.map(({ assignment, order }) => (
            <View
              key={assignment.id}
              style={[
                styles.card,
                AppShadows.md,
                { backgroundColor: colors.surface, borderColor: colors.primary },
              ]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.orderNum, { color: colors.text }]}>{order.order_number}</Text>
                <StatusPill label="Action Required" tone="warning" showDot />
              </View>
              <Text style={[styles.metaBold, { color: colors.text }]}>
                Drop: {order.address_snapshot.locality}, {order.address_snapshot.city}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {order.address_snapshot.address_line.replace(/\n+/g, ', ')}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {order.payment_method === 'cod'
                  ? `Collect Cash: ${formatPaise(order.total_paise)}`
                  : `Prepaid Order (${formatPaise(order.total_paise)})`}
                {assignment.estimated_distance_km !== null
                  ? ` • ${assignment.estimated_distance_km} km`
                  : ''}
              </Text>

              <View style={styles.btnRow}>
                <AppButton
                  title="Reject"
                  variant="danger"
                  size="sm"
                  style={{ flex: 1 }}
                  disabled={actionBusyId === order.id}
                  onPress={() => {
                    setActionError(null);
                    setRejectReason('');
                    setRejectOrderId(order.id);
                  }}
                />
                <AppButton
                  title="Accept"
                  size="sm"
                  style={{ flex: 1 }}
                  loading={actionBusyId === order.id}
                  disabled={actionBusyId === order.id}
                  onPress={() => void handleAccept(order.id)}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* Accepted In-Progress Deliveries */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          In-Progress Deliveries ({acceptedActive.length})
        </Text>
        {acceptedActive.length === 0 && pendingAssignments.length === 0 ? (
          <EmptyState
            icon="bicycle-outline"
            title="No active deliveries"
            message={
              isOnlineOrBusy
                ? 'Stay available — new assignments will appear here automatically.'
                : 'Turn on Duty Availability above to start receiving delivery assignments.'
            }
          />
        ) : (
          acceptedActive.map(({ assignment, order }) => {
            const addrText = [
              order.address_snapshot.address_line?.replace(/\n+/g, ', '),
              order.address_snapshot.locality,
              order.address_snapshot.city,
              order.address_snapshot.postal_code,
            ]
              .filter(Boolean)
              .join(', ');
            const mapsUrl = buildExternalMapsUrl({
              latitude: order.address_snapshot.latitude,
              longitude: order.address_snapshot.longitude,
              addressText: addrText,
            });
            const customerPhone = order.address_snapshot.phone || order.customer_phone;
            return (
              <View
                key={assignment.id}
                style={[
                  styles.card,
                  AppShadows.md,
                  { backgroundColor: colors.surface, borderColor: colors.primary },
                ]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.orderNum, { color: colors.text }]}>{order.order_number}</Text>
                  <StatusPill
                    label={DELIVERY_ASSIGNMENT_STATUS_LABELS[assignment.status]}
                    tone={DELIVERY_STATUS_TONE[assignment.status]}
                    showDot
                  />
                </View>
                <Text style={[styles.metaBold, { color: colors.text }]}>
                  {order.address_snapshot.recipient_name || order.customer_name} •{' '}
                  {order.payment_method === 'cod'
                    ? `Collect Cash: ${formatPaise(order.total_paise)}`
                    : 'Prepaid Order'}
                </Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
                  {addrText}
                </Text>
                <View style={styles.btnRow}>
                  {customerPhone ? (
                    <AppButton
                      title="Call"
                      size="sm"
                      variant="outline"
                      leftIcon="call-outline"
                      style={{ flex: 1 }}
                      onPress={() => void Linking.openURL(`tel:${customerPhone}`)}
                    />
                  ) : null}
                  {mapsUrl ? (
                    <AppButton
                      title="Directions"
                      size="sm"
                      variant="outline"
                      leftIcon="navigate-outline"
                      style={{ flex: 1 }}
                      onPress={() => void Linking.openURL(mapsUrl)}
                    />
                  ) : null}
                </View>
                <AppButton
                  title="Open Delivery Workflow"
                  size="sm"
                  leftIcon="arrow-forward"
                  onPress={() =>
                    router.push({ pathname: '/delivery/[id]', params: { id: order.id } })
                  }
                />
              </View>
            );
          })
        )}
      </View>

      {/* Reject Reason Modal */}
      <Modal
        visible={rejectOrderId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectOrderId(null)}>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.orderNum, { color: colors.text }]}>Reject Delivery</Text>
              <Ionicons
                name="close"
                size={20}
                color={colors.textMuted}
                onPress={() => setRejectOrderId(null)}
              />
            </View>
            <View style={styles.chipWrap}>
              {REJECT_REASON_CHIPS.map((chip) => (
                <Pressable
                  key={chip}
                  onPress={() => setRejectReason(chip)}
                  style={[
                    styles.reasonChip,
                    {
                      backgroundColor:
                        rejectReason === chip ? colors.primarySoft : colors.surfaceTint,
                      borderColor: rejectReason === chip ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: rejectReason === chip ? colors.primary : colors.textSecondary },
                    ]}>
                    {chip}
                  </Text>
                </Pressable>
              ))}
            </View>
            <AppInput
              label="Rejection Reason (Required)"
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="e.g., Too far from current zone"
              multiline
            />
            <View style={styles.btnRow}>
              <AppButton
                title="Back"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setRejectOrderId(null)}
              />
              <AppButton
                title="Confirm Reject"
                variant="danger"
                style={{ flex: 1 }}
                disabled={rejectReason.trim().length < 3 || actionBusyId !== null}
                onPress={() => void handleConfirmReject()}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: AppSpacing.lg,
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.xxxl,
  },
  card: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.lg,
    gap: AppSpacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  title: {
    ...AppTypography.h2,
    fontWeight: '800',
    marginTop: 2,
  },
  dutyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingTop: AppSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statsRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  statBox: {
    flex: 1,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.md,
    alignItems: 'center',
    gap: 2,
  },
  statNum: {
    ...AppTypography.h1,
    fontWeight: '800',
  },
  statLabel: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  section: {
    gap: AppSpacing.sm,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    borderWidth: 1,
    borderRadius: AppRadius.lg,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.xs,
  },
  reasonChip: {
    borderWidth: 1,
    borderRadius: AppRadius.pill,
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 6,
  },
  chipText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  sectionTitle: {
    ...AppTypography.h3,
    fontWeight: '800',
  },
  orderNum: {
    ...AppTypography.title,
    fontWeight: '800',
  },
  metaBold: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  meta: {
    ...AppTypography.bodySmall,
    lineHeight: 20,
  },
  btnRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 14, 11, 0.52)',
    justifyContent: 'center',
    padding: AppSpacing.lg,
  },
  modalCard: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.xl,
    gap: AppSpacing.md,
  },
});
