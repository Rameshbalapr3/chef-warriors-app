import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppButton } from './AppButton';

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.center}>
      <View style={[styles.loaderBadge, { backgroundColor: colors.primarySoft }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
      <Text style={[styles.loadingTitle, { color: colors.text }]}>{message}</Text>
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
      <View style={[styles.iconOuterRing, { backgroundColor: colors.primarySoft }]}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: colors.surface, borderColor: colors.primaryBorder },
          ]}>
          <Ionicons name={icon} size={30} color={colors.primary} />
        </View>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <AppButton
          title={actionLabel}
          onPress={onAction}
          fullWidth={false}
          style={styles.action}
        />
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
      <View style={[styles.iconOuterRing, { backgroundColor: colors.dangerSoft }]}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: colors.surface, borderColor: colors.dangerSoft },
          ]}>
          <Ionicons name="alert-circle-outline" size={30} color={colors.danger} />
        </View>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{message}</Text>
      {onRetry ? (
        <AppButton
          title="Try Again"
          onPress={onRetry}
          leftIcon="refresh-outline"
          fullWidth={false}
          style={styles.action}
        />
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
        AppShadows.xs,
        { backgroundColor: colors.warningSoft, borderColor: colors.warning },
      ]}>
      <View style={[styles.bannerIcon, { backgroundColor: colors.surface }]}>
        <Ionicons name="information-circle" size={18} color={colors.warning} />
      </View>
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
  loaderBadge: {
    width: 68,
    height: 68,
    borderRadius: AppRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.xs,
  },
  loadingTitle: {
    ...AppTypography.bodyMedium,
  },
  iconOuterRing: {
    width: 84,
    height: 84,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.sm,
  },
  iconWrap: {
    width: 62,
    height: 62,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...AppTypography.h2,
    textAlign: 'center',
  },
  subtitle: {
    ...AppTypography.body,
    textAlign: 'center',
    maxWidth: 300,
  },
  action: {
    marginTop: AppSpacing.md,
    minWidth: 180,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  bannerIcon: {
    width: 30,
    height: 30,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontWeight: '400',
  },
});
