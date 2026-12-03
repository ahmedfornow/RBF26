import { useState, type FormEvent } from 'react';
import { Shown, say, type Api } from '../data/api';
import { COLUMNS, PACKING } from '../lib/excel';
import { parseSlot } from '../lib/slot';
import { GENRES, hasPacking, shown, type Book, type Patch } from '../types';


/** Edits one book, or adds one when `book` is null. Unlike the Excel file, emptying a field here does clear it. */
export function Editor({ api, book, books, onClose, onSaved }: {
  api: Api; book: Book | null; books: Book[]; onClose: () => void; onSaved: (b: Book) => void;
}) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(COLUMNS.map((c) => [c.key, String(book?.[c.key] ?? '')])));
  const extended = hasPacking(books);
  const FIELDS = COLUMNS.filter((c) => !['no', 'available', 'listed'].includes(c.key) && (extended || !PACKING.has(c.key)));
  const [available, setAvailable] = useState(book?.available ?? true);
  const [listed, setListed] = useState(book ? shown(book) : true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm({ ...form, [k]: v });

  const code = form.slot.trim().toUpperCase();
  const taken = code && books.find((b) => b.slot === code && b.no !== book?.no);

  function build(): { no: number; patch: Patch } {
    const patch: Record<string, unknown> = { available, ...(extended ? { listed } : {}) };
    const digits = (v: string) => v.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace('٫', '.');
    for (const c of FIELDS) {
      const v = form[c.key].trim();
      if (v === '') { patch[c.key] = null; continue; }
      if (c.type === 'text') { patch[c.key] = v; continue; }
      const n = Number(digits(v));
      if (!Number.isFinite(n) || n < 0 || (c.type === 'int' && !Number.isInteger(n))) throw new Shown(`${c.label}: اكتب رقماً صحيحاً.`);
      patch[c.key] = n;
    }
    if (!patch.title) throw new Shown('اكتب اسم الكتاب.');
    if (code && !parseSlot(code)) throw new Shown('الخانة غير موجودة في الجناح. مثال صحيح: N-T1-01');
    patch.slot = code || null;
    if (patch.cover_url && !String(patch.cover_url).startsWith('https://')) throw new Shown('رابط الغلاف لازم يبدأ بـ https://');
    if (patch.qty === 0) patch.available = false;
    const no = book?.no ?? Number(digits(form.no));
    if (!Number.isInteger(no) || no < 1) throw new Shown('اكتب رقم الإصدار.');
    // Send only what changed, so two supervisors editing different fields do not undo each other.
    return { no, patch: Object.fromEntries(Object.entries(patch).filter(([k, v]) => !book || book[k as keyof Book] !== v)) as Patch };
  }

  async function go(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const c = build();
      if (book && !Object.keys(c.patch).length) return onClose();
      setBusy(true);
      onSaved(book ? await api.saveBook(c.no, c.patch) : await api.addBook(c));
    } catch (x) { setError(say(x)); setBusy(false); }
  }

  return (
    <form className="editor" onSubmit={go}>
      <h1>{book ? `تعديل إصدار ${book.no}` : 'كتاب جديد'}</h1>
      {!book && <label>رقم الإصدار<input dir="ltr" inputMode="numeric" value={form.no} onChange={(e) => set('no', e.target.value)} /></label>}
      <fieldset className="switch"><legend>التوفر</legend>
        <button type="button" aria-pressed={available} onClick={() => setAvailable(true)}>متوفر</button>
        <button type="button" aria-pressed={!available} onClick={() => setAvailable(false)}>نفد</button>
      </fieldset>
      {extended && <fieldset className="switch"><legend>الظهور للباعة</legend>
        <button type="button" aria-pressed={listed} onClick={() => setListed(true)}>ظاهر</button>
        <button type="button" aria-pressed={!listed} onClick={() => setListed(false)}>مخفي</button>
      </fieldset>}
      {FIELDS.map((c) => (
        <label key={c.key}>{c.label}{c.key === 'qty' && <small> اختياري؛ الصفر يعني نفد</small>}
          {c.key === 'description' ? <textarea rows={6} value={form[c.key]} onChange={(e) => set(c.key, e.target.value)} />
            : c.key === 'genre' ? <select value={form.genre} onChange={(e) => set('genre', e.target.value)}><option value="">بدون تصنيف</option>{GENRES.map((g) => <option key={g}>{g}</option>)}</select>
            : <input value={form[c.key]} onChange={(e) => set(c.key, e.target.value)} inputMode={c.type === 'int' ? 'numeric' : c.type === 'num' ? 'decimal' : undefined}
                dir={['slot', 'cover_url', 'isbn', 'tk', 'carton', 'parcel'].includes(c.key) ? 'ltr' : undefined} />}
          {c.key === 'slot' && taken && <span className="warn">هذه الخانة فيها الآن: {taken.title}</span>}
        </label>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions sticky">
        <button className="primary" disabled={busy}>حفظ</button>
        <button type="button" className="secondary" onClick={onClose}>إلغاء</button>
      </div>
    </form>
  );
}
