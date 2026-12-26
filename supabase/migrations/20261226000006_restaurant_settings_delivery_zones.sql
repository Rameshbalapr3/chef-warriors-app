-- ============================================================================
-- Chef Warriors Platform - Restaurant Settings & Delivery Zones Extension
-- Prepared locally for review; DO NOT push without approval.
-- Adds GST number, restaurant active flag, holiday closures / special hours,
-- delivery toggle, prep/delivery time estimates, structured delivery zones,
-- and adds restaurant_settings to supabase_realtime.
-- ============================================================================

alter table public.restaurant_settings
  add column if not exists gst_number text,
  add column if not exists is_active boolean not null default true,
  add column if not exists delivery_enabled boolean not null default true,
  add column if not exists estimated_prep_minutes integer not null default 20 check (estimated_prep_minutes > 0),
  add column if not exists estimated_delivery_minutes integer not null default 35 check (estimated_delivery_minutes > 0),
  add column if not exists holiday_closures jsonb not null default '[]'::jsonb,
  add column if not exists delivery_zones jsonb not null default '[]'::jsonb;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'restaurant_settings'
    ) then
      alter publication supabase_realtime add table public.restaurant_settings;
    end if;
  end if;
end $$;
