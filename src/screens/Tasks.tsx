import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { say, type Api } from '../data/api';
import { dayName, today } from '../lib/day';
import type { Mark, Profile, Task } from '../types';

export interface Day { tasks: Task[]; marks: Mark[]; date: string }
export const loadDay = async (api: Api): Promise<Day> => {
  const date = today();
  const [tasks, marks] = await Promise.all([api.tasks(date), api.marks(date)]);
  return { tasks, marks, date };
};
export const dueToday = (d: Day) => d.tasks.filter((t) => !t.on_date || t.on_date === d.date);
export const pending = (d: Day, me: Profile) => dueToday(d).filter((t) => !d.marks.some((m) => m.task_id === t.id && m.user_id === me.id));

/** What a seller reads before the shift. */
export function TodayScreen({ api, me, day, reload, flash }: { api: Api; me: Profile; day: Day | null; reload: () => Promise<void>; flash: (t: string) => void }) {
  const [busy, setBusy] = useState(0);
  if (!day) return <section className="today"><h1>اليوم</h1><p className="muted">ما قدرنا نحمّل ملاحظات اليوم. تأكد من الإنترنت.</p></section>;
  const items = dueToday(day);
  const done = (t: Task) => day.marks.some((m) => m.task_id === t.id && m.user_id === me.id);
  const left = items.filter((t) => !done(t)).length;

  async function tick(t: Task) {
    setBusy(t.id);
    try { await api.setMark(t.id, day!.date, !done(t)); await reload(); } catch (e) { flash(say(e)); }
    setBusy(0);
  }
  const list = (kind: Task['kind'], title: string) => {
    const l = items.filter((t) => t.kind === kind);
    return l.length > 0 && (
      <><h2 className="list-title">{title}</h2>
        <ul className="tasks">{l.map((t) => (
          <li key={t.id} className={done(t) ? 'done' : ''}>
            <p>{t.body}</p>
            {t.assigned_to && <small>لك أنت</small>}
            <button className={done(t) ? 'quiet' : 'secondary'} aria-pressed={done(t)} disabled={busy === t.id} onClick={() => tick(t)}>
              {kind === 'note' ? (done(t) ? 'قرأتها' : 'علّمها كمقروءة') : done(t) ? 'تمت' : 'علّمها كمنجزة'}
            </button>
          </li>
        ))}</ul></>
    );
  };
  return (
    <section className="today">
      <h1>{dayName(day.date)}</h1>
      <p className="lead">{items.length === 0 ? 'ما فيه ملاحظات اليوم. بالتوفيق في دوامك.' : left ? `باقي لك ${left} قبل ما تبدأ.` : `كل شيء جاهز يا ${me.display_name}. بالتوفيق.`}</p>
      {list('note', 'ملاحظات المشرفين')}
      {list('check', 'تشيك ليست')}
    </section>
  );
}

const WHEN = [['today', 'اليوم'], ['tomorrow', 'بكرة'], ['daily', 'كل يوم']] as const;

/** Where supervisors write notes and checks, and see who has gone through them. */
export function AssignScreen({ api, day, reload, flash }: { api: Api; day: Day | null; reload: () => Promise<void>; flash: (t: string) => void }) {
  const [sellers, setSellers] = useState<Profile[]>([]);
  const [kind, setKind] = useState<Task['kind']>('note');
  const [body, setBody] = useState('');
  const [to, setTo] = useState('');
  const [when, setWhen] = useState<(typeof WHEN)[number][0]>('today');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.sellers().then(setSellers).catch((e) => flash(say(e))), [api, flash]);
  useEffect(() => { void load(); }, [load]);
  const name = (p: Profile | undefined) => p?.display_name ?? p?.username ?? '';

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.addTask({ kind, body: body.trim(), assigned_to: to || null, on_date: when === 'daily' ? null : today(Date.now(), when === 'tomorrow' ? 1 : 0) });
      setBody(''); await reload(); flash('تم الإرسال');
    } catch (x) { flash(say(x)); }
    setBusy(false);
  }
  async function remove(t: Task) {
    if (!confirm('حذف هذا البند من عند الباعة؟')) return;
    try { await api.removeTask(t.id); await reload(); } catch (x) { flash(say(x)); }
  }

  return (
    <section className="today">
      <h1>ملاحظات الفريق</h1>
      <form className="compose" onSubmit={add}>
        <fieldset className="switch"><legend>النوع</legend>
          <button type="button" aria-pressed={kind === 'note'} onClick={() => setKind('note')}>ملاحظة</button>
          <button type="button" aria-pressed={kind === 'check'} onClick={() => setKind('check')}>تشيك ليست</button>
        </fieldset>
        <label>{kind === 'note' ? 'الملاحظة' : 'المطلوب إنجازه'}
          <textarea rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === 'note' ? 'مثال: توقيع الساعة 6، خلّوا الواجهة فاضية' : 'مثال: ترتيب الصف الأقرب للزائر'} />
        </label>
        <label>لمن
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">كل الباعة</option>
            {sellers.map((s) => <option key={s.id} value={s.id}>{s.display_name ? `${s.display_name} (${s.username})` : s.username}</option>)}
          </select>
        </label>
        <fieldset className="switch"><legend>متى</legend>
          {WHEN.map(([k, t]) => <button type="button" key={k} aria-pressed={when === k} onClick={() => setWhen(k)}>{t}</button>)}
        </fieldset>
        <button className="primary" disabled={busy || !body.trim()}>إرسال للباعة</button>
      </form>

      {day && day.tasks.length > 0 && <h2 className="list-title">المرسلة</h2>}
      {day && day.tasks.length === 0 && <p className="muted">ما أرسلت شيئاً بعد. اللي تكتبه هنا يشوفه البائع أول ما يفتح الموقع.</p>}
      <ul className="tasks">{day?.tasks.map((t) => {
        const target = t.assigned_to ? sellers.filter((s) => s.id === t.assigned_to) : sellers;
        const did = new Set(day.marks.filter((m) => m.task_id === t.id).map((m) => m.user_id));
        const yes = target.filter((s) => did.has(s.id)), no = target.filter((s) => !did.has(s.id));
        const later = t.on_date && t.on_date > day.date;
        return (
          <li key={t.id}>
            <p>{t.body}</p>
            <small>{t.kind === 'note' ? 'ملاحظة' : 'تشيك ليست'} · {t.assigned_to ? name(target[0]) : 'كل الباعة'} · {t.on_date ? dayName(t.on_date) : 'كل يوم'}</small>
            {!later && (
              <details><summary>{t.kind === 'note' ? 'قرأها' : 'أنجزها'} {yes.length} من {target.length}</summary>
                {yes.length > 0 && <p>{t.kind === 'note' ? 'قرأها' : 'أنجزها'}: {yes.map(name).join('، ')}</p>}
                {no.length > 0 && <p>باقي: {no.map(name).join('، ')}</p>}
              </details>
            )}
            <button className="quiet" onClick={() => remove(t)}>حذف</button>
          </li>
        );
      })}</ul>
    </section>
  );
}
