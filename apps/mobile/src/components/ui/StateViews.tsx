import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppButton } from './AppButton';

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{message}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'restaurant-outline',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.center}>
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceMuted }]}>
        <Ionicons name={icon} size={28} color={colors.textMuted} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <AppButton title={actionLabel} onPress={onAction} fullWidth={false} style={styles.action} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.center}>
      <View style={[styles.iconWrap, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="alert-circle-outline" size={28} color={colors.danger} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{message}</Text>
      {onRetry ? (
        <AppButton title="Try Again" onPress={onRetry} fullWidth={false} style={styles.action} />
      ) : null}
    </View>
  );
}

export function ConfigNoticeBanner() {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.warningSoft, borderColor: colors.warning },
      ]}>
      <Ionicons name="information-circle-outline" size={20} color={colors.warning} />
      <View style={styles.bannerTextWrap}>
        <Text style={[styles.bannerTitle, { color: colors.text }]}>
          Backend configuration pending
        </Text>
        <Text style={[styles.bannerBody, { color: colors.textSecondary }]}>
          Add your Supabase URL and anon key to apps/mobile/.env to load the live menu, sign in,
          and place orders. See OPEN_DECISIONS.md.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: AppSpacing.xxl,
    gap: AppSpacing.sm,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.xs,
  },
  title: {
    ...AppTypography.h3,
    textAlign: 'center',
  },
  subtitle: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 320,
  },
  action: {
    marginTop: AppSpacing.sm,
    minWidth: 160,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  bannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    ...AppTypography.bodySmall,
    fontWeight: '700',
  },
  bannerBody: {
    ...AppTypography.caption,
  },
});
