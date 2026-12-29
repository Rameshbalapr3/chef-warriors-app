import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  DeliveryAssignment,
  DriverLocation,
  Order,
  OrderStatusHistory,
  PaymentMethod,
} from '@/types/database';

export interface CheckoutItemPayload {
  product_id: string;
  variant_id: string | null;
  addon_ids: string[];
  quantity: number;
  special_instructions: string | null;
}

export class CheckoutFunctionError extends Error {
  code: string;
  status: number;
  isNetworkError: boolean;
  details?: unknown;

  constructor(
    code: string,
    message: string,
    status = 400,
    isNetworkError = false,
    details?: unknown,
  ) {
    super(message);
    this.name = 'CheckoutFunctionError';
    this.code = code;
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.details = details;
  }
}

export interface CheckoutValidationResponse {
  valid: boolean;
  currency: string;
  coupon: {
    id: string;
    code: string;
    title: string;
    message: string;
  } | null;
  totals: {
    subtotal_paise: number;
    discount_paise: number;
    delivery_fee_paise: number;
    packaging_fee_paise: number;
    tax_paise: number;
    total_paise: number;
  };
  payment_options: {
    cod_enabled: boolean;
    cod_max_order_paise: number | null;
    online_payment_enabled: boolean;
  };
  restaurant?: {
    name: string;
    tax_inclusive: boolean;
    delivery_enabled: boolean;
    estimated_prep_minutes: number;
    estimated_delivery_minutes: number;
    delivery_zone_name: string | null;
  };
}

async function extractFunctionError(
  error: unknown,
  fallback: string,
  networkFallback: string,
): Promise<CheckoutFunctionError> {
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
            body.error.code || 'VALIDATION_ERROR',
            body.error.message,
            ctx.status || 400,
            false,
            body.error.details,
          );
        }
      } catch {
        // Ignore JSON parse failures on non-JSON responses
      }
      if (typeof ctx.status === 'number' && ctx.status >= 500) {
        return new CheckoutFunctionError('SERVER_ERROR', networkFallback, ctx.status, true);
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
    return new CheckoutFunctionError('NETWORK_ERROR', networkFallback, 0, true);
  }

  return new CheckoutFunctionError('FUNCTION_ERROR', msg || fallback, 500, false);
}

export async function validateCheckout(params: {
  items: CheckoutItemPayload[];
  addressId?: string | null;
  couponCode?: string | null;
  paymentMethod?: PaymentMethod;
}): Promise<CheckoutValidationResponse> {
  if (!isSupabaseConfigured()) {
    throw new CheckoutFunctionError(
      'CONFIG_MISSING',
      'Supabase is not configured yet.',
      503,
      false,
    );
  }

  try {
    const body: Record<string, unknown> = {
      items: params.items,
      address_id: params.addressId ?? null,
      coupon_code: params.couponCode ?? null,
    };
    if (params.paymentMethod) {
      body.payment_method = params.paymentMethod;
    }

    const { data, error } = await supabase.functions.invoke<CheckoutValidationResponse>(
      'validate-checkout',
      { body },
    );
    if (error) {
      throw await extractFunctionError(
        error,
        'Checkout validation failed.',
        'Unable to reach server for checkout validation. Check your connection and try again.',
      );
    }
    if (!data) {
      throw new CheckoutFunctionError(
        'EMPTY_RESPONSE',
        'Empty response from checkout validation.',
        502,
        true,
      );
    }
    return data;
  } catch (err) {
    if (err instanceof CheckoutFunctionError) throw err;
    throw await extractFunctionError(
      err,
      'Checkout validation failed.',
      'Unable to reach server for checkout validation. Check your connection and try again.',
    );
  }
}

export async function createOrder(params: {
  idempotencyKey: string;
  items: CheckoutItemPayload[];
  addressId: string;
  couponCode?: string | null;
  paymentMethod: PaymentMethod;
  notes?: string | null;
}): Promise<{ order: Order; deduplicated: boolean }> {
  try {
    const { data, error } = await supabase.functions.invoke<{ order: Order; deduplicated: boolean }>(
      'create-order',
      {
        body: {
          idempotency_key: params.idempotencyKey,
          items: params.items,
          address_id: params.addressId,
          coupon_code: params.couponCode ?? null,
          payment_method: params.paymentMethod,
          notes: params.notes ?? null,
        },
      },
    );
    if (error) {
      throw await extractFunctionError(
        error,
        'Unable to place order.',
        'Network issue while placing your order. Your cart was preserved — tap Place COD Order to safely retry.',
      );
    }
    if (!data?.order) {
      throw new CheckoutFunctionError(
        'ORDER_CREATE_FAILED',
        'Order creation did not return an order.',
        502,
        true,
      );
    }
    return data;
  } catch (err) {
    if (err instanceof CheckoutFunctionError) throw err;
    throw await extractFunctionError(
      err,
      'Unable to place order.',
      'Network issue while placing your order. Your cart was preserved — tap Place COD Order to safely retry.',
    );
  }
}

export async function createRazorpayOrder(orderId: string): Promise<{
  razorpay_order_id: string;
  amount_paise: number;
  currency: string;
  key_id: string;
  order_number: string;
}> {
  const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
    body: { order_id: orderId },
  });
  if (error) {
    throw await extractFunctionError(
      error,
      'Unable to initiate Razorpay payment.',
      'Network error while initiating Razorpay payment.',
    );
  }
  return data;
}

export async function verifyRazorpayPayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ verified: boolean; order_id: string; payment_status: string }> {
  const { data, error } = await supabase.functions.invoke('verify-razorpay-payment', {
    body: {
      order_id: params.orderId,
      razorpay_order_id: params.razorpayOrderId,
      razorpay_payment_id: params.razorpayPaymentId,
      razorpay_signature: params.razorpaySignature,
    },
  });
  if (error) {
    throw await extractFunctionError(
      error,
      'Payment verification failed.',
      'Network error while verifying payment.',
    );
  }
  return data;
}

export const ORDERS_PAGE_SIZE = 20;

export async function fetchOrders(userId: string): Promise<Order[]> {
  if (!isSupabaseConfigured() || !userId) return [];
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Order[];
}

export async function fetchOrdersPage(params: {
  userId: string;
  offset?: number;
  limit?: number;
}): Promise<{ orders: Order[]; hasMore: boolean }> {
  const { userId, offset = 0, limit = ORDERS_PAGE_SIZE } = params;
  if (!isSupabaseConfigured() || !userId) {
    return { orders: [], hasMore: false };
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit);

  if (error) throw error;
  const rows = (data ?? []) as Order[];
  const hasMore = rows.length > limit;
  return {
    orders: hasMore ? rows.slice(0, limit) : rows,
    hasMore,
  };
}

export async function fetchOrderDetail(
  orderId: string,
  userId?: string,
): Promise<{
  order: Order | null;
  history: OrderStatusHistory[];
  latestDriverLocation: DriverLocation | null;
  deliveryAssignment?: DeliveryAssignment | null;
}> {
  if (!isSupabaseConfigured() || !orderId) {
    return {
      order: null,
      history: [],
      latestDriverLocation: null,
      deliveryAssignment: null,
    };
  }

  let orderQuery = supabase.from('orders').select('*, order_items(*)').eq('id', orderId);
  if (userId) {
    orderQuery = orderQuery.eq('user_id', userId);
  }

  const orderRes = await orderQuery.maybeSingle<Order>();
  if (orderRes.error) throw orderRes.error;

  const order = orderRes.data;
  if (!order || (userId && order.user_id !== userId)) {
    return {
      order: null,
      history: [],
      latestDriverLocation: null,
      deliveryAssignment: null,
    };
  }

  const [historyRes, locRes, assignRes] = await Promise.all([
    supabase
      .from('order_status_history')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    supabase
      .from('driver_locations')
      .select('*')
      .eq('order_id', orderId)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle<DriverLocation>(),
    supabase
      .from('delivery_assignments')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle<DeliveryAssignment>(),
  ]);

  if (historyRes.error) throw historyRes.error;

  return {
    order,
    history: (historyRes.data ?? []) as OrderStatusHistory[],
    latestDriverLocation: locRes.error ? null : locRes.data,
    deliveryAssignment: assignRes.error ? null : assignRes.data,
  };
}
