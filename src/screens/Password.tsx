import { useState, type FormEvent } from 'react';
import { say, type Api } from '../data/api';
import type { Profile } from '../types';

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).trim();
export const MIN_PASSWORD = 6;

/** Offered once after the first sign-in, and always available from the person's own page. */
export function PasswordScreen({ api, me, first, onDone, onSkip }: { api: Api; me: Profile; first: boolean; onDone: () => void; onSkip: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function go(e: FormEvent) {
    e.preventDefault();
    const a = latin(current), b = latin(next);
    if (b.length < MIN_PASSWORD) return setError(`كلمة المرور الجديدة لازم تكون ${MIN_PASSWORD} خانات أو أكثر.`);
    if (a === b) return setError('اختر كلمة مرور مختلفة عن الحالية.');
    setBusy(true); setError('');
    try { await api.changePassword(me.username, a, b); onDone(); } catch (x) { setError(say(x)); setBusy(false); }
  }
  return (
    <main className="enter">
      <header>
        <h1>{first ? 'اختر كلمة مرور خاصة فيك' : 'تغيير كلمة المرور'}</h1>
        {first && <p>{me.role === 'supervisor' ? 'حسابك يقدر يعدّل الأسعار، وكلمة المرور الحالية سهلة التخمين. غيّرها الآن.' : 'كلمة المرور الحالية مؤقتة. غيّرها عشان ما يدخل أحد باسمك.'}</p>}
      </header>
      <form onSubmit={go}>
        <input type="text" name="username" value={me.username} autoComplete="username" readOnly hidden />
        <label>كلمة المرور الحالية
          <input dir="ltr" type={show ? 'text' : 'password'} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </label>
        <label>كلمة المرور الجديدة <small>{MIN_PASSWORD} خانات أو أكثر، أرقام أو حروف</small>
          <input dir="ltr" type={show ? 'text' : 'password'} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" autoCapitalize="none" required />
        </label>
        <label className="tick"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> إظهار كلمة المرور</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'لحظة…' : 'حفظ كلمة المرور'}</button>
        <button type="button" className="quiet" onClick={onSkip}>{first ? 'لاحقاً' : 'رجوع'}</button>
      </form>
    </main>
  );
}
