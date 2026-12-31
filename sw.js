// CRM Braier: guarda la pantalla para abrir rápido y sin conexión. Los datos siempre vienen de Supabase.
const CACHE = 'crm-braier-v101';
const SHELL = ['./', './app.js', './leadparse.js', './lavoz.js', './manifest.webmanifest', './icon.svg', './icon-maskable.svg'];
const SCOPE = self.registration.scope;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const shell = url.href.startsWith(SCOPE);
  const lib = url.hostname === 'cdn.jsdelivr.net';
  if (!shell && !lib) return; // Supabase y el resto van directo a la red
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match(SCOPE) : Response.error())))
  );
});

// Avisos de cambios: llegan en silencio. Si llegan varios seguidos, se juntan en una sola notificación.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    const tag = d.tag || 'crm-cambios';
    const prev = await self.registration.getNotifications({ tag });
    const count = (prev[0]?.data?.count || 0) + 1;
    const lines = [d.body || '', ...(prev[0]?.data?.lines || [])].filter(Boolean).slice(0, 4);
    await self.registration.showNotification(count > 1 ? `${count} cambios nuevos` : (d.title || 'Cambio en el CRM'), {
      body: count > 1 ? lines.join('\n') : (d.body || ''),
      tag, renotify: false, silent: true,
      data: { url: d.url || './#cambios', count, lines },
    });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './#cambios', SCOPE).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (cs) => {
    const c = cs.find((x) => x.url.startsWith(SCOPE));
    if (c) { await c.focus(); if ('navigate' in c) { try { await c.navigate(url); } catch {} } return; }
    return self.clients.openWindow(url);
  }));
});
