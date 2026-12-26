import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CartScreen from '@/app/cart';
import { useCartStore } from '@/store/cartStore';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: { currency: 'INR' },
    isError: false,
    refetch: jest.fn(),
  }),
}));

function renderCartScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>
        <CartScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('CartScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
  });

  it('renders loading state before hydration completes', async () => {
    useCartStore.setState({ hasHydrated: false });
    const view = await renderCartScreen();
    expect(view.getByText('Loading your cart...')).toBeTruthy();
  });

  it('renders hydration error state', async () => {
    useCartStore.setState({ hasHydrated: true, hydrationError: 'Storage failed' });
    const view = await renderCartScreen();
    expect(view.getByText('Could not restore cart')).toBeTruthy();
    expect(view.getByText('Storage failed')).toBeTruthy();
  });

  it('renders empty state and continues shopping', async () => {
    const view = await renderCartScreen();
    expect(view.getByText('Your cart is empty')).toBeTruthy();
    await fireEvent.press(view.getByText('Continue Shopping'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
  });

  it('renders cart items, updates quantity, edits customizations, and navigates to checkout', async () => {
    useCartStore.getState().addItem({
      productId: 'prod-1',
      productName: 'Herb Grilled Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [{ id: 'addon-1', groupName: 'Toppings', name: 'Garlic Dip', pricePaise: 2500 }],
      quantity: 1,
      specialInstructions: 'Less spicy',
    });

    const view = await renderCartScreen();
    expect(view.getByText('1 item in cart')).toBeTruthy();
    expect(view.getByText('Herb Grilled Paneer Bowl')).toBeTruthy();
    expect(view.getByText('Variant: Regular')).toBeTruthy();
    expect(view.getByText('Add-ons: Garlic Dip')).toBeTruthy();
    expect(view.getByText('Proceed to Checkout • ₹274')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Increase Herb Grilled Paneer Bowl quantity'));
    expect(view.getByText('2 items in cart')).toBeTruthy();
    expect(view.getByText('Proceed to Checkout • ₹548')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Edit Herb Grilled Paneer Bowl customizations'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'prod-1', editKey: useCartStore.getState().items[0].key },
    });

    await fireEvent.press(view.getByText('Proceed to Checkout • ₹548'));
    expect(router.push).toHaveBeenCalledWith('/checkout');

    await fireEvent.press(view.getByText('Continue Shopping'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
  });
});
