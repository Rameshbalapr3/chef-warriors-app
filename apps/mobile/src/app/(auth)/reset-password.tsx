import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  const { colors, isDark } = useAppTheme();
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

  const pageBg = isDark ? colors.background : '#FCF7F0';

  if (!user && !updated) {
    return (
      <ScreenContainer backgroundColor={pageBg}>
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

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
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
        <Text style={[styles.topTitle, { color: colors.text }]}>Set New Password</Text>
      </View>

      <View style={styles.mainColumn}>
        <View style={styles.header}>
          <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="shield-checkmark-outline" size={24} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Set new password</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Choose a strong password of at least 8 characters for your account.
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

        {updated ? (
          <View style={styles.successWrap}>
            <View
              style={[
                styles.alertBox,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <Text style={[styles.alertText, { color: colors.success }]}>
                Your password has been updated successfully.
              </Text>
            </View>
            <AppButton
              title="Continue to App"
              size="lg"
              onPress={() => router.replace('/(tabs)')}
              style={styles.pillBtn}
            />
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
                  leftIcon="lock-closed-outline"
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
                  leftIcon="lock-closed-outline"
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
              size="lg"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              style={styles.pillBtn}
            />
          </View>
        )}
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
  successWrap: { gap: AppSpacing.md },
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
