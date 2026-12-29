-- ============================================================================
-- Chef Warriors Platform - Phase B1.10 Fix: Explicit service_role Grants
-- Ensures service_role can access delivery operational & audit tables
-- created in 20261229000008 (audit tables remain UPDATE-immutable via triggers).
-- ============================================================================

grant select, insert, update, delete on table public.delivery_staff_profiles to service_role;
grant select, insert, update, delete on table public.delivery_assignment_history to service_role;
grant select, insert, update, delete on table public.delivery_status_history to service_role;
