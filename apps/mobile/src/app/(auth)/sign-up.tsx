import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Image } from 'expo-image';
import { Link, router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
import { useResponsive } from '@/theme/useResponsive';

const LOGIN_HERO_IMAGE = require('../../../assets/images/login-hero.jpg');

export default function SignUpScreen() {
  const { colors, isDark } = useAppTheme();
  const { isLandscape, horizontalPadding } = useResponsive();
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
  const pageBg = isDark ? colors.background : '#FCF7F0';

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
        <Text style={[styles.topTitle, { color: colors.text }]}>Create Account</Text>
      </View>

      <View style={[styles.heroBannerWrap, isDark ? styles.heroBannerDark : null]}>
        <Image
          source={LOGIN_HERO_IMAGE}
          style={[styles.heroBannerImg, isLandscape ? styles.heroBannerLandscape : null]}
          contentFit="cover"
          accessibilityLabel="Chef Warriors illustration"
        />
      </View>

      <View style={[styles.mainColumn, { paddingHorizontal: horizontalPadding + 4 }]}>
        {!isConfigured ? <ConfigNoticeBanner /> : null}

        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Join Chef Warriors</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Save delivery addresses and track your orders in real time. Your cart stays preserved.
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

        {infoMessage ? (
          <View
            style={[
              styles.alertBox,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={[styles.alertText, { color: colors.success }]}>{infoMessage}</Text>
          </View>
        ) : null}

        {pendingEmail ? (
          <View style={styles.pendingActions}>
            <AppButton
              title="Resend Confirmation Email"
              variant="secondary"
              loading={resending}
              onPress={handleResend}
              style={styles.pillBtn}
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
              style={styles.pillBtn}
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
                leftIcon="person-outline"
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
                placeholder="+91 98765 43210"
                leftIcon="call-outline"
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
                label="Email Address"
                placeholder="yourname@example.com"
                leftIcon="mail-outline"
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

          <AppButton
            title="Create Account"
            accessibilityLabel="Create Account"
            size="lg"
            rightIcon="arrow-forward"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={!isConfigured}
            style={styles.pillBtn}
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
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 0,
    paddingBottom: AppSpacing.xxl,
    gap: 0,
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
  heroBannerWrap: {
    width: '100%',
    overflow: 'hidden',
  },
  heroBannerDark: {
    marginHorizontal: AppSpacing.lg,
    width: undefined,
    borderRadius: AppRadius.xl,
  },
  heroBannerImg: {
    width: '100%',
    aspectRatio: 16 / 9,
  },
  heroBannerLandscape: {
    maxHeight: 160,
  },
  mainColumn: {
    paddingHorizontal: AppSpacing.xl,
    paddingTop: AppSpacing.xs,
    gap: AppSpacing.md,
  },
  header: {
    alignItems: 'center',
    gap: 6,
    marginBottom: AppSpacing.xs,
  },
  title: {
    ...AppTypography.display,
    textAlign: 'center',
  },
  subtitle: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 21,
  },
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
  pendingActions: { gap: AppSpacing.sm },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: AppSpacing.xs,
  },
  footerText: { ...AppTypography.bodySmall },
  footerLink: { ...AppTypography.bodySmall, fontWeight: '700' },
});
