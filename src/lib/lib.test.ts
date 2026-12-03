import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Book } from '../types';
import { today } from './day';
import { reviewSheet } from './excel';
import { buildIndex, search, similar } from './search';
import { describeSlot, neighbourCodes, parseSlot } from './slot';

const book = (no: number, title: string, more: Partial<Book> = {}): Book => ({
  no, title, author: null, genre: null, kind: null, price: null, available: true, qty: null, slot: null, description: null,
  cover_url: null, isbn: null, pages: null, year: null, publisher: null, tk: null, ...more,
});
const books = [
  book(1, 'حبيبتي بكماء', { author: 'محمد السالم', genre: 'روايات وقصص', isbn: '9786030229390', price: 32, slot: 'W-R1-17' }),
  book(3, 'شغفها حبًّا', { author: 'محمد السالم', genre: 'روايات وقصص' }),
  book(614, 'الجرباء', { genre: 'روايات وقصص', slot: 'N-T1-01' }),
  book(61, 'قصص وأساطير', { genre: 'روايات وقصص', available: false }),
  book(593, 'اكتب خطة حياتك', { genre: 'تطوير الذات وعلم النفس' }),
];
const find = (q: string) => search(buildIndex(books), q).map((b) => b.no);

describe('search', () => {
  test('number: exact first, Arabic digits too', () => {
    expect(find('61')).toEqual([61, 614]);
    expect(find('٦١٤')).toEqual([614]);
    expect(find('9786030229390')).toEqual([1]);
  });
  test('forgives hamza, ta marbuta, diacritics, ال and one typo', () => {
    expect(find('شغفها حبا')[0]).toBe(3);
    expect(find('خطه')).toEqual([593]);
    expect(find('جرباء')).toEqual([614]);
    expect(find('اساطير')).toEqual([61]);
    expect(find('حبيبتي بكمآء')).toEqual([1]);
    expect(find('حبيبني')).toEqual([1]);
  });
  test('author and slot', () => {
    expect(find('السالم').sort()).toEqual([1, 3]);
    expect(find('N-T1-01')).toEqual([614]);
    expect(find('لايوجدكتاب')).toEqual([]);
  });
  test('suggestions put the same author first and skip sold-out books', () => {
    const s = similar(books[0], books).map((b) => b.no);
    expect(s[0]).toBe(3);
    expect(s).not.toContain(61);
  });
});

test('slots', () => {
  expect(describeSlot(parseSlot('N-T1-01')!).row).toBe('فوق الطاولة · الصف الأقرب للزائر');
  expect(parseSlot('F-T1-23')).toBeNull();
  expect(parseSlot('W-T1-01')).toBeNull();
  expect(parseSlot('N-L3-01')).toBeNull();
  expect(neighbourCodes(parseSlot('W-R1-35')!)).toEqual(['W-R1-34']);
});

test('the day ends at 02:00 in Riyadh', () => {
  expect(today(Date.parse('2026-12-10T22:30:00Z'))).toBe('2026-12-10'); // 01:30 on the 11th
  expect(today(Date.parse('2026-12-10T23:30:00Z'))).toBe('2026-12-11');
  expect(today(Date.parse('2026-12-31T12:00:00Z'), 1)).toBe('2027-01-01');
});

describe('Excel review', () => {
  const head = ['رقم الإصدار', 'اسم الكتاب', 'السعر', 'التوفر', 'الكمية', 'الخانة'];
  const run = (...rows: unknown[][]) => reviewSheet([head, ...rows], books);
  test('only differences count, and empty cells erase nothing', () => {
    expect(run([1, 'حبيبتي بكماء', 32, 'متوفر', null, 'W-R1-17']).changes).toEqual([]);
    expect(run([1, null, null, null, null, null]).changes).toEqual([]);
    expect(run([1, null, '٢٥', null, null, null]).changes[0].patch).toEqual({ price: 25 });
  });
  test('sold out by word or by zero', () => {
    expect(run([1, null, null, 'نفذ']).changes[0].patch).toEqual({ available: false });
    expect(run([1, null, null, 'متوفر', 0]).changes[0].patch).toEqual({ available: false, qty: 0 });
    expect(run([61, null, null, null, 4]).changes[0].patch).toEqual({ available: true, qty: 4 });
    expect(run([1, null, null, 'نفد', 4]).changes[0].patch).toEqual({ available: false, qty: 4 });
  });
  test('bad rows are named and the rest continues', () => {
    const r = run([1, null, 'abc'], ['x', 'ص'], [3, null, 20], [3, null, 22], [900, null, 10], [614, null, null, null, null, 'Z-1'], [901, 'كتاب جديد', 10]);
    expect(r.changes.map((c) => [c.no, c.isNew])).toEqual([[3, false], [901, true]]);
    expect(r.problems.map((p) => p.row)).toEqual([2, 3, 5, 6, 7]);
  });
  test('a file without the key column is refused', () => {
    expect(reviewSheet([['الاسم'], ['x']], books).problems).toHaveLength(1);
  });
});

// The real template is not in the repository; check it where it exists.
const TEMPLATE = '../RBF26/قالب_تحديث_الكتب.xlsx';
test.skipIf(!existsSync(TEMPLATE))('the real template loads: 648 books, no problems, every slot valid', async () => {
  const { default: read } = await import('read-excel-file/node');
  const data = (await read(readFileSync(TEMPLATE))).find((s) => s.sheet === 'الكتب')!.data;
  const first = reviewSheet(data, []);
  expect(first.problems).toEqual([]);
  expect(first.changes).toHaveLength(648);
  const loaded = first.changes.map((c) => book(c.no, c.title, c.patch as Partial<Book>));
  expect(reviewSheet(data, loaded).changes).toEqual([]);
  expect(new Set(loaded.map((b) => b.slot)).size).toBe(648);
  expect(search(buildIndex(loaded), 'الجرباء')[0].no).toBe(614);
});
