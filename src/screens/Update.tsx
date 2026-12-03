import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { say, type Api } from '../data/api';
import { stamp, today } from '../lib/day';
import { LABEL, downloadWorkbook, readWorkbook, reviewSheet, type Review } from '../lib/excel';
import type { Book, ImportLog } from '../types';
import { Editor } from './Editor';
import { open } from './Books';

const show = (key: string, v: unknown) => {
  if (v === null || v === undefined || v === '') return 'فارغ';
  if (key === 'available') return v ? 'متوفر' : 'نفد';
  const s = String(v);
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
};

export function UpdateScreen({ api, books, refresh, onBook, flash }: {
  api: Api; books: Book[]; refresh: () => Promise<Book[]>; onBook: (b: Book) => void; flash: (t: string) => void;
}) {
  const [review, setReview] = useState<(Review & { file: string }) | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [log, setLog] = useState<ImportLog[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const loadLog = useCallback(() => api.imports().then(setLog).catch(() => {}), [api]);
  useEffect(() => { void loadLog(); }, [loadLog]);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      let sheet;
      try { sheet = await readWorkbook(file); } catch { flash('ما قدرنا نقرأ الملف. تأكد أنه محفوظ بصيغة xlsx.'); setBusy(false); return; }
      // Compare with the newest data, not with what this phone loaded earlier.
      setReview({ ...reviewSheet(sheet, await refresh()), file: file.name });
      setSkip(new Set()); setAll(false);
    } catch (x) { flash(say(x)); }
    setBusy(false);
  }
  async function publish() {
    const chosen = review!.changes.filter((c) => !skip.has(c.no));
    setBusy(true);
    try {
      await api.applyImport(review!.file, chosen.map(({ no, patch }) => ({ no, patch })));
      setReview(null);
      flash(`تم نشر التغييرات: ${chosen.length}`);
      await Promise.all([refresh(), loadLog()]);
    } catch (x) { flash(say(x)); }
    setBusy(false);
  }
  async function undo(i: ImportLog) {
    if (!confirm(`التراجع عن «${i.file_name}»؟ ترجع القيم كما كانت قبله، وتبقى التعديلات اللي صارت بعده.`)) return;
    setBusy(true);
    try { await api.undoImport(i.id); await Promise.all([refresh(), loadLog()]); flash('تم التراجع'); } catch (x) { flash(say(x)); }
    setBusy(false);
  }

  if (adding) return <Editor api={api} book={null} books={books} onClose={() => setAdding(false)} onSaved={(b) => { onBook(b); setAdding(false); flash('تمت إضافة الكتاب'); open(b.no); }} />;

  if (review) {
    const count = review.changes.length - skip.size;
    const fresh = review.changes.filter((c) => c.isNew).length;
    const out = review.changes.filter((c) => c.patch.available === false && c.before?.available).length;
    return (
      <section className="update">
        <h1>راجع قبل النشر</h1>
        <p className="lead">{review.file}</p>
        <ul className="tally">
          <li><b>{review.changes.length - fresh}</b> تعديل</li><li><b>{fresh}</b> كتاب جديد</li><li><b>{out}</b> نفد</li><li><b>{review.problems.length}</b> صف فيه مشكلة</li>
        </ul>
        {review.problems.length > 0 && (
          <div className="problems"><h2>صفوف ما راح تنشر</h2>
            <ul>{review.problems.slice(0, 30).map((p, i) => <li key={i}>الصف {p.row}: {p.text}</li>)}</ul>
            {review.problems.length > 30 && <p>وغيرها {review.problems.length - 30}.</p>}</div>
        )}
        {review.changes.length === 0 && <div className="empty"><h2>ما فيه تغييرات</h2><p>بيانات الملف تطابق الموقع.</p></div>}
        <ul className="changes">{review.changes.slice(0, all ? undefined : 50).map((c) => (
          <li key={c.no}><label>
            <input type="checkbox" checked={!skip.has(c.no)} onChange={() => { const s = new Set(skip); if (!s.delete(c.no)) s.add(c.no); setSkip(s); }} />
            <span><strong><span className="no">{c.no}</span> {c.title}</strong>
              {c.isNew ? <em>كتاب جديد</em> : Object.entries(c.patch).map(([k, v]) => (
                <span key={k} className="diff">{LABEL[k as keyof typeof LABEL]}: <del>{show(k, c.before?.[k as keyof Book])}</del> ← <ins>{show(k, v)}</ins></span>
              ))}</span>
          </label></li>
        ))}</ul>
        {!all && review.changes.length > 50 && <button className="quiet wide" onClick={() => setAll(true)}>عرض كل التغييرات ({review.changes.length})</button>}
        <div className="actions sticky">
          <button className="primary" disabled={busy || count === 0} onClick={publish}>{busy ? 'جاري النشر…' : `نشر التغييرات (${count})`}</button>
          <button className="secondary" disabled={busy} onClick={() => setReview(null)}>إلغاء</button>
        </div>
      </section>
    );
  }

  const latest = log.find((i) => !i.undone_at);
  return (
    <section className="update">
      <h1>تحديث الكتب</h1>
      <div className="steps">
        <div><h2>نزّل الملف الحالي</h2><p>فيه آخر الأسعار والتوفر. عدّل عليه واحفظه.</p>
          <button className="secondary" disabled={!books.length} onClick={() => downloadWorkbook(books, `كتب-المعرض-${today()}.xlsx`).catch((e) => flash(say(e)))}>تنزيل ملف Excel</button></div>
        <div><h2>ارفعه بعد التعديل</h2><p>تشوف كل تغيير قبل ما ينشر للباعة.</p>
          <label className="file primary">{busy ? 'جاري القراءة…' : 'اختيار ملف Excel'}<input type="file" accept=".xlsx" disabled={busy} onChange={pick} /></label></div>
      </div>
      <p className="muted">لتعديل كتاب واحد، ابحث عنه وافتح بطاقته. <button className="link" onClick={() => setAdding(true)}>إضافة كتاب جديد</button></p>
      {log.length > 0 && <><h2 className="list-title">آخر الملفات المنشورة</h2>
        <ul className="log">{log.map((i) => (
          <li key={i.id}><span><strong>{i.file_name}</strong><small>{stamp(i.created_at)} · التغييرات: {i.count}{i.undone_at ? ' · تم التراجع عنه' : ''}</small></span>
            {i === latest && <button className="quiet" disabled={busy} onClick={() => undo(i)}>تراجع</button>}</li>
        ))}</ul></>}
    </section>
  );
}
