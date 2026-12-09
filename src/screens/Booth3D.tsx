import { useEffect, useMemo, useRef, useState } from 'react';
import { buildIndex, search } from '../lib/search';
import { describeSlot, neighbourCodes, parseSlot } from '../lib/slot';
import type { Book } from '../types';
import { Cover, No, Price, open } from './Books';
import type { BoothScene, View } from './boothScene';
import { booth, shelve } from './boothShared';

const VIEWS: [View, string][] = [['all', 'الجناح كامل'], ['N', 'اليسار'], ['F', 'الأمام'], ['R', 'اليمين'], ['W', 'الجدار'], ['top', 'من فوق']];

export default function Booth3D({ books, focus, active }: { books: Book[]; focus: { no: number } | null; active: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BoothScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [view, setView] = useState<View | null>('all');
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const index = useMemo(() => buildIndex(books), [books]);
  const hits = useMemo(() => (query.trim() ? search(index, query, 6) : []), [index, query]);

  useEffect(() => {
    if (!active) return;
    try {
      const s = booth();
      s.attach(host.current!, false, (no) => { setPicked(no); if (no) { setView(null); s.focus(no); } }, (d, t) => setProgress(t ? d / t : 1));
      scene.current = s;
    } catch (e) { console.error(e); setFailed(true); }
    return () => { scene.current = null; };
  }, [active]);

  useEffect(() => { if (active && !failed) void shelve(books); }, [active, books, failed]);

  const show = (no: number) => { setQuery(''); setView(null); setPicked(no); scene.current?.focus(no); };
  useEffect(() => {
    if (!focus) return;
    // The shelves may still be going up when this opens from a book's page.
    let tries = 0;
    const timer = setInterval(() => { if (scene.current?.focus(focus.no) || ++tries > 40) clearInterval(timer); }, 100);
    setPicked(focus.no); setView(null);
    return () => clearInterval(timer);
  }, [focus]);

  const book = books.find((b) => b.no === picked);
  const slot = parseSlot(book?.slot);
  const [before, after] = useMemo(() => {
    if (!slot) return [];
    const at = (col: number) => { const c = neighbourCodes(slot).find((x) => Number(x.slice(-2)) === col); return c ? books.find((b) => b.slot === c) : undefined; };
    return [at(slot.col - 1), at(slot.col + 1)];
  }, [slot?.code, books]);

  if (failed) return <section className="empty"><h2>جهازك ما يعرض 3D</h2><p>جرّب متصفح ثاني، أو استخدم البحث وخريطة المكان في بطاقة الكتاب.</p></section>;
  return (
    <section className="booth3d" aria-label="الجناح ثلاثي الأبعاد">
      <div className="stage" ref={host} />
      <div className="b3-top">
        <div className="search-box">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث وشوف مكانه" aria-label="ابحث عن كتاب في الجناح" autoComplete="off"
            onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { e.currentTarget.blur(); show(hits[0].no); } }} />
          {query && <button aria-label="مسح البحث" onClick={() => setQuery('')}>×</button>}
        </div>
        {query.trim() && (
          <ul className="b3-hits">
            {hits.map((b) => <li key={b.no}><button onClick={() => show(b.no)}><No value={b.no} /><span>{b.title}</span><bdi dir="ltr">{b.slot ?? '—'}</bdi></button></li>)}
            {!hits.length && <li className="muted">ما لقينا كتاباً بهذا البحث</li>}
          </ul>
        )}
        {!query.trim() && <div className="chips">{VIEWS.map(([v, t]) => <button key={v} className="chip" aria-pressed={view === v} onClick={() => { setView(v); setPicked(null); scene.current?.go(v); }}>{t}</button>)}</div>}
      </div>
      <div className="b3-zoom">
        <button aria-label="تقريب" onClick={() => scene.current?.zoom(0.62)}>+</button>
        <button aria-label="إبعاد" onClick={() => scene.current?.zoom(1.6)}>−</button>
      </div>
      {book ? (
        <div className="b3-card">
          <Cover book={book} width={128} />
          <div className="b3-info">
            <div className="tagline"><No value={book.no} />{book.available ? <>{book.finished && <em className="done">منتهي</em>}<Price value={book.price} /></> : <em className="gone">نفد من المخزون</em>}</div>
            <strong>{book.title}</strong>
            {slot ? <small>{describeSlot(slot).place} · {describeSlot(slot).row}</small> : <small>مكانه غير مسجّل</small>}
          </div>
          <button className="x" aria-label="إغلاق" onClick={() => setPicked(null)}>×</button>
          <div className="b3-nav">
            {/* Left and right on screen are left and right on the shelf. */}
            <button className="secondary" disabled={!after} aria-label="الكتاب اللي على يمينه" onClick={() => after && show(after.no)}>→</button>
            <button className="primary" onClick={() => open(book.no)}>فتح البطاقة</button>
            <button className="secondary" disabled={!before} aria-label="الكتاب اللي على يساره" onClick={() => before && show(before.no)}>←</button>
          </div>
        </div>
      ) : <p className="b3-hint">{progress < 1 ? `نرتّب الأغلفة ${Math.round(progress * 100)}٪` : view === 'all' || view === 'top' ? 'اسحب للدوران، وقرّب بإصبعين، واضغط أي كتاب' : 'اسحب لتتصفح الرف، وقرّب بإصبعين، واضغط أي كتاب'}</p>}
    </section>
  );
}
