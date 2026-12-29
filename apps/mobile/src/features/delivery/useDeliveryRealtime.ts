import { useEffect, useRef } from 'react';

import { useAppResumeRefresh } from '@/features/orders/useOrderRealtime';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

let deliveryChannelSeq = 0;

/**
 * Subscribes a signed-in delivery staff member to live updates for their own
 * delivery assignments, operational profile, and assigned orders.
 */
export function useDeliveryStaffRealtime(
  driverId: string | undefined,
  onRefresh: () => void,
) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useAppResumeRefresh(Boolean(driverId), onRefresh);

  useEffect(() => {
    if (!driverId || !isSupabaseConfigured()) return;

    const channel = supabase
      .channel(`delivery-staff-${driverId}-${++deliveryChannelSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'delivery_assignments',
          filter: `driver_id=eq.${driverId}`,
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
          table: 'delivery_staff_profiles',
          filter: `user_id=eq.${driverId}`,
        },
        () => {
          onRefreshRef.current();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
        },
        () => {
          onRefreshRef.current();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [driverId]);
}
