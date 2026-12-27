import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { AppSpacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import { useResponsive } from '@/theme/useResponsive';

interface ScreenContainerProps {
  children: React.ReactNode;
  scrollable?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboardAvoiding?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  backgroundColor?: string;
  stickyFooter?: React.ReactNode;
}

export function ScreenContainer({
  children,
  scrollable = false,
  edges = ['top', 'left', 'right'],
  contentStyle,
  keyboardAvoiding = false,
  refreshControl,
  backgroundColor,
  stickyFooter,
}: ScreenContainerProps) {
  const { colors } = useAppTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();

  const inner = scrollable ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.scrollContent,
        { padding: horizontalPadding },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.nonScrollContent, contentStyle]}>{children}</View>
  );

  const withFooter = stickyFooter ? (
    <View style={styles.flex}>
      {inner}
      {stickyFooter}
    </View>
  ) : (
    inner
  );

  const body = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}>
      {withFooter}
    </KeyboardAvoidingView>
  ) : (
    withFooter
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: backgroundColor ?? colors.background }]}
      edges={edges}>
      <View style={[styles.responsiveOuter, { maxWidth: contentMaxWidth }]}>{body}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    width: '100%',
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
    width: '100%',
    minWidth: 0,
  },
  responsiveOuter: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    minWidth: 0,
    overflow: 'hidden',
  },
  nonScrollContent: {
    minWidth: 0,
  },
  scrollContent: {
    gap: AppSpacing.lg,
    flexGrow: 1,
    width: '100%',
  },
});
