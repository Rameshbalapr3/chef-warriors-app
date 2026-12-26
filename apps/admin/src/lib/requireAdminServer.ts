import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { getServerAdminSecrets } from '@/lib/env';

export interface VerifiedAdminResult {
  ok: true;
  userId: string;
  role: 'admin';
  serviceClient: SupabaseClient | null;
  userClient: SupabaseClient;
}

export interface RejectedAdminResult {
  ok: false;
  status: number;
  code: string;
  message: string;
}

/**
 * Strictly verifies that the incoming request belongs to an authenticated `'admin'` user.
 * Kitchen staff, customers, and drivers are rejected with 403 ADMIN_ONLY.
 */
export async function requireAdminUser(
  req: Request,
): Promise<VerifiedAdminResult | RejectedAdminResult> {
  const { supabaseUrl, supabaseAnonKey, serviceRoleKey } = getServerAdminSecrets();
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      status: 500,
      code: 'CONFIG_MISSING',
      message: 'Supabase configuration is missing.',
    };
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required.',
    };
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired session.',
    };
  }

  const serviceClient = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

  const reader = serviceClient ?? userClient;
  const { data: profile, error: profErr } = await reader
    .from('profiles')
    .select('id, role')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Admin profile could not be verified.',
    };
  }

  // Only 'admin' may manage categories, products, variants, add-ons, storage, and coupons
  if (profile.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      code: 'ADMIN_ONLY',
      message: 'Only restaurant administrators can manage menu items, images, or coupons.',
    };
  }

  return {
    ok: true,
    userId: userData.user.id,
    role: 'admin',
    serviceClient,
    userClient,
  };
}
