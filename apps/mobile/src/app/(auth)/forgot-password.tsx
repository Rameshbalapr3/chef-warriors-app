import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/features/auth/AuthContext';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@/schemas/auth';
import { mapAuthErrorMessage, requestPasswordReset } from '@/services/authService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function ForgotPasswordScreen() {
  const { colors } = useAppTheme();
  const { isConfigured } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setServerError(null);
    setSentEmail(null);
    try {
      await requestPasswordReset(values.email);
      setSentEmail(values.email.trim().toLowerCase());
    } catch (err) {
      setServerError(mapAuthErrorMessage(err, 'Unable to send reset email.'));
    }
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Reset password</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Enter your account email and we will send a Supabase password recovery link.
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

      {sentEmail ? (
        <View
          style={[
            styles.box,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Text style={[styles.boxText, { color: colors.success }]}>
            Password reset link sent to {sentEmail}. Open the link in your email to set a new
            password.
          </Text>
        </View>
      ) : null}

      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppInput
            label="Email"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            error={errors.email?.message}
          />
        )}
      />

      <AppButton
        title="Send Reset Link"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        disabled={!isConfigured}
      />

      <AppButton
        title="Back to Sign In"
        variant="outline"
        onPress={() => router.replace('/(auth)/sign-in')}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: AppSpacing.xs },
  title: { ...AppTypography.h2 },
  subtitle: { ...AppTypography.body },
  box: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  boxText: { ...AppTypography.bodySmall },
});
