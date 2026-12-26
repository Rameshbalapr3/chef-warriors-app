-- ============================================================================
-- Chef Warriors Platform - Phase 2 Admin & Kitchen Staff Role Access
-- Adds 'kitchen_staff' to public.user_role and read-only staff RLS policies.
-- All order status mutations still happen exclusively server-side via Edge
-- Functions / Next.js server handlers (never via direct browser SQL writes).
-- ============================================================================

-- 1. Extend user_role enum safely to distinguish restaurant admin vs kitchen staff
do $$ begin
  alter type public.user_role add value if not exists 'kitchen_staff';
exception when duplicate_object then null;
end $$;

-- 2. Security-definer helper for RLS policies (avoids recursive RLS reads on profiles)
create or replace function public.is_restaurant_staff()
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
      and p.role::text in ('admin', 'kitchen_staff')
  );
$$;

revoke all on function public.is_restaurant_staff() from public, anon;
grant execute on function public.is_restaurant_staff() to authenticated, service_role;

-- 3. Staff SELECT policies (customers and drivers remain strictly excluded)
drop policy if exists "orders_select_staff" on public.orders;
create policy "orders_select_staff"
  on public.orders for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "order_items_select_staff" on public.order_items;
create policy "order_items_select_staff"
  on public.order_items for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "payments_select_staff" on public.payments;
create policy "payments_select_staff"
  on public.payments for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "order_status_history_select_staff" on public.order_status_history;
create policy "order_status_history_select_staff"
  on public.order_status_history for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "profiles_select_staff" on public.profiles;
create policy "profiles_select_staff"
  on public.profiles for select
  to authenticated
  using (public.is_restaurant_staff());
