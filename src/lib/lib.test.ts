import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Book } from '../types';
import { BOOK, GROW, place, type V3 } from './booth3d';
import { today } from './day';
import { matchFile, reviewSheet } from './excel';
import { buildIndex, search, similar } from './search';
import { describeSlot, neighbourCodes, onShelf, parseSlot } from './slot';

const book = (no: number, title: string, more: Partial<Book> = {}): Book => ({
  no, title, author: null, genre: null, kind: null, price: null, available: true, qty: null, slot: null, description: null,
  cover_url: null, isbn: null, pages: null, year: null, publisher: null, tk: null, ...more,
});
const books = [
  book(1, 'حبيبتي بكماء', { author: 'محمد السالم', genre: 'روايات وقصص', isbn: '9786030229390', price: 32, slot: 'W1-R2-08' }),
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
  expect(parseSlot('W-R1-17')).toBeNull(); // the nine-row wall of the deck is gone
  expect(parseSlot('W2-R4-10')).toBeNull(); // nine books a shelf
  expect(parseSlot('W1-R5-06')).toBeNull(); // cabinet 1's half row holds five
  expect(parseSlot('W2-R5-09')).not.toBeNull(); // the other cabinets' fifth row is full
  expect(parseSlot('W2-R5-10')).toBeNull();
  expect(parseSlot('W5-R1-01')).toBeNull();
  expect(describeSlot(parseSlot('W2-R3-05')!)).toEqual({ place: 'الجدار الخلفي · الخزانة 2 من اليسار', row: 'الصف الثالث تحت الرف الكبير', col: 'الكتاب 5 من يسار الخزانة' });
  expect(describeSlot(parseSlot('W1-R5-02')!).col).toBe('الكتاب 2 من اليسار في نصف الصف');
  expect(neighbourCodes(parseSlot('W1-R1-09')!)).toEqual(['W1-R1-08']); // a cabinet ends at its side board
  expect(neighbourCodes(parseSlot('W1-R5-05')!)).toEqual(['W1-R5-04']);
  expect(neighbourCodes(parseSlot('W3-R5-05')!)).toEqual(['W3-R5-04', 'W3-R5-06']);
  expect(parseSlot('S2-07')).toMatchObject({ zone: 'S', unit: 2, col: 7 });
  expect(onShelf(parseSlot('S2-07'))).toBe(false);
  expect(neighbourCodes(parseSlot('S2-07')!)).toEqual([]);
});

test('3D: every slot has its own spot inside the booth, as the atlas draws it', () => {
  const codes = Object.entries({ 'N-T': [3, 33], 'F-T': [3, 22], 'R-T': [3, 29], 'N-L': [2, 36], 'F-L': [2, 28], 'R-L': [2, 30] })
    .flatMap(([k, [rows, cols]]) => Array.from({ length: rows * cols }, (_, i) => `${k}${Math.floor(i / cols) + 1}-${String((i % cols) + 1).padStart(2, '0')}`))
    .concat([1, 2, 3, 4].flatMap((c) => [1, 2, 3, 4, 5].flatMap((r) => Array.from({ length: r === 5 && c === 1 ? 5 : 9 }, (_, i) => `W${c}-R${r}-0${i + 1}`))));
  expect(codes.every((c) => parseSlot(c))).toBe(true);
  const all = codes.map((c) => place(parseSlot(c)!));
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const [i, p] of all.entries()) {
    expect(Math.abs(p.centre[0])).toBeLessThan(3);
    expect(p.centre[2]).toBeGreaterThan(-3);
    expect(p.centre[2]).toBeLessThan(3 + GROW);
    for (const [j, q] of all.entries()) if (j > i) expect(dist(p.centre, q.centre)).toBeGreaterThan(BOOK.w); // the booth is big enough that no two books overlap
  }
  const at = (c: string) => place(parseSlot(c)!).centre;
  expect(at('N-T1-01')[0]).toBeLessThan(at('N-T3-01')[0]); // T1 is nearest the visitor
  expect(at('N-T1-01')[2]).toBeLessThan(at('N-T1-26')[2]); // N starts at the back
  expect(at('R-T1-01')[2]).toBeGreaterThan(at('R-T1-22')[2]); // R starts at the front
  expect(at('F-T1-01')[0]).toBeLessThan(at('F-T1-22')[0]);
  expect(at('F-T1-12')[0] - at('F-T1-11')[0]).toBeGreaterThan(0.8 + BOOK.w); // signing space stays clear
  expect(at('W1-R1-01')[1]).toBeGreaterThan(at('W1-R5-01')[1]); // R1 is the top book row
  expect(at('W1-R5-01')[0] - BOOK.w / 2).toBeGreaterThan(-2.3); // cabinet 1's half row clears the left counter
  expect(at('W2-R1-01')[0] - at('W1-R1-09')[0]).toBeGreaterThan(at('W1-R1-02')[0] - at('W1-R1-01')[0] + 0.05); // the double board between cabinets
  expect(at('W2-R5-05')[0]).toBeCloseTo(at('W2-R1-05')[0]); // a full fifth row lines up with the rows above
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
    expect(run([1, 'حبيبتي بكماء', 32, 'متوفر', null, 'W1-R2-08']).changes).toEqual([]);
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
const PACKING_LIST = readdirSync('..', { withFileTypes: true }).some((d) => d.name === 'RBF26')
  ? readdirSync('../RBF26').find((f) => f.endsWith('.xlsx') && !f.startsWith('~') && f.normalize('NFC').includes('كشف_تعبئة')) : undefined;
const TEMPLATE = '../RBF26/قالب_تحديث_الكتب.xlsx';
/** The template predates the wall as built: an upload refuses its nine-row wall codes, so they are left out here. */
async function template() {
  const { default: read } = await import('read-excel-file/node');
  const raw = (await read(readFileSync(TEMPLATE))).find((s) => s.sheet === 'الكتب')!.data;
  const at = raw[0].indexOf('الخانة');
  return { raw, data: raw.map((r, i) => (i && /^W-R/.test(String(r[at] ?? '')) ? r.map((v, j) => (j === at ? null : v)) : r)) };
}

test.skipIf(!existsSync(TEMPLATE))('the real template loads: 648 books, no problems but its old wall codes', async () => {
  const { raw, data } = await template();
  const old = reviewSheet(raw, []).problems;
  expect(old.length).toBeGreaterThan(200);
  expect(old.every((p) => p.text.includes('«W-R'))).toBe(true);
  const first = reviewSheet(data, []);
  expect(first.problems).toEqual([]);
  expect(first.changes).toHaveLength(648);
  const loaded = first.changes.map((c) => book(c.no, c.title, c.patch as Partial<Book>));
  expect(reviewSheet(data, loaded).changes).toEqual([]);
  const slots = loaded.map((b) => b.slot).filter(Boolean);
  expect(new Set(slots).size).toBe(slots.length);
  expect(search(buildIndex(loaded), 'الجرباء')[0].no).toBe(614);
});

test.skipIf(!PACKING_LIST || !existsSync(TEMPLATE))('the real packing list loads as it was sent', async () => {
  const { default: read } = await import('read-excel-file/node');
  const base = reviewSheet((await template()).data, [])
    .changes.map((c) => ({ ...book(c.no, c.title), ...c.patch, listed: true }) as Book);
  const r = reviewSheet((await read(readFileSync(`../RBF26/${PACKING_LIST}`)))[0].data, base);
  expect([r.packing, r.problems, r.rows, r.absent.length]).toEqual([true, [], 637, 11]);
  expect(r.changes.reduce((n, c) => n + (c.patch.qty ?? 0), 0)).toBe(4002);
  expect(r.changes.filter((c) => c.patch.available === false)).toHaveLength(22);
  expect(r.changes.find((c) => c.no === 614)!.patch).toEqual({ qty: 20, carton: '27', warehouse_qty: 68, parcel: '102_103' });
  expect(r.changes.filter((c) => 'price' in c.patch || 'slot' in c.patch || 'description' in c.patch)).toEqual([]);
  expect(matchFile(r).every((c) => c.patch.listed === false)).toBe(true);
});
