import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  decryptOtpForCustomer,
  encryptOtpForCustomer,
  generateDeliveryOtp,
  generateOtpSalt,
  hashDeliveryOtp,
  resolveDeliveryOtpSecret,
} from '../_shared/deliveryWorkflow.ts';

export interface GetDeliveryOtpDeps {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
  getOtpEncryptionSecret: () => string | null;
}

export async function handleGetDeliveryOtpRequest(
  req: Request,
  deps: GetDeliveryOtpDeps,
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are allowed.', 405);
  }

  try {
    const { user } = await deps.requireAuthenticatedUser(req);
    const serviceClient = deps.createServiceClient();

    let body: { order_id?: string; regenerate?: boolean };
    try {
      const parsed = (await req.json()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return errorResponse('INVALID_JSON', 'Request body must be a JSON object.');
      }
      body = parsed as typeof body;
    } catch {
      return errorResponse('INVALID_JSON', 'Request body must be valid JSON.');
    }

    if (!body.order_id || !UUID_REGEX.test(body.order_id)) {
      return errorResponse('INVALID_ORDER_ID', 'A valid order UUID is required.');
    }

    const { data: orderRow, error: orderErr } = (await serviceClient
      .from('orders')
      .select('id, user_id, status')
      .eq('id', body.order_id)
      .maybeSingle()) as {
      data: { id: string; user_id: string; status: string } | null;
      error: unknown;
    };

    if (orderErr) {
      return errorResponse('ORDER_LOOKUP_FAILED', 'Unable to verify order ownership.', 500);
    }
    if (!orderRow) {
      return errorResponse('ORDER_NOT_FOUND', 'Order was not found.', 404);
    }

    // Strict customer-only guard: drivers, admins, and other customers must NEVER retrieve customer OTP
    if (orderRow.user_id !== user.id) {
      return errorResponse(
        'FORBIDDEN',
        'Only the customer who placed this order can view its delivery OTP.',
        403,
      );
    }

    if (orderRow.status !== 'out_for_delivery') {
      return jsonResponse({ available: false, otp: null, reason: 'delivery_not_out_for_delivery' }, 200);
    }

    const { data: assignment } = (await serviceClient
      .from('delivery_assignments')
      .select('id, status, otp_verified_at')
      .eq('order_id', orderRow.id)
      .maybeSingle()) as {
      data: { id: string; status: string; otp_verified_at: string | null } | null;
    };

    if (
      !assignment ||
      assignment.otp_verified_at ||
      (assignment.status !== 'out_for_delivery' && assignment.status !== 'reached_customer')
    ) {
      return jsonResponse({ available: false, otp: null, reason: 'otp_not_active' }, 200);
    }

    const { data: secretRow } = (await serviceClient
      .from('delivery_otp_secrets')
      .select('delivery_assignment_id, otp_ciphertext, expires_at, verified_at, attempts, max_attempts')
      .eq('delivery_assignment_id', assignment.id)
      .maybeSingle()) as {
      data: {
        delivery_assignment_id: string;
        otp_ciphertext: string;
        expires_at: string;
        verified_at: string | null;
        attempts: number;
        max_attempts: number;
      } | null;
    };

    const secretKey = resolveDeliveryOtpSecret(deps.getOtpEncryptionSecret());
    if (!secretKey) {
      return errorResponse('OTP_SECRET_UNCONFIGURED', 'Server OTP decryption is unavailable.', 503);
    }

    const shouldRegenerate =
      body.regenerate === true &&
      (!secretRow ||
        (!secretRow.verified_at &&
          (new Date(secretRow.expires_at).getTime() <= Date.now() ||
            secretRow.attempts >= secretRow.max_attempts)));

    if (shouldRegenerate) {
      const freshOtp = generateDeliveryOtp(6);
      const otpSalt = generateOtpSalt();
      const otpHash = hashDeliveryOtp(freshOtp, otpSalt);
      const otpCiphertext = encryptOtpForCustomer({
        otp: freshOtp,
        assignmentId: assignment.id,
        orderId: orderRow.id,
        serverSecret: secretKey,
      });
      const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

      if (secretRow) {
        await serviceClient
          .from('delivery_otp_secrets')
          .update({
            otp_hash: otpHash,
            otp_salt: otpSalt,
            otp_ciphertext: otpCiphertext,
            expires_at: expiresAt,
            attempts: 0,
            verified_at: null,
          })
          .eq('delivery_assignment_id', assignment.id);
      } else {
        await serviceClient.from('delivery_otp_secrets').insert({
          delivery_assignment_id: assignment.id,
          otp_hash: otpHash,
          otp_salt: otpSalt,
          otp_ciphertext: otpCiphertext,
          expires_at: expiresAt,
          attempts: 0,
          max_attempts: 5,
        });
      }

      await serviceClient
        .from('delivery_assignments')
        .update({ otp_expires_at: expiresAt })
        .eq('id', assignment.id);

      return new Response(
        JSON.stringify({
          available: true,
          otp: freshOtp,
          expires_at: expiresAt,
          delivery_status: assignment.status,
          regenerated: true,
        }),
        {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          },
        },
      );
    }

    if (!secretRow || secretRow.verified_at || new Date(secretRow.expires_at).getTime() <= Date.now()) {
      return jsonResponse({ available: false, otp: null, reason: 'otp_unavailable' }, 200);
    }

    if (secretRow.attempts >= secretRow.max_attempts) {
      return jsonResponse({ available: false, otp: null, reason: 'otp_locked' }, 200);
    }

    const otp = decryptOtpForCustomer({
      ciphertext: secretRow.otp_ciphertext,
      assignmentId: assignment.id,
      orderId: orderRow.id,
      serverSecret: secretKey,
    });

    if (!otp) {
      return errorResponse('OTP_DECRYPT_FAILED', 'Unable to resolve delivery OTP.', 500);
    }

    return new Response(
      JSON.stringify({
        available: true,
        otp,
        expires_at: secretRow.expires_at,
        delivery_status: assignment.status,
      }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      },
    );
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Unauthorized', 401);
    }
    console.error('get-delivery-otp error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to retrieve delivery OTP right now.', 500);
  }
}
