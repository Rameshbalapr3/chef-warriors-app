-- ============================================================================
-- Chef Warriors Customer App - Phase 1 Initial Schema
-- Money values are stored strictly as integer paise (INR * 100).
-- Tax rates are stored as integer basis points (e.g. 500 = 5.00%).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('customer', 'driver', 'admin');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.dietary_label as enum ('veg', 'non_veg', 'egg', 'vegan');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.discount_type as enum ('percentage', 'flat_paise');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.order_status as enum (
    'placed',
    'accepted',
    'preparing',
    'ready_for_pickup',
    'out_for_delivery',
    'delivered',
    'rejected',
    'cancelled',
    'payment_failed',
    'refund_pending',
    'refunded'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.payment_method as enum ('cod', 'razorpay');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.payment_status as enum (
    'pending',
    'authorized',
    'captured',
    'failed',
    'refund_pending',
    'refunded',
    'cod_pending',
    'cod_collected'
  );
exception when duplicate_object then null;
end $$;

-- ----------------------------------------------------------------------------
-- Shared Trigger Helpers
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Prevent client callers (anon / authenticated) from modifying protected profile fields
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated')
     or coalesce(current_setting('request.jwt.claim.role', true), '') in ('anon', 'authenticated') then
    if new.role is distinct from old.role then
      raise exception 'Customers cannot modify their own role.';
    end if;
    if new.id is distinct from old.id then
      raise exception 'Profile ID cannot be modified.';
    end if;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  email text,
  avatar_url text,
  role public.user_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_prevent_role_escalation on public.profiles;
create trigger trg_profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

-- Auto-create profile row when a new auth user signs up (role always 'customer')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, email, role)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    nullif(btrim(coalesce(new.phone, new.raw_user_meta_data ->> 'phone', '')), ''),
    nullif(btrim(coalesce(new.email, '')), ''),
    'customer'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. restaurant_settings (single branch)
-- ----------------------------------------------------------------------------
create table if not exists public.restaurant_settings (
  id uuid primary key default gen_random_uuid(),
  singleton_key boolean not null default true unique check (singleton_key = true),
  name text not null,
  tagline text,
  logo_url text,
  banner_url text,
  branch_name text not null default 'Main Branch',
  address_line text not null default '',
  locality text,
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  country text not null default 'IN',
  latitude double precision check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude double precision check (longitude is null or (longitude >= -180 and longitude <= 180)),
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR',
  is_open_override boolean,
  accepting_orders boolean not null default true,
  opening_hours jsonb not null default '{}'::jsonb,
  min_order_paise integer not null default 0 check (min_order_paise >= 0),
  base_delivery_fee_paise integer not null default 0 check (base_delivery_fee_paise >= 0),
  free_delivery_above_paise integer check (free_delivery_above_paise is null or free_delivery_above_paise >= 0),
  packaging_fee_paise integer not null default 0 check (packaging_fee_paise >= 0),
  delivery_radius_km numeric(6,2) not null default 5.00 check (delivery_radius_km >= 0),
  serviceable_postal_codes text[] not null default '{}',
  tax_rate_bps integer not null default 500 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000),
  tax_inclusive boolean not null default false,
  cod_enabled boolean not null default true,
  cod_max_order_paise integer check (cod_max_order_paise is null or cod_max_order_paise > 0),
  online_payment_enabled boolean not null default true,
  support_phone text,
  support_whatsapp text,
  support_email text,
  privacy_policy_url text,
  terms_url text,
  refund_policy_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_restaurant_settings_updated_at on public.restaurant_settings;
create trigger trg_restaurant_settings_updated_at
  before update on public.restaurant_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. categories
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_active_sort on public.categories(is_active, sort_order);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. products
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  images text[] not null default '{}',
  price_paise integer not null check (price_paise >= 0),
  offer_price_paise integer check (offer_price_paise is null or (offer_price_paise >= 0 and offer_price_paise < price_paise)),
  dietary_label public.dietary_label,
  is_featured boolean not null default false,
  is_available boolean not null default true,
  is_active boolean not null default true,
  prep_time_minutes integer check (prep_time_minutes is null or prep_time_minutes > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_active on public.products(category_id, is_active, sort_order);
create index if not exists idx_products_featured on public.products(is_featured) where is_active = true;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. product_variants
-- ----------------------------------------------------------------------------
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  price_paise integer check (price_paise is null or price_paise >= 0),
  price_delta_paise integer not null default 0,
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_variants_product on public.product_variants(product_id, is_active, sort_order);

drop trigger if exists trg_product_variants_updated_at on public.product_variants;
create trigger trg_product_variants_updated_at
  before update on public.product_variants
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. product_addon_groups & addons
-- ----------------------------------------------------------------------------
create table if not exists public.product_addon_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  description text,
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null default 1 check (max_select >= 1 and max_select >= min_select),
  is_required boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addon_groups_product on public.product_addon_groups(product_id, is_active, sort_order);

drop trigger if exists trg_product_addon_groups_updated_at on public.product_addon_groups;
create trigger trg_product_addon_groups_updated_at
  before update on public.product_addon_groups
  for each row execute function public.set_updated_at();

create table if not exists public.addons (
  id uuid primary key default gen_random_uuid(),
  addon_group_id uuid not null references public.product_addon_groups(id) on delete cascade,
  name text not null,
  price_paise integer not null default 0 check (price_paise >= 0),
  dietary_label public.dietary_label,
  is_available boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addons_group on public.addons(addon_group_id, is_active, sort_order);

drop trigger if exists trg_addons_updated_at on public.addons;
create trigger trg_addons_updated_at
  before update on public.addons
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. addresses (customer-owned)
-- ----------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  address_line text not null,
  landmark text,
  locality text not null,
  city text not null,
  state text not null,
  postal_code text not null,
  delivery_instructions text,
  latitude double precision check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude double precision check (longitude is null or (longitude >= -180 and longitude <= 180)),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addresses_user on public.addresses(user_id, is_default desc, updated_at desc);

create unique index if not exists idx_addresses_one_default_per_user
  on public.addresses(user_id)
  where is_default = true;

-- Runs at trigger depth 1 so inner UPDATE (depth 2) does not recurse
create or replace function public.ensure_single_default_address()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default = true and pg_trigger_depth() = 1 then
    update public.addresses
    set is_default = false
    where user_id = new.user_id
      and id is distinct from new.id
      and is_default = true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_addresses_single_default on public.addresses;
create trigger trg_addresses_single_default
  before insert or update of is_default on public.addresses
  for each row execute function public.ensure_single_default_address();

drop trigger if exists trg_addresses_updated_at on public.addresses;
create trigger trg_addresses_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. coupons (normalized uppercase text code; portable without citext schema assumptions)
-- ----------------------------------------------------------------------------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(btrim(code)) and length(btrim(code)) > 0),
  title text not null,
  description text,
  discount_type public.discount_type not null,
  discount_value integer not null check (discount_value > 0),
  max_discount_paise integer check (max_discount_paise is null or max_discount_paise > 0),
  min_order_paise integer not null default 0 check (min_order_paise >= 0),
  valid_from timestamptz not null default now(),
  valid_until timestamptz not null,
  max_total_uses integer check (max_total_uses is null or max_total_uses > 0),
  max_uses_per_user integer not null default 1 check (max_uses_per_user > 0),
  current_uses integer not null default 0 check (current_uses >= 0),
  is_public boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until > valid_from),
  check (discount_type <> 'percentage' or discount_value <= 100),
  check (max_total_uses is null or current_uses <= max_total_uses)
);

create index if not exists idx_coupons_active_public on public.coupons(is_active, is_public, valid_from, valid_until);

drop trigger if exists trg_coupons_updated_at on public.coupons;
create trigger trg_coupons_updated_at
  before update on public.coupons
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. orders
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  idempotency_key text not null,
  status public.order_status not null default 'placed',
  payment_method public.payment_method not null,
  payment_status public.payment_status not null default 'pending',
  address_snapshot jsonb not null,
  customer_name text not null,
  customer_phone text not null,
  notes text,
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text,
  subtotal_paise integer not null check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0 and discount_paise <= subtotal_paise),
  delivery_fee_paise integer not null default 0 check (delivery_fee_paise >= 0),
  packaging_fee_paise integer not null default 0 check (packaging_fee_paise >= 0),
  tax_paise integer not null default 0 check (tax_paise >= 0),
  total_paise integer not null check (
    total_paise >= 0
    and total_paise = (subtotal_paise - discount_paise) + delivery_fee_paise + packaging_fee_paise + tax_paise
  ),
  currency text not null default 'INR',
  cancellation_reason text,
  rejection_reason text,
  placed_at timestamptz not null default now(),
  accepted_at timestamptz,
  preparing_at timestamptz,
  ready_at timestamptz,
  out_for_delivery_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists idx_orders_user_created on public.orders(user_id, created_at desc);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_coupon_user on public.orders(user_id, coupon_id) where coupon_id is not null;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. order_items (immutable snapshots)
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  variant_name text,
  dietary_label public.dietary_label,
  unit_price_paise integer not null check (unit_price_paise >= 0),
  addons_unit_total_paise integer not null default 0 check (addons_unit_total_paise >= 0),
  quantity integer not null check (quantity > 0),
  line_total_paise integer not null check (
    line_total_paise >= 0
    and line_total_paise = (unit_price_paise + addons_unit_total_paise) * quantity
  ),
  addons_snapshot jsonb not null default '[]'::jsonb,
  special_instructions text,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items(order_id);

-- ----------------------------------------------------------------------------
-- 11. payments
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null check (provider in ('cod', 'razorpay')),
  provider_order_id text unique,
  provider_payment_id text unique,
  amount_paise integer not null check (amount_paise >= 0),
  currency text not null default 'INR',
  status public.payment_status not null default 'pending',
  verification_metadata jsonb not null default '{}'::jsonb,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_order on public.payments(order_id);
create index if not exists idx_payments_user on public.payments(user_id);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. order_status_history
-- ----------------------------------------------------------------------------
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  old_status public.order_status,
  new_status public.order_status not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null default 'system',
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_status_history_order on public.order_status_history(order_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 13. delivery_assignments (future-ready driver module)
-- ----------------------------------------------------------------------------
create table if not exists public.delivery_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  driver_id uuid references public.profiles(id) on delete set null,
  status text not null default 'unassigned' check (status in ('unassigned', 'assigned', 'accepted', 'picked_up', 'delivered', 'cancelled')),
  assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_assignments_driver on public.delivery_assignments(driver_id, status);

drop trigger if exists trg_delivery_assignments_updated_at on public.delivery_assignments;
create trigger trg_delivery_assignments_updated_at
  before update on public.delivery_assignments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 14. driver_locations (future-ready with retention & strict RLS)
-- ----------------------------------------------------------------------------
create table if not exists public.driver_locations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  latitude double precision not null check (latitude >= -90 and latitude <= 90),
  longitude double precision not null check (longitude >= -180 and longitude <= 180),
  heading double precision,
  speed_mps double precision,
  accuracy_meters double precision,
  recorded_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

comment on table public.driver_locations is
  'Future-ready active delivery telemetry. Retention policy: rows expire after 24 hours and are only readable by the order customer while order.status = out_for_delivery.';

create or replace function public.cleanup_expired_driver_locations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.driver_locations where expires_at <= now();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

create index if not exists idx_driver_locations_order_recorded on public.driver_locations(order_id, recorded_at desc);
create index if not exists idx_driver_locations_expires on public.driver_locations(expires_at);

-- ----------------------------------------------------------------------------
-- 15. customer_push_tokens
-- ----------------------------------------------------------------------------
create table if not exists public.customer_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  device_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);

create index if not exists idx_push_tokens_user on public.customer_push_tokens(user_id, is_active);

drop trigger if exists trg_customer_push_tokens_updated_at on public.customer_push_tokens;
create trigger trg_customer_push_tokens_updated_at
  before update on public.customer_push_tokens
  for each row execute function public.set_updated_at();
