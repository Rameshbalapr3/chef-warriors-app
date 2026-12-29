-- ============================================================================
-- Chef Warriors Platform - Phase B1 Delivery Management Module
-- Prepared locally for review; DO NOT push without explicit approval.
-- Canonical delivery role: existing 'driver' in public.user_role (no duplicate role).
-- Extends delivery_assignments, driver_locations, orders RLS, Realtime, and
-- provides atomic assignment + atomic OTP delivery verification RPCs.
-- ============================================================================

-- 1. Security-definer role & active-assignment helpers (canonical 'driver' role)
create or replace function public.is_delivery_staff()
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
      and p.role::text = 'driver'
  );
$$;

-- Revokes order PII access immediately if assignment is rejected, cancelled, pending, or reassigned
create or replace function public.is_assigned_delivery_staff(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delivery_assignments da
    where da.order_id = p_order_id
      and da.driver_id = auth.uid()
      and da.status not in ('rejected', 'cancelled', 'pending_assignment')
  );
$$;

revoke all on function public.is_delivery_staff() from public, anon;
grant execute on function public.is_delivery_staff() to authenticated, service_role;

revoke all on function public.is_assigned_delivery_staff(uuid) from public, anon;
grant execute on function public.is_assigned_delivery_staff(uuid) to authenticated, service_role;

-- 2. Delivery Staff Operational Profiles (1:1 with profiles where role = 'driver')
create table if not exists public.delivery_staff_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  availability_status text not null default 'offline'
    check (availability_status in ('offline', 'available', 'busy')),
  is_active boolean not null default true,
  vehicle_type text,
  vehicle_number text,
  active_order_id uuid references public.orders(id) on delete set null,
  current_latitude double precision
    check (current_latitude is null or (current_latitude >= -90 and current_latitude <= 90)),
  current_longitude double precision
    check (current_longitude is null or (current_longitude >= -180 and current_longitude <= 180)),
  location_updated_at timestamptz,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_staff_availability
  on public.delivery_staff_profiles(is_active, availability_status);

drop trigger if exists trg_delivery_staff_profiles_updated_at on public.delivery_staff_profiles;
create trigger trg_delivery_staff_profiles_updated_at
  before update on public.delivery_staff_profiles
  for each row execute function public.set_updated_at();

-- Auto-sync operational profile when a user is provisioned as 'driver' or demoted away from 'driver'
create or replace function public.sync_delivery_staff_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role::text = 'driver' then
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.role::text is distinct from 'driver') then
      insert into public.delivery_staff_profiles (user_id, is_active, availability_status)
      values (new.id, true, 'offline')
      on conflict (user_id) do update
        set is_active = true;
    else
      insert into public.delivery_staff_profiles (user_id, is_active)
      values (new.id, true)
      on conflict (user_id) do nothing;
    end if;
  elsif tg_op = 'UPDATE' and old.role::text = 'driver' and new.role::text <> 'driver' then
    update public.delivery_staff_profiles
    set is_active = false,
        availability_status = 'offline',
        active_order_id = null
    where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_delivery_staff_profile() from public, anon, authenticated;

drop trigger if exists trg_profiles_sync_delivery_staff on public.profiles;
create trigger trg_profiles_sync_delivery_staff
  after insert or update of role on public.profiles
  for each row execute function public.sync_delivery_staff_profile();

-- Backfill existing 'driver' profiles if any exist
insert into public.delivery_staff_profiles (user_id, is_active)
select p.id, true
from public.profiles p
where p.role::text = 'driver'
on conflict (user_id) do nothing;

-- 3. Extend existing public.delivery_assignments table (do not duplicate)
do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'delivery_assignments'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format('alter table public.delivery_assignments drop constraint if exists %I', c_name);
  end loop;
end $$;

update public.delivery_assignments
set status = 'pending_assignment'
where status = 'unassigned';

alter table public.delivery_assignments
  alter column status set default 'pending_assignment';

alter table public.delivery_assignments
  add constraint delivery_assignments_status_check
  check (
    status in (
      'pending_assignment',
      'assigned',
      'accepted',
      'rejected',
      'reached_restaurant',
      'picked_up',
      'out_for_delivery',
      'reached_customer',
      'delivered',
      'failed',
      'cancelled'
    )
  );

alter table public.delivery_assignments
  add column if not exists assigned_by uuid references public.profiles(id) on delete set null,
  add column if not exists driver_name_snapshot text,
  add column if not exists accepted_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists reached_restaurant_at timestamptz,
  add column if not exists out_for_delivery_at timestamptz,
  add column if not exists reached_customer_at timestamptz,
  add column if not exists failed_at timestamptz,
  add column if not exists failure_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text,
  add column if not exists attempt_count integer not null default 0 check (attempt_count >= 0),
  add column if not exists estimated_distance_km numeric(7,2) check (estimated_distance_km is null or estimated_distance_km >= 0),
  add column if not exists estimated_eta_minutes integer check (estimated_eta_minutes is null or estimated_eta_minutes > 0),
  add column if not exists otp_required boolean not null default true,
  add column if not exists otp_expires_at timestamptz,
  add column if not exists otp_verified_at timestamptz,
  add column if not exists delivery_proof_note text;

-- Enforce at most ONE active delivery per driver at the DB level
create unique index if not exists idx_delivery_assignments_one_active_per_driver
  on public.delivery_assignments(driver_id)
  where driver_id is not null
    and status in (
      'assigned',
      'accepted',
      'reached_restaurant',
      'picked_up',
      'out_for_delivery',
      'reached_customer'
    );

create index if not exists idx_delivery_assignments_status
  on public.delivery_assignments(status, updated_at desc);

-- 4. Isolated Delivery OTP Secrets table (strictly service_role; never readable via PostgREST or Realtime)
create table if not exists public.delivery_otp_secrets (
  delivery_assignment_id uuid primary key references public.delivery_assignments(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  otp_hash text not null,
  otp_salt text not null,
  otp_ciphertext text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_delivery_otp_secrets_updated_at on public.delivery_otp_secrets;
create trigger trg_delivery_otp_secrets_updated_at
  before update on public.delivery_otp_secrets
  for each row execute function public.set_updated_at();

alter table public.delivery_otp_secrets enable row level security;
revoke all on table public.delivery_otp_secrets from public, anon, authenticated;
grant select, insert, update, delete on table public.delivery_otp_secrets to service_role;

-- 5. Immutable Delivery Assignment History & Status History (Audit Trails)
create table if not exists public.delivery_assignment_history (
  id uuid primary key default gen_random_uuid(),
  delivery_assignment_id uuid not null references public.delivery_assignments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  driver_id uuid references public.profiles(id) on delete set null,
  previous_driver_id uuid references public.profiles(id) on delete set null,
  action text not null check (
    action in ('assigned', 'reassigned', 'accepted', 'rejected', 'cancelled', 'failed', 'completed')
  ),
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_delivery_assignment_history_order
  on public.delivery_assignment_history(order_id, created_at desc);

create table if not exists public.delivery_status_history (
  id uuid primary key default gen_random_uuid(),
  delivery_assignment_id uuid not null references public.delivery_assignments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  old_status text,
  new_status text not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null,
  note text,
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now()
);

create index if not exists idx_delivery_status_history_order
  on public.delivery_status_history(order_id, created_at asc);

create or replace function public.prevent_audit_row_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Audit history rows are immutable and cannot be updated.';
end;
$$;

drop trigger if exists trg_delivery_assignment_history_immutable on public.delivery_assignment_history;
create trigger trg_delivery_assignment_history_immutable
  before update on public.delivery_assignment_history
  for each row execute function public.prevent_audit_row_update();

drop trigger if exists trg_delivery_status_history_immutable on public.delivery_status_history;
create trigger trg_delivery_status_history_immutable
  before update on public.delivery_status_history
  for each row execute function public.prevent_audit_row_update();

-- 6. Row Level Security Policies & Least-Privilege Grants
alter table public.delivery_staff_profiles enable row level security;
alter table public.delivery_assignment_history enable row level security;
alter table public.delivery_status_history enable row level security;

revoke insert, update, delete on public.delivery_staff_profiles from anon, authenticated;
grant select on public.delivery_staff_profiles to authenticated;

revoke insert, update, delete on public.delivery_assignment_history from anon, authenticated;
grant select on public.delivery_assignment_history to authenticated;

revoke insert, update, delete on public.delivery_status_history from anon, authenticated;
grant select on public.delivery_status_history to authenticated;

-- delivery_staff_profiles SELECT
drop policy if exists "delivery_staff_profiles_select_own" on public.delivery_staff_profiles;
create policy "delivery_staff_profiles_select_own"
  on public.delivery_staff_profiles for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "delivery_staff_profiles_select_staff" on public.delivery_staff_profiles;
create policy "delivery_staff_profiles_select_staff"
  on public.delivery_staff_profiles for select
  to authenticated
  using (public.is_restaurant_staff());

-- delivery_assignments SELECT (customer own-order intact; driver excluded once rejected/cancelled/pending/reassigned)
drop policy if exists "delivery_assignments_select_staff" on public.delivery_assignments;
create policy "delivery_assignments_select_staff"
  on public.delivery_assignments for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "delivery_assignments_select_driver" on public.delivery_assignments;
create policy "delivery_assignments_select_driver"
  on public.delivery_assignments for select
  to authenticated
  using (
    driver_id = auth.uid()
    and public.is_delivery_staff()
    and status not in ('rejected', 'cancelled', 'pending_assignment')
  );

-- delivery_assignment_history & delivery_status_history SELECT
drop policy if exists "delivery_assignment_history_select_staff" on public.delivery_assignment_history;
create policy "delivery_assignment_history_select_staff"
  on public.delivery_assignment_history for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "delivery_assignment_history_select_driver" on public.delivery_assignment_history;
create policy "delivery_assignment_history_select_driver"
  on public.delivery_assignment_history for select
  to authenticated
  using (
    public.is_delivery_staff()
    and driver_id = auth.uid()
    and public.is_assigned_delivery_staff(order_id)
  );

drop policy if exists "delivery_status_history_select_staff" on public.delivery_status_history;
create policy "delivery_status_history_select_staff"
  on public.delivery_status_history for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "delivery_status_history_select_driver" on public.delivery_status_history;
create policy "delivery_status_history_select_driver"
  on public.delivery_status_history for select
  to authenticated
  using (public.is_delivery_staff() and public.is_assigned_delivery_staff(order_id));

drop policy if exists "delivery_status_history_select_customer" on public.delivery_status_history;
create policy "delivery_status_history_select_customer"
  on public.delivery_status_history for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = delivery_status_history.order_id and o.user_id = auth.uid()
    )
  );

-- Orders, Order Items, Order Status History SELECT for currently eligible assigned driver only
drop policy if exists "orders_select_assigned_driver" on public.orders;
create policy "orders_select_assigned_driver"
  on public.orders for select
  to authenticated
  using (public.is_delivery_staff() and public.is_assigned_delivery_staff(id));

drop policy if exists "order_items_select_assigned_driver" on public.order_items;
create policy "order_items_select_assigned_driver"
  on public.order_items for select
  to authenticated
  using (public.is_delivery_staff() and public.is_assigned_delivery_staff(order_id));

drop policy if exists "order_status_history_select_assigned_driver" on public.order_status_history;
create policy "order_status_history_select_assigned_driver"
  on public.order_status_history for select
  to authenticated
  using (public.is_delivery_staff() and public.is_assigned_delivery_staff(order_id));

-- driver_locations SELECT for admin/staff & driver own rows (customer active-only policy stays intact)
drop policy if exists "driver_locations_select_staff" on public.driver_locations;
create policy "driver_locations_select_staff"
  on public.driver_locations for select
  to authenticated
  using (public.is_restaurant_staff());

drop policy if exists "driver_locations_select_own_driver" on public.driver_locations;
create policy "driver_locations_select_own_driver"
  on public.driver_locations for select
  to authenticated
  using (
    driver_id = auth.uid()
    and public.is_delivery_staff()
    and public.is_assigned_delivery_staff(order_id)
  );

-- 7. Atomic Assignment RPC
-- Consistent lock order: orders -> delivery_assignments -> delivery_staff_profiles
create or replace function public.assign_delivery_driver_atomic(
  p_order_id uuid,
  p_driver_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_notes text default null,
  p_estimated_distance_km numeric default null,
  p_estimated_eta_minutes integer default null
)
returns table (
  assigned boolean,
  code text,
  message text,
  assignment_id uuid,
  previous_driver_id uuid,
  action text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_existing public.delivery_assignments%rowtype;
  v_existing_found boolean := false;
  v_driver_profile public.profiles%rowtype;
  v_staff_row public.delivery_staff_profiles%rowtype;
  v_conflict_order uuid;
  v_assignment_id uuid;
  v_prev_driver uuid;
  v_action text;
  v_now timestamptz := now();
begin
  if p_order_id is null or p_driver_id is null then
    return query select false, 'INVALID_INPUT'::text, 'Order ID and driver ID are required.'::text, null::uuid, null::uuid, null::text;
    return;
  end if;

  -- Lock 1: target order row
  select * into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    return query select false, 'ORDER_NOT_FOUND'::text, 'Order was not found.'::text, null::uuid, null::uuid, null::text;
    return;
  end if;

  if v_order.status::text = 'placed' then
    return query select false, 'ORDER_NOT_ACCEPTED'::text,
      'Accept the order in the kitchen before assigning delivery staff.'::text,
      null::uuid, null::uuid, null::text;
    return;
  end if;

  if v_order.status::text not in ('accepted', 'preparing', 'ready_for_pickup') then
    return query select false, 'ORDER_NOT_ASSIGNABLE'::text,
      format('Orders in "%s" status cannot be assigned for delivery.', v_order.status::text),
      null::uuid, null::uuid, null::text;
    return;
  end if;

  -- Lock 2: existing delivery_assignments row (if any) before locking driver profile
  select * into v_existing
  from public.delivery_assignments da
  where da.order_id = p_order_id
  for update;
  v_existing_found := found;

  if v_existing_found then
    if v_existing.status in ('picked_up', 'out_for_delivery', 'reached_customer') then
      return query select false, 'REASSIGN_LOCKED_AFTER_PICKUP'::text,
        'Cannot reassign after the order has already been picked up.'::text,
        v_existing.id, v_existing.driver_id, null::text;
      return;
    end if;

    if v_existing.status = 'delivered' then
      return query select false, 'ORDER_ALREADY_DELIVERED'::text,
        'Order has already been delivered.'::text,
        v_existing.id, v_existing.driver_id, null::text;
      return;
    end if;

    if v_existing.driver_id = p_driver_id and v_existing.status in ('assigned', 'accepted', 'reached_restaurant') then
      return query select false, 'ALREADY_ASSIGNED'::text,
        'Order is already assigned to this delivery partner.'::text,
        v_existing.id, v_existing.driver_id, null::text;
      return;
    end if;
  end if;

  -- Validate canonical 'driver' role
  select * into v_driver_profile
  from public.profiles p
  where p.id = p_driver_id;

  if not found or v_driver_profile.role::text <> 'driver' then
    return query select false, 'INVALID_DELIVERY_STAFF'::text,
      'Selected user is not an active driver account.'::text,
      null::uuid, null::uuid, null::text;
    return;
  end if;

  insert into public.delivery_staff_profiles (user_id, is_active, availability_status)
  values (p_driver_id, true, 'available')
  on conflict (user_id) do nothing;

  -- Lock 3: driver profile row
  select * into v_staff_row
  from public.delivery_staff_profiles dsp
  where dsp.user_id = p_driver_id
  for update;

  if not v_staff_row.is_active then
    return query select false, 'STAFF_INACTIVE'::text,
      'This delivery staff account is currently deactivated.'::text,
      null::uuid, null::uuid, null::text;
    return;
  end if;

  if v_staff_row.availability_status = 'offline' then
    return query select false, 'STAFF_OFFLINE'::text,
      'Selected delivery staff member is currently offline.'::text,
      null::uuid, null::uuid, null::text;
    return;
  end if;

  select da.order_id into v_conflict_order
  from public.delivery_assignments da
  where da.driver_id = p_driver_id
    and da.order_id <> p_order_id
    and da.status in (
      'assigned',
      'accepted',
      'reached_restaurant',
      'picked_up',
      'out_for_delivery',
      'reached_customer'
    )
  limit 1;

  if v_conflict_order is not null then
    return query select false, 'DRIVER_BUSY'::text,
      'This delivery partner already has an active delivery assigned.'::text,
      null::uuid, null::uuid, null::text;
    return;
  end if;

  if v_existing_found then
    v_prev_driver := v_existing.driver_id;
    v_action := case when v_prev_driver is not null and v_prev_driver <> p_driver_id then 'reassigned' else 'assigned' end;

    update public.delivery_assignments
    set driver_id = p_driver_id,
        driver_name_snapshot = nullif(btrim(v_driver_profile.full_name), ''),
        assigned_by = p_actor_id,
        status = 'assigned',
        assigned_at = v_now,
        accepted_at = null,
        rejected_at = null,
        rejection_reason = null,
        reached_restaurant_at = null,
        picked_up_at = null,
        out_for_delivery_at = null,
        reached_customer_at = null,
        delivered_at = null,
        failed_at = null,
        failure_reason = null,
        cancelled_at = null,
        cancellation_reason = null,
        otp_expires_at = null,
        otp_verified_at = null,
        attempt_count = coalesce(attempt_count, 0) + 1,
        estimated_distance_km = coalesce(p_estimated_distance_km, estimated_distance_km),
        estimated_eta_minutes = coalesce(p_estimated_eta_minutes, estimated_eta_minutes),
        notes = coalesce(nullif(btrim(p_notes), ''), notes)
    where id = v_existing.id
    returning id into v_assignment_id;
  else
    v_prev_driver := null;
    v_action := 'assigned';

    insert into public.delivery_assignments (
      order_id,
      driver_id,
      driver_name_snapshot,
      assigned_by,
      status,
      assigned_at,
      attempt_count,
      estimated_distance_km,
      estimated_eta_minutes,
      notes
    )
    values (
      p_order_id,
      p_driver_id,
      nullif(btrim(v_driver_profile.full_name), ''),
      p_actor_id,
      'assigned',
      v_now,
      1,
      p_estimated_distance_km,
      p_estimated_eta_minutes,
      nullif(btrim(p_notes), '')
    )
    returning id into v_assignment_id;
  end if;

  -- Release previous driver (whether reassigned or stale active_order_id)
  if v_prev_driver is not null and v_prev_driver <> p_driver_id then
    update public.delivery_staff_profiles
    set availability_status = case
          when availability_status = 'offline' then 'offline'
          else 'available'
        end,
        active_order_id = null
    where user_id = v_prev_driver
      and active_order_id = p_order_id;
  end if;

  update public.delivery_staff_profiles
  set availability_status = 'busy',
      active_order_id = p_order_id,
      last_active_at = v_now
  where user_id = p_driver_id;

  insert into public.delivery_assignment_history (
    delivery_assignment_id,
    order_id,
    driver_id,
    previous_driver_id,
    action,
    actor_id,
    actor_role,
    reason,
    metadata
  ) values (
    v_assignment_id,
    p_order_id,
    p_driver_id,
    v_prev_driver,
    v_action,
    p_actor_id,
    coalesce(nullif(btrim(p_actor_role), ''), 'admin'),
    nullif(btrim(p_notes), ''),
    jsonb_build_object(
      'estimated_distance_km', p_estimated_distance_km,
      'estimated_eta_minutes', p_estimated_eta_minutes
    )
  );

  insert into public.delivery_status_history (
    delivery_assignment_id,
    order_id,
    old_status,
    new_status,
    actor_id,
    actor_role,
    note
  ) values (
    v_assignment_id,
    p_order_id,
    case when v_existing_found then v_existing.status else null end,
    'assigned',
    p_actor_id,
    coalesce(nullif(btrim(p_actor_role), ''), 'admin'),
    coalesce(nullif(btrim(p_notes), ''), format('Delivery %s to %s', v_action, coalesce(nullif(btrim(v_driver_profile.full_name), ''), 'delivery staff')))
  );

  return query select true, 'ASSIGNED'::text,
    format('Delivery partner %s successfully.', v_action),
    v_assignment_id, v_prev_driver, v_action;
end;
$$;

revoke all on function public.assign_delivery_driver_atomic(uuid, uuid, uuid, text, text, numeric, integer) from public, anon, authenticated;
grant execute on function public.assign_delivery_driver_atomic(uuid, uuid, uuid, text, text, numeric, integer) to service_role;

-- 8. Atomic OTP Verification & Delivery Completion RPC
-- Consistent lock order: orders -> delivery_assignments -> delivery_staff_profiles -> delivery_otp_secrets
-- Uses pgcrypto hmac(sha256) matching TypeScript hashDeliveryOtp() byte-for-byte.
create or replace function public.verify_and_complete_delivery_with_otp(
  p_order_id uuid,
  p_driver_id uuid,
  p_otp text,
  p_note text default null,
  p_latitude double precision default null,
  p_longitude double precision default null
)
returns table (
  completed boolean,
  code text,
  http_status integer,
  message text,
  attempts_remaining integer,
  old_order_status text,
  order_history_id uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order public.orders%rowtype;
  v_assignment public.delivery_assignments%rowtype;
  v_driver_profile public.profiles%rowtype;
  v_staff_row public.delivery_staff_profiles%rowtype;
  v_secret public.delivery_otp_secrets%rowtype;
  v_clean_otp text;
  v_computed_hash text;
  v_diff integer := 0;
  v_idx integer;
  v_next_attempts integer;
  v_remaining integer;
  v_collect_cod boolean;
  v_order_hist_id uuid;
  v_now timestamptz := now();
  v_safe_note text;
begin
  if p_order_id is null or p_driver_id is null then
    return query select false, 'INVALID_INPUT'::text, 400, 'Order ID and driver ID are required.'::text, null::integer, null::text, null::uuid;
    return;
  end if;

  v_clean_otp := btrim(coalesce(p_otp, ''));
  if v_clean_otp !~ '^\d{6}$' then
    return query select false, 'INVALID_OTP_FORMAT'::text, 400, 'Please enter the 6-digit delivery OTP.'::text, null::integer, null::text, null::uuid;
    return;
  end if;

  -- Lock 1: orders
  select * into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    return query select false, 'ORDER_NOT_FOUND'::text, 404, 'Associated order was not found.'::text, null::integer, null::text, null::uuid;
    return;
  end if;

  -- Lock 2: delivery_assignments
  select * into v_assignment
  from public.delivery_assignments da
  where da.order_id = p_order_id
  for update;

  if not found then
    return query select false, 'ASSIGNMENT_NOT_FOUND'::text, 404, 'Delivery assignment was not found.'::text, null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  -- Validate authenticated driver profile and assignment ownership
  select * into v_driver_profile
  from public.profiles p
  where p.id = p_driver_id;

  if not found or v_driver_profile.role::text <> 'driver' then
    return query select false, 'FORBIDDEN'::text, 403, 'Only authorized delivery staff can complete delivery.'::text, null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  if v_assignment.driver_id is distinct from p_driver_id then
    return query select false, 'FORBIDDEN_NOT_ASSIGNED_DRIVER'::text, 403, 'You can only complete deliveries assigned to you.'::text, null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  -- Lock 3: delivery_staff_profiles
  select * into v_staff_row
  from public.delivery_staff_profiles dsp
  where dsp.user_id = p_driver_id
  for update;

  if found and not v_staff_row.is_active then
    return query select false, 'STAFF_INACTIVE'::text, 403, 'Your delivery staff account is currently inactive.'::text, null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  if v_assignment.status <> 'reached_customer' then
    return query select false, 'INVALID_DELIVERY_TRANSITION'::text, 409,
      format('Cannot complete delivery from "%s" status. Mark "Reached Customer" first.', v_assignment.status),
      null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  if v_order.status::text <> 'out_for_delivery' then
    return query select false, 'ORDER_NOT_OUT_FOR_DELIVERY'::text, 409,
      format('Order status "%s" is not eligible for OTP delivery completion.', v_order.status::text),
      null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  -- Lock 4: delivery_otp_secrets
  select * into v_secret
  from public.delivery_otp_secrets s
  where s.delivery_assignment_id = v_assignment.id
  for update;

  if not found then
    return query select false, 'OTP_NOT_GENERATED'::text, 409, 'Delivery OTP is unavailable for this assignment.'::text, null::integer, v_order.status::text, null::uuid;
    return;
  end if;

  if v_secret.verified_at is not null then
    return query select false, 'OTP_ALREADY_USED'::text, 409, 'This delivery OTP has already been verified.'::text, 0, v_order.status::text, null::uuid;
    return;
  end if;

  if v_secret.expires_at <= v_now then
    return query select false, 'OTP_EXPIRED'::text, 410, 'Delivery OTP has expired. Contact restaurant admin for resolution.'::text, 0, v_order.status::text, null::uuid;
    return;
  end if;

  if v_secret.attempts >= v_secret.max_attempts then
    return query select false, 'OTP_ATTEMPTS_EXCEEDED'::text, 429, 'Maximum OTP verification attempts exceeded. Contact restaurant admin.'::text, 0, v_order.status::text, null::uuid;
    return;
  end if;

  v_computed_hash := encode(
    hmac(
      convert_to('cw-delivery-otp:' || v_clean_otp, 'UTF8'),
      convert_to(v_secret.otp_salt, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  if length(v_computed_hash) <> length(v_secret.otp_hash) then
    v_diff := 1;
  else
    for v_idx in 1..length(v_computed_hash) loop
      v_diff := v_diff | (ascii(substr(v_computed_hash, v_idx, 1)) # ascii(substr(v_secret.otp_hash, v_idx, 1)));
    end loop;
  end if;

  if v_diff <> 0 then
    v_next_attempts := v_secret.attempts + 1;
    v_remaining := greatest(0, v_secret.max_attempts - v_next_attempts);

    update public.delivery_otp_secrets
    set attempts = v_next_attempts
    where delivery_assignment_id = v_assignment.id;

    return query select false, 'INVALID_DELIVERY_OTP'::text, 400,
      case
        when v_remaining > 0 then format('Incorrect delivery OTP. %s attempt(s) remaining.', v_remaining)
        else 'Incorrect delivery OTP. Maximum attempts exceeded.'
      end,
      v_remaining, v_order.status::text, null::uuid;
    return;
  end if;

  -- Successful OTP validation: perform all completion updates atomically inside this single transaction
  v_safe_note := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_collect_cod := (v_order.payment_method::text = 'cod' and v_order.payment_status::text = 'cod_pending');

  update public.delivery_otp_secrets
  set verified_at = v_now
  where delivery_assignment_id = v_assignment.id;

  update public.delivery_assignments
  set status = 'delivered',
      delivered_at = v_now,
      otp_verified_at = v_now,
      delivery_proof_note = coalesce(v_safe_note, delivery_proof_note)
  where id = v_assignment.id;

  update public.orders
  set status = 'delivered',
      delivered_at = v_now,
      payment_status = case when v_collect_cod then 'cod_collected'::public.payment_status else payment_status end
  where id = v_order.id;

  if v_collect_cod then
    update public.payments
    set status = 'cod_collected'::public.payment_status
    where order_id = v_order.id
      and provider = 'cod'
      and status = 'cod_pending'::public.payment_status;
  end if;

  insert into public.order_status_history (
    order_id,
    old_status,
    new_status,
    actor_id,
    actor_role,
    note
  ) values (
    v_order.id,
    v_order.status,
    'delivered'::public.order_status,
    p_driver_id,
    'driver',
    'Delivered and verified via customer delivery OTP.'
  )
  returning id into v_order_hist_id;

  update public.delivery_staff_profiles
  set availability_status = case
        when availability_status = 'offline' then 'offline'
        else 'available'
      end,
      active_order_id = null,
      last_active_at = v_now
  where user_id = p_driver_id;

  insert into public.delivery_assignment_history (
    delivery_assignment_id,
    order_id,
    driver_id,
    previous_driver_id,
    action,
    actor_id,
    actor_role,
    reason
  ) values (
    v_assignment.id,
    v_order.id,
    p_driver_id,
    null,
    'completed',
    p_driver_id,
    'driver',
    coalesce(v_safe_note, 'Delivered with OTP verification')
  );

  insert into public.delivery_status_history (
    delivery_assignment_id,
    order_id,
    old_status,
    new_status,
    actor_id,
    actor_role,
    note,
    latitude,
    longitude
  ) values (
    v_assignment.id,
    v_order.id,
    v_assignment.status,
    'delivered',
    p_driver_id,
    'driver',
    coalesce(v_safe_note, 'Delivered and verified via OTP'),
    p_latitude,
    p_longitude
  );

  return query select true, 'DELIVERED'::text, 200,
    'Delivery completed and verified successfully.'::text,
    greatest(0, v_secret.max_attempts - v_secret.attempts),
    v_order.status::text,
    v_order_hist_id;
end;
$$;

revoke all on function public.verify_and_complete_delivery_with_otp(uuid, uuid, text, text, double precision, double precision) from public, anon, authenticated;
grant execute on function public.verify_and_complete_delivery_with_otp(uuid, uuid, text, text, double precision, double precision) to service_role;

-- 9. Add delivery tables to supabase_realtime publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'delivery_assignments'
    ) then
      alter publication supabase_realtime add table public.delivery_assignments;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'delivery_status_history'
    ) then
      alter publication supabase_realtime add table public.delivery_status_history;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'delivery_staff_profiles'
    ) then
      alter publication supabase_realtime add table public.delivery_staff_profiles;
    end if;
  end if;
end $$;
