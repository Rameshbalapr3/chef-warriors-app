import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';

import { env } from '@/lib/env';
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
          AppShadows.xs,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.routeHeader}>
          <View style={[styles.nodeBadge, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="restaurant" size={18} color={colors.primary} />
          </View>
          <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
          <View style={[styles.midBadge, { backgroundColor: colors.darkSurface }]}>
            <Ionicons name="map-outline" size={18} color="#FFFFFF" />
          </View>
          <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
          <View style={[styles.nodeBadge, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="home" size={18} color={colors.success} />
          </View>
        </View>
        <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
          {statusMessage}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.mapWrap, AppShadows.xs, { borderColor: colors.border }]}>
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
            pinColor="#E85D04"
          />
        ) : null}

        {destinationCoords ? (
          <Marker
            coordinate={{
              latitude: destinationCoords.latitude,
              longitude: destinationCoords.longitude,
            }}
            title={destinationCoords.title}
            pinColor="#16794C"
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
        <View style={[styles.overlayNotice, AppShadows.sm, { backgroundColor: colors.surface }]}>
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
    borderRadius: AppRadius.xl,
    overflow: 'hidden',
    borderWidth: 1,
  },
  map: {
    flex: 1,
  },
  fallbackCard: {
    minHeight: 190,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: AppSpacing.xl,
    gap: AppSpacing.md,
  },
  routeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '80%',
    maxWidth: 260,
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
  fallbackText: {
    ...AppTypography.bodySmall,
    textAlign: 'center',
    maxWidth: 320,
  },
  overlayNotice: {
    position: 'absolute',
    left: AppSpacing.sm,
    right: AppSpacing.sm,
    bottom: AppSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs + 2,
    padding: AppSpacing.sm + 2,
    borderRadius: AppRadius.md,
  },
  overlayText: {
    ...AppTypography.caption,
    flex: 1,
  },
});
