import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  SUPPORTED_NOTIFICATION_ORDER_STATUSES,
  dispatchOrderStatusNotification,
  type ExpoSendFn,
  type NotificationOrderStatus,
} from '../_shared/notifications.ts';
import {
  isStaffRole,
  validateStatusTransition,
  type OrderStatus,
} from '../_shared/orderWorkflow.ts';

export interface UpdateOrderStatusDeps {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
  getExpoAccessToken?: () => string | null;
  sendToExpo?: ExpoSendFn;
  sentEventKeys?: Set<string>;
}

const TIMESTAMP_COLUMN_BY_STATUS: Partial<Record<OrderStatus, string>> = {
  accepted: 'accepted_at',
  preparing: 'preparing_at',
  ready_for_pickup: 'ready_at',
  out_for_delivery: 'out_for_delivery_at',
  delivered: 'delivered_at',
  cancelled: 'cancelled_at',
  rejected: 'cancelled_at',
};

export async function handleUpdateOrderStatusRequest(
  req: Request,
  deps: UpdateOrderStatusDeps,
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

    // Verify staff role strictly from database profile (never trust client claims)
    const { data: callerProfile, error: profileErr } = (await serviceClient
      .from('profiles')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle()) as { data: { id: string; role: string } | null; error: unknown };

    if (profileErr) {
      console.error('Staff profile lookup failed:', profileErr);
      return errorResponse(
        'PROFILE_LOOKUP_FAILED',
        'Unable to verify staff authorization right now.',
        500,
      );
    }

    if (!callerProfile || !isStaffRole(callerProfile.role)) {
      return errorResponse(
        'FORBIDDEN',
        'Only authorized restaurant admin or kitchen staff can update order status.',
        403,
      );
    }

    let body: {
      order_id?: string;
      new_status?: string;
      reason?: string | null;
      note?: string | null;
    };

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

    const requestedStatus = body.new_status as OrderStatus | undefined;
    if (!requestedStatus) {
      return errorResponse('INVALID_STATUS', 'Target order status is required.');
    }

    const { data: existingOrder, error: orderErr } = (await serviceClient
      .from('orders')
      .select('*')
      .eq('id', body.order_id)
      .maybeSingle()) as {
      data: {
        id: string;
        user_id: string;
        order_number: string;
        status: OrderStatus;
        payment_method: string;
        payment_status: string;
      } | null;
      error: unknown;
    };

    if (orderErr) {
      console.error('Order lookup failed:', orderErr);
      return errorResponse('ORDER_LOOKUP_FAILED', 'Unable to load order right now.', 500);
    }

    if (!existingOrder) {
      return errorResponse('ORDER_NOT_FOUND', 'Order was not found.', 404);
    }

    const reasonText = body.reason?.trim().slice(0, 300) || null;
    const noteText = body.note?.trim().slice(0, 300) || reasonText || null;

    const transitionCheck = validateStatusTransition({
      role: callerProfile.role,
      currentStatus: existingOrder.status,
      nextStatus: requestedStatus,
      reason: reasonText,
    });

    if (!transitionCheck.ok) {
      return errorResponse(
        transitionCheck.code,
        transitionCheck.message,
        transitionCheck.status,
      );
    }

    // Prevent Admin from bypassing an active Delivery Staff assignment / OTP handoff (strict fail-closed)
    if (requestedStatus === 'out_for_delivery' || requestedStatus === 'delivered') {
      try {
        const { data: activeAssign, error: assignCheckErr } = (await serviceClient
          .from('delivery_assignments')
          .select('id, status, driver_id')
          .eq('order_id', existingOrder.id)
          .maybeSingle()) as {
          data: { id: string; status: string; driver_id: string | null } | null;
          error: unknown;
        };

        if (assignCheckErr) {
          console.error('Active delivery assignment check failed:', assignCheckErr);
          return errorResponse(
            'DELIVERY_ASSIGNMENT_CHECK_FAILED',
            'Unable to verify active delivery assignment state right now.',
            500,
          );
        }

        if (
          activeAssign &&
          activeAssign.status !== 'cancelled' &&
          activeAssign.status !== 'rejected' &&
          activeAssign.status !== 'pending_assignment'
        ) {
          return errorResponse(
            'ACTIVE_DELIVERY_ASSIGNMENT_EXISTS',
            'This order has an active Delivery Staff assignment. Use the Delivery Management workflow and customer OTP verification instead of updating order status directly.',
            409,
          );
        }
      } catch (assignCheckErr) {
        console.error('Active delivery assignment check threw:', assignCheckErr);
        return errorResponse(
          'DELIVERY_ASSIGNMENT_CHECK_FAILED',
          'Unable to verify active delivery assignment state right now.',
          500,
        );
      }
    }

    const nowIso = new Date().toISOString();
    const updateFields: Record<string, unknown> = {
      status: requestedStatus,
    };

    const tsCol = TIMESTAMP_COLUMN_BY_STATUS[requestedStatus];
    if (tsCol) {
      updateFields[tsCol] = nowIso;
    }
    if (requestedStatus === 'rejected') {
      updateFields.rejection_reason = reasonText;
    }
    if (requestedStatus === 'cancelled' && reasonText) {
      updateFields.cancellation_reason = reasonText;
    }
    const shouldCollectCod =
      requestedStatus === 'delivered' &&
      existingOrder.payment_method === 'cod' &&
      existingOrder.payment_status === 'cod_pending';

    if (shouldCollectCod) {
      updateFields.payment_status = 'cod_collected';
    }

    // Optimistic concurrency guard ensures stale status reads cannot double-transition
    const { data: updatedOrder, error: updateErr } = (await serviceClient
      .from('orders')
      .update(updateFields)
      .eq('id', existingOrder.id)
      .eq('status', existingOrder.status)
      .select('*, order_items(*)')
      .maybeSingle()) as {
      data: Record<string, unknown> | null;
      error: unknown;
    };

    if (updateErr) {
      return errorResponse('ORDER_UPDATE_FAILED', 'Unable to update order status.', 500);
    }

    if (!updatedOrder) {
      return errorResponse(
        'CONCURRENT_STATUS_CONFLICT',
        'Order status was updated by another staff member. Refresh and try again.',
        409,
      );
    }

    if (shouldCollectCod) {
      const { error: paymentErr } = await serviceClient
        .from('payments')
        .update({ status: 'cod_collected' })
        .eq('order_id', existingOrder.id)
        .eq('provider', 'cod')
        .eq('status', 'cod_pending');

      if (paymentErr) {
        console.error('COD payment update failed:', paymentErr);
        return errorResponse(
          'PAYMENT_UPDATE_FAILED',
          'Order status updated, but COD payment collection record failed to update.',
          500,
        );
      }
    }

    const { data: insertedHistory, error: historyErr } = (await serviceClient
      .from('order_status_history')
      .insert({
        order_id: existingOrder.id,
        old_status: existingOrder.status,
        new_status: requestedStatus,
        actor_id: user.id,
        actor_role: callerProfile.role,
        note: noteText ?? `Status updated to ${requestedStatus} by ${callerProfile.role}`,
      })
      .select('id')
      .maybeSingle()) as { data: { id: string } | null; error: unknown };

    if (historyErr) {
      return errorResponse(
        'ORDER_HISTORY_FAILED',
        'Order updated, but status history recording failed.',
        500,
      );
    }

    // Keep any active delivery assignment in sync when an order is cancelled or rejected
    if (requestedStatus === 'cancelled' || requestedStatus === 'rejected') {
      try {
        const { data: activeAssign } = (await serviceClient
          .from('delivery_assignments')
          .select('id, driver_id, status')
          .eq('order_id', existingOrder.id)
          .maybeSingle()) as {
          data: { id: string; driver_id: string | null; status: string } | null;
        };

        if (
          activeAssign &&
          activeAssign.status !== 'delivered' &&
          activeAssign.status !== 'cancelled'
        ) {
          await serviceClient
            .from('delivery_assignments')
            .update({
              status: 'cancelled',
              cancelled_at: nowIso,
              cancellation_reason: noteText ?? `Order ${requestedStatus} by ${callerProfile.role}`,
            })
            .eq('id', activeAssign.id);

          if (activeAssign.driver_id) {
            const { data: staffRow } = (await serviceClient
              .from('delivery_staff_profiles')
              .select('availability_status, active_order_id')
              .eq('user_id', activeAssign.driver_id)
              .maybeSingle()) as {
              data: { availability_status: string; active_order_id: string | null } | null;
            };
            if (staffRow && staffRow.active_order_id === existingOrder.id) {
              await serviceClient
                .from('delivery_staff_profiles')
                .update({
                  availability_status:
                    staffRow.availability_status === 'offline' ? 'offline' : 'available',
                  active_order_id: null,
                })
                .eq('user_id', activeAssign.driver_id);
            }
          }

          await serviceClient.from('delivery_assignment_history').insert({
            delivery_assignment_id: activeAssign.id,
            order_id: existingOrder.id,
            driver_id: activeAssign.driver_id,
            previous_driver_id: activeAssign.driver_id,
            action: 'cancelled',
            actor_id: user.id,
            actor_role: callerProfile.role,
            reason: noteText ?? `Order ${requestedStatus}`,
          });

          await serviceClient.from('delivery_status_history').insert({
            delivery_assignment_id: activeAssign.id,
            order_id: existingOrder.id,
            old_status: activeAssign.status,
            new_status: 'cancelled',
            actor_id: user.id,
            actor_role: callerProfile.role,
            note: noteText ?? `Order ${requestedStatus}`,
          });
        }

        // Immediately expire any unverified delivery OTP secrets when an order is cancelled or rejected
        await serviceClient
          .from('delivery_otp_secrets')
          .update({ expires_at: nowIso })
          .eq('order_id', existingOrder.id);
      } catch (syncErr) {
        console.warn('Non-blocking delivery assignment cancellation sync warning:', syncErr);
      }
    }

    let notificationResult: {
      sentCount: number;
      deduplicated: boolean;
      reason?: string;
    } | null = null;

    if (
      SUPPORTED_NOTIFICATION_ORDER_STATUSES.includes(
        requestedStatus as NotificationOrderStatus,
      )
    ) {
      try {
        notificationResult = await dispatchOrderStatusNotification({
          serviceClient,
          orderId: existingOrder.id,
          newStatus: requestedStatus as NotificationOrderStatus,
          oldStatus: existingOrder.status,
          historyId: insertedHistory?.id ?? null,
          expoAccessToken: deps.getExpoAccessToken?.() ?? null,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } catch (notifyErr) {
        console.warn('Non-blocking customer push notification error:', notifyErr);
      }
    }

    return jsonResponse({
      order: updatedOrder,
      previous_status: existingOrder.status,
      new_status: requestedStatus,
      actor_id: user.id,
      actor_role: callerProfile.role,
      notification: notificationResult,
    });
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse(
        'UNAUTHORIZED',
        err instanceof Error ? err.message : 'Authentication required.',
        401,
      );
    }
    console.error('update-order-status error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to update order status right now.', 500);
  }
}
