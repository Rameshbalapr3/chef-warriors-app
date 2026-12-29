import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import React, { useCallback, useMemo } from 'react';

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { DeliveryDetailView } from '@/features/delivery/DeliveryDetailView';
import { isActiveDeliveryAssignmentStatus } from '@/features/delivery/deliveryStatus';
import { useDeliveryStaffRealtime } from '@/features/delivery/useDeliveryRealtime';
import { fetchMyDeliveryAssignments, fetchMyDeliveryDetail } from '@/services/deliveryService';

export default function ActiveDeliveryScreen() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const driverId = user?.id;

  const assignmentsQuery = useQuery({
    queryKey: ['delivery-assignments', driverId],
    queryFn: () => fetchMyDeliveryAssignments(driverId!),
    enabled: Boolean(driverId),
  });

  const activeItem = useMemo(
    () =>
      (assignmentsQuery.data ?? []).find((entry) =>
        isActiveDeliveryAssignmentStatus(entry.assignment.status),
      ) ?? null,
    [assignmentsQuery.data],
  );

  const activeOrderId = activeItem?.order.id;

  const detailQuery = useQuery({
    queryKey: ['delivery-detail', activeOrderId, driverId],
    queryFn: () => fetchMyDeliveryDetail(activeOrderId!, driverId!),
    enabled: Boolean(activeOrderId && driverId),
  });

  const refresh = useCallback(() => {
    if (!driverId) return;
    void qc.invalidateQueries({ queryKey: ['delivery-assignments', driverId] });
    if (activeOrderId) {
      void qc.invalidateQueries({ queryKey: ['delivery-detail', activeOrderId, driverId] });
    }
  }, [activeOrderId, driverId, qc]);

  useDeliveryStaffRealtime(driverId, refresh);

  if (assignmentsQuery.isLoading || (activeItem && detailQuery.isLoading)) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading active delivery..." />
      </ScreenContainer>
    );
  }

  if (assignmentsQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load active delivery."
          onRetry={() => void assignmentsQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  if (!activeItem || !detailQuery.data?.assignment || !detailQuery.data?.order) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="bicycle-outline"
          title="No Active Delivery"
          message="Accept an assigned order from the Queue tab to start pickup and live tracking."
          actionLabel="View Queue"
          onAction={() => router.replace('/(delivery)' as Href)}
        />
      </ScreenContainer>
    );
  }

  return (
    <DeliveryDetailView
      assignment={detailQuery.data.assignment}
      order={detailQuery.data.order}
      statusHistory={detailQuery.data.statusHistory}
      refreshing={detailQuery.isRefetching}
      onRefresh={refresh}
    />
  );
}
