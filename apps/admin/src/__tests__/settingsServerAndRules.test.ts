/**
 * @jest-environment node
 */

import {
  isValidGstNumber,
  isValidPostalCode,
  validateRestaurantSettingsUpdate,
} from '@/lib/settingsValidation';
import type { AdminServerDeps } from '@/server/catalogHandlers';
import {
  handleGetRestaurantSettings,
  handleUpdateRestaurantSettings,
} from '@/server/settingsHandlers';
import {
  calculateOrderTotalsPaise,
  isRestaurantCurrentlyOpen,
  resolveDeliveryZoneEligibility,
  type RestaurantSettingsRow,
} from '../../../../supabase/functions/_shared/pricing.ts';

const baseSettings: Record<string, unknown> = {
  id: 'set-1',
  singleton_key: true,
  name: 'Chef Warriors (Dev)',
  tagline: 'Sample Kitchen',
  logo_url: null,
  branch_name: 'Main Branch',
  address_line: '100 Sample High Street',
  city: 'Sample City',
  state: 'Sample State',
  postal_code: '400001',
  gst_number: '27ABCDE1234F1Z5',
  is_active: true,
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  accepting_orders: true,
  is_open_override: null,
  opening_hours: {
    mon: { open: '11:00', close: '23:00', closed: false },
    tue: { open: '11:00', close: '23:00', closed: false },
    wed: { open: '11:00', close: '23:00', closed: false },
    thu: { open: '11:00', close: '23:00', closed: false },
    fri: { open: '11:00', close: '23:00', closed: false },
    sat: { open: '11:00', close: '23:00', closed: false },
    sun: { open: '00:00', close: '00:00', closed: true },
  },
  holiday_closures: [{ date: '2026-12-25', label: 'Christmas Holiday', closed: true }],
  delivery_enabled: true,
  min_order_paise: 15000,
  base_delivery_fee_paise: 3000,
  free_delivery_above_paise: 50000,
  packaging_fee_paise: 1000,
  delivery_radius_km: 8,
  estimated_prep_minutes: 20,
  estimated_delivery_minutes: 35,
  serviceable_postal_codes: ['400001', '400002'],
  delivery_zones: [
    { id: 'z1', name: 'Fort Core', postal_codes: ['400001'], fee_paise: 2500, is_active: true },
    { id: 'z2', name: 'Disabled Zone', postal_codes: ['400099'], fee_paise: 5000, is_active: false },
  ],
  tax_rate_bps: 500,
  tax_inclusive: false,
  cod_enabled: true,
  cod_max_order_paise: 200000,
  online_payment_enabled: false,
};

function createSettingsMockDb() {
  let row = { ...baseSettings };
  return {
    getRow: () => row,
    client: {
      from() {
        let nextUpdate: Record<string, unknown> | null = null;
        const builder = {
          select() {
            return builder;
          },
          update(data: Record<string, unknown>) {
            nextUpdate = data;
            return builder;
          },
          eq() {
            return builder;
          },
          async maybeSingle() {
            return { data: { ...row }, error: null };
          },
          async single() {
            if (nextUpdate) {
              row = { ...row, ...nextUpdate };
            }
            return { data: { ...row }, error: null };
          },
        };
        return builder;
      },
    },
  };
}

describe('Restaurant Settings, Opening Hours, Delivery Zones & Pricing Rules', () => {
  it('blocks unauthorized users and kitchen_staff from reading or updating restaurant settings', async () => {
    const db = createSettingsMockDb();
    const deniedDeps: AdminServerDeps = {
      requireAdmin: async () => ({
        ok: false,
        status: 403,
        code: 'ADMIN_ONLY',
        message: 'Only restaurant administrators can manage menu items, images, or coupons.',
      }),
    };

    const getRes = await handleGetRestaurantSettings(
      new Request('https://admin.local/api/settings', { method: 'GET' }),
      deniedDeps,
    );
    expect(getRes.status).toBe(403);

    const patchRes = await handleUpdateRestaurantSettings(
      new Request('https://admin.local/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(baseSettings),
      }),
      deniedDeps,
    );
    expect(patchRes.status).toBe(403);
    expect(db.getRow().name).toBe('Chef Warriors (Dev)');
  });

  it('validates GST, PIN codes, opening hours, and persists valid settings updates server-side', async () => {
    expect(isValidGstNumber('27ABCDE1234F1Z5')).toBe(true);
    expect(isValidGstNumber('INVALID')).toBe(false);
    expect(isValidPostalCode('400001')).toBe(true);
    expect(isValidPostalCode('4000')).toBe(false);

    const badHours = validateRestaurantSettingsUpdate({
      ...baseSettings,
      opening_hours: {
        ...((baseSettings.opening_hours as Record<string, unknown>) ?? {}),
        mon: { open: '22:00', close: '10:00', closed: false },
      },
    });
    expect(badHours.ok).toBe(false);

    const badPinZone = validateRestaurantSettingsUpdate({
      ...baseSettings,
      delivery_zones: [{ id: 'z1', name: 'Bad', postal_codes: ['123'], fee_paise: 1000, is_active: true }],
    });
    expect(badPinZone.ok).toBe(false);

    const db = createSettingsMockDb();
    const adminDeps: AdminServerDeps = {
      requireAdmin: async () => ({
        ok: true,
        userId: 'admin-1',
        role: 'admin',
        serviceClient: db.client,
        userClient: db.client,
      }),
    };

    const badWhatsapp = validateRestaurantSettingsUpdate({
      ...baseSettings,
      support_whatsapp: 'abc',
    });
    expect(badWhatsapp.ok).toBe(false);

    const badPrivacyUrl = validateRestaurantSettingsUpdate({
      ...baseSettings,
      privacy_policy_url: 'javascript:alert(1)',
    });
    expect(badPrivacyUrl.ok).toBe(false);

    const badTermsUrl = validateRestaurantSettingsUpdate({
      ...baseSettings,
      terms_url: 'not-a-url',
    });
    expect(badTermsUrl.ok).toBe(false);

    const res = await handleUpdateRestaurantSettings(
      new Request('https://admin.local/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseSettings,
          name: 'Chef Warriors Bistro',
          tax_rate_bps: 1200,
          packaging_fee_paise: 1500,
          cod_enabled: false,
          support_whatsapp: '+919876543210',
          privacy_policy_url: 'https://chefwarriors.example/privacy',
          terms_url: 'https://chefwarriors.example/terms',
          refund_policy_text: 'Full refund for unaccepted cancellations.',
        }),
      }),
      adminDeps,
    );

    expect(res.status).toBe(200);
    expect(db.getRow().name).toBe('Chef Warriors Bistro');
    expect(db.getRow().tax_rate_bps).toBe(1200);
    expect(db.getRow().packaging_fee_paise).toBe(1500);
    expect(db.getRow().cod_enabled).toBe(false);
    expect(db.getRow().support_whatsapp).toBe('+919876543210');
    expect(db.getRow().privacy_policy_url).toBe('https://chefwarriors.example/privacy');
    expect(db.getRow().terms_url).toBe('https://chefwarriors.example/terms');
    expect(db.getRow().refund_policy_text).toBe('Full refund for unaccepted cancellations.');
    // online_payment_enabled remains false until Razorpay phase
    expect(db.getRow().online_payment_enabled).toBe(false);
  });

  it('evaluates closed days, holiday closures, delivery zones, free delivery threshold, GST & packaging correctly', () => {
    const settingsRow = baseSettings as unknown as RestaurantSettingsRow;

    // Holiday closure (2026-12-25) overrides open schedule
    const christmasNoon = new Date('2026-12-25T12:00:00+05:30');
    expect(isRestaurantCurrentlyOpen(settingsRow, christmasNoon)).toEqual({
      open: false,
      reason: 'Closed today for Christmas Holiday.',
    });

    // Sunday closed day
    const sundayNoon = new Date('2026-12-27T12:00:00+05:30');
    expect(isRestaurantCurrentlyOpen(settingsRow, sundayNoon)).toEqual({
      open: false,
      reason: 'Restaurant is closed today.',
    });

    // Saturday inside hours (11:00..23:00 IST)
    const saturdayNoon = new Date('2026-12-26T12:30:00+05:30');
    expect(isRestaurantCurrentlyOpen(settingsRow, saturdayNoon)).toEqual({ open: true });

    // Delivery zones: active zone matches and applies zone-specific fee (2500 paise); disabled zone rejected
    expect(resolveDeliveryZoneEligibility({ settings: settingsRow, postalCode: '400001' })).toEqual({
      eligible: true,
      deliveryFeePaise: 2500,
      zoneName: 'Fort Core',
    });
    expect(resolveDeliveryZoneEligibility({ settings: settingsRow, postalCode: '400099' }).eligible).toBe(
      false,
    );

    // Totals below free threshold (40000 < 50000) use zone fee 2500 + packaging 1000 + 5% GST on 41000 = 2050 -> 45550
    const belowThreshold = calculateOrderTotalsPaise({
      subtotalPaise: 40000,
      discountPaise: 0,
      settings: settingsRow,
      deliveryFeeOverridePaise: 2500,
    });
    expect(belowThreshold).toEqual({
      subtotal_paise: 40000,
      discount_paise: 0,
      delivery_fee_paise: 2500,
      packaging_fee_paise: 1000,
      tax_paise: 2050,
      total_paise: 45550,
    });

    // Totals above free threshold (50000 >= 50000) waive delivery fee -> tax 5% on 51000 = 2550 -> 53550
    const aboveThreshold = calculateOrderTotalsPaise({
      subtotalPaise: 50000,
      discountPaise: 0,
      settings: settingsRow,
      deliveryFeeOverridePaise: 2500,
    });
    expect(aboveThreshold).toEqual({
      subtotal_paise: 50000,
      discount_paise: 0,
      delivery_fee_paise: 0,
      packaging_fee_paise: 1000,
      tax_paise: 2550,
      total_paise: 53550,
    });
  });
});
