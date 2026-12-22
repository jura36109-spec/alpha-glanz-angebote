/* sw.js — Service Worker: App-Shell liegt im Cache, laeuft auch ohne Netz. */
var CACHE = 'ag-angebote-v46';
var DATEIEN = ['./', './index.html', './app.js', './pdf.js', './qrcode.js', './manifest.webmanifest'];
var BILDER = ['./icons/icon-192.png', './icons/icon-512.png', './zweige/reinigung.json', './zweige/maler.json', './zweige/garten.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache: 'reload' -> nicht die alte HTTP-Kopie (max-age 600) erwischen
    return Promise.all(DATEIEN.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) {
        if (!r || !r.ok) throw new Error('SW: ' + u);
        return c.put(u, r);
      });
    })).then(function () {
      return Promise.all(BILDER.map(function (u) { return c.add(u).catch(function () {}); }));
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  // HTML: erst Netz (Updates kommen sofort an), sonst Cache
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(function (ant) {
        var basis = new URL('./', self.location).pathname;
        var appPfad = (url.pathname === basis || url.pathname === basis + 'index.html');
        if (ant && ant.ok && appPfad) {
          var kopie = ant.clone();
          e.waitUntil(caches.open(CACHE).then(function (c) { return c.put('./index.html', kopie); }));
        }
        return ant;
      }).catch(function () {
        return caches.match('./index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  // App-Dateien: aus dem Cache, parallel im Hintergrund auffrischen
  e.respondWith(
    caches.match(e.request).then(function (r) {
      var netz = fetch(e.request).then(function (ant) {
        if (ant && ant.ok) {
          var kopie = ant.clone();
          e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(e.request, kopie); }));
        }
        return ant;
      }).catch(function () { return null; });
      if (r) { e.waitUntil(netz); return r; }
      return netz.then(function (ant) {
        return ant || new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
