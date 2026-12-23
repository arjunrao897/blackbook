-- Run once as the private server connection role, before starting the app.
-- The owner can write. Browser-facing roles get no direct access.
begin;
create table if not exists public.bb_sessions (
  id text primary key, owner text not null, expires bigint not null
);
create table if not exists public.bb_books (
  owner text primary key, revision integer not null, content text not null
);
alter table public.bb_sessions enable row level security;
alter table public.bb_books enable row level security;
revoke all on public.bb_sessions, public.bb_books from public, anon, authenticated;
commit;
