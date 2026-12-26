import {
  calculateIntegerBpsPaise,
  calculateIntegerPercentagePaise,
  computeCheckoutTotalsPaise,
  evaluateCheckoutEligibility,
  evaluateCouponPreview,
} from '@/services/checkoutService';
import type { Address, Coupon, RestaurantSettings } from '@/types/database';

const baseSettings: RestaurantSettings = {
  id: 'rest-1',
  singleton_key: true,
  name: 'Chef Warriors (Dev)',
  tagline: null,
  logo_url: null,
  banner_url: null,
  branch_name: 'Main Branch',
  address_line: '100 Sample St',
  locality: null,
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
  serviceable_postal_codes: ['400001', '400002'],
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

const validAddress: Address = {
  id: 'addr-1',
  user_id: 'user-1',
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

describe('checkoutService pure integer paise calculations', () => {
  it('computes percentage and basis-points with integer rounding', () => {
    expect(calculateIntegerPercentagePaise(24900, 15)).toBe(3735);
    expect(calculateIntegerBpsPaise(25000, 500)).toBe(1250);
  });

  it('computes complete checkout breakdown with delivery fee, packaging, and exclusive tax', () => {
    const totals = computeCheckoutTotalsPaise({
      subtotalPaise: 30000,
      discountPaise: 4500,
      settings: baseSettings,
    });

    // Discounted = 25500; packaging = 1000; taxable = 26500; 5% tax = 1325; delivery = 3000
    expect(totals).toEqual({
      subtotal_paise: 30000,
      discount_paise: 4500,
      delivery_fee_paise: 3000,
      packaging_fee_paise: 1000,
      tax_paise: 1325,
      total_paise: 30825,
    });
  });

  it('waives delivery fee at free_delivery_above_paise and sets tax to 0 when inclusive', () => {
    const totals = computeCheckoutTotalsPaise({
      subtotalPaise: 50000,
      discountPaise: 0,
      settings: { ...baseSettings, tax_inclusive: true },
    });

    expect(totals.delivery_fee_paise).toBe(0);
    expect(totals.tax_paise).toBe(0);
    expect(totals.total_paise).toBe(51000);
  });

  it('evaluates coupon rules (cap, min order, expiration)', () => {
    const now = new Date('2026-12-26T10:00:00Z');
    const coupon: Coupon = {
      id: 'c-1',
      code: 'DEVWELCOME',
      title: '15% Off',
      description: null,
      discount_type: 'percentage',
      discount_value: 15,
      max_discount_paise: 7500,
      min_order_paise: 20000,
      valid_from: '2026-12-01T00:00:00Z',
      valid_until: '2027-01-01T00:00:00Z',
      is_public: true,
      is_active: true,
    };

    expect(evaluateCouponPreview(coupon, 15000, now).valid).toBe(false);
    expect(evaluateCouponPreview(coupon, 30000, now)).toEqual({
      valid: true,
      discountPaise: 4500,
      message: 'DEVWELCOME applied',
    });
    expect(evaluateCouponPreview(coupon, 100000, now).discountPaise).toBe(7500);
    expect(
      evaluateCouponPreview(coupon, 30000, new Date('2027-02-01T00:00:00Z')).valid,
    ).toBe(false);
  });

  it('checks restaurant availability, minimum order, and serviceable postal code', () => {
    const ok = evaluateCheckoutEligibility({
      settings: baseSettings,
      address: validAddress,
      subtotalPaise: 20000,
    });
    expect(ok.restaurantOpen).toBe(true);
    expect(ok.deliveryEligible).toBe(true);
    expect(ok.meetsMinimumOrder).toBe(true);
    expect(ok.minimumOrderMessage).toBeNull();

    const blocked = evaluateCheckoutEligibility({
      settings: baseSettings,
      address: { ...validAddress, postal_code: '560001' },
      subtotalPaise: 10000,
    });
    expect(blocked.deliveryEligible).toBe(false);
    expect(blocked.meetsMinimumOrder).toBe(false);
    expect(blocked.minimumOrderMessage).toContain('minimum order of ₹150');
  });
});
