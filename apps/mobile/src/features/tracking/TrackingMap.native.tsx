import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';

import { env } from '@/lib/env';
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
  restaurantCoords,
  destinationCoords,
  driverLocation,
  statusMessage,
}: TrackingMapProps) {
  const { colors } = useAppTheme();

  const center =
    driverLocation
      ? { latitude: driverLocation.latitude, longitude: driverLocation.longitude }
      : destinationCoords ?? restaurantCoords ?? null;

  const androidMapsMissingKey = Platform.OS === 'android' && !env.googleMapsApiKey;

  if (!center || androidMapsMissingKey) {
    return (
      <View
        style={[
          styles.fallbackCard,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        <Ionicons name="map-outline" size={32} color={colors.textMuted} />
        <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
          {statusMessage}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.mapWrap, { borderColor: colors.border }]}>
      <MapView
        style={styles.map}
        provider={env.googleMapsApiKey ? PROVIDER_GOOGLE : undefined}
        initialRegion={{
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: 0.035,
          longitudeDelta: 0.035,
        }}>
        {restaurantCoords ? (
          <Marker
            coordinate={{
              latitude: restaurantCoords.latitude,
              longitude: restaurantCoords.longitude,
            }}
            title={restaurantCoords.title}
            pinColor="#C2410C"
          />
        ) : null}

        {destinationCoords ? (
          <Marker
            coordinate={{
              latitude: destinationCoords.latitude,
              longitude: destinationCoords.longitude,
            }}
            title={destinationCoords.title}
            pinColor="#15803D"
          />
        ) : null}

        {driverLocation ? (
          <Marker
            coordinate={{
              latitude: driverLocation.latitude,
              longitude: driverLocation.longitude,
            }}
            title="Delivery Partner"
            pinColor="#2563EB"
          />
        ) : null}
      </MapView>

      {!driverLocation ? (
        <View style={[styles.overlayNotice, { backgroundColor: colors.surface }]}>
          <Ionicons name="navigate-outline" size={16} color={colors.primary} />
          <Text style={[styles.overlayText, { color: colors.textSecondary }]}>{statusMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mapWrap: {
    height: 240,
    borderRadius: AppRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
  },
  map: {
    flex: 1,
  },
  fallbackCard: {
    height: 200,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: AppSpacing.lg,
    gap: AppSpacing.sm,
  },
  fallbackText: {
    ...AppTypography.bodySmall,
    textAlign: 'center',
  },
  overlayNotice: {
    position: 'absolute',
    left: AppSpacing.sm,
    right: AppSpacing.sm,
    bottom: AppSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
    padding: AppSpacing.sm,
    borderRadius: AppRadius.md,
    opacity: 0.95,
  },
  overlayText: {
    ...AppTypography.caption,
    flex: 1,
  },
});
