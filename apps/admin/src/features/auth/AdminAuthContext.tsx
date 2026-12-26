'use client';

import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { isAdminSupabaseConfigured } from '@/lib/env';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import {
  signInAdminStaff,
  signOutAdminStaff,
  verifyServerStaffRole,
} from '@/services/adminOrderService';
import type { StaffProfile } from '@/types/admin';

interface AdminAuthContextValue {
  session: Session | null;
  staffProfile: StaffProfile | null;
  isLoading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshVerification: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isAdminSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(configured);
  const [authError, setAuthError] = useState<string | null>(null);

  const verifyAndSet = useCallback(async (nextSession: Session | null) => {
    if (!nextSession?.access_token) {
      setSession(null);
      setStaffProfile(null);
      return;
    }

    try {
      setAuthError(null);
      const profile = await verifyServerStaffRole(nextSession.access_token);
      setSession(nextSession);
      setStaffProfile(profile);
    } catch (err) {
      // Immediately clear unauthorized customer/driver sessions
      await getSupabaseBrowserClient().auth.signOut().catch(() => {});
      setSession(null);
      setStaffProfile(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Access denied. Only authorized staff can access this portal.',
      );
    }
  }, []);

  useEffect(() => {
    if (!configured) return;

    let mounted = true;
    const supabase = getSupabaseBrowserClient();

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        await verifyAndSet(data.session);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      void verifyAndSet(nextSession);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured, verifyAndSet]);

  const signIn = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    const profile = await signInAdminStaff({ email, password });
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    setSession(data.session);
    setStaffProfile(profile);
  }, []);

  const signOut = useCallback(async () => {
    await signOutAdminStaff();
    setSession(null);
    setStaffProfile(null);
    setAuthError(null);
  }, []);

  const refreshVerification = useCallback(async () => {
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    await verifyAndSet(data.session);
  }, [verifyAndSet]);

  return (
    <AdminAuthContext.Provider
      value={{
        session,
        staffProfile,
        isLoading,
        authError,
        signIn,
        signOut,
        refreshVerification,
      }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
