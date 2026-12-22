// Service worker for the campaign site. It shows chat alerts (push messages from the server, and
// alerts the open page asks for on Android) and opens the site when one is clicked. It does not
// cache or intercept anything, so the site always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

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
