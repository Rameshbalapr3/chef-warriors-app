import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  UIManager,
  View,
} from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { WebView, type WebViewProps } from 'react-native-webview';

import {
  buildLeafletStatePayload,
  buildLeafletTrackingHtml,
  buildLiveMapBadgeMeta,
  buildOpenStreetMapDirectionsUrl,
} from '@/features/tracking/leafletMapHtml';
import { AppRadius, AppShadows, AppSpacing, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { DriverLocation, OrderStatus } from '@/types/database';

interface InjectingWebViewHandle {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<InjectingWebViewHandle> }
>;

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

function isNativeWebViewAvailable(): boolean {
  try {
    return Boolean(
      TurboModuleRegistry.get('RNCWebViewModule') ||
        TurboModuleRegistry.get('RNCWebView') ||
        UIManager.getViewManagerConfig?.('RNCWebView'),
    );
  } catch {
    return false;
  }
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
  const webViewRef = useRef<InjectingWebViewHandle | null>(null);
  const webViewReadyRef = useRef(false);

  const [canUseWebView] = useState(() => isNativeWebViewAvailable());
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
    if (!canUseWebView || !webViewReadyRef.current || !webViewRef.current) return;
    const serialized = JSON.stringify(livePayload).replace(/<\//g, '<\\/');
    webViewRef.current.injectJavaScript(
      `window.updateMapState && window.updateMapState(${serialized}); true;`,
    );
  });

  const osmUrl = buildOpenStreetMapDirectionsUrl({
    from: driverLocation
      ? { latitude: driverLocation.latitude, longitude: driverLocation.longitude }
      : restaurantCoords,
    to: destinationCoords,
  });

  const center = driverLocation
    ? { latitude: driverLocation.latitude, longitude: driverLocation.longitude }
    : destinationCoords ?? restaurantCoords ?? null;

  const iosAppleMapPolyline =
    driverLocation && destinationCoords
      ? [
          { latitude: driverLocation.latitude, longitude: driverLocation.longitude },
          { latitude: destinationCoords.latitude, longitude: destinationCoords.longitude },
        ]
      : restaurantCoords && destinationCoords
        ? [
            { latitude: restaurantCoords.latitude, longitude: restaurantCoords.longitude },
            { latitude: destinationCoords.latitude, longitude: destinationCoords.longitude },
          ]
        : null;

  return (
    <View
      style={[
        edgeToEdge ? styles.shellEdgeToEdge : [styles.shell, AppShadows.sm, { borderColor: colors.border }],
        { backgroundColor: colors.surface },
      ]}>
      {canUseWebView && hasCoords ? (
        <View style={[styles.mapWrap, edgeToEdge && styles.mapWrapEdge]}>
          <NativeWebView
            ref={webViewRef}
            originWhitelist={['*']}
            source={{ html: initialHtml }}
            javaScriptEnabled
            domStorageEnabled
            scrollEnabled={false}
            onLoadEnd={() => {
              webViewReadyRef.current = true;
              const serialized = JSON.stringify(livePayload).replace(/<\//g, '<\\/');
              webViewRef.current?.injectJavaScript(
                `window.updateMapState && window.updateMapState(${serialized}); true;`,
              );
            }}
            style={styles.map}
          />
          <View style={styles.topRightControls}>
            <Pressable
              accessibilityLabel="Recenter map"
              onPress={() =>
                webViewRef.current?.injectJavaScript(
                  'window.recenterMap && window.recenterMap(); true;',
                )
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
      ) : Platform.OS === 'ios' && center ? (
        <View style={[styles.mapWrap, edgeToEdge && styles.mapWrapEdge]}>
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: center.latitude,
              longitude: center.longitude,
              latitudeDelta: 0.035,
              longitudeDelta: 0.035,
            }}>
            {iosAppleMapPolyline ? (
              <Polyline
                coordinates={iosAppleMapPolyline}
                strokeColor="#0F8A3B"
                strokeWidth={5}
              />
            ) : null}
            {restaurantCoords ? (
              <Marker
                coordinate={{
                  latitude: restaurantCoords.latitude,
                  longitude: restaurantCoords.longitude,
                }}
                title={restaurantCoords.title}
                pinColor="#14181F"
              />
            ) : null}
            {destinationCoords ? (
              <Marker
                coordinate={{
                  latitude: destinationCoords.latitude,
                  longitude: destinationCoords.longitude,
                }}
                title="Home"
                pinColor="#14181F"
              />
            ) : null}
            {driverLocation ? (
              <Marker
                coordinate={{
                  latitude: driverLocation.latitude,
                  longitude: driverLocation.longitude,
                }}
                title={driverName || 'Delivery Partner'}
                pinColor="#0F8A3B"
              />
            ) : null}
          </MapView>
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
        <View style={[styles.fallbackCard, { backgroundColor: colors.surface }]}>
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
          <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
            {driverLocation
              ? `Live coordinates: ${driverLocation.latitude.toFixed(4)}, ${driverLocation.longitude.toFixed(4)}`
              : statusMessage}
          </Text>
          {osmUrl && orderStatus === 'out_for_delivery' ? (
            <Pressable
              onPress={() => void Linking.openURL(osmUrl)}
              style={[
                styles.osmButton,
                { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
              ]}>
              <Ionicons name="map-outline" size={16} color={colors.primary} />
              <Text style={[styles.osmButtonText, { color: colors.primary }]}>
                Open Free Street Map
              </Text>
            </Pressable>
          ) : null}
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
  mapWrap: {
    height: 320,
    position: 'relative',
    backgroundColor: '#F4F5F2',
  },
  mapWrapEdge: {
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
  map: {
    flex: 1,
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
  fallbackCard: {
    paddingVertical: AppSpacing.xl,
    paddingHorizontal: AppSpacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: AppSpacing.sm,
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
  fallbackText: {
    ...AppTypography.bodySmall,
    textAlign: 'center',
    maxWidth: 320,
  },
  osmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.xs + 3,
    borderRadius: AppRadius.pill,
    borderWidth: 1,
  },
  osmButtonText: {
    ...AppTypography.caption,
    fontWeight: '700',
  },
});
