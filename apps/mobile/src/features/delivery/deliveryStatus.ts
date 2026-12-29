import type { DeliveryActionName } from '@/services/deliveryService';
import type { DeliveryAssignmentStatus } from '@/types/database';

export type { DeliveryAssignmentStatus };

export const DELIVERY_ASSIGNMENT_STATUS_LABELS: Record<DeliveryAssignmentStatus, string> = {
  pending_assignment: 'Pending Assignment',
  assigned: 'Assigned',
  accepted: 'Accepted',
  rejected: 'Rejected',
  reached_restaurant: 'Reached Restaurant',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  reached_customer: 'Reached Customer',
  delivered: 'Delivered',
  failed: 'Delivery Failed',
  cancelled: 'Cancelled',
};

const ACTIVE_DELIVERY_STATUSES: ReadonlySet<DeliveryAssignmentStatus> = new Set([
  'assigned',
  'accepted',
  'reached_restaurant',
  'picked_up',
  'out_for_delivery',
  'reached_customer',
]);

export const TRACKABLE_LOCATION_DELIVERY_STATUSES: ReadonlySet<DeliveryAssignmentStatus> = new Set([
  'accepted',
  'reached_restaurant',
  'picked_up',
  'out_for_delivery',
  'reached_customer',
]);

export function isActiveDeliveryAssignmentStatus(status: string | null | undefined): boolean {
  return Boolean(status && ACTIVE_DELIVERY_STATUSES.has(status as DeliveryAssignmentStatus));
}

export function isValidCoordinatePair(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function calculateHaversineKm(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(toLat - fromLat);
  const dLng = toRad(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(fromLat)) *
      Math.cos(toRad(toLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function estimateDeliveryMinutesFromDistance(distanceKm: number | null): number | null {
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return null;
  }
  const travelMinutes = Math.ceil((distanceKm / 22) * 60);
  return Math.max(3, travelMinutes + 3);
}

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

export const DELIVERY_STEPPER_STAGES: {
  status: DeliveryAssignmentStatus;
  label: string;
}[] = [
  { status: 'assigned', label: 'Assigned' },
  { status: 'accepted', label: 'Accepted' },
  { status: 'reached_restaurant', label: 'At Kitchen' },
  { status: 'picked_up', label: 'Picked Up' },
  { status: 'out_for_delivery', label: 'On the Way' },
  { status: 'reached_customer', label: 'Arrived' },
  { status: 'delivered', label: 'Delivered' },
];

export function isTrackableDeliveryStatus(status: string | null | undefined): boolean {
  return Boolean(status && TRACKABLE_LOCATION_DELIVERY_STATUSES.has(status as DeliveryAssignmentStatus));
}

export function getNextDeliveryStaffAction(
  assignmentStatus: DeliveryAssignmentStatus,
  orderStatus: string,
): {
  action: DeliveryActionName;
  label: string;
  requiresOtp?: boolean;
  blockedReason?: string;
} | null {
  switch (assignmentStatus) {
    case 'assigned':
      return { action: 'accept', label: 'Accept Delivery' };
    case 'accepted':
      return { action: 'reached_restaurant', label: 'Reached Restaurant' };
    case 'reached_restaurant':
      return {
        action: 'picked_up',
        label: 'Confirm Pickup',
        blockedReason:
          orderStatus !== 'ready_for_pickup'
            ? 'Waiting for kitchen to mark order "Ready for Pickup".'
            : undefined,
      };
    case 'picked_up':
      return { action: 'out_for_delivery', label: 'Start Delivery' };
    case 'out_for_delivery':
      return { action: 'reached_customer', label: 'Reached Customer' };
    case 'reached_customer':
      return { action: 'complete_with_otp', label: 'Verify OTP & Mark Delivered', requiresOtp: true };
    default:
      return null;
  }
}

export function buildExternalMapsUrl(params: {
  latitude?: number | null;
  longitude?: number | null;
  addressText?: string;
  label?: string;
}): string | null {
  if (isValidCoordinatePair(params.latitude, params.longitude)) {
    const query = `${params.latitude},${params.longitude}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  const cleanText = params.addressText?.trim();
  if (cleanText) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanText)}`;
  }
  return null;
}
