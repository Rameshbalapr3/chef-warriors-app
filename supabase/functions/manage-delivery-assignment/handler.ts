import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  calculateHaversineKm,
  canOrderAcceptDeliveryAssignment,
  estimateDeliveryMinutesFromDistance,
  extractCoordinatePair,
} from '../_shared/deliveryWorkflow.ts';
import {
  dispatchDeliveryNotification,
  type GenericExpoSendFn,
} from '../_shared/notifications.ts';

export interface ManageDeliveryAssignmentDeps {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
  getExpoAccessToken?: () => string | null;
  sendToExpo?: GenericExpoSendFn;
  sentEventKeys?: Set<string>;
}

export async function handleManageDeliveryAssignmentRequest(
  req: Request,
  deps: ManageDeliveryAssignmentDeps,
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

    const { data: callerProfile, error: profileErr } = (await serviceClient
      .from('profiles')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle()) as { data: { id: string; role: string } | null; error: unknown };

    if (profileErr) {
      console.error('Admin profile lookup failed:', profileErr);
      return errorResponse(
        'PROFILE_LOOKUP_FAILED',
        'Unable to verify administrator authorization right now.',
        500,
      );
    }

    if (!callerProfile || callerProfile.role !== 'admin') {
      return errorResponse(
        'FORBIDDEN',
        'Only authorized restaurant administrators can manage delivery assignments.',
        403,
      );
    }

    let body: {
      action?: 'assign' | 'cancel';
      order_id?: string;
      driver_id?: string;
      notes?: string | null;
      reason?: string | null;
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

    const action = body.action ?? 'assign';
    if (action !== 'assign' && action !== 'cancel') {
      return errorResponse('INVALID_ACTION', 'Supported actions are "assign" and "cancel".');
    }

    if (action === 'cancel') {
      const reason = body.reason?.trim().slice(0, 300) ?? '';
      if (reason.length < 3) {
        return errorResponse(
          'REASON_REQUIRED',
          'Please provide a cancellation reason (minimum 3 characters).',
        );
      }

      const { data: existing, error: existingErr } = (await serviceClient
        .from('delivery_assignments')
        .select('*')
        .eq('order_id', body.order_id)
        .maybeSingle()) as {
        data: {
          id: string;
          order_id: string;
          driver_id: string | null;
          status: string;
        } | null;
        error: unknown;
      };

      if (existingErr) {
        return errorResponse('ASSIGNMENT_LOOKUP_FAILED', 'Unable to load delivery assignment.', 500);
      }
      if (!existing) {
        return errorResponse('ASSIGNMENT_NOT_FOUND', 'No delivery assignment exists for this order.', 404);
      }
      if (existing.status === 'delivered' || existing.status === 'cancelled') {
        return errorResponse(
          'INVALID_DELIVERY_TRANSITION',
          `Cannot cancel delivery assignment from "${existing.status}" status.`,
          409,
        );
      }

      const nowIso = new Date().toISOString();
      const { data: updatedAssignment, error: updateErr } = (await serviceClient
        .from('delivery_assignments')
        .update({
          status: 'cancelled',
          cancelled_at: nowIso,
          cancellation_reason: reason,
        })
        .eq('id', existing.id)
        .eq('status', existing.status)
        .select('*')
        .maybeSingle()) as { data: Record<string, unknown> | null; error: unknown };

      if (updateErr || !updatedAssignment) {
        return errorResponse(
          'ASSIGNMENT_CANCEL_CONFLICT',
          'Delivery assignment status changed concurrently. Refresh and try again.',
          409,
        );
      }

      if (existing.driver_id) {
        const { data: staffRow } = (await serviceClient
          .from('delivery_staff_profiles')
          .select('availability_status, active_order_id')
          .eq('user_id', existing.driver_id)
          .maybeSingle()) as {
          data: { availability_status: string; active_order_id: string | null } | null;
        };

        if (staffRow && staffRow.active_order_id === body.order_id) {
          await serviceClient
            .from('delivery_staff_profiles')
            .update({
              availability_status:
                staffRow.availability_status === 'offline' ? 'offline' : 'available',
              active_order_id: null,
            })
            .eq('user_id', existing.driver_id);
        }
      }

      await serviceClient.from('delivery_assignment_history').insert({
        delivery_assignment_id: existing.id,
        order_id: body.order_id,
        driver_id: existing.driver_id,
        previous_driver_id: existing.driver_id,
        action: 'cancelled',
        actor_id: user.id,
        actor_role: callerProfile.role,
        reason,
      });

      await serviceClient.from('delivery_status_history').insert({
        delivery_assignment_id: existing.id,
        order_id: body.order_id,
        old_status: existing.status,
        new_status: 'cancelled',
        actor_id: user.id,
        actor_role: callerProfile.role,
        note: reason,
      });

      const { data: orderRow } = (await serviceClient
        .from('orders')
        .select('order_number')
        .eq('id', body.order_id)
        .maybeSingle()) as { data: { order_number: string } | null };

      if (existing.driver_id && orderRow?.order_number) {
        try {
          await dispatchDeliveryNotification({
            serviceClient,
            recipientUserIds: [existing.driver_id],
            event: 'assignment_cancelled',
            orderId: body.order_id,
            orderNumber: orderRow.order_number,
            assignmentId: existing.id,
            dedupSuffix: `${nowIso}`,
            reason,
            expoAccessToken: deps.getExpoAccessToken?.() ?? null,
            sendToExpo: deps.sendToExpo,
            sentEventKeys: deps.sentEventKeys,
          });
        } catch (notifyErr) {
          console.warn('Non-blocking delivery cancel notification failed:', notifyErr);
        }
      }

      return jsonResponse({ assignment: updatedAssignment, action: 'cancelled' }, 200);
    }

    // action === 'assign'
    if (!body.driver_id || !UUID_REGEX.test(body.driver_id)) {
      return errorResponse('INVALID_DRIVER_ID', 'A valid delivery staff UUID is required.');
    }

    const { data: orderRow, error: orderErr } = (await serviceClient
      .from('orders')
      .select('id, order_number, status, address_snapshot')
      .eq('id', body.order_id)
      .maybeSingle()) as {
      data: {
        id: string;
        order_number: string;
        status: string;
        address_snapshot?: { latitude?: number | null; longitude?: number | null } | null;
      } | null;
      error: unknown;
    };

    if (orderErr) {
      return errorResponse('ORDER_LOOKUP_FAILED', 'Unable to load order.', 500);
    }
    if (!orderRow) {
      return errorResponse('ORDER_NOT_FOUND', 'Order was not found.', 404);
    }

    const eligibility = canOrderAcceptDeliveryAssignment(orderRow.status);
    if (!eligibility.ok) {
      return errorResponse(eligibility.code!, eligibility.message!, 409);
    }

    const { data: settingsRow } = (await serviceClient
      .from('restaurant_settings')
      .select('latitude, longitude')
      .eq('singleton_key', true)
      .maybeSingle()) as {
      data: { latitude?: number | null; longitude?: number | null } | null;
    };

    let estimatedDistanceKm: number | null = null;
    let estimatedEtaMinutes: number | null = null;
    const restCoords = extractCoordinatePair(settingsRow?.latitude, settingsRow?.longitude);
    const destCoords = extractCoordinatePair(
      orderRow.address_snapshot?.latitude,
      orderRow.address_snapshot?.longitude,
    );

    if (restCoords && destCoords) {
      estimatedDistanceKm = calculateHaversineKm(
        restCoords.latitude,
        restCoords.longitude,
        destCoords.latitude,
        destCoords.longitude,
      );
      estimatedEtaMinutes = estimateDeliveryMinutesFromDistance(estimatedDistanceKm);
    }

    if (typeof serviceClient.rpc !== 'function') {
      return errorResponse(
        'ASSIGNMENT_RPC_UNAVAILABLE',
        'Atomic delivery assignment RPC is unavailable.',
        500,
      );
    }

    const { data: rpcData, error: rpcErr } = (await serviceClient.rpc(
      'assign_delivery_driver_atomic',
      {
        p_order_id: body.order_id,
        p_driver_id: body.driver_id,
        p_actor_id: user.id,
        p_actor_role: callerProfile.role,
        p_notes: body.notes?.trim().slice(0, 300) || null,
        p_estimated_distance_km: estimatedDistanceKm,
        p_estimated_eta_minutes: estimatedEtaMinutes,
      },
    )) as {
      data:
        | Array<{
            assigned?: boolean;
            code?: string;
            message?: string;
            assignment_id?: string | null;
            previous_driver_id?: string | null;
            action?: string | null;
          }>
        | {
            assigned?: boolean;
            code?: string;
            message?: string;
            assignment_id?: string | null;
            previous_driver_id?: string | null;
            action?: string | null;
          }
        | null;
      error: unknown;
    };

    if (rpcErr) {
      console.error('assign_delivery_driver_atomic RPC failed:', rpcErr);
      return errorResponse('ASSIGNMENT_FAILED', 'Unable to assign delivery partner right now.', 500);
    }

    const rpcResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!rpcResult?.assigned || !rpcResult.assignment_id) {
      const code = rpcResult?.code || 'ASSIGNMENT_REJECTED';
      const status = code === 'ORDER_NOT_FOUND' ? 404 : code === 'INVALID_INPUT' ? 400 : 409;
      return errorResponse(
        code,
        rpcResult?.message || 'Unable to assign delivery partner.',
        status,
      );
    }

    const { data: savedAssignment } = (await serviceClient
      .from('delivery_assignments')
      .select('*')
      .eq('id', rpcResult.assignment_id)
      .maybeSingle()) as { data: Record<string, unknown> | null };

    try {
      await dispatchDeliveryNotification({
        serviceClient,
        recipientUserIds: [body.driver_id],
        event: 'delivery_assigned',
        orderId: orderRow.id,
        orderNumber: orderRow.order_number,
        assignmentId: rpcResult.assignment_id,
        dedupSuffix: `${String(savedAssignment?.attempt_count ?? 1)}`,
        expoAccessToken: deps.getExpoAccessToken?.() ?? null,
        sendToExpo: deps.sendToExpo,
        sentEventKeys: deps.sentEventKeys,
      });
    } catch (notifyErr) {
      console.warn('Non-blocking delivery assignment notification failed:', notifyErr);
    }

    return jsonResponse(
      {
        assignment: savedAssignment,
        action: rpcResult.action ?? 'assigned',
        previous_driver_id: rpcResult.previous_driver_id ?? null,
      },
      200,
    );
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Unauthorized', 401);
    }
    console.error('manage-delivery-assignment error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to process delivery assignment.', 500);
  }
}
