-- À exécuter une seule fois dans Supabase > SQL Editor.
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  author text,
  pages integer check (pages is null or pages >= 0),
  genre text,
  status text not null default 'a_lire' check (status in ('a_lire','en_cours','lu')),
  rating integer check (rating is null or rating between 1 and 5),
  started_on date,
  finished_on date,
  cover_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.books enable row level security;

drop policy if exists "Read own books" on public.books;
create policy "Read own books" on public.books for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Insert own books" on public.books;
create policy "Insert own books" on public.books for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Update own books" on public.books;
create policy "Update own books" on public.books for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Delete own books" on public.books;
create policy "Delete own books" on public.books for delete to authenticated using (auth.uid() = user_id);

create index if not exists books_user_id_created_at_idx on public.books(user_id, created_at desc);
