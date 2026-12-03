import { createClient } from '@supabase/supabase-js';
import type { Book, ImportLog, Mark, Profile, Task } from '../types';
import { Ended, Shown, type Api } from './api';
import { steadyFetch } from './net';

const BOOK = '*'; // whatever the database has, so the page works before and after it is extended
const PROFILE = 'id,username,role,display_name,favorite_genre,welcomed_at';
const CACHE_KEY = 'rbf-me';

export function supabaseApi(url: string, key: string): Api {
  const db = createClient(url, key, { global: { fetch: steadyFetch() } });
  let ended = () => {};
  let leaving = false;
  db.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT' && !leaving) ended(); });

  const weak = () => new Shown('الاتصال ضعيف. جرّب مرة ثانية بعد لحظات.');
  const unreachable = (e: { name?: string } | null | undefined) => e?.name === 'AuthRetryableFetchError';
  /** Asks the server whether the sign-in still stands. A weak network must never sign anybody out. */
  let checking: Promise<void> | null = null;
  const check = () => (checking ??= db.auth.refreshSession().then(({ error }) => { if (error && !unreachable(error)) ended(); }).catch(() => {}).finally(() => { checking = null; }));

  function ok<T>(r: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
    if (r.error) {
      const { code, message } = r.error;
      // A signed-in person always has the table itself, so this refusal means the request went out with no valid session.
      if (code === 'PGRST301' || code === 'PGRST303' || (code === '42501' && /permission denied for (table|function)/.test(message))) { void check(); throw weak(); }
      throw code === '42501' ? new Shown('هذا الحساب ما عنده صلاحية لهذا التعديل.') : new Error(message);
    }
    return r.data as NonNullable<T>;
  }
  const uid = async () => {
    const { data } = await db.auth.getSession();
    if (!data.session) { void check(); throw weak(); }
    return data.session.user.id;
  };
  const remember = (p: Profile) => { localStorage.setItem(CACHE_KEY, JSON.stringify(p)); return p; };
  const profile = async (id: string) => {
    const p = ok(await db.from('profiles').select(PROFILE).eq('id', id).maybeSingle()) as Profile | null;
    if (!p) throw new Shown('الحساب غير مفعّل. كلّم المشرف.');
    return remember(p);
  };

  return {
    async me() {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Profile | null;
      // Renewing an old sign-in on a weak network can take half a minute. The phone knows who this is: open now.
      const kept = cached && Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
      const asked = db.auth.getSession();
      const got = kept ? await Promise.race([asked, new Promise<null>((r) => setTimeout(() => r(null), 1200))]) : await asked;
      if (!got) return cached;
      const { data, error } = got;
      // No answer about an old sign-in is not the same as being signed out.
      if (!data.session) return cached && (unreachable(error) || !navigator.onLine) ? cached : null;
      const id = data.session.user.id;
      if (cached?.id !== id) return profile(id);
      void profile(id).catch(() => {}); // known on this phone: open at once, refresh the name quietly
      return cached;
    },
    async signIn(username, password) {
      const { data, error } = await db.auth.signInWithPassword({ email: `${username}@example.com`, password });
      if (error) {
        if (error.status === 400) throw new Shown('اسم المستخدم أو كلمة المرور غير صحيحة.');
        if (error.status === 429) throw new Shown('محاولات كثيرة. انتظر دقيقة وجرّب مرة ثانية.');
        throw error;
      }
      return profile(data.user.id);
    },
    onEnded(tell) { ended = () => { localStorage.removeItem(CACHE_KEY); tell(); }; },
    async signOut() {
      localStorage.removeItem(CACHE_KEY);
      leaving = true;
      try { await db.auth.signOut({ scope: 'local' }); } finally { leaving = false; }
    },
    async ownPassword() {
      const { data } = await db.auth.getSession();
      return data.session?.user.user_metadata?.own_password === true;
    },
    async changePassword(username, current, next) {
      // Asking again for the current one protects a phone left unlocked on the counter.
      const again = await db.auth.signInWithPassword({ email: `${username}@example.com`, password: current });
      if (again.error) {
        if (again.error.status === 400) throw new Shown('كلمة المرور الحالية غير صحيحة.');
        if (again.error.status === 429) throw new Shown('محاولات كثيرة. انتظر دقيقة وجرّب مرة ثانية.');
        throw again.error;
      }
      const { error } = await db.auth.updateUser({ password: next, data: { own_password: true } });
      if (!error) return;
      if (error.code === 'weak_password') throw new Shown('كلمة المرور هذه ضعيفة. اختر أطول منها أو امزج حروفاً وأرقاماً.');
      if (error.code === 'session_not_found') { ended(); throw new Ended(); }
      if (error.code === 'same_password') throw new Shown('اختر كلمة مرور مختلفة عن الحالية.');
      throw error;
    },
    async saveProfile(p) {
      const id = await uid();
      return remember(ok(await db.from('profiles').update({ ...p, welcomed_at: new Date().toISOString() }).eq('id', id).select(PROFILE).single()) as Profile);
    },

    async books(since) {
      // PostgREST caps a response at 1000 rows.
      const all: Book[] = [];
      for (let from = 0; ; from += 1000) {
        let q = db.from('books').select(BOOK).order('no').range(from, from + 999);
        if (since) q = q.gt('updated_at', since);
        const page = ok(await q) as Book[];
        all.push(...page);
        if (page.length < 1000) return all;
      }
    },
    async saveBook(no, patch) {
      const rows = ok(await db.from('books').update(patch).eq('no', no).select(BOOK)) as Book[];
      if (!rows.length) throw new Shown('ما انحفظ التعديل. الحساب ما عنده صلاحية أو الكتاب غير موجود.');
      return rows[0];
    },
    async addBook({ no, patch }) {
      const r = await db.from('books').insert({ no, ...patch }).select(BOOK).single();
      if (r.error?.code === '23505') throw new Shown(`رقم الإصدار ${no} مستخدم لكتاب ثاني.`);
      return ok(r) as Book;
    },
    async applyImport(fileName, changes) {
      const send = () => db.rpc('apply_import', { p_file_name: fileName, p_changes: changes });
      const last = async () => (ok(await db.from('imports').select('id').order('id', { ascending: false }).limit(1)) as { id: number }[])[0]?.id ?? 0;
      const before = await last();
      let r = await send();
      // The answer can be lost on the way back after the file was saved. Look before sending it again.
      if (r.error && !r.error.code) {
        const mine = ok(await db.from('imports').select('id').gt('id', before).eq('file_name', fileName.slice(0, 200)).eq('row_count', changes.length).limit(1)) as unknown[];
        if (mine.length) return;
        r = await send();
      }
      ok(r);
    },
    async imports() {
      const rows = ok(await db.from('imports').select('id,file_name,created_at,row_count,undone_at').order('id', { ascending: false }).limit(10));
      return rows.map((r): ImportLog => ({ ...r, count: r.row_count }));
    },
    async undoImport(id) {
      const r = await db.rpc('undo_import', { p_id: id });
      if (r.error) throw /already undone/.test(r.error.message) ? new Shown('تم التراجع عن هذا الملف من قبل.') : new Error(r.error.message);
    },

    async sellers() {
      return ok(await db.from('profiles').select(PROFILE).eq('role', 'seller').order('username')) as Profile[];
    },
    async tasks(date) {
      return ok(await db.from('tasks').select('id,kind,body,assigned_to,on_date').eq('active', true)
        .or(`on_date.is.null,on_date.gte.${date}`).order('id')) as Task[];
    },
    async addTask(t) { ok(await db.from('tasks').insert(t).select('id')); },
    async removeTask(id) { ok(await db.from('tasks').update({ active: false }).eq('id', id).select('id')); },
    async marks(date) {
      return ok(await db.from('task_marks').select('task_id,user_id,work_date,marked_at').eq('work_date', date)) as Mark[];
    },
    async setMark(task_id, work_date, on) {
      const user_id = await uid();
      if (!on) { ok(await db.from('task_marks').delete().match({ task_id, work_date, user_id }).select('task_id')); return; }
      const r = await db.from('task_marks').insert({ task_id, work_date, user_id });
      if (r.error && r.error.code !== '23505') throw new Error(r.error.message); // already ticked is fine
    },
  };
}
