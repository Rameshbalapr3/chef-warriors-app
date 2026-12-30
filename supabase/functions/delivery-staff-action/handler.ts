import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  ACTIVE_DELIVERY_STATUSES,
  encryptOtpForCustomer,
  generateDeliveryOtp,
  generateOtpSalt,
  hashDeliveryOtp,
  isDeliveryRole,
  resolveDeliveryOtpSecret,
  validateDeliveryStaffTransition,
  type DeliveryAssignmentStatus,
  type DeliveryAvailabilityStatus,
} from '../_shared/deliveryWorkflow.ts';
import {
  dispatchDeliveryNotification,
  dispatchOrderStatusNotification,
  type ExpoSendFn,
  type GenericExpoSendFn,
} from '../_shared/notifications.ts';

export type DeliveryStaffActionType =
  | 'set_availability'
  | 'accept'
  | 'reject'
  | 'reached_restaurant'
  | 'picked_up'
  | 'out_for_delivery'
  | 'reached_customer'
  | 'resend_otp'
  | 'complete_with_otp'
  | 'mark_failed';

export interface DeliveryStaffActionDeps {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
  getOtpEncryptionSecret: () => string | null;
  getExpoAccessToken?: () => string | null;
  sendToExpo?: GenericExpoSendFn;
  sentEventKeys?: Set<string>;
}

const ACTION_TO_TARGET_STATUS: Partial<Record<DeliveryStaffActionType, DeliveryAssignmentStatus>> = {
  accept: 'accepted',
  reject: 'rejected',
  reached_restaurant: 'reached_restaurant',
  picked_up: 'picked_up',
  out_for_delivery: 'out_for_delivery',
  reached_customer: 'reached_customer',
  complete_with_otp: 'delivered',
  mark_failed: 'failed',
};

const OTP_TTL_HOURS = 4;

async function getActiveAdminUserIds(serviceClient: ServiceDbClient): Promise<string[]> {
  const { data } = (await serviceClient
    .from('profiles')
    .select('id')
    .eq('role', 'admin')) as { data: Array<{ id: string }> | null };
  return (data ?? []).map((row) => row.id);
}

export async function handleDeliveryStaffActionRequest(
  req: Request,
  deps: DeliveryStaffActionDeps,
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
      .select('id, role, full_name')
      .eq('id', user.id)
      .maybeSingle()) as {
      data: { id: string; role: string; full_name: string | null } | null;
      error: unknown;
    };

    if (profileErr) {
      return errorResponse(
        'PROFILE_LOOKUP_FAILED',
        'Unable to verify delivery staff permissions right now.',
        500,
      );
    }

    if (!callerProfile || !isDeliveryRole(callerProfile.role)) {
      return errorResponse(
        'FORBIDDEN',
        'Only authorized delivery staff can perform delivery actions.',
        403,
      );
    }

    const { data: staffProfile } = (await serviceClient
      .from('delivery_staff_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()) as {
      data: {
        user_id: string;
        availability_status: DeliveryAvailabilityStatus;
        is_active: boolean;
        active_order_id: string | null;
      } | null;
    };

    if (staffProfile && !staffProfile.is_active) {
      return errorResponse(
        'STAFF_INACTIVE',
        'Your delivery staff account is currently inactive. Contact restaurant admin.',
        403,
      );
    }

    let body: {
      action?: DeliveryStaffActionType;
      order_id?: string;
      availability_status?: 'offline' | 'available';
      reason?: string | null;
      note?: string | null;
      otp?: string | null;
      latitude?: number | null;
      longitude?: number | null;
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

    if (!body.action) {
      return errorResponse('INVALID_ACTION', 'Delivery action is required.');
    }

    const nowIso = new Date().toISOString();

    if (body.action === 'set_availability') {
      const targetAvail = body.availability_status;
      if (targetAvail !== 'offline' && targetAvail !== 'available') {
        return errorResponse(
          'INVALID_AVAILABILITY',
          'Availability can only be toggled between "available" and "offline".',
        );
      }

      const { data: activeAssignments } = (await serviceClient
        .from('delivery_assignments')
        .select('id, order_id, status')
        .eq('driver_id', user.id)
        .in('status', Array.from(ACTIVE_DELIVERY_STATUSES))) as {
        data: Array<{ id: string; order_id: string; status: string }> | null;
      };

      if (targetAvail === 'offline' && activeAssignments && activeAssignments.length > 0) {
        return errorResponse(
          'ACTIVE_DELIVERY_IN_PROGRESS',
          'Complete or resolve your active delivery before going offline.',
          409,
        );
      }

      if (staffProfile) {
        const { data: updatedStaff, error: staffUpdateErr } = (await serviceClient
          .from('delivery_staff_profiles')
          .update({ availability_status: targetAvail, last_active_at: nowIso })
          .eq('user_id', user.id)
          .select('*')
          .single()) as { data: Record<string, unknown> | null; error: unknown };

        if (staffUpdateErr || !updatedStaff) {
          return errorResponse('AVAILABILITY_UPDATE_FAILED', 'Unable to update availability.', 500);
        }
        return jsonResponse({ staff_profile: updatedStaff }, 200);
      }

      const { data: insertedStaff, error: insertStaffErr } = (await serviceClient
        .from('delivery_staff_profiles')
        .insert({
          user_id: user.id,
          availability_status: targetAvail,
          is_active: true,
          last_active_at: nowIso,
        })
        .select('*')
        .single()) as { data: Record<string, unknown> | null; error: unknown };

      if (insertStaffErr || !insertedStaff) {
        return errorResponse('AVAILABILITY_UPDATE_FAILED', 'Unable to update availability.', 500);
      }
      return jsonResponse({ staff_profile: insertedStaff }, 200);
    }

    const nextStatus = body.action === 'resend_otp' ? 'delivered' : ACTION_TO_TARGET_STATUS[body.action];
    if (!nextStatus) {
      return errorResponse('INVALID_ACTION', 'Unsupported delivery staff action.');
    }

    if (!body.order_id || !UUID_REGEX.test(body.order_id)) {
      return errorResponse('INVALID_ORDER_ID', 'A valid order UUID is required.');
    }

    const { data: assignment, error: assignErr } = (await serviceClient
      .from('delivery_assignments')
      .select('*')
      .eq('order_id', body.order_id)
      .maybeSingle()) as {
      data: {
        id: string;
        order_id: string;
        driver_id: string | null;
        status: DeliveryAssignmentStatus;
        attempt_count: number;
      } | null;
      error: unknown;
    };

    if (assignErr) {
      return errorResponse('ASSIGNMENT_LOOKUP_FAILED', 'Unable to load delivery assignment.', 500);
    }

    if (!assignment) {
      return errorResponse('ASSIGNMENT_NOT_FOUND', 'Delivery assignment was not found.', 404);
    }

    if (assignment.driver_id !== user.id) {
      return errorResponse(
        'FORBIDDEN_NOT_ASSIGNED_DRIVER',
        'You can only access and update deliveries assigned to you.',
        403,
      );
    }

    const { data: orderRow, error: orderErr } = (await serviceClient
      .from('orders')
      .select('id, user_id, order_number, status, payment_method, payment_status')
      .eq('id', body.order_id)
      .maybeSingle()) as {
      data: {
        id: string;
        user_id: string;
        order_number: string;
        status: string;
        payment_method: string;
        payment_status: string;
      } | null;
      error: unknown;
    };

    if (orderErr || !orderRow) {
      return errorResponse('ORDER_NOT_FOUND', 'Associated order was not found.', 404);
    }

    // Allow the assigned driver to trigger OTP regeneration directly at the customer's doorstep
    // without ever exposing the plaintext OTP to the driver.
    if (body.action === 'resend_otp') {
      if (
        orderRow.status !== 'out_for_delivery' ||
        (assignment.status !== 'out_for_delivery' && assignment.status !== 'reached_customer')
      ) {
        return errorResponse(
          'OTP_RESEND_NOT_ALLOWED',
          'OTP can only be resent while the order is out for delivery.',
          409,
        );
      }

      const secretKey = resolveDeliveryOtpSecret(deps.getOtpEncryptionSecret());
      if (!secretKey) {
        return errorResponse(
          'OTP_SECRET_UNCONFIGURED',
          'Delivery OTP encryption secret is not configured on the server.',
          503,
        );
      }

      const freshOtp = generateDeliveryOtp(6);
      const otpSalt = generateOtpSalt();
      const otpHash = hashDeliveryOtp(freshOtp, otpSalt);
      const otpCiphertext = encryptOtpForCustomer({
        otp: freshOtp,
        assignmentId: assignment.id,
        orderId: orderRow.id,
        serverSecret: secretKey,
      });
      const expiresAt = new Date(Date.now() + OTP_TTL_HOURS * 60 * 60 * 1000).toISOString();

      const { error: upsertErr } = await serviceClient.from('delivery_otp_secrets').upsert(
        {
          delivery_assignment_id: assignment.id,
          order_id: orderRow.id,
          otp_hash: otpHash,
          otp_salt: otpSalt,
          otp_ciphertext: otpCiphertext,
          expires_at: expiresAt,
          attempts: 0,
          max_attempts: 5,
          verified_at: null,
        },
        { onConflict: 'delivery_assignment_id' },
      );

      if (upsertErr) {
        return errorResponse('OTP_RESEND_FAILED', 'Unable to resend delivery OTP right now.', 500);
      }

      await serviceClient
        .from('delivery_assignments')
        .update({ otp_expires_at: expiresAt, otp_verified_at: null })
        .eq('id', assignment.id);

      return jsonResponse(
        {
          resent: true,
          expires_at: expiresAt,
          message: 'A new Delivery OTP has been sent to the customer tracking screen.',
        },
        200,
      );
    }

    const previousAssignmentStatus = assignment.status;
    const previousOrderStatus = orderRow.status;

    const reasonText = body.reason?.trim().slice(0, 300) || null;
    const noteText = body.note?.trim().slice(0, 300) || reasonText || null;

    const transitionCheck = validateDeliveryStaffTransition({
      currentStatus: previousAssignmentStatus,
      nextStatus,
      orderStatus: previousOrderStatus,
      reason: reasonText,
    });

    if (!transitionCheck.ok) {
      return errorResponse(
        transitionCheck.code,
        transitionCheck.message,
        transitionCheck.status,
      );
    }

    // Atomic transactional OTP verification + completion via PostgreSQL RPC
    if (body.action === 'complete_with_otp') {
      const providedOtp = body.otp?.trim() ?? '';
      if (!/^\d{6}$/.test(providedOtp)) {
        return errorResponse('INVALID_OTP_FORMAT', 'Please enter the 6-digit delivery OTP.');
      }

      if (typeof serviceClient.rpc !== 'function') {
        return errorResponse(
          'OTP_RPC_UNAVAILABLE',
          'Atomic OTP verification RPC is unavailable.',
          500,
        );
      }

      const { data: rpcData, error: rpcErr } = (await serviceClient.rpc(
        'verify_and_complete_delivery_with_otp',
        {
          p_order_id: orderRow.id,
          p_driver_id: user.id,
          p_otp: providedOtp,
          p_note: noteText,
          p_latitude: typeof body.latitude === 'number' ? body.latitude : null,
          p_longitude: typeof body.longitude === 'number' ? body.longitude : null,
        },
      )) as {
        data:
          | Array<{
              completed?: boolean;
              code?: string;
              http_status?: number;
              message?: string;
              attempts_remaining?: number | null;
              old_order_status?: string | null;
              order_history_id?: string | null;
            }>
          | {
              completed?: boolean;
              code?: string;
              http_status?: number;
              message?: string;
              attempts_remaining?: number | null;
              old_order_status?: string | null;
              order_history_id?: string | null;
            }
          | null;
        error: unknown;
      };

      if (rpcErr) {
        console.error('verify_and_complete_delivery_with_otp RPC failed:', rpcErr);
        return errorResponse(
          'DELIVERY_COMPLETION_FAILED',
          'Unable to complete delivery right now.',
          500,
        );
      }

      const rpcResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!rpcResult?.completed) {
        const errCode = rpcResult?.code || 'INVALID_DELIVERY_OTP';
        const errStatus = typeof rpcResult?.http_status === 'number' ? rpcResult.http_status : 400;
        const details =
          typeof rpcResult?.attempts_remaining === 'number'
            ? { attempts_remaining: rpcResult.attempts_remaining }
            : undefined;
        return errorResponse(
          errCode,
          rpcResult?.message || 'Unable to verify delivery OTP.',
          errStatus,
          details,
        );
      }

      const { data: finalizedAssignment } = (await serviceClient
        .from('delivery_assignments')
        .select('*')
        .eq('id', assignment.id)
        .maybeSingle()) as { data: Record<string, unknown> | null };

      const expoAccessToken = deps.getExpoAccessToken?.() ?? null;
      try {
        await dispatchOrderStatusNotification({
          serviceClient,
          orderId: orderRow.id,
          newStatus: 'delivered',
          oldStatus: rpcResult.old_order_status ?? previousOrderStatus,
          historyId: rpcResult.order_history_id ?? null,
          expoAccessToken,
          sendToExpo: deps.sendToExpo as unknown as ExpoSendFn,
          sentEventKeys: deps.sentEventKeys,
        });
      } catch (notifyErr) {
        console.warn('Non-blocking delivery completion notification failed:', notifyErr);
      }

      return jsonResponse(
        {
          assignment: finalizedAssignment ?? { ...assignment, status: 'delivered' },
          order_status: 'delivered',
        },
        200,
      );
    }

    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
    };

    if (nextStatus === 'accepted') {
      updatePayload.accepted_at = nowIso;
    } else if (nextStatus === 'rejected') {
      updatePayload.rejected_at = nowIso;
      updatePayload.rejection_reason = reasonText;
    } else if (nextStatus === 'reached_restaurant') {
      updatePayload.reached_restaurant_at = nowIso;
    } else if (nextStatus === 'picked_up') {
      updatePayload.picked_up_at = nowIso;
    } else if (nextStatus === 'out_for_delivery') {
      const secretKey = resolveDeliveryOtpSecret(deps.getOtpEncryptionSecret());
      if (!secretKey) {
        return errorResponse(
          'OTP_SECRET_UNCONFIGURED',
          'Delivery OTP encryption secret is not configured on the server.',
          503,
        );
      }
      const generatedPlainOtp = generateDeliveryOtp(6);
      const otpSalt = generateOtpSalt();
      const otpHash = hashDeliveryOtp(generatedPlainOtp, otpSalt);
      const otpCiphertext = encryptOtpForCustomer({
        otp: generatedPlainOtp,
        assignmentId: assignment.id,
        orderId: orderRow.id,
        serverSecret: secretKey,
      });
      const expiresAt = new Date(Date.now() + OTP_TTL_HOURS * 60 * 60 * 1000).toISOString();

      const { error: upsertOtpErr } = await serviceClient.from('delivery_otp_secrets').upsert(
        {
          delivery_assignment_id: assignment.id,
          order_id: orderRow.id,
          otp_hash: otpHash,
          otp_salt: otpSalt,
          otp_ciphertext: otpCiphertext,
          expires_at: expiresAt,
          attempts: 0,
          max_attempts: 5,
          verified_at: null,
        },
        { onConflict: 'delivery_assignment_id' },
      );

      if (upsertOtpErr) {
        return errorResponse('OTP_INIT_FAILED', 'Unable to initialize delivery verification OTP.', 500);
      }

      updatePayload.out_for_delivery_at = nowIso;
      updatePayload.otp_required = true;
      updatePayload.otp_expires_at = expiresAt;
      updatePayload.otp_verified_at = null;
    } else if (nextStatus === 'reached_customer') {
      updatePayload.reached_customer_at = nowIso;
    } else if (nextStatus === 'delivered') {
      updatePayload.delivered_at = nowIso;
      updatePayload.otp_verified_at = nowIso;
      if (noteText) {
        updatePayload.delivery_proof_note = noteText;
      }
    } else if (nextStatus === 'failed') {
      updatePayload.failed_at = nowIso;
      updatePayload.failure_reason = reasonText;
    }

    // Optimistic concurrency guard prevents duplicate/raced transitions
    const { data: updatedAssignment, error: updateErr } = (await serviceClient
      .from('delivery_assignments')
      .update(updatePayload)
      .eq('id', assignment.id)
      .eq('status', previousAssignmentStatus)
      .eq('driver_id', user.id)
      .select('*')
      .maybeSingle()) as { data: Record<string, unknown> | null; error: unknown };

    if (updateErr) {
      return errorResponse('DELIVERY_UPDATE_FAILED', 'Unable to update delivery status.', 500);
    }

    if (!updatedAssignment) {
      return errorResponse(
        'CONCURRENT_DELIVERY_CONFLICT',
        'Delivery status changed concurrently. Refresh and try again.',
        409,
      );
    }

    // Synchronize orders + payments + order_status_history when crossing customer-visible milestones
    let orderHistoryId: string | null = null;
    if (nextStatus === 'out_for_delivery' && previousOrderStatus !== 'out_for_delivery') {
      const { data: updatedOrder, error: orderUpdateErr } = (await serviceClient
        .from('orders')
        .update({ status: 'out_for_delivery', out_for_delivery_at: nowIso })
        .eq('id', orderRow.id)
        .eq('status', previousOrderStatus)
        .select('id')
        .maybeSingle()) as { data: { id: string } | null; error: unknown };

      if (orderUpdateErr || !updatedOrder) {
        return errorResponse(
          'ORDER_SYNC_CONFLICT',
          'Order status changed concurrently while dispatching delivery.',
          409,
        );
      }

      const { data: histRow } = (await serviceClient
        .from('order_status_history')
        .insert({
          order_id: orderRow.id,
          old_status: previousOrderStatus,
          new_status: 'out_for_delivery',
          actor_id: user.id,
          actor_role: callerProfile.role,
          note: 'Picked up and out for delivery with assigned delivery partner.',
        })
        .select('id')
        .maybeSingle()) as { data: { id: string } | null };

      orderHistoryId = histRow?.id ?? null;
    } else if (nextStatus === 'delivered' && previousOrderStatus !== 'delivered') {
      const shouldCollectCod =
        orderRow.payment_method === 'cod' && orderRow.payment_status === 'cod_pending';
      const orderPatch: Record<string, unknown> = {
        status: 'delivered',
        delivered_at: nowIso,
      };
      if (shouldCollectCod) {
        orderPatch.payment_status = 'cod_collected';
      }

      const { error: orderUpdateErr } = await serviceClient
        .from('orders')
        .update(orderPatch)
        .eq('id', orderRow.id)
        .eq('status', previousOrderStatus);

      if (orderUpdateErr) {
        return errorResponse(
          'ORDER_SYNC_FAILED',
          'Delivery verified, but order completion failed to update.',
          500,
        );
      }

      if (shouldCollectCod) {
        await serviceClient
          .from('payments')
          .update({ status: 'cod_collected' })
          .eq('order_id', orderRow.id)
          .eq('provider', 'cod')
          .eq('status', 'cod_pending');
      }

      const { data: histRow } = (await serviceClient
        .from('order_status_history')
        .insert({
          order_id: orderRow.id,
          old_status: previousOrderStatus,
          new_status: 'delivered',
          actor_id: user.id,
          actor_role: callerProfile.role,
          note: 'Delivered and verified via customer delivery OTP.',
        })
        .select('id')
        .maybeSingle()) as { data: { id: string } | null };

      orderHistoryId = histRow?.id ?? null;
    }

    // Release driver availability on terminal assignment outcomes
    if (nextStatus === 'rejected' || nextStatus === 'delivered' || nextStatus === 'failed') {
      await serviceClient
        .from('delivery_staff_profiles')
        .update({
          availability_status:
            staffProfile?.availability_status === 'offline' ? 'offline' : 'available',
          active_order_id: null,
          last_active_at: nowIso,
        })
        .eq('user_id', user.id);

      if (nextStatus === 'rejected' || nextStatus === 'failed') {
        await serviceClient
          .from('delivery_assignment_history')
          .insert({
            delivery_assignment_id: assignment.id,
            order_id: orderRow.id,
            driver_id: user.id,
            previous_driver_id: user.id,
            action: nextStatus,
            actor_id: user.id,
            actor_role: callerProfile.role,
            reason: reasonText,
          });
      } else {
        await serviceClient.from('delivery_assignment_history').insert({
          delivery_assignment_id: assignment.id,
          order_id: orderRow.id,
          driver_id: user.id,
          previous_driver_id: null,
          action: 'completed',
          actor_id: user.id,
          actor_role: callerProfile.role,
          reason: noteText ?? 'Delivered with OTP verification',
        });
      }
    } else if (nextStatus === 'accepted') {
      await serviceClient.from('delivery_assignment_history').insert({
        delivery_assignment_id: assignment.id,
        order_id: orderRow.id,
        driver_id: user.id,
        previous_driver_id: null,
        action: 'accepted',
        actor_id: user.id,
        actor_role: callerProfile.role,
      });
    }

    // Immutable status transition audit log
    await serviceClient.from('delivery_status_history').insert({
      delivery_assignment_id: assignment.id,
      order_id: orderRow.id,
      old_status: previousAssignmentStatus,
      new_status: nextStatus,
      actor_id: user.id,
      actor_role: callerProfile.role,
      note: noteText ?? `Delivery updated to ${nextStatus}`,
      latitude: typeof body.latitude === 'number' ? body.latitude : null,
      longitude: typeof body.longitude === 'number' ? body.longitude : null,
    });

    // Safe non-blocking notification dispatch (zero OTP leakage in HTTP responses)
    const expoAccessToken = deps.getExpoAccessToken?.() ?? null;
    try {
      if (nextStatus === 'out_for_delivery') {
        await dispatchOrderStatusNotification({
          serviceClient,
          orderId: orderRow.id,
          newStatus: 'out_for_delivery',
          oldStatus: previousOrderStatus,
          historyId: orderHistoryId,
          expoAccessToken,
          sendToExpo: deps.sendToExpo as unknown as ExpoSendFn,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'delivered') {
        await dispatchOrderStatusNotification({
          serviceClient,
          orderId: orderRow.id,
          newStatus: 'delivered',
          oldStatus: previousOrderStatus,
          historyId: orderHistoryId,
          expoAccessToken,
          sendToExpo: deps.sendToExpo as unknown as ExpoSendFn,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'accepted') {
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: [orderRow.user_id],
          event: 'assignment_accepted',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'rejected') {
        const adminIds = await getActiveAdminUserIds(serviceClient);
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: adminIds,
          event: 'assignment_rejected',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          reason: reasonText,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'reached_restaurant') {
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: [orderRow.user_id],
          event: 'started_pickup',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'picked_up') {
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: [orderRow.user_id],
          event: 'order_picked_up',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'reached_customer') {
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: [orderRow.user_id],
          event: 'reached_customer',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      } else if (nextStatus === 'failed') {
        const adminIds = await getActiveAdminUserIds(serviceClient);
        await dispatchDeliveryNotification({
          serviceClient,
          recipientUserIds: [orderRow.user_id, ...adminIds],
          event: 'delivery_failed',
          orderId: orderRow.id,
          orderNumber: orderRow.order_number,
          assignmentId: assignment.id,
          dedupSuffix: `${assignment.attempt_count}`,
          reason: reasonText,
          expoAccessToken,
          sendToExpo: deps.sendToExpo,
          sentEventKeys: deps.sentEventKeys,
        });
      }
    } catch (notifyErr) {
      console.warn('Non-blocking delivery status notification failed:', notifyErr);
    }

    return jsonResponse(
      {
        assignment: updatedAssignment,
        order_status:
          nextStatus === 'out_for_delivery' || nextStatus === 'delivered'
            ? nextStatus
            : previousOrderStatus,
      },
      200,
    );
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Unauthorized', 401);
    }
    console.error('delivery-staff-action error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to process delivery action right now.', 500);
  }
}
