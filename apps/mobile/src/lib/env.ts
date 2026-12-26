import Constants from 'expo-constants';

export interface AppEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  razorpayKeyId: string;
  googleMapsApiKey: string;
  appScheme: string;
  easProjectId: string;
}

function readExtra(key: string): string {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  const value = extra?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function pickEnv(processValue: string | undefined, extraKey: string, fallback = ''): string {
  if (typeof processValue === 'string' && processValue.trim().length > 0) {
    return processValue.trim();
  }
  const fromExtra = readExtra(extraKey);
  return fromExtra || fallback;
}

const rawSupabaseKey =
  pickEnv(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, 'EXPO_PUBLIC_SUPABASE_ANON_KEY') ||
  pickEnv(
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  );

// Defense-in-depth: never accept a Supabase secret key inside the mobile client
const safeSupabaseKey = rawSupabaseKey.startsWith('sb_secret_') ? '' : rawSupabaseKey;

export const env: AppEnv = {
  supabaseUrl: pickEnv(process.env.EXPO_PUBLIC_SUPABASE_URL, 'EXPO_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: safeSupabaseKey,
  razorpayKeyId: pickEnv(process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID, 'EXPO_PUBLIC_RAZORPAY_KEY_ID'),
  googleMapsApiKey: pickEnv(
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
    'EXPO_PUBLIC_GOOGLE_MAPS_API_KEY',
  ),
  appScheme: pickEnv(process.env.EXPO_PUBLIC_APP_SCHEME, 'EXPO_PUBLIC_APP_SCHEME', 'chefwarriors'),
  easProjectId: pickEnv(
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
    'EXPO_PUBLIC_EAS_PROJECT_ID',
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? '',
  ),
};

export function isSupabaseConfigured(): boolean {
  return (
    env.supabaseUrl.startsWith('https://') &&
    !env.supabaseUrl.includes('your-project-ref') &&
    env.supabaseAnonKey.length > 20 &&
    !env.supabaseAnonKey.includes('your-supabase-anon-key') &&
    !env.supabaseAnonKey.startsWith('sb_secret_')
  );
}

export function isRazorpayConfigured(): boolean {
  return env.razorpayKeyId.startsWith('rzp_');
}
