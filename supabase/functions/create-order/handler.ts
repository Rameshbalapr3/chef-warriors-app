import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  CheckoutValidationError,
  validateCheckoutServerSide,
  type CheckoutItemInput,
  type ServiceDbClient,
} from '../_shared/checkout.ts';

export interface CreateOrderDependencies {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
  onOrderPlaced?: (params: {
    serviceClient: ServiceDbClient;
    orderId: string;
  }) => Promise<void>;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `CW-${y}${m}${d}-${rand}`;
}

export async function handleCreateOrderRequest(
  req: Request,
  deps: CreateOrderDependencies,
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are allowed.', 405);
  }

  try {
    const { user } = await deps.requireAuthenticatedUser(req);

    let body: {
      idempotency_key?: string;
      items?: CheckoutItemInput[];
      address_id?: string;
      coupon_code?: string | null;
      payment_method?: string;
      notes?: string | null;
    };

    try {
      body = await req.json();
    } catch {
      return errorResponse('INVALID_JSON', 'Request body must be valid JSON.');
    }

    const idempotencyKey = body.idempotency_key?.trim();
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      return errorResponse('INVALID_IDEMPOTENCY_KEY', 'A valid idempotency key is required.');
    }
    if (!body.address_id) {
      return errorResponse('ADDRESS_REQUIRED', 'Please select a delivery address.');
    }

    // Only COD order creation is enabled in this phase (Razorpay is implemented in the next milestone)
    if (body.payment_method !== 'cod') {
      return errorResponse(
        'PAYMENT_METHOD_UNAVAILABLE',
        body.payment_method === 'razorpay'
          ? 'Online payment (Razorpay) is not enabled yet. Please choose Cash on Delivery.'
          : 'Unsupported payment method. Only Cash on Delivery (cod) is currently available.',
      );
    }

    const serviceClient = deps.createServiceClient();

    // Idempotency guard: return existing order if already created with same key
    const { data: existingOrder, error: existingErr } = await serviceClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('user_id', user.id)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingErr) {
      return errorResponse('IDEMPOTENCY_CHECK_FAILED', 'Unable to verify existing order.', 500);
    }

    if (existingOrder) {
      return jsonResponse({
        order: existingOrder,
        order_id: existingOrder.id,
        order_number: existingOrder.order_number,
        totals: {
          subtotal_paise: existingOrder.subtotal_paise,
          discount_paise: existingOrder.discount_paise,
          delivery_fee_paise: existingOrder.delivery_fee_paise,
          packaging_fee_paise: existingOrder.packaging_fee_paise,
          tax_paise: existingOrder.tax_paise,
          total_paise: existingOrder.total_paise,
        },
        deduplicated: true,
      });
    }

    const validated = await validateCheckoutServerSide(serviceClient, {
      userId: user.id,
      items: body.items || [],
      address_id: body.address_id,
      coupon_code: body.coupon_code ?? null,
      payment_method: 'cod',
    });

    if (!validated.addressSnapshot) {
      return errorResponse('ADDRESS_REQUIRED', 'Selected address could not be resolved.');
    }

    const orderNumber = generateOrderNumber();

    const { data: createdOrder, error: orderErr } = await serviceClient
      .from('orders')
      .insert({
        order_number: orderNumber,
        user_id: user.id,
        idempotency_key: idempotencyKey,
        status: 'placed',
        payment_method: 'cod',
        payment_status: 'cod_pending',
        address_snapshot: validated.addressSnapshot,
        customer_name: String(validated.addressSnapshot.recipient_name || ''),
        customer_phone: String(validated.addressSnapshot.phone || ''),
        notes: body.notes?.trim().slice(0, 500) || null,
        coupon_id: validated.appliedCoupon?.id ?? null,
        coupon_code: validated.appliedCoupon?.code ?? null,
        subtotal_paise: validated.totals.subtotal_paise,
        discount_paise: validated.totals.discount_paise,
        delivery_fee_paise: validated.totals.delivery_fee_paise,
        packaging_fee_paise: validated.totals.packaging_fee_paise,
        tax_paise: validated.totals.tax_paise,
        total_paise: validated.totals.total_paise,
        currency: validated.settings.currency,
      })
      .select('*')
      .single();

    if (orderErr || !createdOrder) {
      // Handle race condition on unique (user_id, idempotency_key)
      if ((orderErr as { code?: string } | null)?.code === '23505') {
        const { data: racedOrder } = await serviceClient
          .from('orders')
          .select('*, order_items(*)')
          .eq('user_id', user.id)
          .eq('idempotency_key', idempotencyKey)
          .single();
        if (racedOrder) {
          return jsonResponse({
            order: racedOrder,
            order_id: racedOrder.id,
            order_number: racedOrder.order_number,
            totals: {
              subtotal_paise: racedOrder.subtotal_paise,
              discount_paise: racedOrder.discount_paise,
              delivery_fee_paise: racedOrder.delivery_fee_paise,
              packaging_fee_paise: racedOrder.packaging_fee_paise,
              tax_paise: racedOrder.tax_paise,
              total_paise: racedOrder.total_paise,
            },
            deduplicated: true,
          });
        }
      }
      console.error('Order insert error:', orderErr);
      return errorResponse('ORDER_CREATE_FAILED', 'Unable to create order.', 500);
    }

    const rollbackOrder = async () => {
      await serviceClient.from('orders').delete().eq('id', createdOrder.id);
    };

    const orderItemsPayload = validated.items.map((item) => ({
      order_id: createdOrder.id,
      product_id: item.product_id,
      variant_id: item.variant_id,
      product_name: item.product_name,
      variant_name: item.variant_name,
      dietary_label: item.dietary_label,
      unit_price_paise: item.unit_price_paise,
      addons_unit_total_paise: item.addons_unit_total_paise,
      quantity: item.quantity,
      line_total_paise: item.line_total_paise,
      addons_snapshot: item.addons_snapshot,
      special_instructions: item.special_instructions,
    }));

    const { error: itemsErr } = await serviceClient.from('order_items').insert(orderItemsPayload);
    if (itemsErr) {
      console.error('Order items insert error:', itemsErr);
      await rollbackOrder();
      return errorResponse('ORDER_ITEMS_FAILED', 'Unable to save order items.', 500);
    }

    const { error: historyErr } = await serviceClient.from('order_status_history').insert({
      order_id: createdOrder.id,
      old_status: null,
      new_status: 'placed',
      actor_id: user.id,
      actor_role: 'customer',
      note: 'Order placed (Cash on Delivery)',
    });
    if (historyErr) {
      console.error('Order status history insert error:', historyErr);
      await rollbackOrder();
      return errorResponse('ORDER_HISTORY_FAILED', 'Unable to initialize order status.', 500);
    }

    const { error: paymentErr } = await serviceClient.from('payments').insert({
      order_id: createdOrder.id,
      user_id: user.id,
      provider: 'cod',
      amount_paise: validated.totals.total_paise,
      currency: validated.settings.currency,
      status: 'cod_pending',
    });
    if (paymentErr) {
      console.error('Payment insert error:', paymentErr);
      await rollbackOrder();
      return errorResponse('PAYMENT_RECORD_FAILED', 'Unable to initialize COD payment record.', 500);
    }

    if (validated.appliedCoupon) {
      if (typeof serviceClient.rpc !== 'function') {
        await rollbackOrder();
        return errorResponse(
          'COUPON_REDEMPTION_UNAVAILABLE',
          'Atomic coupon redemption RPC is unavailable.',
          500,
        );
      }

      const { data: rpcData, error: rpcErr } = (await serviceClient.rpc(
        'redeem_coupon_for_order',
        {
          p_coupon_id: validated.appliedCoupon.id,
          p_user_id: user.id,
          p_order_id: createdOrder.id,
        },
      )) as {
        data:
          | Array<{ redeemed?: boolean; code?: string; message?: string; new_uses?: number }>
          | { redeemed?: boolean; code?: string; message?: string; new_uses?: number }
          | null;
        error: unknown;
      };

      const rpcResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (rpcErr || !rpcResult?.redeemed) {
        await rollbackOrder();
        if (rpcErr) {
          console.error('Coupon redemption RPC error:', rpcErr);
          return errorResponse(
            'COUPON_REDEMPTION_FAILED',
            'Unable to redeem promo code right now. Please try again.',
            500,
          );
        }
        return errorResponse(
          rpcResult?.code || 'COUPON_LIMIT_REACHED',
          rpcResult?.message || 'This promo code can no longer be redeemed.',
          409,
        );
      }
    }

    const { data: fullOrder } = await serviceClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', createdOrder.id)
      .single();

    const finalOrder = fullOrder ?? createdOrder;

    if (deps.onOrderPlaced) {
      try {
        await deps.onOrderPlaced({
          serviceClient,
          orderId: String(finalOrder.id),
        });
      } catch (notifyErr) {
        console.warn('Non-blocking order placed notification failed:', notifyErr);
      }
    }

    return jsonResponse(
      {
        order: finalOrder,
        order_id: finalOrder.id,
        order_number: finalOrder.order_number,
        totals: validated.totals,
        deduplicated: false,
      },
      201,
    );
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Unauthorized', 401);
    }
    if (err instanceof CheckoutValidationError) {
      return errorResponse(err.code, err.message, err.status, err.details);
    }
    console.error('create-order error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to place order right now.', 500);
  }
}
