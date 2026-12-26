import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { ConfigNoticeBanner } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { signInSchema, type SignInFormValues } from '@/schemas/auth';
import {
  mapAuthErrorMessage,
  resendSignUpConfirmation,
  sanitizeRedirectPath,
  signInWithEmail,
} from '@/services/authService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function SignInScreen() {
  const { colors } = useAppTheme();
  const { isConfigured } = useAuth();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [needsConfirmationEmail, setNeedsConfirmationEmail] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const safeTarget = sanitizeRedirectPath(redirect);

  const onSubmit = async (values: SignInFormValues) => {
    setServerError(null);
    setResendMessage(null);
    setNeedsConfirmationEmail(null);
    try {
      await signInWithEmail(values.email, values.password);
      router.replace(safeTarget as Href);
    } catch (err) {
      const msg = mapAuthErrorMessage(err, 'Unable to sign in. Please try again.');
      setServerError(msg);
      if (err instanceof Error && err.message.toLowerCase().includes('email not confirmed')) {
        setNeedsConfirmationEmail(values.email.trim().toLowerCase());
      }
    }
  };

  const handleResendConfirmation = async () => {
    if (!needsConfirmationEmail) return;
    setResending(true);
    setResendMessage(null);
    try {
      await resendSignUpConfirmation(needsConfirmationEmail);
      setResendMessage(`Confirmation email sent to ${needsConfirmationEmail}.`);
    } catch (err) {
      setServerError(mapAuthErrorMessage(err, 'Unable to resend confirmation email.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAvoiding>
      {!isConfigured ? <ConfigNoticeBanner /> : null}

      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Sign in to manage addresses, track live orders, and keep your cart synced.
        </Text>
      </View>

      {serverError ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{serverError}</Text>
        </View>
      ) : null}

      {resendMessage ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Text style={[styles.errorText, { color: colors.success }]}>{resendMessage}</Text>
        </View>
      ) : null}

      {needsConfirmationEmail ? (
        <AppButton
          title="Resend Confirmation Email"
          variant="secondary"
          loading={resending}
          onPress={handleResendConfirmation}
        />
      ) : null}

      <View style={styles.form}>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Email"
              placeholder="you@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
              textContentType="emailAddress"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.email?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Password"
              placeholder="Enter your password"
              showPasswordToggle
              textContentType="password"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.password?.message}
            />
          )}
        />

        <Link href="/(auth)/forgot-password" style={[styles.linkRight, { color: colors.primary }]}>
          Forgot password?
        </Link>

        <AppButton
          title="Sign In"
          onPress={handleSubmit(onSubmit)}
          loading={isSubmitting}
          disabled={!isConfigured}
        />
      </View>

      <View style={[styles.otpNote, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
        <Text style={[styles.otpTitle, { color: colors.text }]}>Phone OTP Login</Text>
        <Text style={[styles.otpBody, { color: colors.textSecondary }]}>
          Phone OTP sign-in is architected and will activate once an SMS provider is configured in
          Supabase Auth (see OPEN_DECISIONS.md).
        </Text>
      </View>

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.textSecondary }]}>
          New to Chef Warriors?{' '}
        </Text>
        <Link
          href={{ pathname: '/(auth)/sign-up', params: redirect ? { redirect } : undefined }}
          style={[styles.footerLink, { color: colors.primary }]}>
          Create an account
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: AppSpacing.xs,
  },
  title: {
    ...AppTypography.h1,
  },
  subtitle: {
    ...AppTypography.body,
  },
  form: {
    gap: AppSpacing.md,
  },
  errorBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  errorText: {
    ...AppTypography.bodySmall,
  },
  linkRight: {
    ...AppTypography.bodySmall,
    fontWeight: '600',
    alignSelf: 'flex-end',
  },
  otpNote: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: 2,
  },
  otpTitle: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  otpBody: {
    ...AppTypography.caption,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: AppSpacing.sm,
  },
  footerText: {
    ...AppTypography.body,
  },
  footerLink: {
    ...AppTypography.body,
    fontWeight: '700',
  },
});
