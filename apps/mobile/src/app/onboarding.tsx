import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { useUiStore } from '@/store/uiStore';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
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
    <ScreenContainer contentStyle={styles.container} edges={['top', 'bottom']}>
      <View style={styles.hero}>
        <View style={[styles.logoBadge, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="restaurant" size={44} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{brandName}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{tagline}</Text>
      </View>

      <View style={styles.highlights}>
        <FeatureRow
          icon="flash-outline"
          title="Live kitchen menu"
          subtitle="Real-time availability, portion sizes, and add-ons."
        />
        <FeatureRow
          icon="shield-checkmark-outline"
          title="Secure checkout"
          subtitle="Pay via Razorpay or Cash on Delivery with verified totals."
        />
        <FeatureRow
          icon="time-outline"
          title="Live order status"
          subtitle="Track every step from preparation to doorstep delivery."
        />
      </View>

      <View style={styles.actions}>
        <AppButton title="Browse Menu" onPress={() => handleContinue('/(tabs)')} />
        <AppButton
          title="Sign In / Create Account"
          variant="outline"
          onPress={() => handleContinue('/(auth)/sign-in')}
        />
      </View>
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
    <View style={styles.featureRow}>
      <View style={[styles.featureIcon, { backgroundColor: colors.surfaceMuted }]}>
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
    padding: AppSpacing.xxl,
    justifyContent: 'space-between',
  },
  hero: {
    alignItems: 'center',
    gap: AppSpacing.md,
    marginTop: AppSpacing.xxxl,
  },
  logoBadge: {
    width: 88,
    height: 88,
    borderRadius: AppRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...AppTypography.h1,
    textAlign: 'center',
  },
  subtitle: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 320,
  },
  highlights: {
    gap: AppSpacing.lg,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  featureIcon: {
    width: 42,
    height: 42,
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
    gap: AppSpacing.sm,
  },
});
