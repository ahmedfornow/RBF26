// Keeps the page and the covers already seen available without a network.
// Book data is cached by the page itself; calls to the database are never touched here.
const SHELL = 'rbf-shell', COVERS = 'rbf-covers', MAX_COVERS = 400;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const save = async (name, req, res) => { const c = await caches.open(name); await c.put(req, res); return c; };

self.addEventListener('fetch', (e) => {
  const { request: req } = e;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'cdn.salla.sa') {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      e.waitUntil(save(COVERS, req, copy).then(async (c) => {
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
  const fromNet = () => fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(save(SHELL, req, copy).catch(() => {})); }
    return res;
  });
  e.respondWith(fixed ? caches.match(req).then((hit) => hit || fromNet()) : fromNet().catch(() => caches.match(req).then((hit) => hit || Response.error())));
});
