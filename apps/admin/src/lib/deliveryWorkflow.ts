import {
  ACTIVE_DELIVERY_STATUSES,
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  calculateHaversineKm,
  canOrderAcceptDeliveryAssignment,
  canReassignDeliveryStatus,
  estimateDeliveryMinutesFromDistance,
  extractCoordinatePair,
  isActiveDeliveryAssignmentStatus,
  isDeliveryRole,
  isValidCoordinatePair,
  validateDeliveryStaffTransition,
  type DeliveryAssignmentStatus,
  type DeliveryAvailabilityStatus,
} from '../../../../supabase/functions/_shared/deliveryWorkflow.ts';
import type {
  AdminDeliveryItemSummary,
  AdminOrder,
  DeliveryAssignmentRecord,
  DeliveryDashboardOverview,
  DeliveryStaffMember,
  DriverLocationPing,
} from '@/types/admin';

export {
  ACTIVE_DELIVERY_STATUSES,
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  calculateHaversineKm,
  canOrderAcceptDeliveryAssignment,
  canReassignDeliveryStatus,
  estimateDeliveryMinutesFromDistance,
  extractCoordinatePair,
  isActiveDeliveryAssignmentStatus,
  isDeliveryRole,
  isValidCoordinatePair,
  validateDeliveryStaffTransition,
};

export const DELIVERY_STATUS_TONE: Record<
  DeliveryAssignmentStatus,
  'info' | 'warning' | 'success' | 'danger'
> = {
  pending_assignment: 'warning',
  assigned: 'info',
  accepted: 'info',
  rejected: 'danger',
  reached_restaurant: 'warning',
  picked_up: 'warning',
  out_for_delivery: 'info',
  reached_customer: 'info',
  delivered: 'success',
  failed: 'danger',
  cancelled: 'danger',
};

export const AVAILABILITY_LABELS: Record<DeliveryAvailabilityStatus, string> = {
  available: 'Available',
  busy: 'Busy',
  offline: 'Offline',
};

export const AVAILABILITY_TONE: Record<
  DeliveryAvailabilityStatus,
  'success' | 'warning' | 'danger'
> = {
  available: 'success',
  busy: 'warning',
  offline: 'danger',
};

export function computeOrderDistanceAndEta(params: {
  order: AdminOrder;
  restaurantCoords: { latitude?: number | null; longitude?: number | null } | null;
}): { distanceKm: number | null; etaMinutes: number | null } {
  const rest = extractCoordinatePair(
    params.restaurantCoords?.latitude,
    params.restaurantCoords?.longitude,
  );
  const dest = extractCoordinatePair(
    params.order.address_snapshot?.latitude,
    params.order.address_snapshot?.longitude,
  );

  if (!rest || !dest) {
    return { distanceKm: null, etaMinutes: null };
  }

  const distanceKm = calculateHaversineKm(rest.latitude, rest.longitude, dest.latitude, dest.longitude);
  return {
    distanceKm,
    etaMinutes: estimateDeliveryMinutesFromDistance(distanceKm),
  };
}

export function buildDeliveryOverview(params: {
  orders: AdminOrder[];
  assignments: DeliveryAssignmentRecord[];
  staffMembers: DeliveryStaffMember[];
  latestLocationsByOrder: Map<string, DriverLocationPing>;
  restaurantCoords: { latitude?: number | null; longitude?: number | null } | null;
}): DeliveryDashboardOverview {
  const assignmentByOrder = new Map<string, DeliveryAssignmentRecord>();
  for (const row of params.assignments) {
    assignmentByOrder.set(row.order_id, row);
  }

  const awaitingOrders: AdminDeliveryItemSummary[] = [];
  const activeDeliveries: AdminDeliveryItemSummary[] = [];
  const completedDeliveries: AdminDeliveryItemSummary[] = [];
  const failedDeliveries: AdminDeliveryItemSummary[] = [];

  for (const order of params.orders) {
    const assignment = assignmentByOrder.get(order.id) ?? null;
    const { distanceKm, etaMinutes } = computeOrderDistanceAndEta({
      order,
      restaurantCoords: params.restaurantCoords,
    });
    const entry: AdminDeliveryItemSummary = {
      order,
      assignment,
      computed_distance_km: assignment?.estimated_distance_km ?? distanceKm,
      computed_eta_minutes: assignment?.estimated_eta_minutes ?? etaMinutes,
      latest_location: params.latestLocationsByOrder.get(order.id) ?? null,
    };

    if (assignment?.status === 'delivered') {
      completedDeliveries.push(entry);
      continue;
    }

    if (
      assignment?.status === 'failed' ||
      (assignment?.status === 'cancelled' && order.status === 'out_for_delivery')
    ) {
      failedDeliveries.push(entry);
      continue;
    }

    if (assignment && isActiveDeliveryAssignmentStatus(assignment.status)) {
      activeDeliveries.push(entry);
      continue;
    }

    if (
      order.status === 'accepted' ||
      order.status === 'preparing' ||
      order.status === 'ready_for_pickup'
    ) {
      awaitingOrders.push(entry);
    }
  }

  const activeStaff = params.staffMembers.filter((s) => s.is_active);
  return {
    stats: {
      availableStaff: activeStaff.filter((s) => s.availability_status === 'available').length,
      busyStaff: activeStaff.filter((s) => s.availability_status === 'busy').length,
      offlineStaff: activeStaff.filter((s) => s.availability_status === 'offline').length,
      awaitingAssignment: awaitingOrders.length,
      activeDeliveries: activeDeliveries.length,
      completedDeliveries: completedDeliveries.length,
      failedDeliveries: failedDeliveries.length,
    },
    staffMembers: params.staffMembers,
    awaitingOrders,
    activeDeliveries,
    completedDeliveries: completedDeliveries.slice(0, 50),
    failedDeliveries,
  };
}
