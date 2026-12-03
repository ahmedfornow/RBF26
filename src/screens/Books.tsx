import { useMemo, useState } from 'react';
import { say, type Api } from '../data/api';
import { dayName, greeting, today } from '../lib/day';
import { buildIndex, search, similar } from '../lib/search';
import { describeSlot, neighbourCodes, parseSlot } from '../lib/slot';
import { GENRES, type Book, type Profile } from '../types';
import { BoothMap, ShelfView } from './BoothMap';
import { Editor } from './Editor';

export const open = (no: number) => { location.hash = `#/book/${no}`; };

/** Salla's image server resizes on request, which keeps the list light on mobile data. */
const sized = (url: string, width: number) =>
  url.startsWith('https://cdn.salla.sa/') && !url.includes('/cdn-cgi/')
    ? url.replace('https://cdn.salla.sa/', `https://cdn.salla.sa/cdn-cgi/image/fit=scale-down,width=${width},format=auto/`) : url;

function Cover({ book, width }: { book: Book; width: number }) {
  const [failed, setFailed] = useState(false);
  if (!book.cover_url || failed) return <span className="cover blank" aria-hidden="true"><b>{book.title}</b></span>;
  return <img className="cover" src={sized(book.cover_url, width)} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

export const Price = ({ value }: { value: number | null }) =>
  value === null ? <span className="no-price">السعر غير مسجّل</span> : <span className="price"><b>{value}</b> ريال</span>;

function Row({ book }: { book: Book }) {
  const slot = parseSlot(book.slot);
  return (
    <li>
      <button className={book.available ? 'row' : 'row out'} onClick={() => open(book.no)}>
        <Cover book={book} width={160} />
        <span className="row-text">
          <strong>{book.title}</strong>
          <span>{book.author ?? book.genre ?? ''}</span>
          <span className="row-meta"><span className="no">{book.no}</span>{book.available ? <Price value={book.price} /> : <em>نفد من المخزون</em>}</span>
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
    return pool.map((b) => ({ b, k: (b.no * 7919 + seed * 31) % 1009 })).sort((x, y) => x.k - y.k).slice(0, 5).map((x) => x.b);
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
          <ul className="rows">{results.slice(0, limit).map((b) => <Row key={b.no} book={b} />)}</ul>
          {results.length > limit && <button className="quiet wide" onClick={() => setLimit(limit + 60)}>عرض المزيد</button>}
        </>
      ) : (
        <>
          {books.length === 0 && <div className="empty"><h2>ما فيه كتب بعد</h2><p>تظهر هنا بعد أن يرفع المشرف ملف الكتب.</p></div>}
          {picks.length > 0 && <><h2 className="list-title">{me.favorite_genre ? `من رفّك المفضل: ${me.favorite_genre}` : 'كتب تتعرف عليها اليوم'}</h2>
            <ul className="rows">{picks.map((b) => <Row key={b.no} book={b} />)}</ul></>}
        </>
      )}
      {updated && <p className="updated">آخر تحديث للبيانات: {updated}</p>}
    </section>
  );
}

export function BookScreen({ no, books, me, api, onBook, flash }: {
  no: number; books: Book[]; me: Profile; api: Api; onBook: (b: Book) => void; flash: (t: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const book = books.find((b) => b.no === no);
  const like = useMemo(() => (book ? similar(book, books) : []), [book, books]);
  const back = () => { if (history.state?.inApp) history.back(); else location.hash = '#/'; };

  if (!book) return <section><button className="back" onClick={back}>رجوع للبحث</button><div className="empty"><h2>ما فيه كتاب برقم {no}</h2></div></section>;

  const slot = parseSlot(book.slot);
  const where = slot && describeSlot(slot);
  const beside = slot ? neighbourCodes(slot).map((c) => books.find((b) => b.slot === c)).filter((b): b is Book => !!b) : [];
  const sup = me.role === 'supervisor';

  async function toggle() {
    setBusy(true);
    try {
      const next = !book!.available;
      onBook(await api.saveBook(no, next ? { available: true, ...(book!.qty === 0 ? { qty: null } : {}) } : { available: false }));
      flash(next ? 'رجع الكتاب متوفراً' : 'تم التنبيه: نفد من المخزون');
    } catch (e) { flash(say(e)); }
    setBusy(false);
  }

  if (editing) return <Editor api={api} book={book} books={books} onClose={() => setEditing(false)} onSaved={(b) => { onBook(b); setEditing(false); flash('تم حفظ التعديل'); }} />;

  return (
    <article className="book">
      <button className="back" onClick={back}>رجوع للبحث</button>
      {!book.available && <p className="sold" role="status"><b>نفد من المخزون</b>{like.length > 0 && <span>اقترح بديلاً من الكتب تحت.</span>}</p>}
      <div className="book-top">
        <Cover book={book} width={360} />
        <div>
          <p className="no">إصدار {book.no}</p>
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
          {beside.length > 0 && <p className="beside">جنبه على نفس الصف: {beside.map((b) => b.title).join(' · ')}</p>}
        </section>
      ) : <p className="where none">مكان الكتاب غير مسجّل. اسأل المشرف.</p>}

      <section>
        <h2>عن الكتاب</h2>
        {book.description ? <p className="desc">{book.description}</p> : <p className="muted">ما وصلنا وصف لهذا الكتاب بعد.</p>}
        <dl>
          {([['التصنيف', book.genre], ['النوع', book.kind], ['الصفحات', book.pages], ['سنة النشر', book.year], ['الناشر', book.publisher], ['ISBN', book.isbn]] as const)
            .filter(([, v]) => v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>

      {like.length > 0 && <section><h2>كتب قريبة منه</h2><ul className="rows">{like.map((b) => <Row key={b.no} book={b} />)}</ul></section>}
    </article>
  );
}
