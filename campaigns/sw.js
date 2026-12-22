// Service worker for the campaign site. It only shows chat alerts and opens the site when one is
// clicked (Android's Chrome shows notifications only through a service worker). It does not cache
// or intercept anything, so the site always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const here = all.find(c => d.url && c.url.split('#')[0] === d.url.split('#')[0]) || all[0];
    if (here) { await here.focus(); here.postMessage({ type: 'open-chat', id: d.id, dm: !!d.dm }); return; }
    if (d.url) await self.clients.openWindow(d.url);
  })());
});
