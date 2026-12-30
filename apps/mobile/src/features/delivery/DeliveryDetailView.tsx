import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { AnimatedProgressBar, FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';
import { SwipeToConfirm } from '@/components/ui/SwipeToConfirm';
import {
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  DELIVERY_STATUS_TONE,
  DELIVERY_STEPPER_STAGES,
  buildExternalMapsUrl,
  calculateHaversineKm,
  getNextDeliveryStaffAction,
  isActiveDeliveryAssignmentStatus,
  isValidCoordinatePair,
} from '@/features/delivery/deliveryStatus';
import { useDeliveryDetailTracker } from '@/features/delivery/DeliveryTrackerContext';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { ORDER_STATUS_META } from '@/features/orders/orderStatus';
import { formatPaise } from '@/lib/money';
import { performDeliveryAction, resendDeliveryOtpForOrder } from '@/services/deliveryService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DeliveryAssignment, DeliveryStatusHistory, Order } from '@/types/database';

interface DeliveryDetailViewProps {
  assignment: DeliveryAssignment;
  order: Order;
  statusHistory: DeliveryStatusHistory[];
  refreshing: boolean;
  onRefresh: () => void;
}

export function DeliveryDetailView({
  assignment,
  order,
  statusHistory,
  refreshing,
  onRefresh,
}: DeliveryDetailViewProps) {
  const { colors } = useAppTheme();
  const settingsQuery = useRestaurantSettingsQuery();
  const settings = settingsQuery.data;

  const isActive = isActiveDeliveryAssignmentStatus(assignment.status);
  const tracker = useDeliveryDetailTracker({
    orderId: isActive ? order.id : null,
    assignmentStatus: assignment.status,
    enabled: isActive,
  });

  const [submitting, setSubmitting] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendSuccessMsg, setResendSuccessMsg] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [reasonModalMode, setReasonModalMode] = useState<'reject' | 'failed' | null>(null);
  const [reasonText, setReasonText] = useState('');

  const nextAction = getNextDeliveryStaffAction(assignment.status, order.status);
  const tone = DELIVERY_STATUS_TONE[assignment.status];
  const currentStageIndex = DELIVERY_STEPPER_STAGES.findIndex(
    (s) => s.status === assignment.status,
  );
  const progressPercent =
    currentStageIndex >= 0
      ? Math.round(((currentStageIndex + 1) / DELIVERY_STEPPER_STAGES.length) * 100)
      : 0;

  const customerAddressParts = [
    order.address_snapshot.address_line.replace(/\n+/g, ', '),
    order.address_snapshot.landmark ? `Near ${order.address_snapshot.landmark}` : '',
    order.address_snapshot.locality,
    order.address_snapshot.city,
    order.address_snapshot.postal_code,
  ]
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean);
  const customerAddressText = customerAddressParts.join(', ');

  const restaurantAddressText = settings
    ? [settings.address_line, settings.locality, settings.city, settings.postal_code]
        .filter(Boolean)
        .join(', ')
    : 'Chef Warriors Kitchen';

  const restaurantMapsUrl = buildExternalMapsUrl({
    latitude: settings?.latitude,
    longitude: settings?.longitude,
    addressText: restaurantAddressText,
  });
  const customerMapsUrl = buildExternalMapsUrl({
    latitude: order.address_snapshot.latitude,
    longitude: order.address_snapshot.longitude,
    addressText: customerAddressText,
  });

  const runActionSequence = async (
    actions: Array<Parameters<typeof performDeliveryAction>[0]['action']>,
    extra?: { reason?: string; otp?: string; note?: string },
  ) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      for (const actionName of actions) {
        const isFinal = actionName === actions[actions.length - 1];
        await performDeliveryAction({
          action: actionName,
          orderId: order.id,
          reason: isFinal ? extra?.reason ?? null : null,
          note: isFinal ? extra?.note ?? null : null,
          otp: actionName === 'complete_with_otp' ? extra?.otp ?? null : null,
        });
      }
      setOtpModalOpen(false);
      setOtpInput('');
      setProofNote('');
      setReasonModalMode(null);
      setReasonText('');
      onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update delivery.');
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = (
    actionName: Parameters<typeof performDeliveryAction>[0]['action'],
    extra?: { reason?: string; otp?: string; note?: string },
  ) => runActionSequence([actionName], extra);

  // Streamline multi-step taps while preserving backend sequential state order
  const quickPrimaryStep: {
    label: string;
    actions: Array<Parameters<typeof performDeliveryAction>[0]['action']>;
    requiresOtp?: boolean;
    blockedReason?: string;
  } | null = (() => {
    if (!nextAction) return null;
    if (assignment.status === 'accepted' && order.status === 'ready_for_pickup') {
      return {
        label: 'Confirm Pickup & Start Delivery',
        actions: ['reached_restaurant', 'picked_up', 'out_for_delivery'],
      };
    }
    if (assignment.status === 'reached_restaurant') {
      return {
        label: 'Confirm Pickup & Start Delivery',
        actions: ['picked_up', 'out_for_delivery'],
        blockedReason: nextAction.blockedReason,
      };
    }
    if (assignment.status === 'out_for_delivery') {
      return {
        label: 'Verify OTP & Mark Delivered',
        actions: ['reached_customer', 'complete_with_otp'],
        requiresOtp: true,
      };
    }
    return {
      label: nextAction.label,
      actions: [nextAction.action],
      requiresOtp: nextAction.requiresOtp,
      blockedReason: nextAction.blockedReason,
    };
  })();

  const isPickedUpOrLater =
    assignment.status === 'picked_up' ||
    assignment.status === 'out_for_delivery' ||
    assignment.status === 'reached_customer' ||
    assignment.status === 'delivered';

  const ISSUE_REASON_CHIPS = [
    'Customer not reachable',
    'Wrong or incomplete address',
    'Customer refused order',
    'Bike / vehicle issue',
  ];

  const pickupCard = (
    <View
      style={[
        styles.card,
        AppShadows.xs,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Pickup — Restaurant</Text>
      <Text style={[styles.metaBold, { color: colors.text }]}>
        {settings?.name ?? 'Chef Warriors Kitchen'}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{restaurantAddressText}</Text>
      <View style={styles.quickBtnRow}>
        {restaurantMapsUrl ? (
          <AppButton
            title="Kitchen Map"
            size="sm"
            variant="outline"
            leftIcon="map-outline"
            style={{ flex: 1 }}
            onPress={() => void Linking.openURL(restaurantMapsUrl)}
          />
        ) : null}
        {settings?.support_phone ? (
          <AppButton
            title="Call Kitchen"
            size="sm"
            variant="outline"
            leftIcon="call-outline"
            style={{ flex: 1 }}
            onPress={() => void Linking.openURL(`tel:${settings.support_phone}`)}
          />
        ) : null}
      </View>
    </View>
  );

  const customerCard = (
    <View
      style={[
        styles.card,
        AppShadows.xs,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Drop-off — Customer</Text>
      <Text style={[styles.metaBold, { color: colors.text }]}>
        {order.address_snapshot.recipient_name || order.customer_name}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{customerAddressText}</Text>
      {order.address_snapshot.delivery_instructions ? (
        <Text style={[styles.meta, { color: colors.primary }]}>
          Instructions: {order.address_snapshot.delivery_instructions}
        </Text>
      ) : null}
      {assignment.notes ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Dispatch Note: {assignment.notes}
        </Text>
      ) : null}
      <View style={styles.quickBtnRow}>
        <AppButton
          title="Call Customer"
          size="sm"
          variant="outline"
          leftIcon="call-outline"
          style={{ flex: 1 }}
          onPress={() =>
            void Linking.openURL(
              `tel:${order.address_snapshot.phone || order.customer_phone}`,
            )
          }
        />
        {customerMapsUrl ? (
          <AppButton
            title="Directions"
            size="sm"
            variant="outline"
            leftIcon="navigate-outline"
            style={{ flex: 1 }}
            onPress={() => void Linking.openURL(customerMapsUrl)}
          />
        ) : null}
      </View>
    </View>
  );

  const destLat = order.address_snapshot.latitude;
  const destLng = order.address_snapshot.longitude;
  const customerDistanceKm =
    tracker.lastCoords &&
    typeof destLat === 'number' &&
    typeof destLng === 'number' &&
    isValidCoordinatePair(destLat, destLng)
      ? calculateHaversineKm(
          tracker.lastCoords.latitude,
          tracker.lastCoords.longitude,
          destLat,
          destLng,
        )
      : null;

  const isNearCustomer =
    isActive &&
    (assignment.status === 'out_for_delivery' || assignment.status === 'reached_customer') &&
    customerDistanceKm !== null &&
    customerDistanceKm <= 0.15;

  const handleResendOtp = async () => {
    if (resendingOtp) return;
    setResendingOtp(true);
    setErrorMessage(null);
    setResendSuccessMsg(null);
    try {
      const result = await resendDeliveryOtpForOrder(order.id);
      setResendSuccessMsg(
        result.message || 'New Delivery OTP sent to customer Order Tracking screen.',
      );
      onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to resend OTP right now.');
    } finally {
      setResendingOtp(false);
    }
  };

  const useSwipeForPickup =
    Boolean(quickPrimaryStep) &&
    !quickPrimaryStep?.blockedReason &&
    !quickPrimaryStep?.requiresOtp &&
    (assignment.status === 'accepted' || assignment.status === 'reached_restaurant') &&
    order.status === 'ready_for_pickup';

  const stickyFooter = quickPrimaryStep ? (
    <View
      style={[
        styles.stickyFooter,
        AppShadows.floating,
        { backgroundColor: colors.surface, borderTopColor: colors.border },
      ]}>
      {quickPrimaryStep.blockedReason ? (
        <View
          style={[
            styles.codBanner,
            { backgroundColor: colors.surfaceTint, borderColor: colors.border },
          ]}>
          <Ionicons name="time-outline" size={18} color={colors.warning} />
          <Text style={[styles.meta, { color: colors.textSecondary, flex: 1 }]}>
            {quickPrimaryStep.blockedReason}
          </Text>
        </View>
      ) : null}
      {useSwipeForPickup ? (
        <SwipeToConfirm
          title={`Slide to ${quickPrimaryStep.label} →`}
          disabled={submitting}
          loading={submitting}
          onConfirm={() => void runActionSequence(quickPrimaryStep.actions)}
        />
      ) : (
        <AppButton
          title={quickPrimaryStep.label}
          disabled={submitting || Boolean(quickPrimaryStep.blockedReason)}
          loading={submitting}
          onPress={() => {
            if (quickPrimaryStep.requiresOtp) {
              setErrorMessage(null);
              setResendSuccessMsg(null);
              setOtpModalOpen(true);
            } else {
              void runActionSequence(quickPrimaryStep.actions);
            }
          }}
        />
      )}
    </View>
  ) : undefined;

  return (
    <ScreenContainer
      scrollable
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      stickyFooter={stickyFooter}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }>
      {/* Header & Progress */}
      <FadeInView offsetY={8}>
        <View
          style={[
            styles.card,
            AppShadows.sm,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.orderNum, { color: colors.text }]}>{order.order_number}</Text>
              <Text style={[styles.kitchenMeta, { color: colors.textSecondary }]}>
                Kitchen: {ORDER_STATUS_META[order.status].label}
              </Text>
            </View>
            <StatusPill
              label={DELIVERY_ASSIGNMENT_STATUS_LABELS[assignment.status]}
              tone={tone}
              showDot={isActive}
            />
          </View>

          {currentStageIndex >= 0 ? (
            <AnimatedProgressBar
              progressPercent={progressPercent}
              trackColor={colors.surfaceMuted}
              fillColor={assignment.status === 'delivered' ? colors.success : colors.primary}
              height={6}
            />
          ) : null}

          {assignment.estimated_distance_km !== null ? (
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Est. distance: {assignment.estimated_distance_km} km
              {assignment.estimated_eta_minutes ? ` • ~${assignment.estimated_eta_minutes} mins` : ''}
            </Text>
          ) : null}

          {order.payment_method === 'cod' && order.payment_status === 'cod_pending' ? (
            <View
              style={[
                styles.codBanner,
                { backgroundColor: colors.warningSoft, borderColor: colors.warning },
              ]}>
              <Ionicons name="cash-outline" size={18} color={colors.warning} />
              <Text style={[styles.codText, { color: colors.text }]}>
                Cash on Delivery: Collect {formatPaise(order.total_paise)} at handover
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.codBanner,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
              <Text style={[styles.codText, { color: colors.text }]}>
                {order.payment_status === 'cod_collected'
                  ? `Cash Collected (${formatPaise(order.total_paise)})`
                  : `Prepaid (${formatPaise(order.total_paise)})`}
              </Text>
            </View>
          )}

          {isNearCustomer ? (
            <View
              style={[
                styles.codBanner,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Ionicons name="location" size={18} color={colors.success} />
              <Text style={[styles.codText, { color: colors.text }]}>
                Arriving at customer drop-off! Ready for OTP handover.
              </Text>
            </View>
          ) : null}
        </View>
      </FadeInView>

      {/* GPS Live Tracking Banner */}
      {isActive ? (
        <View
          style={[
            styles.card,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.topRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Ionicons
                name={tracker.isTracking ? 'navigate' : 'location-outline'}
                size={18}
                color={tracker.isTracking ? colors.success : colors.warning}
              />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Live GPS Sharing
              </Text>
            </View>
            <StatusPill
              label={
                tracker.isTracking
                  ? 'Active'
                  : tracker.permissionStatus === 'denied'
                    ? 'Permission Denied'
                    : !tracker.gpsServicesEnabled
                      ? 'GPS Off'
                      : 'Paused'
              }
              tone={tracker.isTracking ? 'success' : 'warning'}
              showDot={tracker.isTracking}
            />
          </View>

          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {tracker.isTracking
              ? `Keep app open during delivery for live tracking.${
                  tracker.lastSyncedAt
                    ? ` Last ping: ${new Date(tracker.lastSyncedAt).toLocaleTimeString()}`
                    : ''
                }`
              : tracker.errorMessage ||
                'Grant foreground location permission to broadcast route updates.'}
          </Text>

          {tracker.queuedCount > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.meta, { color: colors.warning }]}>
                {tracker.queuedCount} location ping(s) queued offline
              </Text>
              <AppButton
                title="Sync Now"
                size="sm"
                variant="outline"
                onPress={() => void tracker.flushQueuedLocations()}
              />
            </View>
          ) : null}

          {!tracker.isTracking && tracker.permissionStatus !== 'unsupported' ? (
            <AppButton
              title="Enable Location Sharing"
              size="sm"
              variant="outline"
              leftIcon="locate-outline"
              onPress={() => void tracker.requestPermission()}
            />
          ) : null}
        </View>
      ) : null}

      {errorMessage ? (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.meta, { color: colors.danger, fontWeight: '700' }]}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {isPickedUpOrLater ? (
        <>
          {customerCard}
          {pickupCard}
        </>
      ) : (
        <>
          {pickupCard}
          {customerCard}
        </>
      )}

      {/* Ordered Items */}
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Order Items ({(order.order_items ?? []).length})
        </Text>
        {(order.order_items ?? []).map((item) => (
          <View key={item.id} style={styles.itemRow}>
            <Text style={[styles.metaBold, { color: colors.text, flex: 1 }]}>
              {item.quantity} × {item.product_name}
              {item.variant_name ? ` (${item.variant_name})` : ''}
            </Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {formatPaise(item.line_total_paise)}
            </Text>
          </View>
        ))}
      </View>

      {/* Delivery Status Audit */}
      {statusHistory.length > 0 ? (
        <View
          style={[
            styles.card,
            AppShadows.xs,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Delivery Timeline</Text>
          {statusHistory.map((h) => (
            <View key={h.id} style={styles.historyRow}>
              <Text style={[styles.metaBold, { color: colors.text }]}>
                {DELIVERY_ASSIGNMENT_STATUS_LABELS[h.new_status as keyof typeof DELIVERY_ASSIGNMENT_STATUS_LABELS] ?? h.new_status}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {new Date(h.created_at).toLocaleString()}
                {h.note ? ` • ${h.note}` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Subtle Secondary Issue Action safely away from primary CTA */}
      {isActive ? (
        <View style={styles.secondaryRow}>
          {assignment.status === 'assigned' ? (
            <AppButton
              title="Reject Assignment"
              variant="outline"
              size="sm"
              style={{ flex: 1 }}
              disabled={submitting}
              onPress={() => {
                setErrorMessage(null);
                setReasonText('');
                setReasonModalMode('reject');
              }}
            />
          ) : (
            <AppButton
              title="Report Delivery Issue"
              variant="outline"
              size="sm"
              style={{ flex: 1 }}
              disabled={submitting}
              onPress={() => {
                setErrorMessage(null);
                setReasonText('');
                setReasonModalMode('failed');
              }}
            />
          )}
        </View>
      ) : null}

      {/* Verify OTP Modal */}
      <Modal
        visible={otpModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOtpModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.topRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Enter Customer Delivery OTP
              </Text>
              <Pressable onPress={() => setOtpModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Ask the customer for the 6-digit Delivery OTP shown in their order tracking screen or notification.
            </Text>
            <AppInput
              label="Delivery OTP"
              value={otpInput}
              onChangeText={(txt) => setOtpInput(txt.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              placeholder="Enter 6-digit OTP"
              maxLength={6}
            />
            <AppInput
              label="Handover Note (Optional)"
              value={proofNote}
              onChangeText={setProofNote}
              placeholder="e.g., Handed directly to customer"
            />
            {resendSuccessMsg ? (
              <Text style={[styles.meta, { color: colors.success, fontWeight: '700' }]}>
                {resendSuccessMsg}
              </Text>
            ) : null}
            {errorMessage ? (
              <View style={{ gap: 4 }}>
                <Text style={[styles.meta, { color: colors.danger, fontWeight: '700' }]}>
                  {errorMessage}
                </Text>
                {/expired|locked|unavailable|attempt/i.test(errorMessage) ? (
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>
                    Tap &ldquo;Resend New OTP&rdquo; below to refresh it on the customer&apos;s screen.
                  </Text>
                ) : null}
              </View>
            ) : null}
            <AppButton
              title="Resend New OTP to Customer"
              variant="secondary"
              size="sm"
              loading={resendingOtp}
              disabled={submitting || resendingOtp}
              onPress={() => void handleResendOtp()}
            />
            <View style={styles.quickBtnRow}>
              <AppButton
                title="Cancel"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setOtpModalOpen(false)}
              />
              <AppButton
                title="Complete Delivery"
                style={{ flex: 1 }}
                loading={submitting}
                disabled={otpInput.trim().length < 4 || submitting}
                onPress={() =>
                  void runActionSequence(
                    assignment.status === 'out_for_delivery'
                      ? ['reached_customer', 'complete_with_otp']
                      : ['complete_with_otp'],
                    {
                      otp: otpInput.trim(),
                      note: proofNote.trim() || undefined,
                    },
                  )
                }
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Reject / Failed Reason Modal */}
      <Modal
        visible={reasonModalMode !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReasonModalMode(null)}>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {reasonModalMode === 'reject' ? 'Reject Assignment' : 'Report Delivery Failure'}
            </Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {reasonModalMode === 'reject'
                ? 'Please explain why you cannot accept this delivery so admin can reassign.'
                : 'Explain why this delivery could not be completed (e.g., customer unreachable).'}
            </Text>
            <View style={styles.chipWrap}>
              {ISSUE_REASON_CHIPS.map((chip) => (
                <Pressable
                  key={chip}
                  onPress={() => setReasonText(chip)}
                  style={[
                    styles.reasonChip,
                    {
                      backgroundColor:
                        reasonText === chip ? colors.primarySoft : colors.surfaceTint,
                      borderColor: reasonText === chip ? colors.primary : colors.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: reasonText === chip ? colors.primary : colors.textSecondary },
                    ]}>
                    {chip}
                  </Text>
                </Pressable>
              ))}
            </View>
            <AppInput
              label="Reason (Required)"
              value={reasonText}
              onChangeText={setReasonText}
              placeholder="Minimum 3 characters..."
              multiline
            />
            {errorMessage ? (
              <Text style={[styles.meta, { color: colors.danger, fontWeight: '700' }]}>
                {errorMessage}
              </Text>
            ) : null}
            <View style={styles.quickBtnRow}>
              <AppButton
                title="Back"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setReasonModalMode(null)}
              />
              <AppButton
                title={reasonModalMode === 'reject' ? 'Confirm Reject' : 'Mark Failed'}
                variant="danger"
                style={{ flex: 1 }}
                loading={submitting}
                disabled={reasonText.trim().length < 3 || submitting}
                onPress={() =>
                  void runAction(reasonModalMode === 'reject' ? 'reject' : 'mark_failed', {
                    reason: reasonText.trim(),
                  })
                }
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  orderNum: {
    ...AppTypography.h3,
    fontWeight: '800',
  },
  kitchenMeta: {
    ...AppTypography.bodySmall,
    marginTop: 2,
  },
  sectionTitle: {
    ...AppTypography.h3,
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
  codBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    borderWidth: 1,
    borderRadius: AppRadius.lg,
    padding: AppSpacing.sm + 2,
  },
  codText: {
    flex: 1,
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  actionsCard: {
    gap: AppSpacing.sm,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  quickBtnRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
    paddingVertical: 4,
  },
  historyRow: {
    gap: 2,
    paddingVertical: 4,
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
  modalTitle: {
    ...AppTypography.h3,
    fontWeight: '800',
    flex: 1,
  },
  stickyFooter: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.sm,
    borderTopWidth: 1,
    gap: AppSpacing.xs,
    width: '100%',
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
});
