import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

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
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function AddressFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const setSelectedAddressId = useUiStore((s) => s.setSelectedAddressId);
  const [serverError, setServerError] = useState<string | null>(null);

  const existingQuery = useQuery({
    queryKey: ['address-detail', user?.id, id],
    queryFn: () => fetchAddressById(user!.id, id!),
    enabled: Boolean(user?.id && id),
  });

  const {
    control,
    handleSubmit,
    reset,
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
        isDefault: addr.is_default,
      });
    }
  }, [existingQuery.data, reset]);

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

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      {serverError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{serverError}</Text>
        </View>
      ) : null}

      <View style={styles.typeGroup}>
        <Text style={[styles.typeLabel, { color: colors.text }]}>Address Type</Text>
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
                        backgroundColor: selected ? colors.primarySoft : colors.surface,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}>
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

      <Controller
        control={control}
        name="recipientName"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppInput
            label="Recipient Name"
            placeholder="Full name"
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
            keyboardType="phone-pad"
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            error={errors.phone?.message}
          />
        )}
      />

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

      <View style={styles.rowTwo}>
        <View style={styles.half}>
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
        <View style={styles.half}>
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

      <Controller
        control={control}
        name="isDefault"
        render={({ field: { onChange, value } }) => (
          <View
            style={[
              styles.switchRow,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>
              Set as default delivery address
            </Text>
            <Switch value={value} onValueChange={onChange} />
          </View>
        )}
      />

      <AppButton
        title={id ? 'Update Address' : 'Save Address'}
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  typeGroup: {
    gap: AppSpacing.xs,
  },
  typeLabel: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
  },
  chip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  chipText: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  half: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  switchLabel: { ...AppTypography.body },
  errorBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: { ...AppTypography.bodySmall },
});
