-- Run this ONCE in the Neon SQL Editor, AFTER running the Better Auth migration
-- (it needs the "user" table that the migration creates).
create table if not exists subscription (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null references "user"(id) on delete cascade,
  plan               text not null,
  status             text not null default 'active'
                     check (status in ('active', 'canceled', 'expired')),
  current_period_end timestamptz,
  payment_ref        text,
  created_at         timestamptz not null default now()
);
create index if not exists subscription_user_idx on subscription (user_id);
