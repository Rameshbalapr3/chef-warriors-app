import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs, type Href } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BounceOnChange } from '@/components/ui/Motion';
import { useAuth } from '@/features/auth/AuthContext';
import { triggerTapHaptic } from '@/lib/haptics';
import { selectCartCount, useCartStore } from '@/store/cartStore';
import { AppRadius, AppShadows, AppSpacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';
import { isDeliveryUserRole } from '@/types/database';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type TabRouteName = 'index' | 'search' | 'orders' | 'profile';

const TAB_CONFIG: Record<
  TabRouteName,
  {
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: { label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  search: { label: 'Menu', activeIcon: 'restaurant', inactiveIcon: 'restaurant-outline' },
  orders: { label: 'Orders', activeIcon: 'receipt', inactiveIcon: 'receipt-outline' },
  profile: { label: 'Profile', activeIcon: 'person', inactiveIcon: 'person-outline' },
};

function CustomTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const { colors } = useAppTheme();
  const { isCompactPhone, isTablet, isLandscape, contentMaxWidth } = useResponsive();
  const cartCount = useCartStore((s) => selectCartCount(s.items));
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 8);
  const horizontalLayout = isTablet || isLandscape;

  return (
    <View
      style={[
        styles.outerBar,
        AppShadows.sm,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingTop: isLandscape ? 6 : 8,
          paddingBottom: isLandscape ? Math.max(insets.bottom, 6) : bottomInset,
        },
      ]}>
      <View style={[styles.innerRow, { maxWidth: contentMaxWidth }]}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const options = descriptors[route.key]?.options;
          const config = TAB_CONFIG[route.name as TabRouteName] ?? {
            label: options?.title ?? route.name,
            activeIcon: 'ellipse',
            inactiveIcon: 'ellipse-outline',
          };
          const showBadge = route.name === 'index' && cartCount > 0;
          const tint = isFocused ? colors.primary : colors.textMuted;

          const onPress = () => {
            triggerTapHaptic('light');
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? config.label}
              testID={options?.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.tabBtn,
                horizontalLayout ? styles.tabBtnHorizontal : styles.tabBtnVertical,
                { opacity: pressed ? 0.72 : 1 },
              ]}>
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
                  {showBadge ? (
                    <BounceOnChange triggerKey={cartCount} style={[styles.badge, { backgroundColor: colors.primary }]}>
                      <Text style={styles.badgeText} numberOfLines={1}>
                        {cartCount > 99 ? '99+' : cartCount}
                      </Text>
                    </BounceOnChange>
                  ) : null}
                </View>
              </BounceOnChange>

              <Text
                style={[
                  styles.label,
                  {
                    color: tint,
                    fontSize: isCompactPhone ? 10.5 : horizontalLayout ? 12 : 11.5,
                    fontWeight: isFocused ? '700' : '600',
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}>
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { user, profile } = useAuth();

  if (user && isDeliveryUserRole(profile?.role)) {
    return <Redirect href={'/(delivery)' as Href} />;
  }

  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Menu' }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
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
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnVertical: {
    flexDirection: 'column',
    gap: 3,
    paddingVertical: 2,
  },
  tabBtnHorizontal: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 6,
  },
  iconPill: {
    position: 'relative',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  label: {
    lineHeight: 15,
    textAlign: 'center',
  },
});
