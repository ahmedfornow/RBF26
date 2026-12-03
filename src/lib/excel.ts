import { hasPacking, shown, type Book, type Change, type Patch } from '../types';
import { norm } from './search';
import { parseSlot } from './slot';

type Key = keyof Omit<Book, 'updated_at'>;
type Cell = unknown;

export const COLUMNS: { key: Key; label: string; also?: string; width: number; type: 'int' | 'num' | 'text' }[] = [
  { key: 'no', label: 'رقم الإصدار', width: 13, type: 'int' },
  { key: 'title', label: 'اسم الكتاب', width: 34, type: 'text' },
  { key: 'price', label: 'السعر', width: 10, type: 'num' },
  { key: 'available', label: 'التوفر', width: 12, type: 'text' },
  { key: 'qty', label: 'الكمية', also: 'كميات جناح المعرض', width: 10, type: 'int' },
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
  { key: 'carton', label: 'رقم الكرتون', width: 13, type: 'text' },
  { key: 'warehouse_qty', label: 'كميات المستودع', width: 15, type: 'int' },
  { key: 'parcel', label: 'رقم الطرد', width: 12, type: 'text' },
  { key: 'listed', label: 'الظهور للباعة', width: 14, type: 'text' },
];
/** Columns that exist only once the database has been extended for the packing list. */
export const PACKING = new Set<Key>(['carton', 'warehouse_qty', 'parcel', 'listed']);
export const LABEL = Object.fromEntries(COLUMNS.map((c) => [c.key, c.label])) as Record<Key, string>;

export interface Problem { row: number; text: string }
export interface Review {
  changes: (Change & { title: string; isNew: boolean; before: Book | null })[];
  problems: Problem[];
  rows: number;
  /** The booth packing list as Tashkeel sends it, rather than the site's own file. */
  packing: boolean;
  /** Shown on the site but absent from the file; and the reverse. */
  absent: Book[];
  hidden: Book[];
}

const text = (v: Cell) => (v == null ? '' : String(v)).replace(/\r\n?/g, '\n').trim();

function number(v: Cell): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = text(v).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace('٫', '.').replace(/ر\.?\s*س\.?|ريال|sar/gi, '').trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Compares a sheet with the live books. An empty cell never erases anything; a bad row is reported and skipped. */
export function reviewSheet(sheet: Cell[][], books: Book[], extended = hasPacking(books)): Review {
  // The packing list opens with a few lines of notes; the template starts at once.
  const top = Math.max(0, sheet.slice(0, 15).findIndex((r) => r.some((c) => norm(text(c)) === norm(LABEL.no))));
  const header = (sheet[top] ?? []).map((h) => norm(text(h)));
  const packing = header.includes(norm('كميات جناح المعرض'));
  const at = new Map<Key, number>();
  for (const c of COLUMNS) {
    const i = Math.max(header.indexOf(norm(c.label)), c.also ? header.indexOf(norm(c.also)) : -1);
    if (i >= 0 && (extended || !PACKING.has(c.key))) at.set(c.key, i);
  }
  if (!at.has('no')) return { changes: [], rows: 0, packing, absent: [], hidden: [], problems: [{ row: 1, text: 'لم أجد عمود «رقم الإصدار» في الصف الأول. استخدم القالب كما هو.' }] };

  const live = new Map(books.map((b) => [b.no, b]));
  const seen = new Set<number>();
  const out: Review = { changes: [], problems: [], rows: 0, packing, absent: [], hidden: [] };

  sheet.slice(top + 1).forEach((cells, i) => {
    const row = top + i + 2;
    if (cells.every((c) => text(c) === '') || cells.some((c) => norm(text(c)) === 'الاجمالي')) return;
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
      } else if (c.key === 'listed') {
        const a = norm(raw);
        if (a !== 'ظاهر' && a !== 'مخفي') return bad(`إصدار ${no}: الظهور «${raw}» غير معروف. اكتب «ظاهر» أو «مخفي»`);
        value = a === 'ظاهر';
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
      } else value = c.key === 'description' ? raw : raw.replace(/\s+/g, ' '); // stray double spaces and line breaks
      patch[c.key] = value;
    }

    // Zero copies means sold out, whatever the availability column still says.
    if (patch.qty === 0) patch.available = false;
    else if (typeof patch.qty === 'number' && patch.available === undefined) {
      // The packing list says what was packed, not what is left: it must not bring back a title sold out since.
      if (!packing || !before || before.qty === 0) patch.available = true;
    }

    if (!before && !patch.title) return bad(`إصدار ${no} جديد ويحتاج اسم الكتاب`);
    const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !before || before[k as Key] !== v)) as Patch;
    if (!before || Object.keys(changed).length) {
      out.changes.push({ no, patch: changed, before, isNew: !before, title: before?.title ?? (patch.title as string) });
    }
  });
  // A short file of corrections says nothing about the rest; only a full list can stand for the whole booth.
  const onSite = books.filter(shown);
  if (extended && seen.size >= onSite.length / 2) {
    out.absent = onSite.filter((b) => !seen.has(b.no));
    out.hidden = books.filter((b) => !shown(b) && seen.has(b.no));
  }
  return out;
}

/** The changes that leave exactly the file's titles in front of the sellers. */
export function matchFile(r: Review): Change[] {
  return [...r.absent.map((b) => ({ no: b.no, patch: { listed: false } })), ...r.hidden.map((b) => ({ no: b.no, patch: { listed: true } }))];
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
  const COLS = COLUMNS.filter((c) => hasPacking(books) || !PACKING.has(c.key));
  const data = [
    COLS.map((c) => ({ value: c.label, fontWeight: 'bold' as const, textColor: '#FFFFFF', backgroundColor: daily.has(c.key) ? '#A9701F' : '#183A40', align: 'center' as const })),
    ...[...books].sort((a, b) => a.no - b.no).map((b) => COLS.map((c) => {
      const v = c.key === 'available' ? (b.available ? 'متوفر' : 'نفد') : c.key === 'listed' ? (shown(b) ? 'ظاهر' : 'مخفي') : b[c.key];
      if (v === null || v === undefined || v === '') return daily.has(c.key) ? { value: undefined, backgroundColor: "#FDF6EA" } : null;
      return { value: v as string | number, ...(daily.has(c.key) ? { backgroundColor: b.available ? '#FDF6EA' : '#F8DAD5' } : {}) };
    })),
  ];
  await write(data, { sheet: 'الكتب', rightToLeft: true, stickyRowsCount: 1, columns: COLS.map((c) => ({ width: c.width })) }).toFile(fileName);
}
