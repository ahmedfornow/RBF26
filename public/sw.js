// Keeps the page and the covers already seen available without a network.
// Book data is cached by the page itself; calls to the database are never touched here.
const SHELL = 'rbf-shell', COVERS = 'rbf-covers-2', MAX_COVERS = 1600;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([self.clients.claim(), caches.delete('rbf-covers')])));

// One dropped connection should not cost a picture or a part of the page.
const steady = async (go) => {
  for (let i = 0; ; i++) {
    try { return await go(); } catch (e) { if (i === 2 || !navigator.onLine) throw e; await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
};
const save = async (name, req, res) => { const c = await caches.open(name); await c.put(req, res); return c; };

self.addEventListener('fetch', (e) => {
  const { request: req } = e;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'cdn.salla.sa') {
    // Always fetched the same way, so one saved copy serves the list and the 3D booth alike.
    const ask = () => steady(() => fetch(url.href, { mode: 'cors', credentials: 'omit', headers: { Accept: req.headers.get('Accept') || '*/*' } }));
    e.respondWith(caches.open(COVERS).then((c) => c.match(url.href)).then((hit) => hit || ask().then((res) => {
      if (!res.ok) return res;
      const copy = res.clone();
      e.waitUntil(save(COVERS, url.href, copy).then(async (c) => {
        if (Math.random() > 0.03) return; // counting every entry on every save would be slow
        const keys = await c.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_COVERS)).map((k) => c.delete(k)));
      }).catch(() => {}));
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;

  // Hashed files never change; everything else asks the network first so a new version shows at once.
  const fixed = url.pathname.includes('/assets/');
  // GitHub lets browsers keep the page for ten minutes; asking with no-cache makes a new version show at once.
  const fromNet = () => steady(() => (fixed ? fetch(req) : fetch(req, { cache: 'no-cache' }))).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(save(SHELL, req, copy).catch(() => {})); }
    return res;
  });
  e.respondWith(fixed ? caches.match(req).then((hit) => hit || fromNet()) : fromNet().catch(() => caches.match(req).then((hit) => hit || Response.error())));
});
