import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import { getServerAdminSecrets } from '@/lib/env';
import { handleUpdateOrderStatusRequest } from '../../../../../../../supabase/functions/update-order-status/handler.ts';

class ServerAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerAuthError';
  }
}

export async function POST(req: Request) {
  const secrets = getServerAdminSecrets();
  if (!secrets.supabaseUrl || !secrets.supabaseAnonKey) {
    return NextResponse.json(
      { error: { code: 'CONFIG_MISSING', message: 'Supabase configuration is missing.' } },
      { status: 500 },
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } },
      { status: 401 },
    );
  }

  // Prefer local server-side execution via handleUpdateOrderStatusRequest when service_role is configured;
  // otherwise forward authenticated staff request directly to the deployed update-order-status Edge Function.
  if (secrets.serviceRoleKey) {
    const serviceKey = secrets.serviceRoleKey;
    const response = await handleUpdateOrderStatusRequest(req, {
      requireAuthenticatedUser: async (incomingReq) => {
        const header = incomingReq.headers.get('Authorization');
        if (!header) throw new ServerAuthError('Missing Authorization header.');

        const userClient = createClient(secrets.supabaseUrl, secrets.supabaseAnonKey, {
          global: { headers: { Authorization: header } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data, error } = await userClient.auth.getUser();
        if (error || !data.user) {
          throw new ServerAuthError('Invalid or expired session.');
        }
        return { user: { id: data.user.id } };
      },
      createServiceClient: () =>
        createClient(secrets.supabaseUrl, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      isAuthError: (err) => err instanceof ServerAuthError,
      getExpoAccessToken: () => secrets.expoAccessToken,
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  }

  // Verify staff JWT & role server-side before proxying to the Supabase Edge Function
  const userClient = createClient(secrets.supabaseUrl, secrets.supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session.' } },
      { status: 401 },
    );
  }

  const { data: callerProfile } = await userClient
    .from('profiles')
    .select('id, role')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (
    !callerProfile ||
    (callerProfile.role !== 'admin' && callerProfile.role !== 'kitchen_staff')
  ) {
    return NextResponse.json(
      {
        error: {
          code: 'FORBIDDEN',
          message: 'Only authorized restaurant admin or kitchen staff can update order status.',
        },
      },
      { status: 403 },
    );
  }

  const bodyText = await req.text();
  const edgeRes = await fetch(`${secrets.supabaseUrl}/functions/v1/update-order-status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: secrets.supabaseAnonKey,
      Authorization: authHeader,
    },
    body: bodyText,
  });

  const payload = await edgeRes.json().catch(() => ({
    error: { code: 'EDGE_FUNCTION_ERROR', message: 'Unable to update order status.' },
  }));
  return NextResponse.json(payload, { status: edgeRes.status });
}
