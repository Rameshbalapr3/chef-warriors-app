import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { FadeInView } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import { StatusPill } from '@/components/ui/StatusPill';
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
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { Address } from '@/types/database';

const LABEL_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Home: 'home',
  Work: 'briefcase',
  Other: 'location',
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

  const stickyFooter = (
    <View
      style={[
        styles.stickyFooter,
        AppShadows.floating,
        { backgroundColor: colors.surface, borderTopColor: colors.border },
      ]}>
      <AppButton
        title="Add New Address"
        leftIcon="add-circle-outline"
        onPress={() => router.push('/address/form')}
      />
    </View>
  );

  return (
    <ScreenContainer edges={['left', 'right', 'bottom']} stickyFooter={stickyFooter}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={addressesQuery.isRefetching}
            onRefresh={() => void addressesQuery.refetch()}
            tintColor={colors.primary}
          />
        }>
        {activeAddress ? (
          <View
            style={[
              styles.activeBanner,
              { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
            ]}>
            <View style={[styles.activePinWrap, { backgroundColor: colors.primary }]}>
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            </View>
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
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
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
          addresses.map((addr, idx) => {
            const isSelected = activeAddress?.id === addr.id;
            const iconName = LABEL_ICONS[addr.label] ?? 'location';

            return (
              <FadeInView key={addr.id} delay={Math.min(idx, 5) * 45} offsetY={10}>
                <View
                  style={[
                    styles.card,
                    AppShadows.xs,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isSelected ? colors.primary : colors.border,
                      borderWidth: isSelected ? 1.5 : 1,
                    },
                  ]}>
                <View style={styles.cardTop}>
                  <Pressable
                    onPress={() => handleSelect(addr)}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${addr.label} address`}
                    style={styles.cardSelectArea}>
                    <View
                      style={[
                        styles.labelIconWrap,
                        { backgroundColor: isSelected ? colors.primarySoft : colors.surfaceMuted },
                      ]}>
                      <Ionicons
                        name={iconName}
                        size={18}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                    </View>
                    <View style={styles.cardBodyCopy}>
                      <View style={styles.labelRow}>
                        <Text style={[styles.label, { color: colors.text }]}>{addr.label}</Text>
                        {addr.is_default ? <StatusPill label="Default" tone="info" /> : null}
                        {isSelected ? <StatusPill label="Selected" tone="success" /> : null}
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
                    </View>
                  </Pressable>
                </View>

                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  <View style={styles.footerLeft}>
                    {!addr.is_default ? (
                      <Pressable
                        onPress={() => defaultMutation.mutate(addr.id)}
                        disabled={defaultMutation.isPending}
                        accessibilityRole="button"
                        accessibilityLabel={`Set ${addr.label} as default`}
                        style={[
                          styles.footerBtn,
                          { backgroundColor: colors.primarySoft },
                        ]}>
                        <Text style={[styles.setDefaultText, { color: colors.primary }]}>
                          Set as Default
                        </Text>
                      </Pressable>
                    ) : (
                      <Text style={[styles.defaultHint, { color: colors.textMuted }]}>
                        Primary delivery address
                      </Text>
                    )}
                  </View>

                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/address/form', params: { id: addr.id } })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${addr.label}`}
                      style={[styles.iconActionBtn, { backgroundColor: colors.surfaceMuted }]}>
                      <Ionicons name="create-outline" size={17} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => deleteMutation.mutate(addr.id)}
                      disabled={deleteMutation.isPending}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${addr.label}`}
                      style={[styles.iconActionBtn, { backgroundColor: colors.dangerSoft }]}>
                      <Ionicons name="trash-outline" size={17} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </View>
              </FadeInView>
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
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
  },
  activePinWrap: {
    width: 28,
    height: 28,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeBannerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  activeBannerTitle: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  activeBannerSub: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: {
    ...AppTypography.bodySmall,
    flex: 1,
  },
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    gap: AppSpacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cardSelectArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.md,
  },
  labelIconWrap: {
    width: 40,
    height: 40,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBodyCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    flexWrap: 'wrap',
  },
  label: {
    ...AppTypography.title,
  },
  recipient: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  addressText: {
    ...AppTypography.bodySmall,
  },
  instructions: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: AppSpacing.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerLeft: {
    flex: 1,
  },
  footerBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadius.pill,
  },
  setDefaultText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
  defaultHint: {
    ...AppTypography.caption,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyFooter: {
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    borderTopWidth: 1,
    width: '100%',
  },
});
