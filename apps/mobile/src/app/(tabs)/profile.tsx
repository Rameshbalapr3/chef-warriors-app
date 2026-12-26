import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { profileSchema, type ProfileFormValues } from '@/schemas/auth';
import {
  fetchAddresses,
  formatAddressSummary,
  resolveActiveAddress,
} from '@/services/addressService';
import { mapAuthErrorMessage, updateProfile } from '@/services/authService';
import { setOrderNotificationsPreference } from '@/services/notificationsService';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function ProfileScreen() {
  const { colors } = useAppTheme();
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
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [updatingPushPref, setUpdatingPushPref] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
    enabled: Boolean(user?.id),
  });

  const activeAddress = useMemo(
    () => resolveActiveAddress(addressesQuery.data ?? [], selectedAddressId),
    [addressesQuery.data, selectedAddressId],
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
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
    <ScreenContainer scrollable keyboardAvoiding>
      <Text style={[styles.title, { color: colors.text }]}>Account & Settings</Text>

      {user ? (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Profile Details</Text>
            <View style={[styles.roleBadge, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.roleText, { color: colors.primary }]}>
                Role: {profile?.role ?? 'customer'}
              </Text>
            </View>
          </View>
          <Text style={[styles.emailText, { color: colors.textSecondary }]}>{user.email}</Text>

          {profileError ? (
            <View
              style={[
                styles.feedbackBox,
                { backgroundColor: colors.warningSoft, borderColor: colors.warning },
              ]}>
              <Text style={[styles.feedback, { color: colors.text }]}>{profileError}</Text>
              <Pressable onPress={() => void refreshProfile()}>
                <Text style={[styles.retryText, { color: colors.primary }]}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {statusMessage ? (
            <Text style={[styles.feedback, { color: colors.success }]}>{statusMessage}</Text>
          ) : null}
          {errorMessage ? (
            <Text style={[styles.feedback, { color: colors.danger }]}>{errorMessage}</Text>
          ) : null}

          <Controller
            control={control}
            name="fullName"
            render={({ field: { onChange, onBlur, value } }) => (
              <AppInput
                label="Full Name"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.fullName?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, onBlur, value } }) => (
              <AppInput
                label="Mobile Number"
                keyboardType="phone-pad"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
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
      ) : (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Guest Browsing</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Sign in to save addresses, receive order updates, and checkout quickly.
          </Text>
          <AppButton
            title="Sign In / Create Account"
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
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Notification Preferences</Text>
          {lastNotificationPermission === 'denied' ? (
            <View style={[styles.statusChip, { backgroundColor: colors.warningSoft }]}>
              <Text style={[styles.statusChipText, { color: colors.warning }]}>
                Permission Declined
              </Text>
            </View>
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
            trackColor={{ false: colors.border, true: colors.primary }}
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
          <View style={[styles.statusChip, { backgroundColor: colors.successSoft }]}>
            <Text style={[styles.statusChipText, { color: colors.success }]}>Always Enabled</Text>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.menuGroup,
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
          title="Saved Addresses"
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
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
        />
      </View>

      {user ? (
        <AppButton
          title="Sign Out"
          variant="outline"
          loading={signingOut}
          onPress={handleSignOut}
        />
      ) : null}
    </ScreenContainer>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.menuRow, { borderBottomColor: colors.border }]}>
      <Ionicons name={icon} size={20} color={colors.primary} />
      <View style={styles.menuRowCopy}>
        <Text style={[styles.menuRowTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.menuRowSub, { color: colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { ...AppTypography.h2 },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  cardTitle: { ...AppTypography.h3 },
  roleBadge: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 3,
    borderRadius: AppRadius.pill,
  },
  roleText: {
    ...AppTypography.caption,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  emailText: { ...AppTypography.bodySmall },
  subtitle: { ...AppTypography.bodySmall },
  feedbackBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: AppSpacing.sm,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
  },
  feedback: { ...AppTypography.bodySmall, fontWeight: '600', flexShrink: 1 },
  retryText: { ...AppTypography.caption, fontWeight: '700' },
  menuGroup: {
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuRowCopy: {
    flex: 1,
    gap: 2,
  },
  menuRowTitle: {
    ...AppTypography.body,
    fontWeight: '600',
  },
  menuRowSub: {
    ...AppTypography.caption,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
    paddingTop: AppSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  prefCopy: {
    flex: 1,
    gap: 2,
  },
  prefTitle: {
    ...AppTypography.body,
    fontWeight: '600',
  },
  prefSub: {
    ...AppTypography.caption,
  },
  prefFeedback: {
    ...AppTypography.caption,
    fontWeight: '600',
  },
  statusChip: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 4,
    borderRadius: AppRadius.pill,
  },
  statusChipText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
