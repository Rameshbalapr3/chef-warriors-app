import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user } = await requireAuthenticatedUser(req);
    const {
      order_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = (await req.json()) as {
      order_id?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };

    if (!order_id || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return errorResponse('MISSING_PAYMENT_FIELDS', 'Missing Razorpay verification parameters.');
    }

    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keySecret) {
      return errorResponse('RAZORPAY_NOT_CONFIGURED', 'Razorpay server secret not configured.', 503);
    }

    const expected = await hmacSha256Hex(keySecret, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (!timingSafeEqualHex(expected, razorpay_signature)) {
      return errorResponse('INVALID_SIGNATURE', 'Payment signature verification failed.', 400);
    }

    const serviceClient = createServiceClient();
    const { data: order, error: orderErr } = await serviceClient
      .from('orders')
      .select('id, status, payment_status, user_id')
      .eq('id', order_id)
      .eq('user_id', user.id)
      .single();

    if (orderErr || !order) {
      return errorResponse('ORDER_NOT_FOUND', 'Order not found.', 404);
    }

    await serviceClient
      .from('payments')
      .update({
        provider_order_id: razorpay_order_id,
        provider_payment_id: razorpay_payment_id,
        status: 'captured',
        verification_metadata: {
          verified_via: 'edge_signature_check',
          verified_at: new Date().toISOString(),
        },
      })
      .eq('order_id', order.id)
      .eq('user_id', user.id);

    const nextStatus = order.status === 'payment_failed' ? 'placed' : order.status;
    await serviceClient
      .from('orders')
      .update({
        payment_status: 'captured',
        status: nextStatus,
      })
      .eq('id', order.id);

    if (order.payment_status !== 'captured') {
      await serviceClient.from('order_status_history').insert({
        order_id: order.id,
        old_status: order.status,
        new_status: nextStatus,
        actor_id: user.id,
        actor_role: 'system',
        note: 'Razorpay payment verified server-side',
      });
    }

    return jsonResponse({ verified: true, order_id: order.id, payment_status: 'captured' });
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse('UNAUTHORIZED', err.message, 401);
    }
    console.error('verify-razorpay-payment error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to verify payment.', 500);
  }
});
