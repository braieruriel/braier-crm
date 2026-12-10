// CRM Braier: guarda la pantalla para abrir rápido y sin conexión. Los datos siempre vienen de Supabase.
const CACHE = 'crm-braier-v27';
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
