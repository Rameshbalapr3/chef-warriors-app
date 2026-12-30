import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  calculateHaversineKm,
  isTrackableDeliveryStatus,
} from '@/features/delivery/deliveryStatus';
import { publishDeliveryLocationPing } from '@/services/deliveryService';

const LOCATION_QUEUE_KEY = 'cw-delivery-gps-queue-v1';
const MIN_WRITE_INTERVAL_MS = 12_000;
const MIN_DISPLACEMENT_METERS = 25;
const MAX_QUEUED_PINGS = 20;

export interface QueuedLocationPing {
  orderId: string;
  latitude: number;
  longitude: number;
  heading: number | null;
  speedMps: number | null;
  accuracyMeters: number | null;
  recordedAt: string;
}

export interface LocationTrackerState {
  permissionStatus: 'undetermined' | 'granted' | 'denied' | 'unsupported';
  gpsServicesEnabled: boolean;
  isTracking: boolean;
  lastCoords: { latitude: number; longitude: number } | null;
  lastSyncedAt: string | null;
  queuedCount: number;
  errorMessage: string | null;
}

export function shouldSendLocationPing(params: {
  lastSentCoords: { latitude: number; longitude: number } | null;
  lastSentAtMs: number;
  nextCoords: { latitude: number; longitude: number };
  nowMs: number;
}): boolean {
  if (!params.lastSentCoords || params.lastSentAtMs <= 0) return true;
  if (params.nowMs - params.lastSentAtMs >= MIN_WRITE_INTERVAL_MS) return true;
  const distKm = calculateHaversineKm(
    params.lastSentCoords.latitude,
    params.lastSentCoords.longitude,
    params.nextCoords.latitude,
    params.nextCoords.longitude,
  );
  return distKm * 1000 >= MIN_DISPLACEMENT_METERS;
}

async function readQueuedPings(): Promise<QueuedLocationPing[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCATION_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedLocationPing[]) : [];
  } catch {
    return [];
  }
}

async function writeQueuedPings(pings: QueuedLocationPing[]): Promise<void> {
  try {
    const bounded = pings.slice(-MAX_QUEUED_PINGS);
    await AsyncStorage.setItem(LOCATION_QUEUE_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage write failures gracefully
  }
}

/**
 * Streams throttled GPS location updates exclusively during an active assigned delivery,
 * handles weak network retries via a bounded AsyncStorage queue, and stops immediately
 * upon delivery completion, failure, cancellation, or unmount.
 */
export function useDeliveryLocationTracker(params: {
  orderId: string | null;
  assignmentStatus: string | null;
  enabled: boolean;
}) {
  const { orderId, assignmentStatus, enabled } = params;
  const shouldTrack = Boolean(enabled && orderId && isTrackableDeliveryStatus(assignmentStatus));

  const [state, setState] = useState<LocationTrackerState>({
    permissionStatus: Platform.OS === 'web' ? 'unsupported' : 'undetermined',
    gpsServicesEnabled: true,
    isTracking: false,
    lastCoords: null,
    lastSyncedAt: null,
    queuedCount: 0,
    errorMessage: null,
  });

  const lastSentCoordsRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const lastSentAtMsRef = useRef<number>(0);
  const flushingRef = useRef(false);

  const flushQueue = useCallback(async (activeOrderId: string) => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      const queue = await readQueuedPings();
      const matching = queue.filter((p) => p.orderId === activeOrderId);
      if (matching.length === 0) {
        setState((prev) => ({ ...prev, queuedCount: 0 }));
        return;
      }

      // Send the most recent buffered position to keep server accurate without flooding
      const latest = matching[matching.length - 1]!;
      await publishDeliveryLocationPing(latest);
      const remaining = queue.filter((p) => p.orderId !== activeOrderId);
      await writeQueuedPings(remaining);
      lastSentCoordsRef.current = { latitude: latest.latitude, longitude: latest.longitude };
      lastSentAtMsRef.current = Date.now();
      setState((prev) => ({
        ...prev,
        lastCoords: { latitude: latest.latitude, longitude: latest.longitude },
        lastSyncedAt: latest.recordedAt,
        queuedCount: remaining.length,
        errorMessage: null,
      }));
    } catch {
      // Retain queue for next retry window
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const sendOrQueueCoords = useCallback(
    async (targetOrderId: string, loc: Location.LocationObject) => {
      const coords = loc.coords;
      const nowMs = Date.now();
      if (
        !shouldSendLocationPing({
          lastSentCoords: lastSentCoordsRef.current,
          lastSentAtMs: lastSentAtMsRef.current,
          nextCoords: { latitude: coords.latitude, longitude: coords.longitude },
          nowMs,
        })
      ) {
        return;
      }

      const ping: QueuedLocationPing = {
        orderId: targetOrderId,
        latitude: coords.latitude,
        longitude: coords.longitude,
        heading: typeof coords.heading === 'number' && coords.heading >= 0 ? coords.heading : null,
        speedMps: typeof coords.speed === 'number' && coords.speed >= 0 ? coords.speed : null,
        accuracyMeters:
          typeof coords.accuracy === 'number' && coords.accuracy >= 0 ? coords.accuracy : null,
        recordedAt: new Date(loc.timestamp || nowMs).toISOString(),
      };

      try {
        await publishDeliveryLocationPing(ping);
        lastSentCoordsRef.current = { latitude: ping.latitude, longitude: ping.longitude };
        lastSentAtMsRef.current = nowMs;
        setState((prev) => ({
          ...prev,
          lastCoords: { latitude: ping.latitude, longitude: ping.longitude },
          lastSyncedAt: ping.recordedAt,
          errorMessage: null,
        }));
        await flushQueue(targetOrderId);
      } catch (err) {
        const existing = await readQueuedPings();
        const nextQueue = [...existing, ping].slice(-MAX_QUEUED_PINGS);
        await writeQueuedPings(nextQueue);
        setState((prev) => ({
          ...prev,
          queuedCount: nextQueue.length,
          errorMessage:
            err instanceof Error
              ? `${err.message} (Buffered ${nextQueue.length} GPS update(s) for retry)`
              : 'Weak signal: GPS update buffered locally.',
        }));
      }
    },
    [flushQueue],
  );

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web') {
      setState((prev) => ({ ...prev, permissionStatus: 'unsupported' }));
      return false;
    }

    try {
      const servicesOn = await Location.hasServicesEnabledAsync();
      if (!servicesOn) {
        setState((prev) => ({
          ...prev,
          gpsServicesEnabled: false,
          errorMessage: 'Device GPS / Location Services are turned off.',
        }));
        return false;
      }

      const current = await Location.getForegroundPermissionsAsync();
      let finalStatus = current.status;
      if (finalStatus !== 'granted') {
        const requested = await Location.requestForegroundPermissionsAsync();
        finalStatus = requested.status;
      }

      const granted = finalStatus === 'granted';
      setState((prev) => ({
        ...prev,
        gpsServicesEnabled: true,
        permissionStatus: granted ? 'granted' : 'denied',
        errorMessage: granted
          ? null
          : 'Location permission is required to share live delivery GPS with the customer.',
      }));
      return granted;
    } catch {
      setState((prev) => ({
        ...prev,
        permissionStatus: 'unsupported',
        errorMessage: 'Location services are unavailable on this device.',
      }));
      return false;
    }
  }, []);

  useEffect(() => {
    if (!shouldTrack || !orderId) {
      setState((prev) => (prev.isTracking ? { ...prev, isTracking: false } : prev));
      lastSentCoordsRef.current = null;
      lastSentAtMsRef.current = 0;
      return;
    }

    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    const startWatching = async () => {
      const granted = await requestPermission();
      if (cancelled || !granted) return;

      await flushQueue(orderId);

      try {
        const initial = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!cancelled) {
          await sendOrQueueCoords(orderId, initial);
        }
      } catch {
        // Watch loop will still deliver updates once GPS fix locks
      }

      if (cancelled) return;

      subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: MIN_WRITE_INTERVAL_MS,
          distanceInterval: MIN_DISPLACEMENT_METERS,
        },
        (loc) => {
          if (!cancelled) {
            void sendOrQueueCoords(orderId, loc);
          }
        },
      );

      if (!cancelled) {
        setState((prev) => ({ ...prev, isTracking: true }));
      } else {
        subscription.remove();
      }
    };

    void startWatching();

    return () => {
      cancelled = true;
      subscription?.remove();
      setState((prev) => ({ ...prev, isTracking: false }));
    };
  }, [flushQueue, orderId, requestPermission, sendOrQueueCoords, shouldTrack]);

  return {
    ...state,
    shouldTrack,
    requestPermission,
    flushQueuedLocations: () => (orderId ? flushQueue(orderId) : Promise.resolve()),
  };
}
