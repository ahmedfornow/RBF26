import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ended, connect, say, type Api } from './data/api';
import { stamp } from './lib/day';
import { BookScreen, SearchScreen, place, type SearchState } from './screens/Books';
import { Login, Welcome } from './screens/Enter';
import { Broken, Guard } from './screens/Guard';
import { Icon, ThemeButton } from './screens/Icons';
import { Logo } from './screens/Logo';
import { PasswordScreen } from './screens/Password';
import { AssignScreen, TodayScreen, loadDay, pending, type Day } from './screens/Tasks';
import { UpdateScreen } from './screens/Update';
import { shown, type Book, type Profile } from './types';

const loadBooth = () => Promise.all([import('./screens/Booth3D'), import('./screens/WhereLive')]);
const Booth3D = lazy(() => import('./screens/Booth3D'));
history.scrollRestoration = 'manual';

type Tab = 'search' | 'booth' | 'today' | 'update';
const CACHE = 'rbf-data', FILE = './books.json';

/** The last books seen on this phone, so search keeps working when the hall's network does not. */
const readCache = async (): Promise<Book[]> => {
  try { return (await (await caches.open(CACHE)).match(FILE))?.json() ?? []; } catch { return []; }
};
const writeCache = async (b: Book[]) => { try { await (await caches.open(CACHE)).put(FILE, new Response(JSON.stringify(b))); } catch { /* storage blocked or full: the page works without it */ } };
const newest = (b: Book[]) => b.reduce((m, x) => ((x.updated_at ?? '') > m ? x.updated_at! : m), '');

/** True when a newer version has been published than the one this page is running. */
async function outdated(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  const name = /assets\/index-[\w-]+\.js/;
  const mine = name.exec([...document.scripts].map((s) => s.src).join(' '))?.[0];
  const r = await fetch('./', { cache: 'no-store' }).catch(() => null);
  const live = r?.ok ? name.exec(await r.text())?.[0] : undefined;
  return !!mine && !!live && mine !== live;
}

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => { history.replaceState({ inApp: true }, ''); setHash(location.hash); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export function App() {
  const [api, setApi] = useState<Api | null>();
  const [me, setMe] = useState<Profile | null>();
  const [fatal, setFatal] = useState('');
  useEffect(() => {
    connect().then(async (a) => {
      a?.onEnded(() => { setMe((m) => { if (m) setFatal(new Ended().message); return null; }); });
      setApi(a); setMe(a ? await a.me() : null);
    }).catch((e) => { setFatal(say(e)); setMe(null); });
  }, []);

  if (api === null) return <main className="enter"><header><h1>الموقع قيد التجهيز</h1><p>لم تُربط قاعدة البيانات بعد.</p></header></main>;
  if (!api || me === undefined) return <p className="loading">لحظة…</p>;
  if (!me) return <>{fatal && <p className="toast" role="alert">{fatal}</p>}<Login api={api} onDone={(p) => { setFatal(''); setMe(p); }} /></>;
  if (!me.welcomed_at) return <Welcome api={api} me={me} onDone={setMe} />;
  return <Home key={me.id} api={api} me={me} setMe={setMe} />;
}

function Home({ api, me, setMe }: { api: Api; me: Profile; setMe: (p: Profile | null) => void }) {
  const hash = useHash();
  const [tab, setTab] = useState<Tab>('search');
  const [books, setBooks] = useState<Book[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [net, setNet] = useState<'' | 'offline' | 'weak'>('');
  const [stale, setStale] = useState(false);
  const [pulling, setPulling] = useState(false);
  const lost = useCallback(() => setNet(navigator.onLine ? 'weak' : 'offline'), []);
  const [day, setDay] = useState<Day | null>(null);
  const [toast, setToast] = useState('');
  const [profile, setProfile] = useState(false);
  const [password, setPassword] = useState<'' | 'first' | 'asked'>('');
  const [focus, setFocus] = useState<{ no: number } | null>(null);
  const [boothUsed, setBoothUsed] = useState(false);
  const [find, setFind] = useState<SearchState>({ query: '', genre: null });
  const latest = useRef<Book[]>([]);
  const full = useRef(0); // when everything, not only what changed, was last loaded
  const keep = useCallback((b: Book[]) => { latest.current = b; setBooks(b); void writeCache(b); }, []);

  const flash = useCallback((t: string) => setToast(t), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);

  /** Everything, replacing what is here. Also how removed books disappear. */
  const refresh = useCallback(async () => {
    const b = await api.books();
    keep(b); full.current = Date.now(); setNet(''); setLoaded(true);
    return b;
  }, [api, keep]);
  const reloadDay = useCallback(async () => setDay(await loadDay(api)), [api]);

  /** The button in the top bar: a newer site loads the whole page again; otherwise every book, place and note now. */
  const pull = useCallback(async () => {
    setPulling(true);
    try {
      if (await outdated()) { location.reload(); return; }
      const before = new Map(latest.current.map((b) => [b.no, JSON.stringify(b)]));
      const after = await refresh();
      setDay(await loadDay(api));
      const n = after.filter((b) => before.get(b.no) !== JSON.stringify(b)).length + [...before.keys()].filter((no) => !after.some((b) => b.no === no)).length;
      flash(n ? `تم التحديث: تغيّر ${n} ${n === 1 || n > 10 ? 'كتاب' : 'كتب'} منذ آخر مرة` : 'تم التحديث: عندك آخر البيانات');
    } catch (e) { if (!(e instanceof Ended)) flash(say(e)); }
    setPulling(false);
  }, [api, refresh, flash]);

  const onBook = useCallback((b: Book) => {
    const rest = latest.current.filter((x) => x.no !== b.no);
    keep([...rest, b].sort((x, y) => x.no - y.no));
  }, [keep]);

  useEffect(() => {
    let stop = false;
    void (async () => {
      const cached = await readCache();
      if (!stop && cached.length && !latest.current.length) { latest.current = cached; setBooks(cached); setLoaded(true); }
      await refresh().catch((e) => { if (!(e instanceof Ended)) lost(); setLoaded(true); });
      const d = await loadDay(api).catch(() => null);
      if (stop || !d) return;
      setDay(d);
      // Unread notes come first: that is what the seller needs before the shift.
      if (me.role === 'seller' && pending(d, me).length && !location.hash.startsWith('#/book/')) setTab('today');
    })();
    // Then only what changed: every two minutes, and whenever the phone is picked up again.
    const poll = async () => {
      if (document.hidden) return;
      try {
        // Everything again every quarter of an hour, or if the first load failed: changes alone can miss a late upload.
        const changed = Date.now() - full.current > 900_000 ? (await refresh(), []) : await api.books(newest(latest.current) || undefined);
        if (changed.length) {
          const map = new Map(latest.current.map((b) => [b.no, b]));
          changed.forEach((b) => map.set(b.no, b));
          keep([...map.values()].sort((a, b) => a.no - b.no));
        }
        setNet('');
        setDay(await loadDay(api));
        if (await outdated()) setStale(true);
      } catch (e) {
        if (e instanceof Ended) return;
        lost();
        clearTimeout(soon);
        soon = window.setTimeout(poll, 12_000); // a weak network is worth asking again long before the next round
      }
    };
    let soon = window.setTimeout(poll, 20_000);
    const timer = setInterval(poll, 120_000);
    document.addEventListener('visibilitychange', poll);
    addEventListener('online', poll);
    return () => { stop = true; clearTimeout(soon); clearInterval(timer); document.removeEventListener('visibilitychange', poll); removeEventListener('online', poll); };
  }, [api, me.id, me.role, refresh, keep, lost]);

  // Offered once to each seller on a phone; a supervisor is reminded at every visit until it is done.
  const later = me.role === 'supervisor' ? sessionStorage : localStorage;
  useEffect(() => {
    api.ownPassword().then((own) => { if (!own && navigator.onLine && !later.getItem(`rbf-pw-${me.id}`)) setPassword('first'); }).catch(() => {});
  }, [api, me.id, later]);

  const bookNo = /^#\/book\/(\d+)$/.exec(hash)?.[1];
  // The list stays in place under a book's page, so going back lands exactly where it was.
  const wasBook = useRef(bookNo);
  useLayoutEffect(() => {
    if (bookNo) scrollTo(0, 0); else if (wasBook.current) scrollTo(0, place.scroll);
    wasBook.current = bookNo;
  }, [bookNo]);

  // Fetched quietly after the page settles, so the 3D booth also opens when the hall's network is down.
  useEffect(() => { const t = setTimeout(() => { loadBooth().catch(() => {}); }, 4000); return () => clearTimeout(t); }, []);

  async function leave() {
    if (!confirm('تسجيل الخروج من هذا الجهاز؟')) return;
    try { await caches.delete(CACHE); } catch { /* nothing was saved */ }
    await api.signOut().catch(() => {});
    location.hash = '#/';
    setMe(null);
  }

  // Hidden books are out of search, suggestions and the 3D booth for everyone; supervisors reach them in «الإدارة».
  const onSite = useMemo(() => books.filter(shown), [books]);

  // No hooks below this line: the screens here return early.
  if (password) return <PasswordScreen api={api} me={me} first={password === 'first'}
    onDone={() => { setPassword(''); setProfile(false); flash('تم تغيير كلمة المرور'); }}
    onSkip={() => { if (password === 'first') later.setItem(`rbf-pw-${me.id}`, '1'); setPassword(''); }} />;
  if (profile) return <Welcome api={api} me={me} onDone={(p) => { setMe(p); setProfile(false); }} onCancel={() => setProfile(false)} onPassword={() => setPassword('asked')} />;

  const sup = me.role === 'supervisor';
  const unread = day && !sup ? pending(day, me).length : 0;
  const go = (t: Tab) => { place.scroll = 0; if (t === 'booth') setBoothUsed(true); setTab(t); if (bookNo) location.hash = '#/'; scrollTo(0, 0); };
  const show3d = (no: number) => { setFocus({ no }); go('booth'); };
  const tabs: [Tab, string][] = sup ? [['search', 'البحث'], ['booth', '3D Booth'], ['today', 'الملاحظات'], ['update', 'الإدارة']] : [['search', 'البحث'], ['booth', '3D Booth'], ['today', 'اليوم']];
  const last = newest(books);

  return (
    <div className={tab === 'booth' && !bookNo ? 'app full' : tab === 'update' && !bookNo ? 'app wider' : tab === 'search' && !bookNo ? 'app home' : 'app'}>
      <header className="bar">
        <span className="brand"><Logo /><b dir="ltr">A60</b></span>
        <button type="button" className={pulling ? 'pull pulling' : 'pull'} aria-label="تحديث البيانات" title="تحديث البيانات" disabled={pulling} onClick={pull}><Icon name="reload" /></button>
        <ThemeButton />
        <button className="me" onClick={() => setProfile(true)}>{me.display_name}</button>
        <button onClick={leave}>خروج</button>
      </header>
      {stale && <p className="offline new" role="status">نزلت نسخة أحدث من الموقع. <button className="link" onClick={() => location.reload()}>حدّث الآن</button></p>}
      {net && <p className="offline" role="status">{net === 'offline' ? 'بدون إنترنت.' : 'الاتصال ضعيف، ونحاول من جديد.'}{books.length > 0 && ' البحث شغال على آخر بيانات محفوظة.'}</p>}
      <main>
        {loaded && bookNo && <Guard key={`g${bookNo}`} fallback={<Broken />}><BookScreen key={bookNo} no={Number(bookNo)} books={onSite} me={me} api={api} onBook={onBook} flash={flash} show3d={show3d} /></Guard>}
        {loaded && boothUsed && <div hidden={tab !== 'booth' || !!bookNo}><Guard fallback={<Broken />}><Suspense fallback={<p className="loading">نبني الجناح…</p>}><Booth3D books={onSite} focus={focus} active={tab === 'booth' && !bookNo} /></Suspense></Guard></div>}
        <div hidden={!!bookNo || tab === 'booth'}>
        {!loaded ? <p className="loading">نجهّز الكتب…</p>
          : net && !books.length && tab !== 'today' ? <div className="empty"><h2>ما قدرنا نحمّل الكتب</h2><p>الاتصال انقطع قبل ما توصل. بياناتكم سليمة.</p>
            <button className="primary" onClick={() => { setLoaded(false); refresh().catch((e) => { if (!(e instanceof Ended)) lost(); setLoaded(true); }); }}>جرّب مرة ثانية</button></div>
          : tab === 'booth' ? null
          : tab === 'search' ? <SearchScreen books={onSite} me={me} updated={last ? stamp(last) : ''} state={find} setState={setFind} />
          : tab === 'update' ? <UpdateScreen api={api} books={books} refresh={refresh} onBook={onBook} flash={flash} />
          : sup ? <AssignScreen api={api} day={day} reload={reloadDay} flash={flash} />
          : <TodayScreen api={api} me={me} day={day} reload={reloadDay} flash={flash} />}
        </div>
      </main>
      {toast && <p className="toast" role="status">{toast}</p>}
      <nav className="tabs">
        {tabs.map(([t, label]) => (
          <button key={t} aria-current={tab === t && !bookNo ? 'page' : undefined} onClick={() => go(t)}><Icon name={t} />{label}{t === 'today' && unread > 0 && <i>{unread}</i>}</button>
        ))}
      </nav>
    </div>
  );
}
