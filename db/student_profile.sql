-- Run once in the Neon SQL Editor after the Better Auth migration.
create table if not exists student_profile (
  user_id text primary key references "user"(id) on delete cascade,
  study_class text not null check (study_class in ('11th', '12th', 'dropper')),
  exam text not null check (exam in ('jee', 'neet', 'boards')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
