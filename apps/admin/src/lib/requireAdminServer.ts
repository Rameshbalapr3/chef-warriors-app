import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { getServerAdminSecrets } from '@/lib/env';

export interface VerifiedAdminResult {
  ok: true;
  userId: string;
  role: 'admin';
  serviceClient: SupabaseClient | null;
  userClient: SupabaseClient;
}

export interface VerifiedStaffResult {
  ok: true;
  userId: string;
  role: 'admin' | 'kitchen_staff';
  serviceClient: SupabaseClient | null;
  userClient: SupabaseClient;
}

export interface RejectedAdminResult {
  ok: false;
  status: number;
  code: string;
  message: string;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('Authorization')?.trim() ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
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
      status: 503,
      code: 'CONFIG_MISSING',
      message:
        'Admin portal Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are missing or incomplete.',
    };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required.',
    };
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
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

  if (profErr) {
    console.error('Admin profile lookup failed:', profErr);
    return {
      ok: false,
      status: 500,
      code: 'PROFILE_LOOKUP_FAILED',
      message: 'Unable to verify administrator permissions right now.',
    };
  }

  if (!profile) {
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

/**
 * Verifies that the incoming request belongs to an authenticated `'admin'` or `'kitchen_staff'` user.
 */
export async function requireStaffUser(
  req: Request,
): Promise<VerifiedStaffResult | RejectedAdminResult> {
  const { supabaseUrl, supabaseAnonKey, serviceRoleKey } = getServerAdminSecrets();
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      status: 503,
      code: 'CONFIG_MISSING',
      message: 'Admin portal Supabase environment variables are missing or incomplete.',
    };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' };
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', message: 'Invalid or expired session.' };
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

  if (profErr) {
    return {
      ok: false,
      status: 500,
      code: 'PROFILE_LOOKUP_FAILED',
      message: 'Unable to verify staff permissions right now.',
    };
  }

  if (!profile || (profile.role !== 'admin' && profile.role !== 'kitchen_staff')) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only authorized restaurant or kitchen staff can update stock availability.',
    };
  }

  return {
    ok: true,
    userId: userData.user.id,
    role: profile.role,
    serviceClient,
    userClient,
  };
}
