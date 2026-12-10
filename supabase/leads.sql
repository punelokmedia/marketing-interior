create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  phone text not null,
  message text not null default '',
  source text not null,
  page_url text not null default '',
  whatsapp_updates boolean not null default false
);

alter table public.leads enable row level security;
revoke all on table public.leads from anon, authenticated;
grant insert on table public.leads to service_role;
grant select (id) on table public.leads to service_role;

create table if not exists public.lead_rate_limits (
  client_key text primary key,
  expires_at timestamptz not null,
  attempts integer not null
);

create index if not exists lead_rate_limits_expiry on public.lead_rate_limits (expires_at);
alter table public.lead_rate_limits enable row level security;
revoke all on public.lead_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.lead_rate_limits to service_role;

create or replace function public.allow_lead_attempt(client_key text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  attempt_time timestamptz := statement_timestamp();
  accepted integer;
begin
  delete from public.lead_rate_limits where expires_at <= attempt_time;

  insert into public.lead_rate_limits as rate (client_key, expires_at, attempts)
  values ($1, attempt_time + interval '10 minutes', 1)
  on conflict on constraint lead_rate_limits_pkey do update
    set attempts = rate.attempts + 1
    where rate.attempts < 8
  returning attempts into accepted;

  return accepted is not null;
end;
$$;

revoke all on function public.allow_lead_attempt(text) from public, anon, authenticated;
grant execute on function public.allow_lead_attempt(text) to service_role;
