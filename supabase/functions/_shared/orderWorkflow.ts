export type StaffRole = 'admin' | 'kitchen_staff';

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'cancelled'
  | 'payment_failed'
  | 'refund_pending'
  | 'refunded';

export const WORKFLOW_STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Placed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for Pickup',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  payment_failed: 'Payment Failed',
  refund_pending: 'Refund Pending',
  refunded: 'Refunded',
};

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: [],
  rejected: [],
  cancelled: [],
  payment_failed: [],
  refund_pending: ['refunded'],
  refunded: [],
};

// Kitchen staff focus on accepting/rejecting new tickets & kitchen prep through Ready for Pickup.
// Admins can execute every valid restaurant transition including dispatch, delivery & cancellations.
const KITCHEN_ALLOWED_TARGETS = new Set<OrderStatus>([
  'accepted',
  'rejected',
  'preparing',
  'ready_for_pickup',
]);

export function isStaffRole(role: unknown): role is StaffRole {
  return role === 'admin' || role === 'kitchen_staff';
}

export function getAllowedNextStatuses(currentStatus: OrderStatus, role: StaffRole): OrderStatus[] {
  const candidates = VALID_ORDER_TRANSITIONS[currentStatus] ?? [];
  if (role === 'admin') {
    return candidates;
  }
  return candidates.filter((next) => KITCHEN_ALLOWED_TARGETS.has(next));
}

export function validateStatusTransition(params: {
  role: StaffRole;
  currentStatus: OrderStatus;
  nextStatus: OrderStatus;
  reason?: string | null;
}): { ok: true } | { ok: false; code: string; status: number; message: string } {
  const { role, currentStatus, nextStatus, reason } = params;

  if (currentStatus === nextStatus) {
    return {
      ok: false,
      code: 'INVALID_STATUS_TRANSITION',
      status: 409,
      message: `Order is already in "${WORKFLOW_STATUS_LABELS[currentStatus]}" status.`,
    };
  }

  const validTargets = VALID_ORDER_TRANSITIONS[currentStatus] ?? [];
  if (!validTargets.includes(nextStatus)) {
    return {
      ok: false,
      code: 'INVALID_STATUS_TRANSITION',
      status: 409,
      message: `Cannot transition order from "${WORKFLOW_STATUS_LABELS[currentStatus]}" to "${WORKFLOW_STATUS_LABELS[nextStatus]}".`,
    };
  }

  if (role === 'kitchen_staff' && !KITCHEN_ALLOWED_TARGETS.has(nextStatus)) {
    return {
      ok: false,
      code: 'ROLE_PERMISSION_DENIED',
      status: 403,
      message: `Kitchen staff cannot mark an order as "${WORKFLOW_STATUS_LABELS[nextStatus]}". Admin approval is required.`,
    };
  }

  if (nextStatus === 'rejected' && (!reason || reason.trim().length < 3)) {
    return {
      ok: false,
      code: 'REASON_REQUIRED',
      status: 400,
      message: 'Please provide a brief rejection reason (minimum 3 characters).',
    };
  }

  return { ok: true };
}
