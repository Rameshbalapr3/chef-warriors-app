import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CheckoutScreen from '@/app/checkout';
import * as addressService from '@/services/addressService';
import * as checkoutService from '@/services/checkoutService';
import * as orderService from '@/services/orderService';
import { useCartStore } from '@/store/cartStore';
import { useUiStore } from '@/store/uiStore';
import type { Address, Order } from '@/types/database';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-e2e-1', email: 'dev.e2e@example.com' } }),
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: {
      name: 'Chef Warriors (Dev)',
      currency: 'INR',
      tax_inclusive: false,
      cod_enabled: true,
      cod_max_order_paise: 100000,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

const devAddress: Address = {
  id: 'addr-e2e-1',
  user_id: 'user-e2e-1',
  label: 'Home',
  recipient_name: 'Aarav',
  phone: '+919876543210',
  address_line: 'Flat 101\nGreen Park',
  landmark: 'City Mall',
  locality: 'Fort',
  city: 'Mumbai',
  state: 'Maharashtra',
  postal_code: '400001',
  delivery_instructions: null,
  latitude: null,
  longitude: null,
  is_default: true,
  created_at: '',
  updated_at: '',
};

async function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('Customer E2E Checkout Flow Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
    useUiStore.setState({ selectedAddressId: 'addr-e2e-1', appliedCouponCode: null });
    jest.spyOn(addressService, 'fetchAddresses').mockResolvedValue([devAddress]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves cart on order failure, blocks COD over limit cleanly, and clears cart after confirmed COD placement', async () => {
    useCartStore.getState().addItem({
      productId: 'prod-1',
      productName: 'Dev Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Large',
      unitPricePaise: 32000,
      addons: [{ id: 'add-1', groupName: 'Extras', name: 'Garlic Dip', pricePaise: 2500 }],
      quantity: 2,
      specialInstructions: 'Less spice',
    });

    // 1. Simulate COD max cap exceeded first
    const reviewSpy = jest.spyOn(checkoutService, 'fetchCheckoutReviewPreview');
    reviewSpy.mockResolvedValue({
      valid: true,
      currency: 'INR',
      coupon: null,
      totals: {
        subtotal_paise: 69000,
        discount_paise: 0,
        delivery_fee_paise: 0,
        packaging_fee_paise: 1000,
        tax_paise: 3450,
        total_paise: 73450,
      },
      payment_options: {
        cod_enabled: false,
        cod_max_order_paise: 50000,
        online_payment_enabled: false,
      },
      source: 'supabase_preview',
      eligibility: {
        restaurantOpen: true,
        restaurantStatusLabel: 'Open now',
        deliveryEligible: true,
        deliveryEligibilityMessage: 'Delivers to 400001',
        meetsMinimumOrder: true,
        minimumOrderMessage: null,
      },
      unavailableProductNames: [],
    });

    const firstRender = await renderWithProviders(<CheckoutScreen />);
    await waitFor(() =>
      expect(firstRender.getByText(/Cash on Delivery is available up to/i)).toBeTruthy(),
    );
    await firstRender.unmount();

    // 2. Now simulate normal COD eligible flow: first fail order creation -> preserve cart -> retry -> succeed
    reviewSpy.mockResolvedValue({
      valid: true,
      currency: 'INR',
      coupon: null,
      totals: {
        subtotal_paise: 69000,
        discount_paise: 0,
        delivery_fee_paise: 0,
        packaging_fee_paise: 1000,
        tax_paise: 3450,
        total_paise: 73450,
      },
      payment_options: {
        cod_enabled: true,
        cod_max_order_paise: 200000,
        online_payment_enabled: false,
      },
      source: 'supabase_preview',
      eligibility: {
        restaurantOpen: true,
        restaurantStatusLabel: 'Open now',
        deliveryEligible: true,
        deliveryEligibilityMessage: 'Delivers to 400001',
        meetsMinimumOrder: true,
        minimumOrderMessage: null,
      },
      unavailableProductNames: [],
    });

    const createOrderSpy = jest
      .spyOn(orderService, 'createOrder')
      .mockRejectedValueOnce(new Error('Network timeout while placing order.'))
      .mockResolvedValueOnce({
        order: {
          id: 'order-e2e-99',
          order_number: 'CW-20261226-E2E99',
          user_id: 'user-e2e-1',
          idempotency_key: 'idem-e2e-99',
          status: 'placed',
          payment_method: 'cod',
          payment_status: 'cod_pending',
          address_snapshot: {},
          customer_name: 'Aarav',
          customer_phone: '+919876543210',
          notes: null,
          coupon_id: null,
          coupon_code: null,
          subtotal_paise: 69000,
          discount_paise: 0,
          delivery_fee_paise: 0,
          packaging_fee_paise: 1000,
          tax_paise: 3450,
          total_paise: 73450,
          currency: 'INR',
          cancellation_reason: null,
          rejection_reason: null,
          placed_at: '2026-12-26T12:00:00.000Z',
          accepted_at: null,
          preparing_at: null,
          ready_at: null,
          out_for_delivery_at: null,
          delivered_at: null,
          cancelled_at: null,
          created_at: '2026-12-26T12:00:00.000Z',
          updated_at: '2026-12-26T12:00:00.000Z',
        } as Order,
        deduplicated: false,
      });

    const view = await renderWithProviders(<CheckoutScreen />);
    await waitFor(() => expect(view.getByLabelText('Confirm order review')).toBeTruthy());

    await act(async () => {
      fireEvent.press(view.getByLabelText('Confirm order review'));
    });

    const placeBtn = view.getByText(/Place COD Order/i);
    await act(async () => {
      fireEvent.press(placeBtn);
    });

    // Cart must remain intact after failed order creation
    await waitFor(() =>
      expect(view.getByText('Network timeout while placing order.')).toBeTruthy(),
    );
    expect(useCartStore.getState().items).toHaveLength(1);

    // Retry succeeds -> clears cart and navigates to confirmation
    await act(async () => {
      fireEvent.press(view.getByText(/Place COD Order/i));
    });

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/order/[id]',
        params: { id: 'order-e2e-99', confirmed: '1' },
      }),
    );
    expect(createOrderSpy).toHaveBeenCalledTimes(2);
    expect(useCartStore.getState().items).toHaveLength(0);
    await view.unmount();
  });
});
