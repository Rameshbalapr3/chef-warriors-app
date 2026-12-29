import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { type InfiniteData, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput, type AppInputRef } from '@/components/ui/AppInput';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import { ORDER_STATUS_META, isOrderActive } from '@/features/orders/orderStatus';
import { profileSchema, type ProfileFormValues } from '@/schemas/auth';
import {
  fetchAddresses,
  formatAddressSummary,
  resolveActiveAddress,
} from '@/services/addressService';
import { mapAuthErrorMessage, updateProfile } from '@/services/authService';
import { setOrderNotificationsPreference } from '@/services/notificationsService';
import { selectCartCount, useCartStore } from '@/store/cartStore';
import { type ThemePreference, useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Order } from '@/types/database';

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
];

export default function ProfileScreen() {
  const { colors } = useAppTheme();
  const qc = useQueryClient();
  const {
    user,
    profile,
    profileError,
    isLoading,
    isConfigured,
    refreshProfile,
    signOut,
  } = useAuth();
  const selectedAddressId = useUiStore((s) => s.selectedAddressId);
  const orderNotificationsEnabled = useUiStore((s) => s.orderNotificationsEnabled);
  const lastNotificationPermission = useUiStore((s) => s.lastNotificationPermission);
  const themePreference = useUiStore((s) => s.themePreference);
  const setThemePreference = useUiStore((s) => s.setThemePreference);
  const cartItems = useCartStore((s) => s.items);
  const cartCount = selectCartCount(cartItems);
  const phoneInputRef = useRef<AppInputRef>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [updatingPushPref, setUpdatingPushPref] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
    enabled: Boolean(user?.id),
  });

  const savedAddresses = useMemo(() => addressesQuery.data ?? [], [addressesQuery.data]);
  const activeAddress = useMemo(
    () => resolveActiveAddress(savedAddresses, selectedAddressId),
    [savedAddresses, selectedAddressId],
  );

  const cachedOrdersData = user?.id
    ? qc.getQueryData<InfiniteData<{ orders: Order[]; hasMore: boolean }>>(['orders', user.id])
    : undefined;
  const activeOrder = useMemo(() => {
    const allOrders = cachedOrdersData?.pages.flatMap((page) => page.orders) ?? [];
    return allOrders.find((order) => isOrderActive(order.status)) ?? null;
  }, [cachedOrdersData]);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: profile?.full_name ?? '',
      phone: profile?.phone ?? '',
    },
  });

  useEffect(() => {
    reset({
      fullName: profile?.full_name ?? '',
      phone: profile?.phone ?? '',
    });
  }, [profile?.full_name, profile?.phone, reset]);

  if (isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Restoring your session..." />
      </ScreenContainer>
    );
  }

  const initials = (profile?.full_name || user?.email || 'CW')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const onSaveProfile = async (values: ProfileFormValues) => {
    if (!user) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await updateProfile(user.id, values);
      await refreshProfile();
      setStatusMessage('Profile updated.');
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err, 'Unable to update profile.'));
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setErrorMessage(null);
    try {
      await signOut();
      setStatusMessage(null);
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err, 'Unable to sign out.'));
    } finally {
      setSigningOut(false);
    }
  };

  const handleToggleOrderNotifications = async (nextEnabled: boolean) => {
    if (!user) {
      router.push({ pathname: '/(auth)/sign-in', params: { redirect: '/(tabs)/profile' } });
      return;
    }
    setUpdatingPushPref(true);
    try {
      const result = await setOrderNotificationsPreference({
        userId: user.id,
        enabled: nextEnabled,
      });
      setPushMessage(result.message);
    } catch (err) {
      setPushMessage(
        err instanceof Error ? err.message : 'Unable to update notification preference.',
      );
    } finally {
      setUpdatingPushPref(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding contentStyle={styles.scrollContent}>
      <Text style={[styles.title, { color: colors.text }]}>Account & Settings</Text>

      {user ? (
        <>
          {/* Identity Banner Card */}
          <FadeInView offsetY={10}>
            <View
              style={[
                styles.identityCard,
                AppShadows.sm,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
            <View style={[styles.avatarCircle, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.avatarText, { color: colors.primary }]}>{initials || 'CW'}</Text>
            </View>
            <View style={styles.identityCopy}>
              <Text style={[styles.identityName, { color: colors.text }]} numberOfLines={1}>
                {profile?.full_name || 'Chef Warriors Member'}
              </Text>
              <Text style={[styles.emailText, { color: colors.textSecondary }]} numberOfLines={1}>
                {user.email}
              </Text>
              <View style={styles.identityBadgesRow}>
                <StatusPill label={`Role: ${profile?.role ?? 'customer'}`} tone="info" />
                {user.email_confirmed_at ? (
                  <StatusPill label="Verified" tone="success" />
                ) : null}
              </View>
            </View>
            </View>
          </FadeInView>

          {/* Active Order Shortcut (from cached orders when present) */}
          {activeOrder ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/tracking/[id]', params: { id: activeOrder.id } })
              }
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.activeOrderBanner,
                AppShadows.xs,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}>
              <View style={styles.activeOrderCopy}>
                <Text style={[styles.activeOrderTitle, { color: colors.text }]}>
                  Order #{activeOrder.order_number} •{' '}
                  {ORDER_STATUS_META[activeOrder.status].label}
                </Text>
                <Text style={[styles.activeOrderSub, { color: colors.textSecondary }]}>
                  Tap to track live delivery status
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </Pressable>
          ) : null}

          {/* Quick Actions */}
          <View style={styles.quickActionsRow}>
            <QuickActionTile
              icon="receipt-outline"
              label="Orders"
              onPress={() => router.push('/(tabs)/orders')}
            />
            <QuickActionTile
              icon="location-outline"
              label={savedAddresses.length > 0 ? `Addresses (${savedAddresses.length})` : 'Addresses'}
              onPress={() => router.push('/address')}
            />
            {cartCount > 0 ? (
              <QuickActionTile
                icon="bag-handle-outline"
                label={`Cart (${cartCount})`}
                onPress={() => router.push('/cart')}
              />
            ) : (
              <QuickActionTile
                icon="headset-outline"
                label="Support"
                onPress={() => router.push('/support')}
              />
            )}
          </View>

          {/* Profile Details Form */}
          <View
            style={[
              styles.card,
              AppShadows.xs,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Profile Details</Text>
              {isDirty ? (
                <Pressable
                  onPress={() => {
                    reset({
                      fullName: profile?.full_name ?? '',
                      phone: profile?.phone ?? '',
                    });
                    setStatusMessage(null);
                    setErrorMessage(null);
                  }}
                  accessibilityRole="button">
                  <Text style={[styles.retryText, { color: colors.primary }]}>Reset</Text>
                </Pressable>
              ) : null}
            </View>

            {profileError ? (
              <View
                style={[
                  styles.feedbackBox,
                  { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                ]}>
                <Text style={[styles.feedback, { color: colors.text }]}>{profileError}</Text>
                <Pressable onPress={() => void refreshProfile()} accessibilityRole="button">
                  <Text style={[styles.retryText, { color: colors.primary }]}>Retry</Text>
                </Pressable>
              </View>
            ) : null}

            {statusMessage ? (
              <View style={[styles.inlineAlert, { backgroundColor: colors.successSoft }]}>
                <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                <Text style={[styles.feedback, { color: colors.success }]}>{statusMessage}</Text>
              </View>
            ) : null}
            {errorMessage ? (
              <View style={[styles.inlineAlert, { backgroundColor: colors.dangerSoft }]}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={[styles.feedback, { color: colors.danger }]}>{errorMessage}</Text>
              </View>
            ) : null}

            <Controller
              control={control}
              name="fullName"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  label="Full Name"
                  leftIcon="person-outline"
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => phoneInputRef.current?.focus()}
                  value={value}
                  onBlur={onBlur}
                  onChangeText={(next) => {
                    if (statusMessage) setStatusMessage(null);
                    onChange(next);
                  }}
                  error={errors.fullName?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="phone"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  ref={phoneInputRef}
                  label="Mobile Number"
                  leftIcon="call-outline"
                  autoComplete="tel"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit(onSaveProfile)();
                  }}
                  value={value}
                  onBlur={onBlur}
                  onChangeText={(next) => {
                    if (statusMessage) setStatusMessage(null);
                    onChange(next);
                  }}
                  error={errors.phone?.message}
                />
              )}
            />

            <AppButton
              title="Save Profile"
              onPress={handleSubmit(onSaveProfile)}
              loading={isSubmitting}
            />
          </View>
        </>
      ) : (
        <View
          style={[
            styles.guestCard,
            AppShadows.sm,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={[styles.guestIconWrap, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="person-outline" size={26} color={colors.primary} />
          </View>
          <View style={styles.guestCopy}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Guest Browsing</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Sign in to save addresses, receive order updates, and checkout quickly.
            </Text>
          </View>
          <AppButton
            title="Sign In / Create Account"
            rightIcon="arrow-forward"
            onPress={() =>
              router.push({ pathname: '/(auth)/sign-in', params: { redirect: '/(tabs)/profile' } })
            }
            disabled={!isConfigured}
          />
        </View>
      )}

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Notification Preferences</Text>
          {lastNotificationPermission === 'denied' ? (
            <StatusPill label="Permission Declined" tone="warning" />
          ) : null}
        </View>

        <View style={styles.prefRow}>
          <View style={styles.prefCopy}>
            <Text style={[styles.prefTitle, { color: colors.text }]}>
              Order Status Notifications
            </Text>
            <Text style={[styles.prefSub, { color: colors.textSecondary }]}>
              Receive alerts when your order is placed, accepted, prepared, out for delivery, or delivered.
            </Text>
          </View>
          <Switch
            value={orderNotificationsEnabled}
            onValueChange={(value) => void handleToggleOrderNotifications(value)}
            disabled={updatingPushPref}
            accessibilityRole="switch"
            accessibilityLabel="Order Status Notifications"
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {pushMessage ? (
          <Text style={[styles.prefFeedback, { color: colors.textSecondary }]}>
            {pushMessage}
          </Text>
        ) : null}

        <View style={[styles.securityRow, { borderTopColor: colors.border }]}>
          <View style={styles.prefCopy}>
            <Text style={[styles.prefTitle, { color: colors.text }]}>
              Account & Security Alerts
            </Text>
            <Text style={[styles.prefSub, { color: colors.textSecondary }]}>
              Password recovery, email verification, and account security notices remain active.
            </Text>
          </View>
          <StatusPill label="Always Enabled" tone="success" />
        </View>
      </View>

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((option) => {
            const active = themePreference === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setThemePreference(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.themeChip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceElevated,
                    borderColor: active ? colors.primary : colors.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}>
                <Ionicons
                  name={option.icon}
                  size={15}
                  color={active ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.themeChipText,
                    { color: active ? colors.primary : colors.text },
                  ]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View
        style={[
          styles.menuGroup,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <MenuRow
          icon="receipt-outline"
          title="My Orders"
          subtitle="View active orders, receipts, and live status"
          onPress={() => router.push('/(tabs)/orders')}
        />
        <MenuRow
          icon="location-outline"
          title={savedAddresses.length > 0 ? `Saved Addresses (${savedAddresses.length})` : 'Saved Addresses'}
          subtitle={
            activeAddress
              ? `${activeAddress.label}: ${formatAddressSummary(activeAddress)}`
              : user
                ? 'Manage Home, Work, and Other delivery addresses'
                : 'Sign in to manage saved delivery addresses'
          }
          onPress={() =>
            router.push(
              user
                ? '/address'
                : { pathname: '/(auth)/sign-in', params: { redirect: '/address' } },
            )
          }
        />
        {user ? (
          <MenuRow
            icon="key-outline"
            title="Change Password"
            subtitle="Update your account password"
            onPress={() => router.push('/(auth)/reset-password')}
          />
        ) : null}
        <MenuRow
          icon="headset-outline"
          title="Help & Support"
          onPress={() => router.push('/support')}
        />
        <MenuRow
          icon="document-text-outline"
          title="Privacy Policy"
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
        />
        <MenuRow
          icon="shield-checkmark-outline"
          title="Terms & Refund Policy"
          isLast
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
        />
      </View>

      {user ? (
        confirmingSignOut ? (
          <View
            style={[
              styles.confirmSignOutCard,
              { backgroundColor: colors.surface, borderColor: colors.danger },
            ]}>
            <Text style={[styles.confirmSignOutTitle, { color: colors.text }]}>
              Sign out of Chef Warriors?
            </Text>
            <Text style={[styles.confirmSignOutSub, { color: colors.textSecondary }]}>
              Your cart stays saved on this device.
            </Text>
            <View style={styles.confirmSignOutRow}>
              <AppButton
                title="Cancel"
                variant="outline"
                onPress={() => setConfirmingSignOut(false)}
                style={styles.confirmBtn}
              />
              <AppButton
                title="Confirm Sign Out"
                variant="primary"
                loading={signingOut}
                onPress={() => {
                  setConfirmingSignOut(false);
                  void handleSignOut();
                }}
                style={styles.confirmBtn}
              />
            </View>
          </View>
        ) : (
          <AppButton
            title="Sign Out"
            variant="outline"
            leftIcon="log-out-outline"
            loading={signingOut}
            onPress={() => setConfirmingSignOut(true)}
          />
        )
      ) : null}

      <Text style={[styles.versionFooter, { color: colors.textMuted }]}>
        Chef Warriors • v{appVersion}
      </Text>
    </ScreenContainer>
  );
}

function QuickActionTile({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.quickTile,
        AppShadows.xs,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}>
      <View style={[styles.quickTileIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={[styles.quickTileLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  isLast = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  isLast?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.menuRow,
        !isLast ? { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth } : null,
        { backgroundColor: pressed ? colors.surfaceTint : 'transparent' },
      ]}>
      <View style={[styles.menuIconWrap, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.menuRowCopy}>
        <Text style={[styles.menuRowTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.menuRowSub, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: AppSpacing.xxl,
    gap: AppSpacing.md,
  },
  title: { ...AppTypography.h1 },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...AppTypography.h2,
    fontWeight: '800',
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  identityName: {
    ...AppTypography.h3,
  },
  emailText: {
    ...AppTypography.bodySmall,
  },
  identityBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  activeOrderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    padding: AppSpacing.md + 2,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  activeOrderCopy: {
    flex: 1,
    gap: 2,
  },
  activeOrderTitle: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  activeOrderSub: {
    ...AppTypography.caption,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: AppSpacing.md,
    paddingHorizontal: AppSpacing.xs,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  quickTileIcon: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTileLabel: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  themeRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  themeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: AppSpacing.sm + 2,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  themeChipText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  confirmSignOutCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  confirmSignOutTitle: {
    ...AppTypography.title,
  },
  confirmSignOutSub: {
    ...AppTypography.caption,
  },
  confirmSignOutRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  confirmBtn: {
    flex: 1,
  },
  versionFooter: {
    ...AppTypography.caption,
    textAlign: 'center',
    marginTop: AppSpacing.xs,
  },
  guestCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  guestIconWrap: {
    width: 50,
    height: 50,
    borderRadius: AppRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestCopy: {
    gap: 4,
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
    flexWrap: 'wrap',
  },
  cardTitle: { ...AppTypography.h3 },
  subtitle: { ...AppTypography.bodySmall },
  feedbackBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  inlineAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
  },
  feedback: { ...AppTypography.bodySmall, fontWeight: '600', flexShrink: 1 },
  retryText: { ...AppTypography.caption, fontWeight: '700' },
  menuGroup: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.md + 2,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  menuRowTitle: {
    ...AppTypography.title,
  },
  menuRowSub: {
    ...AppTypography.caption,
    fontWeight: '400',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  securityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
    paddingTop: AppSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  prefCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prefTitle: {
    ...AppTypography.body,
    fontWeight: '600',
  },
  prefSub: {
    ...AppTypography.caption,
    fontWeight: '400',
  },
  prefFeedback: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
});
