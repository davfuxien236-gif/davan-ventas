// app.js - la pantalla de venta instalada (W2 la venta; W3 el dia: turno, caja y la otra tablet). Claude, 18/11/2026.
// REGISTRAR PRIMERO: cada cosa que hace la vendedora se guarda en la tablet (filas de ENTRADA) y mandarla es aparte.
// Los numeros los pone modelo.js; las filas y lo que falta, nucleo.js; aqui solo esta la pantalla, la memoria y la red.
'use strict';
const $ = id => document.getElementById(id);
const M = window.Modelo, N = window.Nucleo;
const BAJAR_CADA_MS = 15 * 60000, MIRAR_CADA_MS = 60000, DIAS_EN_MEMORIA = 45;
const S = {
  cfg: null, meta: {}, cat: new Map(), arts: [], p6: {}, filas: [], vendedora: null,
  ticket: [], fijo: null,                         // el ticket en curso y, si se anade a uno de hoy, cual
  enviando: false, bajando: false, error: '', parado: false, intentos: 0, reintento: null, versionVieja: false,
  desfase: null, relojFila: 'ok', sw: false, persistente: null, flujo: null, versionNueva: false, tiempos: {},
  trayendo: false, reenvioMs: 0, reenviadas: 0                  // W3: lo de la otra tablet y lo que al servidor le faltaba
};
const esperaSubir = () => window.__timeoutMs || 30000;

// ------------------------------------------------------------------------------------------------- piezas sueltas
function el(tag, attrs, hijos) {
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  (hijos || []).forEach(h => { if (h !== null && h !== undefined) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
  return e;
}
function ver(e, si) { e.classList.toggle('oculto', !si); }
function vaciar(e) { while (e.firstChild) e.removeChild(e.firstChild); }
function pesos(x) { const s = M.dinero(Number(x) || 0); return s.slice(-3) === '.00' ? s.slice(0, -3) : s; }
function hoy() { return N.fechaMx(Date.now()).dia; }
function diaMenos(dia, n) { const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)) - n * 86400000); return d.toISOString().slice(0, 10); }
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function fechaBonita(dia) { const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10))); return DIAS[d.getUTCDay()] + ' ' + dia.slice(8, 10) + '/' + dia.slice(5, 7); }
let _avisoT = null;
function aviso(t, ms) { const a = $('aviso'); a.textContent = t; ver(a, true); clearTimeout(_avisoT); _avisoT = setTimeout(() => ver(a, false), ms || 3500); }
function marca() { return S.meta.marca || ''; }
function tiendaInfo() { return S.meta.tiendaInfo || { nombre: S.cfg ? S.cfg.tienda : '', region: '', etiqueta: '' }; }
function listas() { return S.meta.listas || { pagos: [], generos: [], nacionalidades: [], edades: [], tipos: [] }; }
function tiene(tipo) { return (listas().tipos || []).indexOf(tipo) >= 0; }
function resumenHoy() { return N.resumen(S.filas, hoy(), marca(), S.cfg ? S.cfg.dispositivo : ''); }
// W3, el dia: el turno de quien vende, la caja de hoy (con lo que dijo el servidor) y el arqueo que se ensena
function turnoDe(nombre) { return N.estadoTurno(S.filas, nombre, hoy()); }
function vivoHoy() { return (S.meta.vivo && S.meta.vivo.hoy) || null; }
function cajaHoy() { return N.estadoCaja(S.filas, vivoHoy(), hoy()); }
function arqueoHoy(contado) { const ec = cajaHoy(); return N.arqueo(S.filas, hoy(), contado, ec.inicio && !ec.inicio.aqui ? ec.inicio.monto : undefined); }
function deFueraHoy() { const d = hoy(); return S.filas.filter(f => f.deFuera && f.dia === d).length; }
function hayOtraTablet() {
  const h = vivoHoy(), m = marca();
  return deFueraHoy() > 0 || !!(h && h.dia === hoy() && Array.isArray(h.aparatos) && h.aparatos.some(x => x && x !== m));
}
function textoTurno(e) {
  const de = e.deOtroDia ? ' del ' + fechaBonita(e.dia) : '';
  if (e.estado === 'dentro') return 'en turno desde las ' + e.hora.slice(0, 5) + de;
  if (e.estado === 'pausa') return 'en pausa desde las ' + e.hora.slice(0, 5) + de;
  return (e.hora && e.dia === hoy()) ? 'salió a las ' + e.hora.slice(0, 5) : 'sin entrada hoy';
}
function apartadosVivos() { return N.apartados(S.meta.apartados || [], S.meta.apartadosAl || '', S.filas); }

// el contexto de una operacion: quien, donde, cuando y con que catalogo
function ctxAhora() {
  const t = tiendaInfo(), v = S.vendedora || {};
  return { tienda: S.cfg.tienda, etqTienda: t.etiqueta, dispositivo: S.cfg.dispositivo, marca: marca(), version: N.VERSION, vendedora: v.nombre || '',
           etqVendedora: v.etiqueta || '', sello: S.meta.sello || '', cat: S.cat, ms: Date.now(), ultimoMs: S.meta.ultimoMs || 0, azar: N.azar4(Math.random) };
}

// --------------------------------------------------------------------------------------------------- el extremo
// Solo POST de texto con JSON dentro: sin preflight y sin la clave en la direccion. En la demo, el extremo va en la pagina.
// 22/11: SIN modo de cache ('no-store'): ese modo anade Cache-Control y Pragma, y Safari, con el service worker puesto, las
// toma por cabeceras del autor, pide permiso (preflight) y, como Apps Script no lo da, no envia la llamada (el iPad de
// verdad decia 'El servidor no contesto' y al extremo no le llegaba nada). Un POST no se guarda en el navegador: no hace falta.
async function llamar(op, cuerpo, ms, cfg) {
  const c = cfg || S.cfg;
  const body = JSON.stringify(Object.assign({ op, tienda: c.tienda, clave: c.clave, dispositivo: c.dispositivo, version: N.VERSION }, cuerpo || {}));
  if (window.__extremoLocal) { await new Promise(r => setTimeout(r, 120)); return JSON.parse(JSON.stringify(window.__extremoLocal.procesar(body))); }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || esperaSubir());
  try {
    const resp = await fetch(c.url, { method: 'POST', redirect: 'follow', signal: ctl.signal,
                                      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return await resp.json();
  } finally { clearTimeout(t); }
}
// por que fallo una llamada, en corto, para que gerencia sepa que paso sin tener la tablet delante: lo que dijo el
// navegador, cual es y si el service worker ya manda en la pagina
function porQueFallo(e) {
  const n = (e && e.name) || '', m = (e && e.message) || '';
  const que = n === 'AbortError' ? 'no contestó a tiempo' : ((n && n !== 'Error' ? n + ': ' : '') + m) || 'sin detalle';
  const ua = navigator.userAgent || '', os = /CPU (?:iPhone )?OS ([\d_]+)/.exec(ua), v = /Version\/([\d.]+)/.exec(ua), c = /(CriOS|FxiOS|EdgiOS|Chrome|Firefox)\/(\d+)/.exec(ua);
  const nav = [c ? c[1] + ' ' + c[2] : v ? 'Safari ' + v[1] : '', os ? 'iOS ' + os[1].replace(/_/g, '.') : ''].filter(Boolean).join(', ') || 'navegador sin nombre';
  return que.slice(0, 120) + ' · ' + nav + ((navigator.serviceWorker && navigator.serviceWorker.controller) ? ' · con sw' : ' · sin sw');
}
// la direccion del servidor, limpia: sin espacios ni saltos de linea por dentro; y si se copio de un documento de Google
// como enlace, viene envuelta (google.com/url?q=LA DE VERDAD&...): abierta en el navegador funciona, pero la pantalla no
// puede llamar a esa envoltura. Se saca la de dentro.
function direccionLimpia(s) {
  let u = String(s || '').replace(/\s+/g, '');
  const m = /^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(.*)$/i.exec(u);
  if (m) { try { const q = new URLSearchParams(m[1]).get('q') || new URLSearchParams(m[1]).get('url'); if (q) u = q.replace(/\s+/g, ''); } catch (e) {} }
  return u;
}
function sitioDe(u) { try { return new URL(u).host; } catch (e) { return 'dirección que no se entiende'; } }
function enRed() { if (window.__sinRedDemo) return false; return !!window.__extremoLocal || navigator.onLine !== false; }
// lo que trae toda respuesta: la hora del servidor (para ver si el reloj de la tablet cuadra) y la marca del aparato
async function alResponder(r) {
  if (!r || typeof r !== 'object') return;
  const d = N.desfaseMin(r.hora, Date.now());
  if (d !== null) S.desfase = d;
  if (r.marca && r.marca !== S.meta.marca) { S.meta.marca = r.marca; try { await DB.metaSet({ marca: r.marca }); } catch (e) {} }
  // (W3.2) el MODO PRUEBA: un servidor de pruebas que no pide claves lo dice en cada respuesta. Se guarda (para saberlo al abrir sin red)
  // y se ensena en una franja; con el, Inventario entra sin pedir la clave de gerencia. Un servidor con claves lo apaga solo.
  const sc = N.sinClavesDe(r);
  if (sc !== null && sc !== !!S.meta.sinClaves) {
    S.meta.sinClaves = sc;
    try { await DB.metaSet({ sinClaves: sc }); } catch (e) {}
    pintarFranjas(); ver($('pesInv'), invSePuede());
  }
}
// Inventario se ofrece en un aparato con la clave de gerencia o, en modo prueba, en cualquiera
function invSePuede() { return !!(S.cfg && (S.cfg.claveG || S.meta.sinClaves)); }

// ------------------------------------------------------------------------------------------------------ mandar
// 'subir' solo cuando hay filas por mandar; la tanda, de 50; lo repetido cuenta como mandado; con 'clave' o 'aparato'
// deja de reintentar sola hasta que alguien haga algo.
async function mandar(aMano) {
  if (S.enviando || !S.cfg) return;
  if (S.parado && !aMano) return;
  S.enviando = true; clearTimeout(S.reintento);
  try {
    for (;;) {
      const pend = S.filas.filter(f => f.estado === 'pendiente');
      if (!pend.length) { if (!S.parado) S.error = ''; S.intentos = 0; break; }
      if (!enRed()) { S.error = 'sin red'; break; }
      const td = N.tanda(pend), ids = td.map(f => f.id);
      let r = null;
      try { r = await llamar('subir', { filas: td }); S.fallo = ''; } catch (e) { r = null; S.fallo = porQueFallo(e); }   // 22/11: por que no llego, a la franja
      await alResponder(r);
      const s = N.trasSubir(r, ids);
      const cambios = s.enviadas.map(id => ({ id, estado: 'enviada', recibida: s.recibidaDe[id] || s.recibida }))
        .concat(s.rechazadas.map(x => ({ id: x.id, estado: 'rechazada', motivo: x.motivo })));
      if (cambios.length) {
        await DB.filasMarcar(cambios);
        const por = Object.create(null); cambios.forEach(c => { por[c.id] = c; });   /* (W4.2) sin herencia: por id */
        S.filas.forEach(f => { const c = por[f.id]; if (c) { f.estado = c.estado; if (c.recibida) f.recibida = c.recibida; if (c.motivo) f.motivo = c.motivo; } });
      }
      if (s.error) {
        S.error = s.error; S.parado = s.parar; S.intentos++;
        if (!s.parar) programarReintento();
        break;
      }
      S.error = ''; S.parado = false; S.intentos = 0;
      if (!s.seguir) break;
    }
  } catch (e) { S.error = 'memoria'; }
  finally { S.enviando = false; pintarCabecera(); pintarFranjas(); pintarHoy(); }
}
function programarReintento() {
  clearTimeout(S.reintento);
  const ms = window.__esperaMs ? window.__esperaMs(S.intentos) : N.espera(S.intentos);
  S.reintento = setTimeout(() => mandar(), ms);
}

// ------------------------------------------------------------------------------------------------------- bajar
// Al abrir, cada 15 min y a mano: el catalogo, los apartados, las listas y las vendedoras, si el sello cambio.
async function guardarPaquete(r) {
  const meta = { sello: r.sello, tiendaInfo: r.tienda, listas: r.listas, vendedoras: r.vendedoras, colores: r.colores, p6: r.p6, apartados: r.apartados,
                 apartadosAl: r.apartadosAl || '', catalogoMs: Date.now(), catalogoN: r.catalogo.length, zonas: Array.isArray(r.zonas) ? r.zonas : null,
                 tipos: Array.isArray(r.tipos) ? r.tipos.map(String) : null };      // (W4, 23/11) lo que el extremo sabe recibir (su 'c')
  await DB.paqueteGuardar(r.catalogo, meta);
  Object.assign(S.meta, meta);
  ponerCatalogo(r.catalogo);
  if (!$('vInv').classList.contains('oculto')) pintarInv();      // el catalogo o las zonas nuevas, tambien en Inventario
}
// (W4; contrato v3, 3 i) LAS EXISTENCIAS PARA LA BUSQUEDA: vienen en 'bajar', aparte del catalogo y con su sello. Se guardan
// (se usan sin red) con la hora en que se bajaron. Un extremo de antes no las manda: se queda lo que hubiera.
async function guardarExis(x) {
  if (!x || typeof x !== 'object') return;
  const nuevo = N.exisLimpio(x);
  if (!nuevo && !(x.igual && S.meta.exis)) return;
  S.meta.exisMs = Date.now();
  if (nuevo) { S.meta.exis = nuevo; S.exMemo = null; await DB.metaSet({ exis: nuevo, exisMs: S.meta.exisMs }); }
  else await DB.metaSet({ exisMs: S.meta.exisMs });
}
// lo que hace falta para ensenarlas, hecho una vez mientras no cambien las existencias, las filas de la tablet o el dia
function exisDatos() {
  const ex = S.meta.exis;
  if (!S.cfg || !ex || !Array.isArray(ex.zonas) || !ex.zonas.length) return null;
  const k = ex.sello + '|' + S.filas.length + '|' + hoy() + '|' + (S.meta.zonas ? S.meta.zonas.length : 0) + '|' + S.cfg.tienda;
  if (!S.exMemo || S.exMemo.k !== k) {
    S.exMemo = { k, idx: N.exisIndice(ex), zt: N.exisZonasDe(S.meta.zonas, S.cfg.tienda), pend: N.exisPendiente(S.filas, (ex.cortes || {})[S.cfg.tienda] || '', hoy()) };
  }
  return S.exMemo;
}
function ponerCatalogo(filas) {
  S.cat = M.indice(filas); S.arts = Array.from(S.cat.values());
  S.p6 = {}; (S.meta.p6 || []).forEach(c => { S.p6[String(c).trim().toUpperCase()] = true; });
}
async function bajar(aMano, ms) {
  if (S.bajando || !S.cfg) return;
  if (!enRed()) { if (aMano) aviso('Sin red: se queda el catálogo que hay'); return; }
  S.bajando = true;
  try {
    let r = null;
    try { r = await llamar('bajar', { sello: S.meta.sello || '', exis: (S.meta.exis && S.meta.exis.sello) || '' }, ms || 45000); } catch (e) { r = null; }   // (W4) exis: el sello de las existencias que tiene (contrato v3, 3 i)
    if (!r) { if (aMano) aviso('El servidor no contestó: se queda el catálogo que hay'); return; }
    await alResponder(r);
    if (!r.ok) {
      if (r.error === 'clave' || r.error === 'aparato') { S.error = r.error; S.parado = true; }
      if (r.error === 'version') { S.versionVieja = true; renovarPantalla(); }
      if (aMano) aviso('El servidor contestó: ' + r.error);
      return;
    }
    S.versionVieja = false;
    S.meta.vivo = r.vivo || null; S.meta.bajadoMs = Date.now();
    await DB.metaSet({ vivo: S.meta.vivo, bajadoMs: S.meta.bajadoMs });
    await guardarExis(r.exis);
    if (!r.igual && Array.isArray(r.catalogo)) {
      const hay = S.meta.catalogoN || 0;
      if (!r.catalogo.length || (hay > 100 && r.catalogo.length < hay / 2 && S.catalogoCortoVisto !== r.sello)) {
        // un catalogo vacio o de menos de la mitad no pisa al que hay: se dice y decide una persona
        S.catalogoCorto = { n: r.catalogo.length, paquete: r.catalogo.length ? r : null };
      } else {
        S.catalogoCorto = null;
        await guardarPaquete(r);
        aviso('Catálogo renovado: ' + r.catalogo.length + ' artículos');
      }
    } else {
      if (r.igual) S.catalogoCorto = null;        // lo publicado vuelve a ser lo que la tablet ya tiene
      if (aMano) aviso('El catálogo ya está al día');
    }
    if (S.parado && (S.error === 'clave' || S.error === 'aparato')) { S.parado = false; S.error = ''; mandar(); }
    try { await trasBajar(r, aMano); } catch (e) {}
  } catch (e) { if (aMano) aviso('No se pudo guardar el catálogo (' + (e && (e.name || e.message)) + ')'); }
  finally { S.bajando = false; pintarTodo(); }
}
// W3: con lo que el servidor dice tener de hoy (vivo.hoy; un extremo de antes no lo da y aqui no pasa nada):
// (1) si le faltan filas que esta tablet dio por mandadas, se mandan otra vez (lo que ya este vuelve como repetido), como
//     mucho una vez por hora; (2) si la tablet no tiene todo lo de la otra tablet de hoy, lo trae.
async function trasBajar(r, aMano) {
  const h = (r.vivo && r.vivo.hoy) || null;
  if (!h) return;
  const c = N.comprobarMias(h, S.filas, S.cfg.dispositivo, r.hora);
  if (c.que === 'reenviar' && !S.enviando && Date.now() - S.reenvioMs > (window.__reenvioCadaMs || 3600000)) {
    S.reenvioMs = Date.now();
    await DB.filasMarcar(c.ids.map(id => ({ id, estado: 'pendiente' })));
    const por = Object.create(null); c.ids.forEach(id => { por[id] = true; });   /* (W4.2) sin herencia: por id */
    S.filas.forEach(f => { if (por[f.id]) f.estado = 'pendiente'; });
    S.reenviadas += c.ids.length;
    aviso('Al servidor le faltaban filas de hoy de esta tablet: se mandan otra vez (' + c.ids.length + ')', 6000);
    mandar();
  }
  const o = N.otrosDeHoy(h, S.filas, S.cfg.dispositivo, marca());
  const hace = Date.now() - ((S.meta.diaTraido || {}).ms || 0);
  if (c.que === 'recuperar' || o.faltan || (o.quiza && (aMano || hace > BAJAR_CADA_MS - 5000))) await traerDia();
}
// Las filas de hoy de la tienda que esta tablet no tiene (operacion 'dia'): las de la otra tablet entran marcadas 'de
// fuera' (no se mandan y no cuentan para su numero de ticket) y las suyas, si perdio lo guardado, vuelven.
async function traerDia() {
  if (S.trayendo || !S.cfg || !enRed() || S.sinDia) return false;
  S.trayendo = true;
  try {
    let r = null;
    try { r = await llamar('dia', { dia: hoy() }, 20000); } catch (e) { r = null; }
    await alResponder(r);
    if (!r || !r.ok || !Array.isArray(r.filas)) { if (r && r.error === 'op') S.sinDia = true; return false; }   // un extremo de antes no tiene 'dia'
    const nuevas = N.unirDia(S.filas, r, S.cfg.dispositivo).map(f => (f.folio ? Object.assign(f, { conFolio: 1 }) : f));
    const meta = { diaTraido: { dia: r.dia, hora: r.hora, n: r.filas.length, truncada: !!r.truncada, ms: Date.now() } };
    await DB.filasPoner(nuevas, meta);
    nuevas.forEach(f => S.filas.push(f));
    S.meta.diaTraido = meta.diaTraido;
    return true;
  } catch (e) { return false; }
  finally { S.trayendo = false; }
}
function renovarPantalla() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(reg => { if (reg) reg.update().catch(() => {}); }).catch(() => {});
}

// ------------------------------------------------------------------------------------- guardar una operacion
// r: lo que devuelve el nucleo ({ ok, filas, texto }). Las filas entran todas o ninguna; el ticket en curso no se toca
// hasta que el guardado acaba bien. Devuelve true si quedo guardada.
async function guardar(r, ctx) {
  if (!r.ok) return false;
  const filas = r.filas.map(f => Object.assign({}, f, { estado: 'pendiente', creadoMs: ctx.ms }, f.folio ? { conFolio: 1 } : {}));
  const ult = Math.max(S.meta.ultimoMs || 0, ctx.ms);
  try {
    await DB.filasGuardar(filas, { ultimoMs: ult });
  } catch (e) {
    let ya = null;
    try { ya = await DB.filaGet(filas[0].id); } catch (x) {}
    if (!ya) {
      grave('NO SE GUARDÓ (' + (e && (e.name || e.message) || 'error') + '). No cierres esta pantalla: inténtalo otra vez o anótalo en la hoja.');
      return false;
    }
    if (S.filas.some(f => f.id === filas[0].id)) { grave(''); return true; }   // ya estaba guardada de antes: no se duplica
  }
  grave('');
  filas.forEach(f => { if (!S.filas.some(x => x.id === f.id)) S.filas.push(f); });
  S.meta.ultimoMs = ult;
  S.relojFila = filas[0].reloj;
  return true;
}
function grave(t) { S.grave = t || ''; pintarFranjas(); }

// --------------------------------------------------------------------------------------------------- la cabecera
function pintarCabecera() {
  if (!S.cfg) return;
  $('cabTienda').textContent = tiendaInfo().nombre || S.cfg.tienda;
  const tv = S.vendedora ? turnoDe(S.vendedora.nombre) : null;
  $('cabVend').textContent = S.vendedora ? S.vendedora.nombre + ' · ' + (tv.estado === 'dentro' ? 'en turno' : tv.estado === 'pausa' ? 'en pausa' : (tv.hora && tv.dia === hoy()) ? 'salió' : 'sin entrada') : 'Elegir vendedora';
  $('cabFecha').textContent = fechaBonita(hoy()) + (marca() ? ' · tablet ' + marca() : '');
  const con = enRed();
  $('red').textContent = con ? 'con red' : 'SIN RED: se vende igual';
  $('redPunto').classList.toggle('sin', !con);
  $('pendientes').textContent = String(S.filas.filter(f => f.estado === 'pendiente').length);
}
function pintarFranjas() {
  const caja = $('franjas'); vaciar(caja);
  const franja = (color, t, boton) => caja.appendChild(el('div', { class: 'franja ' + color, role: color === 'roja' ? 'alert' : null }, [el('span', { text: t }), boton || null]));
  if (S.grave) franja('roja', S.grave);
  if (!S.cfg) return;
  if (S.meta.sinClaves) franja('ambar', 'MODO PRUEBA: este servidor no pide claves. Es solo para probar.');      // (W3.2)
  const pend = S.filas.filter(f => f.estado === 'pendiente').length, mal = S.filas.filter(f => f.estado === 'rechazada');
  if (S.error === 'clave') franja('roja', 'La clave de la tienda no vale. Lo que se vende se queda guardado en esta tablet (' + pend + ' por mandar). Avisa a gerencia.',
    el('button', { type: 'button', text: 'Escribir la clave', onclick: escribirClave }));
  else if (S.error === 'aparato') franja('roja', 'Gerencia bloqueó esta tablet. Lo que se vende se queda guardado aquí (' + pend + ' por mandar). Avisa a gerencia.');
  else if (S.parado && S.error) franja('roja', 'El servidor no acepta lo que manda esta tablet (' + S.error + '). Lo vendido sigue guardado aquí (' + pend + '). Avisa a gerencia.',
    el('button', { type: 'button', text: 'Probar otra vez', onclick: () => mandar(true) }));
  else if (S.error && pend && S.error !== 'sin red') franja('ambar', 'Hay ' + pend + ' fila(s) guardadas aquí sin mandar (' + S.error + (S.error === 'sin respuesta' && S.fallo ? ': ' + S.fallo : '') + '). Se mandan solas cuando conteste el servidor.');
  if (mal.length) franja('roja', 'El servidor no aceptó ' + mal.length + ' fila(s) (' + (mal[0].motivo || 'sin motivo') + '). Siguen guardadas en esta tablet: avisa a gerencia.');
  if (S.versionVieja) franja('azul', 'Hay una versión nueva de esta pantalla: se renueva sola al abrirla con red. Lo que vendas se guarda igual.');
  if (S.desfase !== null && Math.abs(S.desfase) > 5) {
    const d = Math.abs(S.desfase), cuanto = d < 90 ? d + ' min' : d < 2880 ? Math.round(d / 60) + ' h' : Math.round(d / 1440) + ' días';
    franja('ambar', 'Mira la fecha y la hora de esta tablet: va ' + cuanto + ' ' + (S.desfase > 0 ? 'por delante' : 'por detrás') + ' de la hora del servidor.');
  } else if (S.relojFila !== 'ok') franja('ambar', 'Mira la fecha y la hora de esta tablet: no cuadran con lo último que se guardó. La venta quedó guardada, con su marca.');
  if (S.catalogoCorto) {
    const cc = S.catalogoCorto;
    franja('ambar', 'Lo publicado trae ' + cc.n + ' artículos y esta tablet tiene ' + (S.meta.catalogoN || 0) + ': se queda el catálogo que hay. Avisa a gerencia.',
      cc.paquete ? el('button', { type: 'button', text: 'Usar el nuevo', onclick: async () => {
        S.catalogoCortoVisto = cc.paquete.sello; S.catalogoCorto = null;
        try { await guardarPaquete(cc.paquete); aviso('Catálogo cambiado: ' + cc.n + ' artículos'); } catch (e) { aviso('No se pudo guardar el catálogo'); }
        pintarTodo();
      } }) : null);
  }
  if (S.vendedora) {      // W3: el turno de quien vende y la caja de hoy
    const tv = turnoDe(S.vendedora.nombre);
    if (tv.deOtroDia) franja('ambar', S.vendedora.nombre + ': tu turno del ' + fechaBonita(tv.dia) + ' quedó abierto. Marca tu salida, o tu entrada de hoy (gerencia pone la hora que falte).',
      el('button', { type: 'button', text: 'Mi turno', onclick: fTurno }));
    else if (tv.estado === 'fuera' && tv.hora && tv.dia === hoy()) franja('azul', S.vendedora.nombre + ' marcó su salida a las ' + tv.hora.slice(0, 5) + '. Si ahora vende otra persona, que elija su nombre.',
      el('button', { type: 'button', text: 'Cambiar', onclick: () => { if (S.ticket.length) { aviso('Termina o vacía el ticket antes de cambiar de vendedora'); return; } elegirVendedora(); } }));
    else if (tv.estado === 'fuera') franja('azul', S.vendedora.nombre + ': no has marcado tu entrada.', el('button', { type: 'button', text: 'Marcar entrada', onclick: fTurno }));
    const ec = cajaHoy();
    if (!ec.abierta) franja('ambar', 'Falta el inicio de caja de hoy.', el('button', { type: 'button', text: 'Abrir la caja', onclick: abrirCaja }));
    else if (ec.cerrada) franja('azul', 'La caja de hoy se cerró a las ' + ec.fin.hora.slice(0, 5) + '. Lo que se guarde ahora entra después del cierre.');
  }
  const dias = S.meta.catalogoMs ? Math.floor((Date.now() - S.meta.catalogoMs) / 86400000) : 0;
  if (dias >= 3) franja('azul', 'El catálogo de esta tablet es de hace ' + dias + ' días: ábrela con red para renovarlo.',
    el('button', { type: 'button', text: 'Renovar', onclick: () => bajar(true) }));
}

// ----------------------------------------------------------------------------------------------- buscar y ticket
function codigoLimpio(s) { return String(s || '').trim().toUpperCase().slice(0, 40).trim(); }
function etiquetaArt(a) { return M.prendaDe(a); }
function precioArt(a) { const p = M.precioDe(a); return p > 0 ? pesos(p) : 'sin precio'; }
// (W4) lo de esta tienda (con lo vendido aqui ya restado) y las demas zonas de la region que tengan algo; '' si no hay datos
function existencias(a) {
  const d = exisDatos();
  return d ? N.exisTexto(N.exisDe(a.codigo, S.meta.exis, d.idx, d.zt, d.pend)) : '';
}
function exisPie() { return exisDatos() ? N.exisPie(S.meta.exis, S.meta.exisMs || 0, S.cfg.tienda, Date.now()) : ''; }
function exisChip(a) { const x = existencias(a); return x ? el('span', { class: 'exis', text: x }) : null; }
// W3.1: la etiqueta del proveedor con su color (el de la tabla 'colores' del paquete o, si no lo trae, el fijo de su
// nombre). null si no se sabe de quien es. El color se pone por el estilo del elemento, ya comprobado por el nucleo.
function chipProv(nombre) {
  const c = N.colorProveedor(nombre, S.meta.colores);
  if (!c) return null;
  const e = el('span', { class: 'prov', text: c.nombre });
  e.style.backgroundColor = c.fondo; e.style.color = c.tinta;
  return e;
}
function pintarSug() {
  const q = $('caja').value, ul = $('sug'), nada = $('sugNada');
  vaciar(ul); vaciar(nada); ver(nada, false);
  if (!q.trim()) return;
  const r = N.buscar(S.arts, q, 8);
  r.lista.forEach(a => {
    ul.appendChild(el('li', {}, [el('button', { type: 'button', onclick: () => { alTicket(a); $('caja').value = ''; pintarSug(); $('caja').focus(); } }, [
      el('span', { class: 'precio', text: precioArt(a) }), el('span', { text: etiquetaArt(a) }), el('br'),
      el('small', {}, [a.codigo + ' · ', chipProv(a.proveedor), exisChip(a) ? ' · ' : '', exisChip(a)])])]));
  });
  if (r.total > r.lista.length) ul.appendChild(el('li', { class: 'pie', text: 'Hay ' + r.total + ': escribe más, o usa Buscar.' }));
  if (!r.total) {
    ver(nada, true);
    nada.appendChild(el('div', { class: 'franja ambar' }, [el('span', { text: 'No está en el catálogo de esta tablet: ' + q.trim() }),
      el('button', { type: 'button', text: 'Vender sin código', onclick: () => fSinCodigo(q.trim()) })]));
  }
}
function alTicket(a) {
  const cod = a.codigo.toUpperCase(), p = M.precioDe(a);
  const igual = S.ticket.find(l => !l.sinCodigo && l.codigo.toUpperCase() === cod && !l.tocado);
  if (igual) igual.cantidad++;
  else S.ticket.push({ codigo: a.codigo, prenda: M.prendaDe(a), cantidad: 1, precio: p > 0 ? p : NaN, precioCat: p, descuento: 0, notas: '', p6: !!S.p6[cod] });
  if (S.p6[cod]) aviso('Código de cuidado: mira que la prenda sea esta: ' + M.prendaDe(a), 6000);
  pintarTicket();
}
function alTicketPorCodigo(txt) {
  const cod = codigoLimpio(txt), a = M.buscar(S.cat, cod);
  if (a) { alTicket(a); $('caja').value = ''; pintarSug(); return true; }
  $('caja').value = cod; pintarSug();
  return false;
}
function montoLinea(l) { return M.monto(M.TIPO.VENTA, l.cantidad, isFinite(l.precio) ? l.precio : 0, l.descuento || 0); }
function totalTicket() { return M.red2(S.ticket.reduce((s, l) => s + montoLinea(l), 0)); }
function pintarTicket() {
  const ul = $('tk'); vaciar(ul);
  ver($('tkVacio'), !S.ticket.length);
  S.ticket.forEach((l, i) => {
    const sinPrecio = !(l.precio > 0);
    const detalle = l.cantidad + ' × ' + (sinPrecio ? '' : pesos(l.precio)) + (l.descuento ? ' − ' + pesos(l.descuento) : '') +
      (!sinPrecio && l.precioCat > 0 && l.precio !== l.precioCat ? ' (catálogo ' + pesos(l.precioCat) + ')' : '');
    ul.appendChild(el('li', {}, [
      el('div', {}, [el('div', { class: 'nombre', text: l.prenda }),
        el('small', { class: 'pie' }, [chipProv(N.proveedorDe(l, S.cat)), (l.sinCodigo ? 'sin código' : l.codigo) + (l.p6 ? ' · CÓDIGO DE CUIDADO: mira la prenda' : '') + (l.notas ? ' · ' + l.notas : '')])]),
      el('div', { class: 'monto' + (sinPrecio ? ' sinprecio' : ''), text: sinPrecio ? 'sin precio' : pesos(montoLinea(l)) }),
      el('div', { class: 'ctl' }, [
        el('button', { type: 'button', text: '−', 'aria-label': 'Una menos', onclick: () => { if (l.cantidad > 1) { l.cantidad--; pintarTicket(); } } }),
        el('span', { class: 'cant', text: String(l.cantidad) }),
        el('button', { type: 'button', text: '+', 'aria-label': 'Una más', onclick: () => { l.cantidad++; pintarTicket(); } }),
        el('span', { class: 'pie', style: 'flex:1', text: detalle }),
        el('button', { type: 'button', text: sinPrecio ? 'Poner precio' : 'Precio', onclick: () => editarLinea(i) }),
        el('button', { type: 'button', class: 'peligro', text: 'Quitar', onclick: () => { S.ticket.splice(i, 1); pintarTicket(); } })])]));
  });
  $('tkTotal').textContent = pesos(totalTicket());
  $('btnCobrar').disabled = !S.ticket.length;
  $('btnCobrar').textContent = S.ticket.length ? 'Cobrar ' + pesos(totalTicket()) : 'Cobrar';
  const modo = $('modo'); vaciar(modo);
  // (W3.6) se puede anadir a cualquier ticket de venta de hoy de esta tablet, no solo al ultimo: se ofrece el ultimo (o el elegido) y 'Otro ticket'
  const aptos = N.ticketsParaAnadir(resumenHoy()), ult = aptos[0] || null;
  if (S.fijo) S.fijo = aptos.find(t => t.ticket === S.fijo.ticket) || null;
  const cual = S.fijo || ult;
  if (cual) {
    modo.appendChild(el('button', { type: 'button', class: S.fijo ? '' : 'sel', text: 'Clienta nueva', onclick: () => { S.fijo = null; pintarTicket(); } }));
    modo.appendChild(el('button', { type: 'button', class: S.fijo ? 'sel' : '', id: 'modoAnadir', text: 'Añadir al ticket ' + cual.etiqueta, onclick: () => { S.fijo = cual; pintarTicket(); } }));
    if (aptos.length > 1) modo.appendChild(el('button', { type: 'button', id: 'modoOtro', text: 'Otro ticket', onclick: elegirTicketParaAnadir }));
  }
}
function elegirTicketParaAnadir() {
  const aptos = N.ticketsParaAnadir(resumenHoy());
  hoja('Añadir a un ticket de hoy', [el('p', { class: 'pie', text: 'Lo que cobres ahora se añade a ese ticket: es la misma clienta y sus datos se copian.' }),
    el('ul', { class: 'elegir', id: 'aptos' }, aptos.map(t => el('li', {}, [el('button', { type: 'button', 'data-t': t.etiqueta, onclick: () => { S.fijo = t; cerrarHoja(); pintarTicket(); } },
      [el('span', { class: 'precio', text: pesos(t.total) }), t.hora.slice(0, 5) + ' · ' + t.etiqueta + ' · ' + queEs(t) + ' · ' + t.vendedora])]))),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja })])]);
}

// ------------------------------------------------------------------------------------------- lo de hoy y la caja
function queEs(t) {
  const l0 = t.lineas[0], mas = t.lineas.filter(l => l.tipo !== M.TIPO.PAGO && l.tipo !== M.TIPO.ABONO).length - 1;
  const nombre = l0.prenda || (l0.tipo === M.TIPO.ABONO ? 'Abono ' + l0.folio : l0.tipo);
  const pre = t.clase === 'VENTA' ? 'Venta: ' : (t.clase === 'CAMBIO' ? 'Cambio: ' : t.clase === 'APARTADO' ? 'Apartado: ' : t.clase === 'ABONO' ? '' :
    t.clase === 'ENTREGA' ? 'Entrega: ' : t.clase === 'DEVOLUCION (sin cambio)' ? 'Devolución: ' : t.clase === 'RETIRO DE PRENDA' ? 'Retiro: ' : 'Mover: ');
  return pre + nombre + (mas > 0 ? ' (+' + mas + ')' : '');
}
function pintarHoy() {
  if (!S.cfg) return;
  const r = resumenHoy(), ul = $('hoyLista'); vaciar(ul);
  r.tickets.slice(0, 40).forEach(t => {
    const mal = t.lineas.some(l => l.estado === 'rechazada'), provs = N.proveedoresDe(t.lineas, S.cat);
    const deQuien = provs.length ? el('span', { class: 'provs' }, provs.slice(0, 3).map(chipProv).concat(provs.length > 3 ? ['+' + (provs.length - 3)] : [])) : null;
    ul.appendChild(el('li', { class: t.anulado ? 'anulado' : '' }, [el('button', { type: 'button', onclick: () => verTicket(t.ticket) }, [
      el('span', { class: 'h', text: t.hora.slice(0, 5) + ' · ' + t.etiqueta }), el('span', { class: 'que', text: queEs(t) }),
      el('span', { class: 'm', text: pesos(t.total) }),
      el('span', { class: 'abajo' }, [(t.anulado ? 'ANULADO · ' : '') + (t.pago ? t.pago + ' · ' : '') + t.vendedora + ' ',
        el('span', { class: 'marca ' + (t.deFuera ? 'fuera' : mal ? 'mal' : t.pendientes ? 'pend' : 'env'), text: t.deFuera ? 'de la otra tablet' : mal ? 'no aceptado' : t.pendientes ? 'por mandar' : 'mandado' }),
        deQuien])])]));
  });
  const deOtra = r.tickets.filter(t => t.deFuera).length;
  $('hoyPie').textContent = !r.tickets.length ? 'Todavía no hay nada hoy en esta tablet.' :
    deOtra ? r.tickets.length + ' ticket(s) hoy: ' + (r.tickets.length - deOtra) + ' de esta tablet y ' + deOtra + ' de la otra' : r.tickets.length + ' ticket(s) hoy en esta tablet';
  pintarCaja(r);
}
function pintarCaja(r) {
  const c = (r || resumenHoy()).caja, caja = $('cajaVista'); vaciar(caja);
  const ec = cajaHoy(), a = arqueoHoy(''), otra = hayOtraTablet(), dt = S.meta.diaTraido;
  const dato = (x, y, fuerte) => caja.appendChild(el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: x }), el('span', { text: y })]));
  if (ec.abierta) dato('Inicio de caja (' + ec.inicio.hora.slice(0, 5) + (ec.inicio.aqui ? '' : ', la abrió la otra tablet') + ')', pesos(ec.inicio.monto));
  M.FORMAS_COBRO.forEach(f => { if (c.cobrado[f]) dato('Cobrado con ' + f.toLowerCase(), pesos(c.cobrado[f])); });
  if (c.entradas) dato('Entradas de efectivo', pesos(c.entradas));
  if (c.salidas) dato('Salidas de efectivo', pesos(c.salidas));
  dato('Venta neta del día', pesos(c.netoTotal), true);
  if (ec.abierta) dato('Efectivo que debe haber en la caja', pesos(a.esperado), true);
  if (ec.cerrada) {
    dato('Contado al cerrar (' + ec.fin.hora.slice(0, 5) + ')', pesos(ec.fin.monto));
    const dif = M.red2(ec.fin.monto - a.esperado);
    dato(Math.abs(dif) < 0.01 ? 'Cuadra' : dif < 0 ? 'Faltan' : 'Sobran', Math.abs(dif) < 0.01 ? '✓' : pesos(Math.abs(dif)), true);
  }
  caja.appendChild(el('div', { class: 'pie', id: 'cajaPie', text: !otra ? 'Lo de esta tablet.' :
    (dt && dt.dia === hoy() ? 'Con lo de la otra tablet hasta las ' + String(dt.hora || '').slice(11, 16) + (dt.truncada ? ' (hay más de 400 filas hoy: puede faltar algo)' : '') + '.' :
      'Hay otra tablet con filas de hoy: aquí todavía no está lo suyo.') }));
  const movs = N.movimientosCaja(S.filas, hoy());      // (W3.6) el inicio, las entradas y salidas de efectivo y el cierre, en su orden
  if (movs.length) {
    caja.appendChild(el('div', { class: 'pie', style: 'margin-top:10px', text: 'Movimientos de la caja' }));
    caja.appendChild(el('ul', { class: 'elegir', id: 'cajaMovs' }, movs.map(x => el('li', { 'data-q': x.que }, [el('div', { class: 'dato2' }, [
      el('span', { text: x.hora.slice(0, 5) + ' · ' + x.que + (x.notas ? ': ' + x.notas : '') + ' · ' + x.vendedora + (x.deFuera ? ' (la otra tablet)' : '') }),
      el('span', { text: (x.signo < 0 ? '− ' : '') + pesos(x.monto) })])]))));
  }
  const bot = el('div', { class: 'acciones', id: 'cajaBotones' });
  if (!ec.abierta) bot.appendChild(el('button', { type: 'button', class: 'primario', id: 'btnAbrirCaja', text: 'Abrir la caja', onclick: abrirCaja }));
  else bot.appendChild(el('button', { type: 'button', id: 'btnCerrarCaja', text: ec.cerrada ? 'Corregir el cierre' : 'Cerrar la caja', onclick: cerrarCaja }));
  if (otra) bot.appendChild(el('button', { type: 'button', id: 'btnTraerDia', text: 'Traer lo de la otra tablet', onclick: async () => {
    if (!enRed()) { aviso('Sin red: no se puede traer ahora'); return; }
    const ok = await traerDia(); aviso(ok ? 'Traído lo de la otra tablet' : 'No se pudo traer ahora'); pintarTodo();
  } }));
  caja.appendChild(bot);
}

function pintarTodo() { S.diaPintado = hoy(); pintarCabecera(); pintarFranjas(); pintarTicket(); pintarHoy(); }

// ------------------------------------------------------------------------------------------------- la vista Buscar
function llenarFiltros() {
  const cats = Object.create(null), provs = Object.create(null);   /* (W4.2) sin herencia */
  S.arts.forEach(a => { if (a.categoria) cats[a.categoria] = true; if (a.proveedor) provs[a.proveedor] = true; });
  const poner = (sel, vacio, xs) => { vaciar(sel); sel.appendChild(el('option', { value: '', text: vacio })); Object.keys(xs).sort().forEach(x => sel.appendChild(el('option', { value: x, text: x }))); };
  poner($('bCat'), 'Todas las categorías', cats); poner($('bProv'), 'Todos los proveedores', provs);
}
function pintarRes() {
  const ul = $('res'); vaciar(ul);
  const r = N.buscar(S.arts, $('bCaja').value, 60, { categoria: $('bCat').value, proveedor: $('bProv').value });
  r.lista.forEach(a => {
    ul.appendChild(el('li', {}, [
      el('div', {}, [el('div', { text: etiquetaArt(a) }), el('small', { class: 'pie' }, [a.codigo + ' · ', chipProv(a.proveedor), ' · ' + (a.categoria || '') + (exisChip(a) ? ' · ' : ''), exisChip(a)])]),
      el('div', {}, [el('span', { class: 'precio', text: precioArt(a) + ' ' }), el('button', { type: 'button', text: 'Al ticket', onclick: () => { alTicket(a); aviso('En el ticket: ' + etiquetaArt(a)); } })])]));
  });
  $('resPie').textContent = !$('bCaja').value.trim() && !$('bCat').value && !$('bProv').value ? 'Escribe un código o un nombre, o elige una categoría o un proveedor.' :
    r.total ? (r.total > r.lista.length ? 'Se ven ' + r.lista.length + ' de ' + r.total + ': escribe más.' : r.total + ' artículo(s).') : 'Nada con eso en el catálogo de esta tablet.';
  $('exisPie').textContent = exisPie();                 // (W4) de cuando son las existencias que se ven
}
function verVista(id) {
  ['vConfig', 'vQuien', 'vHoy', 'vBuscar', 'vInv'].forEach(v => ver($(v), v === id));
  const dentro = id === 'vHoy' || id === 'vBuscar' || id === 'vInv';
  ver($('pestanas'), dentro); ver($('cab'), !!S.cfg);
  ver($('pesInv'), invSePuede());                              // Inventario, solo en un aparato con la clave de gerencia (o en modo prueba)
  document.querySelectorAll('#pestanas button').forEach(b => b.classList.toggle('activa', b.getAttribute('data-v') === id));
  if (id === 'vBuscar') { llenarFiltros(); pintarRes(); }
  if (id !== 'vHoy' || S.invCam) cerrarCamara();               // la camara de Inventario no se queda abierta al irse a vender
  if (id === 'vInv') pintarInv();
}

// --------------------------------------------------------------------------------------------------- camara y QR
function cerrarCamara() {
  if (S.flujo) { for (const t of S.flujo.getTracks()) t.stop(); S.flujo = null; }
  const cam = $('camara');
  ver(cam, false);
  if (S.camCasa) { S.camCasa.padre.insertBefore(cam, S.camCasa.antes); S.camCasa = null; }   // de vuelta a su sitio
  if (S.invCam) { S.invCam = false; $('invEscanear').textContent = 'Escanear'; }
}
// destino: a quien va el codigo leido; donde: si se escanea desde una hoja, el hueco de esa hoja donde se ve la camara
async function escanear(destino, donde) {
  if (S.flujo) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof jsQR !== 'function') { aviso('Esta tablet no deja usar la cámara aquí: escribe el código'); return; }
  const t0 = performance.now();
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) { aviso('No se pudo abrir la cámara (' + (e && e.name) + '): escribe el código'); return; }
  const cam = $('camara');
  if (donde) { S.camCasa = { padre: cam.parentNode, antes: cam.nextSibling }; donde.appendChild(cam); }
  S.flujo = flujo; ver(cam, true);
  const v = $('video'); v.srcObject = flujo;
  try { await v.play(); } catch (e) {}
  const lienzo = $('lienzo'), g = lienzo.getContext('2d', { willReadFrequently: true });
  const paso = () => {
    if (!S.flujo) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const esc = Math.min(1, 640 / v.videoWidth);
      lienzo.width = Math.round(v.videoWidth * esc); lienzo.height = Math.round(v.videoHeight * esc);
      g.drawImage(v, 0, 0, lienzo.width, lienzo.height);
      const img = g.getImageData(0, 0, lienzo.width, lienzo.height);
      const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (r && r.data) { S.tiempos.qrMs = Math.round(performance.now() - t0); cerrarCamara(); destino(codigoLimpio(r.data)); return; }
    }
    setTimeout(paso, 80);
  };
  paso();
}

// ------------------------------------------------------------------------------------------------------ arranque
async function cargar() {
  S.meta = await DB.metaTodo();
  S.cfg = S.meta.cfg || null;
  if (!S.cfg) return;
  ponerCatalogo(await DB.catalogoTodo());
  // en memoria: lo de los ultimos 45 dias, lo que este por mandar y, sean de cuando sean, las filas de apartados
  const rec = await DB.filasDesde(diaMenos(hoy(), DIAS_EN_MEMORIA)), pend = await DB.filasPorEstado('pendiente'), aps = await DB.filasConFolio(), por = Object.create(null);   /* (W4.2) sin herencia: por id */
  rec.concat(pend, aps).forEach(f => { por[f.id] = f; });
  S.filas = Object.keys(por).map(k => por[k]);
  const v = S.meta.vendedora;
  S.vendedora = (v && (S.meta.vendedoras || []).some(x => x[0] === v.nombre)) ? v : null;
}
async function guardarConfig() {
  const b = $('cfgGuardar'), av = $('cfgAviso'); b.disabled = true; vaciar(av);
  const decir = t => av.appendChild(el('div', { class: 'franja roja' }, [el('span', { text: t })]));
  try {
    const disp = (await DB.metaGet('dispositivo')) || N.nuevoDispositivo(Math.random);
    const escrita = $('cfgClave').value.trim();      // (W3.2) vacia: se prueba sin clave; solo entra si el servidor esta en modo prueba
    const cfg = { url: direccionLimpia($('cfgUrl').value), tienda: $('cfgTienda').value, clave: N.claveOSin(escrita), dispositivo: disp };
    if (cfg.url !== $('cfgUrl').value) $('cfgUrl').value = cfg.url;          // lo que se usa es lo que se ve
    if (!window.__extremoLocal && !/^https?:\/\//.test(cfg.url)) { decir('Falta la dirección del servidor.'); return; }
    if (/^https?:\/\/script\.google\.com\//.test(cfg.url) && !/\/exec$/.test(cfg.url)) { decir('La dirección del servidor tiene que acabar en /exec: cópiala entera, sin nada detrás.'); return; }
    if (escrita && escrita.length < 24) { decir('La clave de la tienda tiene 24 letras o más: mírala bien.'); return; }
    await DB.metaSet({ dispositivo: disp });
    // 22/11: hasta 3 intentos. En el iPad de verdad la primera llamada no llego y, recargando, si: una llamada que falla al
    // momento (la pestana recien vuelta de otra app, la red que despierta) suele pasar a la segunda. 'bajar' solo lee.
    let r = null, fallo = '';
    for (let i = 1; i <= 3 && !r; i++) {
      if (i > 1) {
        vaciar(av); av.appendChild(el('div', { class: 'franja ambar' }, [el('span', { text: 'El servidor no contestó. Probando otra vez (' + i + ' de 3)…' })]));
        await new Promise(ok => setTimeout(ok, 2000));
      }
      try { r = await llamar('bajar', { sello: '', exis: '' }, 60000, cfg); } catch (e) { r = null; fallo = porQueFallo(e); if (e && e.name === 'AbortError') break; }
    }
    vaciar(av);
    if (!r) {
      decir('El servidor no contestó. Mira la dirección y la red, y prueba otra vez. Si las dos están bien, recarga la página y vuelve a intentarlo.');
      if (fallo) av.appendChild(el('div', { class: 'franja ambar', id: 'cfgDetalle' }, [el('span', { text: 'Para gerencia: ' + fallo + ' · a ' + sitioDe(cfg.url) })]));
      return;
    }
    if (!r.ok) { decir(r.error === 'clave' ? (escrita ? 'La clave o la tienda no valen.' : 'Este servidor pide la clave de la tienda: escríbela.') : r.error === 'aparato' ? 'Gerencia tiene bloqueada esta tablet.' : 'El servidor contestó: ' + r.error + '.'); return; }
    S.cfg = cfg; S.meta.cfg = cfg;
    await DB.metaSet({ cfg, marca: r.marca || '', vivo: r.vivo || null, bajadoMs: Date.now() });
    S.meta.marca = r.marca || ''; S.meta.vivo = r.vivo || null;
    await alResponder(r);
    await guardarPaquete(r);
    await guardarExis(r.exis);      // (W4) las existencias, ya al preparar la tablet (antes no llegaban hasta el 'bajar' siguiente: 15 minutos sin ellas)
    elegirVendedora();
  } catch (e) { decir('No se pudo preparar (' + (e && (e.name || e.message)) + ').'); }
  finally { b.disabled = false; }
}
function elegirVendedora() {
  const caja = $('quienLista'); vaciar(caja);
  (S.meta.vendedoras || []).forEach(v => {
    caja.appendChild(el('button', { type: 'button', 'data-v': v[0], onclick: async () => {
      S.vendedora = { nombre: v[0], etiqueta: v[1] };
      try { await DB.metaSet({ vendedora: S.vendedora }); } catch (e) {}
      verVista('vHoy'); pintarTodo(); $('caja').focus();
    } }, [v[0], el('small', { text: textoTurno(turnoDe(v[0])) })]));
  });
  if (!(S.meta.vendedoras || []).length) caja.appendChild(el('div', { class: 'franja ambar' }, [el('span', { text: 'Esta tienda no tiene vendedoras en lo publicado: avisa a gerencia.' })]));
  verVista('vQuien'); pintarCabecera();
}
function aplicarVersionNueva() {
  if (!S.versionNueva || S.ticket.length || S.flujo || !$('velo').classList.contains('oculto')) return;
  try { if (sessionStorage.getItem('recargada') === '1') return; sessionStorage.setItem('recargada', '1'); } catch (e) {}
  location.reload();
}
async function iniciar() {
  if ('serviceWorker' in navigator && !window.__sinSW) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').then(reg => { if (navigator.onLine) reg.update().catch(() => {}); }).catch(() => {});
    navigator.serviceWorker.ready.then(() => { S.sw = true; }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!habia) return; S.versionNueva = true; aplicarVersionNueva(); });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { S.persistente = !!p; }).catch(() => {});
  $('cfgGuardar').addEventListener('click', guardarConfig);
  $('caja').addEventListener('input', pintarSug);
  $('caja').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); alTicketPorCodigo($('caja').value); } });
  $('btnEscanear').addEventListener('click', () => escanear(cod => { if (!alTicketPorCodigo(cod)) aviso('No está en el catálogo: ' + cod); }));
  $('camCerrar').addEventListener('click', cerrarCamara);
  $('btnMas').addEventListener('click', abrirMas);
  $('btnCobrar').addEventListener('click', abrirCobrar);
  $('cabVend').addEventListener('click', () => { if (S.vendedora) fTurno(); else elegirVendedora(); });
  $('cabMandar').addEventListener('click', () => { mandar(true); bajar(true); });
  $('bCaja').addEventListener('input', pintarRes); $('bCat').addEventListener('change', pintarRes); $('bProv').addEventListener('change', pintarRes);
  document.querySelectorAll('#pestanas button').forEach(b => b.addEventListener('click', () => { const v = b.getAttribute('data-v'); if (v === 'vHoy' && !S.vendedora) elegirVendedora(); else if (v === 'vInv' && S.cfg && !S.cfg.claveG) invEntrar(); /* (W3.2) en modo prueba la pestana sale sin clave puesta: entrar la pone */ else { verVista(v); if (v === 'vHoy') pintarTodo(); } }));
  $('quienGerencia').addEventListener('click', invEntrar);
  invIniciar();                                             // los botones de Inventario (22/11)
  $('velo').addEventListener('click', e => { if (e.target === $('velo') && !S.guardando) cerrarHoja(); });
  window.addEventListener('online', () => { pintarCabecera(); mandar(); bajar(); invAlVolver(); });
  window.addEventListener('offline', pintarCabecera);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cerrarCamara(); else { pintarTodo(); mandar(); if (Date.now() - (S.meta.bajadoMs || 0) > BAJAR_CADA_MS) bajar(); invAlVolver(); } });
  setInterval(() => {
    if (S.cfg && S.filas.some(f => f.estado === 'pendiente')) mandar();
    aplicarVersionNueva();
    if (S.cfg && S.diaPintado !== hoy() && !$('vHoy').classList.contains('oculto')) pintarTodo();     // paso la medianoche con la pantalla abierta
  }, MIRAR_CADA_MS);
  setInterval(() => { if (S.cfg && !document.hidden) bajar(); }, BAJAR_CADA_MS);
  try { await cargar(); }
  catch (e) {
    S.grave = 'Esta tablet no deja guardar datos (' + (e && (e.name || e.message)) + '). No vendas aquí: usa la hoja y avisa a gerencia.';
    pintarFranjas(); window.__listo = true; return;
  }
  if (!S.cfg) { if (window.__extremoLocal) $('cfgUrl').value = 'demo'; verVista('vConfig'); }
  else if (!S.vendedora) elegirVendedora();
  else { verVista('vHoy'); pintarTodo(); }
  if (S.cfg) { mandar(); bajar(); invAlVolver(); }
  try { sessionStorage.removeItem('recargada'); } catch (e) {}
  window.__listo = true;
}
// Para las simulaciones (no cambia nada de la pantalla):
window.__estado = () => ({
  cfg: S.cfg && { tienda: S.cfg.tienda, dispositivo: S.cfg.dispositivo }, marca: marca(), vendedora: S.vendedora && S.vendedora.nombre,
  pend: S.filas.filter(f => f.estado === 'pendiente').length, enviadas: S.filas.filter(f => f.estado === 'enviada' && !f.deFuera).length,
  rechazadas: S.filas.filter(f => f.estado === 'rechazada').length, total: S.filas.filter(f => !f.deFuera).length, sello: S.meta.sello, catalogoN: S.meta.catalogoN,
  ticket: S.ticket.length, error: S.error, fallo: S.fallo || '', parado: S.parado, intentos: S.intentos, enviando: S.enviando, desfase: S.desfase, reloj: S.relojFila,
  grave: S.grave || '', versionVieja: S.versionVieja, sw: S.sw, persistente: S.persistente, enLinea: navigator.onLine, vivo: S.meta.vivo || null,
  turno: S.vendedora ? turnoDe(S.vendedora.nombre).estado : '', caja: S.cfg ? cajaHoy() : null, deFuera: S.filas.filter(f => f.deFuera).length,
  reenviadas: S.reenviadas, diaTraido: S.meta.diaTraido || null, todas: S.filas.length,
  sinClaves: !!S.meta.sinClaves, claveFija: !!(S.cfg && S.cfg.clave === N.SIN_CLAVE)      // (W3.2) el modo prueba
});
window.__filas = () => S.filas.filter(f => !f.deFuera).map(f => Object.assign({}, f));       // las de esta tablet
window.__filasTodas = () => S.filas.map(f => Object.assign({}, f));                          // y con las traidas de la otra
window.__traerDia = () => traerDia().then(x => { pintarTodo(); return x; });
window.__trayendo = () => S.trayendo || S.bajando;
window.__mandar = () => mandar(true);
window.__exis = () => (S.meta.exis ? { sello: S.meta.exis.sello, zonas: S.meta.exis.zonas, n: S.meta.exis.filas.length, cortes: S.meta.exis.cortes, ms: S.meta.exisMs || 0, catalogoMs: S.meta.catalogoMs || 0 } : null);   // (W4) las existencias guardadas
window.__bajar = () => bajar(true);
if (!window.__arranqueAparte) window.addEventListener('DOMContentLoaded', iniciar);     // la demo arranca por su cuenta (demo.js)
