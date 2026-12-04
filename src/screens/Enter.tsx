import { useState, type FormEvent } from 'react';
import { say, type Api } from '../data/api';
import { GENRES, type Profile } from '../types';
import { ThemeButton } from './Icons';
import { Logo } from './Logo';

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).trim();

export function Login({ api, onDone }: { api: Api; onDone: (p: Profile) => void }) {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function go(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { onDone(await api.signIn(latin(user).toLowerCase(), latin(pass))); } catch (x) { setError(say(x)); setBusy(false); }
  }
  return (
    <main className="enter door">
      <header>
        <ThemeButton />
        <Logo className="enter-logo" />
        <h1>جناح <b dir="ltr">A60</b></h1>
        <p>معرض الرياض الدولي للكتاب 2026</p>
      </header>
      <form onSubmit={go}>
        <label>اسم المستخدم
          <input dir="ltr" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
        </label>
        <label>كلمة المرور
          <input dir="ltr" type="password" inputMode="numeric" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'لحظة…' : 'دخول'}</button>
      </form>
    </main>
  );
}

/** Shown once, on the first visit: just enough to greet the person by name. */
export function Welcome({ api, me, onDone, onCancel, onPassword }: { api: Api; me: Profile; onDone: (p: Profile) => void; onCancel?: () => void; onPassword?: () => void }) {
  const [name, setName] = useState(me.display_name ?? '');
  const [genre, setGenre] = useState<string | null>(me.favorite_genre);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const first = !me.welcomed_at;

  async function go(e: FormEvent) {
    e.preventDefault();
    const display_name = name.replace(/\s+/g, ' ').trim();
    if (display_name.length < 2) return setError('اكتب اسمك عشان نناديك به.');
    setBusy(true); setError('');
    try { onDone(await api.saveProfile({ display_name, favorite_genre: genre })); } catch (x) { setError(say(x)); setBusy(false); }
  }
  return (
    <main className="enter welcome">
      <header>
        <h1>{first ? 'يا هلا فيك معنا' : 'معلوماتك'}</h1>
        {first && <p>سؤالان سريعان ونبدأ.</p>}
      </header>
      <form onSubmit={go}>
        <label>وش تحب نناديك؟
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="اسمك أو كنيتك" />
        </label>
        <fieldset>
          <legend>وش أقرب نوع كتب لك؟ <small>اختياري</small></legend>
          <div className="chips wrap">
            {GENRES.map((g) => (
              <button type="button" key={g} className="chip" aria-pressed={genre === g} onClick={() => setGenre(genre === g ? null : g)}>{g}</button>
            ))}
          </div>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{first ? 'يلا نبدأ' : 'حفظ'}</button>
        {onPassword && <button type="button" className="secondary" onClick={onPassword}>تغيير كلمة المرور</button>}
        {onCancel && <button type="button" className="quiet" onClick={onCancel}>رجوع</button>}
      </form>
    </main>
  );
}
