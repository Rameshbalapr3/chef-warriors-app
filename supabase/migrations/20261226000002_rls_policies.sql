-- ============================================================================
-- Chef Warriors Customer App - Row Level Security (RLS) Policies & Realtime
-- Default deny on every exposed table; minimum necessary customer/public access.
-- ============================================================================

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_addon_groups enable row level security;
alter table public.addons enable row level security;
alter table public.addresses enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.order_status_history enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.driver_locations enable row level security;
alter table public.customer_push_tokens enable row level security;

-- Lock down SECURITY DEFINER functions from direct client RPC execution
revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.ensure_single_default_address() from public, anon, authenticated;
revoke all on function public.cleanup_expired_driver_locations() from public, anon, authenticated;
grant execute on function public.cleanup_expired_driver_locations() to service_role;

-- Explicit least-privilege table grants (in addition to RLS)
revoke insert, update, delete on public.restaurant_settings from anon, authenticated;
revoke insert, update, delete on public.categories from anon, authenticated;
revoke insert, update, delete on public.products from anon, authenticated;
revoke insert, update, delete on public.product_variants from anon, authenticated;
revoke insert, update, delete on public.product_addon_groups from anon, authenticated;
revoke insert, update, delete on public.addons from anon, authenticated;
revoke insert, update, delete on public.coupons from anon, authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;
revoke insert, update, delete on public.order_items from anon, authenticated;
revoke insert, update, delete on public.payments from anon, authenticated;
revoke insert, update, delete on public.order_status_history from anon, authenticated;
revoke insert, update, delete on public.delivery_assignments from anon, authenticated;
revoke insert, update, delete on public.driver_locations from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. profiles: customer can read & update own permitted profile fields only
-- ----------------------------------------------------------------------------
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. restaurant_settings: public read for single-branch config
-- ----------------------------------------------------------------------------
grant select on public.restaurant_settings to anon, authenticated;

drop policy if exists "restaurant_settings_public_read" on public.restaurant_settings;
create policy "restaurant_settings_public_read"
  on public.restaurant_settings for select
  to anon, authenticated
  using (singleton_key = true);

-- ----------------------------------------------------------------------------
-- 3. Menu tables: public read for active items only (including parent active checks)
-- ----------------------------------------------------------------------------
grant select on public.categories to anon, authenticated;
grant select on public.products to anon, authenticated;
grant select on public.product_variants to anon, authenticated;
grant select on public.product_addon_groups to anon, authenticated;
grant select on public.addons to anon, authenticated;

drop policy if exists "categories_public_read_active" on public.categories;
create policy "categories_public_read_active"
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "products_public_read_active" on public.products;
create policy "products_public_read_active"
  on public.products for select
  to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.categories c
      where c.id = products.category_id and c.is_active = true
    )
  );

drop policy if exists "product_variants_public_read_active" on public.product_variants;
create policy "product_variants_public_read_active"
  on public.product_variants for select
  to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.products p
      join public.categories c on c.id = p.category_id
      where p.id = product_variants.product_id
        and p.is_active = true
        and c.is_active = true
    )
  );

drop policy if exists "product_addon_groups_public_read_active" on public.product_addon_groups;
create policy "product_addon_groups_public_read_active"
  on public.product_addon_groups for select
  to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.products p
      join public.categories c on c.id = p.category_id
      where p.id = product_addon_groups.product_id
        and p.is_active = true
        and c.is_active = true
    )
  );

drop policy if exists "addons_public_read_active" on public.addons;
create policy "addons_public_read_active"
  on public.addons for select
  to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.product_addon_groups g
      join public.products p on p.id = g.product_id
      join public.categories c on c.id = p.category_id
      where g.id = addons.addon_group_id
        and g.is_active = true
        and p.is_active = true
        and c.is_active = true
    )
  );

-- ----------------------------------------------------------------------------
-- 4. addresses: customer full CRUD on own addresses only
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on public.addresses to authenticated;

drop policy if exists "addresses_select_own" on public.addresses;
create policy "addresses_select_own"
  on public.addresses for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "addresses_insert_own" on public.addresses;
create policy "addresses_insert_own"
  on public.addresses for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "addresses_update_own" on public.addresses;
create policy "addresses_update_own"
  on public.addresses for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "addresses_delete_own" on public.addresses;
create policy "addresses_delete_own"
  on public.addresses for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 5. coupons: public active offers only; validation/redemption is server-side
-- ----------------------------------------------------------------------------
grant select on public.coupons to anon, authenticated;

drop policy if exists "coupons_read_public_active" on public.coupons;
create policy "coupons_read_public_active"
  on public.coupons for select
  to anon, authenticated
  using (
    is_active = true
    and is_public = true
    and valid_from <= now()
    and valid_until >= now()
    and (max_total_uses is null or current_uses < max_total_uses)
  );

-- ----------------------------------------------------------------------------
-- 6. orders, order_items, payments, order_status_history:
--    Customer can ONLY SELECT own records. All writes happen via Edge Functions (service_role).
-- ----------------------------------------------------------------------------
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.payments to authenticated;
grant select on public.order_status_history to authenticated;

drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own"
  on public.orders for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "order_items_select_own" on public.order_items;
create policy "order_items_select_own"
  on public.order_items for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id and o.user_id = auth.uid()
    )
  );

drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own"
  on public.payments for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "order_status_history_select_own" on public.order_status_history;
create policy "order_status_history_select_own"
  on public.order_status_history for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_status_history.order_id and o.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 7. delivery_assignments & driver_locations:
--    Strict access: customer can read assignment status for own order,
--    and can read driver_locations ONLY while order is out_for_delivery and not expired.
--    Customer app NEVER writes to driver_locations.
-- ----------------------------------------------------------------------------
grant select on public.delivery_assignments to authenticated;
grant select on public.driver_locations to authenticated;

drop policy if exists "delivery_assignments_select_own_order" on public.delivery_assignments;
create policy "delivery_assignments_select_own_order"
  on public.delivery_assignments for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = delivery_assignments.order_id and o.user_id = auth.uid()
    )
  );

drop policy if exists "driver_locations_select_own_active_delivery" on public.driver_locations;
create policy "driver_locations_select_own_active_delivery"
  on public.driver_locations for select
  to authenticated
  using (
    expires_at > now()
    and exists (
      select 1 from public.orders o
      where o.id = driver_locations.order_id
        and o.user_id = auth.uid()
        and o.status = 'out_for_delivery'
    )
  );

-- ----------------------------------------------------------------------------
-- 8. customer_push_tokens: customer CRUD on own push tokens
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on public.customer_push_tokens to authenticated;

drop policy if exists "push_tokens_select_own" on public.customer_push_tokens;
create policy "push_tokens_select_own"
  on public.customer_push_tokens for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "push_tokens_insert_own" on public.customer_push_tokens;
create policy "push_tokens_insert_own"
  on public.customer_push_tokens for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "push_tokens_update_own" on public.customer_push_tokens;
create policy "push_tokens_update_own"
  on public.customer_push_tokens for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "push_tokens_delete_own" on public.customer_push_tokens;
create policy "push_tokens_delete_own"
  on public.customer_push_tokens for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 9. Realtime publication for customer-scoped order tracking (idempotent per table)
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_status_history'
    ) then
      alter publication supabase_realtime add table public.order_status_history;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'driver_locations'
    ) then
      alter publication supabase_realtime add table public.driver_locations;
    end if;
  end if;
end $$;
