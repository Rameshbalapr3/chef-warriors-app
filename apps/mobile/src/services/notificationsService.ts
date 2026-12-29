import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { env } from '@/lib/env';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useUiStore } from '@/store/uiStore';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PushRegistrationResult {
  status: 'registered' | 'denied' | 'revoked' | 'disabled' | 'unsupported' | 'unconfigured';
  token?: string;
  deduplicated?: boolean;
  message: string;
}

export interface ParsedNotificationNavigation {
  category: 'order' | 'security' | 'delivery';
  orderId: string | null;
  pathname:
    | '/tracking/[id]'
    | '/order/[id]'
    | '/delivery/[id]'
    | '/(delivery)'
    | '/(tabs)/orders'
    | '/(tabs)/profile';
  params?: { id: string };
}

export function configureForegroundNotificationHandler() {
  setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification?.request?.content?.data as Record<string, unknown> | undefined;
      const category = data?.category === 'security' ? 'security' : 'order';
      const orderAlertsEnabled = useUiStore.getState().orderNotificationsEnabled;

      // Never suppress important account security notifications
      const shouldDisplay = category === 'security' || orderAlertsEnabled;

      return {
        shouldShowAlert: shouldDisplay,
        shouldPlaySound: shouldDisplay,
        shouldSetBadge: false,
        shouldShowBanner: shouldDisplay,
        shouldShowList: shouldDisplay,
      };
    },
  });
}

configureForegroundNotificationHandler();

export function parseOrderNotificationTarget(
  rawData: Record<string, unknown> | undefined | null,
): ParsedNotificationNavigation {
  if (rawData?.category === 'security') {
    return {
      category: 'security',
      orderId: null,
      pathname: '/(tabs)/profile',
    };
  }

  const rawOrderId = typeof rawData?.orderId === 'string' ? rawData.orderId.trim() : '';

  if (rawData?.category === 'delivery' && rawData?.targetScreen === 'delivery_detail') {
    if (!UUID_REGEX.test(rawOrderId)) {
      return {
        category: 'delivery',
        orderId: null,
        pathname: '/(delivery)',
      };
    }
    return {
      category: 'delivery',
      orderId: rawOrderId,
      pathname: '/delivery/[id]',
      params: { id: rawOrderId },
    };
  }

  if (!UUID_REGEX.test(rawOrderId)) {
    return {
      category: 'order',
      orderId: null,
      pathname: '/(tabs)/orders',
    };
  }

  const targetScreen = rawData?.targetScreen === 'order_detail' ? 'order_detail' : 'tracking';
  return {
    category: 'order',
    orderId: rawOrderId,
    pathname: targetScreen === 'order_detail' ? '/order/[id]' : '/tracking/[id]',
    params: { id: rawOrderId },
  };
}

export async function buildAuthProtectedNotificationRoute(
  target: ParsedNotificationNavigation,
  isAuthenticated: boolean,
): Promise<{
  pathname:
    | '/tracking/[id]'
    | '/order/[id]'
    | '/delivery/[id]'
    | '/(delivery)'
    | '/(tabs)/orders'
    | '/(tabs)/profile'
    | '/(auth)/sign-in';
  params?: Record<string, string>;
}> {
  if (isAuthenticated) {
    return target.params
      ? { pathname: target.pathname, params: target.params }
      : { pathname: target.pathname };
  }

  const redirectPath = target.orderId
    ? target.pathname === '/order/[id]'
      ? `/order/${target.orderId}`
      : target.pathname === '/delivery/[id]'
        ? `/delivery/${target.orderId}`
        : `/tracking/${target.orderId}`
    : target.pathname;

  return {
    pathname: '/(auth)/sign-in',
    params: { redirect: redirectPath },
  };
}

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await setNotificationChannelAsync('orders', {
    name: 'Order Updates',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

export function isExpoGoAndroidRemotePushBlocked(): boolean {
  if (Platform.OS !== 'android') return false;
  if (Constants.executionEnvironment === 'storeClient') return true;
  // jest-expo auto-mocks native ExpoGo proxies as truthy; allow storeClient override in tests
  if (process.env.JEST_WORKER_ID !== undefined) return false;
  return typeof isRunningInExpoGo === 'function' && Boolean(isRunningInExpoGo());
}

export async function getDeviceNotificationPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined' | 'unsupported'
> {
  if (Platform.OS === 'web' || !Device.isDevice || isExpoGoAndroidRemotePushBlocked()) {
    return 'unsupported';
  }
  const res = await getPermissionsAsync();
  if (res.status === 'granted') return 'granted';
  if (res.status === 'denied') return 'denied';
  return 'undetermined';
}

export async function deactivatePushTokensForUser(
  userId: string,
  specificToken?: string | null,
): Promise<void> {
  if (!userId || !isSupabaseConfigured()) return;

  let query = supabase
    .from('customer_push_tokens')
    .update({ is_active: false })
    .eq('user_id', userId);

  if (specificToken) {
    query = query.eq('expo_push_token', specificToken);
  }

  const { error } = await query;
  if (error) throw error;
}

export async function upsertCustomerPushToken(params: {
  userId: string;
  expoPushToken: string;
  forceRefresh?: boolean;
}): Promise<{ deduplicated: boolean }> {
  const { userId, expoPushToken, forceRefresh = false } = params;
  const trimmedToken = expoPushToken.trim();
  const store = useUiStore.getState();

  if (
    !forceRefresh &&
    store.lastRegisteredPushUserId === userId &&
    store.lastRegisteredPushToken === trimmedToken
  ) {
    return { deduplicated: true };
  }

  if (!isSupabaseConfigured()) {
    return { deduplicated: false };
  }

  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { error } = await supabase.from('customer_push_tokens').upsert(
    {
      user_id: userId,
      expo_push_token: trimmedToken,
      platform,
      device_name: Device.modelName ?? null,
      is_active: true,
    },
    { onConflict: 'user_id,expo_push_token' },
  );

  if (error) throw error;

  store.setPushRegistrationCache({
    token: trimmedToken,
    userId,
    permission: 'granted',
  });

  return { deduplicated: false };
}

export async function registerExpoPushToken(
  userId: string,
  options?: { promptIfNeeded?: boolean; forceRefresh?: boolean },
): Promise<PushRegistrationResult> {
  const promptIfNeeded = options?.promptIfNeeded ?? true;
  const forceRefresh = options?.forceRefresh ?? false;
  const store = useUiStore.getState();

  if (!store.orderNotificationsEnabled) {
    return {
      status: 'disabled',
      message: 'Order notifications are turned off in your notification preferences.',
    };
  }

  if (Platform.OS === 'web') {
    return {
      status: 'unsupported',
      message: 'Push notifications are supported on Android and iOS devices.',
    };
  }

  if (!Device.isDevice) {
    return {
      status: 'unsupported',
      message: 'Push notifications require a physical Android or iOS device.',
    };
  }

  if (isExpoGoAndroidRemotePushBlocked()) {
    return {
      status: 'unsupported',
      message:
        'Remote push notifications on Android require an Expo development build instead of Expo Go. Live order updates still work inside the app.',
    };
  }

  await ensureAndroidNotificationChannels();

  const existing = await getPermissionsAsync();
  let finalStatus = existing.status;

  if (finalStatus !== 'granted' && promptIfNeeded) {
    const requested = await requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== 'granted') {
    const wasGranted = store.lastNotificationPermission === 'granted' || Boolean(store.lastRegisteredPushToken);

    if (wasGranted && store.lastRegisteredPushToken && store.lastRegisteredPushUserId === userId) {
      try {
        await deactivatePushTokensForUser(userId, store.lastRegisteredPushToken);
      } catch {
        // Non-blocking cleanup when offline
      }
    }

    store.setPushRegistrationCache({
      token: null,
      userId: null,
      permission: 'denied',
    });

    return {
      status: wasGranted ? 'revoked' : 'denied',
      message: wasGranted
        ? 'Notification permission was revoked in system settings. Live status still updates inside the app.'
        : 'Notification permission was declined. Order status still updates live in the app.',
    };
  }

  if (!env.easProjectId) {
    store.setPushRegistrationCache({
      token: null,
      userId: null,
      permission: 'granted',
    });
    return {
      status: 'unconfigured',
      message:
        'EXPO_PUBLIC_EAS_PROJECT_ID is not set yet. See OPEN_DECISIONS.md to enable push tokens.',
    };
  }

  let tokenData: { data: string };
  try {
    tokenData = await getExpoPushTokenAsync({
      projectId: env.easProjectId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Expo Go') || msg.includes('SDK 53')) {
      return {
        status: 'unsupported',
        message:
          'Remote push notifications on Android require an Expo development build instead of Expo Go. Live order updates still work inside the app.',
      };
    }
    throw err;
  }

  if (!isSupabaseConfigured()) {
    return {
      status: 'unconfigured',
      token: tokenData.data,
      message: 'Push token obtained, waiting for Supabase configuration.',
    };
  }

  const { deduplicated } = await upsertCustomerPushToken({
    userId,
    expoPushToken: tokenData.data,
    forceRefresh,
  });

  return {
    status: 'registered',
    token: tokenData.data,
    deduplicated,
    message: 'Order notifications enabled for this device.',
  };
}

export async function handlePushTokenRefresh(params: {
  userId: string;
  newToken: string;
}): Promise<{ updated: boolean }> {
  const { userId, newToken } = params;
  const store = useUiStore.getState();

  if (!store.orderNotificationsEnabled || !newToken.trim()) {
    return { updated: false };
  }

  const previousToken =
    store.lastRegisteredPushUserId === userId ? store.lastRegisteredPushToken : null;

  if (previousToken && previousToken !== newToken.trim()) {
    try {
      await deactivatePushTokensForUser(userId, previousToken);
    } catch {
      // Continue upserting refreshed token even if old token cleanup fails
    }
  }

  const { deduplicated } = await upsertCustomerPushToken({
    userId,
    expoPushToken: newToken,
  });

  return { updated: !deduplicated };
}

export async function setOrderNotificationsPreference(params: {
  userId: string;
  enabled: boolean;
}): Promise<PushRegistrationResult> {
  const { userId, enabled } = params;
  const store = useUiStore.getState();
  store.setOrderNotificationsEnabled(enabled);

  if (!enabled) {
    const prevToken = store.lastRegisteredPushUserId === userId ? store.lastRegisteredPushToken : null;
    try {
      await deactivatePushTokensForUser(userId, prevToken);
    } finally {
      store.setPushRegistrationCache({
        token: null,
        userId: null,
        permission: store.lastNotificationPermission ?? 'undetermined',
      });
    }
    return {
      status: 'disabled',
      message:
        'Order push notifications disabled. Important account & security alerts remain enabled.',
    };
  }

  return registerExpoPushToken(userId, { promptIfNeeded: true, forceRefresh: true });
}
