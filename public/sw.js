const CACHE = 'wishbell-v2';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'dates.js', 'shapes.js', 'push.js', 'import.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

// Network first so updates arrive; cache when offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch { /* show a generic one */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Wishbell', {
    body: n.body || 'You have an upcoming date.', tag: n.tag, icon: 'icon-192.png', badge: 'icon-192.png',
    requireInteraction: true, data: { url: n.url || './' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ url }); return open.focus(); }
    return clients.openWindow(url);
  }));
});
