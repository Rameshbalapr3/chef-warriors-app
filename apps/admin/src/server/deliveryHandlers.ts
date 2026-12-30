import { createClient } from '@supabase/supabase-js';

import { buildDeliveryOverview } from '@/lib/deliveryWorkflow';
import { getServerAdminSecrets } from '@/lib/env';
import { extractBearerToken, requireAdminUser, type VerifiedAdminResult } from '@/lib/requireAdminServer';
import type {
  AdminOrder,
  DeliveryAssignmentRecord,
  DeliveryStaffMember,
  DriverLocationPing,
} from '@/types/admin';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import { UUID_REGEX } from '../../../../supabase/functions/_shared/checkout.ts';
import { handleManageDeliveryAssignmentRequest } from '../../../../supabase/functions/manage-delivery-assignment/handler.ts';
import type { HandlerResult } from './catalogHandlers';

class ServerAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerAuthError';
  }
}

export interface DeliveryServerDeps {
  requireAdmin: (req: Request) => Promise<VerifiedAdminResult | { ok: false; status: number; code: string; message: string }>;
  getSecrets: () => {
    supabaseUrl: string;
    supabaseAnonKey: string;
    serviceRoleKey: string | null;
    expoAccessToken: string | null;
  };
  createUserClient: (token: string) => ServiceDbClient & {
    auth: { getUser: () => Promise<{ data: { user: { id: string } | null }; error: unknown }> };
  };
  createServiceClient: (serviceKey: string) => ServiceDbClient;
  fetchEdgeFunction?: typeof fetch;
}

export function createDefaultDeliveryServerDeps(): DeliveryServerDeps {
  return {
    requireAdmin: requireAdminUser,
    getSecrets: () => getServerAdminSecrets(),
    createUserClient: (token: string) => {
      const { supabaseUrl, supabaseAnonKey } = getServerAdminSecrets();
      return createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }) as unknown as ReturnType<DeliveryServerDeps['createUserClient']>;
    },
    createServiceClient: (serviceKey: string) => {
      const { supabaseUrl } = getServerAdminSecrets();
      return createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }) as unknown as ServiceDbClient;
    },
    fetchEdgeFunction: fetch,
  };
}

export async function handleAdminDeliveryOverviewRoute(
  req: Request,
  deps: DeliveryServerDeps = createDefaultDeliveryServerDeps(),
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) {
    return { status: auth.status, body: { error: { code: auth.code, message: auth.message } } };
  }

  const reader = (auth.serviceClient ?? auth.userClient) as unknown as ServiceDbClient;

  try {
    const [ordersRes, assignRes, profilesRes, staffProfilesRes, locRes, settingsRes] =
      await Promise.all([
        reader
          .from('orders')
          .select('*, order_items(*)')
          .order('created_at', { ascending: false })
          .limit(300),
        reader
          .from('delivery_assignments')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(300),
        reader
          .from('profiles')
          .select('id, full_name, phone, email, role')
          .eq('role', 'driver')
          .order('full_name', { ascending: true }),
        reader.from('delivery_staff_profiles').select('*'),
        reader
          .from('driver_locations')
          .select('*')
          .order('recorded_at', { ascending: false })
          .limit(300),
        reader
          .from('restaurant_settings')
          .select('latitude, longitude')
          .eq('singleton_key', true)
          .maybeSingle(),
      ]);

    if (ordersRes.error) throw ordersRes.error;
    if (assignRes.error) throw assignRes.error;
    if (profilesRes.error) throw profilesRes.error;
    if (staffProfilesRes.error) throw staffProfilesRes.error;

    const staffProfileMap = new Map<string, Record<string, unknown>>();
    for (const row of (staffProfilesRes.data ?? []) as Array<Record<string, unknown>>) {
      staffProfileMap.set(String(row.user_id), row);
    }

    const staffMembers: DeliveryStaffMember[] = (
      (profilesRes.data ?? []) as Array<{
        id: string;
        full_name: string;
        phone: string | null;
        email: string | null;
        role: DeliveryStaffMember['role'];
      }>
    ).map((p) => {
      const op = staffProfileMap.get(p.id);
      return {
        user_id: p.id,
        full_name: p.full_name || p.email || 'Delivery Partner',
        phone: p.phone,
        email: p.email,
        role: p.role,
        availability_status:
          (op?.availability_status as DeliveryStaffMember['availability_status']) ?? 'offline',
        is_active: op?.is_active !== false,
        vehicle_type: (op?.vehicle_type as string | null) ?? null,
        vehicle_number: (op?.vehicle_number as string | null) ?? null,
        active_order_id: (op?.active_order_id as string | null) ?? null,
        current_latitude: (op?.current_latitude as number | null) ?? null,
        current_longitude: (op?.current_longitude as number | null) ?? null,
        location_updated_at: (op?.location_updated_at as string | null) ?? null,
        last_active_at: (op?.last_active_at as string | null) ?? null,
      };
    });

    const latestLocationsByOrder = new Map<string, DriverLocationPing>();
    for (const ping of (locRes.data ?? []) as DriverLocationPing[]) {
      if (!latestLocationsByOrder.has(ping.order_id)) {
        latestLocationsByOrder.set(ping.order_id, ping);
      }
    }

    const overview = buildDeliveryOverview({
      orders: (ordersRes.data ?? []) as AdminOrder[],
      assignments: (assignRes.data ?? []) as DeliveryAssignmentRecord[],
      staffMembers,
      latestLocationsByOrder,
      restaurantCoords: (settingsRes.data as { latitude?: number | null; longitude?: number | null } | null) ?? null,
    });

    return { status: 200, body: { overview } };
  } catch (err) {
    console.error('Delivery overview load failed:', err);
    return {
      status: 500,
      body: {
        error: {
          code: 'DELIVERY_OVERVIEW_FAILED',
          message: 'Unable to load delivery dashboard overview right now.',
        },
      },
    };
  }
}

export async function handleAdminDeliveryAssignRoute(
  req: Request,
  deps: DeliveryServerDeps = createDefaultDeliveryServerDeps(),
): Promise<HandlerResult> {
  const secrets = deps.getSecrets();
  if (!secrets.supabaseUrl || !secrets.supabaseAnonKey) {
    return {
      status: 503,
      body: {
        error: {
          code: 'CONFIG_MISSING',
          message: 'Admin portal Supabase environment variables are missing.',
        },
      },
    };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return {
      status: 401,
      body: { error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } },
    };
  }

  if (secrets.serviceRoleKey) {
    const serviceKey = secrets.serviceRoleKey;
    const response = await handleManageDeliveryAssignmentRequest(req, {
      requireAuthenticatedUser: async (incomingReq) => {
        const bearer = extractBearerToken(incomingReq);
        if (!bearer) throw new ServerAuthError('Missing Authorization header.');
        const userClient = deps.createUserClient(bearer);
        const { data, error } = await userClient.auth.getUser();
        if (error || !data.user) {
          throw new ServerAuthError('Invalid or expired session.');
        }
        return { user: { id: data.user.id } };
      },
      createServiceClient: () => deps.createServiceClient(serviceKey),
      isAuthError: (err) => err instanceof ServerAuthError,
      getExpoAccessToken: () => secrets.expoAccessToken,
    });

    const data = (await response.json().catch(() => ({
      error: { code: 'INTERNAL_ERROR', message: 'Unable to process assignment.' },
    }))) as Record<string, unknown>;
    return { status: response.status, body: data };
  }

  // Edge proxy fallback when service_role is omitted locally
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) {
    return { status: auth.status, body: { error: { code: auth.code, message: auth.message } } };
  }

  const bodyText = await req.text();
  try {
    const fetchFn = deps.fetchEdgeFunction ?? fetch;
    const edgeRes = await fetchFn(`${secrets.supabaseUrl}/functions/v1/manage-delivery-assignment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: secrets.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      body: bodyText,
    });
    const payload = (await edgeRes.json().catch(() => ({
      error: { code: 'EDGE_FUNCTION_ERROR', message: 'Unable to manage delivery assignment.' },
    }))) as Record<string, unknown>;
    return { status: edgeRes.status, body: payload };
  } catch (err) {
    console.error('manage-delivery-assignment proxy error:', err);
    return {
      status: 502,
      body: {
        error: {
          code: 'EDGE_PROXY_FAILED',
          message: 'Unable to reach delivery assignment service right now.',
        },
      },
    };
  }
}

export async function handleAdminDeliveryStaffRoute(
  req: Request,
  deps: DeliveryServerDeps = createDefaultDeliveryServerDeps(),
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) {
    return { status: auth.status, body: { error: { code: auth.code, message: auth.message } } };
  }

  if (!auth.serviceClient) {
    return {
      status: 503,
      body: {
        error: {
          code: 'SERVICE_KEY_REQUIRED',
          message: 'SUPABASE_SERVICE_ROLE_KEY is required on the admin server to manage delivery staff.',
        },
      },
    };
  }

  const serviceClient = auth.serviceClient as unknown as ServiceDbClient;

  let body: {
    action?: 'update_staff' | string;
    user_id?: string;
    phone?: string | null;
    vehicle_type?: string | null;
    vehicle_number?: string | null;
    is_active?: boolean;
  };

  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 400, body: { error: { code: 'INVALID_JSON', message: 'JSON object required.' } } };
    }
    body = parsed as typeof body;
  } catch {
    return { status: 400, body: { error: { code: 'INVALID_JSON', message: 'Invalid JSON.' } } };
  }

  const action = body.action ?? 'update_staff';
  const vehicleType = body.vehicle_type?.trim().slice(0, 40) || null;
  const vehicleNumber = body.vehicle_number?.trim().toUpperCase().slice(0, 30) || null;

  if (action === 'promote_by_email') {
    return {
      status: 403,
      body: {
        error: {
          code: 'ROLE_PROVISIONING_RESTRICTED',
          message:
            'Delivery Staff role provisioning is restricted to Supabase Dashboard (assign canonical "driver" role there).',
        },
      },
    };
  }

  if (action === 'update_staff') {
    if (!body.user_id || !UUID_REGEX.test(body.user_id)) {
      return {
        status: 400,
        body: { error: { code: 'INVALID_USER_ID', message: 'Valid user_id UUID is required.' } },
      };
    }

    const { data: targetProfile, error: profErr } = (await serviceClient
      .from('profiles')
      .select('id, role')
      .eq('id', body.user_id)
      .maybeSingle()) as { data: { id: string; role: string } | null; error: unknown };

    if (profErr) {
      return {
        status: 500,
        body: { error: { code: 'PROFILE_LOOKUP_FAILED', message: 'Unable to verify driver profile.' } },
      };
    }

    if (!targetProfile || targetProfile.role !== 'driver') {
      return {
        status: 404,
        body: {
          error: {
            code: 'DRIVER_NOT_FOUND',
            message: 'User does not hold the canonical driver role.',
          },
        },
      };
    }

    if (body.phone !== undefined) {
      const normalizedPhone = body.phone?.trim().slice(0, 20) || null;
      const { error: phoneErr } = await serviceClient
        .from('profiles')
        .update({ phone: normalizedPhone })
        .eq('id', body.user_id);
      if (phoneErr) {
        return {
          status: 400,
          body: { error: { code: 'STAFF_PHONE_UPDATE_FAILED', message: 'Unable to update driver phone number.' } },
        };
      }
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.is_active === 'boolean') {
      patch.is_active = body.is_active;
      if (!body.is_active) {
        patch.availability_status = 'offline';
      }
    }
    if (body.vehicle_type !== undefined) patch.vehicle_type = vehicleType;
    if (body.vehicle_number !== undefined) patch.vehicle_number = vehicleNumber;

    const { data: updated, error: updateErr } = (await serviceClient
      .from('delivery_staff_profiles')
      .update(patch)
      .eq('user_id', body.user_id)
      .select('*')
      .maybeSingle()) as { data: Record<string, unknown> | null; error: unknown };

    if (updateErr || !updated) {
      return {
        status: 400,
        body: { error: { code: 'STAFF_UPDATE_FAILED', message: 'Unable to update delivery staff profile.' } },
      };
    }

    return { status: 200, body: { staff_profile: updated } };
  }

  return {
    status: 400,
    body: { error: { code: 'INVALID_ACTION', message: 'Unsupported staff management action.' } },
  };
}

export async function handleAdminDeliveryHistoryRoute(
  req: Request,
  deps: DeliveryServerDeps = createDefaultDeliveryServerDeps(),
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) {
    return { status: auth.status, body: { error: { code: auth.code, message: auth.message } } };
  }

  const url = new URL(req.url);
  const orderId = url.searchParams.get('order_id') ?? '';
  if (!UUID_REGEX.test(orderId)) {
    return {
      status: 400,
      body: { error: { code: 'INVALID_ORDER_ID', message: 'Valid order_id query parameter is required.' } },
    };
  }

  const reader = (auth.serviceClient ?? auth.userClient) as unknown as ServiceDbClient;
  const [statusRes, assignHistRes, locRes] = await Promise.all([
    reader
      .from('delivery_status_history')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    reader
      .from('delivery_assignment_history')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
    reader
      .from('driver_locations')
      .select('*')
      .eq('order_id', orderId)
      .order('recorded_at', { ascending: false })
      .limit(20),
  ]);

  if (statusRes.error || assignHistRes.error) {
    return {
      status: 500,
      body: { error: { code: 'HISTORY_LOAD_FAILED', message: 'Unable to load delivery history.' } },
    };
  }

  return {
    status: 200,
    body: {
      status_history: statusRes.data ?? [],
      assignment_history: assignHistRes.data ?? [],
      recent_locations: locRes.data ?? [],
    },
  };
}
