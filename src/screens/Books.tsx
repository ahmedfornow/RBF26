import { Suspense, lazy, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { say, type Api } from '../data/api';
import { coverCors, coverUrl, type CoverSize } from '../lib/cover';
import { dayName, greeting, today } from '../lib/day';
import { buildIndex, search, similar } from '../lib/search';
import { WALL, describeSlot, neighbourCodes, parseSlot, type Slot } from '../lib/slot';
import { GENRES, type Book, type Profile } from '../types';
import { BoothMap, ShelfView } from './BoothMap';
import { Editor } from './Editor';
import { Guard } from './Guard';
import { Swap } from './Swap';
import type { Step } from './WhereLive';

const WhereLive = lazy(() => import('./WhereLive'));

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
  // A picture lost to a dropped connection is asked for again before giving up on it.
  const [miss, setMiss] = useState(0);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (miss < 1 || miss > 2) return;
    const t = setTimeout(() => setAgain(miss), miss * 1800);
    return () => clearTimeout(t);
  }, [miss]);
  if (!book.cover_url || miss > again) return <span className="cover blank" aria-hidden="true"><b>{book.title}</b></span>;
  return <img key={again} className="cover" src={coverUrl(book.cover_url, width)} crossOrigin={coverCors(book.cover_url)} alt="" loading="lazy" decoding="async" onError={() => setMiss(again + 1)} />;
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
      <button className={!book.available ? 'row out' : book.finished ? 'row done-row' : 'row'} onClick={() => open(book.no, list)}>
        <Cover book={book} width={128} />
        <span className="row-text">
          <strong>{book.title}</strong>
          <span className="by">{book.author ?? book.genre ?? ''}</span>
          <span className="tagline"><No value={book.no} />{book.available ? <>{book.finished && <em className="done">منتهي</em>}<Price value={book.price} /></> : <em className="gone">نفد من المخزون</em>}</span>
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

/** Where the book is, as three steps a seller walks: which counter, which row, which column. The picture follows them. */
function Where({ book, slot, books, show3d }: { book: Book; slot: Slot; books: Book[]; show3d: (no: number) => void }) {
  const [near, setNear] = useState(false);
  const [flat, setFlat] = useState(false);
  const [step, setStep] = useState<Step>(1);
  const [go, setGo] = useState<{ step: Step | 0; n: number }>({ step: 0, n: 0 });
  const box = useRef<HTMLElement>(null);
  const w = describeSlot(slot);
  const lines = [w.place, w.row, w.col];
  const beside = neighbourCodes(slot).map((c) => books.find((b) => b.slot === c)).filter((b): b is Book => !!b);

  // Starts when it comes into view and the person has stopped flicking through books.
  useEffect(() => {
    let timer = 0;
    const eye = new IntersectionObserver(([e]) => {
      clearTimeout(timer);
      if (e.isIntersecting) timer = window.setTimeout(() => { setNear(true); eye.disconnect(); }, 350);
    }, { threshold: 0.35 });
    eye.observe(box.current!);
    return () => { clearTimeout(timer); eye.disconnect(); };
  }, []);

  const still = <><ShelfView slot={slot} />{slot.zone !== 'W' && <BoothMap slot={slot} />}</>;
  const wait = <div className="live"><p>نمشي لمكانه…</p></div>;
  return (
    <section ref={box} className={`where z-${slot.zone}`}>
      <div className="where-head"><h2>وين تلقاه</h2><span className="slot big" dir="ltr">{slot.code}</span></div>
      {flat ? still : !near ? wait : (
        <Guard fallback={still}><Suspense fallback={wait}>
          <WhereLive book={book} books={books} go={go} onStep={setStep} onFail={() => setFlat(true)} onOpen={() => show3d(book.no)} />
        </Suspense></Guard>
      )}
      <ol className="walk">{lines.map((t, i) => (
        <li key={i}><button disabled={flat} aria-current={!flat && step === i + 1 ? 'step' : undefined} onClick={() => setGo({ step: (i + 1) as Step, n: go.n + 1 })}><i>{i + 1}</i>{t}</button></li>
      ))}</ol>
      <div className="where-foot">
        {beside.length > 0 && <p className="beside">جنبه: {beside.map((b, i) => (
          <span key={b.no}>{i > 0 && ' · '}<button className="link" onClick={() => open(b.no, beside)}>{b.title}</button></span>))}</p>}
        {!flat && <button className="link" onClick={() => setGo({ step: 0, n: go.n + 1 })}>أعد الطريق</button>}
      </div>
    </section>
  );
}

/** A title kept in a stock box: still for sale, fetched when someone asks for it. */
function Stock({ slot, gone }: { slot: Slot; gone: boolean }) {
  const box = <><b>صندوق المخزون {slot.unit}</b> ({WALL.names[slot.unit - 1]})</>;
  return (
    <section className="where z-S">
      <div className="where-head"><h2>وين تلقاه</h2><span className="slot big" dir="ltr">{slot.code}</span></div>
      <p className="stock">{gone ? <>ما هو معروض على الرفوف، ومكانه {box}، لكن نسخه نفدت.</> : <>ما هو معروض على الرفوف. نسخه في {box}، السطر {slot.col} في قائمة الصندوق.</>}</p>
    </section>
  );
}

export function BookScreen({ no, books, me, api, onBook, flash, show3d }: {
  no: number; books: Book[]; me: Profile; api: Api; onBook: (b: Book) => void; flash: (t: string) => void; show3d: (no: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const zoom = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const book = books.find((b) => b.no === no);
  const like = useMemo(() => (book ? similar(book, books, 10) : []), [book, books]);
  const back = () => { if (history.state?.inApp) history.back(); else location.hash = '#/'; };

  if (!book) return <section><button className="back" onClick={back}>رجوع</button><div className="empty"><h2>ما فيه كتاب برقم {no}</h2></div></section>;

  const slot = parseSlot(book.slot);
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

  async function finish() {
    setBusy(true);
    try {
      const done = !book!.finished;
      onBook(await api.saveBook(no, { finished: done }));
      flash(done ? 'تم التعليم: منتهي، مكانه فارغ على الطاولة' : 'رجع الكتاب على الطاولة');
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
      {book.available && book.finished && <p className="sold finished" role="status"><b><i className="done-dot" />منتهي</b><span>نسخه على الطاولة خلصت ومكانه فارغ. اسأل المشرف عن نسخ من المستودع.</span></p>}

      <header className="hero">
        {book.cover_url && <img className="hero-back" src={coverUrl(book.cover_url, 128)} crossOrigin={coverCors(book.cover_url)} alt="" />}
        <button className="tome" onClick={() => book.cover_url && zoom.current?.showModal()} aria-label={book.cover_url ? 'تكبير الغلاف' : undefined} disabled={!book.cover_url}>
          <span className="tome-in"><Cover book={book} width={480} /><i className="tome-pages" /></span>
        </button>
        <div className="hero-text">
          <No value={book.no} big />
          <h1>{book.title}</h1>
          {book.author && <p className="author">{book.author}</p>}
        </div>
      </header>
      <ul className="facts">
        <li><Price value={book.price} /></li>
        <li className={book.available ? 'ok' : 'gone'}>{book.available ? 'متوفر' : 'نفد'}{sup && book.qty !== null && <small>{book.qty} نسخة</small>}</li>
        {book.genre && <li>{book.genre}</li>}
      </ul>
      {book.cover_url && <dialog ref={zoom} className="big-cover" onClick={() => zoom.current?.close()}>
        <img src={coverUrl(book.cover_url, 480)} crossOrigin={coverCors(book.cover_url)} alt={`غلاف ${book.title}`} /><button className="secondary">إغلاق</button>
      </dialog>}
      {sup && (
        <div className="actions">
          <button className={book.available ? 'danger' : 'primary'} disabled={busy} onClick={toggle}>{book.available ? 'نفد من المخزون' : 'رجع متوفراً'}</button>
          {book.available && book.finished !== undefined && <button className={book.finished ? 'primary' : 'secondary danger-line'} disabled={busy} onClick={finish} aria-pressed={!!book.finished}>{book.finished ? 'رجع على الطاولة' : 'منتهي'}</button>}
          <button className="secondary" onClick={() => setEditing(true)}>تعديل المعلومات</button>
          <button className="secondary" aria-expanded={swapping} onClick={() => setSwapping(!swapping)}>تبديل المكان</button>
        </div>
      )}
      {sup && swapping && <Swap api={api} book={book} books={books} onBook={onBook} flash={flash} onClose={() => setSwapping(false)} />}

      {slot?.zone === 'S' ? <Stock slot={slot} gone={!book.available} /> : slot ? <Where book={book} slot={slot} books={books} show3d={show3d} /> : <p className="where none">{book.available ? 'مكان الكتاب غير مسجّل. اسأل المشرف.' : 'الكتاب نفد وليس له مكان في الجناح.'}</p>}

      <section>
        <h2>عن الكتاب</h2>
        {book.description ? <>
          <p className={!more && book.description.length > LONG ? 'desc short' : 'desc'}>{book.description}</p>
          {book.description.length > LONG && <button className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'عرض أقل' : 'اقرأ الباقي'}</button>}
        </> : <p className="muted">ما وصلنا وصف لهذا الكتاب بعد.</p>}
        <dl>
          {([['النوع', book.kind], ['الصفحات', book.pages], ['سنة النشر', book.year], ['الناشر', book.publisher], ['ISBN', book.isbn], ['الكرتون', book.carton === '0' ? null : book.carton ?? null]] as const)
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
