-- The Website Cloner (an internal sales tool that was never enabled for a
-- church install) was removed from the platform in 2.0.0. Its only table goes
-- with it. CASCADE removes the policies and index created in
-- 20260616050000_site_previews.sql and 20260624000000_lock_integration_secrets.sql.
-- Idempotent: safe on a database that never had the table.
drop table if exists public.site_previews cascade;
