// sw.js DEL CATALOGO (28/12) - sirve desde el aparato lo que guarda.js dejo en la cache 'davan-catalogo-1', para que el
// catalogo con fotos abra sin internet. Este archivo NO baja ni guarda nada: eso lo hace guarda.js (en la pantalla de venta, en
// segundo plano, y en la pagina del catalogo al abrirse), que comprueba cada archivo con su huella antes de guardarlo.
// - Lo que lleva '?' en la direccion va a la red sin tocarlo (lista.json?t=..., foto.jpg?h=...): es lo que pide quien guarda.
// - La pagina, sus datos y las fotos chicas (f/): del aparato si estan; si no, de la red.
// - Las fotos grandes (g/) no se guardan: de la red; sin red (o si tarda), la chica del aparato.
// - Su alcance es SU carpeta: no toca la pantalla de venta ni las otras paginas del sitio.
'use strict';
const CACHE = 'davan-catalogo-1';
const ALCANCE = new URL('./', self.location).pathname;
const MS_GRANDE = 8000;
const SIN_GUARDAR = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Catálogo Davan</title></head>' +
  '<body style="font:16px/1.4 system-ui,sans-serif;margin:24px"><h1 style="font-size:1.3rem">Catálogo</h1><p id="sinGuardar">Sin internet, y el catálogo todavía no está guardado en este aparato.</p>' +
  '<p>Conéctate a internet y vuelve a abrirlo: se guarda solo para la próxima vez.</p></body></html>';

self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

function deCache(ruta) { return caches.open(CACHE).then(c => c.match(self.location.origin + ALCANCE + ruta)); }
function grande(pedido, ruta) {
  const chica = () => deCache('f/' + ruta.slice(2)).then(r => r || Response.error(), () => Response.error());
  if (self.navigator && self.navigator.onLine === false) return chica();
  return new Promise(listo => {
    let ya = false;
    const t = setTimeout(() => { if (!ya) { ya = true; listo(chica()); } }, MS_GRANDE);
    fetch(pedido).then(r => { if (ya) return; ya = true; clearTimeout(t); listo(r && r.ok ? r : chica()); }, () => { if (ya) return; ya = true; clearTimeout(t); listo(chica()); });
  });
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(ALCANCE)) return;
  if (u.search) return;
  let ruta = u.pathname.slice(ALCANCE.length);
  if (ruta === '') ruta = 'index.html';
  if (ruta === 'index.html') {
    e.respondWith(deCache(ruta).then(r => r || fetch(e.request)).catch(() => new Response(SIN_GUARDAR, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })));
  } else if (ruta === 'datos.json' || /^f\/[A-Za-z0-9_-]{1,80}\.jpg$/.test(ruta)) {
    e.respondWith(deCache(ruta).then(r => r || fetch(e.request)));
  } else if (/^g\/[A-Za-z0-9_-]{1,80}\.jpg$/.test(ruta)) {
    e.respondWith(grande(e.request, ruta));
  }
});
