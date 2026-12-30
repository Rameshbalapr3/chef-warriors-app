import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorState, LoadingState } from '@/components/ui/StateViews';
import { BounceOnChange } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/features/auth/AuthContext';
import { DeliveryTrackerProvider } from '@/features/delivery/DeliveryTrackerContext';
import { triggerTapHaptic } from '@/lib/haptics';
import { AppRadius, AppShadows, AppSpacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import { isDeliveryUserRole } from '@/types/database';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type DeliveryTabName = 'index' | 'active' | 'history' | 'profile';

const DELIVERY_TAB_CONFIG: Record<
  DeliveryTabName,
  {
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: { label: 'Deliveries', activeIcon: 'bicycle', inactiveIcon: 'bicycle-outline' },
  active: { label: 'Active', activeIcon: 'navigate', inactiveIcon: 'navigate-outline' },
  history: { label: 'History', activeIcon: 'time', inactiveIcon: 'time-outline' },
  profile: { label: 'Profile', activeIcon: 'person', inactiveIcon: 'person-outline' },
};

function DeliveryTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const { colors } = useAppTheme();
  const { isCompactPhone, contentMaxWidth } = useResponsive();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 8);

  return (
    <View
      style={[
        styles.outerBar,
        AppShadows.sm,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingTop: 8,
          paddingBottom: bottomInset,
        },
      ]}>
      <View style={[styles.innerRow, { maxWidth: contentMaxWidth }]}>
        {state.routes.map((route, index) => {
          if (route.name === 'active') return null;
          const isFocused = state.index === index;
          const options = descriptors[route.key]?.options;
          const config = DELIVERY_TAB_CONFIG[route.name as DeliveryTabName] ?? {
            label: options?.title ?? route.name,
            activeIcon: 'ellipse',
            inactiveIcon: 'ellipse-outline',
          };
          const tint = isFocused ? colors.primary : colors.textMuted;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              onPress={() => {
                triggerTapHaptic('light');
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              style={({ pressed }) => [styles.tabBtn, { opacity: pressed ? 0.72 : 1 }]}>
              <BounceOnChange triggerKey={isFocused ? 'active' : 'idle'}>
                <View
                  style={[
                    styles.iconPill,
                    isFocused ? { backgroundColor: colors.primarySoft } : null,
                  ]}>
                  <Ionicons
                    name={isFocused ? config.activeIcon : config.inactiveIcon}
                    size={isCompactPhone ? 20 : 22}
                    color={tint}
                  />
                </View>
              </BounceOnChange>
              <Text
                style={[
                  styles.label,
                  { color: tint, fontWeight: isFocused ? '700' : '600' },
                ]}
                numberOfLines={1}>
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function DeliveryTabsLayout() {
  const { user, profile, profileError, isLoading, refreshProfile } = useAuth();

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading delivery workspace..." />
      </ScreenContainer>
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  // Fail closed when profile cannot be resolved or role is not canonical `driver`.
  if (!profile) {
    if (profileError) {
      return (
        <ScreenContainer>
          <ErrorState
            title="Unable to verify delivery access"
            message={profileError}
            onRetry={() => void refreshProfile()}
          />
        </ScreenContainer>
      );
    }
    return <Redirect href="/(tabs)" />;
  }

  if (!isDeliveryUserRole(profile.role)) {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <DeliveryTrackerProvider driverId={user.id}>
      <Tabs tabBar={(props) => <DeliveryTabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: 'Deliveries' }} />
        <Tabs.Screen name="active" options={{ href: null, title: 'Active Delivery' }} />
        <Tabs.Screen name="history" options={{ title: 'Delivery History' }} />
        <Tabs.Screen name="profile" options={{ title: 'Partner Profile' }} />
      </Tabs>
    </DeliveryTrackerProvider>
  );
}

const styles = StyleSheet.create({
  outerBar: {
    width: '100%',
    borderTopWidth: 1,
    paddingHorizontal: AppSpacing.xs,
  },
  innerRow: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  label: {
    fontSize: 11.5,
  },
});
