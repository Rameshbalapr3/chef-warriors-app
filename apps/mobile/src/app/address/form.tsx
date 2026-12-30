import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { RequireAuth } from '@/features/auth/RequireAuth';
import {
  ADDRESS_LABELS,
  addressSchema,
  type AddressFormValues,
} from '@/schemas/address';
import {
  fetchAddressById,
  saveAddress,
  splitAddressLines,
  toAddressLabelOption,
} from '@/services/addressService';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

const LABEL_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Home: 'home-outline',
  Work: 'briefcase-outline',
  Other: 'location-outline',
};

export default function AddressFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const { isCompactPhone, horizontalPadding } = useResponsive();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const setSelectedAddressId = useUiStore((s) => s.setSelectedAddressId);
  const [serverError, setServerError] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);

  const existingQuery = useQuery({
    queryKey: ['address-detail', user?.id, id],
    queryFn: () => fetchAddressById(user!.id, id!),
    enabled: Boolean(user?.id && id),
  });

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      label: 'Home',
      recipientName: profile?.full_name ?? '',
      phone: profile?.phone ?? '',
      addressLine1: '',
      addressLine2: '',
      landmark: '',
      locality: '',
      city: '',
      state: '',
      postalCode: '',
      deliveryInstructions: '',
      latitude: null,
      longitude: null,
      isDefault: true,
    },
  });

  useEffect(() => {
    const addr = existingQuery.data;
    if (addr) {
      const { addressLine1, addressLine2 } = splitAddressLines(addr.address_line);
      reset({
        label: toAddressLabelOption(addr.label),
        recipientName: addr.recipient_name,
        phone: addr.phone,
        addressLine1,
        addressLine2,
        landmark: addr.landmark ?? '',
        locality: addr.locality,
        city: addr.city,
        state: addr.state,
        postalCode: addr.postal_code,
        deliveryInstructions: addr.delivery_instructions ?? '',
        latitude: addr.latitude ?? null,
        longitude: addr.longitude ?? null,
        isDefault: addr.is_default,
      });
    }
  }, [existingQuery.data, reset]);

  const handleUseCurrentGps = async () => {
    if (locatingGps) return;
    setLocatingGps(true);
    setServerError(null);
    setGpsStatusMsg(null);
    try {
      let lat: number | null = null;
      let lng: number | null = null;

      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 12000,
          });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          setServerError('Location permission denied. Enter address manually below.');
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      if (lat === null || lng === null) {
        setServerError('Unable to capture GPS coordinates right now.');
        return;
      }

      setValue('latitude', lat);
      setValue('longitude', lng);

      if (Platform.OS !== 'web') {
        const rev = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        const hit = rev[0];
        if (hit) {
          if (hit.name || hit.street) {
            setValue('addressLine1', [hit.name, hit.street].filter(Boolean).join(', '));
          }
          if (hit.district || hit.subregion) setValue('locality', hit.district ?? hit.subregion ?? '');
          if (hit.city) setValue('city', hit.city);
          if (hit.region) setValue('state', hit.region);
          if (hit.postalCode && /^\d{6}$/.test(hit.postalCode)) setValue('postalCode', hit.postalCode);
        }
      } else if (typeof fetch === 'function') {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
        );
        if (resp.ok) {
          const data = (await resp.json()) as {
            address?: Record<string, string | undefined>;
            display_name?: string;
          };
          const a = data.address;
          if (a) {
            const street = [a.house_number, a.road].filter(Boolean).join(' ');
            if (street) setValue('addressLine1', street);
            const loc = a.suburb || a.neighbourhood || a.village || a.town;
            if (loc) setValue('locality', loc);
            const cityVal = a.city || a.town || a.state_district;
            if (cityVal) setValue('city', cityVal);
            if (a.state) setValue('state', a.state);
            if (a.postcode && /^\d{6}$/.test(a.postcode)) setValue('postalCode', a.postcode);
          }
        }
      }

      setGpsStatusMsg(`GPS location captured (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch {
      setServerError('Could not detect GPS location. You can type your address manually.');
    } finally {
      setLocatingGps(false);
    }
  };

  if (!user) {
    return <RequireAuth redirectTo="/address/form">{null}</RequireAuth>;
  }

  if (id && existingQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState message="Loading address..." />
      </ScreenContainer>
    );
  }

  if (id && existingQuery.error) {
    return (
      <ScreenContainer>
        <ErrorState
          message="Unable to load this address."
          onRetry={() => void existingQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const onSubmit = async (values: AddressFormValues) => {
    setServerError(null);
    try {
      const saved = await saveAddress(user.id, values, id);
      setSelectedAddressId(saved.id);
      await qc.invalidateQueries({ queryKey: ['addresses', user.id] });
      router.back();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const stickySaveFooter = (
    <View
      style={[
        styles.stickyFooter,
        AppShadows.floating,
        {
          paddingHorizontal: horizontalPadding,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}>
      <AppButton
        title={id ? 'Update Address' : 'Save Address'}
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
      />
    </View>
  );

  return (
    <ScreenContainer
      scrollable
      keyboardAvoiding
      edges={['left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}
      stickyFooter={stickySaveFooter}>
      {serverError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{serverError}</Text>
        </View>
      ) : null}

      <View
        style={[
          styles.sectionCard,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <AppButton
          title="Use Current GPS Location"
          variant="secondary"
          leftIcon="locate-outline"
          loading={locatingGps}
          onPress={() => void handleUseCurrentGps()}
        />
        {gpsStatusMsg ? (
          <Text style={[styles.switchSub, { color: colors.success, fontWeight: '700' }]}>
            {gpsStatusMsg}
          </Text>
        ) : (
          <Text style={[styles.switchSub, { color: colors.textMuted }]}>
            Auto-fills your street, locality, and PIN for accurate rider distance.
          </Text>
        )}
      </View>

      <View
        style={[
          styles.sectionCard,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Save Address As</Text>
        <Controller
          control={control}
          name="label"
          render={({ field: { onChange, value } }) => (
            <View style={styles.chipsRow}>
              {ADDRESS_LABELS.map((option) => {
                const selected = value === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => onChange(option)}
                    accessibilityRole="button"
                    accessibilityLabel={`Address type ${option}`}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.primarySoft : colors.surfaceElevated,
                        borderColor: selected ? colors.primary : colors.borderStrong,
                      },
                    ]}>
                    <Ionicons
                      name={LABEL_ICONS[option] ?? 'location-outline'}
                      size={16}
                      color={selected ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        { color: selected ? colors.primary : colors.textSecondary },
                      ]}>
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />
        {errors.label?.message ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>{errors.label.message}</Text>
        ) : null}
      </View>

      <View
        style={[
          styles.sectionCard,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Contact Details</Text>
        <Controller
          control={control}
          name="recipientName"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Recipient Name"
              placeholder="Full name"
              leftIcon="person-outline"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.recipientName?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="phone"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Phone Number"
              placeholder="+919876543210"
              leftIcon="call-outline"
              keyboardType="phone-pad"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.phone?.message}
            />
          )}
        />
      </View>

      <View
        style={[
          styles.sectionCard,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Location Details</Text>
        <Controller
          control={control}
          name="addressLine1"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Address Line 1"
              placeholder="House / Flat / Building No."
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.addressLine1?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="addressLine2"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Address Line 2 (Optional)"
              placeholder="Street / Road / Apartment Wing"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.addressLine2?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="landmark"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Landmark (Optional)"
              placeholder="Opposite park / near gate"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.landmark?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="locality"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Locality / Area"
              placeholder="Neighborhood or sector"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.locality?.message}
            />
          )}
        />

        <View style={[styles.rowTwo, isCompactPhone ? styles.rowTwoCompact : null]}>
          <View style={isCompactPhone ? styles.full : styles.half}>
            <Controller
              control={control}
              name="city"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  label="City"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.city?.message}
                />
              )}
            />
          </View>
          <View style={isCompactPhone ? styles.full : styles.half}>
            <Controller
              control={control}
              name="state"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  label="State"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.state?.message}
                />
              )}
            />
          </View>
        </View>

        <Controller
          control={control}
          name="postalCode"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Postal Code (PIN)"
              placeholder="6-digit Indian PIN code"
              keyboardType="number-pad"
              maxLength={6}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.postalCode?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="deliveryInstructions"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Delivery Instructions (Optional)"
              placeholder="Ring doorbell once / call on arrival"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.deliveryInstructions?.message}
            />
          )}
        />
      </View>

      <Controller
        control={control}
        name="isDefault"
        render={({ field: { onChange, value } }) => (
          <View
            style={[
              styles.switchRow,
              AppShadows.xs,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.switchCopy}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>
                Set as default delivery address
              </Text>
              <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                Pre-selected automatically on future orders
              </Text>
            </View>
            <Switch
              value={value}
              onValueChange={onChange}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
        )}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xl,
    gap: AppSpacing.md,
  },
  sectionCard: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.md,
  },
  sectionTitle: {
    ...AppTypography.h3,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  chip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: AppRadius.md,
    borderWidth: 1.5,
  },
  chipText: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  rowTwoCompact: {
    flexDirection: 'column',
  },
  half: {
    flex: 1,
    minWidth: 0,
  },
  full: {
    width: '100%',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  switchCopy: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    ...AppTypography.title,
  },
  switchSub: {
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
  stickyFooter: {
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
    borderTopWidth: 1,
    width: '100%',
  },
});
