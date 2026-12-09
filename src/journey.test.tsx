// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Book } from './types';

// A new person's whole first visit, on the demo database: every screen must open, for both roles.
vi.mock('./screens/boothScene', () => ({ BoothScene: class { attach() {} setBooks() {} tour() {} stopTour() {} level() {} focus() { return true; } go() {} zoom() {} } }));
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
// The simulated browser has no font loading. It has no Cache storage either, like a browser that blocks it: the site must cope.
Object.defineProperty(document, 'fonts', { value: { load: async () => [] } });

const book = (no: number, title: string, more: Partial<Book> = {}): Book => ({
  no, title, author: 'كاتب', genre: 'روايات وقصص', kind: null, price: 30, available: true, qty: 2, slot: 'N-T1-01', description: 'وصف', cover_url: null,
  isbn: null, pages: null, year: null, publisher: null, tk: null, carton: '1', warehouse_qty: null, parcel: null, listed: true, finished: false, ...more,
});
let stop = () => {};
const errors: unknown[] = [];
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const page = () => document.body.textContent ?? '';
const button = (t: string) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim().startsWith(t));
  if (!b) throw new Error(`no button «${t}» on: ${page().slice(0, 200)}`);
  return b;
};
const tap = async (t: string) => { await act(async () => button(t).click()); await settle(); };
const type = async (i: number, v: string) => act(async () => {
  const el = document.querySelectorAll('input')[i];
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

async function start(username: string) {
  const person = (id: string, role: string) => ({ id, username: id, role, display_name: null, favorite_genre: null, welcomed_at: null });
  localStorage.setItem('rbf-demo', JSON.stringify({
    me: null, people: [person('sup', 'supervisor'), person('sel', 'seller')], marks: [], imports: [],
    books: [book(1, 'الأول'), book(2, 'الثاني', { slot: 'W1-R1-05', price: null, available: false, qty: 0 }), book(3, 'مخفي', { slot: null, listed: false }), book(4, 'في الصندوق', { slot: 'S2-03' })],
    tasks: [{ id: 1, kind: 'note', body: 'ملاحظة', assigned_to: null, on_date: null }],
  }));
  const { App } = await import('./App');
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  stop = () => act(() => root.unmount());
  await act(async () => root.render(<App />));
  await settle(100);
  await type(0, username); await type(1, 'x'); await tap('دخول');
  expect(page()).toContain('يا هلا فيك معنا');
  await type(0, 'سارة'); await tap('يلا نبدأ'); await settle(100);
}

beforeEach(() => { errors.length = 0; location.hash = ''; vi.spyOn(console, 'error').mockImplementation((...e) => { errors.push(e.map(String).join(' ')); }); });
afterEach(() => { stop(); document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

for (const [who, name] of [['sup', 'a supervisor'], ['sel', 'a seller']] as const) {
  test(`${name}'s first visit opens every screen`, async () => {
    await start(who);
    // The step that crashed on 3 December: asked for a new password right after the welcome.
    expect(page()).toContain('اختر كلمة مرور خاصة فيك');
    await tap('لاحقاً');
    if (who === 'sel') expect(page()).toContain('ملاحظة'); // unread notes come first
    await tap('سارة'); expect(page()).toContain('معلوماتك');
    await tap('تغيير كلمة المرور'); expect(page()).toContain('كلمة المرور الحالية');
    await type(1, 'old'); await type(2, 'secret1'); await tap('حفظ كلمة المرور'); expect(page()).toContain('تم تغيير كلمة المرور');

    await tap('البحث'); expect(page()).toContain('سارة');
    const theme = () => document.querySelector<HTMLButtonElement>('button.theme')!;
    const was = theme().getAttribute('aria-label');
    await act(async () => theme().click());
    expect(document.documentElement.dataset.theme).toBe('dark'); expect(localStorage.getItem('rbf-theme')).toBe('dark'); expect(theme().getAttribute('aria-label')).not.toBe(was);
    await act(async () => theme().click()); expect(document.documentElement.dataset.theme).toBe('light');
    await type(0, 'الأول'); await settle(); expect(page()).toContain('النتائج: 1');
    for (const no of [1, 2]) { await act(async () => { location.hash = `#/book/${no}`; window.dispatchEvent(new Event('hashchange')); }); await settle(); expect(page()).toContain('وين تلقاه'); }
    await act(async () => { location.hash = '#/book/4'; window.dispatchEvent(new Event('hashchange')); }); await settle(); expect(page()).toContain('صندوق المخزون 2');
    await act(async () => { location.hash = '#/'; window.dispatchEvent(new Event('hashchange')); }); await settle();
    await tap('3D Booth'); for (let i = 0; i < 100 && !document.querySelector('.booth3d'); i++) await settle(50); expect(document.querySelector('.booth3d')).toBeTruthy();
    if (who === 'sup') {
      await tap('الملاحظات'); expect(page()).toContain('ملاحظات الفريق');
      await tap('الإدارة'); expect(page()).toContain('مخفية 1');
      await tap('كل البيانات'); expect(page()).toContain('تعديل إصدار 1'); await tap('إلغاء');
      await tap('ملف Excel'); expect(page()).toContain('نزّل الملف الحالي');
      await tap('إضافة كتاب جديد'); expect(page()).toContain('كتاب جديد');
    } else { await tap('اليوم'); await tap('علّمها كمقروءة'); expect(page()).toContain('كل شيء جاهز'); }
    expect(page()).not.toContain('صار خلل');
    expect(page()).not.toContain('الاتصال ضعيف');
    expect(errors).toEqual([]);
  });
}

test('a supervisor swaps two books\' places, and can undo it', async () => {
  await start('sup'); await tap('لاحقاً');
  const go = async (h: string) => { await act(async () => { location.hash = h; window.dispatchEvent(new Event('hashchange')); }); await settle(); };
  await go('#/book/1');
  await tap('تبديل المكان'); expect(page()).toContain('تبديل المكان مع كتاب ثاني');
  await type([...document.querySelectorAll('input')].indexOf(document.querySelector('.swap input')!), 'S2-03'); await settle();
  await act(async () => document.querySelector<HTMLButtonElement>('.swap-list button')!.click()); await settle(); // the one match: book 4 in stock box 2
  expect(document.querySelector('.swap-plan')?.textContent).toMatch(/S2-03[^]*N-T1-01/);
  await tap('بدّل المكانين'); expect(page()).toContain('تم التبديل');
  expect(document.querySelector('.slot.big')?.textContent).toBe('S2-03');
  await go('#/book/4'); expect(document.querySelector('.slot.big')?.textContent).toBe('N-T1-01');
  await go('#/');
  window.confirm = () => true;
  await tap('الإدارة'); await tap('ملف Excel'); expect(page()).toContain('تبديل مكان: 1 (N-T1-01) ↔ 4 (S2-03)');
  await tap('تراجع'); expect(page()).toContain('تم التراجع');
  await go('#/book/1'); expect(document.querySelector('.slot.big')?.textContent).toBe('N-T1-01');
  expect(errors).toEqual([]);
});

test('a seller has no swap button', async () => {
  await start('sel'); await tap('لاحقاً');
  await act(async () => { location.hash = '#/book/1'; window.dispatchEvent(new Event('hashchange')); }); await settle();
  expect(page()).toContain('وين تلقاه'); expect(page()).not.toContain('تبديل المكان');
});

test('anyone can pull the latest data from the top bar', async () => {
  await start('sel'); await tap('لاحقاً');
  const pull = () => act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="تحديث البيانات"]')!.click());
  await pull(); await settle(); expect(page()).toContain('تم التحديث: عندك آخر البيانات');
  // Another device moves a book: the button brings it now, without waiting for the next round.
  const s = JSON.parse(localStorage.getItem('rbf-demo')!);
  s.books.find((b: Book) => b.no === 1).slot = 'R-L2-30';
  localStorage.setItem('rbf-demo', JSON.stringify(s));
  await pull(); await settle();
  expect(errors).toEqual([]);
  expect(page()).toMatch(/تم التحديث/);
});

test('a supervisor marks a book «منتهي» and back', async () => {
  await start('sup'); await tap('لاحقاً');
  await act(async () => { location.hash = '#/book/1'; window.dispatchEvent(new Event('hashchange')); }); await settle();
  await tap('منتهي'); expect(page()).toContain('مكانه فارغ على الطاولة');
  expect(document.querySelector('.sold.finished')).not.toBeNull();
  await tap('رجع على الطاولة'); expect(document.querySelector('.sold.finished')).toBeNull();
  expect(errors).toEqual([]);
});
