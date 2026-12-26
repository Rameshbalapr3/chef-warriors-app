import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import React from 'react';
import { Platform, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(tabs)/profile';
import { useNotificationSetup } from '@/features/notifications/useNotificationSetup';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import * as notificationsService from '@/services/notificationsService';
import { useUiStore } from '@/store/uiStore';

const VALID_ORDER_ID = '11111111-1111-4111-8111-111111111111';

let mockAuthUser: { id: string; email: string } | null = {
  id: 'user-1',
  email: 'dev.customer@example.com',
};

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    profile: mockAuthUser
      ? {
          id: mockAuthUser.id,
          full_name: 'Aarav',
          phone: '+919876543210',
          email: mockAuthUser.email,
          avatar_url: null,
          role: 'customer',
          created_at: '',
          updated_at: '',
        }
      : null,
    profileError: null,
    isLoading: false,
    isConfigured: true,
    refreshProfile: jest.fn(),
    signOut: jest.fn(),
  }),
}));

jest.mock('@/services/addressService', () => ({
  fetchAddresses: jest.fn(async () => []),
  formatAddressSummary: jest.fn(() => ''),
  resolveActiveAddress: jest.fn(() => null),
}));

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  supabase: {
    from: jest.fn(),
  },
}));

function NotificationHarness() {
  useNotificationSetup();
  return <Text>Harness Ready</Text>;
}

function renderWithProviders(node: React.ReactElement, qc?: QueryClient) {
  const client =
    qc ??
    new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('Customer Push Notification Module', () => {
  const originalPlatformOs = Platform.OS;
  const originalEasProjectId = env.easProjectId;
  let mockUpsert: jest.Mock;
  let mockUpdate: jest.Mock;
  let mockUpdateEqUser: jest.Mock;
  let mockUpdateEqToken: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = { id: 'user-1', email: 'dev.customer@example.com' };
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(Device, 'isDevice', { value: true, configurable: true });
    Object.defineProperty(Device, 'modelName', { value: 'Pixel 8', configurable: true });
    env.easProjectId = '12345678-1234-4123-8123-123456789012';

    useUiStore.setState({
      orderNotificationsEnabled: true,
      lastRegisteredPushToken: null,
      lastRegisteredPushUserId: null,
      lastNotificationPermission: null,
    });

    mockUpsert = jest.fn(async () => ({ error: null }));
    mockUpdateEqToken = jest.fn(async () => ({ error: null }));
    mockUpdateEqUser = jest.fn(() => ({
      eq: mockUpdateEqToken,
      then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
    }));
    mockUpdate = jest.fn(() => ({ eq: mockUpdateEqUser }));

    (supabase.from as jest.Mock).mockImplementation(() => ({
      upsert: mockUpsert,
      update: mockUpdate,
    }));
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOs, configurable: true });
    env.easProjectId = originalEasProjectId;
  });

  it('registers Expo Push Token with duplicate prevention and refreshes rotated tokens', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: 'ExponentPushToken[token-v1]',
    });

    const first = await notificationsService.registerExpoPushToken('user-1');
    expect(first.status).toBe('registered');
    expect(first.deduplicated).toBe(false);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'orders',
      expect.objectContaining({ name: 'Order Updates' }),
    );

    // Duplicate registration for same user & token does not write twice
    const second = await notificationsService.registerExpoPushToken('user-1');
    expect(second.status).toBe('registered');
    expect(second.deduplicated).toBe(true);
    expect(mockUpsert).toHaveBeenCalledTimes(1);

    // OS token rotation deactivates old token and upserts rotated token
    const refreshed = await notificationsService.handlePushTokenRefresh({
      userId: 'user-1',
      newToken: 'ExponentPushToken[token-v2]',
    });
    expect(refreshed.updated).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ is_active: false });
    expect(mockUpdateEqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(mockUpdateEqToken).toHaveBeenCalledWith(
      'expo_push_token',
      'ExponentPushToken[token-v1]',
    );
    expect(mockUpsert).toHaveBeenCalledTimes(2);
    expect(mockUpsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        expo_push_token: 'ExponentPushToken[token-v2]',
        platform: 'android',
        is_active: true,
      }),
      { onConflict: 'user_id,expo_push_token' },
    );
  });

  it('handles denied and revoked permissions and deactivates revoked tokens', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'undetermined',
    });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
    });

    const denied = await notificationsService.registerExpoPushToken('user-1');
    expect(denied.status).toBe('denied');
    expect(mockUpsert).not.toHaveBeenCalled();

    // Simulate previously granted token that was later revoked in OS settings
    useUiStore.setState({
      orderNotificationsEnabled: true,
      lastRegisteredPushToken: 'ExponentPushToken[revoked-1]',
      lastRegisteredPushUserId: 'user-1',
      lastNotificationPermission: 'granted',
    });
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
    });

    const revoked = await notificationsService.registerExpoPushToken('user-1', {
      promptIfNeeded: false,
    });
    expect(revoked.status).toBe('revoked');
    expect(mockUpdate).toHaveBeenCalledWith({ is_active: false });
    expect(mockUpdateEqToken).toHaveBeenCalledWith(
      'expo_push_token',
      'ExponentPushToken[revoked-1]',
    );
  });

  it('respects notification preferences for order alerts while never disabling security alerts', async () => {
    notificationsService.configureForegroundNotificationHandler();
    const handlerConfig = (Notifications.setNotificationHandler as jest.Mock).mock.calls[0]?.[0];
    expect(handlerConfig).toBeTruthy();

    useUiStore.setState({ orderNotificationsEnabled: false });

    const orderResult = await handlerConfig.handleNotification({
      request: { content: { data: { category: 'order', orderId: VALID_ORDER_ID } } },
    });
    expect(orderResult.shouldShowAlert).toBe(false);

    const securityResult = await handlerConfig.handleNotification({
      request: { content: { data: { category: 'security' } } },
    });
    expect(securityResult.shouldShowAlert).toBe(true);
    expect(securityResult.shouldPlaySound).toBe(true);
  });

  it('allows toggling order notification preference in ProfileScreen while preserving Always Enabled security alerts', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: 'ExponentPushToken[pref-token]',
    });

    const view = await renderWithProviders(<ProfileScreen />);
    await waitFor(() => expect(view.getByText('Notification Preferences')).toBeTruthy());
    expect(view.getByText('Always Enabled')).toBeTruthy();

    const toggle = view.getByLabelText('Order Status Notifications');
    await fireEvent(toggle, 'valueChange', false);

    await waitFor(() => {
      expect(useUiStore.getState().orderNotificationsEnabled).toBe(false);
      expect(mockUpdate).toHaveBeenCalledWith({ is_active: false });
    });

    await fireEvent(toggle, 'valueChange', true);
    await waitFor(() => {
      expect(useUiStore.getState().orderNotificationsEnabled).toBe(true);
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'user-1',
          expo_push_token: 'ExponentPushToken[pref-token]',
          is_active: true,
        }),
        { onConflict: 'user_id,expo_push_token' },
      );
    });
  });

  it('handles foreground, background, closed-app notification taps, auth protection, and invalid order IDs safely', async () => {
    let receivedCb!: (n: unknown) => void;
    let responseCb!: (r: unknown) => void;

    (Notifications.addNotificationReceivedListener as jest.Mock).mockImplementation((cb) => {
      receivedCb = cb;
      return { remove: jest.fn() };
    });
    (Notifications.addNotificationResponseReceivedListener as jest.Mock).mockImplementation(
      (cb) => {
        responseCb = cb;
        return { remove: jest.fn() };
      },
    );
    (Notifications.getLastNotificationResponseAsync as jest.Mock).mockResolvedValueOnce({
      notification: {
        request: {
          identifier: 'cold-start-1',
          content: {
            data: { orderId: VALID_ORDER_ID, targetScreen: 'tracking' },
          },
        },
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');

    await renderWithProviders(<NotificationHarness />, qc);

    // Closed / cold-start tap navigates to live tracking
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/tracking/[id]',
        params: { id: VALID_ORDER_ID },
      }),
    );

    // Foreground receipt invalidates order queries
    await act(async () => {
      receivedCb({
        request: {
          identifier: 'fg-1',
          content: { data: { orderId: VALID_ORDER_ID, status: 'preparing' } },
        },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['order-detail', VALID_ORDER_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['orders', 'user-1'] });

    // Background tap with invalid/expired order ID falls back safely to My Orders
    await act(async () => {
      responseCb({
        notification: {
          request: {
            identifier: 'bg-invalid-1',
            content: { data: { orderId: 'not-a-valid-uuid', targetScreen: 'tracking' } },
          },
        },
      });
    });
    expect(router.push).toHaveBeenCalledWith('/(tabs)/orders');

    // Unauthenticated user tapping notification routes through auth guard redirect
    mockAuthUser = null;
    const guardView = await renderWithProviders(<NotificationHarness />, qc);
    await act(async () => {
      responseCb({
        notification: {
          request: {
            identifier: 'bg-unauth-1',
            content: { data: { orderId: VALID_ORDER_ID, targetScreen: 'order_detail' } },
          },
        },
      });
    });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/(auth)/sign-in',
        params: { redirect: `/order/${VALID_ORDER_ID}` },
      }),
    );
    await guardView.unmount();
  });

  it('skips Android push token listener and returns unsupported in Expo Go without throwing', async () => {
    const originalExecEnv = Constants.executionEnvironment;
    Object.defineProperty(Constants, 'executionEnvironment', {
      value: 'storeClient',
      configurable: true,
    });

    try {
      expect(notificationsService.isExpoGoAndroidRemotePushBlocked()).toBe(true);
      const res = await notificationsService.registerExpoPushToken('user-1');
      expect(res.status).toBe('unsupported');
      expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();

      const view = await renderWithProviders(<NotificationHarness />);
      expect(Notifications.addPushTokenListener).not.toHaveBeenCalled();
      await view.unmount();
    } finally {
      Object.defineProperty(Constants, 'executionEnvironment', {
        value: originalExecEnv,
        configurable: true,
      });
    }
  });
});
