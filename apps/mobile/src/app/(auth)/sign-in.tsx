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
import { signInSchema, type SignInFormValues } from '@/schemas/auth';
import {
  mapAuthErrorMessage,
  resendSignUpConfirmation,
  sanitizeRedirectPath,
  signInWithEmail,
} from '@/services/authService';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

const LOGIN_HERO_IMAGE = require('../../../assets/images/login-hero.jpg');

type AltAuthNotice = 'google' | 'phone' | null;

export default function SignInScreen() {
  const { colors, isDark } = useAppTheme();
  const { isCompactPhone, isLandscape, horizontalPadding } = useResponsive();
  const { isConfigured } = useAuth();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [needsConfirmationEmail, setNeedsConfirmationEmail] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [altAuthNotice, setAltAuthNotice] = useState<AltAuthNotice>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const safeTarget = sanitizeRedirectPath(redirect);
  const pageBg = isDark ? colors.background : '#FCF7F0';

  const onSubmit = async (values: SignInFormValues) => {
    setServerError(null);
    setResendMessage(null);
    setNeedsConfirmationEmail(null);
    setAltAuthNotice(null);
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

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <ScreenContainer
      scrollable
      keyboardAvoiding
      backgroundColor={pageBg}
      edges={['top', 'left', 'right', 'bottom']}
      contentStyle={styles.scrollContent}>
      {/* Top Bar */}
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
        <Text style={[styles.topTitle, { color: colors.text }]}>Sign In</Text>
      </View>

      {/* Illustrated Chef Warriors Culinary Banner */}
      <View style={[styles.heroBannerWrap, isDark ? styles.heroBannerDark : null]}>
        <Image
          source={LOGIN_HERO_IMAGE}
          style={[
            styles.heroBannerImg,
            isLandscape ? styles.heroBannerLandscape : null,
          ]}
          contentFit="cover"
          accessibilityLabel="Chef Warriors illustration"
        />
      </View>

      <View style={[styles.mainColumn, { paddingHorizontal: horizontalPadding + 4 }]}>
        {!isConfigured ? <ConfigNoticeBanner /> : null}

        {/* Centered Editorial Welcome Copy */}
        <View style={styles.welcomeBlock}>
          <Text style={[styles.welcomeTitle, { color: colors.text }]}>Welcome back!</Text>
          <Text style={[styles.welcomeSub, { color: colors.textSecondary }]}>
            Sign in to order your favorite meals and track live delivery.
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

        {resendMessage ? (
          <View
            style={[
              styles.alertBox,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={[styles.alertText, { color: colors.success }]}>{resendMessage}</Text>
          </View>
        ) : null}

        {needsConfirmationEmail ? (
          <AppButton
            title="Resend Confirmation Email"
            variant="secondary"
            loading={resending}
            onPress={handleResendConfirmation}
            style={styles.pillBtn}
          />
        ) : null}

        {/* Clean Inputs Directly on Warm Canvas */}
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
                leftIcon="lock-closed-outline"
                showPasswordToggle
                textContentType="password"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.password?.message}
              />
            )}
          />

          <Link href="/(auth)/forgot-password" style={[styles.forgotLink, { color: colors.primary }]}>
            Forgot Password?
          </Link>

          <AppButton
            title="Sign In"
            accessibilityLabel="Sign In"
            size="lg"
            rightIcon="arrow-forward"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={!isConfigured}
            style={styles.pillBtn}
          />
        </View>

        {/* Divider */}
        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: colors.borderStrong }]} />
          <Text style={[styles.dividerText, { color: colors.textMuted }]}>or continue with</Text>
          <View style={[styles.dividerLine, { backgroundColor: colors.borderStrong }]} />
        </View>

        {/* Secondary Option Pills */}
        <View style={[styles.altAuthRow, isCompactPhone ? styles.altAuthRowCompact : null]}>
          <Pressable
            onPress={() => setAltAuthNotice((prev) => (prev === 'google' ? null : 'google'))}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={({ pressed }) => [
              styles.altPill,
              AppShadows.xs,
              {
                backgroundColor: colors.surface,
                borderColor: altAuthNotice === 'google' ? colors.primary : colors.borderStrong,
                opacity: pressed ? 0.85 : 1,
              },
            ]}>
            <View style={styles.googleBadge}>
              <Text style={styles.googleG}>G</Text>
            </View>
            <Text style={[styles.altPillText, { color: colors.text }]}>Google</Text>
          </Pressable>

          <Pressable
            onPress={() => setAltAuthNotice((prev) => (prev === 'phone' ? null : 'phone'))}
            accessibilityRole="button"
            accessibilityLabel="Continue with Phone Number"
            style={({ pressed }) => [
              styles.altPill,
              AppShadows.xs,
              {
                backgroundColor: colors.surface,
                borderColor: altAuthNotice === 'phone' ? colors.primary : colors.borderStrong,
                opacity: pressed ? 0.85 : 1,
              },
            ]}>
            <Ionicons name="phone-portrait-outline" size={17} color={colors.text} />
            <Text style={[styles.altPillText, { color: colors.text }]}>Phone Number</Text>
          </Pressable>
        </View>

        {altAuthNotice ? (
          <View
            style={[
              styles.infoBanner,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.borderStrong },
            ]}>
            <Ionicons name="information-circle-outline" size={17} color={colors.primary} />
            <Text style={[styles.infoBannerText, { color: colors.textSecondary }]}>
              {altAuthNotice === 'google'
                ? 'Google sign-in is not enabled yet. Please sign in with your email and password above.'
                : 'Phone OTP login will activate once SMS verification is enabled. Please sign in with your email and password above.'}
            </Text>
          </View>
        ) : null}

        {/* Footer */}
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
  welcomeBlock: {
    alignItems: 'center',
    gap: 6,
    marginBottom: AppSpacing.xs,
  },
  welcomeTitle: {
    ...AppTypography.display,
    textAlign: 'center',
  },
  welcomeSub: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 21,
  },
  form: {
    gap: AppSpacing.md,
  },
  forgotLink: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
    alignSelf: 'flex-end',
    marginTop: -4,
  },
  pillBtn: {
    borderRadius: AppRadius.pill,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  alertText: {
    ...AppTypography.bodySmall,
    flex: 1,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    marginTop: AppSpacing.xs,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    ...AppTypography.bodySmall,
    fontWeight: '500',
  },
  altAuthRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
  },
  altAuthRowCompact: {
    flexDirection: 'column',
  },
  altPill: {
    flex: 1,
    height: 46,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.sm,
  },
  googleBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFF2E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleG: {
    fontSize: 13,
    fontWeight: '800',
    color: '#EA4335',
  },
  altPillText: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  infoBannerText: {
    ...AppTypography.caption,
    fontWeight: '500',
    flex: 1,
    lineHeight: 17,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: AppSpacing.xs,
  },
  footerText: {
    ...AppTypography.bodySmall,
  },
  footerLink: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
});
