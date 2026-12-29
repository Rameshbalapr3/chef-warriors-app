import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useCallback } from 'react';

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { DeliveryDetailView } from '@/features/delivery/DeliveryDetailView';
import { useDeliveryStaffRealtime } from '@/features/delivery/useDeliveryRealtime';
import { fetchMyDeliveryDetail } from '@/services/deliveryService';
import { isDeliveryUserRole } from '@/types/database';

export default function DeliveryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const driverId = user?.id;

  const detailQuery = useQuery({
    queryKey: ['delivery-detail', id, driverId],
    queryFn: () => fetchMyDeliveryDetail(id!, driverId!),
    enabled: Boolean(id && driverId && isDeliveryUserRole(profile?.role)),
    refetchOnMount: 'always',
  });

  const refresh = useCallback(() => {
    if (!id || !driverId) return;
    void qc.invalidateQueries({ queryKey: ['delivery-detail', id, driverId] });
    void qc.invalidateQueries({ queryKey: ['delivery-assignments', driverId] });
  }, [driverId, id, qc]);

  useDeliveryStaffRealtime(driverId, refresh);

  if (!user) {
    return <RequireAuth redirectTo={id ? `/delivery/${id}` : '/(delivery)'}>{null}</RequireAuth>;
  }

  if (profile && !isDeliveryUserRole(profile.role)) {
    return (
      <ScreenContainer>
        <EmptyState
          title="Delivery Staff Access Only"
          message="Customer accounts cannot open delivery driver workflows."
          actionLabel="Go Home"
          onAction={() => router.replace('/(tabs)')}
        />
      </ScreenContainer>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading delivery details..." />
      </ScreenContainer>
    );
  }

  if (detailQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load this delivery assignment."
          onRetry={() => void detailQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const assignment = detailQuery.data?.assignment;
  const order = detailQuery.data?.order;

  if (!assignment || !order || assignment.driver_id !== user.id) {
    return (
      <ScreenContainer>
        <EmptyState
          title="Assignment Not Found"
          message="This order is not currently assigned to your delivery account."
          actionLabel="Back to Queue"
          onAction={() => router.replace('/(delivery)' as Href)}
        />
      </ScreenContainer>
    );
  }

  return (
    <DeliveryDetailView
      assignment={assignment}
      order={order}
      statusHistory={detailQuery.data?.statusHistory ?? []}
      refreshing={detailQuery.isRefetching}
      onRefresh={refresh}
    />
  );
}
