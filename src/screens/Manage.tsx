import { useEffect, useMemo, useRef, useState } from 'react';
import { say, type Api } from '../data/api';
import { LABEL } from '../lib/excel';
import { buildIndex, search } from '../lib/search';
import { shown, type Book, type Patch } from '../types';
import { Cover, No } from './Books';
import { Editor } from './Editor';

const empty = (v: unknown) => v === null || v === undefined || v === '';
/** What a seller would miss on the card. */
const NEEDED = ['price', 'author', 'description', 'cover_url', 'slot'] as const;
const FILTERS: [string, string, (b: Book) => boolean][] = [
  ['all', 'الظاهرة للباعة', shown],
  ['price', 'بلا سعر', (b) => shown(b) && empty(b.price)],
  ['author', 'بلا مؤلف', (b) => shown(b) && empty(b.author)],
  ['description', 'بلا وصف', (b) => shown(b) && empty(b.description)],
  ['cover', 'بلا غلاف', (b) => shown(b) && empty(b.cover_url)],
  ['out', 'نفدت', (b) => shown(b) && !b.available],
  ['hidden', 'مخفية', (b) => !shown(b)],
];

/** A number that saves itself when the person leaves it or presses Enter. */
function Quick({ label, value, whole, save }: { label: string; value: number | null; whole?: boolean; save: (n: number | null) => Promise<boolean> }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [state, setState] = useState<'' | 'bad' | 'busy' | 'done'>('');
  const typing = useRef(false);
  useEffect(() => { if (!typing.current) setText(value === null ? '' : String(value)); }, [value]);

  async function leave() {
    typing.current = false;
    const t = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace('٫', '.');
    const n = t === '' ? null : Number(t);
    if (n !== null && (!Number.isFinite(n) || n < 0 || (whole && !Number.isInteger(n)))) return setState('bad');
    if (n === value) return setState('');
    setState('busy');
    if (await save(n)) { setState('done'); setTimeout(() => setState((s) => (s === 'done' ? '' : s)), 1600); } else { setText(value === null ? '' : String(value)); setState(''); }
  }
  return (
    <label className={`quick ${state}`}><span>{label}{state === 'done' && ' ✓'}{state === 'bad' && ': رقم غير صحيح'}</span>
      <input inputMode={whole ? 'numeric' : 'decimal'} value={text} placeholder="—" aria-invalid={state === 'bad'} onFocus={(e) => { typing.current = true; e.target.select(); }}
        onChange={(e) => setText(e.target.value)} onBlur={leave} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </label>
  );
}

function Line({ book, save, edit }: { book: Book; save: (b: Book, p: Patch) => Promise<boolean>; edit: () => void }) {
  const [busy, setBusy] = useState(false);
  const gaps = NEEDED.filter((k) => empty(book[k]));
  const go = async (p: Patch) => { setBusy(true); const ok = await save(book, p); setBusy(false); return ok; };
  return (
    <li className={shown(book) ? '' : 'off'}>
      <Cover book={book} width={128} />
      <div className="m-name">
        <span className="tagline"><No value={book.no} /><bdi dir="ltr">{book.slot ?? ''}</bdi></span>
        <strong>{book.title}</strong>
        {book.author && <span className="by">{book.author}</span>}
        {gaps.length > 0 && <span className="m-gaps">ناقص: {gaps.map((k) => LABEL[k].replace('رابط ', '')).join('، ')}</span>}
      </div>
      <div className="m-edit">
        <Quick label="السعر" value={book.price} save={(price) => go({ price })} />
        {/* Same rule as the Excel file: zero copies means sold out, and new copies bring the book back. */}
        <Quick label="الكمية" whole value={book.qty} save={(qty) => go({ qty, ...(qty === 0 ? { available: false } : qty && book.qty === 0 ? { available: true } : {}) })} />
        <button className={book.available ? 'm-state' : 'm-state no-stock'} disabled={busy} aria-pressed={book.available}
          onClick={() => go(book.available ? { available: false } : { available: true, ...(book.qty === 0 ? { qty: null } : {}) })}>{book.available ? 'متوفر' : 'نفد'}</button>
        <button className="secondary" onClick={edit}>كل البيانات</button>
      </div>
    </li>
  );
}

/** Every book and everything recorded about it, for supervisors. */
export function AllBooks({ api, books, onBook, flash }: { api: Api; books: Book[]; onBook: (b: Book) => void; flash: (t: string) => void }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(40);
  const [editing, setEditing] = useState<number | null>(null);
  // A book just fixed stays in view until the filter changes, so the list does not jump under the finger.
  const [touched, setTouched] = useState<Set<number>>(new Set());
  const scroll = useRef(0);
  const index = useMemo(() => buildIndex(books), [books]);
  const counts = useMemo(() => FILTERS.map(([, , f]) => books.filter(f).length), [books]);
  const test = FILTERS.find((f) => f[0] === filter)![2];
  const list = (query.trim() ? search(index, query, 2000) : [...books].sort((a, b) => a.no - b.no)).filter((b) => test(b) || touched.has(b.no));

  const save = async (b: Book, p: Patch) => {
    try { const saved = await api.saveBook(b.no, p); setTouched((t) => new Set(t).add(b.no)); onBook(saved); return true; } catch (e) { flash(say(e)); return false; }
  };
  const close = () => { setEditing(null); requestAnimationFrame(() => scrollTo(0, scroll.current)); };
  const book = editing === null ? null : books.find((b) => b.no === editing);

  return (
    <>
      {book && <Editor key={book.no} api={api} book={book} books={books} onClose={close} onSaved={(b) => { onBook(b); close(); flash('تم حفظ التعديل'); }} />}
      <div hidden={!!book}>
        <div className="search-box">
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(40); }} placeholder="اسم الكتاب أو رقمه أو المؤلف أو الخانة" aria-label="ابحث في كل الكتب" autoComplete="off" />
          {query && <button aria-label="مسح البحث" onClick={() => setQuery('')}>×</button>}
        </div>
        <div className="chips" role="group" aria-label="تصفية الكتب">
          {FILTERS.map(([k, t], i) => (k !== 'hidden' || counts[i] > 0) && <button key={k} className="chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setLimit(40); setTouched(new Set()); }}>{t} <b>{counts[i]}</b></button>)}
        </div>
        {list.length === 0 && <div className="empty"><h2>{query ? 'ما لقينا كتاباً بهذا البحث' : 'ما فيه كتب هنا'}</h2>{query && filter !== 'all' && <p>جرّب «الظاهرة للباعة».</p>}</div>}
        <ul className="manage">{list.slice(0, limit).map((b) => <Line key={b.no} book={b} save={save} edit={() => { scroll.current = scrollY; setEditing(b.no); scrollTo(0, 0); }} />)}</ul>
        {list.length > limit && <button className="quiet wide" onClick={() => setLimit(limit + 80)}>عرض المزيد ({list.length - limit})</button>}
      </div>
    </>
  );
}
