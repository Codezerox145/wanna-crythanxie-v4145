-- WANNA-CRY THANXIEE encrypted persistence table.
-- Run this once in Supabase Dashboard > SQL Editor.
create table if not exists public.app_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_kv enable row level security;
revoke all on table public.app_kv from public, anon, authenticated;
grant all on table public.app_kv to service_role;

comment on table public.app_kv is
  'Server-only encrypted key/value records for WANNA-CRY THANXIEE platform, bot settings and Baileys auth backups.';
