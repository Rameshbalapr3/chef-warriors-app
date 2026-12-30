import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OrdersScreen from '@/app/(tabs)/orders';
import OrderDetailScreen from '@/app/order/[id]';
import TrackingScreen from '@/app/tracking/[id]';
import { buildLeafletTrackingHtml } from '@/features/tracking/leafletMapHtml';
import { supabase } from '@/lib/supabase';
import * as orderService from '@/services/orderService';
import type { Order, OrderStatusHistory } from '@/types/database';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  supabase: {
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: jest.fn(() => ({ id: 'order-active-1' })),
}));

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'dev.customer@example.com' },
    isLoading: false,
  }),
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: {
      name: 'Chef Warriors (Dev)',
      currency: 'INR',
      latitude: 18.9322,
      longitude: 72.8264,
    },
    isLoading: false,
  }),
}));

const activeOrder: Order = {
  id: 'order-active-1',
  order_number: 'CW-20261226-ACT001',
  user_id: 'user-1',
  idempotency_key: 'idem-active-1',
  status: 'preparing',
  payment_method: 'cod',
  payment_status: 'cod_pending',
  address_snapshot: {
    id: 'addr-1',
    label: 'Home',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Flat 101\nGreen Park',
    landmark: 'City Mall',
    locality: 'Fort',
    city: 'Mumbai',
    state: 'Maharashtra',
    postal_code: '400001',
    delivery_instructions: 'Ring bell',
    latitude: null,
    longitude: null,
  },
  customer_name: 'Aarav',
  customer_phone: '+919876543210',
  notes: 'Extra napkins please',
  coupon_id: 'coup-1',
  coupon_code: 'DEVWELCOME',
  subtotal_paise: 54800,
  discount_paise: 5480,
  delivery_fee_paise: 0,
  packaging_fee_paise: 1000,
  tax_paise: 2516,
  total_paise: 52836,
  currency: 'INR',
  cancellation_reason: null,
  rejection_reason: null,
  placed_at: '2026-12-26T10:00:00.000Z',
  accepted_at: '2026-12-26T10:02:00.000Z',
  preparing_at: '2026-12-26T10:05:00.000Z',
  ready_at: null,
  out_for_delivery_at: null,
  delivered_at: null,
  cancelled_at: null,
  created_at: '2026-12-26T10:05:00.000Z',
  updated_at: '2026-12-26T10:05:00.000Z',
  order_items: [
    {
      id: 'oi-1',
      order_id: 'order-active-1',
      product_id: 'prod-1',
      variant_id: 'var-1',
      product_name: 'Herb Grilled Paneer Bowl',
      variant_name: 'Regular',
      dietary_label: 'veg',
      unit_price_paise: 24900,
      addons_unit_total_paise: 2500,
      quantity: 2,
      line_total_paise: 54800,
      addons_snapshot: [
        { addon_id: 'a-1', group_name: 'Toppings', name: 'Garlic Dip', price_paise: 2500 },
      ],
      special_instructions: 'Less spicy',
      created_at: '2026-12-26T10:00:00.000Z',
    },
  ],
};

const pastOrder: Order = {
  ...activeOrder,
  id: 'order-past-1',
  order_number: 'CW-20261225-PAST01',
  status: 'delivered',
  payment_status: 'cod_collected',
  delivered_at: '2026-12-25T14:00:00.000Z',
  created_at: '2026-12-25T13:00:00.000Z',
  placed_at: '2026-12-25T13:00:00.000Z',
  updated_at: '2026-12-25T14:00:00.000Z',
  total_paise: 32900,
};

const sampleHistory: OrderStatusHistory[] = [
  {
    id: 'hist-1',
    order_id: 'order-active-1',
    old_status: null,
    new_status: 'placed',
    actor_id: 'user-1',
    actor_role: 'customer',
    note: 'Order placed (Cash on Delivery)',
    created_at: '2026-12-26T10:00:00.000Z',
  },
  {
    id: 'hist-2',
    order_id: 'order-active-1',
    old_status: 'placed',
    new_status: 'accepted',
    actor_id: 'admin-1',
    actor_role: 'admin',
    note: 'Kitchen accepted your order',
    created_at: '2026-12-26T10:02:00.000Z',
  },
  {
    id: 'hist-3',
    order_id: 'order-active-1',
    old_status: 'accepted',
    new_status: 'preparing',
    actor_id: 'admin-1',
    actor_role: 'admin',
    note: 'Chef started preparing your meal',
    created_at: '2026-12-26T10:05:00.000Z',
  },
];

function wrapScreen(node: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>{node}</QueryClientProvider>
    </SafeAreaProvider>
  );
}

describe('Customer Order History, Details & Live Tracking', () => {
  let channelCallbacks: {
    table: string;
    handler: (payload: { new?: Record<string, unknown> }) => void;
  }[];
  let mockChannel: {
    on: jest.Mock;
    subscribe: jest.Mock;
  };
  let removeChannelSpy: jest.SpyInstance;
  let appStateListener: ((state: AppStateStatus) => void) | null;
  let appStateRemoveSpy: jest.Mock;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    channelCallbacks = [];
    appStateListener = null;
    appStateRemoveSpy = jest.fn();

    mockChannel = {
      on: jest.fn(
        (
          _type: string,
          filter: { table: string },
          cb: (payload: { new?: Record<string, unknown> }) => void,
        ) => {
          channelCallbacks.push({ table: filter.table, handler: cb });
          return mockChannel;
        },
      ),
      subscribe: jest.fn(() => mockChannel),
    };

    jest.spyOn(supabase, 'channel').mockReturnValue(mockChannel as never);
    removeChannelSpy = jest.spyOn(supabase, 'removeChannel').mockResolvedValue('ok' as never);

    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      appStateListener = listener;
      return { remove: appStateRemoveSpy } as never;
    });

    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'order-active-1' });
  });

  it('shows loading state then separates Active Orders and Past Orders and supports filtering', async () => {
    let resolveOrders!: (value: { orders: Order[]; hasMore: boolean }) => void;
    jest.spyOn(orderService, 'fetchOrdersPage').mockReturnValue(
      new Promise((resolve) => {
        resolveOrders = resolve;
      }),
    );

    const view = await render(wrapScreen(<OrdersScreen />));
    expect(view.getByText('Loading your orders...')).toBeTruthy();

    await act(async () => {
      resolveOrders({ orders: [pastOrder, activeOrder], hasMore: false });
    });

    await waitFor(() => expect(view.getByText('Active Orders (1)')).toBeTruthy());
    expect(view.getByText('Past Orders (1)')).toBeTruthy();
    expect(view.getByText('CW-20261226-ACT001')).toBeTruthy();
    expect(view.getByText('CW-20261225-PAST01')).toBeTruthy();
    expect(view.getAllByText(/Cash on Delivery/).length).toBeGreaterThanOrEqual(2);

    // Filter to Active only
    await fireEvent.press(view.getByLabelText('Active orders (1)'));
    expect(view.getByText('CW-20261226-ACT001')).toBeTruthy();
    expect(view.queryByText('CW-20261225-PAST01')).toBeNull();

    // Filter to Past only
    await fireEvent.press(view.getByLabelText('Past orders (1)'));
    expect(view.queryByText('CW-20261226-ACT001')).toBeNull();
    expect(view.getByText('CW-20261225-PAST01')).toBeTruthy();

    // Open Past Order Details
    await fireEvent.press(view.getByLabelText('Open order CW-20261225-PAST01'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/order/[id]',
      params: { id: 'order-past-1' },
    });
  });

  it('displays empty state when customer has no orders', async () => {
    jest.spyOn(orderService, 'fetchOrdersPage').mockResolvedValue({
      orders: [],
      hasMore: false,
    });

    const view = await render(wrapScreen(<OrdersScreen />));
    await waitFor(() => expect(view.getByText('No orders yet')).toBeTruthy());
    expect(view.getByText('Browse Menu')).toBeTruthy();
  });

  it('handles network failure on order history and retries successfully', async () => {
    const fetchSpy = jest
      .spyOn(orderService, 'fetchOrdersPage')
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce({ orders: [activeOrder], hasMore: false });

    const view = await render(wrapScreen(<OrdersScreen />));
    await waitFor(() =>
      expect(view.getByText('Unable to load your order history.')).toBeTruthy(),
    );

    await fireEvent.press(view.getByLabelText('Try Again'));
    await waitFor(() => expect(view.getByText('CW-20261226-ACT001')).toBeTruthy());
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('renders full Order Details including items, price breakdown, address snapshot, and status history', async () => {
    jest.spyOn(orderService, 'fetchOrderDetail').mockResolvedValue({
      order: activeOrder,
      history: sampleHistory,
      latestDriverLocation: null,
    });

    const view = await render(wrapScreen(<OrderDetailScreen />));
    await waitFor(() => expect(view.getByText('CW-20261226-ACT001')).toBeTruthy());

    expect(view.getByText('Order ID: order-active-1')).toBeTruthy();
    expect(view.getByText('2 × Herb Grilled Paneer Bowl')).toBeTruthy();
    expect(view.getByText('Variant: Regular')).toBeTruthy();
    expect(view.getByText('Add-ons: Garlic Dip')).toBeTruthy();
    expect(view.getByText('Note: “Less spicy”')).toBeTruthy();
    expect(view.getByText('Order note: “Extra napkins please”')).toBeTruthy();
    expect(view.getByText('Home • Aarav (+919876543210)')).toBeTruthy();
    expect(view.getByText('₹528.36')).toBeTruthy();

    // Order Status History entries & notes
    expect(view.getByText('Order Status History')).toBeTruthy();
    expect(view.getByText('Order placed (Cash on Delivery)')).toBeTruthy();
    expect(view.getByText('Kitchen accepted your order')).toBeTruthy();
    expect(view.getByText('Chef started preparing your meal')).toBeTruthy();
  });

  it('updates Live Tracking on Realtime events, handles AppState resume, and unsubscribes on unmount', async () => {
    const fetchSpy = jest
      .spyOn(orderService, 'fetchOrderDetail')
      .mockResolvedValueOnce({
        order: activeOrder,
        history: sampleHistory,
        latestDriverLocation: null,
      })
      .mockResolvedValueOnce({
        order: { ...activeOrder, status: 'out_for_delivery', updated_at: '2026-12-26T10:15:00.000Z' },
        history: [
          ...sampleHistory,
          {
            id: 'hist-4',
            order_id: 'order-active-1',
            old_status: 'preparing',
            new_status: 'out_for_delivery',
            actor_id: 'driver-1',
            actor_role: 'driver',
            note: 'Picked up by delivery partner',
            created_at: '2026-12-26T10:15:00.000Z',
          },
        ],
        latestDriverLocation: null,
      })
      .mockResolvedValueOnce({
        order: { ...activeOrder, status: 'delivered', updated_at: '2026-12-26T10:30:00.000Z' },
        history: sampleHistory,
        latestDriverLocation: null,
      });

    const view = await render(wrapScreen(<TrackingScreen />));
    await waitFor(() => expect(view.getByText('Live Order Stages')).toBeTruthy());

    // All 6 stage labels exist cleanly
    expect(view.getByText('Order Placed')).toBeTruthy();
    expect(view.getByText('Order Accepted')).toBeTruthy();
    expect(view.getAllByText('Preparing').length).toBeGreaterThanOrEqual(1);
    expect(view.getByText('Ready for Pickup')).toBeTruthy();
    expect(view.getByText('Out for Delivery')).toBeTruthy();
    expect(view.getByText('Delivered')).toBeTruthy();

    // Realtime order change triggers automatic refresh for the same customer
    const ordersListener = channelCallbacks.find((c) => c.table === 'orders');
    expect(ordersListener).toBeTruthy();

    await act(async () => {
      ordersListener!.handler({ new: { id: 'order-active-1', user_id: 'user-1' } });
    });

    await waitFor(() => expect(view.getAllByText('Out for Delivery').length).toBeGreaterThanOrEqual(2));

    // App resume triggers refresh
    await act(async () => {
      appStateListener?.('active');
    });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(view.getAllByText('Delivered').length).toBeGreaterThanOrEqual(2);
    });

    // Unsubscribes cleanly when screen closes
    await view.unmount();
    expect(removeChannelSpy).toHaveBeenCalledWith(mockChannel);
    expect(appStateRemoveSpy).toHaveBeenCalled();
  });

  it('blocks unauthorized access when order belongs to a different user and renders Rejected/Cancelled cleanly', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'other-user-order' });
    jest.spyOn(orderService, 'fetchOrderDetail').mockResolvedValueOnce({
      order: { ...activeOrder, id: 'other-user-order', user_id: 'other-user-99' },
      history: sampleHistory,
      latestDriverLocation: null,
    });

    const unauthorizedView = await render(wrapScreen(<OrderDetailScreen />));
    await waitFor(() => expect(unauthorizedView.getByText('Order not found')).toBeTruthy());
    expect(unauthorizedView.queryByText('CW-20261226-ACT001')).toBeNull();
    await unauthorizedView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'order-rejected-1' });
    jest.spyOn(orderService, 'fetchOrderDetail').mockResolvedValueOnce({
      order: {
        ...activeOrder,
        id: 'order-rejected-1',
        status: 'rejected',
        rejection_reason: 'Kitchen closed unexpectedly',
      },
      history: sampleHistory,
      latestDriverLocation: null,
    });

    const rejectedView = await render(wrapScreen(<TrackingScreen />));
    await waitFor(() => expect(rejectedView.getAllByText('Rejected').length).toBeGreaterThanOrEqual(1));
    expect(rejectedView.getAllByText(/Kitchen closed unexpectedly/).length).toBeGreaterThanOrEqual(1);
    await rejectedView.unmount();
  });

  it('assigns unique Supabase Realtime channel topics across remounts so re-subscribing never collides with a closing channel', async () => {
    jest.spyOn(orderService, 'fetchOrdersPage').mockResolvedValue({
      orders: [activeOrder],
      hasMore: false,
    });

    const firstMount = await render(wrapScreen(<OrdersScreen />));
    await waitFor(() => expect(supabase.channel).toHaveBeenCalledTimes(1));
    const firstTopic = (supabase.channel as jest.Mock).mock.calls[0][0] as string;
    await firstMount.unmount();

    const secondMount = await render(wrapScreen(<OrdersScreen />));
    await waitFor(() => expect(supabase.channel).toHaveBeenCalledTimes(2));
    const secondTopic = (supabase.channel as jest.Mock).mock.calls[1][0] as string;
    await secondMount.unmount();

    expect(firstTopic).toMatch(/^customer-orders-user-1-\d+$/);
    expect(secondTopic).toMatch(/^customer-orders-user-1-\d+$/);
    expect(secondTopic).not.toBe(firstTopic);
  });

  it('uses keyless pastel Leaflet OSM map tiles with OSRM routing and contextual GPS wait messages', async () => {
    const html = buildLeafletTrackingHtml({
      restaurantCoords: { latitude: 19.076, longitude: 72.8777, title: 'Chef Warriors' },
      destinationCoords: {
        latitude: 19.082,
        longitude: 72.89,
        title: 'Home',
        subtitle: '<script>alert(1)</script> Kurla West',
      },
      driverLocation: null,
      driverLabel: 'Arjun',
    });

    expect(html).toContain('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(html).toContain('https://router.project-osrm.org/route/v1/driving/');
    expect(html).toContain('CW_MAP_RECENTER');
    expect(html).toContain('cwRiderPulse');
    expect(html).not.toContain('cartocdn.com');
    expect(html).not.toContain('<script>alert(1)</script>');

    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'order-ofd-wait' });
    jest.spyOn(orderService, 'fetchOrderDetail').mockResolvedValueOnce({
      order: {
        ...activeOrder,
        id: 'order-ofd-wait',
        status: 'out_for_delivery',
        address_snapshot: {
          ...activeOrder.address_snapshot,
          latitude: 19.082,
          longitude: 72.89,
        },
      },
      history: sampleHistory,
      latestDriverLocation: null,
      deliveryAssignment: {
        id: 'assign-1',
        order_id: 'order-ofd-wait',
        driver_id: 'drv-1',
        assigned_by: 'admin-1',
        driver_name_snapshot: 'Arjun Naik',
        status: 'out_for_delivery',
        assigned_at: '2026-12-26T10:10:00.000Z',
        accepted_at: null,
        rejected_at: null,
        reached_restaurant_at: null,
        picked_up_at: null,
        out_for_delivery_at: '2026-12-26T10:14:00.000Z',
        reached_customer_at: null,
        delivered_at: null,
        failed_at: null,
        cancelled_at: null,
        rejection_reason: null,
        failure_reason: null,
        cancellation_reason: null,
        attempt_count: 1,
        estimated_distance_km: null,
        estimated_eta_minutes: null,
        otp_required: true,
        otp_expires_at: null,
        otp_verified_at: null,
        delivery_proof_note: null,
        notes: null,
        created_at: '2026-12-26T10:10:00.000Z',
        updated_at: '2026-12-26T10:14:00.000Z',
      },
    });

    const ofdView = await render(wrapScreen(<TrackingScreen />));
    await waitFor(() => expect(ofdView.getByText('Your order is on the way')).toBeTruthy());
    expect(ofdView.getByText('Arjun Naik')).toBeTruthy();
    expect(ofdView.getByText('Waiting for delivery partner GPS signal...')).toBeTruthy();
    expect(ofdView.getByText('Keep ₹528.36 ready (Cash on Delivery)')).toBeTruthy();
    expect(ofdView.getByText('Instructions: “Ring bell”')).toBeTruthy();

    await fireEvent.press(ofdView.getByLabelText('Toggle ordered items'));
    expect(ofdView.getByText('2 × Herb Grilled Paneer Bowl (Regular)')).toBeTruthy();

    await fireEvent.press(ofdView.getByLabelText('Need Help with This Order?'));
    expect(router.push).toHaveBeenCalledWith('/support');
    await ofdView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'order-past-1' });
    jest.spyOn(orderService, 'fetchOrderDetail').mockResolvedValueOnce({
      order: pastOrder,
      history: sampleHistory,
      latestDriverLocation: null,
    });

    const deliveredView = await render(wrapScreen(<TrackingScreen />));
    await waitFor(() => expect(deliveredView.getByText('Your order has been delivered')).toBeTruthy());
    expect(deliveredView.getByText('Delivered in 60 min')).toBeTruthy();
    await deliveredView.unmount();
  });
});
