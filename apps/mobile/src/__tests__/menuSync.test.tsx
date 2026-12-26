import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

import { useMenuRealtimeSync } from '@/features/menu/hooks';
import { supabase } from '@/lib/supabase';
import { fetchActiveProducts } from '@/services/menuService';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  supabase: {
    channel: jest.fn(),
    removeChannel: jest.fn(),
    from: jest.fn(),
  },
}));

function MenuSyncHarness() {
  useMenuRealtimeSync();
  return <Text>Synced</Text>;
}

describe('Customer App Menu Synchronization', () => {
  it('subscribes to catalog Realtime updates, invalidates menu queries, and cleans up on unmount', async () => {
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
        <MenuSyncHarness />
      </QueryClientProvider>,
    );

    expect(tableListeners.products).toBeTruthy();
    expect(tableListeners.categories).toBeTruthy();
    expect(tableListeners.product_variants).toBeTruthy();
    expect(tableListeners.addons).toBeTruthy();

    tableListeners.products();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['categories'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['products'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['product-detail'] });

    await view.unmount();
    expect(supabase.removeChannel).toHaveBeenCalledWith(mockChannel);
  });

  it('filters inactive variants cleanly when loading menu products', async () => {
    const queryChain: { select: jest.Mock; eq: jest.Mock; order: jest.Mock } = {
      select: jest.fn(() => queryChain),
      eq: jest.fn(() => queryChain),
      order: jest.fn(async () => ({
        data: [
          {
            id: 'p-1',
            category_id: 'c-1',
            name: 'Bowl',
            slug: 'bowl',
            description: null,
            images: [],
            price_paise: 24900,
            offer_price_paise: null,
            dietary_label: 'veg',
            is_featured: true,
            is_available: false,
            is_active: true,
            prep_time_minutes: 15,
            sort_order: 0,
            product_variants: [
              { id: 'v-1', name: 'Active', is_active: true, sort_order: 0 },
              { id: 'v-2', name: 'Disabled', is_active: false, sort_order: 1 },
            ],
          },
        ],
        error: null,
      })),
    };

    (supabase.from as jest.Mock).mockReturnValue(queryChain);

    const products = await fetchActiveProducts();
    expect(products).toHaveLength(1);
    expect(products[0].is_available).toBe(false);
    expect(products[0].product_variants).toHaveLength(1);
    expect(products[0].product_variants?.[0]?.name).toBe('Active');
  });
});
