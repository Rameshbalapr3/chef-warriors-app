import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function LegalDocumentScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const { colors } = useAppTheme();
  const { data: settings } = useRestaurantSettingsQuery();

  const isPrivacy = doc === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms & Refund Policy';
  const body = isPrivacy
    ? settings?.privacy_policy_url
      ? `Privacy Policy URL: ${settings.privacy_policy_url}`
      : 'Privacy Policy placeholder. Final legal copy must be approved and linked in OPEN_DECISIONS.md before production release.'
    : settings?.refund_policy_text ||
      'Terms & Refund Policy placeholder. Final legal copy must be approved in OPEN_DECISIONS.md before production release.';

  return (
    <ScreenContainer scrollable>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  title: { ...AppTypography.h2 },
  body: { ...AppTypography.body },
});
