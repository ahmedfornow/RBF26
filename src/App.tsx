import { useCallback, useEffect, useRef, useState } from 'react';
import { connect, say, type Api } from './data/api';
import { stamp } from './lib/day';
import { BookScreen, SearchScreen, type SearchState } from './screens/Books';
import { Login, Welcome } from './screens/Enter';
import { AssignScreen, TodayScreen, loadDay, pending, type Day } from './screens/Tasks';
import { UpdateScreen } from './screens/Update';
import type { Book, Profile } from './types';

type Tab = 'search' | 'today' | 'update';
const CACHE = 'rbf-data', FILE = './books.json';

/** The last books seen on this phone, so search keeps working when the hall's network does not. */
const readCache = async (): Promise<Book[]> => {
  try { return (await (await caches.open(CACHE)).match(FILE))?.json() ?? []; } catch { return []; }
};
const writeCache = (b: Book[]) => { caches?.open(CACHE).then((c) => c.put(FILE, new Response(JSON.stringify(b)))).catch(() => {}); };
const newest = (b: Book[]) => b.reduce((m, x) => ((x.updated_at ?? '') > m ? x.updated_at! : m), '');

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => { history.replaceState({ inApp: true }, ''); setHash(location.hash); scrollTo(0, 0); };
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
    connect().then(async (a) => { setApi(a); setMe(a ? await a.me() : null); }).catch((e) => { setFatal(say(e)); setMe(null); });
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
  const [online, setOnline] = useState(true);
  const [day, setDay] = useState<Day | null>(null);
  const [toast, setToast] = useState('');
  const [profile, setProfile] = useState(false);
  const [find, setFind] = useState<SearchState>({ query: '', genre: null });
  const latest = useRef<Book[]>([]);
  const keep = useCallback((b: Book[]) => { latest.current = b; setBooks(b); writeCache(b); }, []);

  const flash = useCallback((t: string) => setToast(t), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);

  /** Everything, replacing what is here. Also how removed books disappear. */
  const refresh = useCallback(async () => {
    const b = await api.books();
    keep(b); setOnline(true); setLoaded(true);
    return b;
  }, [api, keep]);
  const reloadDay = useCallback(async () => setDay(await loadDay(api)), [api]);

  const onBook = useCallback((b: Book) => {
    const rest = latest.current.filter((x) => x.no !== b.no);
    keep([...rest, b].sort((x, y) => x.no - y.no));
  }, [keep]);

  useEffect(() => {
    let stop = false;
    void (async () => {
      const cached = await readCache();
      if (!stop && cached.length && !latest.current.length) { latest.current = cached; setBooks(cached); setLoaded(true); }
      await refresh().catch(() => { setOnline(false); setLoaded(true); });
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
        const changed = await api.books(newest(latest.current) || undefined);
        if (changed.length) {
          const map = new Map(latest.current.map((b) => [b.no, b]));
          changed.forEach((b) => map.set(b.no, b));
          keep([...map.values()].sort((a, b) => a.no - b.no));
        }
        setOnline(true);
        setDay(await loadDay(api));
      } catch { setOnline(false); }
    };
    const timer = setInterval(poll, 120_000);
    document.addEventListener('visibilitychange', poll);
    addEventListener('online', poll);
    return () => { stop = true; clearInterval(timer); document.removeEventListener('visibilitychange', poll); removeEventListener('online', poll); };
  }, [api, me.id, me.role, refresh, keep]);

  async function leave() {
    if (!confirm('تسجيل الخروج من هذا الجهاز؟')) return;
    await caches?.delete(CACHE).catch(() => {});
    await api.signOut().catch(() => {});
    location.hash = '#/';
    setMe(null);
  }

  if (profile) return <Welcome api={api} me={me} onDone={(p) => { setMe(p); setProfile(false); }} onCancel={() => setProfile(false)} />;

  const bookNo = /^#\/book\/(\d+)$/.exec(hash)?.[1];
  const sup = me.role === 'supervisor';
  const unread = day && !sup ? pending(day, me).length : 0;
  const go = (t: Tab) => { setTab(t); if (bookNo) location.hash = '#/'; scrollTo(0, 0); };
  const tabs: [Tab, string][] = sup ? [['search', 'البحث'], ['today', 'الملاحظات'], ['update', 'التحديث']] : [['search', 'البحث'], ['today', 'اليوم']];
  const last = newest(books);

  return (
    <div className="app">
      <header className="bar">
        <span className="brand">جناح تشكيل <b dir="ltr">A60</b></span>
        <button onClick={() => setProfile(true)}>{me.display_name}</button>
        <button onClick={leave}>خروج</button>
      </header>
      {!online && <p className="offline" role="status">بدون إنترنت. البحث شغال على آخر بيانات محفوظة.</p>}
      <main>
        {!loaded ? <p className="loading">نجهّز الكتب…</p>
          : bookNo ? <BookScreen key={bookNo} no={Number(bookNo)} books={books} me={me} api={api} onBook={onBook} flash={flash} />
          : tab === 'search' ? <SearchScreen books={books} me={me} updated={last ? stamp(last) : ''} state={find} setState={setFind} />
          : tab === 'update' ? <UpdateScreen api={api} books={books} refresh={refresh} onBook={onBook} flash={flash} />
          : sup ? <AssignScreen api={api} day={day} reload={reloadDay} flash={flash} />
          : <TodayScreen api={api} me={me} day={day} reload={reloadDay} flash={flash} />}
      </main>
      {toast && <p className="toast" role="status">{toast}</p>}
      <nav className="tabs">
        {tabs.map(([t, label]) => (
          <button key={t} aria-current={tab === t && !bookNo ? 'page' : undefined} onClick={() => go(t)}>{label}{t === 'today' && unread > 0 && <i>{unread}</i>}</button>
        ))}
      </nav>
    </div>
  );
}
