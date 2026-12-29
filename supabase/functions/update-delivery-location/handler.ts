import { UUID_REGEX, type ServiceDbClient } from '../_shared/checkout.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  TRACKABLE_LOCATION_DELIVERY_STATUSES,
  isDeliveryRole,
  isValidCoordinatePair,
  type DeliveryAssignmentStatus,
} from '../_shared/deliveryWorkflow.ts';

export interface UpdateDeliveryLocationDeps {
  requireAuthenticatedUser: (req: Request) => Promise<{ user: { id: string } }>;
  createServiceClient: () => ServiceDbClient;
  isAuthError: (err: unknown) => boolean;
}

const MIN_PING_INTERVAL_MS = 4000;

export async function handleUpdateDeliveryLocationRequest(
  req: Request,
  deps: UpdateDeliveryLocationDeps,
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
      return errorResponse(
        'PROFILE_LOOKUP_FAILED',
        'Unable to verify delivery staff role right now.',
        500,
      );
    }

    if (!callerProfile || !isDeliveryRole(callerProfile.role)) {
      return errorResponse(
        'FORBIDDEN',
        'Only authorized delivery staff can publish GPS location updates.',
        403,
      );
    }

    let body: {
      order_id?: string;
      latitude?: number;
      longitude?: number;
      heading?: number | null;
      speed_mps?: number | null;
      accuracy_meters?: number | null;
      recorded_at?: string | null;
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

    if (!isValidCoordinatePair(body.latitude, body.longitude)) {
      return errorResponse(
        'INVALID_COORDINATES',
        'Valid finite GPS latitude [-90, 90] and longitude [-180, 180] are required.',
      );
    }

    const { data: assignment, error: assignErr } = (await serviceClient
      .from('delivery_assignments')
      .select('id, order_id, driver_id, status')
      .eq('order_id', body.order_id)
      .maybeSingle()) as {
      data: {
        id: string;
        order_id: string;
        driver_id: string | null;
        status: DeliveryAssignmentStatus;
      } | null;
      error: unknown;
    };

    if (assignErr) {
      return errorResponse('ASSIGNMENT_LOOKUP_FAILED', 'Unable to verify delivery assignment.', 500);
    }
    if (!assignment) {
      return errorResponse('ASSIGNMENT_NOT_FOUND', 'Delivery assignment was not found.', 404);
    }
    if (assignment.driver_id !== user.id) {
      return errorResponse(
        'FORBIDDEN_NOT_ASSIGNED_DRIVER',
        'You can only stream GPS coordinates for orders assigned to you.',
        403,
      );
    }
    if (!TRACKABLE_LOCATION_DELIVERY_STATUSES.has(assignment.status)) {
      return errorResponse(
        'TRACKING_NOT_ACTIVE',
        'Location tracking is only allowed during an active accepted delivery.',
        409,
      );
    }

    const { data: orderRow } = (await serviceClient
      .from('orders')
      .select('id, status')
      .eq('id', body.order_id)
      .maybeSingle()) as { data: { id: string; status: string } | null };

    if (
      !orderRow ||
      orderRow.status === 'delivered' ||
      orderRow.status === 'cancelled' ||
      orderRow.status === 'rejected'
    ) {
      return errorResponse(
        'TRACKING_STOPPED',
        'Tracking has stopped because this order is no longer active.',
        409,
      );
    }

    // Throttle excessive writes server-side using delivery_staff_profiles.location_updated_at
    const { data: staffRow } = (await serviceClient
      .from('delivery_staff_profiles')
      .select('location_updated_at, is_active')
      .eq('user_id', user.id)
      .maybeSingle()) as {
      data: { location_updated_at: string | null; is_active: boolean } | null;
    };

    if (staffRow && !staffRow.is_active) {
      return errorResponse('STAFF_INACTIVE', 'Your delivery account is currently inactive.', 403);
    }

    const nowMs = Date.now();
    const lastPingMs = staffRow?.location_updated_at
      ? new Date(staffRow.location_updated_at).getTime()
      : 0;

    const recordedAtIso =
      body.recorded_at && !Number.isNaN(new Date(body.recorded_at).getTime())
        ? new Date(body.recorded_at).toISOString()
        : new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();

    if (lastPingMs > 0 && nowMs - lastPingMs < MIN_PING_INTERVAL_MS) {
      // Do not overwrite location_updated_at on throttled skips so the next real window persists to driver_locations.
      return jsonResponse({ throttled: true, recorded_at: recordedAtIso }, 200);
    }

    const { data: insertedLocation, error: locErr } = (await serviceClient
      .from('driver_locations')
      .insert({
        order_id: body.order_id,
        driver_id: user.id,
        latitude: body.latitude,
        longitude: body.longitude,
        heading: typeof body.heading === 'number' && Number.isFinite(body.heading) ? body.heading : null,
        speed_mps:
          typeof body.speed_mps === 'number' && Number.isFinite(body.speed_mps) && body.speed_mps >= 0
            ? body.speed_mps
            : null,
        accuracy_meters:
          typeof body.accuracy_meters === 'number' &&
          Number.isFinite(body.accuracy_meters) &&
          body.accuracy_meters >= 0
            ? body.accuracy_meters
            : null,
        recorded_at: recordedAtIso,
        expires_at: expiresAtIso,
      })
      .select('id, order_id, driver_id, latitude, longitude, recorded_at, expires_at')
      .single()) as { data: Record<string, unknown> | null; error: unknown };

    if (locErr || !insertedLocation) {
      return errorResponse('LOCATION_SAVE_FAILED', 'Unable to save delivery location.', 500);
    }

    await serviceClient
      .from('delivery_staff_profiles')
      .update({
        current_latitude: body.latitude,
        current_longitude: body.longitude,
        location_updated_at: recordedAtIso,
        last_active_at: new Date(nowMs).toISOString(),
      })
      .eq('user_id', user.id);

    return jsonResponse({ throttled: false, location: insertedLocation }, 200);
  } catch (err) {
    if (deps.isAuthError(err)) {
      return errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Unauthorized', 401);
    }
    console.error('update-delivery-location error:', err);
    return errorResponse('INTERNAL_ERROR', 'Unable to update delivery location.', 500);
  }
}
