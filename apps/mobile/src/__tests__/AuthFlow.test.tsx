import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SignInScreen from '@/app/(auth)/sign-in';
import ProfileScreen from '@/app/(tabs)/profile';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { supabase } from '@/lib/supabase';
import * as authService from '@/services/authService';
import { useCartStore } from '@/store/cartStore';

jest.mock('@/lib/env', () => ({
  env: {
    supabaseUrl: 'https://example-project.supabase.co',
    supabaseAnonKey: 'sb_publishable_example_public_key_12345',
    razorpayKeyId: '',
    googleMapsApiKey: '',
    appScheme: 'chefwarriors',
    easProjectId: '',
  },
  isSupabaseConfigured: () => true,
  isRazorpayConfigured: () => false,
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text: RNText } = require('react-native');
  return {
    Link: ({ children }: { children: React.ReactNode }) => React.createElement(RNText, null, children),
    router: {
      push: jest.fn(),
      replace: jest.fn(),
    },
    Redirect: ({ href }: { href: { pathname: string; params?: Record<string, string> } }) =>
      React.createElement(RNText, null, `Redirect:${href.pathname}:${href.params?.redirect ?? ''}`),
    useLocalSearchParams: () => ({ redirect: '/checkout' }),
  };
});

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </SafeAreaProvider>
  );
}

function ProtectedSample() {
  const { user, signOut } = useAuth();
  return (
    <RequireAuth redirectTo="/checkout">
      <Text testID="protected-user">{user?.email}</Text>
      <Text testID="signout-trigger" onPress={() => void signOut()}>
        SignOutNow
      </Text>
    </RequireAuth>
  );
}

describe('Auth integration, session restore, protected routes, and screens', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
  });

  it('restores session on mount, protects route, preserves cart on login/logout, and redirects after sign out', async () => {
    useCartStore.getState().addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: null,
      variantName: null,
      unitPricePaise: 24900,
      addons: [],
      quantity: 1,
    });

    const mockSession = {
      access_token: 'tok',
      refresh_token: 'ref',
      user: { id: 'user-1', email: 'dev.customer@example.com' },
    };

    jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: mockSession as never },
      error: null,
    });
    jest.spyOn(supabase.auth, 'onAuthStateChange').mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    } as never);
    jest.spyOn(authService, 'fetchProfile').mockResolvedValue({
      id: 'user-1',
      full_name: 'Dev Customer',
      phone: '+919876543210',
      email: 'dev.customer@example.com',
      avatar_url: null,
      role: 'customer',
      created_at: '',
      updated_at: '',
    });
    jest.spyOn(authService, 'signOut').mockResolvedValue(undefined);

    const view = await render(
      wrap(
        <AuthProvider>
          <ProtectedSample />
        </AuthProvider>,
      ),
    );

    await waitFor(() => expect(view.getByTestId('protected-user').props.children).toBe('dev.customer@example.com'));
    expect(useCartStore.getState().items).toHaveLength(1);

    await fireEvent.press(view.getByTestId('signout-trigger'));
    await waitFor(() => expect(view.getByText('Redirect:/(auth)/sign-in:/checkout')).toBeTruthy());
    // Cart stays preserved after logout/login
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it('toggles password visibility, handles unconfirmed email, and redirects after sign-in', async () => {
    jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    });
    jest.spyOn(supabase.auth, 'onAuthStateChange').mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    } as never);

    const signInSpy = jest
      .spyOn(authService, 'signInWithEmail')
      .mockRejectedValueOnce(new Error('Email not confirmed'))
      .mockResolvedValueOnce({ user: { id: 'u1' }, session: {} } as never);

    const resendSpy = jest
      .spyOn(authService, 'resendSignUpConfirmation')
      .mockResolvedValue(undefined);

    const view = await render(
      wrap(
        <AuthProvider>
          <SignInScreen />
        </AuthProvider>,
      ),
    );

    await waitFor(() => expect(view.getByLabelText('Show Password')).toBeTruthy());

    const passwordInput = view.getByPlaceholderText('Enter your password');
    expect(passwordInput.props.secureTextEntry).toBe(true);

    await fireEvent.press(view.getByLabelText('Show Password'));
    expect(view.getByPlaceholderText('Enter your password').props.secureTextEntry).toBe(false);

    await fireEvent.changeText(view.getByPlaceholderText('you@example.com'), 'dev@example.com');
    await fireEvent.changeText(view.getByPlaceholderText('Enter your password'), 'DevPass@1234');
    await fireEvent.press(view.getByLabelText('Sign In'));

    await waitFor(() => expect(view.getByText('Resend Confirmation Email')).toBeTruthy());
    await fireEvent.press(view.getByText('Resend Confirmation Email'));
    expect(resendSpy).toHaveBeenCalledWith('dev@example.com');

    await fireEvent.press(view.getByLabelText('Sign In'));
    await waitFor(() => expect(signInSpy).toHaveBeenCalledTimes(2));
    expect(router.replace).toHaveBeenCalledWith('/checkout');
  });

  it('connects ProfileScreen to authenticated customer profile with read-only role', async () => {
    const mockSession = {
      access_token: 'tok',
      refresh_token: 'ref',
      user: { id: 'user-1', email: 'dev.customer@example.com' },
    };

    jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: mockSession as never },
      error: null,
    });
    jest.spyOn(supabase.auth, 'onAuthStateChange').mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    } as never);
    jest.spyOn(authService, 'fetchProfile').mockResolvedValue({
      id: 'user-1',
      full_name: 'Dev Customer',
      phone: '+919876543210',
      email: 'dev.customer@example.com',
      avatar_url: null,
      role: 'customer',
      created_at: '',
      updated_at: '',
    });
    const updateSpy = jest.spyOn(authService, 'updateProfile').mockResolvedValue({
      id: 'user-1',
      full_name: 'Updated Customer',
      phone: '+919876543211',
      email: 'dev.customer@example.com',
      avatar_url: null,
      role: 'customer',
      created_at: '',
      updated_at: '',
    });

    const view = await render(
      wrap(
        <AuthProvider>
          <ProfileScreen />
        </AuthProvider>,
      ),
    );

    await waitFor(() => expect(view.getByText('Role: customer')).toBeTruthy());

    await fireEvent.changeText(view.getByDisplayValue('Dev Customer'), 'Updated Customer');
    await fireEvent.press(view.getByLabelText('Save Profile'));

    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith('user-1', {
        fullName: 'Updated Customer',
        phone: '+919876543210',
      }),
    );
  });
});
