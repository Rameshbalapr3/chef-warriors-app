import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import {
  SUPPORTED_NOTIFICATION_ORDER_STATUSES,
  dispatchOrderStatusNotification,
  type ExpoSendFn,
  type NotificationOrderStatus,
} from '../_shared/notifications.ts';

export interface SendOrderNotificationDeps {
  getServerSecrets: () => {
    serviceRoleKey: string | null;
    internalWebhookSecret: string | null;
    expoAccessToken: string | null;
  };
  createServiceClient: () => ServiceDbClient;
  sendToExpo?: ExpoSendFn;
  sentEventKeys?: Set<string>;
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isAuthorizedServerCaller(
  req: Request,
  secrets: { serviceRoleKey: string | null; internalWebhookSecret: string | null },
): boolean {
  const authHeader = req.headers.get('Authorization')?.trim() ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const webhookSecret = req.headers.get('x-internal-secret')?.trim() ?? '';

  if (
    secrets.serviceRoleKey &&
    bearerToken &&
    timingSafeEqualString(bearerToken, secrets.serviceRoleKey)
  ) {
    return true;
  }

  if (
    secrets.internalWebhookSecret &&
    webhookSecret &&
    timingSafeEqualString(webhookSecret, secrets.internalWebhookSecret)
  ) {
    return true;
  }

  return false;
}

export async function handleSendOrderNotificationRequest(
  req: Request,
  deps: SendOrderNotificationDeps,
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are allowed.', 405);
  }

  const secrets = deps.getServerSecrets();
  if (!isAuthorizedServerCaller(req, secrets)) {
    return errorResponse(
      'UNAUTHORIZED_NOTIFICATION_CALLER',
      'Server authorization is required to dispatch order notifications.',
      401,
    );
  }

  let body: {
    order_id?: string;
    new_status?: string;
    old_status?: string | null;
    history_id?: string | null;
  };

  try {
    body = await req.json();
  } catch {
    return errorResponse('INVALID_JSON', 'Request body must be valid JSON.');
  }

  if (!body.order_id || !UUID_REGEX.test(body.order_id)) {
    return errorResponse('INVALID_ORDER_ID', 'A valid order UUID is required.');
  }

  if (
    !body.new_status ||
    !SUPPORTED_NOTIFICATION_ORDER_STATUSES.includes(body.new_status as NotificationOrderStatus)
  ) {
    return errorResponse('INVALID_STATUS', 'Unsupported order status for notification.');
  }

  try {
    const serviceClient = deps.createServiceClient();
    const result = await dispatchOrderStatusNotification({
      serviceClient,
      orderId: body.order_id,
      newStatus: body.new_status as NotificationOrderStatus,
      oldStatus: body.old_status ?? null,
      historyId: body.history_id ?? null,
      expoAccessToken: secrets.expoAccessToken,
      sendToExpo: deps.sendToExpo,
      sentEventKeys: deps.sentEventKeys,
    });

    if (result.reason === 'status_mismatch') {
      return errorResponse(
        'STATUS_MISMATCH',
        'Requested notification status does not match persisted order status.',
        409,
      );
    }

    return jsonResponse(result, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process notification.';
    const status = message.includes('not found') ? 404 : 500;
    return errorResponse('NOTIFICATION_DISPATCH_FAILED', message, status);
  }
}
