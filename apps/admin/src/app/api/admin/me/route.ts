import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

import { getServerAdminSecrets } from '@/lib/env';
import { isStaffRole } from '@/lib/orderWorkflow';

export async function GET(req: Request) {
  const { supabaseUrl, supabaseAnonKey, serviceRoleKey } = getServerAdminSecrets();
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: { code: 'CONFIG_MISSING', message: 'Supabase configuration is missing.' } },
      { status: 500 },
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Missing Authorization header.' } },
      { status: 401 },
    );
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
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

  const profileReader = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : userClient;

  const { data: profile, error: profErr } = await profileReader
    .from('profiles')
    .select('id, full_name, phone, email, role, created_at, updated_at')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    return NextResponse.json(
      { error: { code: 'FORBIDDEN', message: 'Staff profile could not be verified.' } },
      { status: 403 },
    );
  }

  if (!isStaffRole(profile.role)) {
    return NextResponse.json(
      {
        error: {
          code: 'FORBIDDEN',
          message: 'Access restricted to authorized restaurant admin and kitchen staff.',
        },
      },
      { status: 403 },
    );
  }

  return NextResponse.json({ profile });
}
