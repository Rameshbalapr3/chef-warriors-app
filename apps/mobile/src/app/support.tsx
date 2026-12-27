import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useRestaurantSettingsQuery } from '@/features/menu/hooks';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function SupportScreen() {
  const { colors } = useAppTheme();
  const { data: settings } = useRestaurantSettingsQuery();

  const phone = settings?.support_phone || null;
  const whatsapp = settings?.support_whatsapp || null;
  const email = settings?.support_email || null;

  return (
    <ScreenContainer scrollable edges={['left', 'right', 'bottom']}>
      <View
        style={[
          styles.card,
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="headset" size={24} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>
          {settings?.name ?? 'Restaurant'} Support
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Contact details are loaded directly from restaurant configuration so no placeholder
          numbers are hardcoded in the mobile app.
        </Text>
      </View>

      {phone ? (
        <AppButton
          title={`Call Support (${phone})`}
          leftIcon="call-outline"
          onPress={() => void Linking.openURL(`tel:${phone}`)}
        />
      ) : null}

      {whatsapp ? (
        <AppButton
          title={`WhatsApp Support (${whatsapp})`}
          leftIcon="logo-whatsapp"
          variant="secondary"
          onPress={() =>
            void Linking.openURL(`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`)
          }
        />
      ) : null}

      {email ? (
        <AppButton
          title={`Email Support (${email})`}
          leftIcon="mail-outline"
          variant="outline"
          onPress={() => void Linking.openURL(`mailto:${email}`)}
        />
      ) : null}

      {!phone && !whatsapp && !email ? (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}>
          <Text style={[styles.subtitle, { color: colors.text }]}>
            Support contact details are not configured yet. Update `restaurant_settings` in
            Supabase and review OPEN_DECISIONS.md.
          </Text>
        </View>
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
    width: 48,
    height: 48,
    borderRadius: AppRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  title: { ...AppTypography.h2 },
  subtitle: { ...AppTypography.bodySmall, lineHeight: 20 },
});
