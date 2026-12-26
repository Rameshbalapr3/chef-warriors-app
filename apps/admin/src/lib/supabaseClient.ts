import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { adminPublicEnv } from './env';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createClient(
      adminPublicEnv.supabaseUrl || 'https://placeholder.supabase.co',
      adminPublicEnv.supabaseAnonKey || 'placeholder-anon-key',
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      },
    );
  }
  return browserClient;
}
