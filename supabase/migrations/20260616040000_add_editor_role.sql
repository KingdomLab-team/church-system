-- Phase 1: locked-down "Church Editor" role.
--
-- Adds the `editor` value to the app_role enum. This must live in its own
-- migration because Postgres does not allow a newly added enum value to be
-- USED in the same transaction that adds it; the content policies that
-- reference 'editor' are in the following migration.

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'editor';
