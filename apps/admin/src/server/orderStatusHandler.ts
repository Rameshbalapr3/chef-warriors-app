import { createClient } from '@supabase/supabase-js';

import { getServerAdminSecrets } from '@/lib/env';
import { isStaffRole } from '@/lib/orderWorkflow';
import { extractBearerToken } from '@/lib/requireAdminServer';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import type { HandlerResult } from './catalogHandlers';
import type { StaffReaderClient } from './adminAuthHandler';

class ServerAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerAuthError';
  }
}

export interface OrderStatusRouteDeps {
  getSecrets: () => {
    supabaseUrl: string;
    supabaseAnonKey: string;
    serviceRoleKey: string | null;
    expoAccessToken: string | null;
  };
  createUserClient: (token: string) => StaffReaderClient;
  createServiceClient: (serviceKey: string) => ServiceDbClient;
  fetchEdgeFunction?: typeof fetch;
}

export function createDefaultOrderStatusRouteDeps(): OrderStatusRouteDeps {
  return {
    getSecrets: () => getServerAdminSecrets(),
    createUserClient: (token: string) => {
      const { supabaseUrl, supabaseAnonKey } = getServerAdminSecrets();
      return createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
    },
    createServiceClient: (serviceKey: string) => {
      const { supabaseUrl } = getServerAdminSecrets();
      return createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    },
    fetchEdgeFunction: fetch,
  };
}

export async function handleAdminUpdateOrderStatusRoute(
  req: Request,
  deps: OrderStatusRouteDeps = createDefaultOrderStatusRouteDeps(),
): Promise<HandlerResult> {
  const secrets = deps.getSecrets();
  if (!secrets.supabaseUrl || !secrets.supabaseAnonKey) {
    return {
      status: 503,
      body: {
        error: {
          code: 'CONFIG_MISSING',
          message:
            'Admin portal Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are missing or incomplete.',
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
    const response = await handleUpdateOrderStatusRequest(req, {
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
      error: { code: 'INTERNAL_ERROR', message: 'Unable to update order status.' },
    }))) as Record<string, unknown>;
    return { status: response.status, body: data };
  }

  // Fallback when SUPABASE_SERVICE_ROLE_KEY is omitted in Admin server env:
  // still verify staff JWT & role server-side before forwarding to deployed Edge Function.
  const userClient = deps.createUserClient(token);
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return {
      status: 401,
      body: { error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session.' } },
    };
  }

  const { data: callerProfile, error: profErr } = await userClient
    .from('profiles')
    .select('id, role')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr) {
    console.error('Staff profile lookup failed in order-status fallback:', profErr);
    return {
      status: 500,
      body: {
        error: {
          code: 'PROFILE_LOOKUP_FAILED',
          message: 'Unable to verify staff authorization right now.',
        },
      },
    };
  }

  if (!callerProfile || !isStaffRole(callerProfile.role)) {
    return {
      status: 403,
      body: {
        error: {
          code: 'FORBIDDEN',
          message: 'Only authorized restaurant admin or kitchen staff can update order status.',
        },
      },
    };
  }

  const bodyText = await req.text();
  try {
    const fetchFn = deps.fetchEdgeFunction ?? fetch;
    const edgeRes = await fetchFn(`${secrets.supabaseUrl}/functions/v1/update-order-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: secrets.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      body: bodyText,
    });

    const payload = (await edgeRes.json().catch(() => ({
      error: { code: 'EDGE_FUNCTION_ERROR', message: 'Unable to update order status.' },
    }))) as Record<string, unknown>;
    return { status: edgeRes.status, body: payload };
  } catch (err) {
    console.error('update-order-status Edge Function proxy error:', err);
    return {
      status: 502,
      body: {
        error: {
          code: 'EDGE_PROXY_FAILED',
          message: 'Unable to reach order status service right now.',
        },
      },
    };
  }
}
