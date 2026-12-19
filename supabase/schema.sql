-- Nexora Host 2.0 private workspace schema.
-- Backend-only access: never put the Supabase service-role key in browser code.
create extension if not exists pgcrypto;

create table if not exists public.host_servers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'minecraft' check (kind in ('minecraft','vps')),
  status text not null default 'provisioning',
  provider text not null default 'pterodactyl',
  provider_server_id bigint,
  provider_identifier text,
  node_name text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.server_memberships (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.host_servers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_email text not null,
  created_at timestamptz not null default now(),
  unique(server_id,user_id)
);

create table if not exists public.server_permissions (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.server_memberships(id) on delete cascade,
  permission text not null,
  created_at timestamptz not null default now(),
  unique(membership_id,permission)
);

create index if not exists host_servers_created_by_idx on public.host_servers(created_by);
create index if not exists server_memberships_user_idx on public.server_memberships(user_id);
create index if not exists server_memberships_server_idx on public.server_memberships(server_id);
create index if not exists server_permissions_membership_idx on public.server_permissions(membership_id);

alter table public.host_servers enable row level security;
alter table public.server_memberships enable row level security;
alter table public.server_permissions enable row level security;

-- Browser clients cannot query or mutate these tables directly. The API uses
-- the service role only after authenticating and checking Owner/membership permissions.
revoke all on public.host_servers from anon, authenticated;
revoke all on public.server_memberships from anon, authenticated;
revoke all on public.server_permissions from anon, authenticated;
