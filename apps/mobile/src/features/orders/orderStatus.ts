import type {
  Order,
  OrderStatus,
  OrderStatusHistory,
  PaymentMethod,
  PaymentStatus,
} from '@/types/database';

export const ORDER_TIMELINE_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'placed', label: 'Order Placed' },
  { status: 'accepted', label: 'Order Accepted' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'ready_for_pickup', label: 'Ready for Pickup' },
  { status: 'out_for_delivery', label: 'Out for Delivery' },
  { status: 'delivered', label: 'Delivered' },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: 'info' | 'warning' | 'success' | 'danger' }
> = {
  placed: { label: 'Order Placed', tone: 'info' },
  accepted: { label: 'Order Accepted', tone: 'info' },
  preparing: { label: 'Preparing', tone: 'warning' },
  ready_for_pickup: { label: 'Ready for Pickup', tone: 'warning' },
  out_for_delivery: { label: 'Out for Delivery', tone: 'info' },
  delivered: { label: 'Delivered', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  payment_failed: { label: 'Payment Failed', tone: 'danger' },
  refund_pending: { label: 'Refund Pending', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'success' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'Cash on Delivery',
  razorpay: 'Razorpay Online',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Payment Pending',
  authorized: 'Authorized',
  captured: 'Paid',
  failed: 'Payment Failed',
  refund_pending: 'Refund Pending',
  refunded: 'Refunded',
  cod_pending: 'Cash on Delivery',
  cod_collected: 'Paid (Cash)',
};

export function isOrderActive(status: OrderStatus): boolean {
  return (
    status === 'placed' ||
    status === 'accepted' ||
    status === 'preparing' ||
    status === 'ready_for_pickup' ||
    status === 'out_for_delivery' ||
    status === 'refund_pending'
  );
}

export function isOrderTerminated(status: OrderStatus): boolean {
  return (
    status === 'cancelled' ||
    status === 'rejected' ||
    status === 'payment_failed' ||
    status === 'refunded'
  );
}

export interface TimelineStageState {
  status: OrderStatus;
  label: string;
  completed: boolean;
  isCurrent: boolean;
  timestamp: string | null;
}

export interface TerminalOrderEvent {
  status: OrderStatus;
  label: string;
  timestamp: string | null;
  reason: string | null;
}

type OrderTimestampField =
  | 'placed_at'
  | 'accepted_at'
  | 'preparing_at'
  | 'ready_at'
  | 'out_for_delivery_at'
  | 'delivered_at';

const ORDER_TIMESTAMP_FIELDS: Partial<Record<OrderStatus, OrderTimestampField>> = {
  placed: 'placed_at',
  accepted: 'accepted_at',
  preparing: 'preparing_at',
  ready_for_pickup: 'ready_at',
  out_for_delivery: 'out_for_delivery_at',
  delivered: 'delivered_at',
};

export function buildOrderTimeline(
  order: Pick<
    Order,
    | 'status'
    | 'placed_at'
    | 'accepted_at'
    | 'preparing_at'
    | 'ready_at'
    | 'out_for_delivery_at'
    | 'delivered_at'
    | 'cancelled_at'
    | 'cancellation_reason'
    | 'rejection_reason'
    | 'updated_at'
  >,
  history: Pick<OrderStatusHistory, 'new_status' | 'created_at' | 'note'>[] = [],
): {
  stages: TimelineStageState[];
  terminalEvent: TerminalOrderEvent | null;
} {
  const currentStepIndex = ORDER_TIMELINE_STEPS.findIndex((s) => s.status === order.status);
  const terminated = isOrderTerminated(order.status) || order.status === 'refund_pending';

  const stages: TimelineStageState[] = ORDER_TIMELINE_STEPS.map((step, index) => {
    const historyEntry = history.find((h) => h.new_status === step.status);
    const tsField = ORDER_TIMESTAMP_FIELDS[step.status];
    const orderTimestamp = tsField ? (order[tsField] as string | null) : null;
    const timestamp = historyEntry?.created_at ?? orderTimestamp ?? null;

    // For normal in-progress/delivered orders, steps up to currentStepIndex are completed.
    // For cancelled/rejected orders, only steps with recorded timestamps/history were reached.
    const completed =
      currentStepIndex >= 0 ? currentStepIndex >= index : Boolean(timestamp);

    return {
      status: step.status,
      label: step.label,
      completed,
      isCurrent: currentStepIndex === index,
      timestamp,
    };
  });

  if (!terminated) {
    return { stages, terminalEvent: null };
  }

  const terminalHistory = [...history].reverse().find((h) => h.new_status === order.status);
  const meta = ORDER_STATUS_META[order.status];
  const reason =
    order.status === 'rejected'
      ? order.rejection_reason ?? terminalHistory?.note ?? null
      : order.status === 'cancelled'
        ? order.cancellation_reason ?? terminalHistory?.note ?? null
        : terminalHistory?.note ?? null;

  return {
    stages,
    terminalEvent: {
      status: order.status,
      label: meta.label,
      timestamp: terminalHistory?.created_at ?? order.cancelled_at ?? order.updated_at ?? null,
      reason,
    },
  };
}
