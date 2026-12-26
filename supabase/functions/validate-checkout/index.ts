import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import {
  CheckoutValidationError,
  validateCheckoutServerSide,
  type CheckoutItemInput,
} from '../_shared/checkout.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user } = await requireAuthenticatedUser(req);
    const body = (await req.json()) as {
      items?: CheckoutItemInput[];
      address_id?: string | null;
      coupon_code?: string | null;
      payment_method?: 'cod' | 'razorpay';
    };

    const serviceClient = createServiceClient();
    const result = await validateCheckoutServerSide(serviceClient, {
      userId: user.id,
      items: body.items || [],
      address_id: body.address_id ?? null,
      coupon_code: body.coupon_code ?? null,
      payment_method: body.payment_method,
    });

    return jsonResponse({
      valid: true,
      currency: result.settings.currency,
      items: result.items,
      coupon: result.appliedCoupon
        ? {
            id: result.appliedCoupon.id,
            code: result.appliedCoupon.code,
            title: result.appliedCoupon.title,
            message: result.couponMessage,
          }
        : null,
      totals: result.totals,
      payment_options: {
        cod_enabled:
          result.settings.cod_enabled &&
          (result.settings.cod_max_order_paise === null ||
            result.totals.total_paise <= result.settings.cod_max_order_paise),
        cod_max_order_paise: result.settings.cod_max_order_paise,
        online_payment_enabled: result.settings.online_payment_enabled,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return errorResponse('UNAUTHORIZED', err.message, 401);
    }
    if (err instanceof CheckoutValidationError) {
      return errorResponse(err.code, err.message, err.status, err.details);
    }
    console.error('validate-checkout error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to validate checkout right now.', 500);
  }
});
