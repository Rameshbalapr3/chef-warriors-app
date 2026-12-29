import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { FadeInView, PulseBeacon } from '@/components/ui/Motion';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function OnboardingScreen() {
  const { colors } = useAppTheme();
  const { data: settings } = useRestaurantSettingsQuery();
  const setHasCompletedOnboarding = useUiStore((s) => s.setHasCompletedOnboarding);

  const brandName = settings?.name ?? 'Chef Warriors';
  const tagline =
    settings?.tagline ?? 'Freshly prepared meals delivered straight from our kitchen to your door.';

  const handleContinue = (destination: '/(tabs)' | '/(auth)/sign-in') => {
    setHasCompletedOnboarding(true);
    router.replace(destination);
  };

  return (
    <ScreenContainer scrollable contentStyle={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <FadeInView offsetY={16} duration={360}>
        <View style={styles.hero}>
          <View style={[styles.logoHalo, { backgroundColor: colors.primarySoft }]}>
            {settings?.logo_url ? (
              <Image
                source={{ uri: settings.logo_url }}
                style={styles.logoImg}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.logoBadge, AppShadows.md, { backgroundColor: colors.darkSurface }]}>
                <Ionicons name="restaurant" size={40} color="#FFFFFF" />
              </View>
            )}
          </View>

          <View style={[styles.eyebrowPill, { backgroundColor: colors.primarySoft }]}>
            <PulseBeacon color={colors.primary} size={7} />
            <Text style={[styles.eyebrowText, { color: colors.primary }]}>
              CRAFTED FRESH TO ORDER
            </Text>
          </View>

          <Text style={[styles.title, { color: colors.text }]}>{brandName}</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{tagline}</Text>
        </View>
      </FadeInView>

      <View style={styles.highlights}>
        <FadeInView delay={90} offsetY={14}>
          <FeatureRow
            icon="flash"
            title="Live kitchen menu"
            subtitle="Real-time availability, portion sizes, and add-ons."
          />
        </FadeInView>
        <FadeInView delay={160} offsetY={14}>
          <FeatureRow
            icon="shield-checkmark"
            title="Secure checkout"
            subtitle="Pay via Razorpay or Cash on Delivery with verified totals."
          />
        </FadeInView>
        <FadeInView delay={230} offsetY={14}>
          <FeatureRow
            icon="navigate"
            title="Live order status"
            subtitle="Track every step from preparation to doorstep delivery."
          />
        </FadeInView>
      </View>

      <FadeInView delay={300} offsetY={12}>
        <View style={styles.actions}>
          <AppButton
            title="Browse Menu"
            size="lg"
            rightIcon="arrow-forward"
            onPress={() => handleContinue('/(tabs)')}
          />
          <AppButton
            title="Sign In / Create Account"
            variant="outline"
            size="lg"
            onPress={() => handleContinue('/(auth)/sign-in')}
          />
        </View>
      </FadeInView>
    </ScreenContainer>
  );
}

function FeatureRow({
  icon,
  title,
  subtitle,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.featureCard,
        AppShadows.xs,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <View style={[styles.featureIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.featureCopy}>
        <Text style={[styles.featureTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.featureSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: AppSpacing.xl,
    justifyContent: 'space-between',
    gap: AppSpacing.xl,
  },
  hero: {
    alignItems: 'center',
    gap: AppSpacing.sm + 2,
    marginTop: AppSpacing.lg,
  },
  logoHalo: {
    width: 110,
    height: 110,
    borderRadius: AppRadius.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.xs,
  },
  logoBadge: {
    width: 82,
    height: 82,
    borderRadius: AppRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: {
    width: 88,
    height: 88,
    borderRadius: AppRadius.xl,
  },
  eyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 5,
    borderRadius: AppRadius.pill,
  },
  eyebrowText: {
    ...AppTypography.overline,
  },
  title: {
    ...AppTypography.display,
    textAlign: 'center',
  },
  subtitle: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 22,
  },
  highlights: {
    gap: AppSpacing.md,
  },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureCopy: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    ...AppTypography.title,
  },
  featureSubtitle: {
    ...AppTypography.bodySmall,
  },
  actions: {
    gap: AppSpacing.sm + 2,
    paddingBottom: AppSpacing.md,
  },
});
