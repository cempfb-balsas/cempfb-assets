// Service worker: guarda a "casca" do app para abrir sem internet. Dados (notas, chamada) sempre vão à rede.
const V = 'painel-cempfb-v73';
const ARQ = ['./', 'index.html', 'professor.html', 'style.css', 'app.js', 'docs.js', 'omr.js', 'xlsx.js', 'som.js', 'fonts/inter.woff2', 'jspdf.umd.min.js', 'vendor/jspdf.umd.min.js', 'config.js', 'manifest.webmanifest',
  'vendor/jsQR.js', 'vendor/firebase-app-compat.js', 'vendor/firebase-messaging-compat.js', 'vendor/qrcode.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/logo-cempfb.png', 'icons/logo-enem.png', 'icons/trofeu.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return Promise.all(ARQ.map(function (u) { return c.add(u).catch(function () { }); })); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API (Apps Script) passa direto
  e.respondWith(fetch(e.request).then(function (r) {
    const cp = r.clone(); caches.open(V).then(function (c) { c.put(e.request, cp); }); return r;
  }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match('index.html'); }); }));
});

// v68: aviso no celular (push). O Firebase entrega uma mensagem so com dados; aqui ela vira a notificacao. Nada de nota ou nome de aluno.
self.addEventListener('push', function (e) {
  var d = {}; try { var j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (x) { d = { title: 'App CEMPFB', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'App CEMPFB', { body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close(); var u = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { for (var i = 0; i < cs.length; i++) { if ('focus' in cs[i]) return cs[i].focus(); } return self.clients.openWindow(u); }));
});
