import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import {
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  DELIVERY_STATUS_TONE,
  isActiveDeliveryAssignmentStatus,
} from '@/features/delivery/deliveryStatus';
import { useDeliveryStaffRealtime } from '@/features/delivery/useDeliveryRealtime';
import { formatPaise } from '@/lib/money';
import { fetchMyDeliveryAssignments } from '@/services/deliveryService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function DeliveryHistoryScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const qc = useQueryClient();
  const driverId = user?.id;

  const assignmentsQuery = useQuery({
    queryKey: ['delivery-assignments', driverId],
    queryFn: () => fetchMyDeliveryAssignments(driverId!),
    enabled: Boolean(driverId),
  });

  const refresh = useCallback(() => {
    if (!driverId) return;
    void qc.invalidateQueries({ queryKey: ['delivery-assignments', driverId] });
  }, [driverId, qc]);

  useDeliveryStaffRealtime(driverId, refresh);

  const pastDeliveries = useMemo(
    () =>
      (assignmentsQuery.data ?? []).filter(
        (item) => !isActiveDeliveryAssignmentStatus(item.assignment.status),
      ),
    [assignmentsQuery.data],
  );

  if (assignmentsQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading delivery history..." />
      </ScreenContainer>
    );
  }

  if (assignmentsQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load delivery history."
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
          refreshing={assignmentsQuery.isRefetching}
          onRefresh={refresh}
          tintColor={colors.primary}
        />
      }>
      <Text style={[styles.title, { color: colors.text }]}>Delivery History</Text>

      {pastDeliveries.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="No completed deliveries yet"
          message="Completed, failed, or rejected delivery records will appear here."
        />
      ) : (
        pastDeliveries.map(({ assignment, order }) => (
          <Pressable
            key={assignment.id}
            onPress={() => router.push({ pathname: '/delivery/[id]', params: { id: order.id } })}
            style={({ pressed }) => [
              styles.card,
              AppShadows.xs,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.orderNum, { color: colors.text }]}>{order.order_number}</Text>
              <StatusPill
                label={DELIVERY_ASSIGNMENT_STATUS_LABELS[assignment.status]}
                tone={DELIVERY_STATUS_TONE[assignment.status]}
              />
            </View>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {order.customer_name} • {order.address_snapshot.locality}, {order.address_snapshot.city}
            </Text>
            <View style={styles.rowBetween}>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {new Date(assignment.updated_at).toLocaleString()}
              </Text>
              <Text style={[styles.orderNum, { color: colors.text }]}>
                {formatPaise(order.total_paise)}
              </Text>
            </View>
          </Pressable>
        ))
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: AppSpacing.lg,
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.xxxl,
  },
  title: {
    ...AppTypography.h1,
    fontWeight: '800',
  },
  card: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.lg,
    gap: AppSpacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  orderNum: {
    ...AppTypography.title,
    fontWeight: '800',
  },
  meta: {
    ...AppTypography.bodySmall,
  },
});
