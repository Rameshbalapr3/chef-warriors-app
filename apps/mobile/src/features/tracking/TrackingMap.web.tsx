import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DriverLocation } from '@/types/database';

interface TrackingMapProps {
  restaurantCoords?: { latitude: number; longitude: number; title: string } | null;
  destinationCoords?: { latitude: number; longitude: number; title: string } | null;
  driverLocation?: DriverLocation | null;
  statusMessage: string;
}

export function TrackingMap({
  restaurantCoords,
  destinationCoords,
  driverLocation,
  statusMessage,
}: TrackingMapProps) {
  const { colors } = useAppTheme();

  return (
    <View
      style={[
        styles.card,
        AppShadows.xs,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <View style={styles.routeHeader}>
        <View style={[styles.nodeBadge, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="restaurant" size={18} color={colors.primary} />
        </View>
        <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
        <View style={[styles.midBadge, { backgroundColor: colors.darkSurface }]}>
          <Ionicons name={driverLocation ? 'bicycle' : 'map-outline'} size={18} color="#FFFFFF" />
        </View>
        <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
        <View style={[styles.nodeBadge, { backgroundColor: colors.successSoft }]}>
          <Ionicons name="home" size={18} color={colors.success} />
        </View>
      </View>

      <Text style={[styles.title, { color: colors.text }]}>
        {driverLocation
          ? `Driver coordinates: ${driverLocation.latitude.toFixed(4)}, ${driverLocation.longitude.toFixed(4)}`
          : 'Live Delivery Map'}
      </Text>
      {restaurantCoords ? (
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          From: {restaurantCoords.title}
        </Text>
      ) : null}
      {destinationCoords ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Destination: {destinationCoords.title}
        </Text>
      ) : null}
      <Text style={[styles.message, { color: colors.textSecondary }]}>{statusMessage}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 190,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    padding: AppSpacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.xs + 2,
  },
  routeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '80%',
    maxWidth: 260,
    marginBottom: AppSpacing.xs,
  },
  nodeBadge: {
    width: 36,
    height: 36,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  midBadge: {
    width: 42,
    height: 42,
    borderRadius: AppRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeTrack: {
    flex: 1,
    height: 2,
  },
  title: {
    ...AppTypography.title,
    textAlign: 'center',
  },
  meta: {
    ...AppTypography.caption,
    textAlign: 'center',
  },
  message: {
    ...AppTypography.bodySmall,
    textAlign: 'center',
    maxWidth: 320,
  },
});
