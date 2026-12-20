// sw.js - guarda la pantalla en la tablet para que abra sin red.
// El extremo (otra direccion) NO pasa por aqui: las filas y el catalogo van directo.
'use strict';
const VERSION = 'w4-5-9fcc7cf4';
const PREFIJO = 'davan-tienda-';      // (W4b) el sitio de la tienda lleva otro (lo cambia tools/sitio.js): cada sitio borra SOLO sus caches viejas
const CACHE = PREFIJO + VERSION;
const CASCARON = ['./', './index.html', './app.js', './hojas.js', './db.js', './inventario.js', './modelo.js', './nucleo.js', './jsQR.js', './manifest.webmanifest', './icono-192.png'];

self.addEventListener('install', e => {
  // 'reload': cada archivo se pide a la red, sin pasar por lo que el navegador tenga guardado. Un alojamiento de verdad
  // deja guardar 10 min: sin esto, una version nueva podia quedarse con el app.js de la anterior.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCARON.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIJO) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
