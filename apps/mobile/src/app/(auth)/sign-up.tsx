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
import { signUpSchema, type SignUpFormValues } from '@/schemas/auth';
import {
  mapAuthErrorMessage,
  resendSignUpConfirmation,
  sanitizeRedirectPath,
  signUpWithEmail,
} from '@/services/authService';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function SignUpScreen() {
  const { colors } = useAppTheme();
  const { isConfigured } = useAuth();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: '', phone: '', email: '', password: '' },
  });

  const safeTarget = sanitizeRedirectPath(redirect);

  const onSubmit = async (values: SignUpFormValues) => {
    setServerError(null);
    setInfoMessage(null);
    setPendingEmail(null);
    try {
      const result = await signUpWithEmail(values);
      if (result.session) {
        router.replace(safeTarget as Href);
        return;
      }

      if (result.user && Array.isArray(result.user.identities) && result.user.identities.length === 0) {
        setServerError(
          'An account with this email may already exist. Try signing in or resetting your password.',
        );
        return;
      }

      const normalizedEmail = values.email.trim().toLowerCase();
      setPendingEmail(normalizedEmail);
      setInfoMessage(
        `Account created! Please check ${normalizedEmail} and click the confirmation link before signing in.`,
      );
    } catch (err) {
      setServerError(
        mapAuthErrorMessage(err, 'Unable to create account. Please try again.'),
      );
    }
  };

  const handleResend = async () => {
    if (!pendingEmail) return;
    setResending(true);
    setServerError(null);
    try {
      await resendSignUpConfirmation(pendingEmail);
      setInfoMessage(`Confirmation email re-sent to ${pendingEmail}. Check your inbox and spam folder.`);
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
        <Text style={[styles.title, { color: colors.text }]}>Create account</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Save delivery addresses and track your orders in real time. Your cart stays preserved.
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

      {infoMessage ? (
        <View
          style={[
            styles.box,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}>
          <Text style={[styles.boxText, { color: colors.success }]}>{infoMessage}</Text>
        </View>
      ) : null}

      {pendingEmail ? (
        <View style={styles.pendingActions}>
          <AppButton
            title="Resend Confirmation Email"
            variant="secondary"
            loading={resending}
            onPress={handleResend}
          />
          <AppButton
            title="Go to Sign In"
            variant="outline"
            onPress={() =>
              router.replace({
                pathname: '/(auth)/sign-in',
                params: redirect ? { redirect } : undefined,
              })
            }
          />
        </View>
      ) : null}

      <View style={styles.form}>
        <Controller
          control={control}
          name="fullName"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Full Name"
              placeholder="Your name"
              textContentType="name"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.fullName?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="phone"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppInput
              label="Mobile Number"
              placeholder="+919876543210"
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.phone?.message}
            />
          )}
        />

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

        <AppButton
          title="Create Account"
          onPress={handleSubmit(onSubmit)}
          loading={isSubmitting}
          disabled={!isConfigured}
        />
      </View>

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.textSecondary }]}>
          Already have an account?{' '}
        </Text>
        <Link
          href={{ pathname: '/(auth)/sign-in', params: redirect ? { redirect } : undefined }}
          style={[styles.footerLink, { color: colors.primary }]}>
          Sign In
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: AppSpacing.xs },
  title: { ...AppTypography.h1 },
  subtitle: { ...AppTypography.body },
  form: { gap: AppSpacing.md },
  box: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  boxText: { ...AppTypography.bodySmall },
  pendingActions: { gap: AppSpacing.sm },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerText: { ...AppTypography.body },
  footerLink: { ...AppTypography.body, fontWeight: '700' },
});
