import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

import { useMenuRealtimeSync } from '@/features/menu/hooks';
import { supabase } from '@/lib/supabase';
import {
  computeCheckoutTotalsPaise,
  evaluateCheckoutEligibility,
} from '@/services/checkoutService';
import { getRestaurantOpenStatus, getTodayHoursSummary } from '@/services/menuService';
import type { Address, RestaurantSettings } from '@/types/database';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import { handleCreateOrderRequest } from '../../../../supabase/functions/create-order/handler.ts';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  supabase: {
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ADDR_ID = '22222222-2222-4222-8222-222222222222';
const PROD_ID = '33333333-3333-4333-8333-333333333333';

const sampleSettings: RestaurantSettings = {
  id: 'set-1',
  singleton_key: true,
  name: 'Chef Warriors (Dev)',
  tagline: 'Development Kitchen',
  logo_url: 'https://example.supabase.co/storage/v1/object/public/menu-images/brand/logo.png',
  banner_url: null,
  branch_name: 'Main Branch',
  address_line: '100 Sample St',
  locality: 'Fort',
  city: 'Mumbai',
  state: 'Maharashtra',
  postal_code: '400001',
  country: 'IN',
  latitude: 18.93,
  longitude: 72.82,
  gst_number: '27ABCDE1234F1Z5',
  is_active: true,
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  is_open_override: null,
  accepting_orders: true,
  opening_hours: {
    mon: { open: '11:00', close: '23:00', closed: false },
    tue: { open: '11:00', close: '23:00', closed: false },
    wed: { open: '11:00', close: '23:00', closed: false },
    thu: { open: '11:00', close: '23:00', closed: false },
    fri: { open: '11:00', close: '23:00', closed: false },
    sat: { open: '11:00', close: '23:00', closed: false },
    sun: { open: '00:00', close: '00:00', closed: true },
  },
  holiday_closures: [{ date: '2026-12-25', label: 'Holiday Closure', closed: true }],
  delivery_enabled: true,
  min_order_paise: 15000,
  base_delivery_fee_paise: 3000,
  free_delivery_above_paise: 50000,
  packaging_fee_paise: 1000,
  delivery_radius_km: 8,
  estimated_prep_minutes: 20,
  estimated_delivery_minutes: 35,
  serviceable_postal_codes: ['400001'],
  delivery_zones: [
    { id: 'z1', name: 'Fort Core', postal_codes: ['400001'], fee_paise: 2500, is_active: true },
  ],
  tax_rate_bps: 500,
  tax_inclusive: false,
  cod_enabled: true,
  cod_max_order_paise: 200000,
  online_payment_enabled: false,
  support_phone: null,
  support_whatsapp: null,
  support_email: null,
  privacy_policy_url: null,
  terms_url: null,
  refund_policy_text: null,
  created_at: '',
  updated_at: '',
};

const sampleAddress: Address = {
  id: ADDR_ID,
  user_id: USER_ID,
  label: 'Home',
  recipient_name: 'Aarav',
  phone: '+919876543210',
  address_line: 'Flat 101',
  landmark: null,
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

function createOrderDb(overrides: Partial<RestaurantSettings>, pin = '400001'): ServiceDbClient {
  const settingsRow = { ...sampleSettings, ...overrides };
  const tables: Record<string, Record<string, unknown>[]> = {
    orders: [],
    restaurant_settings: [settingsRow],
    products: [
      {
        id: PROD_ID,
        name: 'Paneer Bowl',
        price_paise: 25000,
        offer_price_paise: null,
        dietary_label: 'veg',
        is_available: true,
        is_active: true,
        categories: { id: 'cat-1', is_active: true },
        product_variants: [],
        product_addon_groups: [],
      },
    ],
    addresses: [{ ...sampleAddress, postal_code: pin }],
  };

  return {
    from(tableName: string) {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const rows = tables[tableName] ?? [];
      const execute = () => ({ data: rows.filter((r) => filters.every((f) => f(r))), error: null });
      const builder = {
        select() {
          return builder;
        },
        eq(c: string, v: unknown) {
          filters.push((r) => r[c] === v);
          return builder;
        },
        in(c: string, vs: unknown[]) {
          filters.push((r) => vs.includes(r[c]));
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          return { data: res.data[0] ?? null, error: null };
        },
        async single() {
          const res = execute();
          return { data: res.data[0] ?? null, error: res.data[0] ? null : { code: 'PGRST116' } };
        },
        then<TResult1 = unknown>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        ) {
          return Promise.resolve(execute()).then(onfulfilled);
        },
      };
      return builder;
    },
  };
}

function SyncHarness() {
  useMenuRealtimeSync();
  return <Text>Synced</Text>;
}

describe('Customer App Settings Sync, Delivery Zones & Checkout Server Rules', () => {
  it('syncs restaurant_settings updates over Realtime cleanly', async () => {
    const tableListeners: Record<string, () => void> = {};
    const mockChannel: { on: jest.Mock; subscribe: jest.Mock } = {
      on: jest.fn((_ev: string, filter: { table: string }, cb: () => void) => {
        tableListeners[filter.table] = cb;
        return mockChannel;
      }),
      subscribe: jest.fn(() => mockChannel),
    };
    (supabase.channel as jest.Mock).mockReturnValue(mockChannel);
    (supabase.removeChannel as jest.Mock).mockResolvedValue('ok');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');

    const view = await render(
      <QueryClientProvider client={qc}>
        <SyncHarness />
      </QueryClientProvider>,
    );

    expect(tableListeners.restaurant_settings).toBeTruthy();
    tableListeners.restaurant_settings();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['restaurant-settings'] });

    await view.unmount();
  });

  it('evaluates opening hours, holiday closures, delivery zones, min order, COD, and zone fees in checkoutService', () => {
    expect(
      getTodayHoursSummary(sampleSettings, new Date('2026-12-25T12:00:00+05:30')),
    ).toBe('Closed today (Holiday Closure)');
    expect(
      getRestaurantOpenStatus(sampleSettings, new Date('2026-12-27T12:00:00+05:30')),
    ).toEqual({ isOpen: false, label: 'Closed today' });

    const outOfZone = evaluateCheckoutEligibility({
      settings: sampleSettings,
      address: { ...sampleAddress, postal_code: '400099' },
      subtotalPaise: 25000,
    });
    expect(outOfZone.deliveryEligible).toBe(false);
    expect(outOfZone.deliveryEligibilityMessage).toContain('400099');

    const pausedDelivery = evaluateCheckoutEligibility({
      settings: { ...sampleSettings, delivery_enabled: false },
      address: sampleAddress,
      subtotalPaise: 25000,
    });
    expect(pausedDelivery.deliveryEligible).toBe(false);

    const belowMin = evaluateCheckoutEligibility({
      settings: sampleSettings,
      address: sampleAddress,
      subtotalPaise: 10000,
    });
    expect(belowMin.meetsMinimumOrder).toBe(false);

    const totals = computeCheckoutTotalsPaise({
      subtotalPaise: 25000,
      discountPaise: 0,
      deliveryFeeOverridePaise: 2500,
      settings: sampleSettings,
    });
    expect(totals.delivery_fee_paise).toBe(2500);
    expect(totals.packaging_fee_paise).toBe(1000);
    expect(totals.tax_paise).toBe(1300); // 5% of (25000 + 1000)
    expect(totals.total_paise).toBe(29800);
  });

  it('rejects server order creation when restaurant is closed, delivery disabled, PIN outside zones, or COD disabled', async () => {
    const makeReq = () =>
      new Request('https://example.supabase.co/functions/v1/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: 'idem-settings-test-1',
          address_id: ADDR_ID,
          payment_method: 'cod',
          items: [{ product_id: PROD_ID, quantity: 1 }],
        }),
      });

    const callServer = (db: ServiceDbClient) =>
      handleCreateOrderRequest(makeReq(), {
        requireAuthenticatedUser: async () => ({ user: { id: USER_ID } }),
        createServiceClient: () => db,
        isAuthError: () => false,
      });

    // Restaurant closed override
    const closedRes = await callServer(createOrderDb({ is_open_override: false }));
    expect(closedRes.status).toBe(400);
    expect((await closedRes.json()).error.code).toBe('RESTAURANT_CLOSED');

    // Delivery disabled
    const noDelivRes = await callServer(
      createOrderDb({ is_open_override: true, delivery_enabled: false }),
    );
    expect(noDelivRes.status).toBe(400);
    expect((await noDelivRes.json()).error.code).toBe('DELIVERY_DISABLED');

    // PIN outside delivery zone
    const outPinRes = await callServer(createOrderDb({ is_open_override: true }, '400099'));
    expect(outPinRes.status).toBe(400);
    expect((await outPinRes.json()).error.code).toBe('OUT_OF_DELIVERY_AREA');

    // COD disabled
    const noCodRes = await callServer(
      createOrderDb({ is_open_override: true, cod_enabled: false }),
    );
    expect(noCodRes.status).toBe(400);
    expect((await noCodRes.json()).error.code).toBe('COD_DISABLED');
  });
});
