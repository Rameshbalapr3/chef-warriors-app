import { createClient } from '@supabase/supabase-js';

import { getServerAdminSecrets } from '@/lib/env';
import { isStaffRole } from '@/lib/orderWorkflow';
import { extractBearerToken } from '@/lib/requireAdminServer';
import type { HandlerResult } from './catalogHandlers';

export interface StaffReaderClient {
  auth: {
    getUser: () => Promise<{ data: { user: { id: string } | null }; error: unknown }>;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export interface AdminMeDeps {
  getSecrets: () => {
    supabaseUrl: string;
    supabaseAnonKey: string;
    serviceRoleKey: string | null;
  };
  createUserClient: (token: string) => StaffReaderClient;
  createServiceClient: (serviceKey: string) => StaffReaderClient;
}

export function createDefaultAdminMeDeps(): AdminMeDeps {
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
  };
}

export async function handleAdminMeRequest(
  req: Request,
  deps: AdminMeDeps = createDefaultAdminMeDeps(),
): Promise<HandlerResult> {
  const { supabaseUrl, supabaseAnonKey, serviceRoleKey } = deps.getSecrets();
  if (!supabaseUrl || !supabaseAnonKey) {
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
      body: { error: { code: 'UNAUTHORIZED', message: 'Missing or invalid Authorization header.' } },
    };
  }

  const userClient = deps.createUserClient(token);
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return {
      status: 401,
      body: { error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session.' } },
    };
  }

  const profileReader = serviceRoleKey ? deps.createServiceClient(serviceRoleKey) : userClient;
  const { data: profile, error: profErr } = await profileReader
    .from('profiles')
    .select('id, full_name, phone, email, role, created_at, updated_at')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr) {
    console.error('Staff profile lookup failed:', profErr);
    return {
      status: 500,
      body: {
        error: {
          code: 'PROFILE_LOOKUP_FAILED',
          message: 'Unable to verify staff profile right now.',
        },
      },
    };
  }

  if (!profile) {
    return {
      status: 403,
      body: { error: { code: 'FORBIDDEN', message: 'Staff profile could not be verified.' } },
    };
  }

  if (!isStaffRole(profile.role)) {
    return {
      status: 403,
      body: {
        error: {
          code: 'FORBIDDEN',
          message: 'Access restricted to authorized restaurant admin and kitchen staff.',
        },
      },
    };
  }

  return { status: 200, body: { profile } };
}
