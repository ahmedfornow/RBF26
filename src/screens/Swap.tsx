import { useMemo, useState } from 'react';
import { say, type Api } from '../data/api';
import { buildIndex, search } from '../lib/search';
import { describeSlot, parseSlot } from '../lib/slot';
import type { Book } from '../types';
import { Cover, No } from './Books';

const where = (code: string | null) => {
  const s = parseSlot(code);
  if (!s) return 'بلا مكان';
  const d = describeSlot(s);
  return `${d.place} · ${d.row} · ${d.col}`;
};

/** The two changes that swap the places of two books. One saved step: both move or neither does, and it can be
 *  undone from «الإدارة» like an uploaded file. */
export const swapChanges = (a: Book, b: Book) => [{ no: a.no, patch: { slot: b.slot } }, { no: b.no, patch: { slot: a.slot } }];
export const swapName = (a: Book, b: Book) => `تبديل مكان: ${a.no} (${a.slot ?? 'بلا مكان'}) ↔ ${b.no} (${b.slot ?? 'بلا مكان'})`;

/** For supervisors: swap this book's place with another book's. */
export function Swap({ api, book, books, onBook, flash, onClose }: {
  api: Api; book: Book; books: Book[]; onBook: (b: Book) => void; flash: (t: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [other, setOther] = useState<Book | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const index = useMemo(() => buildIndex(books.filter((b) => b.no !== book.no)), [books, book.no]);
  const found = useMemo(() => {
    const t = query.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
    const code = t.toUpperCase();
    const byCode = books.filter((b) => b.no !== book.no && b.slot === code);
    return byCode.length ? byCode : search(index, t, 6);
  }, [query, index, books, book.no]);

  async function go() {
    if (!other) return;
    setBusy(true); setError('');
    try {
      await api.applyImport(swapName(book, other), swapChanges(book, other));
      onBook({ ...book, slot: other.slot });
      onBook({ ...other, slot: book.slot });
      const iso = (c: string | null) => (c ? `⁦${c}⁩` : 'بلا مكان');
      flash(`تم التبديل: الكتاب ${book.no} صار في ${iso(other.slot)}، والكتاب ${other.no} في ${iso(book.slot)}`);
      onClose();
    } catch (x) { setError(say(x)); setBusy(false); }
  }

  return (
    <section className="swap">
      <h2>تبديل المكان مع كتاب ثاني</h2>
      {!other ? <>
        <label>اكتب رقم الكتاب الثاني أو اسمه أو رمز مكانه
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="مثال: 522 أو R-L2-30" />
        </label>
        {query.trim() && (found.length ? <ul className="swap-list">{found.map((b) => (
          <li key={b.no}><button onClick={() => setOther(b)}>
            <Cover book={b} width={128} />
            <span><span className="tagline"><No value={b.no} /><bdi dir="ltr">{b.slot ?? 'بلا مكان'}</bdi></span><strong>{b.title}</strong></span>
          </button></li>
        ))}</ul> : <p className="muted">ما لقينا كتاباً بهذا.</p>)}
        <div className="actions"><button className="secondary" onClick={onClose}>إلغاء</button></div>
      </> : <>
        <ol className="swap-plan">
          <li><b>{book.no} · {book.title}</b><span>ينتقل إلى: {where(other.slot)} <bdi dir="ltr" className="code">{other.slot ?? ''}</bdi></span></li>
          <li><b>{other.no} · {other.title}</b><span>ينتقل إلى: {where(book.slot)} <bdi dir="ltr" className="code">{book.slot ?? ''}</bdi></span></li>
        </ol>
        <p className="muted">ينحفظ التبديل للكتابين معاً، وتقدر تتراجع عنه من «الإدارة» تحت «آخر الملفات المنشورة». بدّل الكتابين على الرف بنفسك أيضاً.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" disabled={busy} onClick={go}>بدّل المكانين</button>
          <button className="secondary" disabled={busy} onClick={() => setOther(null)}>اختر كتاباً آخر</button>
        </div>
      </>}
    </section>
  );
}
