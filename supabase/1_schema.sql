-- Book finder for booth A60. Run once, whole, in the Supabase SQL Editor of a NEW project.
-- RLS is the only boundary: the publishable key ships inside the page.

create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  username       text not null unique,
  role           text not null check (role in ('supervisor', 'seller')),
  display_name   text check (char_length(display_name) between 2 and 40),
  favorite_genre text check (char_length(favorite_genre) <= 60),
  welcomed_at    timestamptz
);

create table public.books (
  no          integer primary key check (no > 0),
  title       text not null check (char_length(title) between 1 and 300),
  author      text,
  genre       text,
  kind        text,
  price       numeric(8, 2) check (price >= 0),
  available   boolean not null default true,
  qty         integer check (qty >= 0),
  slot        text check (slot ~ '^([NFR]-(T[1-3]|L[12])-[0-9]{2}|W[1-4]-R[1-5]-0[1-9]|S[1-4]-[0-9]{2})$'),
  description text,
  cover_url   text check (cover_url ~ '^https://'),
  isbn        text,
  pages       integer,
  year        integer,
  publisher   text,
  tk          text,
  updated_at  timestamptz not null default now()
);

create table public.imports (
  id         bigint generated always as identity primary key,
  file_name  text not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references public.profiles (id),
  changes    jsonb not null,   -- [{no, before: {..} | null, patch: {..}}]
  row_count  integer generated always as (jsonb_array_length(changes)) stored,
  undone_at  timestamptz
);

-- A note is read; a check is done. Both are ticked once per person per day.
create table public.tasks (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('note', 'check')),
  body        text not null check (char_length(body) between 1 and 1000),
  assigned_to uuid references public.profiles (id) on delete cascade, -- null = every seller
  on_date     date,                                                   -- null = every day
  active      boolean not null default true,
  created_by  uuid not null default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now()
);

create table public.task_marks (
  task_id   bigint not null references public.tasks (id) on delete cascade,
  user_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  work_date date not null,
  marked_at timestamptz not null default now(),
  primary key (task_id, user_id, work_date)
);

-- ---------------------------------------------------------------- helpers

create function public.my_role() returns text
language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = auth.uid() $$;

create function public.touch_book() returns trigger
language plpgsql set search_path = '' as
$$ begin new.updated_at := now(); return new; end $$;

create trigger books_touch before update on public.books
for each row execute function public.touch_book();

-- ---------------------------------------------------------------- access

alter table public.profiles   enable row level security;
alter table public.books      enable row level security;
alter table public.imports    enable row level security;
alter table public.tasks      enable row level security;
alter table public.task_marks enable row level security;

revoke all on public.profiles, public.books, public.imports, public.tasks, public.task_marks from anon, authenticated;
grant select on public.profiles to authenticated;
-- A person may rename themself; nobody can change a role or a username from the page.
grant update (display_name, favorite_genre, welcomed_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.books to authenticated;
grant select, insert, update on public.imports to authenticated;
grant select, insert, update on public.tasks to authenticated;
grant select, insert, delete on public.task_marks to authenticated;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.my_role()) = 'supervisor');
create policy profiles_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- my_role() is null for an account without a profile, so a stranger who signs up sees nothing.
create policy books_read on public.books for select to authenticated
  using ((select public.my_role()) is not null);
create policy books_write on public.books for all to authenticated
  using ((select public.my_role()) = 'supervisor') with check ((select public.my_role()) = 'supervisor');

create policy imports_all on public.imports for all to authenticated
  using ((select public.my_role()) = 'supervisor') with check ((select public.my_role()) = 'supervisor');

create policy tasks_staff on public.tasks for all to authenticated
  using ((select public.my_role()) = 'supervisor') with check ((select public.my_role()) = 'supervisor');
create policy tasks_seller on public.tasks for select to authenticated
  using (active and (select public.my_role()) = 'seller' and (assigned_to is null or assigned_to = (select auth.uid())));

create policy marks_read on public.task_marks for select to authenticated
  using (user_id = (select auth.uid()) or (select public.my_role()) = 'supervisor');
create policy marks_add on public.task_marks for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.tasks t where t.id = task_id));
create policy marks_remove on public.task_marks for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- Excel upload

-- The whole file is applied or none of it. `p_changes` is [{no, patch: {column: value}}].
create function public.apply_import(p_file_name text, p_changes jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  allowed constant text[] := array['title','author','genre','kind','price','available','qty','slot',
                                   'description','cover_url','isbn','pages','year','publisher','tk'];
  item jsonb; v_patch jsonb; v_before jsonb; v_no integer;
  cur public.books; nxt public.books;
  log jsonb[] := '{}'; new_id bigint;
begin
  if public.my_role() is distinct from 'supervisor' then
    raise exception 'supervisors only' using errcode = '42501';
  end if;
  for item in select value from jsonb_array_elements(p_changes) loop
    v_no := (item ->> 'no')::integer;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}') into v_patch
      from jsonb_each(item -> 'patch') e where e.key = any (allowed);
    select * into cur from public.books b where b.no = v_no for update;
    if found then
      select coalesce(jsonb_object_agg(x.k, to_jsonb(cur) -> x.k), '{}') into v_before
        from jsonb_object_keys(v_patch) as x(k);
      nxt := jsonb_populate_record(cur, v_patch);
      update public.books b set title = nxt.title, author = nxt.author, genre = nxt.genre, kind = nxt.kind,
        price = nxt.price, available = nxt.available, qty = nxt.qty, slot = nxt.slot,
        description = nxt.description, cover_url = nxt.cover_url, isbn = nxt.isbn, pages = nxt.pages,
        year = nxt.year, publisher = nxt.publisher, tk = nxt.tk
      where b.no = v_no;
    else
      v_before := null;
      nxt := jsonb_populate_record(null::public.books,
        '{"available": true}'::jsonb || v_patch || jsonb_build_object('no', v_no, 'updated_at', now()));
      insert into public.books select nxt.*;
    end if;
    log := array_append(log, jsonb_build_object('no', v_no, 'before', v_before, 'patch', v_patch));
  end loop;
  insert into public.imports (file_name, changes) values (left(p_file_name, 200), to_jsonb(log)) returning id into new_id;
  return new_id;
end $$;

-- Puts back only the values that are still as the upload left them: a later correction survives.
create function public.undo_import(p_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  imp public.imports; item jsonb; v_back jsonb; cur public.books; nxt public.books;
begin
  if public.my_role() is distinct from 'supervisor' then
    raise exception 'supervisors only' using errcode = '42501';
  end if;
  select * into imp from public.imports where id = p_id and undone_at is null for update;
  if not found then raise exception 'already undone'; end if;
  for item in select value from jsonb_array_elements(imp.changes) loop
    select * into cur from public.books b where b.no = (item ->> 'no')::integer for update;
    if not found then continue; end if;
    if jsonb_typeof(item -> 'before') = 'null' then
      delete from public.books b where b.no = cur.no;
      continue;
    end if;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}') into v_back
      from jsonb_each(item -> 'before') e
      where to_jsonb(cur) -> e.key = item -> 'patch' -> e.key;
    nxt := jsonb_populate_record(cur, v_back);
    update public.books b set title = nxt.title, author = nxt.author, genre = nxt.genre, kind = nxt.kind,
      price = nxt.price, available = nxt.available, qty = nxt.qty, slot = nxt.slot,
      description = nxt.description, cover_url = nxt.cover_url, isbn = nxt.isbn, pages = nxt.pages,
      year = nxt.year, publisher = nxt.publisher, tk = nxt.tk
    where b.no = cur.no;
  end loop;
  update public.imports set undone_at = now() where id = p_id;
end $$;

revoke execute on function public.my_role(), public.apply_import(text, jsonb), public.undo_import(bigint) from public, anon;
grant execute on function public.my_role(), public.apply_import(text, jsonb), public.undo_import(bigint) to authenticated;
