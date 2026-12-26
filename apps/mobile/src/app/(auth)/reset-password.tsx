import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyState } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@/schemas/auth';
import { mapAuthErrorMessage, updatePassword } from '@/services/authService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function ResetPasswordScreen() {
  const { colors } = useAppTheme();
  const { user, clearPasswordRecovery } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  if (!user && !updated) {
    return (
      <ScreenContainer>
        <EmptyState
          icon="key-outline"
          title="Recovery session required"
          message="Open the password reset link from your email, or request a new reset link."
          actionLabel="Request Reset Link"
          onAction={() => router.replace('/(auth)/forgot-password')}
        />
      </ScreenContainer>
    );
  }

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setServerError(null);
    try {
      await updatePassword(values.password);
      clearPasswordRecovery();
      setUpdated(true);
    } catch (err) {
      setServerError(mapAuthErrorMessage(err, 'Unable to update password.'));
    }
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Set new password</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Choose a strong password of at least 8 characters for your account.
        </Text>
      </View>

      {serverError ? (
        <View
          style={[
            styles.box,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.boxText, { color: colors.danger }]}>{serverError}</Text>
        </View>
      ) : null}

      {updated ? (
        <View style={styles.successWrap}>
          <View
            style={[
              styles.box,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <Text style={[styles.boxText, { color: colors.success }]}>
              Your password has been updated successfully.
            </Text>
          </View>
          <AppButton title="Continue to App" onPress={() => router.replace('/(tabs)')} />
        </View>
      ) : (
        <View style={styles.form}>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <AppInput
                label="New Password"
                placeholder="Minimum 8 characters"
                showPasswordToggle
                textContentType="newPassword"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.password?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <AppInput
                label="Confirm New Password"
                placeholder="Re-enter your password"
                showPasswordToggle
                textContentType="newPassword"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.confirmPassword?.message}
              />
            )}
          />

          <AppButton
            title="Update Password"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
          />
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: AppSpacing.xs },
  title: { ...AppTypography.h2 },
  subtitle: { ...AppTypography.body },
  form: { gap: AppSpacing.md },
  successWrap: { gap: AppSpacing.md },
  box: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  boxText: { ...AppTypography.bodySmall },
});
