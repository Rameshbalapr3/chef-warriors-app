import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import {
  deleteAddress,
  fetchAddresses,
  formatAddressSummary,
  resolveActiveAddress,
  setDefaultAddress,
} from '@/services/addressService';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Address } from '@/types/database';

const LABEL_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Home: 'home-outline',
  Work: 'briefcase-outline',
  Other: 'location-outline',
};

export default function AddressesScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { selectMode } = useLocalSearchParams<{ selectMode?: string }>();
  const qc = useQueryClient();

  const selectedAddressId = useUiStore((s) => s.selectedAddressId);
  const setSelectedAddressId = useUiStore((s) => s.setSelectedAddressId);
  const [actionError, setActionError] = useState<string | null>(null);

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => fetchAddresses(user!.id),
    enabled: Boolean(user?.id),
  });

  const addresses = useMemo(() => addressesQuery.data ?? [], [addressesQuery.data]);
  const activeAddress = useMemo(
    () => resolveActiveAddress(addresses, selectedAddressId),
    [addresses, selectedAddressId],
  );

  const deleteMutation = useMutation({
    mutationFn: (addressId: string) => deleteAddress(user!.id, addressId),
    onSuccess: (_data, deletedId) => {
      setActionError(null);
      if (selectedAddressId === deletedId) {
        const remaining = addresses.filter((a) => a.id !== deletedId);
        const fallback = resolveActiveAddress(remaining, null);
        setSelectedAddressId(fallback?.id ?? null);
      }
      void qc.invalidateQueries({ queryKey: ['addresses', user?.id] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : 'Unable to delete address.');
    },
  });

  const defaultMutation = useMutation({
    mutationFn: (addressId: string) => setDefaultAddress(user!.id, addressId),
    onSuccess: (updated) => {
      setActionError(null);
      setSelectedAddressId(updated.id);
      void qc.invalidateQueries({ queryKey: ['addresses', user?.id] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : 'Unable to update default address.');
    },
  });

  if (!user) {
    return <RequireAuth redirectTo="/address">{null}</RequireAuth>;
  }

  if (addressesQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading saved addresses..." />
      </ScreenContainer>
    );
  }

  if (addressesQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load saved addresses."
          onRetry={() => void addressesQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const handleSelect = (address: Address) => {
    setActionError(null);
    setSelectedAddressId(address.id);
    if (selectMode === '1') {
      router.back();
    }
  };

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={addressesQuery.isRefetching}
            onRefresh={() => void addressesQuery.refetch()}
            tintColor={colors.primary}
          />
        }>
        <AppButton title="Add New Address" onPress={() => router.push('/address/form')} />

        {activeAddress ? (
          <View
            style={[
              styles.activeBanner,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
            <View style={styles.activeBannerCopy}>
              <Text style={[styles.activeBannerTitle, { color: colors.text }]}>
                Delivering to: {activeAddress.label} ({activeAddress.recipient_name})
              </Text>
              <Text
                style={[styles.activeBannerSub, { color: colors.textSecondary }]}
                numberOfLines={1}>
                {formatAddressSummary(activeAddress)}
              </Text>
            </View>
          </View>
        ) : null}

        {actionError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{actionError}</Text>
          </View>
        ) : null}

        {addresses.length === 0 ? (
          <EmptyState
            icon="location-outline"
            title="No saved addresses"
            message="Add your Home, Work, or Other delivery address to speed up checkout."
          />
        ) : (
          addresses.map((addr) => {
            const isSelected = activeAddress?.id === addr.id;
            const iconName = LABEL_ICONS[addr.label] ?? 'location-outline';

            return (
              <Pressable
                key={addr.id}
                onPress={() => handleSelect(addr)}
                accessibilityRole="button"
                accessibilityLabel={`Select ${addr.label} address`}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}>
                <View style={styles.cardTop}>
                  <View style={styles.labelRow}>
                    <Ionicons name={iconName} size={18} color={colors.primary} />
                    <Text style={[styles.label, { color: colors.text }]}>{addr.label}</Text>
                    {addr.is_default ? (
                      <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
                        <Text style={[styles.badgeText, { color: colors.primary }]}>Default</Text>
                      </View>
                    ) : null}
                    {isSelected ? (
                      <View style={[styles.badge, { backgroundColor: colors.successSoft }]}>
                        <Text style={[styles.badgeText, { color: colors.success }]}>Selected</Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/address/form', params: { id: addr.id } })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${addr.label}`}>
                      <Ionicons name="create-outline" size={20} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => deleteMutation.mutate(addr.id)}
                      disabled={deleteMutation.isPending}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${addr.label}`}>
                      <Ionicons name="trash-outline" size={20} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>

                <Text style={[styles.recipient, { color: colors.text }]}>
                  {addr.recipient_name} • {addr.phone}
                </Text>
                <Text style={[styles.addressText, { color: colors.textSecondary }]}>
                  {formatAddressSummary(addr)}
                </Text>
                {addr.delivery_instructions ? (
                  <Text style={[styles.instructions, { color: colors.textMuted }]}>
                    Instructions: {addr.delivery_instructions}
                  </Text>
                ) : null}

                {!addr.is_default ? (
                  <Pressable
                    onPress={() => defaultMutation.mutate(addr.id)}
                    disabled={defaultMutation.isPending}
                    accessibilityRole="button"
                    accessibilityLabel={`Set ${addr.label} as default`}
                    style={styles.setDefaultBtn}>
                    <Text style={[styles.setDefaultText, { color: colors.primary }]}>
                      Set as Default
                    </Text>
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: AppSpacing.lg,
    gap: AppSpacing.md,
    flexGrow: 1,
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  activeBannerCopy: { flex: 1, gap: 2 },
  activeBannerTitle: { ...AppTypography.bodySmall, fontWeight: '700' },
  activeBannerSub: { ...AppTypography.caption },
  errorBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: { ...AppTypography.bodySmall },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1.5,
    gap: AppSpacing.xs,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flexWrap: 'wrap',
    flex: 1,
  },
  label: { ...AppTypography.title },
  badge: {
    paddingHorizontal: AppSpacing.sm,
    paddingVertical: 2,
    borderRadius: AppRadius.pill,
  },
  badgeText: { ...AppTypography.caption, fontWeight: '700' },
  actionsRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  recipient: { ...AppTypography.bodySmall, fontWeight: '600' },
  addressText: { ...AppTypography.bodySmall },
  instructions: { ...AppTypography.caption },
  setDefaultBtn: {
    alignSelf: 'flex-start',
    marginTop: AppSpacing.xs,
  },
  setDefaultText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
