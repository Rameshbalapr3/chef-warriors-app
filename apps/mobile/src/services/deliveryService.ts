import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { CheckoutFunctionError } from '@/services/orderService';
import type {
  DeliveryAssignment,
  DeliveryAvailabilityStatus,
  DeliveryStaffProfile,
  DeliveryStatusHistory,
  Order,
} from '@/types/database';

export type DeliveryActionName =
  | 'accept'
  | 'reject'
  | 'reached_restaurant'
  | 'picked_up'
  | 'out_for_delivery'
  | 'reached_customer'
  | 'resend_otp'
  | 'complete_with_otp'
  | 'mark_failed';

export interface AssignedDeliveryItem {
  assignment: DeliveryAssignment;
  order: Order;
}

export interface CustomerDeliveryOtpResponse {
  available: boolean;
  otp: string | null;
  expires_at?: string;
  delivery_status?: string;
  reason?: string;
}

async function extractDeliveryError(error: unknown, fallback: string): Promise<CheckoutFunctionError> {
  if (error instanceof CheckoutFunctionError) {
    return error;
  }

  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as {
          error?: { code?: string; message?: string; details?: unknown };
        };
        if (body?.error?.message) {
          return new CheckoutFunctionError(
            body.error.code || 'DELIVERY_ERROR',
            body.error.message,
            ctx.status || 400,
            false,
            body.error.details,
          );
        }
      } catch {
        // Ignore non-JSON body
      }
      if (typeof ctx.status === 'number' && ctx.status >= 500) {
        return new CheckoutFunctionError(
          'SERVER_ERROR',
          'Unable to reach delivery server right now.',
          ctx.status,
          true,
        );
      }
    }
  }

  const errName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  const msg = error instanceof Error ? error.message : '';
  const looksLikeNetwork =
    errName === 'FunctionsFetchError' ||
    errName === 'FunctionsRelayError' ||
    /network|fetch|timeout|failed to send|unable to reach/i.test(msg);

  if (looksLikeNetwork) {
    return new CheckoutFunctionError(
      'NETWORK_ERROR',
      'Network connection interrupted. Please check connectivity and retry.',
      0,
      true,
    );
  }

  return new CheckoutFunctionError('DELIVERY_ERROR', msg || fallback, 500, false);
}

export async function fetchMyDeliveryStaffProfile(
  userId: string,
): Promise<DeliveryStaffProfile | null> {
  if (!isSupabaseConfigured() || !userId) return null;
  const { data, error } = await supabase
    .from('delivery_staff_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle<DeliveryStaffProfile>();
  if (error) throw error;
  return data;
}

export async function fetchMyDeliveryAssignments(
  driverId: string,
): Promise<AssignedDeliveryItem[]> {
  if (!isSupabaseConfigured() || !driverId) return [];

  const { data: assignments, error: assignErr } = await supabase
    .from('delivery_assignments')
    .select('*')
    .eq('driver_id', driverId)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (assignErr) throw assignErr;
  const rows = (assignments ?? []) as DeliveryAssignment[];
  if (rows.length === 0) return [];

  const orderIds = Array.from(new Set(rows.map((r) => r.order_id)));
  const { data: orders, error: ordersErr } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .in('id', orderIds);

  if (ordersErr) throw ordersErr;
  const orderMap = new Map<string, Order>();
  for (const order of (orders ?? []) as Order[]) {
    orderMap.set(order.id, order);
  }

  return rows
    .map((assignment) => {
      const order = orderMap.get(assignment.order_id);
      return order ? { assignment, order } : null;
    })
    .filter((entry): entry is AssignedDeliveryItem => entry !== null);
}

export async function fetchMyDeliveryDetail(
  orderId: string,
  driverId: string,
): Promise<{
  assignment: DeliveryAssignment | null;
  order: Order | null;
  statusHistory: DeliveryStatusHistory[];
}> {
  if (!isSupabaseConfigured() || !orderId || !driverId) {
    return { assignment: null, order: null, statusHistory: [] };
  }

  const [assignRes, orderRes, historyRes] = await Promise.all([
    supabase
      .from('delivery_assignments')
      .select('*')
      .eq('order_id', orderId)
      .eq('driver_id', driverId)
      .maybeSingle<DeliveryAssignment>(),
    supabase.from('orders').select('*, order_items(*)').eq('id', orderId).maybeSingle<Order>(),
    supabase
      .from('delivery_status_history')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
  ]);

  if (assignRes.error) throw assignRes.error;
  if (!assignRes.data || assignRes.data.driver_id !== driverId) {
    return { assignment: null, order: null, statusHistory: [] };
  }
  if (orderRes.error) throw orderRes.error;

  return {
    assignment: assignRes.data,
    order: orderRes.data ?? null,
    statusHistory: (historyRes.data ?? []) as DeliveryStatusHistory[],
  };
}

export async function setDeliveryAvailability(
  availabilityStatus: Extract<DeliveryAvailabilityStatus, 'available' | 'offline'>,
): Promise<DeliveryStaffProfile> {
  if (!isSupabaseConfigured()) {
    throw new CheckoutFunctionError('CONFIG_MISSING', 'Supabase is not configured.', 503, false);
  }

  try {
    const { data, error } = await supabase.functions.invoke<{
      staff_profile: DeliveryStaffProfile;
    }>('delivery-staff-action', {
      body: {
        action: 'set_availability',
        availability_status: availabilityStatus,
      },
    });
    if (error) {
      throw await extractDeliveryError(error, 'Unable to update availability.');
    }
    if (!data?.staff_profile) {
      throw new CheckoutFunctionError('EMPTY_RESPONSE', 'Availability update returned empty data.', 502, true);
    }
    return data.staff_profile;
  } catch (err) {
    throw await extractDeliveryError(err, 'Unable to update availability.');
  }
}

export async function performDeliveryAction(params: {
  action: DeliveryActionName;
  orderId: string;
  reason?: string | null;
  note?: string | null;
  otp?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<{ assignment: DeliveryAssignment; order_status: string }> {
  if (!isSupabaseConfigured()) {
    throw new CheckoutFunctionError('CONFIG_MISSING', 'Supabase is not configured.', 503, false);
  }

  try {
    const { data, error } = await supabase.functions.invoke<{
      assignment: DeliveryAssignment;
      order_status: string;
    }>('delivery-staff-action', {
      body: {
        action: params.action,
        order_id: params.orderId,
        reason: params.reason ?? null,
        note: params.note ?? null,
        otp: params.otp ?? null,
        latitude: params.latitude ?? null,
        longitude: params.longitude ?? null,
      },
    });

    if (error) {
      throw await extractDeliveryError(error, 'Unable to update delivery status.');
    }
    if (!data?.assignment) {
      throw new CheckoutFunctionError('EMPTY_RESPONSE', 'Delivery update failed.', 502, true);
    }
    return data;
  } catch (err) {
    throw await extractDeliveryError(err, 'Unable to update delivery status.');
  }
}

export async function resendDeliveryOtpForOrder(
  orderId: string,
): Promise<{ resent: boolean; expires_at?: string; message?: string }> {
  if (!isSupabaseConfigured()) {
    throw new CheckoutFunctionError('CONFIG_MISSING', 'Supabase is not configured.', 503, false);
  }
  try {
    const { data, error } = await supabase.functions.invoke<{
      resent?: boolean;
      expires_at?: string;
      message?: string;
    }>('delivery-staff-action', {
      body: { action: 'resend_otp', order_id: orderId },
    });
    if (error) {
      throw await extractDeliveryError(error, 'Unable to resend delivery OTP.');
    }
    return {
      resent: Boolean(data?.resent),
      expires_at: data?.expires_at,
      message: data?.message,
    };
  } catch (err) {
    throw await extractDeliveryError(err, 'Unable to resend delivery OTP.');
  }
}

export async function publishDeliveryLocationPing(params: {
  orderId: string;
  latitude: number;
  longitude: number;
  heading?: number | null;
  speedMps?: number | null;
  accuracyMeters?: number | null;
  recordedAt?: string | null;
}): Promise<{ throttled: boolean }> {
  if (!isSupabaseConfigured()) {
    throw new CheckoutFunctionError('CONFIG_MISSING', 'Supabase is not configured.', 503, false);
  }

  try {
    const { data, error } = await supabase.functions.invoke<{ throttled?: boolean }>(
      'update-delivery-location',
      {
        body: {
          order_id: params.orderId,
          latitude: params.latitude,
          longitude: params.longitude,
          heading: params.heading ?? null,
          speed_mps: params.speedMps ?? null,
          accuracy_meters: params.accuracyMeters ?? null,
          recorded_at: params.recordedAt ?? new Date().toISOString(),
        },
      },
    );

    if (error) {
      throw await extractDeliveryError(error, 'Unable to sync GPS coordinates.');
    }
    return { throttled: Boolean(data?.throttled) };
  } catch (err) {
    throw await extractDeliveryError(err, 'Unable to sync GPS coordinates.');
  }
}

export async function fetchCustomerDeliveryOtp(
  orderId: string,
  options?: { regenerate?: boolean },
): Promise<CustomerDeliveryOtpResponse> {
  if (!isSupabaseConfigured() || !orderId) {
    return { available: false, otp: null, reason: 'unconfigured' };
  }

  const { data, error } = await supabase.functions.invoke<CustomerDeliveryOtpResponse>(
    'get-delivery-otp',
    {
      body: {
        order_id: orderId,
        ...(options?.regenerate ? { regenerate: true } : {}),
      },
    },
  );
  if (error || !data) {
    return { available: false, otp: null, reason: 'unavailable' };
  }
  return data;
}
