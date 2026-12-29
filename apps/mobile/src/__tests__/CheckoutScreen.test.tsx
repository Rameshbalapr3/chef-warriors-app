import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CheckoutScreen from '@/app/checkout';
import * as addressService from '@/services/addressService';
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
  useAuth: () => ({ user: { id: 'user-1', email: 'dev.customer@example.com' } }),
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: {
      name: 'Chef Warriors (Dev)',
      currency: 'INR',
      tax_inclusive: false,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

const mockAddresses: Address[] = [
  {
    id: 'addr-1',
    user_id: 'user-1',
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
  },
];

const mockCreatedOrder: Order = {
  id: 'order-123',
  order_number: 'CW-20261226-ABC123',
  user_id: 'user-1',
  idempotency_key: 'idem-test-123',
  status: 'placed',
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
    delivery_instructions: null,
    latitude: null,
    longitude: null,
  },
  customer_name: 'Aarav',
  customer_phone: '+919876543210',
  notes: null,
  coupon_id: null,
  coupon_code: null,
  subtotal_paise: 54800,
  discount_paise: 0,
  delivery_fee_paise: 0,
  packaging_fee_paise: 1000,
  tax_paise: 2790,
  total_paise: 58590,
  currency: 'INR',
  cancellation_reason: null,
  rejection_reason: null,
  placed_at: '2026-12-26T10:00:00.000Z',
  accepted_at: null,
  preparing_at: null,
  ready_at: null,
  out_for_delivery_at: null,
  delivered_at: null,
  cancelled_at: null,
  created_at: '2026-12-26T10:00:00.000Z',
  updated_at: '2026-12-26T10:00:00.000Z',
};

function renderCheckout() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>
        <CheckoutScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('CheckoutScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
    useUiStore.setState({ selectedAddressId: 'addr-1', appliedCouponCode: null });

    useCartStore.getState().addItem({
      productId: 'prod-1',
      productName: 'Herb Grilled Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [{ id: 'addon-1', groupName: 'Toppings', name: 'Garlic Dip', pricePaise: 2500 }],
      quantity: 2,
      specialInstructions: 'Less spicy',
    });

    jest.spyOn(addressService, 'fetchAddresses').mockResolvedValue(mockAddresses);
    jest.spyOn(orderService, 'validateCheckout').mockResolvedValue({
      valid: true,
      currency: 'INR',
      coupon: null,
      totals: {
        subtotal_paise: 54800,
        discount_paise: 0,
        delivery_fee_paise: 0,
        packaging_fee_paise: 1000,
        tax_paise: 2790,
        total_paise: 58590,
      },
      payment_options: {
        cod_enabled: true,
        cod_max_order_paise: 200000,
        online_payment_enabled: true,
      },
      restaurant: {
        name: 'Chef Warriors (Dev)',
        tax_inclusive: false,
        delivery_enabled: true,
        estimated_prep_minutes: 20,
        estimated_delivery_minutes: 35,
        delivery_zone_name: 'Fort Core',
      },
    });
  });

  it('displays items, address, price breakdown, navigation links, and requires review confirmation before placing COD order', async () => {
    const view = await renderCheckout();

    await waitFor(() => expect(view.getByText('Final Payable Amount')).toBeTruthy(), {
      timeout: 4000,
    });

    expect(view.getByText('2 × Herb Grilled Paneer Bowl')).toBeTruthy();
    expect(view.getByText('Variant: Regular')).toBeTruthy();
    expect(view.getByText('Add-ons: Garlic Dip')).toBeTruthy();
    expect(view.getByText('Delivery available to Fort Core (PIN 400001).')).toBeTruthy();
    expect(view.getByText('FREE')).toBeTruthy();
    expect(view.getByText('₹585.90')).toBeTruthy();

    // Place Order button stays disabled until review checkbox is ticked
    const placeOrderBtn = view.getByLabelText('Place COD Order • ₹585.90');
    expect(placeOrderBtn.props.accessibilityState.disabled).toBe(true);

    // Edit Cart navigation
    await fireEvent.press(view.getByLabelText('Edit Cart'));
    expect(router.push).toHaveBeenCalledWith('/cart');

    // Change Address navigation
    await fireEvent.press(view.getByLabelText('Change delivery address'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/address',
      params: { selectMode: '1' },
    });

    // Apply and remove coupon
    await fireEvent.changeText(view.getByPlaceholderText('Enter promo code'), 'devwelcome');
    await fireEvent.press(view.getByLabelText('Apply'));
    await waitFor(() => expect(useUiStore.getState().appliedCouponCode).toBe('DEVWELCOME'));

    await fireEvent.press(view.getByLabelText('Remove coupon'));
    await waitFor(() => expect(useUiStore.getState().appliedCouponCode).toBeNull());
  });

  it('validates private promo codes via validate-checkout Edge Function and handles invalid coupon errors cleanly', async () => {
    const validateSpy = jest.spyOn(orderService, 'validateCheckout').mockImplementation(
      async ({ couponCode }) => {
        if (couponCode === 'VIPPRIVATE20') {
          return {
            valid: true,
            currency: 'INR',
            coupon: {
              id: 'c-priv',
              code: 'VIPPRIVATE20',
              title: 'VIP Private 20% Off',
              message: 'VIPPRIVATE20 applied',
            },
            totals: {
              subtotal_paise: 54800,
              discount_paise: 10960,
              delivery_fee_paise: 3000,
              packaging_fee_paise: 1000,
              tax_paise: 2242,
              total_paise: 50082,
            },
            payment_options: {
              cod_enabled: true,
              cod_max_order_paise: 200000,
              online_payment_enabled: false,
            },
            restaurant: {
              name: 'Chef Warriors (Dev)',
              tax_inclusive: false,
              delivery_enabled: true,
              estimated_prep_minutes: 20,
              estimated_delivery_minutes: 35,
              delivery_zone_name: 'Fort Core',
            },
          };
        }
        if (couponCode === 'BADCODE') {
          throw new orderService.CheckoutFunctionError(
            'INVALID_COUPON',
            'Invalid promo code.',
            400,
            false,
          );
        }
        return {
          valid: true,
          currency: 'INR',
          coupon: null,
          totals: {
            subtotal_paise: 54800,
            discount_paise: 0,
            delivery_fee_paise: 0,
            packaging_fee_paise: 1000,
            tax_paise: 2790,
            total_paise: 58590,
          },
          payment_options: {
            cod_enabled: true,
            cod_max_order_paise: 200000,
            online_payment_enabled: false,
          },
        };
      },
    );

    const view = await renderCheckout();
    await waitFor(() => expect(view.getByText('₹585.90')).toBeTruthy());

    await fireEvent.changeText(view.getByPlaceholderText('Enter promo code'), 'vipprivate20');
    await fireEvent.press(view.getByLabelText('Apply'));

    await waitFor(() => expect(view.getByText('VIPPRIVATE20 applied')).toBeTruthy());
    expect(view.getByText('-₹109.60')).toBeTruthy();
    expect(view.getByText('₹500.82')).toBeTruthy();
    expect(validateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ couponCode: 'VIPPRIVATE20' }),
    );

    // Invalid promo code surfaces server error cleanly and disables placing order
    await fireEvent.changeText(view.getByPlaceholderText('Enter promo code'), 'badcode');
    await fireEvent.press(view.getByLabelText('Update'));

    await waitFor(() => expect(view.getByText('Invalid promo code.')).toBeTruthy());
    await fireEvent.press(view.getByLabelText('Confirm order review'));
    expect(view.getByLabelText('Place COD Order').props.accessibilityState.disabled).toBe(true);

    // Removing invalid coupon restores valid breakdown
    await fireEvent.press(view.getByLabelText('Remove coupon'));
    await waitFor(() => expect(view.getByText('₹585.90')).toBeTruthy());
  });

  it('handles validation network failures with Retry and keeps cart intact', async () => {
    const validateSpy = jest
      .spyOn(orderService, 'validateCheckout')
      .mockRejectedValueOnce(
        new orderService.CheckoutFunctionError(
          'NETWORK_ERROR',
          'Unable to reach server for checkout validation. Check your connection and try again.',
          0,
          true,
        ),
      )
      .mockResolvedValueOnce({
        valid: true,
        currency: 'INR',
        coupon: null,
        totals: {
          subtotal_paise: 54800,
          discount_paise: 0,
          delivery_fee_paise: 0,
          packaging_fee_paise: 1000,
          tax_paise: 2790,
          total_paise: 58590,
        },
        payment_options: {
          cod_enabled: true,
          cod_max_order_paise: 200000,
          online_payment_enabled: false,
        },
      });

    const view = await renderCheckout();
    await waitFor(() =>
      expect(
        view.getByText(
          'Unable to reach server for checkout validation. Check your connection and try again.',
        ),
      ).toBeTruthy(),
    );
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(view.getByLabelText('Place COD Order').props.accessibilityState.disabled).toBe(true);

    await fireEvent.press(view.getByLabelText('Retry Validation'));
    await waitFor(() => expect(view.getByText('₹585.90')).toBeTruthy());
    expect(validateSpy).toHaveBeenCalledTimes(2);
  });

  it('places COD order, clears cart only on success, and navigates to Order Confirmation', async () => {
    const createOrderSpy = jest.spyOn(orderService, 'createOrder').mockResolvedValue({
      order: mockCreatedOrder,
      deduplicated: false,
    });

    const view = await renderCheckout();
    await waitFor(() => expect(view.getByText('Final Payable Amount')).toBeTruthy());

    await fireEvent.press(view.getByLabelText('Confirm order review'));
    const placeOrderBtn = view.getByLabelText('Place COD Order • ₹585.90');
    expect(placeOrderBtn.props.accessibilityState.disabled).toBe(false);

    await fireEvent.press(placeOrderBtn);

    await waitFor(() => {
      expect(createOrderSpy).toHaveBeenCalledTimes(1);
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/order/[id]',
        params: { id: 'order-123', confirmed: '1' },
      });
    });

    expect(createOrderSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        addressId: 'addr-1',
        paymentMethod: 'cod',
        idempotencyKey: expect.any(String),
      }),
    );
    expect(createOrderSpy.mock.calls[0]?.[0]?.idempotencyKey.length).toBeGreaterThanOrEqual(8);
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useUiStore.getState().appliedCouponCode).toBeNull();
  });

  it('preserves cart items and shows error message when order creation fails', async () => {
    jest
      .spyOn(orderService, 'createOrder')
      .mockRejectedValue(new Error('Garlic Dip is currently unavailable.'));

    const view = await renderCheckout();
    await waitFor(() => expect(view.getByText('Final Payable Amount')).toBeTruthy());

    await fireEvent.press(view.getByLabelText('Confirm order review'));
    await fireEvent.press(view.getByLabelText('Place COD Order • ₹585.90'));

    await waitFor(() =>
      expect(view.getByText('Garlic Dip is currently unavailable.')).toBeTruthy(),
    );

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('prevents duplicate order submissions when tapped rapidly while pending', async () => {
    let resolveOrder!: (value: { order: Order; deduplicated: boolean }) => void;
    const pendingPromise = new Promise<{ order: Order; deduplicated: boolean }>((resolve) => {
      resolveOrder = resolve;
    });
    const createOrderSpy = jest.spyOn(orderService, 'createOrder').mockReturnValue(pendingPromise);

    const view = await renderCheckout();
    await waitFor(() => expect(view.getByText('Final Payable Amount')).toBeTruthy());

    await fireEvent.press(view.getByLabelText('Confirm order review'));
    const pressPromise = fireEvent.press(view.getByLabelText('Place COD Order • ₹585.90'));

    await waitFor(() => {
      const btn = view.getByLabelText('Place COD Order • ₹585.90');
      expect(btn.props.accessibilityState.busy).toBe(true);
      expect(btn.props.accessibilityState.disabled).toBe(true);
    });

    await fireEvent.press(view.getByLabelText('Place COD Order • ₹585.90'));
    await fireEvent.press(view.getByLabelText('Place COD Order • ₹585.90'));

    expect(createOrderSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveOrder({ order: mockCreatedOrder, deduplicated: false });
      await pressPromise;
    });

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(0);
    });
  });
});
