import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import React from 'react';
import { Text as MockText } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DeliveryDashboardScreen from '@/app/(delivery)/index';
import DeliveryTabsLayout from '@/app/(delivery)/_layout';
import { useAuth } from '@/features/auth/AuthContext';
import { DeliveryDetailView } from '@/features/delivery/DeliveryDetailView';
import { getNextDeliveryStaffAction } from '@/features/delivery/deliveryStatus';
import {
  shouldSendLocationPing,
  useDeliveryLocationTracker,
} from '@/features/delivery/useDeliveryLocationTracker';
import {
  fetchMyDeliveryAssignments,
  fetchMyDeliveryStaffProfile,
  performDeliveryAction,
  publishDeliveryLocationPing,
  resendDeliveryOtpForOrder,
  setDeliveryAvailability,
} from '@/services/deliveryService';
import { parseOrderNotificationTarget } from '@/services/notificationsService';

const mockReact = React;

jest.mock('expo-router', () => {
  function MockTabs({ children }: { children?: React.ReactNode }) {
    return mockReact.createElement(mockReact.Fragment, null, children);
  }
  MockTabs.displayName = 'MockTabs';
  function MockTabsScreen() {
    return null;
  }
  MockTabsScreen.displayName = 'MockTabsScreen';
  MockTabs.Screen = MockTabsScreen;
  function MockRedirect({ href }: { href: string }) {
    return mockReact.createElement(MockText, null, `REDIRECT:${href}`);
  }
  MockRedirect.displayName = 'MockRedirect';
  return {
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
    },
    Redirect: MockRedirect,
    Tabs: MockTabs,
  };
});

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: {
      name: 'Chef Warriors Kitchen',
      address_line: '100 High St',
      locality: 'Fort',
      city: 'Mumbai',
      postal_code: '400001',
      latitude: 19.076,
      longitude: 72.8777,
      support_phone: '+919900000000',
    },
  }),
}));

jest.mock('@/services/deliveryService', () => ({
  fetchMyDeliveryStaffProfile: jest.fn(),
  fetchMyDeliveryAssignments: jest.fn(),
  setDeliveryAvailability: jest.fn(),
  performDeliveryAction: jest.fn(),
  publishDeliveryLocationPing: jest.fn(),
  resendDeliveryOtpForOrder: jest.fn(),
}));

const mockUseAuth = useAuth as jest.Mock;
const mockFetchStaff = fetchMyDeliveryStaffProfile as jest.Mock;
const mockFetchAssignments = fetchMyDeliveryAssignments as jest.Mock;
const mockSetAvail = setDeliveryAvailability as jest.Mock;
const mockPerformAction = performDeliveryAction as jest.Mock;
const mockResendOtp = resendDeliveryOtpForOrder as jest.Mock;
const mockPublishPing = publishDeliveryLocationPing as jest.Mock;

function renderWithProviders(node: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>{node}</QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('Delivery Staff Mobile Mode & GPS Logic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 'drv-1', email: 'driver@cw.test' },
      profile: { id: 'drv-1', full_name: 'Vikram Rider', role: 'driver' },
      profileError: null,
      refreshProfile: jest.fn(),
      isLoading: false,
    });
  });

  it('routes delivery_detail notification payloads cleanly and blocks premature pickup', () => {
    const navTarget = parseOrderNotificationTarget({
      category: 'delivery',
      event: 'delivery_assigned',
      orderId: '11111111-1111-4111-8111-111111111111',
      targetScreen: 'delivery_detail',
    });
    expect(navTarget.pathname).toBe('/delivery/[id]');
    expect(navTarget.params?.id).toBe('11111111-1111-4111-8111-111111111111');

    const blockedPickup = getNextDeliveryStaffAction('reached_restaurant', 'preparing');
    expect(blockedPickup?.action).toBe('picked_up');
    expect(blockedPickup?.blockedReason).toContain('Ready for Pickup');

    const allowedPickup = getNextDeliveryStaffAction('reached_restaurant', 'ready_for_pickup');
    expect(allowedPickup?.blockedReason).toBeUndefined();
  });

  it('throttles GPS writes and starts/stops cleanly with offline buffering', async () => {
    const now = Date.now();
    expect(
      shouldSendLocationPing({
        lastSentCoords: { latitude: 19.076, longitude: 72.8777 },
        lastSentAtMs: now - 3000,
        nextCoords: { latitude: 19.07605, longitude: 72.87772 },
        nowMs: now,
      }),
    ).toBe(false);

    expect(
      shouldSendLocationPing({
        lastSentCoords: { latitude: 19.076, longitude: 72.8777 },
        lastSentAtMs: now - 15000,
        nextCoords: { latitude: 19.07605, longitude: 72.87772 },
        nowMs: now,
      }),
    ).toBe(true);

    const mockRemove = jest.fn();
    (Location.watchPositionAsync as jest.Mock).mockResolvedValue({ remove: mockRemove });
    mockPublishPing.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ throttled: false });

    let latestState: ReturnType<typeof useDeliveryLocationTracker> | null = null;
    function Harness({ orderId, status }: { orderId: string | null; status: string | null }) {
      latestState = useDeliveryLocationTracker({
        orderId,
        assignmentStatus: status,
        enabled: Boolean(orderId),
      });
      return null;
    }

    const { rerender } = await render(<Harness orderId="ord-gps-1" status="out_for_delivery" />);
    await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalled());
    await waitFor(() => expect(latestState?.queuedCount).toBe(1));

    // When order completes, tracker stops and removes watcher immediately
    await rerender(<Harness orderId={null} status="delivered" />);
    await act(async () => {});
    expect(mockRemove).toHaveBeenCalled();
    await AsyncStorage.clear();
  });

  it('renders DeliveryDashboardScreen and allows accepting a new assignment', async () => {
    mockFetchStaff.mockResolvedValue({
      user_id: 'drv-1',
      availability_status: 'available',
      is_active: true,
      active_order_id: null,
    });
    mockFetchAssignments.mockResolvedValue([
      {
        assignment: {
          id: 'assign-1',
          order_id: 'ord-1',
          driver_id: 'drv-1',
          status: 'assigned',
          estimated_distance_km: 2.1,
        },
        order: {
          id: 'ord-1',
          order_number: 'CW-20261229-DRV01',
          status: 'ready_for_pickup',
          payment_method: 'cod',
          payment_status: 'cod_pending',
          total_paise: 32000,
          customer_name: 'Aarav',
          address_snapshot: {
            address_line: '42 Marine Drive',
            locality: 'Fort',
            city: 'Mumbai',
            postal_code: '400001',
          },
        },
      },
    ]);
    mockSetAvail.mockResolvedValue({ user_id: 'drv-1', availability_status: 'offline' });
    mockPerformAction.mockResolvedValue({
      assignment: { id: 'assign-1', status: 'accepted' },
      order_status: 'ready_for_pickup',
    });

    await renderWithProviders(<DeliveryDashboardScreen />);

    expect(await screen.findByText('CW-20261229-DRV01')).toBeTruthy();
    await fireEvent.press(screen.getByText('Accept'));
    await waitFor(() => {
      expect(mockPerformAction).toHaveBeenCalledWith({
        action: 'accept',
        orderId: 'ord-1',
      });
    });
  });

  it('opens OTP verification modal at reached_customer stage and submits OTP', async () => {
    mockPerformAction.mockResolvedValue({
      assignment: { id: 'assign-1', status: 'delivered' },
      order_status: 'delivered',
    });

    await renderWithProviders(
      <DeliveryDetailView
        assignment={{
          id: 'assign-1',
          order_id: 'ord-1',
          driver_id: 'drv-1',
          driver_name_snapshot: 'Vikram Rider',
          assigned_by: 'admin-1',
          status: 'reached_customer',
          assigned_at: null,
          accepted_at: null,
          rejected_at: null,
          rejection_reason: null,
          reached_restaurant_at: null,
          picked_up_at: null,
          out_for_delivery_at: null,
          reached_customer_at: null,
          delivered_at: null,
          failed_at: null,
          failure_reason: null,
          cancelled_at: null,
          cancellation_reason: null,
          attempt_count: 1,
          estimated_distance_km: 1.2,
          estimated_eta_minutes: 6,
          otp_required: true,
          otp_expires_at: null,
          otp_verified_at: null,
          delivery_proof_note: null,
          notes: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }}
        order={{
          id: 'ord-1',
          order_number: 'CW-20261229-OTP1',
          user_id: 'cust-1',
          idempotency_key: 'idem-1',
          status: 'out_for_delivery',
          payment_method: 'cod',
          payment_status: 'cod_pending',
          customer_name: 'Aarav',
          customer_phone: '+919900000002',
          notes: null,
          coupon_id: null,
          coupon_code: null,
          subtotal_paise: 25000,
          discount_paise: 0,
          delivery_fee_paise: 3000,
          packaging_fee_paise: 1000,
          tax_paise: 1300,
          total_paise: 30300,
          currency: 'INR',
          cancellation_reason: null,
          rejection_reason: null,
          placed_at: new Date().toISOString(),
          accepted_at: null,
          preparing_at: null,
          ready_at: null,
          out_for_delivery_at: null,
          delivered_at: null,
          cancelled_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          address_snapshot: {
            id: 'addr-1',
            label: 'Home',
            recipient_name: 'Aarav',
            phone: '+919900000002',
            address_line: '42 Marine Drive',
            landmark: null,
            locality: 'Fort',
            city: 'Mumbai',
            state: 'Maharashtra',
            postal_code: '400001',
            delivery_instructions: 'Ring bell',
            latitude: 19.086,
            longitude: 72.8877,
          },
          order_items: [],
        }}
        statusHistory={[]}
        refreshing={false}
        onRefresh={jest.fn()}
      />,
    );

    mockResendOtp.mockResolvedValue({
      resent: true,
      message: 'New Delivery OTP sent to customer Order Tracking screen.',
    });

    await fireEvent.press(screen.getByText('Verify OTP & Mark Delivered'));
    expect(await screen.findByText('Enter Customer Delivery OTP')).toBeTruthy();

    await fireEvent.press(screen.getByText('Resend New OTP to Customer'));
    await waitFor(() => {
      expect(mockResendOtp).toHaveBeenCalledWith('ord-1');
    });
    expect(
      await screen.findByText('New Delivery OTP sent to customer Order Tracking screen.'),
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByPlaceholderText('Enter 6-digit OTP'), '482910');
    await fireEvent.press(screen.getByText('Complete Delivery'));

    await waitFor(() => {
      expect(mockPerformAction).toHaveBeenCalledWith({
        action: 'complete_with_otp',
        orderId: 'ord-1',
        reason: null,
        note: null,
        otp: '482910',
      });
    });
  });

  it('uses SwipeToConfirm slider for pickup handover when kitchen order is ready', async () => {
    mockPerformAction.mockResolvedValue({
      assignment: { id: 'assign-1', status: 'out_for_delivery' },
      order_status: 'out_for_delivery',
    });

    await renderWithProviders(
      <DeliveryDetailView
        assignment={{
          id: 'assign-1',
          order_id: 'ord-1',
          driver_id: 'drv-1',
          driver_name_snapshot: 'Vikram Rider',
          assigned_by: 'admin-1',
          status: 'accepted',
          assigned_at: null,
          accepted_at: null,
          rejected_at: null,
          rejection_reason: null,
          reached_restaurant_at: null,
          picked_up_at: null,
          out_for_delivery_at: null,
          reached_customer_at: null,
          delivered_at: null,
          failed_at: null,
          failure_reason: null,
          cancelled_at: null,
          cancellation_reason: null,
          attempt_count: 1,
          estimated_distance_km: 1.2,
          estimated_eta_minutes: 6,
          otp_required: true,
          otp_expires_at: null,
          otp_verified_at: null,
          delivery_proof_note: null,
          notes: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }}
        order={{
          id: 'ord-1',
          order_number: 'CW-20261229-SWP1',
          user_id: 'cust-1',
          idempotency_key: 'idem-1',
          status: 'ready_for_pickup',
          payment_method: 'cod',
          payment_status: 'cod_pending',
          customer_name: 'Aarav',
          customer_phone: '+919900000002',
          notes: null,
          coupon_id: null,
          coupon_code: null,
          subtotal_paise: 25000,
          discount_paise: 0,
          delivery_fee_paise: 3000,
          packaging_fee_paise: 1000,
          tax_paise: 1300,
          total_paise: 30300,
          currency: 'INR',
          cancellation_reason: null,
          rejection_reason: null,
          placed_at: new Date().toISOString(),
          accepted_at: null,
          preparing_at: null,
          ready_at: null,
          out_for_delivery_at: null,
          delivered_at: null,
          cancelled_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          address_snapshot: {
            id: 'addr-1',
            label: 'Home',
            recipient_name: 'Aarav',
            phone: '+919900000002',
            address_line: '42 Marine Drive',
            landmark: null,
            locality: 'Fort',
            city: 'Mumbai',
            state: 'Maharashtra',
            postal_code: '400001',
            delivery_instructions: null,
            latitude: 19.086,
            longitude: 72.8877,
          },
          order_items: [],
        }}
        statusHistory={[]}
        refreshing={false}
        onRefresh={jest.fn()}
      />,
    );

    const slider = screen.getByLabelText('Slide to Confirm Pickup & Start Delivery →');
    expect(slider).toBeTruthy();
    fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });

    await waitFor(() => {
      expect(mockPerformAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'reached_restaurant', orderId: 'ord-1' }),
      );
      expect(mockPerformAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'picked_up', orderId: 'ord-1' }),
      );
      expect(mockPerformAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'out_for_delivery', orderId: 'ord-1' }),
      );
    });
  });

  it('fails closed in DeliveryTabsLayout for null profile, profileError, or customer role, and hoists GPS across tabs for driver', async () => {
    mockUseAuth.mockReturnValueOnce({
      user: { id: 'u-1', email: 'u1@cw.test' },
      profile: null,
      profileError: null,
      refreshProfile: jest.fn(),
      isLoading: false,
    });
    const nullProfileView = await renderWithProviders(<DeliveryTabsLayout />);
    expect(nullProfileView.getByText('REDIRECT:/(tabs)')).toBeTruthy();

    mockUseAuth.mockReturnValueOnce({
      user: { id: 'u-1', email: 'u1@cw.test' },
      profile: null,
      profileError: 'Network error fetching profile',
      refreshProfile: jest.fn(),
      isLoading: false,
    });
    const errorProfileView = await renderWithProviders(<DeliveryTabsLayout />);
    expect(errorProfileView.getByText('Unable to verify delivery access')).toBeTruthy();

    mockUseAuth.mockReturnValueOnce({
      user: { id: 'cust-1', email: 'cust@cw.test' },
      profile: { id: 'cust-1', full_name: 'Customer', role: 'customer' },
      profileError: null,
      refreshProfile: jest.fn(),
      isLoading: false,
    });
    const customerView = await renderWithProviders(<DeliveryTabsLayout />);
    expect(customerView.getByText('REDIRECT:/(tabs)')).toBeTruthy();

    mockFetchAssignments.mockResolvedValue([
      {
        assignment: {
          id: 'assign-active',
          order_id: 'ord-1',
          driver_id: 'drv-1',
          status: 'out_for_delivery',
        },
        order: {
          id: 'ord-1',
          order_number: 'CW-20261229-DEL001',
          status: 'out_for_delivery',
        },
      },
    ]);

    mockUseAuth.mockReturnValue({
      user: { id: 'drv-1', email: 'driver@cw.test' },
      profile: { id: 'drv-1', full_name: 'Vikram Rider', role: 'driver' },
      profileError: null,
      refreshProfile: jest.fn(),
      isLoading: false,
    });

    const spyWatch = jest.spyOn(Location, 'watchPositionAsync');
    spyWatch.mockClear();

    await renderWithProviders(<DeliveryTabsLayout />);

    await waitFor(() => {
      expect(spyWatch).toHaveBeenCalledTimes(1);
    });
  });
});
