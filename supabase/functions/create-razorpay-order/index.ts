import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user } = await requireAuthenticatedUser(req);
    const { order_id } = (await req.json()) as { order_id?: string };
    if (!order_id) {
      return errorResponse('ORDER_ID_REQUIRED', 'order_id is required.');
    }

    const keyId = Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret) {
      return errorResponse(
        'RAZORPAY_NOT_CONFIGURED',
        'Razorpay server credentials are not configured yet.',
        503,
      );
    }

    const serviceClient = createServiceClient();
    const { data: order, error: orderErr } = await serviceClient
      .from('orders')
      .select('id, order_number, user_id, total_paise, currency, payment_method, payment_status')
      .eq('id', order_id)
      .eq('user_id', user.id)
      .single();

    if (orderErr || !order) {
      return errorResponse('ORDER_NOT_FOUND', 'Order not found.', 404);
    }
    if (order.payment_method !== 'razorpay') {
      return errorResponse('INVALID_PAYMENT_METHOD', 'Order does not use online payment.');
    }
    if (order.payment_status === 'captured') {
      return errorResponse('ALREADY_PAID', 'This order is already paid.');
    }

    const authToken = btoa(`${keyId}:${keySecret}`);
    const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: order.total_paise,
        currency: order.currency,
        receipt: order.order_number,
        notes: {
          order_id: order.id,
          order_number: order.order_number,
          user_id: user.id,
        },
      }),
    });

    if (!rzpResponse.ok) {
      const errText = await rzpResponse.text();
      console.error('Razorpay order creation failed:', errText);
      return errorResponse('RAZORPAY_ORDER_FAILED', 'Unable to initiate Razorpay payment.', 502);
    }

    const rzpOrder = (await rzpResponse.json()) as { id: string; amount: number; currency: string };

    await serviceClient
      .from('payments')
      .update({
        provider_order_id: rzpOrder.id,
        status: 'pending',
      })
      .eq('order_id', order.id)
      .eq('user_id', user.id);

    return jsonResponse({
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount,
      currency: rzpOrder.currency,
      key_id: keyId,
      order_number: order.order_number,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse('UNAUTHORIZED', err.message, 401);
    }
    console.error('create-razorpay-order error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to create Razorpay order.', 500);
  }
});
