import { useQuery } from '@tanstack/react-query';
import React, { createContext, useContext } from 'react';

import { TRACKABLE_LOCATION_DELIVERY_STATUSES, isActiveDeliveryAssignmentStatus } from '@/features/delivery/deliveryStatus';
import { useDeliveryLocationTracker } from '@/features/delivery/useDeliveryLocationTracker';
import { fetchMyDeliveryAssignments } from '@/services/deliveryService';
import type { DeliveryAssignmentStatus } from '@/types/database';

type TrackerResult = ReturnType<typeof useDeliveryLocationTracker>;

interface DeliveryTrackerContextValue {
  activeOrderId: string | null;
  activeAssignmentStatus: DeliveryAssignmentStatus | null;
  tracker: TrackerResult;
}

const DeliveryTrackerContext = createContext<DeliveryTrackerContextValue | null>(null);

export function DeliveryTrackerProvider({
  driverId,
  children,
}: {
  driverId: string;
  children: React.ReactNode;
}) {
  const assignmentsQuery = useQuery({
    queryKey: ['delivery-assignments', driverId],
    queryFn: () => fetchMyDeliveryAssignments(driverId),
    enabled: Boolean(driverId),
  });

  const activeEntry =
    (assignmentsQuery.data ?? []).find((entry) =>
      TRACKABLE_LOCATION_DELIVERY_STATUSES.has(entry.assignment.status),
    ) ??
    (assignmentsQuery.data ?? []).find((entry) =>
      isActiveDeliveryAssignmentStatus(entry.assignment.status),
    ) ??
    null;

  const activeOrderId = activeEntry?.order.id ?? null;
  const activeAssignmentStatus = activeEntry?.assignment.status ?? null;
  const isTrackable = Boolean(
    activeOrderId &&
      activeAssignmentStatus &&
      TRACKABLE_LOCATION_DELIVERY_STATUSES.has(activeAssignmentStatus),
  );

  const tracker = useDeliveryLocationTracker({
    orderId: isTrackable ? activeOrderId : null,
    assignmentStatus: activeAssignmentStatus,
    enabled: isTrackable,
  });

  return (
    <DeliveryTrackerContext.Provider
      value={{
        activeOrderId,
        activeAssignmentStatus,
        tracker,
      }}>
      {children}
    </DeliveryTrackerContext.Provider>
  );
}

/**
 * Reuses the hoisted layout-level GPS tracker when inside the (delivery) tabs
 * so switching tabs never interrupts active delivery location tracking.
 * Falls back to a local tracker when DeliveryDetailView is mounted outside (delivery).
 */
export function useDeliveryDetailTracker({
  orderId,
  assignmentStatus,
  enabled,
}: {
  orderId: string | null;
  assignmentStatus: DeliveryAssignmentStatus | null;
  enabled: boolean;
}): TrackerResult {
  const hoisted = useContext(DeliveryTrackerContext);
  const useLocalTracker = !hoisted || (Boolean(orderId) && hoisted.activeOrderId !== orderId);

  const localTracker = useDeliveryLocationTracker({
    orderId: useLocalTracker ? orderId : null,
    assignmentStatus: useLocalTracker ? assignmentStatus : null,
    enabled: useLocalTracker && enabled,
  });

  if (hoisted && (!orderId || hoisted.activeOrderId === orderId)) {
    return hoisted.tracker;
  }

  return localTracker;
}
