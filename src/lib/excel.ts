import type { Book, Change, Patch } from '../types';
import { norm } from './search';
import { parseSlot } from './slot';

type Key = keyof Omit<Book, 'updated_at'>;
type Cell = unknown;

export const COLUMNS: { key: Key; label: string; width: number; type: 'int' | 'num' | 'text' }[] = [
  { key: 'no', label: 'رقم الإصدار', width: 13, type: 'int' },
  { key: 'title', label: 'اسم الكتاب', width: 34, type: 'text' },
  { key: 'price', label: 'السعر', width: 10, type: 'num' },
  { key: 'available', label: 'التوفر', width: 12, type: 'text' },
  { key: 'qty', label: 'الكمية', width: 10, type: 'int' },
  { key: 'slot', label: 'الخانة', width: 13, type: 'text' },
  { key: 'author', label: 'المؤلف', width: 24, type: 'text' },
  { key: 'genre', label: 'التصنيف', width: 24, type: 'text' },
  { key: 'kind', label: 'النوع', width: 16, type: 'text' },
  { key: 'description', label: 'الوصف', width: 50, type: 'text' },
  { key: 'cover_url', label: 'رابط الغلاف', width: 28, type: 'text' },
  { key: 'isbn', label: 'ISBN', width: 17, type: 'text' },
  { key: 'pages', label: 'الصفحات', width: 10, type: 'int' },
  { key: 'year', label: 'سنة النشر', width: 11, type: 'int' },
  { key: 'publisher', label: 'الناشر', width: 30, type: 'text' },
  { key: 'tk', label: 'رمز TK', width: 10, type: 'text' },
];
export const LABEL = Object.fromEntries(COLUMNS.map((c) => [c.key, c.label])) as Record<Key, string>;

export interface Problem { row: number; text: string }
export interface Review {
  changes: (Change & { title: string; isNew: boolean; before: Book | null })[];
  problems: Problem[];
  rows: number;
}

const text = (v: Cell) => (v == null ? '' : String(v)).replace(/\r\n?/g, '\n').trim();

function number(v: Cell): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = text(v).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace('٫', '.').replace(/ر\.?\s*س\.?|ريال|sar/gi, '').trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Compares a sheet with the live books. An empty cell never erases anything; a bad row is reported and skipped. */
export function reviewSheet(sheet: Cell[][], books: Book[]): Review {
  const header = (sheet[0] ?? []).map((h) => norm(text(h)));
  const at = new Map<Key, number>();
  for (const c of COLUMNS) {
    const i = header.indexOf(norm(c.label));
    if (i >= 0) at.set(c.key, i);
  }
  if (!at.has('no')) return { changes: [], rows: 0, problems: [{ row: 1, text: 'لم أجد عمود «رقم الإصدار» في الصف الأول. استخدم القالب كما هو.' }] };

  const live = new Map(books.map((b) => [b.no, b]));
  const seen = new Set<number>();
  const out: Review = { changes: [], problems: [], rows: 0 };

  sheet.slice(1).forEach((cells, i) => {
    const row = i + 2;
    if (cells.every((c) => text(c) === '')) return;
    out.rows++;
    const bad = (t: string) => out.problems.push({ row, text: t });
    const no = number(cells[at.get('no')!]);
    if (no === null || !Number.isInteger(no) || no < 1) return bad('رقم الإصدار ناقص أو غير صحيح');
    if (seen.has(no)) return bad(`رقم الإصدار ${no} مكرر في الملف؛ اعتمدت الصف الأول`);
    seen.add(no);
    const before = live.get(no) ?? null;
    const patch: Record<string, unknown> = {};

    for (const c of COLUMNS) {
      const col = at.get(c.key);
      if (c.key === 'no' || col === undefined) continue;
      const raw = text(cells[col]);
      if (raw === '') continue;
      let value: unknown;
      if (c.key === 'available') {
        const a = norm(raw);
        if (a === 'متوفر') value = true;
        else if (a === 'نفد' || a === 'نفذ' || a === 'غير متوفر') value = false;
        else return bad(`إصدار ${no}: التوفر «${raw}» غير معروف. اكتب «متوفر» أو «نفد»`);
      } else if (c.type !== 'text') {
        const n = number(cells[col]);
        if (n === null || (c.type === 'int' && !Number.isInteger(n))) return bad(`إصدار ${no}: ${c.label} «${raw}» ليس رقماً صحيحاً`);
        value = n;
      } else if (c.key === 'slot') {
        value = raw.toUpperCase();
        if (!parseSlot(value as string)) return bad(`إصدار ${no}: الخانة «${raw}» غير موجودة في الجناح`);
      } else if (c.key === 'cover_url') {
        if (!raw.startsWith('https://')) return bad(`إصدار ${no}: رابط الغلاف لازم يبدأ بـ https://`);
        value = raw;
      } else value = raw;
      patch[c.key] = value;
    }

    // Zero copies means sold out, whatever the availability column still says.
    if (patch.qty === 0) patch.available = false;
    else if (typeof patch.qty === 'number' && patch.available === undefined) patch.available = true;

    if (!before && !patch.title) return bad(`إصدار ${no} جديد ويحتاج اسم الكتاب`);
    const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !before || before[k as Key] !== v)) as Patch;
    if (!before || Object.keys(changed).length) {
      out.changes.push({ no, patch: changed, before, isNew: !before, title: before?.title ?? (patch.title as string) });
    }
  });
  return out;
}

export async function readWorkbook(file: File): Promise<Cell[][]> {
  const { default: read } = await import('read-excel-file/browser');
  const sheets = await read(file);
  return (sheets.find((s) => s.sheet === 'الكتب') ?? sheets[0]).data as Cell[][];
}

/** Today's live data in the template's shape, ready to edit and upload again. */
export async function downloadWorkbook(books: Book[], fileName: string) {
  const { default: write } = await import('write-excel-file/browser');
  const daily = new Set<Key>(['price', 'available', 'qty']);
  const data = [
    COLUMNS.map((c) => ({ value: c.label, fontWeight: 'bold' as const, textColor: '#FFFFFF', backgroundColor: daily.has(c.key) ? '#A9701F' : '#183A40', align: 'center' as const })),
    ...[...books].sort((a, b) => a.no - b.no).map((b) => COLUMNS.map((c) => {
      const v = c.key === 'available' ? (b.available ? 'متوفر' : 'نفد') : b[c.key];
      if (v === null || v === undefined || v === '') return daily.has(c.key) ? { value: undefined, backgroundColor: "#FDF6EA" } : null;
      return { value: v as string | number, ...(daily.has(c.key) ? { backgroundColor: b.available ? '#FDF6EA' : '#F8DAD5' } : {}) };
    })),
  ];
  await write(data, { sheet: 'الكتب', rightToLeft: true, stickyRowsCount: 1, columns: COLUMNS.map((c) => ({ width: c.width })) }).toFile(fileName);
}
