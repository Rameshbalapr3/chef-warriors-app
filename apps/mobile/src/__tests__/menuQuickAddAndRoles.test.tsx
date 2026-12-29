import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import ProfileScreen from '@/app/(tabs)/profile';
import MenuSearchScreen from '@/app/(tabs)/search';
import LegalDocumentScreen from '@/app/legal/[doc]';
import SupportScreen from '@/app/support';
import { ProductCard } from '@/features/menu/ProductCard';
import {
  productHasRequiredAddons,
  productRequiresCustomization,
} from '@/services/menuService';
import { useCartStore } from '@/store/cartStore';
import {
  isStaffUserRole,
  type Product,
  type Profile,
  type RestaurantSettings,
  type UserRole,
} from '@/types/database';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: jest.fn(() => ({ doc: 'privacy' })),
}));

jest.mock('@/services/addressService', () => ({
  fetchAddresses: jest.fn(async () => []),
  resolveActiveAddress: jest.fn(() => null),
  formatAddressSummary: jest.fn(() => ''),
}));

const mockSettings: RestaurantSettings = {
  id: 'set-1',
  singleton_key: true,
  name: 'Chef Warriors Kitchen',
  tagline: 'Fresh bowls',
  logo_url: null,
  banner_url: null,
  branch_name: 'Main Branch',
  address_line: '100 Main St',
  locality: 'Fort',
  city: 'Mumbai',
  state: 'Maharashtra',
  postal_code: '400001',
  country: 'IN',
  latitude: null,
  longitude: null,
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  is_open_override: true,
  accepting_orders: true,
  opening_hours: {},
  min_order_paise: 15000,
  base_delivery_fee_paise: 3000,
  free_delivery_above_paise: 49900,
  packaging_fee_paise: 1000,
  delivery_radius_km: 8,
  serviceable_postal_codes: ['400001'],
  tax_rate_bps: 500,
  tax_inclusive: false,
  cod_enabled: true,
  cod_max_order_paise: 200000,
  online_payment_enabled: false,
  support_phone: '+919876543210',
  support_whatsapp: '+919811112222',
  support_email: 'support@chefwarriors.example',
  privacy_policy_url: 'https://chefwarriors.example/privacy',
  terms_url: 'https://chefwarriors.example/terms',
  refund_policy_text: 'Full refund if rejected by kitchen.',
  created_at: '',
  updated_at: '',
};

const requiredAddonProduct: Product = {
  id: 'prod-req-addon',
  category_id: 'cat-1',
  name: 'Custom Spice Bowl',
  slug: 'custom-spice-bowl',
  description: 'Requires spice selection',
  images: [],
  price_paise: 26000,
  offer_price_paise: null,
  dietary_label: 'non_veg',
  is_featured: true,
  is_available: true,
  is_active: true,
  prep_time_minutes: 15,
  sort_order: 1,
  product_variants: [],
  product_addon_groups: [
    {
      id: 'grp-req',
      product_id: 'prod-req-addon',
      name: 'Spice Level',
      description: null,
      min_select: 1,
      max_select: 1,
      is_required: true,
      is_active: true,
      sort_order: 1,
    },
  ],
};

const optionalAddonProduct: Product = {
  id: 'prod-opt-addon',
  category_id: 'cat-1',
  name: 'Crispy Corn Bites',
  slug: 'crispy-corn-bites',
  description: 'Optional dips available',
  images: [],
  price_paise: 18000,
  offer_price_paise: null,
  dietary_label: 'veg',
  is_featured: false,
  is_available: true,
  is_active: true,
  prep_time_minutes: 10,
  sort_order: 2,
  product_variants: [],
  product_addon_groups: [
    {
      id: 'grp-opt',
      product_id: 'prod-opt-addon',
      name: 'Extra Dips',
      description: null,
      min_select: 0,
      max_select: 2,
      is_required: false,
      is_active: true,
      sort_order: 1,
    },
  ],
};

const variantProduct: Product = {
  id: 'prod-variant',
  category_id: 'cat-1',
  name: 'Signature Rice Bowl',
  slug: 'signature-rice-bowl',
  description: 'Choose portion size',
  images: [],
  price_paise: 24000,
  offer_price_paise: null,
  dietary_label: 'veg',
  is_featured: false,
  is_available: true,
  is_active: true,
  prep_time_minutes: 18,
  sort_order: 3,
  product_variants: [
    {
      id: 'var-reg',
      product_id: 'prod-variant',
      name: 'Regular',
      price_paise: 24000,
      price_delta_paise: 0,
      is_default: true,
      is_active: true,
      sort_order: 1,
    },
  ],
  product_addon_groups: [],
};

let mockAuthState: {
  user: { id: string; email: string } | null;
  profile: Profile | null;
} = {
  user: { id: 'user-1', email: 'kitchen@chefwarriors.example' },
  profile: {
    id: 'user-1',
    full_name: 'Chef Ravi',
    phone: '+919876543210',
    email: 'kitchen@chefwarriors.example',
    avatar_url: null,
    role: 'kitchen_staff',
    created_at: '',
    updated_at: '',
  },
};

jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthState.user,
    profile: mockAuthState.profile,
    profileError: null,
    isLoading: false,
    isConfigured: true,
    refreshProfile: jest.fn(),
    signOut: jest.fn(),
  }),
}));

jest.mock('@/features/menu/hooks', () => ({
  useRestaurantSettingsQuery: () => ({
    data: mockSettings,
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useCategoriesQuery: () => ({
    data: [{ id: 'cat-1', name: 'Bowls', slug: 'bowls', description: null, image_url: null, sort_order: 1, is_active: true }],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useFeaturedProductsQuery: () => ({
    data: [requiredAddonProduct],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useProductsQuery: () => ({
    data: [requiredAddonProduct, optionalAddonProduct, variantProduct],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  usePublicOffersQuery: () => ({
    data: [],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('Phase B0.1 — Quick-Add Validation, Role Typing & Legal/Support Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
  });

  it('detects required add-ons vs optional add-ons vs variants accurately', () => {
    expect(productHasRequiredAddons(requiredAddonProduct)).toBe(true);
    expect(productRequiresCustomization(requiredAddonProduct)).toBe(true);

    expect(productHasRequiredAddons(optionalAddonProduct)).toBe(false);
    expect(productRequiresCustomization(optionalAddonProduct)).toBe(false);

    expect(productHasRequiredAddons(variantProduct)).toBe(false);
    expect(productRequiresCustomization(variantProduct)).toBe(true);

    // Inactive required add-on group should not block quick-add
    expect(
      productRequiresCustomization({
        product_variants: [],
        product_addon_groups: [
          { ...requiredAddonProduct.product_addon_groups![0], is_active: false },
        ],
      }),
    ).toBe(false);
  });

  it('prevents invalid quick-add on Home & Search for required add-ons and variants while keeping optional add-on quick-add working', async () => {
    const home = await wrap(<HomeScreen />);
    await waitFor(() => expect(home.getByText('Crispy Corn Bites')).toBeTruthy());

    // Featured & list required-addon item routes to /product/[id] instead of adding invalid empty item
    const customAddButtons = home.getAllByLabelText('Add Custom Spice Bowl');
    await fireEvent.press(customAddButtons[0]);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'prod-req-addon' },
    });
    expect(useCartStore.getState().items).toHaveLength(0);

    // Variant item also routes to /product/[id]
    await fireEvent.press(home.getByLabelText('Add Signature Rice Bowl'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'prod-variant' },
    });
    expect(useCartStore.getState().items).toHaveLength(0);

    // Optional add-on product (0 variants, min_select=0) quick-adds directly to cart
    await fireEvent.press(home.getByLabelText('Add Crispy Corn Bites'));
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0].productId).toBe('prod-opt-addon');

    // Search screen follows identical quick-add guard
    jest.clearAllMocks();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
    const search = await wrap(<MenuSearchScreen />);
    await fireEvent.press(search.getByLabelText('Add Custom Spice Bowl'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'prod-req-addon' },
    });
    expect(useCartStore.getState().items).toHaveLength(0);

    // ProductCard shows Customisable label & ADD + for required add-on product
    const card = await wrap(
      <ProductCard product={requiredAddonProduct} onPress={jest.fn()} onQuickAdd={jest.fn()} />,
    );
    expect(card.getByText('ADD +')).toBeTruthy();
    expect(card.getByText('Customisable')).toBeTruthy();
  });

  it('supports kitchen_staff UserRole typing and reads Admin-saved support/legal settings cleanly', async () => {
    const staffRole: UserRole = 'kitchen_staff';
    const customerRole: UserRole = 'customer';
    expect(isStaffUserRole(staffRole)).toBe(true);
    expect(isStaffUserRole(customerRole)).toBe(false);

    const profileView = await wrap(<ProfileScreen />);
    await waitFor(() => expect(profileView.getByText('Role: kitchen_staff')).toBeTruthy());

    const supportView = await wrap(<SupportScreen />);
    expect(supportView.getByText('WhatsApp Support (+919811112222)')).toBeTruthy();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ doc: 'privacy' });
    const privacyView = await wrap(<LegalDocumentScreen />);
    expect(privacyView.getByText(/https:\/\/chefwarriors\.example\/privacy/)).toBeTruthy();
    expect(privacyView.getByText('Open Privacy Policy')).toBeTruthy();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ doc: 'terms' });
    const termsView = await wrap(<LegalDocumentScreen />);
    expect(termsView.getByText('Full refund if rejected by kitchen.')).toBeTruthy();
    expect(termsView.getByText(/https:\/\/chefwarriors\.example\/terms/)).toBeTruthy();
    expect(termsView.getByText('Open Terms & Conditions')).toBeTruthy();
  });
});
