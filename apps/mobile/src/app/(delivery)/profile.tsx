import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeliveryLocationTracker } from '@/features/delivery/useDeliveryLocationTracker';
import { fetchMyDeliveryStaffProfile, setDeliveryAvailability } from '@/services/deliveryService';
import { setOrderNotificationsPreference } from '@/services/notificationsService';
import { type ThemePreference, useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function DeliveryProfileScreen() {
  const { colors } = useAppTheme();
  const { user, profile, signOut } = useAuth();
  const qc = useQueryClient();
  const themePreference = useUiStore((s) => s.themePreference);
  const setThemePreference = useUiStore((s) => s.setThemePreference);
  const orderNotificationsEnabled = useUiStore((s) => s.orderNotificationsEnabled);

  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const staffQuery = useQuery({
    queryKey: ['delivery-staff-profile', user?.id],
    queryFn: () => fetchMyDeliveryStaffProfile(user!.id),
    enabled: Boolean(user?.id),
  });

  const gpsDiag = useDeliveryLocationTracker({
    orderId: null,
    assignmentStatus: null,
    enabled: false,
  });

  const staff = staffQuery.data;
  const isAvailableOrBusy =
    staff?.availability_status === 'available' || staff?.availability_status === 'busy';

  const handleToggleDuty = async (next: boolean) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      await setDeliveryAvailability(next ? 'available' : 'offline');
      await qc.invalidateQueries({ queryKey: ['delivery-staff-profile', user?.id] });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer scrollable contentStyle={styles.scrollContent}>
      <Text style={[styles.title, { color: colors.text }]}>Partner Profile</Text>

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.name, { color: colors.text }]}>
          {profile?.full_name || 'Delivery Partner'}
        </Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {profile?.email ?? user?.email}
        </Text>
        {profile?.phone ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{profile.phone}</Text>
        ) : null}
        <View style={styles.badgeRow}>
          <StatusPill label="Chef Warriors Partner" tone="info" />
          <StatusPill
            label={staff?.is_active !== false ? 'Account Active' : 'Deactivated'}
            tone={staff?.is_active !== false ? 'success' : 'danger'}
          />
        </View>
        {staff?.vehicle_type || staff?.vehicle_number ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Vehicle: {staff.vehicle_type ?? 'Unset'}{' '}
            {staff.vehicle_number ? `• ${staff.vehicle_number}` : ''}
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Available for Deliveries</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Toggle off when taking a break or ending shift.
            </Text>
          </View>
          <Switch
            value={isAvailableOrBusy}
            disabled={busy || staff?.availability_status === 'busy'}
            onValueChange={(v) => void handleToggleDuty(v)}
          />
        </View>

        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Push Notifications</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Alerts for newly assigned deliveries.
            </Text>
          </View>
          <Switch
            value={orderNotificationsEnabled}
            onValueChange={(enabled) => {
              if (!user) return;
              void setOrderNotificationsPreference({ userId: user.id, enabled });
            }}
          />
        </View>
      </View>

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Location Sharing</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {gpsDiag.permissionStatus === 'granted'
            ? 'Live GPS is turned on so customers can track deliveries.'
            : 'Turn on location sharing so customers can track active deliveries.'}
        </Text>
        {gpsDiag.permissionStatus !== 'granted' ? (
          <AppButton
            title="Enable Location Sharing"
            variant="outline"
            size="sm"
            onPress={() => void gpsDiag.requestPermission()}
          />
        ) : null}
      </View>

      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((opt) => (
            <AppButton
              key={opt.value}
              title={opt.label}
              size="sm"
              variant={themePreference === opt.value ? 'primary' : 'outline'}
              style={{ flex: 1 }}
              onPress={() => setThemePreference(opt.value)}
            />
          ))}
        </View>
      </View>

      {errorMessage ? (
        <Text style={[styles.meta, { color: colors.danger }]}>{errorMessage}</Text>
      ) : null}

      <AppButton title="Sign Out" variant="danger" onPress={() => void signOut()} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: AppSpacing.lg,
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.xxxl,
  },
  title: {
    ...AppTypography.h1,
    fontWeight: '800',
  },
  card: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.lg,
    gap: AppSpacing.sm,
  },
  name: {
    ...AppTypography.h3,
    fontWeight: '800',
  },
  sectionTitle: {
    ...AppTypography.title,
    fontWeight: '700',
  },
  meta: {
    ...AppTypography.bodySmall,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.md,
  },
  themeRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
});
