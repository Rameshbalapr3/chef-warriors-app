import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';

let orderRealtimeSeq = 0;

/**
 * Refreshes order data when a screen mounts or the app returns to foreground.
 */
export function useAppResumeRefresh(enabled: boolean, onRefresh: () => void) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled) return;

    const handleChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        onRefreshRef.current();
      }
    };

    const sub = AppState.addEventListener('change', handleChange);
    return () => {
      sub.remove();
    };
  }, [enabled]);
}

/**
 * Subscribes to live order updates for the authenticated customer's order list
 * and cleans up the Realtime channel + AppState listener on unmount.
 */
export function useCustomerOrdersRealtime(userId: string | undefined, onRefresh: () => void) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useAppResumeRefresh(Boolean(userId), onRefresh);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured()) return;

    const channel = supabase
      .channel(`customer-orders-${userId}-${++orderRealtimeSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const rowUserId = (payload.new as { user_id?: string } | undefined)?.user_id;
          if (rowUserId && rowUserId !== userId) {
            return;
          }
          onRefreshRef.current();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);
}

/**
 * Subscribes to live updates (orders, status history, driver locations) for a single
 * customer-owned order and refreshes on AppState resume. Unsubscribes cleanly on close.
 */
export function useOrderDetailRealtime(
  orderId: string | undefined,
  userId: string | undefined,
  onRefresh: () => void,
) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useAppResumeRefresh(Boolean(orderId && userId), onRefresh);

  useEffect(() => {
    if (!orderId || !userId || !isSupabaseConfigured()) return;

    const channel = supabase
      .channel(`order-tracking-${orderId}-${++orderRealtimeSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${orderId}`,
        },
        (payload) => {
          const rowUserId = (payload.new as { user_id?: string } | undefined)?.user_id;
          if (rowUserId && rowUserId !== userId) {
            return;
          }
          onRefreshRef.current();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'order_status_history',
          filter: `order_id=eq.${orderId}`,
        },
        () => {
          onRefreshRef.current();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'driver_locations',
          filter: `order_id=eq.${orderId}`,
        },
        () => {
          onRefreshRef.current();
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'delivery_assignments',
          filter: `order_id=eq.${orderId}`,
        },
        () => {
          onRefreshRef.current();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [orderId, userId]);
}
