import type { Session, User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { fetchProfile, signOut as authSignOut } from '@/services/authService';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  profileError: string | null;
  isLoading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(configured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  const loadProfile = useCallback(async (userId: string) => {
    try {
      setProfileError(null);
      const nextProfile = await fetchProfile(userId);
      setProfile(nextProfile);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to load customer profile.');
    }
  }, []);

  useEffect(() => {
    if (!configured) {
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!isMounted) return;
        if (error) {
          setSession(null);
          setProfile(null);
          return;
        }
        setSession(data.session);
        if (data.session?.user?.id) {
          await loadProfile(data.session.user.id);
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (nextSession?.user?.id) {
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setProfileError(null);
      }
    });

    return () => {
      isMounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured, loadProfile]);

  // Handle native auth deep links (email confirmation & password recovery via custom scheme)
  useEffect(() => {
    if (!configured || Platform.OS === 'web') return;

    const handleAuthDeepLink = async (url: string | null) => {
      if (!url) return;
      try {
        const hashPart = url.includes('#') ? url.split('#')[1] ?? '' : '';
        const queryPart = url.includes('?') ? (url.split('?')[1] ?? '').split('#')[0] ?? '' : '';
        const params = new URLSearchParams(hashPart || queryPart);

        const code = params.get('code');
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
          return;
        }

        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        if (accessToken && refreshToken) {
          const type = params.get('type');
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (type === 'recovery') {
            setIsPasswordRecovery(true);
          }
        }
      } catch {
        // Ignore unrelated deep links cleanly
      }
    };

    void Linking.getInitialURL()
      .then((initialUrl) => handleAuthDeepLink(initialUrl))
      .catch(() => {});

    const urlSub = Linking.addEventListener('url', ({ url }) => {
      void handleAuthDeepLink(url);
    });

    return () => {
      urlSub.remove();
    };
  }, [configured]);

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) {
      await loadProfile(session.user.id);
    }
  }, [session, loadProfile]);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const signOut = useCallback(async () => {
    await authSignOut();
    setSession(null);
    setProfile(null);
    setProfileError(null);
    setIsPasswordRecovery(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        profileError,
        isLoading,
        isConfigured: configured,
        isPasswordRecovery,
        clearPasswordRecovery,
        refreshProfile,
        signOut,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
