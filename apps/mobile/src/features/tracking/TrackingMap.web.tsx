import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppRadius, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DriverLocation } from '@/types/database';

interface TrackingMapProps {
  restaurantCoords?: { latitude: number; longitude: number; title: string } | null;
  destinationCoords?: { latitude: number; longitude: number; title: string } | null;
  driverLocation?: DriverLocation | null;
  statusMessage: string;
}

export function TrackingMap({
  destinationCoords,
  driverLocation,
  statusMessage,
}: TrackingMapProps) {
  const { colors } = useAppTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}>
      <Ionicons name="map-outline" size={32} color={colors.primary} />
      <Text style={[styles.title, { color: colors.text }]}>
        {driverLocation
          ? `Driver coordinates: ${driverLocation.latitude.toFixed(4)}, ${driverLocation.longitude.toFixed(4)}`
          : 'Live Delivery Map'}
      </Text>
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
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    padding: AppSpacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.xs,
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
    maxWidth: 340,
  },
});
