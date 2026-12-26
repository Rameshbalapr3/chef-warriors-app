const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const rawAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

// Defense-in-depth: never allow a Supabase secret/service_role key in public browser env
const safeAnonKey = rawAnonKey.startsWith('sb_secret_') ? '' : rawAnonKey;

export const adminPublicEnv = {
  supabaseUrl: rawUrl,
  supabaseAnonKey: safeAnonKey,
};

export function isAdminSupabaseConfigured(): boolean {
  return (
    adminPublicEnv.supabaseUrl.startsWith('https://') &&
    !adminPublicEnv.supabaseUrl.includes('your-project-ref') &&
    adminPublicEnv.supabaseAnonKey.length > 20 &&
    !adminPublicEnv.supabaseAnonKey.includes('your-supabase-anon-key')
  );
}

/**
 * Server-only secret access. Must only be imported inside Next.js API Route Handlers
 * or Server Actions — never inside `'use client'` modules.
 */
export function getServerAdminSecrets() {
  if (typeof window !== 'undefined') {
    throw new Error('Server secrets cannot be accessed from browser code.');
  }
  return {
    supabaseUrl: rawUrl,
    supabaseAnonKey: safeAnonKey,
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim() || null,
    internalWebhookSecret: (process.env.INTERNAL_WEBHOOK_SECRET ?? '').trim() || null,
    expoAccessToken: (process.env.EXPO_ACCESS_TOKEN ?? '').trim() || null,
  };
}
