import { getRestaurantOpenStatus } from '@/services/menuService';
import type { RestaurantSettings } from '@/types/database';

describe('getRestaurantOpenStatus', () => {
  const baseSettings: RestaurantSettings = {
    id: '1',
    singleton_key: true,
    name: 'Chef Warriors (Dev)',
    tagline: null,
    logo_url: null,
    banner_url: null,
    branch_name: 'Main Branch',
    address_line: '100 Sample Street',
    locality: null,
    city: 'Mumbai',
    state: 'Maharashtra',
    postal_code: '400001',
    country: 'IN',
    latitude: null,
    longitude: null,
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    is_open_override: null,
    accepting_orders: true,
    opening_hours: {},
    min_order_paise: 15000,
    base_delivery_fee_paise: 3000,
    free_delivery_above_paise: 49900,
    packaging_fee_paise: 1000,
    delivery_radius_km: 5,
    serviceable_postal_codes: ['400001'],
    tax_rate_bps: 500,
    tax_inclusive: false,
    cod_enabled: true,
    cod_max_order_paise: 200000,
    online_payment_enabled: true,
    support_phone: null,
    support_whatsapp: null,
    support_email: null,
    privacy_policy_url: null,
    terms_url: null,
    refund_policy_text: null,
    created_at: '',
    updated_at: '',
  };

  it('reports closed when accepting_orders is false', () => {
    const res = getRestaurantOpenStatus({ ...baseSettings, accepting_orders: false });
    expect(res.isOpen).toBe(false);
  });

  it('respects explicit is_open_override true and false', () => {
    expect(getRestaurantOpenStatus({ ...baseSettings, is_open_override: true })).toEqual({
      isOpen: true,
      label: 'Open now',
    });
    expect(getRestaurantOpenStatus({ ...baseSettings, is_open_override: false })).toEqual({
      isOpen: false,
      label: 'Closed right now',
    });
  });
});
