/* sw.js — Service Worker: App-Shell liegt im Cache, laeuft auch ohne Netz. */
var CACHE = 'ag-angebote-v6';
var DATEIEN = ['./', './index.html', './app.js', './pdf.js', './qrcode.js', './manifest.webmanifest',
               './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(DATEIEN); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(function (r) {
      if (r) return r;
      return fetch(e.request).then(function (ant) {
        var kopie = ant.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, kopie); });
        return ant;
      }).catch(function () { return caches.match('./index.html'); });
    })
  );
});
