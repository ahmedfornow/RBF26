import { useMemo, useRef, useState, type TouchEvent } from 'react';
import { say, type Api } from '../data/api';
import { coverCors, coverUrl, type CoverSize } from '../lib/cover';
import { dayName, greeting, today } from '../lib/day';
import { buildIndex, search, similar } from '../lib/search';
import { describeSlot, neighbourCodes, parseSlot } from '../lib/slot';
import { GENRES, type Book, type Profile } from '../types';
import { BoothMap, ShelfView } from './BoothMap';
import { Editor } from './Editor';

/** The list a book was opened from, so its page can step to the next one without going back. */
let trail: number[] = [];
/** Where the list was scrolled to when a book covered it. */
export const place = { scroll: 0 };

export function open(no: number, list: Book[] = [], replace = false) {
  if (!replace) trail = list.map((b) => b.no);
  if (!location.hash.startsWith('#/book/')) place.scroll = scrollY;
  if (replace) location.replace(`#/book/${no}`); else location.hash = `#/book/${no}`;
}

export function Cover({ book, width }: { book: Book; width: CoverSize }) {
  const [failed, setFailed] = useState(false);
  if (!book.cover_url || failed) return <span className="cover blank" aria-hidden="true"><b>{book.title}</b></span>;
  return <img className="cover" src={coverUrl(book.cover_url, width)} crossOrigin={coverCors(book.cover_url)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

/** The title number: always a solid plate, so it is never mistaken for a price. */
export const No = ({ value, big }: { value: number; big?: boolean }) => (
  <span className={big ? 'no big' : 'no'}><i>رقم</i>{value}</span>
);

export const Price = ({ value }: { value: number | null }) =>
  value === null ? <span className="no-price">السعر غير مسجّل</span> : <span className="price"><b>{value}</b> ريال</span>;

function Row({ book, list }: { book: Book; list: Book[] }) {
  const slot = parseSlot(book.slot);
  return (
    <li>
      <button className={book.available ? 'row' : 'row out'} onClick={() => open(book.no, list)}>
        <Cover book={book} width={128} />
        <span className="row-text">
          <strong>{book.title}</strong>
          <span className="by">{book.author ?? book.genre ?? ''}</span>
          <span className="tagline"><No value={book.no} />{book.available ? <Price value={book.price} /> : <em className="gone">نفد من المخزون</em>}</span>
        </span>
        <span className={`slot ${slot ? `z-${slot.zone}` : ''}`} dir="ltr">{book.slot ?? '—'}</span>
      </button>
    </li>
  );
}

export interface SearchState { query: string; genre: string | null }

export function SearchScreen({ books, me, updated, state, setState }: {
  books: Book[]; me: Profile; updated: string; state: SearchState; setState: (s: SearchState) => void;
}) {
  const [limit, setLimit] = useState(40);
  const index = useMemo(() => buildIndex(books), [books]);
  const { query, genre } = state;
  const set = (s: Partial<SearchState>) => { setLimit(40); setState({ ...state, ...s }); };

  const results = useMemo(() => {
    const base = query.trim() ? search(index, query, 1000) : genre ? books : null;
    return base && (genre ? base.filter((b) => b.genre === genre) : base);
  }, [index, books, query, genre]);

  // A few picks to open the day with, different every day, from the person's favourite shelf.
  const picks = useMemo(() => {
    const seed = Number(today().replaceAll('-', ''));
    const pool = books.filter((b) => b.available && b.cover_url && (!me.favorite_genre || b.genre === me.favorite_genre));
    return pool.map((b) => ({ b, k: (b.no * 7919 + seed * 31) % 1009 })).sort((x, y) => x.k - y.k).slice(0, 8).map((x) => x.b);
  }, [books, me.favorite_genre]);

  return (
    <section>
      <div className="search-head">
        {!results && <p className="hello">{greeting()} {me.display_name}<small>{dayName(today())}</small></p>}
        <div className="search-box">
          <input type="search" value={query} onChange={(e) => set({ query: e.target.value })} enterKeyHint="search"
            placeholder="اسم الكتاب أو رقمه أو المؤلف" aria-label="ابحث عن كتاب" autoComplete="off" autoCorrect="off" />
          {query && <button aria-label="مسح البحث" onClick={() => set({ query: '' })}>×</button>}
        </div>
        <div className="chips" role="group" aria-label="التصنيفات">
          {GENRES.map((g) => <button key={g} className="chip" aria-pressed={genre === g} onClick={() => set({ genre: genre === g ? null : g })}>{g}</button>)}
        </div>
      </div>

      {results ? (
        <>
          <p className="count" role="status">{results.length ? `النتائج: ${results.length}` : ''}</p>
          {results.length === 0 && (
            <div className="empty"><h2>ما لقينا كتاباً بهذا البحث</h2>
              <p>جرّب كلمة واحدة من العنوان أو اسم المؤلف{genre ? '، أو ألغِ التصنيف المختار' : ''}.</p></div>
          )}
          <ul className="rows">{results.slice(0, limit).map((b) => <Row key={b.no} book={b} list={results} />)}</ul>
          {results.length > limit && <button className="quiet wide" onClick={() => setLimit(limit + 60)}>عرض المزيد</button>}
        </>
      ) : (
        <>
          {books.length === 0 && <div className="empty"><h2>ما فيه كتب بعد</h2><p>تظهر هنا بعد أن يرفع المشرف ملف الكتب.</p></div>}
          {picks.length > 0 && <><h2 className="list-title">{me.favorite_genre ? `من رفّك المفضل: ${me.favorite_genre}` : 'كتب تتعرف عليها اليوم'}</h2>
            <ul className="rows">{picks.map((b) => <Row key={b.no} book={b} list={picks} />)}</ul></>}
        </>
      )}
      {updated && <p className="updated">آخر تحديث للبيانات: {updated}</p>}
    </section>
  );
}

const LONG = 260;

export function BookScreen({ no, books, me, api, onBook, flash, show3d }: {
  no: number; books: Book[]; me: Profile; api: Api; onBook: (b: Book) => void; flash: (t: string) => void; show3d: (no: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const book = books.find((b) => b.no === no);
  const like = useMemo(() => (book ? similar(book, books, 10) : []), [book, books]);
  const back = () => { if (history.state?.inApp) history.back(); else location.hash = '#/'; };

  if (!book) return <section><button className="back" onClick={back}>رجوع</button><div className="empty"><h2>ما فيه كتاب برقم {no}</h2></div></section>;

  const slot = parseSlot(book.slot);
  const where = slot && describeSlot(slot);
  const beside = slot ? neighbourCodes(slot).map((c) => books.find((b) => b.slot === c)).filter((b): b is Book => !!b) : [];
  const sup = me.role === 'supervisor';
  const i = trail.indexOf(no);
  const prev = i > 0 ? trail[i - 1] : null, next = i >= 0 && i < trail.length - 1 ? trail[i + 1] : null;
  const step = (n: number | null) => { if (n) open(n, [], true); };

  // Arabic pages turn to the right: dragging right brings the next book.
  const start = (e: TouchEvent) => {
    touch.current = e.touches.length === 1 && !(e.target as Element).closest('.shelf-row') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const end = (e: TouchEvent) => {
    const t = touch.current, f = e.changedTouches[0];
    touch.current = null;
    if (!t || Math.abs(f.clientX - t.x) < 70 || Math.abs(f.clientY - t.y) > 45) return;
    step(f.clientX > t.x ? next : prev);
  };

  async function toggle() {
    setBusy(true);
    try {
      const avail = !book!.available;
      onBook(await api.saveBook(no, avail ? { available: true, ...(book!.qty === 0 ? { qty: null } : {}) } : { available: false }));
      flash(avail ? 'رجع الكتاب متوفراً' : 'تم التنبيه: نفد من المخزون');
    } catch (e) { flash(say(e)); }
    setBusy(false);
  }

  if (editing) return <Editor api={api} book={book} books={books} onClose={() => setEditing(false)} onSaved={(b) => { onBook(b); setEditing(false); flash('تم حفظ التعديل'); }} />;

  return (
    <article className="book" onTouchStart={start} onTouchEnd={end}>
      <div className="book-bar">
        <button className="back" onClick={back}>رجوع</button>
        {(prev || next) && <span className="stepper">
          <button aria-label="الكتاب السابق" disabled={!prev} onClick={() => step(prev)}>→</button>
          <small>{i + 1} من {trail.length}</small>
          <button aria-label="الكتاب التالي" disabled={!next} onClick={() => step(next)}>←</button>
        </span>}
      </div>
      {!book.available && <p className="sold" role="status"><b>نفد من المخزون</b>{like.length > 0 && <span>اقترح بديلاً من الكتب القريبة تحت.</span>}</p>}

      <div className="book-top">
        <Cover book={book} width={480} />
        <div>
          <No value={book.no} big />
          <h1>{book.title}</h1>
          {book.author && <p className="author">{book.author}</p>}
          <Price value={book.price} />
          {sup && book.qty !== null && <p className="qty">الكمية: {book.qty}</p>}
        </div>
      </div>
      {sup && (
        <div className="actions">
          <button className={book.available ? 'danger' : 'primary'} disabled={busy} onClick={toggle}>{book.available ? 'نفد من المخزون' : 'رجع متوفراً'}</button>
          <button className="secondary" onClick={() => setEditing(true)}>تعديل المعلومات</button>
        </div>
      )}

      {slot && where ? (
        <section className={`where z-${slot.zone}`}>
          <div className="where-head">
            <div><h2>{where.place}</h2><p>{where.row}</p><p>{where.col}</p></div>
            <span className="slot big" dir="ltr">{slot.code}</span>
          </div>
          <ShelfView slot={slot} />
          {slot.zone !== 'W' && <BoothMap slot={slot} />}
          <div className="where-foot">
            {beside.length > 0 && <p className="beside">جنبه على نفس الصف: {beside.map((b) => b.title).join(' · ')}</p>}
            <button className="secondary wide" onClick={() => show3d(no)}>شوف مكانه في 3D Booth</button>
          </div>
        </section>
      ) : <p className="where none">مكان الكتاب غير مسجّل. اسأل المشرف.</p>}

      <section>
        <h2>عن الكتاب</h2>
        {book.description ? <>
          <p className={!more && book.description.length > LONG ? 'desc short' : 'desc'}>{book.description}</p>
          {book.description.length > LONG && <button className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'عرض أقل' : 'اقرأ الباقي'}</button>}
        </> : <p className="muted">ما وصلنا وصف لهذا الكتاب بعد.</p>}
        <dl>
          {([['التصنيف', book.genre], ['النوع', book.kind], ['الصفحات', book.pages], ['سنة النشر', book.year], ['الناشر', book.publisher], ['ISBN', book.isbn]] as const)
            .filter(([, v]) => v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>

      {like.length > 0 && <section><h2>كتب قريبة منه</h2>
        <ul className="shelf-row">{like.map((b) => (
          <li key={b.no}><button onClick={() => open(b.no, like)}>
            <Cover book={b} width={480} /><strong>{b.title}</strong>
            <span className="tagline"><No value={b.no} /><Price value={b.price} /></span>
          </button></li>
        ))}</ul></section>}
    </article>
  );
}
