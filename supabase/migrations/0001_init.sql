-- Agent Workbench schema. Accessed only server-side with the service role key.
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text not null default 'running'
    check (status in ('running', 'busy', 'awaiting_approval', 'done', 'failed')),
  messages jsonb not null default '[]'::jsonb,   -- full Claude conversation, appended unchanged
  pending jsonb,                                  -- tool calls waiting for approval
  container_id text,                              -- code execution container to reuse
  turns int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_updated_idx on public.tasks (updated_at desc);

create table if not exists public.files (
  name text primary key,
  content text not null,
  updated_at timestamptz not null default now()
);

-- Lock both tables to the service role: RLS on, no policies.
alter table public.tasks enable row level security;
alter table public.files enable row level security;
