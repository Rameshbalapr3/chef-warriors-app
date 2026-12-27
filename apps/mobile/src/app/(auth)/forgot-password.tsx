import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/features/auth/AuthContext';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@/schemas/auth';
import { mapAuthErrorMessage, requestPasswordReset } from '@/services/authService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function ForgotPasswordScreen() {
  const { colors, isDark } = useAppTheme();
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

  const pageBg = isDark ? colors.background : '#FCF7F0';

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

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/sign-in');
    }
  };

  return (
    <ScreenContainer
      scrollable
      keyboardAvoiding
      backgroundColor={pageBg}
      edges={['top', 'left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}>
      <View style={styles.topBar}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [
            styles.backCircle,
            {
              backgroundColor: isDark ? colors.surfaceMuted : '#FDECE0',
              opacity: pressed ? 0.75 : 1,
            },
          ]}>
          <Ionicons name="arrow-back" size={19} color={colors.primary} />
        </Pressable>
        <Text style={[styles.topTitle, { color: colors.text }]}>Forgot Password</Text>
      </View>

      <View style={styles.mainColumn}>
        <View style={styles.header}>
          <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="key-outline" size={24} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Reset password</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Enter your account email and we will send a password recovery link.
          </Text>
        </View>

        {serverError ? (
          <View
            style={[
              styles.alertBox,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}>
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={[styles.alertText, { color: colors.danger }]}>{serverError}</Text>
          </View>
        ) : null}

        {sentEmail ? (
          <View
            style={[
              styles.alertBox,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={[styles.alertText, { color: colors.success }]}>
              Password reset link sent to {sentEmail}. Open the link in your email to set a new
              password.
            </Text>
          </View>
        ) : null}

        <View style={styles.form}>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <AppInput
                label="Email Address"
                placeholder="you@example.com"
                leftIcon="mail-outline"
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
            size="lg"
            rightIcon="arrow-forward"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={!isConfigured}
            style={styles.pillBtn}
          />

          <AppButton
            title="Back to Sign In"
            variant="outline"
            onPress={() => router.replace('/(auth)/sign-in')}
            style={styles.pillBtn}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 0,
    paddingBottom: AppSpacing.xxl,
    gap: AppSpacing.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.sm + 2,
    paddingBottom: AppSpacing.xs,
  },
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  mainColumn: {
    paddingHorizontal: AppSpacing.xl,
    gap: AppSpacing.md,
  },
  header: { gap: AppSpacing.xs + 2 },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.xs,
  },
  title: { ...AppTypography.h1 },
  subtitle: { ...AppTypography.body },
  form: { gap: AppSpacing.md },
  pillBtn: { borderRadius: AppRadius.pill },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  alertText: { ...AppTypography.bodySmall, flex: 1 },
});
