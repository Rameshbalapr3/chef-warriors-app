import {
  WORKFLOW_STATUS_LABELS,
  getAllowedNextStatuses,
  isStaffRole,
  validateStatusTransition,
} from '../../../../supabase/functions/_shared/orderWorkflow.ts';
import type { AdminOrder, DashboardStats, OrderStatus } from '@/types/admin';

export {
  WORKFLOW_STATUS_LABELS,
  getAllowedNextStatuses,
  isStaffRole,
  validateStatusTransition,
};

export const ADMIN_FILTER_STATUSES: Array<{ value: 'all' | OrderStatus; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'placed', label: 'New (Placed)' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected', label: 'Rejected' },
];

export const STATUS_TONE: Record<
  OrderStatus,
  'info' | 'warning' | 'success' | 'danger'
> = {
  placed: 'info',
  accepted: 'info',
  preparing: 'warning',
  ready_for_pickup: 'warning',
  out_for_delivery: 'info',
  delivered: 'success',
  rejected: 'danger',
  cancelled: 'danger',
  payment_failed: 'danger',
  refund_pending: 'warning',
  refunded: 'success',
};

export const PAYMENT_METHOD_TEXT: Record<'cod' | 'razorpay', string> = {
  cod: 'Cash on Delivery',
  razorpay: 'Razorpay',
};

export const PAYMENT_STATUS_TEXT: Record<string, string> = {
  pending: 'Pending',
  authorized: 'Authorized',
  captured: 'Paid',
  failed: 'Failed',
  refund_pending: 'Refund Pending',
  refunded: 'Refunded',
  cod_pending: 'COD Pending',
  cod_collected: 'COD Collected',
};

export function getNextActionLabel(nextStatus: OrderStatus): string {
  switch (nextStatus) {
    case 'accepted':
      return 'Accept Order';
    case 'preparing':
      return 'Start Preparing';
    case 'ready_for_pickup':
      return 'Mark Ready for Pickup';
    case 'out_for_delivery':
      return 'Dispatch Out for Delivery';
    case 'delivered':
      return 'Mark Delivered';
    case 'rejected':
      return 'Reject Order';
    case 'cancelled':
      return 'Cancel Order';
    default:
      return WORKFLOW_STATUS_LABELS[nextStatus];
  }
}

export function isSameLocalCalendarDay(isoTimestamp: string, referenceDate = new Date()): boolean {
  const d = new Date(isoTimestamp);
  return (
    d.getFullYear() === referenceDate.getFullYear() &&
    d.getMonth() === referenceDate.getMonth() &&
    d.getDate() === referenceDate.getDate()
  );
}

export function computeDashboardStats(
  orders: Pick<AdminOrder, 'status' | 'payment_method' | 'placed_at' | 'created_at'>[],
  now = new Date(),
): DashboardStats {
  let totalOrdersToday = 0;
  let newOrders = 0;
  let acceptedOrders = 0;
  let preparingOrders = 0;
  let readyForPickupOrders = 0;
  let outForDeliveryOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let totalCodOrders = 0;

  for (const order of orders) {
    if (isSameLocalCalendarDay(order.placed_at || order.created_at, now)) {
      totalOrdersToday += 1;
    }
    if (order.payment_method === 'cod') {
      totalCodOrders += 1;
    }
    switch (order.status) {
      case 'placed':
        newOrders += 1;
        break;
      case 'accepted':
        acceptedOrders += 1;
        break;
      case 'preparing':
        preparingOrders += 1;
        break;
      case 'ready_for_pickup':
        readyForPickupOrders += 1;
        break;
      case 'out_for_delivery':
        outForDeliveryOrders += 1;
        break;
      case 'delivered':
        deliveredOrders += 1;
        break;
      case 'cancelled':
        cancelledOrders += 1;
        break;
      default:
        break;
    }
  }

  return {
    totalOrdersToday,
    newOrders,
    acceptedOrders,
    preparingOrders,
    readyForPickupOrders,
    outForDeliveryOrders,
    deliveredOrders,
    cancelledOrders,
    totalCodOrders,
  };
}
