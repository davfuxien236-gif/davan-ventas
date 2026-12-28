/* =====================================================================================================================
   guarda.js - EL CATALOGO CON FOTOS, GUARDADO EN EL APARATO. Claude, 28/12/2026 (David: 'El catalogo no funciona sin red').
   El catalogo vive en el sitio, en su carpeta (catalogo/). Esto baja su pagina, sus datos y sus fotos chicas a una cache del
   aparato para que abra sin internet, y la pone al dia cuando cambian. Lo usan la pantalla de venta (en segundo plano, sin que
   nadie abra el catalogo) y la pagina del catalogo (al abrirse). Quien sirve lo guardado es el sw.js del catalogo.

   REGLAS
   - lista.json dice QUE se guarda: { v, al, archivos: [[ruta, bytes, huella sha-256], ...] }. Lo que llega de la red es DATO, no
     ordenes: se valida su forma (rutas de una forma fija, que no salen de la carpeta; topes de numero y de peso) y CADA archivo se
     comprueba con su huella antes de guardarlo: una copia a medias, o la copia vieja que el alojamiento puede dar unos minutos,
     no entra.
   - ORDEN: primero las fotos; despues datos.json; despues index.html; al final LA MARCA ('_guardado.json': la lista con la que se
     lleno). Sin la marca no esta guardado. Asi lo que hay en el aparato siempre es un catalogo entero: el de antes o el nuevo.
   - Si se corta, lo bajado se queda y la vez siguiente sigue donde iba (cada archivo guardado lleva su huella).
   - Nada de aqui toca la venta: es otra cache ('davan-catalogo-1', que no empieza por el prefijo de ningun sitio) y no usa la
     base de datos del aparato. Si falla, la venta sigue igual.
   - Lo que se pide a la red lleva '?' (lista.json?t=..., foto.jpg?h=...): el sw.js del catalogo deja pasar a la red todo lo que
     lleva '?' y sirve de la cache lo que no lo lleva.
   ===================================================================================================================== */
(function (raiz) {
  'use strict';
  var CACHE = 'davan-catalogo-1', MARCA = '_guardado.json';
  var RUTA_BUENA = /^(?:index\.html|datos\.json|f\/[A-Za-z0-9_-]{1,80}\.jpg)$/, HUELLA_BUENA = /^[0-9a-f]{64}$/, V_BUENA = /^[0-9a-f]{16,64}$/;
  var TOPE_ARCHIVOS = 3000, TOPE_UNO = 4 * 1024 * 1024, TOPE_TODO = 120 * 1024 * 1024, TOPE_LISTA = 2 * 1024 * 1024;
  var A_LA_VEZ = 2, MS_LISTA = 20000, MS_ARCHIVO = 45000;
  var enMarcha = {};      // por carpeta: la bajada que esta corriendo en esta pagina (dos avisos seguidos no bajan dos veces)

  function soporta() { return typeof caches !== 'undefined' && typeof fetch === 'function' && typeof crypto !== 'undefined' && !!crypto.subtle && typeof Response === 'function'; }
  function tipoDe(ruta) { return /\.jpg$/.test(ruta) ? 'image/jpeg' : /\.json$/.test(ruta) ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8'; }
  function hex(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
  function huellaDe(buf) { return crypto.subtle.digest('SHA-256', buf).then(hex); }
  // la lista, validada: lo que no tiene la forma esperada no se usa (devuelve null)
  function validar(l) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
    if (typeof l.v !== 'string' || !V_BUENA.test(l.v)) return null;
    if (!Array.isArray(l.archivos) || l.archivos.length < 2 || l.archivos.length > TOPE_ARCHIVOS) return null;
    var vistos = {}, archivos = [], bytes = 0;
    for (var i = 0; i < l.archivos.length; i++) {
      var a = l.archivos[i];
      if (!Array.isArray(a) || a.length !== 3) return null;
      var ruta = a[0], n = a[1], h = a[2];
      if (typeof ruta !== 'string' || !RUTA_BUENA.test(ruta) || vistos[ruta]) return null;
      if (typeof n !== 'number' || !isFinite(n) || n !== Math.floor(n) || n < 1 || n > TOPE_UNO) return null;
      if (typeof h !== 'string' || !HUELLA_BUENA.test(h)) return null;
      vistos[ruta] = true; bytes += n; archivos.push([ruta, n, h]);
    }
    if (!vistos['index.html'] || !vistos['datos.json'] || bytes > TOPE_TODO) return null;
    return { v: l.v, al: typeof l.al === 'string' ? l.al.slice(0, 80) : '', archivos: archivos, n: archivos.length, bytes: bytes };
  }
  function conTiempo(url, ms) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    return fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  function leerMarca(cache, base) {
    return cache.match(base + MARCA).then(function (r) { return r ? r.json() : null; }).then(validar, function () { return null; });
  }
  // estan en la cache todos los archivos de la lista? 'justa': ademas, cada uno con la huella de la lista. Para decir 'esta
  // guardado' basta con que esten todos (una foto que cambio a medio bajar no deja el catalogo sin abrir); para dar por buena
  // una bajada, o para saltarsela, tienen que ser justo los de la lista.
  function entera(cache, base, lista, justa) {
    return Promise.all(lista.archivos.map(function (a) {
      return cache.match(base + a[0]).then(function (r) { return !!r && (!justa || r.headers.get('X-Huella') === a[2]); });
    })).then(function (hay) { return hay.every(Boolean); });
  }
  function resumen(l) { return l ? { v: l.v, al: l.al, n: l.n, bytes: l.bytes } : null; }

  // LO QUE HAY GUARDADO (sin red): { guardado, v, al, n, bytes }
  function estado(base) {
    if (!soporta()) return Promise.resolve({ guardado: false, sinSoporte: true });
    return caches.has(CACHE).then(function (hay) {      // mirar no crea la cache: sin ella, no hay nada guardado
      if (!hay) return { guardado: false };
      return caches.open(CACHE).then(function (cache) {
        return leerMarca(cache, base).then(function (m) {
          if (!m) return { guardado: false };
          return entera(cache, base, m, false).then(function (si) { var o = resumen(m); o.guardado = si; return o; });
        });
      });
    }).catch(function () { return { guardado: false }; });
  }

  // BAJAR Y GUARDAR. o: { avance({ hechos, total }), ceder() (promesa: la pagina deja pasar lo suyo), seguir() (false = parar) }
  // Devuelve { estado, guardado, v, al, n, bytes, bajados, faltan }:
  //   aldia      lo guardado ya era lo ultimo            guardado    se bajo y quedo completo
  //   falta      no se pudo todo (se corto, un archivo no cuadra): sigue la vez siguiente; lo de antes, si lo habia, sigue entero
  //   sinred     no se pudo leer la lista                mala        la lista no tiene la forma esperada
  //   sinespacio el aparato no deja guardar              sinsoporte  este navegador no puede         parado  lo paro la pagina
  function guardar(base, o) {
    o = o || {};
    if (!soporta()) return Promise.resolve({ estado: 'sinsoporte', guardado: false });
    if (enMarcha[base]) return enMarcha[base];
    var p = bajar(base, o).then(function (r) { delete enMarcha[base]; return r; }, function (e) { delete enMarcha[base]; return { estado: 'falta', guardado: false, error: String(e && e.message || e).slice(0, 120) }; });
    enMarcha[base] = p;
    return p;
  }
  async function bajar(base, o) {
    var cache = (await caches.has(CACHE)) ? await caches.open(CACHE) : null;      // todavia no se crea: sin lista buena no hay nada que guardar
    var antes = cache ? await leerMarca(cache, base) : null, antesEntera = antes ? await entera(cache, base, antes, false) : false;
    var fin = function (estadoFinal, mas) {
      var r = { estado: estadoFinal, guardado: antesEntera }, a = antesEntera ? resumen(antes) : {};
      Object.keys(a).forEach(function (k) { r[k] = a[k]; });
      Object.keys(mas || {}).forEach(function (k) { r[k] = mas[k]; });
      return r;
    };
    var cruda;
    try {
      var r0 = await conTiempo(base + 'lista.json?t=' + Math.floor(Date.now() / 300000), MS_LISTA);
      if (!r0.ok) return fin('sinred', { http: r0.status });
      var txt = await r0.text();
      if (txt.length > TOPE_LISTA) return fin('mala');
      cruda = JSON.parse(txt);
    } catch (e) { return fin(e instanceof SyntaxError ? 'mala' : 'sinred'); }
    var lista = validar(cruda);
    if (!lista) return fin('mala');
    if (antesEntera && antes.v === lista.v && (await entera(cache, base, lista, true))) return fin('aldia', { bajados: 0, faltan: 0 });
    if (!cache) cache = await caches.open(CACHE);

    // lo que falta: lo que no esta en la cache con la huella de la lista. Las fotos primero; datos.json y index.html, al final.
    var orden = lista.archivos.filter(function (a) { return a[0] !== 'datos.json' && a[0] !== 'index.html'; })
      .concat(lista.archivos.filter(function (a) { return a[0] === 'datos.json'; }), lista.archivos.filter(function (a) { return a[0] === 'index.html'; }));
    var hechos = 0, bajados = 0, fallos = 0, lleno = false, parado = false;
    var avisar = function () { if (typeof o.avance === 'function') { try { o.avance({ hechos: hechos, total: lista.n }); } catch (e) {} } };
    var uno = async function (a) {
      var url = base + a[0];
      var ya = await cache.match(url);
      if (ya && ya.headers.get('X-Huella') === a[2]) { hechos++; return true; }
      var r = await conTiempo(url + '?h=' + a[2].slice(0, 16), MS_ARCHIVO);
      if (!r.ok) return false;
      var buf = await r.arrayBuffer();
      if (buf.byteLength !== a[1] || (await huellaDe(buf)) !== a[2]) return false;      // a medias, o una copia que no es la de la lista
      try {
        await cache.put(url, new Response(buf, { status: 200, headers: { 'Content-Type': tipoDe(a[0]), 'Content-Length': String(a[1]), 'X-Huella': a[2] } }));
      } catch (e) { if (e && (e.name === 'QuotaExceededError' || /quota/i.test(String(e.message)))) lleno = true; return false; }
      hechos++; bajados++;
      return true;
    };
    var tanda = async function (cola) {      // 'A_LA_VEZ' a la vez; un fallo no para a las demas (lo que entre, ya esta para la proxima)
      var i = 0;
      var obrero = async function () {
        while (i < cola.length && !lleno && !parado) {
          var a = cola[i++], bien = false;
          if (typeof o.seguir === 'function' && !o.seguir()) { parado = true; break; }
          try { bien = await uno(a); } catch (e) { bien = false; }
          if (!bien) fallos++;
          avisar();
          if (typeof o.ceder === 'function') { try { await o.ceder(); } catch (e) {} }
        }
      };
      var obreros = []; for (var k = 0; k < A_LA_VEZ; k++) obreros.push(obrero());
      await Promise.all(obreros);
    };
    var fotos = orden.filter(function (a) { return a[0] !== 'datos.json' && a[0] !== 'index.html'; });
    var cola2 = orden.filter(function (a) { return a[0] === 'datos.json' || a[0] === 'index.html'; });
    await tanda(fotos);
    var faltanDe = function () { return lista.n - hechos; };
    if (lleno) return fin('sinespacio', { bajados: bajados, faltan: faltanDe() });
    if (parado) return fin('parado', { bajados: bajados, faltan: faltanDe() });
    if (fallos) return fin('falta', { bajados: bajados, faltan: faltanDe() });
    for (var j = 0; j < cola2.length; j++) {      // de uno en uno y en su orden: los datos solo entran con todas sus fotos dentro
      var bien = false;
      try { bien = await uno(cola2[j]); } catch (e) { bien = false; }
      avisar();
      if (lleno) return fin('sinespacio', { bajados: bajados, faltan: faltanDe() });
      if (!bien) return fin('falta', { bajados: bajados, faltan: faltanDe() });
    }
    if (!(await entera(cache, base, lista, true))) return fin('falta', { bajados: bajados, faltan: 1 });
    try {
      await cache.put(base + MARCA, new Response(JSON.stringify({ v: lista.v, al: lista.al, archivos: lista.archivos, cuando: Date.now() }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
    } catch (e) { return fin('sinespacio', { bajados: bajados, faltan: 0 }); }
    // lo que sobra de esta carpeta (una foto que ya no esta en la lista) se quita DESPUES de la marca
    try {
      var debe = {}; lista.archivos.forEach(function (a) { debe[base + a[0]] = true; }); debe[base + MARCA] = true;
      var claves = await cache.keys();
      for (var c = 0; c < claves.length; c++) { var u = claves[c].url; if (u.indexOf(base) === 0 && !debe[u]) await cache.delete(claves[c]); }
    } catch (e) {}
    var r = resumen(lista); r.estado = 'guardado'; r.guardado = true; r.bajados = bajados; r.faltan = 0; r.antes = antesEntera ? antes.v : '';
    return r;
  }

  var G = { CACHE: CACHE, MARCA: MARCA, estado: estado, guardar: guardar, validar: validar };
  raiz.GuardaCat = G;
  if (typeof module !== 'undefined' && module.exports) module.exports = G;
})(typeof self !== 'undefined' ? self : this);
