import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/features/auth/AuthContext';
import {
  buildAuthProtectedNotificationRoute,
  handlePushTokenRefresh,
  isExpoGoAndroidRemotePushBlocked,
  parseOrderNotificationTarget,
  registerExpoPushToken,
} from '@/services/notificationsService';
import { useUiStore } from '@/store/uiStore';

/**
 * Coordinates foreground/background/cold-start notification listeners,
 * push token sync/refresh for authenticated customers, and auth-guarded navigation.
 */
export function useNotificationSetup() {
  const { user, isLoading } = useAuth();
  const qc = useQueryClient();
  const handledResponseIdsRef = useRef<Set<string>>(new Set());
  const userId = user?.id;
  const orderNotificationsEnabled = useUiStore((s) => s.orderNotificationsEnabled);

  // Sync token silently when user is authenticated & permission already granted (or detect revocation)
  useEffect(() => {
    if (!userId || !orderNotificationsEnabled) return;
    void registerExpoPushToken(userId, { promptIfNeeded: false }).catch(() => {});
  }, [userId, orderNotificationsEnabled]);

  // Listen for OS push token rotation (skip in Expo Go on Android where SDK 53+ blocks push token listeners)
  useEffect(() => {
    if (!userId || Platform.OS === 'web' || isExpoGoAndroidRemotePushBlocked()) return;

    let tokenSub: { remove: () => void } | null = null;
    try {
      tokenSub = Notifications.addPushTokenListener((tokenObj) => {
        const nextToken = typeof tokenObj?.data === 'string' ? tokenObj.data : '';
        if (!nextToken) return;
        void handlePushTokenRefresh({ userId, newToken: nextToken }).catch(() => {});
      });
    } catch {
      return;
    }

    return () => {
      tokenSub?.remove();
    };
  }, [userId]);

  // Foreground notification receipt: refresh relevant order queries automatically
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const rawData = notification?.request?.content?.data as
        | Record<string, unknown>
        | undefined;
      const target = parseOrderNotificationTarget(rawData);
      if (target.orderId) {
        void qc.invalidateQueries({ queryKey: ['order-detail', target.orderId] });
        void qc.invalidateQueries({ queryKey: ['delivery-detail', target.orderId] });
      }
      if (userId) {
        void qc.invalidateQueries({ queryKey: ['orders', userId] });
        void qc.invalidateQueries({ queryKey: ['delivery-assignments', userId] });
      }
    });

    return () => {
      receivedSub.remove();
    };
  }, [qc, userId]);

  // Notification tap handling (background + open + cold-start) protected by auth state
  useEffect(() => {
    if (isLoading) return;

    const processResponse = async (
      response: Notifications.NotificationResponse | null | undefined,
    ) => {
      if (!response) return;
      const responseId = response.notification?.request?.identifier ?? '';
      if (responseId && handledResponseIdsRef.current.has(responseId)) {
        return;
      }
      if (responseId) {
        handledResponseIdsRef.current.add(responseId);
      }

      const rawData = response.notification?.request?.content?.data as
        | Record<string, unknown>
        | undefined;
      const parsed = parseOrderNotificationTarget(rawData);
      const navTarget = await buildAuthProtectedNotificationRoute(parsed, Boolean(userId));

      if (navTarget.params) {
        router.push({
          pathname: navTarget.pathname as
            | '/tracking/[id]'
            | '/order/[id]'
            | '/delivery/[id]'
            | '/(auth)/sign-in',
          params: navTarget.params,
        } as never);
      } else {
        router.push(navTarget.pathname as never);
      }
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      void processResponse(response);
    });

    void Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => processResponse(lastResponse))
      .catch(() => {});

    return () => {
      responseSub.remove();
    };
  }, [isLoading, userId]);
}
