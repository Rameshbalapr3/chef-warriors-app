import * as Linking from 'expo-linking';

import { env } from '@/lib/env';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Profile } from '@/types/database';

function buildAuthRedirectUrl(path: string): string {
  try {
    return Linking.createURL(path, { scheme: env.appScheme });
  } catch {
    return `${env.appScheme}://${path.replace(/^\/+/, '')}`;
  }
}

const PROFILE_COLUMNS = 'id, full_name, phone, email, avatar_url, role, created_at, updated_at';

export function assertSupabaseReady() {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured yet. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to apps/mobile/.env.',
    );
  }
}

export function sanitizeRedirectPath(redirect?: string | string[] | null): string {
  const raw = Array.isArray(redirect) ? redirect[0] : redirect;
  if (!raw || typeof raw !== 'string') return '/(tabs)';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/(tabs)';
  }
  return trimmed;
}

export function mapAuthErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error || '');
  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the link sent to your inbox before signing in.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  return message || fallback;
}

export async function signInWithEmail(email: string, password: string) {
  assertSupabaseReady();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  fullName: string;
  phone: string;
}) {
  assertSupabaseReady();
  const redirectUrl = buildAuthRedirectUrl('/(auth)/sign-in');
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim().toLowerCase(),
    password: params.password,
    options: {
      emailRedirectTo: redirectUrl,
      data: {
        full_name: params.fullName.trim(),
        phone: params.phone.trim(),
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function resendSignUpConfirmation(email: string) {
  assertSupabaseReady();
  const redirectUrl = buildAuthRedirectUrl('/(auth)/sign-in');
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: {
      emailRedirectTo: redirectUrl,
    },
  });
  if (error) throw error;
}

export async function requestPasswordReset(email: string) {
  assertSupabaseReady();
  const redirectUrl = buildAuthRedirectUrl('/(auth)/reset-password');
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: redirectUrl,
  });
  if (error) throw error;
}

export async function updatePassword(newPassword: string) {
  assertSupabaseReady();
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

export async function signOut() {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  assertSupabaseReady();
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle<Profile>();
  if (error) throw error;
  return data;
}

export async function updateProfile(
  userId: string,
  input: { fullName: string; phone: string },
): Promise<Profile> {
  assertSupabaseReady();
  // Explicitly update only customer-editable fields (never role)
  const { data, error } = await supabase
    .from('profiles')
    .update({
      full_name: input.fullName.trim(),
      phone: input.phone.trim(),
    })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single<Profile>();
  if (error) throw error;
  return data;
}

/**
 * Phone OTP auth boundary — ready for Phase 1+ once SMS provider is configured in Supabase Auth.
 */
export async function requestPhoneOtp(phone: string) {
  assertSupabaseReady();
  const { error } = await supabase.auth.signInWithOtp({ phone: phone.trim() });
  if (error) throw error;
}

export async function verifyPhoneOtp(phone: string, token: string) {
  assertSupabaseReady();
  const { data, error } = await supabase.auth.verifyOtp({
    phone: phone.trim(),
    token: token.trim(),
    type: 'sms',
  });
  if (error) throw error;
  return data;
}
