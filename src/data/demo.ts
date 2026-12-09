/** Local stand-in for the database, so the page can be tried before Supabase exists. Never part of a build. */
import type { Book, Change, ImportLog, Mark, Profile, Task } from '../types';
import { Shown, type Api } from './api';

interface Store { me: string | null; people: Profile[]; books: Book[]; tasks: Task[]; marks: Mark[]; imports: (ImportLog & { before: Book[] })[] }

export async function demoApi(): Promise<Api> {
  const files = import.meta.glob('/demo/books.json', { import: 'default' });
  const person = (username: string, role: Profile['role']): Profile =>
    ({ id: username, username, role, display_name: null, favorite_genre: null, welcomed_at: null });
  const saved = localStorage.getItem('rbf-demo');
  const s: Store = saved ? JSON.parse(saved) : {
    me: null,
    people: [...Array.from({ length: 5 }, (_, i) => person(`demo-sup${i + 1}`, 'supervisor')),
      ...Array.from({ length: 15 }, (_, i) => person(`demo${i + 1}`, 'seller'))],
    books: (((await files['/demo/books.json']?.()) ?? []) as Book[]).map((b) => ({ carton: null, warehouse_qty: null, parcel: null, listed: true, finished: false, ...b })),
    tasks: [], marks: [], imports: [],
  };
  const keep = () => localStorage.setItem('rbf-demo', JSON.stringify(s));
  const me = () => s.people.find((p) => p.id === s.me)!;
  const put = ({ no, patch }: Change): Book => {
    const i = s.books.findIndex((b) => b.no === no);
    const base = i >= 0 ? s.books[i] : ({ no, author: null, genre: null, kind: null, price: null, available: true, qty: null, slot: null, description: null, cover_url: null, isbn: null, pages: null, year: null, publisher: null, tk: null, carton: null, warehouse_qty: null, parcel: null, listed: true, finished: false } as unknown as Book);
    const next = { ...base, ...patch, updated_at: new Date().toISOString() };
    if (i >= 0) s.books[i] = next; else s.books.push(next);
    return next;
  };

  return {
    me: async () => me() ?? null,
    async signIn(username) {
      if (!s.people.some((p) => p.id === username)) throw new Shown('اسم المستخدم أو كلمة المرور غير صحيحة.');
      s.me = username; keep(); return me();
    },
    onEnded() {},
    async signOut() { s.me = null; keep(); },
    ownPassword: async () => !!localStorage.getItem(`rbf-demo-pw-${s.me}`),
    async changePassword(_u, current) {
      if (current === 'wrong') throw new Shown('كلمة المرور الحالية غير صحيحة.');
      localStorage.setItem(`rbf-demo-pw-${s.me}`, '1');
    },
    async saveProfile(p) { Object.assign(me(), p, { welcomed_at: new Date().toISOString() }); keep(); return { ...me() }; },
    books: async (since) => s.books.filter((b) => !since || (b.updated_at ?? '') > since).map((b) => ({ ...b })),
    async saveBook(no, patch) { const b = put({ no, patch }); keep(); return b; },
    async addBook(c) {
      if (s.books.some((b) => b.no === c.no)) throw new Shown(`رقم الإصدار ${c.no} مستخدم لكتاب ثاني.`);
      const b = put(c); keep(); return b;
    },
    async applyImport(file_name, changes) {
      const before = s.books.filter((b) => changes.some((c) => c.no === b.no));
      changes.forEach(put);
      s.imports.unshift({ id: Date.now(), file_name, created_at: new Date().toISOString(), count: changes.length, undone_at: null, before });
      keep();
    },
    imports: async () => s.imports,
    async undoImport(id) {
      const imp = s.imports.find((i) => i.id === id)!;
      imp.before.forEach((b) => put({ no: b.no, patch: b })); imp.undone_at = new Date().toISOString(); keep();
    },
    sellers: async () => s.people.filter((p) => p.role === 'seller'),
    tasks: async (date) => s.tasks.filter((t) => (!t.on_date || t.on_date >= date) &&
      (me().role === 'supervisor' || !t.assigned_to || t.assigned_to === s.me)),
    async addTask(t) { s.tasks.push({ ...t, id: Date.now() }); keep(); },
    async removeTask(id) { s.tasks = s.tasks.filter((t) => t.id !== id); keep(); },
    marks: async (date) => s.marks.filter((m) => m.work_date === date && (me().role === 'supervisor' || m.user_id === s.me)),
    async setMark(task_id, work_date, on) {
      s.marks = s.marks.filter((m) => !(m.task_id === task_id && m.work_date === work_date && m.user_id === s.me));
      if (on) s.marks.push({ task_id, work_date, user_id: s.me!, marked_at: new Date().toISOString() });
      keep();
    },
  };
}
