-- Second step, after 1_schema.sql: what the booth packing list adds. Safe to run twice; it deletes nothing.

alter table public.books
  add column if not exists carton        text check (char_length(carton) <= 60),
  add column if not exists warehouse_qty integer check (warehouse_qty >= 0),
  add column if not exists parcel        text check (char_length(parcel) <= 60),
  add column if not exists listed        boolean not null default true;  -- false: kept, but not shown to sellers

-- The whole file is applied or none of it. `p_changes` is [{no, patch: {column: value}}].
create or replace function public.apply_import(p_file_name text, p_changes jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  allowed constant text[] := array['title','author','genre','kind','price','available','qty','slot',
                                   'description','cover_url','isbn','pages','year','publisher','tk',
                                   'carton','warehouse_qty','parcel','listed'];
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
        year = nxt.year, publisher = nxt.publisher, tk = nxt.tk,
        carton = nxt.carton, warehouse_qty = nxt.warehouse_qty, parcel = nxt.parcel, listed = nxt.listed
      where b.no = v_no;
    else
      v_before := null;
      nxt := jsonb_populate_record(null::public.books,
        '{"available": true, "listed": true}'::jsonb || v_patch || jsonb_build_object('no', v_no, 'updated_at', now()));
      insert into public.books select nxt.*;
    end if;
    log := array_append(log, jsonb_build_object('no', v_no, 'before', v_before, 'patch', v_patch));
  end loop;
  insert into public.imports (file_name, changes) values (left(p_file_name, 200), to_jsonb(log)) returning id into new_id;
  return new_id;
end $$;

-- Puts back only the values that are still as the upload left them: a later correction survives.
create or replace function public.undo_import(p_id bigint) returns void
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
      year = nxt.year, publisher = nxt.publisher, tk = nxt.tk,
        carton = nxt.carton, warehouse_qty = nxt.warehouse_qty, parcel = nxt.parcel, listed = nxt.listed
    where b.no = cur.no;
  end loop;
  update public.imports set undone_at = now() where id = p_id;
end $$;
