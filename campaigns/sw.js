// Service worker for the campaign site. It shows chat alerts (push messages from the server, and
// alerts the open page asks for on Android) and opens the site when one is clicked. It does not
// cache anything itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// The site's own code (scripts, styles) is checked with the server on every load. Without this the
// browser keeps each file for up to 10 minutes, so right after an update a page can mix a new file
// with an old one and break. Unchanged files still come from the browser's cache (the server
// answers "not modified").
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode === 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || !/\.(m?js|css|json|webmanifest)$/.test(u.pathname)) return;
  e.respondWith(fetch(new Request(r, { cache: 'no-cache' })).catch(() => fetch(r)));
});

const ICON = new URL('../assets/art/compass.jpg', self.registration.scope).href;

// A message pushed by the server. Nothing shows while the person is looking at the site: the page
// already shows it there.
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch (x) { }
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.some(c => c.focused && c.visibilityState === 'visible')) return;
    await self.registration.showNotification(m.title || 'New message', {
      body: m.body || '', icon: ICON, badge: ICON, tag: m.tag || '7ds', renotify: true,
      data: { route: m.route || '', id: m.id, dm: m.kind === 'dm' }
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const here = all.find(c => c.url.startsWith(self.registration.scope)) || all.find(c => d.url && c.url.split('#')[0] === d.url.split('#')[0]);
    if (here) { await here.focus(); here.postMessage({ type: 'open-chat', id: d.id, dm: !!d.dm, route: d.route }); return; }
    await self.clients.openWindow(d.route ? self.registration.scope + d.route : (d.url || self.registration.scope));
  })());
});
