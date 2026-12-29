import { QueryClientProvider } from '@tanstack/react-query';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AnimatedSplashOverlay } from '@/components/ui/AnimatedSplashOverlay';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { useMenuRealtimeSync } from '@/features/menu/hooks';
import { useNotificationSetup } from '@/features/notifications/useNotificationSetup';
import { queryClient } from '@/lib/queryClient';
import { useUiStore } from '@/store/uiStore';
import { useAppTheme } from '@/theme/useAppTheme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

function RootNavigator() {
  const { isLoading, isPasswordRecovery, user } = useAuth();
  const { colors, isDark } = useAppTheme();
  const pathname = usePathname();
  const hasHydrated = useUiStore((s) => s.hasHydrated);
  const hasCompletedOnboarding = useUiStore((s) => s.hasCompletedOnboarding);
  const [splashDone, setSplashDone] = useState(isTestEnv);
  const checkedOnboardingRef = useRef(false);

  useNotificationSetup();
  useMenuRealtimeSync();

  useEffect(() => {
    if (!isLoading && hasHydrated) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [hasHydrated, isLoading]);

  useEffect(() => {
    if (isPasswordRecovery) {
      router.replace('/(auth)/reset-password');
    }
  }, [isPasswordRecovery]);

  useEffect(() => {
    if (checkedOnboardingRef.current) return;
    if (isTestEnv || isLoading || !hasHydrated || isPasswordRecovery) return;
    checkedOnboardingRef.current = true;

    if (!hasCompletedOnboarding && !user && (pathname === '/' || pathname === '/index')) {
      router.replace('/onboarding');
    }
  }, [hasCompletedOnboarding, hasHydrated, isLoading, isPasswordRecovery, pathname, user]);

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={!splashDone ? 'light' : isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700', fontSize: 17 },
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ title: 'Customize Dish' }} />
        <Stack.Screen name="cart" options={{ title: 'Your Cart' }} />
        <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
        <Stack.Screen name="address/index" options={{ title: 'Saved Addresses' }} />
        <Stack.Screen name="address/form" options={{ title: 'Delivery Address' }} />
        <Stack.Screen name="order/[id]" options={{ title: 'Order Details' }} />
        <Stack.Screen name="tracking/[id]" options={{ title: 'Order Tracking' }} />
        <Stack.Screen name="support" options={{ title: 'Help & Support' }} />
        <Stack.Screen name="legal/[doc]" options={{ title: 'Policy' }} />
      </Stack>

      {!splashDone ? (
        <AnimatedSplashOverlay
          isReady={!isLoading && hasHydrated}
          onFinish={() => setSplashDone(true)}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
