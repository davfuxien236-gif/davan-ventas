// sw.js - guarda la pantalla en la tablet para que abra sin red.
// El extremo (otra direccion) NO pasa por aqui: las filas y el catalogo van directo.
'use strict';
const VERSION = 'w4-5-845390c1';
const PREFIJO = 'davan-venta-';      // (W4b) el sitio de la tienda lleva otro (lo cambia tools/sitio.js): cada sitio borra SOLO sus caches viejas
const CACHE = PREFIJO + VERSION;
const CASCARON = ['./', './index.html', './app.js', './hojas.js', './db.js', './inventario.js', './sueldos_n.js', './sueldos_demo.js', './sueldos.js', './resumen_n.js', './resumen_demo.js', './resumen.js', './modelo.js', './nucleo.js', './guarda.js', './jsQR.js', './manifest.webmanifest', './icono-192.png'];

self.addEventListener('install', e => {
  // 'reload': cada archivo se pide a la red, sin pasar por lo que el navegador tenga guardado. Un alojamiento de verdad
  // deja guardar 10 min: sin esto, una version nueva podia quedarse con el app.js de la anterior.
  // (21/12) '?v=VERSION': ademas, el alojamiento (su red de copias) puede dar durante 10 min la copia ANTERIOR de un archivo aunque
  // el sw.js ya sea el nuevo: la cache nueva se llenaba con archivos viejos y la pantalla no cambiaba hasta la version siguiente.
  // Con la version en la direccion, la copia que se pide es otra: siempre la de esta version. (Al servir se ignora lo que va tras '?'.)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCARON.map(u => new Request(u + '?v=' + VERSION, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// (21/12) la pantalla pregunta que version la sirve, para decirla (asi se sabe si un aparato ya tomo la nueva)
self.addEventListener('message', e => { if (e.data === 'version' && e.ports && e.ports[0]) e.ports[0].postMessage(VERSION); });
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIJO) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
// (28/12) EL CATALOGO GUARDADO EN EL APARATO vive en otra carpeta (catalogo/) y en otra cache, con su propio sw. Este sw solo se ocupa de
// LOS ARCHIVOS DE SU CARPETA (su cascaron, todos sueltos en ella) y solo mira en SU cache:
// - lo que la pantalla pide a otra carpeta (la lista y las fotos del catalogo) no pasa por aqui: va derecho a la red. Asi nunca sale de
//   lo ya guardado (no se veria lo nuevo) y una bajada larga no tiene ocupado a este sw (uno ocupado retrasa a la version siguiente);
// - antes se buscaba en TODAS las caches del sitio; ahora, con 'cacheName' (y no con caches.open, que la CREA si no esta: un sw viejo
//   que aun atendia algo volvia a dejar su cache, vacia).
const CARPETA = new URL('./', self.location).pathname;
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (!u.pathname.startsWith(CARPETA) || u.pathname.slice(CARPETA.length).includes('/')) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: CACHE }).then(r => r || fetch(e.request)));
});
