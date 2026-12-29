-- ============================================================================
-- Chef Warriors Platform - Atomic Coupon Redemption Table & RPC
-- Prepared locally for review; DO NOT push without approval.
-- Prevents concurrent checkout race conditions from exceeding max_total_uses
-- or max_uses_per_user, and prevents false rejections when peer requests race.
-- ============================================================================

create table if not exists public.coupon_redemptions (
  order_id uuid primary key references public.orders(id) on delete cascade,
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_coupon_redemptions_user_coupon
  on public.coupon_redemptions(user_id, coupon_id);

alter table public.coupon_redemptions enable row level security;
revoke all on table public.coupon_redemptions from public, anon, authenticated;
grant select, insert, update, delete on table public.coupon_redemptions to service_role;

-- Backfill historical active/completed coupon orders so per-user caps remain accurate
insert into public.coupon_redemptions (order_id, coupon_id, user_id, created_at)
select o.id, o.coupon_id, o.user_id, o.placed_at
from public.orders o
where o.coupon_id is not null
  and o.status not in ('cancelled', 'rejected', 'payment_failed')
on conflict (order_id) do nothing;

create or replace function public.redeem_coupon_for_order(
  p_coupon_id uuid,
  p_user_id uuid,
  p_order_id uuid
)
returns table (
  redeemed boolean,
  code text,
  message text,
  new_uses integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons%rowtype;
  v_order record;
  v_prior_user_uses integer;
  v_updated_uses integer;
begin
  if p_coupon_id is null or p_user_id is null or p_order_id is null then
    return query select false, 'INVALID_COUPON_REDEMPTION'::text, 'Coupon, user, and order IDs are required.'::text, null::integer;
    return;
  end if;

  -- Row-level lock serializes all concurrent redemption attempts for this coupon
  select *
  into v_coupon
  from public.coupons c
  where c.id = p_coupon_id
  for update;

  if not found then
    return query select false, 'INVALID_COUPON'::text, 'Promo code no longer exists.'::text, null::integer;
    return;
  end if;

  if not v_coupon.is_active then
    return query select false, 'COUPON_NOT_APPLICABLE'::text, 'This promo code is no longer active.'::text, v_coupon.current_uses;
    return;
  end if;

  if now() < v_coupon.valid_from or now() > v_coupon.valid_until then
    return query select false, 'COUPON_NOT_APPLICABLE'::text, 'This promo code has expired.'::text, v_coupon.current_uses;
    return;
  end if;

  -- Idempotency guard if this order already recorded its coupon redemption
  if exists (select 1 from public.coupon_redemptions cr where cr.order_id = p_order_id) then
    return query select true, 'REDEEMED'::text, 'Promo code already redeemed for this order.'::text, v_coupon.current_uses;
    return;
  end if;

  if v_coupon.max_total_uses is not null and v_coupon.current_uses >= v_coupon.max_total_uses then
    return query select false, 'COUPON_LIMIT_REACHED'::text, 'This promo code has reached its usage limit.'::text, v_coupon.current_uses;
    return;
  end if;

  select o.id, o.user_id, o.coupon_id, o.status
  into v_order
  from public.orders o
  where o.id = p_order_id
    and o.user_id = p_user_id
    and o.coupon_id = p_coupon_id;

  if not found then
    return query select false, 'ORDER_NOT_FOUND'::text, 'Associated order was not found for coupon redemption.'::text, v_coupon.current_uses;
    return;
  end if;

  select count(*)::integer
  into v_prior_user_uses
  from public.coupon_redemptions cr
  join public.orders o on o.id = cr.order_id
  where cr.user_id = p_user_id
    and cr.coupon_id = p_coupon_id
    and cr.order_id <> p_order_id
    and o.status not in ('cancelled', 'rejected', 'payment_failed');

  if v_prior_user_uses >= v_coupon.max_uses_per_user then
    return query select false, 'USER_COUPON_LIMIT_REACHED'::text, 'You have already used this promo code the maximum allowed times.'::text, v_coupon.current_uses;
    return;
  end if;

  insert into public.coupon_redemptions (order_id, coupon_id, user_id)
  values (p_order_id, p_coupon_id, p_user_id);

  update public.coupons
  set current_uses = current_uses + 1
  where id = p_coupon_id
    and (max_total_uses is null or current_uses < max_total_uses)
  returning coupons.current_uses into v_updated_uses;

  if not found then
    delete from public.coupon_redemptions where order_id = p_order_id;
    return query select false, 'COUPON_LIMIT_REACHED'::text, 'This promo code has reached its usage limit.'::text, v_coupon.current_uses;
    return;
  end if;

  return query select true, 'REDEEMED'::text, 'Promo code redeemed successfully.'::text, v_updated_uses;
end;
$$;

revoke all on function public.redeem_coupon_for_order(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.redeem_coupon_for_order(uuid, uuid, uuid) to service_role;
