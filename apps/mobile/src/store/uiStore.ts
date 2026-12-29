import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type NotificationPermissionCache =
  | 'granted'
  | 'denied'
  | 'undetermined'
  | 'unsupported';

export type ThemePreference = 'system' | 'light' | 'dark';

interface UiState {
  hasHydrated: boolean;
  hasCompletedOnboarding: boolean;
  selectedAddressId: string | null;
  appliedCouponCode: string | null;
  orderNotificationsEnabled: boolean;
  themePreference: ThemePreference;
  lastRegisteredPushToken: string | null;
  lastRegisteredPushUserId: string | null;
  lastNotificationPermission: NotificationPermissionCache | null;
  setHasHydrated: (hydrated: boolean) => void;
  setHasCompletedOnboarding: (done: boolean) => void;
  setSelectedAddressId: (addressId: string | null) => void;
  setAppliedCouponCode: (code: string | null) => void;
  setOrderNotificationsEnabled: (enabled: boolean) => void;
  setThemePreference: (theme: ThemePreference) => void;
  setPushRegistrationCache: (params: {
    token: string | null;
    userId: string | null;
    permission: NotificationPermissionCache;
  }) => void;
  resetCheckoutUi: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      hasHydrated: false,
      hasCompletedOnboarding: false,
      selectedAddressId: null,
      appliedCouponCode: null,
      orderNotificationsEnabled: true,
      themePreference: 'system',
      lastRegisteredPushToken: null,
      lastRegisteredPushUserId: null,
      lastNotificationPermission: null,
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      setHasCompletedOnboarding: (done) => set({ hasCompletedOnboarding: done }),
      setSelectedAddressId: (addressId) => set({ selectedAddressId: addressId }),
      setAppliedCouponCode: (code) => set({ appliedCouponCode: code }),
      setOrderNotificationsEnabled: (enabled) =>
        set({ orderNotificationsEnabled: enabled }),
      setThemePreference: (themePreference) => set({ themePreference }),
      setPushRegistrationCache: ({ token, userId, permission }) =>
        set({
          lastRegisteredPushToken: token,
          lastRegisteredPushUserId: userId,
          lastNotificationPermission: permission,
        }),
      resetCheckoutUi: () => set({ appliedCouponCode: null }),
    }),
    {
      name: 'chef-warriors-ui-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        selectedAddressId: state.selectedAddressId,
        appliedCouponCode: state.appliedCouponCode,
        orderNotificationsEnabled: state.orderNotificationsEnabled,
        themePreference: state.themePreference,
        lastRegisteredPushToken: state.lastRegisteredPushToken,
        lastRegisteredPushUserId: state.lastRegisteredPushUserId,
        lastNotificationPermission: state.lastNotificationPermission,
      }),
      onRehydrateStorage: () => () => {
        void Promise.resolve().then(() => {
          useUiStore.getState().setHasHydrated(true);
        });
      },
    },
  ),
);
