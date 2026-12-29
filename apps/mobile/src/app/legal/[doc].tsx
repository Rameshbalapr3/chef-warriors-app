import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function LegalDocumentScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const { colors } = useAppTheme();
  const { data: settings } = useRestaurantSettingsQuery();

  const isPrivacy = doc === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms & Refund Policy';
  const privacyUrl = settings?.privacy_policy_url ?? null;
  const termsUrl = settings?.terms_url ?? null;
  const refundText = settings?.refund_policy_text ?? null;

  const body = isPrivacy
    ? privacyUrl
      ? `Privacy Policy URL: ${privacyUrl}`
      : 'Privacy Policy placeholder. Final legal copy must be approved and linked in OPEN_DECISIONS.md before production release.'
    : refundText || termsUrl
      ? refundText || `Terms & Conditions URL: ${termsUrl}`
      : 'Terms & Refund Policy placeholder. Final legal copy must be approved in OPEN_DECISIONS.md before production release.';

  return (
    <ScreenContainer scrollable edges={['left', 'right', 'bottom']}>
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
          <Ionicons
            name={isPrivacy ? 'document-text' : 'shield-checkmark'}
            size={22}
            color={colors.primary}
          />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text>
        {!isPrivacy && refundText && termsUrl ? (
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Terms &amp; Conditions URL: {termsUrl}
          </Text>
        ) : null}
      </View>

      {isPrivacy && privacyUrl ? (
        <AppButton
          title="Open Privacy Policy"
          leftIcon="open-outline"
          variant="outline"
          onPress={() => void Linking.openURL(privacyUrl)}
        />
      ) : null}

      {!isPrivacy && termsUrl ? (
        <AppButton
          title="Open Terms & Conditions"
          leftIcon="open-outline"
          variant="outline"
          onPress={() => void Linking.openURL(termsUrl)}
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: AppSpacing.lg,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    gap: AppSpacing.sm,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  title: { ...AppTypography.h2 },
  body: { ...AppTypography.body, lineHeight: 22 },
});
