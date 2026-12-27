// db.js - lo que la tablet guarda (IndexedDB): el paquete bajado (catalogo y listas), las filas de ENTRADA y datos sueltos.
// Regla: una operacion (las filas de un ticket, o el paquete entero) entra TODA en una transaccion, o no entra nada.
'use strict';
const DB_NOMBRE = 'davan-tienda-w2';
const DB_VERSION = 1;
let _db = null;
// (SUP, 24/12) la supervision con varias tiendas: lo de una tienda que se MIRA (no la del aparato) vive en su propia memoria,
// DB_NOMBRE + '-v-' + sufijo. Asi nada se mezcla y nada se borra. Solo la pagina de supervision llama a DB.usar; sin llamarla,
// la memoria es la de siempre.
let _dbNombre = DB_NOMBRE;

function abrirDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((ok, mal) => {
    let req;
    try { req = indexedDB.open(_dbNombre, DB_VERSION); } catch (e) { return mal(e); }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('catalogo')) db.createObjectStore('catalogo', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('filas')) {
        const s = db.createObjectStore('filas', { keyPath: 'id' });
        s.createIndex('estado', 'estado');
        s.createIndex('dia', 'dia');
        s.createIndex('conFolio', 'conFolio');     // solo las filas de apartados (las demas no llevan el campo)
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
    };
    req.onsuccess = () => {
      _db = req.result;
      _db.onversionchange = () => { try { _db.close(); } catch (e) {} _db = null; };
      _db.onclose = () => { _db = null; };
      ok(_db);
    };
    req.onerror = () => mal(req.error || new Error('no se pudo abrir la memoria'));
    req.onblocked = () => mal(new Error('la memoria esta bloqueada por otra ventana'));
  });
}
function tx(almacenes, modo, fn) {
  return abrirDB().then(db => new Promise((ok, mal) => {
    let res, t;
    try { t = db.transaction(almacenes, modo); } catch (e) { return mal(e); }
    t.oncomplete = () => ok(res);
    t.onerror = () => mal(t.error || new Error('error al guardar'));
    t.onabort = () => mal(t.error || new Error('no se guardo'));
    try { res = fn(t); } catch (e) { try { t.abort(); } catch (_) {} mal(e); }
  }));
}
function pedir(req) { return new Promise((ok, mal) => { req.onsuccess = () => ok(req.result); req.onerror = () => mal(req.error); }); }
function leer(almacen, fn) { return abrirDB().then(db => pedir(fn(db.transaction(almacen).objectStore(almacen)))); }

const DB = {
  // (SUP, 24/12) cambia la memoria con la que se trabaja: '' = la de siempre; un sufijo ([a-z0-9-], 1 a 40) = la de esa tienda mirada.
  // Se llama UNA vez, al arrancar y antes de leer nada. Devuelve false (y no cambia nada) si el sufijo no vale.
  usar(sufijo) {
    const s = sufijo === '' || sufijo === undefined || sufijo === null ? '' : String(sufijo);
    if (s && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) || s.length > 40) return false;
    const n = DB_NOMBRE + (s ? '-v-' + s : '');
    if (n !== _dbNombre) { if (_db) { try { _db.close(); } catch (e) {} } _db = null; _dbNombre = n; }
    return true;
  },
  nombre() { return _dbNombre; },
  base() { return DB_NOMBRE; },
  metaGet(k) { return leer('meta', s => s.get(k)).then(r => (r ? r.v : undefined)); },
  metaTodo() { return leer('meta', s => s.getAll()).then(rs => { const o = {}; (rs || []).forEach(r => { o[r.k] = r.v; }); return o; }); },
  metaSet(obj) { return tx(['meta'], 'readwrite', t => { const m = t.objectStore('meta'); Object.keys(obj).forEach(k => m.put({ k, v: obj[k] })); }); },

  // El paquete de 'bajar': el catalogo entero se cambia de una vez, con sus datos sueltos.
  paqueteGuardar(catalogo, meta) {
    return tx(['catalogo', 'meta'], 'readwrite', t => {
      const s = t.objectStore('catalogo');
      s.clear();
      const vistos = {};
      for (const a of catalogo) {
        const k = String(a[0] == null ? '' : a[0]).trim().toUpperCase();
        if (!k || vistos[k]) continue;
        vistos[k] = true; s.put({ k, a });
      }
      const m = t.objectStore('meta');
      Object.keys(meta).forEach(x => m.put({ k: x, v: meta[x] }));
    });
  },
  catalogoTodo() { return leer('catalogo', s => s.getAll()).then(rs => (rs || []).map(r => r.a)); },

  // Las filas de una operacion, juntas o ninguna. Si un id ya existe, no entra nada.
  filasGuardar(filas, meta) {
    return tx(['filas', 'meta'], 'readwrite', t => {
      const s = t.objectStore('filas');
      for (const f of filas) s.add(f);
      if (meta) { const m = t.objectStore('meta'); Object.keys(meta).forEach(k => m.put({ k, v: meta[k] })); }
    });
  },
  // Filas que vienen del servidor (las de 'dia': de la otra tablet, o las suyas recuperadas): se ponen tal cual.
  filasPoner(filas, meta) {
    return tx(['filas', 'meta'], 'readwrite', t => {
      const s = t.objectStore('filas');
      for (const f of filas) s.put(f);
      if (meta) { const m = t.objectStore('meta'); Object.keys(meta).forEach(k => m.put({ k, v: meta[k] })); }
    });
  },
  filaGet(id) { return leer('filas', s => s.get(id)); },
  filasPorEstado(estado) { return leer('filas', s => s.index('estado').getAll(estado)); },
  filasDesde(dia) { return leer('filas', s => s.index('dia').getAll(IDBKeyRange.lowerBound(dia))); },
  filasConFolio() { return leer('filas', s => s.index('conFolio').getAll()); },
  filasContar() { return leer('filas', s => s.count()); },
  filasMarcar(cambios) {      // cambios: [{ id, estado, recibida, motivo }]
    return tx(['filas'], 'readwrite', t => {
      const s = t.objectStore('filas');
      for (const c of cambios) {
        const r = s.get(c.id);
        r.onsuccess = () => {
          const v = r.result; if (!v) return;
          v.estado = c.estado;
          if (c.recibida) v.recibida = c.recibida;
          if (c.motivo) v.motivo = c.motivo;
          s.put(v);
        };
      }
    });
  }
};
