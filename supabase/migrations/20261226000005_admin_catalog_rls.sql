-- ============================================================================
-- Chef Warriors Platform - Admin Menu, Catalog & Coupon Read Access + Realtime
-- Restricts catalog & coupon management visibility to 'admin' role only
-- (kitchen_staff remain limited to order queue management).
-- All writes occur strictly through authenticated Admin Server APIs.
-- ============================================================================

create or replace function public.is_restaurant_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role::text = 'admin'
  );
$$;

revoke all on function public.is_restaurant_admin() from public, anon;
grant execute on function public.is_restaurant_admin() to authenticated, service_role;

-- Admin SELECT policies (view active + inactive menu items, variants, add-ons, coupons)
drop policy if exists "categories_select_admin" on public.categories;
create policy "categories_select_admin"
  on public.categories for select
  to authenticated
  using (public.is_restaurant_admin());

drop policy if exists "products_select_admin" on public.products;
create policy "products_select_admin"
  on public.products for select
  to authenticated
  using (public.is_restaurant_admin());

drop policy if exists "product_variants_select_admin" on public.product_variants;
create policy "product_variants_select_admin"
  on public.product_variants for select
  to authenticated
  using (public.is_restaurant_admin());

drop policy if exists "product_addon_groups_select_admin" on public.product_addon_groups;
create policy "product_addon_groups_select_admin"
  on public.product_addon_groups for select
  to authenticated
  using (public.is_restaurant_admin());

drop policy if exists "addons_select_admin" on public.addons;
create policy "addons_select_admin"
  on public.addons for select
  to authenticated
  using (public.is_restaurant_admin());

drop policy if exists "coupons_select_admin" on public.coupons;
create policy "coupons_select_admin"
  on public.coupons for select
  to authenticated
  using (public.is_restaurant_admin());

-- Add menu tables to supabase_realtime publication so Customer App & Admin sync live
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'categories'
    ) then
      alter publication supabase_realtime add table public.categories;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products'
    ) then
      alter publication supabase_realtime add table public.products;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'product_variants'
    ) then
      alter publication supabase_realtime add table public.product_variants;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'product_addon_groups'
    ) then
      alter publication supabase_realtime add table public.product_addon_groups;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'addons'
    ) then
      alter publication supabase_realtime add table public.addons;
    end if;
  end if;
end $$;
