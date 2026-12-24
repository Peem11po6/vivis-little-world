-- Supabase SQL Editor: run this once after creating your Supabase project.
create table if not exists public.vivi_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author text not null check (char_length(author) between 1 and 60),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 12000),
  created_at timestamptz not null default now()
);
create index if not exists vivi_letters_user_created_idx
  on public.vivi_letters(user_id, created_at desc);
alter table public.vivi_letters enable row level security;
drop policy if exists "Users can read their own Vivi letters" on public.vivi_letters;
create policy "Users can read their own Vivi letters"
  on public.vivi_letters for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users can create their own Vivi letters" on public.vivi_letters;
create policy "Users can create their own Vivi letters"
  on public.vivi_letters for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own Vivi letters" on public.vivi_letters;
create policy "Users can delete their own Vivi letters"
  on public.vivi_letters for delete to authenticated
  using (auth.uid() = user_id);
