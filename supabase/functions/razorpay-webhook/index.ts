import { errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/supabase.ts';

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
  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST is supported.', 405);
  }

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return errorResponse('WEBHOOK_NOT_CONFIGURED', 'Razorpay webhook secret not configured.', 503);
    }

    const signature = req.headers.get('x-razorpay-signature') || '';
    const rawBody = await req.text();
    const expected = await hmacSha256Hex(webhookSecret, rawBody);

    if (!timingSafeEqualHex(expected, signature)) {
      return errorResponse('INVALID_WEBHOOK_SIGNATURE', 'Webhook signature mismatch.', 401);
    }

    const event = JSON.parse(rawBody) as {
      event: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            error_description?: string;
          };
        };
      };
    };

    const paymentEntity = event.payload?.payment?.entity;
    const providerOrderId = paymentEntity?.order_id;
    const providerPaymentId = paymentEntity?.id;

    if (!providerOrderId) {
      return jsonResponse({ received: true, ignored: true });
    }

    const serviceClient = createServiceClient();
    const { data: paymentRow } = await serviceClient
      .from('payments')
      .select('id, order_id, status')
      .eq('provider_order_id', providerOrderId)
      .maybeSingle();

    if (!paymentRow) {
      return jsonResponse({ received: true, unmatched: true });
    }

    if (event.event === 'payment.captured' && paymentRow.status !== 'captured') {
      await serviceClient
        .from('payments')
        .update({
          provider_payment_id: providerPaymentId ?? null,
          status: 'captured',
          verification_metadata: {
            verified_via: 'razorpay_webhook',
            event: event.event,
            received_at: new Date().toISOString(),
          },
        })
        .eq('id', paymentRow.id);

      await serviceClient
        .from('orders')
        .update({ payment_status: 'captured', status: 'placed' })
        .eq('id', paymentRow.order_id);
    } else if (event.event === 'payment.failed' && paymentRow.status !== 'captured') {
      await serviceClient
        .from('payments')
        .update({
          provider_payment_id: providerPaymentId ?? null,
          status: 'failed',
          failure_reason: paymentEntity?.error_description || 'Payment failed',
        })
        .eq('id', paymentRow.id);

      await serviceClient
        .from('orders')
        .update({ payment_status: 'failed', status: 'payment_failed' })
        .eq('id', paymentRow.order_id);
    } else if (event.event === 'refund.processed') {
      await serviceClient
        .from('payments')
        .update({ status: 'refunded' })
        .eq('id', paymentRow.id);

      await serviceClient
        .from('orders')
        .update({ payment_status: 'refunded', status: 'refunded' })
        .eq('id', paymentRow.order_id);
    }

    return jsonResponse({ received: true });
  } catch (err) {
    console.error('razorpay-webhook error:', err);
    return errorResponse('INTERNAL_ERROR', 'Webhook processing failed.', 500);
  }
});
