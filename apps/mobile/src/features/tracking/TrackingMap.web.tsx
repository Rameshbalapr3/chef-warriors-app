import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  buildLeafletStatePayload,
  buildLeafletTrackingHtml,
  buildLiveMapBadgeMeta,
} from '@/features/tracking/leafletMapHtml';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DriverLocation, OrderStatus } from '@/types/database';

interface TrackingMapProps {
  restaurantCoords?: { latitude: number; longitude: number; title: string } | null;
  destinationCoords?: {
    latitude: number;
    longitude: number;
    title: string;
    subtitle?: string;
  } | null;
  driverLocation?: DriverLocation | null;
  statusMessage: string;
  orderStatus?: OrderStatus;
  etaMinutes?: number | null;
  driverName?: string | null;
  edgeToEdge?: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function TrackingMap({
  restaurantCoords = null,
  destinationCoords = null,
  driverLocation = null,
  statusMessage,
  orderStatus,
  etaMinutes = null,
  driverName = null,
  edgeToEdge = false,
  onRefresh,
  isRefreshing = false,
}: TrackingMapProps) {
  const { colors } = useAppTheme();
  const iframeRef = useRef<{ contentWindow?: { postMessage: (msg: unknown, target: string) => void } } | null>(
    null,
  );
  const canRenderIframe = Platform.OS === 'web' && typeof document !== 'undefined';

  const hasCoords = Boolean(restaurantCoords || destinationCoords || driverLocation);
  const badge = buildLiveMapBadgeMeta({
    orderStatus,
    etaMinutes,
    statusMessage,
  });

  const livePayload = buildLeafletStatePayload({
    restaurantCoords,
    destinationCoords,
    driverLocation: driverLocation
      ? {
          latitude: driverLocation.latitude,
          longitude: driverLocation.longitude,
          recorded_at: driverLocation.recorded_at,
        }
      : null,
    driverLabel: driverName?.trim() || 'Rider',
  });

  const [initialHtml] = useState(() =>
    buildLeafletTrackingHtml({
      restaurantCoords,
      destinationCoords,
      driverLocation: driverLocation
        ? {
            latitude: driverLocation.latitude,
            longitude: driverLocation.longitude,
            recorded_at: driverLocation.recorded_at,
          }
        : null,
      driverLabel: driverName?.trim() || 'Rider',
    }),
  );

  useEffect(() => {
    if (!canRenderIframe || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      { type: 'CW_MAP_UPDATE', payload: livePayload },
      '*',
    );
  });

  return (
    <View
      style={[
        edgeToEdge ? styles.shellEdgeToEdge : [styles.shell, AppShadows.sm, { borderColor: colors.border }],
        { backgroundColor: colors.surface },
      ]}>
      {canRenderIframe && hasCoords ? (
        <View style={[styles.mapFrameWrap, edgeToEdge && styles.mapFrameWrapEdge]}>
          {React.createElement('iframe', {
            ref: iframeRef,
            title: 'Live Delivery Map',
            srcDoc: initialHtml,
            style: {
              width: '100%',
              height: edgeToEdge ? '360px' : '320px',
              border: '0',
              display: 'block',
            },
          })}

          <View style={styles.topRightControls}>
            <Pressable
              accessibilityLabel="Recenter map"
              onPress={() =>
                iframeRef.current?.contentWindow?.postMessage({ type: 'CW_MAP_RECENTER' }, '*')
              }
              style={({ pressed }) => [
                styles.mapActionBtn,
                AppShadows.sm,
                { opacity: pressed ? 0.72 : 1 },
              ]}>
              <Ionicons name="locate" size={18} color="#14181F" />
            </Pressable>
            {onRefresh ? (
              <Pressable
                accessibilityLabel="Refresh tracking"
                disabled={isRefreshing}
                onPress={onRefresh}
                style={({ pressed }) => [
                  styles.mapActionBtn,
                  AppShadows.sm,
                  { opacity: pressed || isRefreshing ? 0.6 : 1 },
                ]}>
                <Ionicons name="refresh" size={17} color="#14181F" />
              </Pressable>
            ) : null}
          </View>

          <View
            style={[
              styles.floatingEtaPill,
              edgeToEdge && styles.floatingEtaPillEdge,
              AppShadows.md,
              { backgroundColor: badge.backgroundColor },
            ]}>
            <Text style={styles.floatingEtaText}>{badge.text}</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.fallbackBody, { backgroundColor: colors.surface }]}>
          <View style={styles.routeHeader}>
            <View style={[styles.nodeBadge, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="restaurant" size={18} color={colors.primary} />
            </View>
            <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
            <View style={[styles.midBadge, { backgroundColor: colors.darkSurface }]}>
              <Ionicons
                name={driverLocation ? 'bicycle' : 'map-outline'}
                size={18}
                color="#FFFFFF"
              />
            </View>
            <View style={[styles.routeTrack, { backgroundColor: colors.borderStrong }]} />
            <View style={[styles.nodeBadge, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="home" size={18} color={colors.success} />
            </View>
          </View>
          <Text style={[styles.fallbackTitle, { color: colors.text }]}>{badge.headline}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {driverLocation
              ? `Live coordinates: ${driverLocation.latitude.toFixed(4)}, ${driverLocation.longitude.toFixed(4)}`
              : statusMessage}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: AppRadius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  shellEdgeToEdge: {
    width: '100%',
    overflow: 'hidden',
  },
  mapFrameWrap: {
    width: '100%',
    height: 320,
    position: 'relative',
    backgroundColor: '#F4F5F2',
  },
  mapFrameWrapEdge: {
    height: 360,
  },
  topRightControls: {
    position: 'absolute',
    top: AppSpacing.md,
    right: AppSpacing.md,
    gap: AppSpacing.xs + 2,
  },
  mapActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingEtaPill: {
    position: 'absolute',
    right: AppSpacing.md,
    bottom: AppSpacing.lg + 2,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.sm + 1,
    borderRadius: AppRadius.md,
  },
  floatingEtaPillEdge: {
    bottom: 34,
  },
  floatingEtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  fallbackBody: {
    paddingVertical: AppSpacing.xl,
    paddingHorizontal: AppSpacing.lg,
    alignItems: 'center',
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
  fallbackTitle: {
    ...AppTypography.title,
    textAlign: 'center',
  },
  meta: {
    ...AppTypography.bodySmall,
    textAlign: 'center',
  },
});
