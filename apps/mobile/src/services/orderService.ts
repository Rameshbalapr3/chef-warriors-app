import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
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
}

async function extractFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // ignore JSON parse errors
      }
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export async function validateCheckout(params: {
  items: CheckoutItemPayload[];
  addressId?: string | null;
  couponCode?: string | null;
  paymentMethod?: PaymentMethod;
}): Promise<CheckoutValidationResponse> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured yet.');
  }
  const { data, error } = await supabase.functions.invoke<CheckoutValidationResponse>(
    'validate-checkout',
    {
      body: {
        items: params.items,
        address_id: params.addressId ?? null,
        coupon_code: params.couponCode ?? null,
        payment_method: params.paymentMethod,
      },
    },
  );
  if (error) {
    throw new Error(await extractFunctionErrorMessage(error, 'Checkout validation failed.'));
  }
  if (!data) {
    throw new Error('Empty response from checkout validation.');
  }
  return data;
}

export async function createOrder(params: {
  idempotencyKey: string;
  items: CheckoutItemPayload[];
  addressId: string;
  couponCode?: string | null;
  paymentMethod: PaymentMethod;
  notes?: string | null;
}): Promise<{ order: Order; deduplicated: boolean }> {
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
    throw new Error(await extractFunctionErrorMessage(error, 'Unable to place order.'));
  }
  if (!data?.order) {
    throw new Error('Order creation did not return an order.');
  }
  return data;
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
    throw new Error(
      await extractFunctionErrorMessage(error, 'Unable to initiate Razorpay payment.'),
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
    throw new Error(await extractFunctionErrorMessage(error, 'Payment verification failed.'));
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
}> {
  if (!isSupabaseConfigured() || !orderId) {
    return { order: null, history: [], latestDriverLocation: null };
  }

  let orderQuery = supabase.from('orders').select('*, order_items(*)').eq('id', orderId);
  if (userId) {
    orderQuery = orderQuery.eq('user_id', userId);
  }

  const orderRes = await orderQuery.maybeSingle<Order>();
  if (orderRes.error) throw orderRes.error;

  const order = orderRes.data;
  if (!order || (userId && order.user_id !== userId)) {
    return { order: null, history: [], latestDriverLocation: null };
  }

  const [historyRes, locRes] = await Promise.all([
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
  ]);

  if (historyRes.error) throw historyRes.error;

  return {
    order,
    history: (historyRes.data ?? []) as OrderStatusHistory[],
    latestDriverLocation: locRes.error ? null : locRes.data,
  };
}
