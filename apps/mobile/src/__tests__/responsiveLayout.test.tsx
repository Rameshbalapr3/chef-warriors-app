import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import React from 'react';
import * as RN from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SignInScreen from '@/app/(auth)/sign-in';
import HomeScreen from '@/app/(tabs)/index';
import MenuSearchScreen from '@/app/(tabs)/search';
import AddressFormScreen from '@/app/address/form';
import ProductDetailScreen from '@/app/product/[id]';
import { useCartStore } from '@/store/cartStore';

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text: RNText } = require('react-native');
  return {
    Link: ({ children }: { children: React.ReactNode }) => React.createElement(RNText, null, children),
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      canGoBack: jest.fn(() => true),
    },
    useLocalSearchParams: () => ({ id: 'prod-long-1' }),
  };
});

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'dev@example.com' },
    profile: { full_name: 'Dev Customer', phone: '+919876543210', role: 'customer' },
    isConfigured: true,
    isLoading: false,
  }),
}));

const longProduct = {
  id: 'prod-long-1',
  category_id: 'cat-1',
  name: 'Extra Long Artisanal Charcoal Herb Grilled Paneer & Roasted Bell Pepper Quinoa Power Bowl',
  slug: 'long-paneer-bowl',
  description:
    'A very long detailed description describing freshly marinated cottage cheese, heirloom herbs, roasted garlic drizzle, and warm grain pilaf.',
  images: [],
  price_paise: 34900,
  offer_price_paise: 29900,
  dietary_label: 'veg' as const,
  is_featured: true,
  is_available: true,
  is_active: true,
  prep_time_minutes: 25,
  sort_order: 0,
  product_variants: [
    {
      id: 'var-1',
      product_id: 'prod-long-1',
      name: 'Regular Bowl (450g)',
      price_paise: 29900,
      price_delta_paise: 0,
      is_default: true,
      is_active: true,
      sort_order: 0,
    },
  ],
  product_addon_groups: [],
};

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: {
      name: 'Chef Warriors',
      branch_name: 'Main Kitchen',
      city: 'Mumbai',
      currency: 'INR',
      min_order_paise: 15000,
      base_delivery_fee_paise: 3000,
      free_delivery_above_paise: 49900,
      delivery_enabled: true,
      estimated_prep_minutes: 20,
      estimated_delivery_minutes: 35,
      opening_hours: {},
    },
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useCategoriesQuery: () => ({
    data: [{ id: 'cat-1', name: 'Signature Power Bowls', slug: 'bowls', image_url: null, sort_order: 1, is_active: true }],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useFeaturedProductsQuery: () => ({
    data: [longProduct],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useProductsQuery: () => ({
    data: [longProduct, { ...longProduct, id: 'prod-long-2', name: 'Crispy Corn Pepper Bowl' }],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useProductDetailQuery: () => ({
    data: longProduct,
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
  usePublicOffersQuery: () => ({
    data: [
      {
        id: 'off-1',
        code: 'DEVWELCOME',
        title: 'Flat 15% Off First Order',
        min_order_paise: 20000,
      },
    ],
    isLoading: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));

jest.mock('@/services/addressService', () => ({
  fetchAddresses: jest.fn(async () => [
    {
      id: 'addr-1',
      user_id: 'user-1',
      label: 'Home',
      recipient_name: 'Aarav',
      phone: '+919876543210',
      address_line: 'Tower 4, Penthouse 1902, Emerald Bay Residences',
      locality: 'Worli Sea Face Long Locality Name',
      city: 'Mumbai',
      state: 'Maharashtra',
      postal_code: '400018',
      is_default: true,
    },
  ]),
  fetchAddressById: jest.fn(async () => null),
  splitAddressLines: jest.fn((line: string) => ({ addressLine1: line, addressLine2: '' })),
  toAddressLabelOption: jest.fn(() => 'Home'),
  resolveActiveAddress: jest.fn((list) => list[0] ?? null),
  formatAddressSummary: jest.fn(() => 'Tower 4, Worli Sea Face, Mumbai 400018'),
}));

function wrapViewport(ui: React.ReactElement, width: number, height: number) {
  jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({
    width,
    height,
    scale: 2,
    fontScale: 1,
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width, height },
        insets: { top: 24, left: 0, right: 0, bottom: 16 },
      }}>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('Mobile Responsive Breakpoints (320px to Tablet & Landscape)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    [320, 568],
    [360, 800],
    [375, 812],
    [390, 844],
    [412, 915],
    [430, 932],
    [768, 1024],
    [844, 390],
  ])('renders HomeScreen and MenuSearchScreen cleanly at %ix%i', async (w, h) => {
    const home = await wrapViewport(<HomeScreen />, w, h);
    await waitFor(() => expect(home.getByText('Chef Warriors')).toBeTruthy());
    expect(home.getAllByText(longProduct.name).length).toBeGreaterThanOrEqual(1);
    await home.unmount();

    const search = await wrapViewport(<MenuSearchScreen />, w, h);
    await waitFor(() => expect(search.getByText('Full Menu')).toBeTruthy());
    await search.unmount();
  });

  it('adapts ProductDetailScreen, SignInScreen, and AddressFormScreen on compact 320px and landscape viewports', async () => {
    const detail320 = await wrapViewport(<ProductDetailScreen />, 320, 568);
    await waitFor(() => expect(detail320.getByText('Add to Cart • ₹299')).toBeTruthy());
    await detail320.unmount();

    const signIn320 = await wrapViewport(<SignInScreen />, 320, 568);
    expect(signIn320.getByText('Welcome back!')).toBeTruthy();
    expect(signIn320.getByLabelText('Continue with Phone Number')).toBeTruthy();
    await signIn320.unmount();

    const addr320 = await wrapViewport(<AddressFormScreen />, 320, 568);
    await waitFor(() => expect(addr320.getByText('Location Details')).toBeTruthy());
    await addr320.unmount();

    const detailLand = await wrapViewport(<ProductDetailScreen />, 844, 390);
    await waitFor(() => expect(detailLand.getByText('Choose Size / Variant')).toBeTruthy());
    await detailLand.unmount();
  });
});
