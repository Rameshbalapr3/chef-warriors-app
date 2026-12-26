-- ============================================================================
-- DEVELOPMENT-ONLY SEED DATA
-- WARNING: Do NOT run this in production. Replace all placeholders with
-- confirmed business data documented in OPEN_DECISIONS.md.
-- ============================================================================

-- Safety guard: refuse to seed if non-dev restaurant_settings already exist
do $$
begin
  if exists (
    select 1 from public.restaurant_settings
    where name not ilike '%(Dev)%'
  ) then
    raise exception 'Refusing to run dev seed.sql: production restaurant_settings row detected.';
  end if;
end $$;

-- 1. Single-branch restaurant settings (development placeholder)
insert into public.restaurant_settings (
  singleton_key,
  name,
  tagline,
  branch_name,
  address_line,
  locality,
  city,
  state,
  postal_code,
  country,
  latitude,
  longitude,
  timezone,
  currency,
  is_open_override,
  accepting_orders,
  opening_hours,
  min_order_paise,
  base_delivery_fee_paise,
  free_delivery_above_paise,
  packaging_fee_paise,
  delivery_radius_km,
  serviceable_postal_codes,
  tax_rate_bps,
  tax_inclusive,
  cod_enabled,
  cod_max_order_paise,
  online_payment_enabled,
  support_phone,
  support_whatsapp,
  support_email,
  refund_policy_text
)
values (
  true,
  'Chef Warriors (Dev)',
  'Development Sample Kitchen',
  'Main Branch (Placeholder)',
  '100 Sample High Street',
  'Demo Locality',
  'Sample City',
  'Sample State',
  '400001',
  'IN',
  19.0760,
  72.8777,
  'Asia/Kolkata',
  'INR',
  true,
  true,
  '{
    "mon": {"open": "11:00", "close": "23:00", "closed": false},
    "tue": {"open": "11:00", "close": "23:00", "closed": false},
    "wed": {"open": "11:00", "close": "23:00", "closed": false},
    "thu": {"open": "11:00", "close": "23:00", "closed": false},
    "fri": {"open": "11:00", "close": "23:30", "closed": false},
    "sat": {"open": "11:00", "close": "23:30", "closed": false},
    "sun": {"open": "11:00", "close": "23:30", "closed": false}
  }'::jsonb,
  15000,   -- INR 150.00 min order
  3000,    -- INR 30.00 base delivery fee
  49900,   -- Free delivery above INR 499.00
  1000,    -- INR 10.00 packaging fee
  8.00,
  array['400001', '400002', '400003'],
  500,     -- 5.00% GST
  false,
  true,
  200000,  -- INR 2,000.00 max COD
  true,
  '+91-0000000000',
  '+91-0000000000',
  'support@example.invalid',
  'Development placeholder refund policy. Confirm final policy in OPEN_DECISIONS.md.'
)
on conflict (singleton_key) do nothing;

-- 2. Categories (development sample)
insert into public.categories (id, name, slug, description, sort_order, is_active)
values
  ('11111111-1111-4111-8111-111111111101', 'Signature Bowls', 'signature-bowls', 'Sample rice and noodle bowls (dev seed)', 1, true),
  ('11111111-1111-4111-8111-111111111102', 'Starters & Bites', 'starters-bites', 'Sample small plates and appetizers (dev seed)', 2, true),
  ('11111111-1111-4111-8111-111111111103', 'Beverages', 'beverages', 'Sample house drinks (dev seed)', 3, true)
on conflict (slug) do nothing;

-- 3. Products (development sample; prices in integer paise)
insert into public.products (
  id, category_id, name, slug, description, price_paise, offer_price_paise,
  dietary_label, is_featured, is_available, is_active, prep_time_minutes, sort_order
)
values
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'Herb Grilled Paneer Bowl (Sample)',
    'herb-grilled-paneer-bowl-sample',
    'Development sample dish with customizable portion and toppings.',
    28000,
    24900,
    'veg',
    true,
    true,
    true,
    20,
    1
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'Spiced Chicken Rice Bowl (Sample)',
    'spiced-chicken-rice-bowl-sample',
    'Development sample dish with customizable spice and add-ons.',
    32000,
    null,
    'non_veg',
    true,
    true,
    true,
    22,
    2
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111102',
    'Crispy Corn Pepper Toss (Sample)',
    'crispy-corn-pepper-toss-sample',
    'Development sample starter item.',
    18000,
    null,
    'veg',
    false,
    true,
    true,
    15,
    1
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111103',
    'Fresh Mint Cooler (Sample)',
    'fresh-mint-cooler-sample',
    'Development sample beverage (no dietary label set to test optional indicator).',
    9000,
    null,
    null,
    false,
    true,
    true,
    5,
    1
  )
on conflict (slug) do nothing;

-- 4. Product Variants
insert into public.product_variants (id, product_id, name, price_paise, price_delta_paise, is_default, is_active, sort_order)
values
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 'Regular', null, 0, true, true, 1),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', 'Large', 32900, 0, false, true, 2),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222202', 'Regular', null, 0, true, true, 1),
  ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222202', 'Large', null, 8000, false, true, 2)
on conflict (id) do nothing;

-- 5. Add-on Groups & Add-ons
insert into public.product_addon_groups (id, product_id, name, description, min_select, max_select, is_required, is_active, sort_order)
values
  ('44444444-4444-4444-8444-444444444401', '22222222-2222-4222-8222-222222222201', 'Extra Toppings', 'Choose up to 2 optional toppings', 0, 2, false, true, 1),
  ('44444444-4444-4444-8444-444444444402', '22222222-2222-4222-8222-222222222202', 'Spice Preference', 'Select 1 spice level', 1, 1, true, true, 1)
on conflict (id) do nothing;

insert into public.addons (id, addon_group_id, name, price_paise, dietary_label, is_available, is_active, sort_order)
values
  ('55555555-5555-4555-8555-555555555501', '44444444-4444-4444-8444-444444444401', 'Roasted Garlic Dip', 2500, 'veg', true, true, 1),
  ('55555555-5555-4555-8555-555555555502', '44444444-4444-4444-8444-444444444401', 'Extra Paneer Cubes', 6000, 'veg', true, true, 2),
  ('55555555-5555-4555-8555-555555555503', '44444444-4444-4444-8444-444444444402', 'Mild', 0, null, true, true, 1),
  ('55555555-5555-4555-8555-555555555504', '44444444-4444-4444-8444-444444444402', 'Medium', 0, null, true, true, 2),
  ('55555555-5555-4555-8555-555555555505', '44444444-4444-4444-8444-444444444402', 'Hot', 0, null, true, true, 3)
on conflict (id) do nothing;

-- 6. Sample Coupon (development-only)
insert into public.coupons (
  id, code, title, description, discount_type, discount_value, max_discount_paise,
  min_order_paise, valid_from, valid_until, max_total_uses, max_uses_per_user,
  is_public, is_active
)
values (
  '66666666-6666-4666-8666-666666666601',
  'DEVWELCOME',
  '15% Off (Dev Sample)',
  'Development-only sample promo code. Up to INR 75 off on orders above INR 200.',
  'percentage',
  15,
  7500,
  20000,
  now() - interval '1 day',
  now() + interval '365 days',
  null,
  5,
  true,
  true
)
on conflict (code) do nothing;
