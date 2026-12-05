create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  anon_id text,
  display_name text not null check (char_length(trim(display_name)) between 2 and 20),
  text text not null,
  reply_to_id uuid references public.chat_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  is_admin boolean not null default false,
  constraint chat_messages_text_length check (
    (deleted_at is not null and text = '')
    or char_length(trim(text)) between 1 and 500
  ),
  constraint chat_messages_identity check (is_admin or anon_id is not null)
);

create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  anon_id text not null,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🥰', '😮', '😢', '🎉', '🔥', '🙏', '👏', '🤔', '✅')),
  created_at timestamptz not null default now(),
  primary key (message_id, anon_id, emoji)
);

create table if not exists public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at desc);
create index if not exists chat_messages_anon_id_created_at_idx
  on public.chat_messages (anon_id, created_at desc);
create index if not exists chat_reactions_message_id_idx
  on public.chat_reactions (message_id);
create index if not exists chat_reports_created_at_idx
  on public.chat_reports (created_at desc);

alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;
alter table public.chat_reports enable row level security;

revoke all on public.chat_messages, public.chat_reactions, public.chat_reports
  from anon, authenticated;
grant select on public.chat_messages, public.chat_reactions to anon, authenticated;
grant select, insert, update, delete on public.chat_messages, public.chat_reactions to service_role;
grant select, insert, update, delete on public.chat_reports to service_role;

drop policy if exists "Chat messages are visible to everyone" on public.chat_messages;
create policy "Chat messages are visible to everyone"
  on public.chat_messages for select to anon, authenticated using (true);

drop policy if exists "Chat reactions are visible to everyone" on public.chat_reactions;
create policy "Chat reactions are visible to everyone"
  on public.chat_reactions for select to anon, authenticated using (true);

drop policy if exists "Chat messages are managed by the server" on public.chat_messages;
drop policy if exists "Chat reactions are managed by the server" on public.chat_reactions;
drop policy if exists "Chat reports are private" on public.chat_reports;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    execute 'alter publication supabase_realtime add table public.chat_messages';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_reactions'
  ) then
    execute 'alter publication supabase_realtime add table public.chat_reactions';
  end if;
end
$$;
