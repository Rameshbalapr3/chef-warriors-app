import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  CheckoutValidationError,
  validateCheckoutServerSide,
  type CheckoutItemInput,
  type ServiceDbClient,
} from '../_shared/checkout.ts';

export interface ValidateCheckoutDependencies {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
}

export async function handleValidateCheckoutRequest(
  req: Request,
  deps: ValidateCheckoutDependencies,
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
      items?: CheckoutItemInput[];
      address_id?: string | null;
      coupon_code?: string | null;
      payment_method?: 'cod' | 'razorpay';
    };

    try {
      body = await req.json();
    } catch {
      return errorResponse('INVALID_JSON', 'Request body must be valid JSON.');
    }

    const serviceClient = deps.createServiceClient();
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
      restaurant: {
        name: result.settings.name,
        tax_inclusive: result.settings.tax_inclusive,
        delivery_enabled: result.settings.delivery_enabled !== false,
        estimated_prep_minutes: result.settings.estimated_prep_minutes ?? 20,
        estimated_delivery_minutes: result.settings.estimated_delivery_minutes ?? 35,
        delivery_zone_name: result.deliveryZoneName,
      },
    });
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse(
        'UNAUTHORIZED',
        err instanceof Error ? err.message : 'Authentication required.',
        401,
      );
    }
    if (err instanceof CheckoutValidationError) {
      return errorResponse(err.code, err.message, err.status, err.details);
    }
    console.error('validate-checkout error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to validate checkout right now.', 500);
  }
}
