import type { ServiceDbClient } from './checkout.ts';

export type NotificationOrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'rejected';

export const SUPPORTED_NOTIFICATION_ORDER_STATUSES: NotificationOrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'rejected',
];

const EXPO_TOKEN_REGEX = /^Expo(?:nent)?PushToken\[[A-Za-z0-9\-_]+\]$/;

export function isValidExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && EXPO_TOKEN_REGEX.test(token.trim());
}

const STATUS_TEMPLATES: Record<
  NotificationOrderStatus,
  { label: string; message: string; targetScreen: 'tracking' | 'order_detail' }
> = {
  placed: {
    label: 'Order Placed',
    message: 'We have received your order and sent it to the kitchen.',
    targetScreen: 'tracking',
  },
  accepted: {
    label: 'Order Accepted',
    message: 'The kitchen has accepted your order and will begin shortly.',
    targetScreen: 'tracking',
  },
  preparing: {
    label: 'Preparing',
    message: 'Our chefs are freshly preparing your order now.',
    targetScreen: 'tracking',
  },
  ready_for_pickup: {
    label: 'Ready for Pickup',
    message: 'Your order is packed and ready for delivery pickup.',
    targetScreen: 'tracking',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    message:
      'Your order is on the way. Open Live Tracking in the app to view your 6-digit delivery OTP.',
    targetScreen: 'tracking',
  },
  delivered: {
    label: 'Delivered',
    message: 'Your order has been delivered. Enjoy your meal!',
    targetScreen: 'order_detail',
  },
  cancelled: {
    label: 'Cancelled',
    message: 'Your order was cancelled.',
    targetScreen: 'order_detail',
  },
  rejected: {
    label: 'Rejected',
    message: 'Unfortunately the restaurant could not accept this order.',
    targetScreen: 'order_detail',
  },
};

export interface BuiltOrderNotification {
  title: string;
  body: string;
  data: {
    category: 'order';
    orderId: string;
    orderNumber: string;
    status: NotificationOrderStatus;
    statusLabel: string;
    restaurantName: string;
    targetScreen: 'tracking' | 'order_detail';
    historyId?: string | null;
  };
}

export function buildOrderNotificationContent(params: {
  restaurantName: string;
  orderId: string;
  orderNumber: string;
  status: NotificationOrderStatus;
  reason?: string | null;
  historyId?: string | null;
}): BuiltOrderNotification {
  const safeRestaurant = params.restaurantName.trim() || 'Chef Warriors';
  const template = STATUS_TEMPLATES[params.status];
  const reasonSuffix =
    (params.status === 'cancelled' || params.status === 'rejected') && params.reason?.trim()
      ? ` (${params.reason.trim()})`
      : '';

  return {
    title: `${safeRestaurant} • ${template.label}`,
    body: `Order ${params.orderNumber}: ${template.label} — ${template.message}${reasonSuffix}`,
    data: {
      category: 'order',
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      status: params.status,
      statusLabel: template.label,
      restaurantName: safeRestaurant,
      targetScreen: template.targetScreen,
      historyId: params.historyId ?? null,
    },
  };
}

export interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface GenericExpoPushMessage {
  to: string;
  sound: 'default';
  title: string;
  body: string;
  channelId: 'orders';
  data: Record<string, unknown>;
}

export type ExpoSendFn = (params: {
  messages: Array<{
    to: string;
    sound: 'default';
    title: string;
    body: string;
    channelId: 'orders';
    data: BuiltOrderNotification['data'];
  }>;
  expoAccessToken: string | null;
}) => Promise<ExpoPushTicket[]>;

export type GenericExpoSendFn = (params: {
  messages: GenericExpoPushMessage[];
  expoAccessToken: string | null;
}) => Promise<ExpoPushTicket[]>;

export const defaultSendToExpoPushApi: ExpoSendFn = async ({ messages, expoAccessToken }) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (expoAccessToken) {
    headers.Authorization = `Bearer ${expoAccessToken}`;
  }

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(messages),
  });

  if (!res.ok) {
    throw new Error(`Expo Push API returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as { data?: ExpoPushTicket[] };
  return payload.data ?? [];
};

// Bounded per-isolate deduplication set to prevent duplicate dispatches for identical events
const recentNotificationEventKeys = new Set<string>();

export async function dispatchOrderStatusNotification(params: {
  serviceClient: ServiceDbClient;
  orderId: string;
  newStatus: NotificationOrderStatus;
  oldStatus?: string | null;
  historyId?: string | null;
  expoAccessToken?: string | null;
  sendToExpo?: ExpoSendFn;
  sentEventKeys?: Set<string>;
}): Promise<{
  sentCount: number;
  deduplicated: boolean;
  reason?: string;
  payload?: BuiltOrderNotification;
}> {
  const {
    serviceClient,
    orderId,
    newStatus,
    oldStatus = null,
    historyId = null,
    expoAccessToken = null,
    sendToExpo = defaultSendToExpoPushApi,
    sentEventKeys = recentNotificationEventKeys,
  } = params;

  if (oldStatus && oldStatus === newStatus) {
    return { sentCount: 0, deduplicated: true, reason: 'unchanged_status' };
  }

  const dedupKey = `${orderId}:${newStatus}`;
  if (sentEventKeys.has(dedupKey)) {
    return { sentCount: 0, deduplicated: true, reason: 'duplicate_status_event' };
  }

  const { data: order, error: orderErr } = (await serviceClient
    .from('orders')
    .select('id, user_id, order_number, status, cancellation_reason, rejection_reason')
    .eq('id', orderId)
    .maybeSingle()) as {
    data: {
      id: string;
      user_id: string;
      order_number: string;
      status: string;
      cancellation_reason: string | null;
      rejection_reason: string | null;
    } | null;
    error: unknown;
  };

  if (orderErr || !order) {
    throw new Error('Order not found for notification delivery.');
  }

  // Never trust an injected status that disagrees with persisted database state
  if (order.status !== newStatus) {
    return { sentCount: 0, deduplicated: false, reason: 'status_mismatch' };
  }

  // Cross-request duplicate guard using persisted order_status_history rows
  const { data: matchingHistory } = (await serviceClient
    .from('order_status_history')
    .select('id')
    .eq('order_id', orderId)
    .eq('new_status', newStatus)) as { data: Array<{ id: string }> | null };

  if (Array.isArray(matchingHistory) && matchingHistory.length > 1) {
    if (!historyId || matchingHistory[0]?.id !== historyId) {
      return { sentCount: 0, deduplicated: true, reason: 'duplicate_status_history' };
    }
  }

  const { data: settings } = (await serviceClient
    .from('restaurant_settings')
    .select('name')
    .eq('singleton_key', true)
    .maybeSingle()) as { data: { name: string } | null };

  const built = buildOrderNotificationContent({
    restaurantName: settings?.name ?? 'Chef Warriors',
    orderId: order.id,
    orderNumber: order.order_number,
    status: newStatus,
    reason: order.rejection_reason ?? order.cancellation_reason,
    historyId,
  });

  const { data: tokens, error: tokenErr } = (await serviceClient
    .from('customer_push_tokens')
    .select('id, expo_push_token')
    .eq('user_id', order.user_id)
    .eq('is_active', true)) as {
    data: Array<{ id: string; expo_push_token: string }> | null;
    error: unknown;
  };

  if (tokenErr) {
    throw new Error('Failed to load active customer push tokens.');
  }

  const activeValidTokens = (tokens ?? []).filter((t) => isValidExpoPushToken(t.expo_push_token));
  if (activeValidTokens.length === 0) {
    return { sentCount: 0, deduplicated: false, reason: 'no_active_tokens', payload: built };
  }

  const messages = activeValidTokens.map((t) => ({
    to: t.expo_push_token.trim(),
    sound: 'default' as const,
    title: built.title,
    body: built.body,
    channelId: 'orders' as const,
    data: built.data,
  }));

  const tickets = await sendToExpo({ messages, expoAccessToken });

  // Mark stale tokens inactive if Expo reports DeviceNotRegistered
  const staleTokenIds: string[] = [];
  tickets.forEach((ticket, idx) => {
    if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
      const tokenRow = activeValidTokens[idx];
      if (tokenRow) staleTokenIds.push(tokenRow.id);
    }
  });

  if (staleTokenIds.length > 0) {
    await serviceClient
      .from('customer_push_tokens')
      .update({ is_active: false })
      .in('id', staleTokenIds);
  }

  if (sentEventKeys.size > 500) {
    sentEventKeys.clear();
  }
  sentEventKeys.add(dedupKey);

  const okCount = tickets.filter((t) => t.status === 'ok').length;
  return {
    sentCount: okCount,
    deduplicated: false,
    payload: built,
  };
}

export type DeliveryNotificationEventType =
  | 'delivery_assigned'
  | 'assignment_accepted'
  | 'assignment_rejected'
  | 'started_pickup'
  | 'order_picked_up'
  | 'reached_customer'
  | 'delivery_failed'
  | 'assignment_cancelled';

export interface BuiltDeliveryNotification {
  title: string;
  body: string;
  data: {
    category: 'delivery';
    event: DeliveryNotificationEventType;
    orderId: string;
    orderNumber: string;
    assignmentId: string;
    restaurantName: string;
    targetScreen: 'delivery_detail' | 'tracking' | 'order_detail';
  };
}

const DELIVERY_EVENT_TEMPLATES: Record<
  DeliveryNotificationEventType,
  {
    titleLabel: string;
    message: string;
    targetScreen: 'delivery_detail' | 'tracking' | 'order_detail';
  }
> = {
  delivery_assigned: {
    titleLabel: 'New Delivery Assigned',
    message: 'You have been assigned a new delivery. Open the app to accept or reject.',
    targetScreen: 'delivery_detail',
  },
  assignment_accepted: {
    titleLabel: 'Delivery Partner Assigned',
    message: 'A delivery partner has accepted your order and is heading to the kitchen.',
    targetScreen: 'tracking',
  },
  assignment_rejected: {
    titleLabel: 'Delivery Reassignment Needed',
    message: 'Assigned delivery partner rejected the assignment.',
    targetScreen: 'order_detail',
  },
  started_pickup: {
    titleLabel: 'Partner At Restaurant',
    message: 'Your delivery partner has arrived at the restaurant for pickup.',
    targetScreen: 'tracking',
  },
  order_picked_up: {
    titleLabel: 'Order Picked Up',
    message: 'Your delivery partner has picked up your order and is preparing to depart.',
    targetScreen: 'tracking',
  },
  reached_customer: {
    titleLabel: 'Partner Has Arrived',
    message: 'Your delivery partner has reached your location. Please share your delivery OTP.',
    targetScreen: 'tracking',
  },
  delivery_failed: {
    titleLabel: 'Delivery Attempt Issue',
    message: 'Your delivery could not be completed. Support/admin will assist shortly.',
    targetScreen: 'tracking',
  },
  assignment_cancelled: {
    titleLabel: 'Assignment Cancelled',
    message: 'This delivery assignment has been cancelled by restaurant admin.',
    targetScreen: 'delivery_detail',
  },
};

export function buildDeliveryNotificationContent(params: {
  restaurantName: string;
  event: DeliveryNotificationEventType;
  orderId: string;
  orderNumber: string;
  assignmentId: string;
  reason?: string | null;
}): BuiltDeliveryNotification {
  const safeRestaurant = params.restaurantName.trim() || 'Chef Warriors';
  const template = DELIVERY_EVENT_TEMPLATES[params.event];
  const reasonSuffix = params.reason?.trim() ? ` (${params.reason.trim()})` : '';

  return {
    title: `${safeRestaurant} • ${template.titleLabel}`,
    body: `Order ${params.orderNumber}: ${template.message}${reasonSuffix}`,
    data: {
      category: 'delivery',
      event: params.event,
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      assignmentId: params.assignmentId,
      restaurantName: safeRestaurant,
      targetScreen: template.targetScreen,
    },
  };
}

export async function dispatchDeliveryNotification(params: {
  serviceClient: ServiceDbClient;
  recipientUserIds: string[];
  event: DeliveryNotificationEventType;
  orderId: string;
  orderNumber: string;
  assignmentId: string;
  dedupSuffix?: string;
  reason?: string | null;
  expoAccessToken?: string | null;
  sendToExpo?: GenericExpoSendFn;
  sentEventKeys?: Set<string>;
}): Promise<{
  sentCount: number;
  deduplicated: boolean;
  reason?: string;
  payload?: BuiltDeliveryNotification;
}> {
  const {
    serviceClient,
    recipientUserIds,
    event,
    orderId,
    orderNumber,
    assignmentId,
    dedupSuffix = '',
    reason = null,
    expoAccessToken = null,
    sendToExpo = defaultSendToExpoPushApi as unknown as GenericExpoSendFn,
    sentEventKeys = recentNotificationEventKeys,
  } = params;

  const uniqueRecipients = Array.from(new Set(recipientUserIds.filter(Boolean)));
  if (uniqueRecipients.length === 0) {
    return { sentCount: 0, deduplicated: false, reason: 'no_recipients' };
  }

  const dedupKey = `delivery:${assignmentId}:${event}:${uniqueRecipients.join(',')}:${dedupSuffix}`;
  if (sentEventKeys.has(dedupKey)) {
    return { sentCount: 0, deduplicated: true, reason: 'duplicate_delivery_event' };
  }

  const { data: settings } = (await serviceClient
    .from('restaurant_settings')
    .select('name')
    .eq('singleton_key', true)
    .maybeSingle()) as { data: { name: string } | null };

  const built = buildDeliveryNotificationContent({
    restaurantName: settings?.name ?? 'Chef Warriors',
    event,
    orderId,
    orderNumber,
    assignmentId,
    reason,
  });

  const { data: tokens, error: tokenErr } = (await serviceClient
    .from('customer_push_tokens')
    .select('id, expo_push_token')
    .in('user_id', uniqueRecipients)
    .eq('is_active', true)) as {
    data: Array<{ id: string; expo_push_token: string }> | null;
    error: unknown;
  };

  if (tokenErr) {
    throw new Error('Failed to load active push tokens for delivery notification.');
  }

  const activeValidTokens = (tokens ?? []).filter((t) => isValidExpoPushToken(t.expo_push_token));
  if (activeValidTokens.length === 0) {
    return { sentCount: 0, deduplicated: false, reason: 'no_active_tokens', payload: built };
  }

  const messages: GenericExpoPushMessage[] = activeValidTokens.map((t) => ({
    to: t.expo_push_token.trim(),
    sound: 'default',
    title: built.title,
    body: built.body,
    channelId: 'orders',
    data: built.data,
  }));

  const tickets = await sendToExpo({ messages, expoAccessToken });
  const staleTokenIds: string[] = [];
  tickets.forEach((ticket, idx) => {
    if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
      const tokenRow = activeValidTokens[idx];
      if (tokenRow) staleTokenIds.push(tokenRow.id);
    }
  });

  if (staleTokenIds.length > 0) {
    await serviceClient
      .from('customer_push_tokens')
      .update({ is_active: false })
      .in('id', staleTokenIds);
  }

  if (sentEventKeys.size > 500) {
    sentEventKeys.clear();
  }
  sentEventKeys.add(dedupKey);

  return {
    sentCount: tickets.filter((t) => t.status === 'ok').length,
    deduplicated: false,
    payload: built,
  };
}
