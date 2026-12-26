import { Redirect, type Href } from 'expo-router';
import React from 'react';

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';

interface RequireAuthProps {
  children: React.ReactNode;
  redirectTo: string;
}

/**
 * Protects authenticated routes: shows a loading indicator while restoring
 * the SecureStore session, then redirects unauthenticated users to Sign In
 * with a safe return path.
 */
export function RequireAuth({ children, redirectTo }: RequireAuthProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Restoring your session..." />
      </ScreenContainer>
    );
  }

  if (!user) {
    const target: Href = {
      pathname: '/(auth)/sign-in',
      params: { redirect: redirectTo },
    };
    return <Redirect href={target} />;
  }

  return <>{children}</>;
}
