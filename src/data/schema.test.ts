import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';

// Runs the real schema in a real Postgres, with a stand-in for Supabase's auth schema.
const db = new PGlite({ extensions: { pgcrypto } });
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const SUP = id(1), BR1 = id(2), BR2 = id(3), STRANGER = id(4);

async function as<T = Record<string, unknown>>(uid: string | null, sql: string, args: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, args)).rows;
  });
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema extensions; create extension pgcrypto schema extensions;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, instance_id uuid, aud text, role text, email text unique,
      encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
      created_at timestamptz, updated_at timestamptz, confirmation_token text, recovery_token text,
      email_change text, email_change_token_new text);
    create table auth.identities (id uuid primary key, user_id uuid references auth.users, provider_id text, provider text,
      identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    -- Supabase grants everything by default; the schema has to take it back.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;`);
  await db.exec(readFileSync('supabase/1_schema.sql', 'utf8'));
  await db.exec(readFileSync('supabase/2_packing_list.sql', 'utf8'));
  await db.exec(readFileSync('supabase/2_packing_list.sql', 'utf8')); // running it twice is harmless
  await db.exec(readFileSync('supabase/3_finished.sql', 'utf8'));
  await db.exec(readFileSync('supabase/3_finished.sql', 'utf8'));
  await db.exec(`
    insert into auth.users (id) values ('${SUP}'), ('${BR1}'), ('${BR2}'), ('${STRANGER}');
    insert into profiles (id, username, role) values
      ('${SUP}','t-sup','supervisor'), ('${BR1}','t-br1','seller'), ('${BR2}','t-br2','seller');`);
});

test('upload adds and updates books, and undo keeps later corrections', async () => {
  await as(SUP, `select apply_import('a.xlsx', $1)`, [JSON.stringify([
    { no: 1, patch: { title: 'أ', price: 30, slot: 'N-T1-01' } }, { no: 2, patch: { title: 'ب', price: 40 } }])]);
  const [{ id: second }] = await as<{ id: number }>(SUP, `select apply_import('b.xlsx', $1) as id`, [JSON.stringify([
    { no: 1, patch: { price: 25, available: false, updated_at: '1999-01-01' } }, { no: 2, patch: { price: 35 } }, { no: 3, patch: { title: 'ج' } }])]);
  expect(await as(BR1, `select no, price::float, available, slot from books order by no`)).toEqual([
    { no: 1, price: 25, available: false, slot: 'N-T1-01' }, { no: 2, price: 35, available: true, slot: null }, { no: 3, price: null, available: true, slot: null }]);
  await as(SUP, `update books set price = 33 where no = 2`);
  await as(SUP, `select undo_import($1)`, [second]);
  expect(await as(SUP, `select no, price::float, available from books order by no`)).toEqual([
    { no: 1, price: 30, available: true }, { no: 2, price: 33, available: true }]);
  await expect(as(SUP, `select undo_import($1)`, [second])).rejects.toThrow('already undone');
});

test('packing-list details and hiding go through an upload and come back with undo', async () => {
  const [{ id }] = await as<{ id: number }>(SUP, `select apply_import('p.xlsx', $1) as id`, [JSON.stringify([
    { no: 1, patch: { carton: '1_2', warehouse_qty: 68, parcel: '102_103' } }, { no: 2, patch: { listed: false } }])]);
  expect(await as(BR1, `select no, carton, warehouse_qty, parcel, listed from books order by no`)).toEqual([
    { no: 1, carton: '1_2', warehouse_qty: 68, parcel: '102_103', listed: true }, { no: 2, carton: null, warehouse_qty: null, parcel: null, listed: false }]);
  await as(SUP, `select undo_import($1)`, [id]);
  expect(await as(SUP, `select count(*)::int as n from books where listed and carton is null`)).toEqual([{ n: 2 }]);
});

test('one bad row cancels the whole upload', async () => {
  await expect(as(SUP, `select apply_import('x', $1)`, [JSON.stringify([
    { no: 1, patch: { price: 1 } }, { no: 2, patch: { slot: 'Z-9' } }])])).rejects.toThrow();
  expect(await as(SUP, `select price::float from books where no = 1`)).toEqual([{ price: 30 }]);
});

test('sellers read books and cannot change them', async () => {
  expect(await as(BR1, `update books set price = 1 returning no`)).toEqual([]);
  await expect(as(BR1, `insert into books (no, title) values (9, 'x')`)).rejects.toThrow();
  await expect(as(BR1, `select apply_import('x', '[]')`)).rejects.toThrow('supervisors only');
  expect(await as(BR1, `select * from imports`)).toEqual([]);
});

test('outsiders see nothing', async () => {
  for (const t of ['books', 'profiles', 'tasks', 'task_marks', 'imports']) {
    await expect(as(null, `select * from ${t}`)).rejects.toThrow('permission denied');
    expect(await as(STRANGER, `select * from ${t}`)).toEqual([]);
  }
});

test('nobody can promote themself', async () => {
  await expect(as(BR1, `update profiles set role = 'supervisor' where id = $1`, [BR1])).rejects.toThrow('permission denied');
  expect(await as(BR1, `update profiles set display_name = 'سارة' where id = $1 returning display_name`, [BR1])).toHaveLength(1);
  expect(await as(BR1, `update profiles set display_name = 'هاك' where id = $1 returning id`, [BR2])).toEqual([]);
});

test('a note reaches only the person it is for, and each person ticks their own', async () => {
  await as(SUP, `insert into tasks (kind, body, assigned_to) values ('note', 'للجميع', null), ('check', 'لواحد', $1)`, [BR1]);
  expect(await as(BR1, `select body from tasks order by id`)).toHaveLength(2);
  expect(await as(BR2, `select body from tasks`)).toEqual([{ body: 'للجميع' }]);
  await as(BR1, `insert into task_marks (task_id, work_date) select id, '2026-12-10' from tasks`);
  await expect(as(BR2, `insert into task_marks (task_id, work_date) values (2, '2026-12-10')`)).rejects.toThrow();
  await expect(as(BR2, `insert into task_marks (task_id, user_id, work_date) values (1, $1, '2026-12-11')`, [BR1])).rejects.toThrow();
  expect(await as(BR2, `select * from task_marks`)).toEqual([]);
  expect(await as(SUP, `select * from task_marks`)).toHaveLength(2);
});

test('«منتهي» is off for every book until a supervisor sets it; sellers cannot', async () => {
  await as(SUP, `select apply_import('f.xlsx', $1)`, [JSON.stringify([{ no: 9, patch: { title: 'ط' } }])]);
  expect(await as(SUP, `select coalesce(finished, false) as finished from books where no = 9`)).toEqual([{ finished: false }]);
  await as(BR1, `update books set finished = true where no = 9`);
  expect(await as(SUP, `select coalesce(finished, false) as finished from books where no = 9`)).toEqual([{ finished: false }]);
  await as(SUP, `update books set finished = true where no = 9`);
  expect(await as(BR1, `select finished from books where no = 9`)).toEqual([{ finished: true }]);
});
