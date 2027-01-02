// app.js - la pantalla de venta instalada (W2 la venta; W3 el dia: turno, caja y la otra tablet). Claude, 18/11/2026.
// REGISTRAR PRIMERO: cada cosa que hace la vendedora se guarda en la tablet (filas de ENTRADA) y mandarla es aparte.
// Los numeros los pone modelo.js; las filas y lo que falta, nucleo.js; aqui solo esta la pantalla, la memoria y la red.
'use strict';
const $ = id => document.getElementById(id);
const M = window.Modelo, N = window.Nucleo;
const BAJAR_CADA_MS = 15 * 60000, MIRAR_CADA_MS = 60000, DIAS_EN_MEMORIA = 45;
// (W4b) EL PERFIL DEL SITIO. Esta linea la cambia tools/sitio.js al armar el sitio de la TIENDA (W2_PERFIL=tienda): alli no hay letrero y la
// direccion del servidor es FIJA. Aqui, en el de pruebas: el letrero se ensena siempre y la direccion se escribe al preparar el aparato.
const PERFIL = { letrero: 'SUPERVISIÓN · SOLO VER', servidor: "https://script.google.com/macros/s/AKfycbwaAb2-BUkqxjeQ86SAiO0GI1rFAZTYgxOWioTeoS4FivL2CqRBiq10Pjb-2hyzoIm8/exec", ver: true };
// (SUP) LA PANTALLA DE SUPERVISION (PERFIL.ver; la arma tools/sitio.js con W2_PERFIL=super). Es esta misma pantalla, SOLO PARA VER lo del dia
// de la tienda: los tickets y la caja. No tiene vendedora, no crea ni manda filas (guardar y mandar no hacen nada) y solo llama a 'alta',
// 'bajar' y 'dia'. Se pone al dia al abrirla, al volver a ella (si paso mas de VER_AL_VOLVER_MS), con su boton y cada VER_CADA_MS mientras
// esta a la vista. (21/12) Cada llamada deja una linea en el REGISTRO del LIBRO de la tienda: por eso 5 min y no 2 (Cowork), y por eso aqui
// no corre ademas el 'bajar' de cada BAJAR_CADA_MS de la pantalla de venta.
const SOLO_VER = !!PERFIL.ver, VER_CADA_MS = 300000, VER_AL_VOLVER_MS = 60000;
// (INV; David, 22/12 17:34) LA PAGINA DE INVENTARIO DE GERENCIA (PERFIL.inv; la arma tools/sitio.js con W2_PERFIL=inventario). Es esta misma
// pantalla SOLO CON INVENTARIO, para instalarla aparte en los telefonos de gerencia: no vende nunca (aunque la fila del aparato diga Venta),
// no tiene vendedora ni turno ni caja, y entra solo si su fila de la lista de David lleva Gerente. Solo llama a 'alta', 'bajar',
// 'inventario', 'invEstado' y 'enCamino': nunca a 'subir' ni a 'dia'.
const SOLO_INV = !!PERFIL.inv;
// en la lista de David, que le sirve a este sitio para entrar: al de inventario, solo un Gerente; a los demas, Venta o Gerente
const altaSirve = a => a.estado === 'ACTIVO' && (SOLO_INV ? !!a.gerente : !!(a.venta || a.gerente));
// (David, 21/12 22:11 y 22/12 08:49) LAS METAS DE TEMPORADA ALTA SON POR VENDEDORA Y POR SEMANA (de lunes a domingo, como la nomina).
// Van aqui mientras el extremo no las publique. En la supervision solo ensenan el AVANCE de lo vendido contra la meta: el sueldo y
// la comision los calcula el sistema (dependen de horas y topes) y aqui no se calculan.
// (David, 22/12 09:52 y 17:34) CON QUE SE HACE LA CUENTA APROXIMADA DE LO QUE LLEVA GANADO CADA UNA (pestana Metas): lo que se paga la hora,
// la comision ordinaria (%), su tope por jornada, las horas de una jornada, desde cuanto un ticket es PLUS y su comision (%). Son las de
// fabrica de la biblioteca y las que dijo David; lo que se PAGA lo calcula la nomina con las de PARAMETROS.
const PAGO_SEMANA = { porHora: 50, pct: 5, tope: 500, porJornada: 8, plusDesde: 4000, pctPlus: 5 };
const METAS_SEMANA = { 'Rinconcito': [{ meta: 30000, pct: 7 }], 'Zipolite': [{ meta: 12000, pct: 6 }, { meta: 16000, pct: 7 }] };      // (David, 22/12 14:05) 16 mil, no 15
// (David, 22/12 14:05; lo pide para el lunes 28) LA META COLECTIVA de una tienda: si TODA la tienda vende esto en la semana, todas cobran
// ese porcentaje de todo lo suyo (la misma regla que la nomina: 'alcanzada = su meta O la colectiva'). Aqui, como lo demas de Metas, es
// una cuenta aproximada con lo que la pagina tiene traido de la semana.
const META_COLECTIVA = { 'Zipolite': { meta: 25000, pct: 7 } };
// (David, 24/12 17:35 y 17:57) BOUTIQUE NO TRABAJA POR HORAS: vende la cajera de la cafeteria. En una tienda SIN TURNO no se marca entrada
// ni salida y la caja es opcional (se puede abrir y contar, pero no estorba para vender); no hay salario base ni metas. Sus vendedoras
// comisionan POR TICKET: el porcentaje de cada ticket de 'desde' pesos o mas (los menores no comisionan ni se suman). Aqui es una cuenta
// aproximada, como lo demas de Metas: lo que se paga lo calcula la nomina.
const TIENDA_SIN_TURNO = { 'Boutique': true };
const COMISION_TICKET = { 'Boutique': { desde: 1000, pct: 5 } };
function sinTurno() { return !!(S.cfg && TIENDA_SIN_TURNO[S.cfg.tienda] === true); }
// (28/12; David 09:49: 'si en la pantalla de hoy dice resumen cuanto va en tarjeta y cuanto va en efectivo, es suficiente y podemos de
// hecho quitar esa pestana para boutique') LA TIENDA SIN TURNO TAMPOCO TIENE CAJA EN SU PANTALLA: sin pestana Caja (ni abrirla, ni
// cerrarla, ni entradas o salidas de efectivo) y con el resumen del dia en Hoy. La supervision sigue viendo su pestana Caja.
function sinCaja() { return !SOLO_VER && sinTurno(); }
const SEMANA_REFRESCO_MS = 3600000;      // un dia pasado de la semana se vuelve a pedir, como mucho, cada hora
const SEMANA_ANT_REFRESCO_MS = 6 * 3600000;      // (27/12) un dia de la semana PASADA (ya cerrada) se vuelve a pedir, como mucho, cada seis horas
const VER_DIA_VUELVE_MS = 600000;        // (22/12) en la tienda, un dia anterior que se esta mirando vuelve solo a hoy a los 10 minutos
// (CAT) el catalogo con fotos: una pagina aparte, la misma para todas las tiendas. Se abre en otra pestana del navegador.
// (28/12; David: 'El catalogo no funciona sin red') VIVE EN EL SITIO, en su carpeta, y SE GUARDA EN EL APARATO (guarda.js): la pantalla lo
// baja sola con red, en segundo plano, y lo pone al dia; asi abre tambien sin internet. Es otra cache y otra carpeta: la venta no se toca.
const CATALOGO_DIR = '../catalogo/';      // en los sitios de verdad, que viven en su subcarpeta, '../catalogo/' (lo cambia tools/sitio.js)
const CAT_CADA_MS = 3 * 3600000, CAT_REINTENTO_MS = 10 * 60000, CAT_TOPE_MS = 6 * 3600000, CAT_ARRANQUE_MS = 12000;      // mirar si hay catalogo nuevo: cada 3 h. Si no salio: a los 10 min, y cada vez el doble, hasta 6 h
const PANTALLA_CADA_MS = 30 * 60000;      // (28/12; David: 'Faltaba cerrar y actualizar') con la pagina ABIERTA, mirar si hay pantalla nueva cada media hora: antes solo se miraba al abrirla o con «Actualizar», y una tablet abierta todo el dia no se enteraba de la segunda subida
const S = {
  cfg: null, meta: {}, cat: new Map(), arts: [], p6: {}, filas: [], vendedora: null,
  catFotos: { guardado: false }, catSw: false, catMs: 0, catEnMarcha: false, catAvance: null, catUltimo: '', catFallos: 0,      // (28/12) el catalogo con fotos guardado en el aparato
  ticket: [], fijo: null,                         // el ticket en curso y, si se anade a uno de hoy, cual
  enviando: false, bajando: false, error: '', parado: false, intentos: 0, reintento: null, versionVieja: false,
  desfase: null, relojFila: 'ok', sw: false, persistente: null, flujo: null, versionNueva: false, tiempos: {},
  trayendo: false, reenvioMs: 0, reenviadas: 0,                 // W3: lo de la otra tablet y lo que al servidor le faltaba
  permiso: null, pidiendo: false, permisoT: null, permisoN: 0,  // (W4.0) un aparato ya preparado que pide o espera su permiso
  espera: null, esperando: false, esperaT: null, tiendaLista: ''   // (W4.0) el aparato sin preparar que espera a que David lo apruebe
};
const esperaSubir = () => window.__timeoutMs || 30000;
// (W4.0) EL SECRETO DEL APARATO vive aqui y en lo guardado: nunca en la pantalla, ni en S, ni en lo que miran las simulaciones
let _secreto = '';
// cada cuanto pregunta por su permiso un aparato que espera: 20 s los primeros 10 minutos; despues, cada minuto
const altaCadaMs = n => { const ms = window.__esperaAltaMs || 20000; return n < 30 ? ms : ms * 3; };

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
// (David, 22/12 12:07) la hora de ahora, para el cierre solo del turno (desde las 02:00, el turno de un dia anterior ya no esta abierto)
function horaAhora() { return (typeof window !== 'undefined' && window.__horaPrueba) || N.fechaMx(Date.now()).hora; }
function diaMenos(dia, n) { const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)) - n * 86400000); return d.toISOString().slice(0, 10); }
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function lunesDe(dia) { const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10))); return diaMenos(dia, (d.getUTCDay() + 6) % 7); }
function fechaBonita(dia) { const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10))); return DIAS[d.getUTCDay()] + ' ' + dia.slice(8, 10) + '/' + dia.slice(5, 7); }
let _avisoT = null;
function aviso(t, ms) { const a = $('aviso'); a.textContent = t; ver(a, true); clearTimeout(_avisoT); _avisoT = setTimeout(() => ver(a, false), ms || 3500); }
function marca() { return S.meta.marca || ''; }
function tiendaInfo() { return S.meta.tiendaInfo || { nombre: S.cfg ? S.cfg.tienda : '', region: '', etiqueta: '' }; }
// (SUP, 24/12) LA SUPERVISION CON VARIAS TIENDAS. El aparato es de UNA tienda (la de su fila en la lista de David); si el servidor
// dice que puede VER otras ('verTiendas'), el nombre de la tienda de la cabecera es un boton para cambiar. La tienda que se MIRA es
// S.cfg.tienda (todo lo demas -bajar, dia, la semana, las metas- sigue igual) y la del aparato queda en S.cfg.propia. Lo de cada
// tienda mirada vive en SU memoria (DB.usar): nada se mezcla y nada se borra. Cual se mira se recuerda en el navegador (si no deja,
// no hay cambio de tienda) y la pagina se recarga para abrir esa memoria. Mirando otra tienda NUNCA se pide el alta.
const VER_LS = 'davan-ver:' + DB.base();
function verGuardada() { if (!SOLO_VER) return ''; try { const t = localStorage.getItem(VER_LS); return typeof t === 'string' ? t.slice(0, 40) : ''; } catch (e) { return ''; } }
function verGuardar(t) { try { if (t) localStorage.setItem(VER_LS, t); else localStorage.removeItem(VER_LS); return (localStorage.getItem(VER_LS) || '') === (t || ''); } catch (e) { return false; } }
function tiendaPropia() { return S.cfg ? (S.cfg.propia || S.cfg.tienda) : ''; }
function viendoOtraTienda() { return !!(SOLO_VER && S.cfg && S.cfg.propia && S.cfg.propia !== S.cfg.tienda); }
function tiendasVer() {      // la del aparato la primera; la que se mira esta siempre (aunque la lista guardada sea de antes)
  if (!SOLO_VER || !S.cfg) return [];
  const ts = N.tiendasParaVer(tiendaPropia(), S.meta.verTiendas);
  if (viendoOtraTienda() && ts.indexOf(S.cfg.tienda) < 0) ts.push(S.cfg.tienda);
  return ts;
}
function listas() { return S.meta.listas || { pagos: [], generos: [], nacionalidades: [], edades: [], tipos: [] }; }
function tiene(tipo) { return (listas().tipos || []).indexOf(tipo) >= 0; }
// (23/12) LOS TICKETS QUE GERENCIA ANULO DESDE LA MATRIZ: llegan con 'dia' (campo 'anuladas'). Los de hoy se guardan con lo traido de hoy
// (meta.diaTraido); los de un dia anterior de la semana, con las filas de ese dia (S.semana.dias[d]). Sin ellos, todo como antes.
function anulGHoy() { const dt = S.meta && S.meta.diaTraido; return dt && dt.dia === hoy() && Array.isArray(dt.anuladas) ? dt.anuladas : []; }
function anulGDe(d) { if (d === hoy()) return anulGHoy(); const t = diaTraidoVer(d); return t && Array.isArray(t.anuladas) ? t.anuladas : []; }
function resumenHoy() { return N.resumen(S.filas, hoy(), marca(), S.cfg ? S.cfg.dispositivo : '', anulGHoy()); }
// (David, 22/12) EL DIA QUE SE MIRA en la lista: hoy o, SOLO PARA VER, un dia anterior de esta semana (del lunes a ayer; cada lunes se
// empieza de nuevo). Sus filas se piden al servidor (traerSemana) y no se guardan. En la tienda vuelve solo a hoy a los 10 minutos y al
// guardar cualquier cosa: lo que se vende, lo que se anula y la caja son SIEMPRE de hoy (nada de esto toca resumenHoy ni S.filas).
function diaVista() {
  const h = hoy(), d = S.verDia || '';
  if (!d) return h;
  if (d >= h || d < lunesDe(h) || (!SOLO_VER && Date.now() - (S.verDiaMs || 0) > (window.__verDiaVuelveMs || VER_DIA_VUELVE_MS))) { S.verDia = ''; return h; }
  return d;
}
function viendoOtroDia() { return diaVista() !== hoy(); }
function diaTraidoVer(d) { return S.semana && S.semana.lunes === lunesDe(hoy()) ? (S.semana.dias[d] || null) : null; }
// (David, 27/12) LA SEMANA PASADA (de lunes a domingo, la anterior a la de hoy): sus siete dias y lo traido de cada uno
function lunesAnt() { return diaMenos(lunesDe(hoy()), 7); }
function diasSemanaAnt() { const l = lunesAnt(), out = []; for (let i = 0; i < 7; i++) out.push(diaMenos(l, -i)); return out; }
function diaTraidoAnt(d) { return S.semanaAnt && S.semanaAnt.lunes === lunesAnt() ? (S.semanaAnt.dias[d] || null) : null; }
// quien quiere ver la semana pasada: en la supervision, si la eligio; en la tienda, la vendedora elegida (solo la suya)
function quierePasada() { return SOLO_VER ? !!S.metasPasada : !!S.vendedora; }
function filasVista() { const d = diaVista(); if (d === hoy()) return S.filas; const t = diaTraidoVer(d); return t ? t.filas : []; }
function resumenVista() { const d = diaVista(); return d === hoy() ? resumenHoy() : N.resumen(filasVista(), d, marca(), S.cfg ? S.cfg.dispositivo : '', anulGDe(d)); }
function textoDiaSinTraer(d) {
  return S.semana && S.semana.trayendo ? 'Trayendo lo del ' + fechaBonita(d) + '…' : !enRed() ? 'Sin red: lo del ' + fechaBonita(d) + ' no se puede traer ahora.' :
    'Lo del ' + fechaBonita(d) + ' todavía no se ha traído: toca otra vez el día.';
}
function textoTraidoDia(d) { const t = diaTraidoVer(d); return t ? 'Traído a las ' + N.fechaMx(t.ms).hora.slice(0, 5) + (t.truncada ? ' (ese día tiene más de 400 filas: puede faltar algo)' : '') + '.' : textoDiaSinTraer(d); }
// W3, el dia: el turno de quien vende, la caja de hoy (con lo que dijo el servidor) y el arqueo que se ensena
function turnoDe(nombre) { return N.estadoTurno(S.filas, nombre, hoy(), horaAhora()); }
function vivoHoy() { return (S.meta.vivo && S.meta.vivo.hoy) || null; }
function cajaHoy() { return N.estadoCaja(S.filas, vivoHoy(), hoy()); }
// (30/12, CP) con la caja cerrada: lo que se movio en efectivo despues de contarla (null si nada), y como se dice
// (si esa cuenta fallara por dentro, no hay aviso y lo demas sigue: ni los avisos de arriba, ni la caja, ni la salida se quedan sin pintar)
function cierreAtrasadoHoy() { try { return N.cierreAtrasado(S.filas, vivoHoy(), hoy()); } catch (e) { return null; } }
function textoCierreAtrasado(ca) {
  return 'Después del cierre de caja (' + String(ca.hora || '').slice(0, 5) + ') ' + (ca.despues > 0 ? 'entraron ' : 'salieron ') + pesos(Math.abs(ca.despues)) + ' en efectivo' +
    (ca.debe >= 0 ? ': el cierre dice ' + pesos(ca.fin) + ' y debe haber ' + pesos(ca.debe) + '.' : '.');
}
// (30/12, CP) LAS FILAS DEL DIA DEL ULTIMO FIN DE CAJA, DE TODOS LOS APARATOS DE LA TIENDA (la operacion 'dia' da tambien un dia pasado): para
// saber lo que se movio en efectivo despues de contar la caja aunque fuera en la otra tablet (es lo que hara el corte). Solo en memoria
// (S.diaFin: las filas de ese dia que esta tablet no tiene); sin red, o si ese dia no llega entero, con lo que haya aqui.
async function traerDiaDelFin() {
  try {      // pase lo que pase aqui dentro, la caja se abre: sin esas filas se propone con lo que haya
    const p = N.propuestaInicio(S.filas, S.meta.vivo, hoy());
    if (!p || !S.cfg || !enRed() || S.sinDia) return false;
    if (S.diaFin && S.diaFin.dia === p.dia && Date.now() - S.diaFin.ms < 60000) return true;
    let r = null;
    try { r = await llamar('dia', { dia: p.dia }, 8000); } catch (e) { r = null; }
    await alResponder(r);
    if (!r || !r.ok || !Array.isArray(r.filas) || r.dia !== p.dia) { if (r && r.error === 'op') S.sinDia = true; return false; }
    if (r.truncada) return false;
    S.diaFin = { dia: p.dia, filas: N.unirDia(S.filas, r, S.cfg.dispositivo), ms: Date.now() };
    return true;
  } catch (e) { return false; }
}
function filasConDiaDelFin() { const d = S.diaFin; return d && d.filas.length ? S.filas.concat(d.filas) : S.filas; }
function arqueoHoy(contado) { const ec = cajaHoy(); return N.arqueo(S.filas, hoy(), contado, ec.inicio && !ec.inicio.aqui ? ec.inicio.monto : undefined); }
function deFueraHoy() { const d = hoy(); return S.filas.filter(f => f.deFuera && f.dia === d).length; }
function hayOtraTablet() {
  const h = vivoHoy(), m = marca();
  return deFueraHoy() > 0 || !!(h && h.dia === hoy() && Array.isArray(h.aparatos) && h.aparatos.some(x => x && x !== m));
}
function textoTurno(e) {
  const de = ((e.deOtroDia || e.cruza) && e.dia !== hoy()) ? ' del ' + fechaBonita(e.dia) : '';      // (22/12) una marca de hoy (pasada la medianoche) no lleva 'del'
  if (e.estado === 'dentro') return 'en turno desde las ' + e.hora.slice(0, 5) + de;
  if (e.estado === 'pausa') return 'en pausa desde las ' + e.hora.slice(0, 5) + de;
  return (e.hora && e.dia === hoy()) ? 'salió a las ' + e.hora.slice(0, 5) : 'sin entrada hoy';
}
function apartadosVivos() { return N.apartados(S.meta.apartados || [], S.meta.apartadosAl || '', S.filas); }

// el contexto de una operacion: quien, donde, cuando y con que catalogo
function ctxAhora() {
  const t = tiendaInfo(), v = S.vendedora || {};
  return { tienda: S.cfg.tienda, etqTienda: t.etiqueta, dispositivo: S.cfg.dispositivo, marca: marca(), version: N.VERSION, vendedora: v.nombre || '',
           etqVendedora: N.etqSinMarca(v.etiqueta || ''), sello: S.meta.sello || '', cat: S.cat, ms: Date.now(), ultimoMs: S.meta.ultimoMs || 0, azar: N.azar4(Math.random) };
}

// --------------------------------------------------------------------------------------------------- el extremo
// Solo POST de texto con JSON dentro: sin preflight y sin la clave en la direccion. En la demo, el extremo va en la pagina.
// 22/11: SIN modo de cache ('no-store'): ese modo anade Cache-Control y Pragma, y Safari, con el service worker puesto, las
// toma por cabeceras del autor, pide permiso (preflight) y, como Apps Script no lo da, no envia la llamada (el iPad de
// verdad decia 'El servidor no contesto' y al extremo no le llegaba nada). Un POST no se guarda en el navegador: no hace falta.
async function llamar(op, cuerpo, ms, cfg) {
  const c = cfg || S.cfg;
  if (op === 'alta' && c && c.propia && c.propia !== c.tienda) throw new Error('el alta se pide desde la tienda del aparato');      // (SUP, 24/12) mirando otra tienda no se pide nunca
  // (W4.0) el secreto va en el CUERPO (nunca en la direccion) y solo cuando hace falta: al pedir el alta y en modo lista
  const sec = (op === 'alta' || c.modo === 'lista') && _secreto ? _secreto : undefined;
  const body = JSON.stringify(Object.assign({ op, tienda: c.tienda, clave: op === 'alta' ? undefined : c.clave, dispositivo: c.dispositivo, version: N.VERSION, secreto: sec }, cuerpo || {}));   // el 'alta' no lleva ninguna clave
  const enMarcha = !!S.cfg && c === S.cfg;      // (W4.4) la llamada es del aparato ya preparado (no la de quien todavia se esta preparando)
  if (window.__extremoLocal) { await new Promise(r => setTimeout(r, 120)); return mundoVisto(JSON.parse(JSON.stringify(window.__extremoLocal.procesar(body))), enMarcha); }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || esperaSubir());
  try {
    const resp = await fetch(c.url, { method: 'POST', redirect: 'follow', signal: ctl.signal,
                                      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return mundoVisto(await resp.json(), enMarcha);
  } finally { clearTimeout(t); }
}
// (W4.4; contrato del alta v1.3) EL MUNDO DEL SERVIDOR. Este sitio solo trabaja con el servidor de su mundo: el de PRUEBAS, nunca con el de
// las tiendas; el de TIENDA, solo con el de las tiendas (nunca con uno en modo prueba). Una respuesta del otro mundo NO SE USA: se cambia
// aqui por un rechazo 'mundo' (nada de lo que traia entra en el aparato: ni catalogo, ni permisos, ni 'recibido'). Mientras el servidor no
// sea el que toca (S.mundoMalo), el aparato no le manda ni le pregunta nada: lo vendido y lo registrado se quedan guardados. Solo se mira
// otra vez al bajar el catalogo (cada 15 minutos, al volver a la pantalla o con 'Probar otra vez'); cuando contesta el que toca, todo sigue solo.
// S.mundoMalo se guarda en el aparato (meta.mundoMalo): al abrir la pagina otra vez sigue sin mandar nada hasta que conteste el que toca.
function mundoVisto(r, enMarcha) {
  const malo = N.mundoMalo(!!PERFIL.servidor, r);
  if (enMarcha && r && typeof r === 'object' && malo !== (S.mundoMalo || '')) {
    S.mundoMalo = malo; S.meta.mundoMalo = malo;
    DB.metaSet({ mundoMalo: malo }).catch(() => {});      // se guarda: al abrir otra vez, el aparato no le manda nada hasta que conteste el que toca
    setTimeout(alCambiarElMundo, 0);
  }
  return malo ? { ok: false, error: 'mundo', detalle: malo } : r;
}
function alCambiarElMundo() {
  if (!S.cfg) return;
  if (!S.mundoMalo) {      // contesta otra vez el servidor que toca: lo que se paro por eso sigue solo
    if (S.error === 'mundo') { S.error = ''; S.parado = false; }
    if (S.invError === 'mundo') { S.invError = ''; S.invParado = false; }
    mandar(); invAlVolver();
  }
  pintarFranjas(); if (vistaAbierta('vInv')) pintarInv();
}
// lo que se le dice a quien esta delante (d: lo que no casa; lo da N.mundoMalo)
function textoMundo(d) {
  if (!PERFIL.servidor) return 'Esta es la pantalla de PRUEBAS y la dirección del servidor que tiene es la de las tiendas: aquí no se usa.';
  return d === 'PRUEBA' ? 'El servidor de esta pantalla está en modo prueba, sin seguridad: la pantalla de tienda no trabaja así.'
    : d === 'SANDBOX' ? 'El servidor de esta pantalla es el de pruebas, no el de las tiendas.'
    : 'El servidor de esta pantalla no dice que es el de las tiendas.';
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
  if (SOLO_VER) {      // (SUP, 24/12)
    // mirando otra tienda, un 'no' del permiso (ya no puede verla, o el aparato perdio el suyo) se arregla en SU tienda: vuelve sola
    if (viendoOtraTienda() && r.ok === false && (r.error === 'tienda' || r.error === 'aparato' || r.error === 'pendiente' || r.error === 'clave')) { volverAPropia(true); return; }
    const vt = N.verTiendasDe(r);
    if (vt !== null && JSON.stringify(vt) !== JSON.stringify(S.meta.verTiendas || null)) {
      S.meta.verTiendas = vt;
      try { await DB.metaSet({ verTiendas: vt }); } catch (e) {}
      if (viendoOtraTienda() && vt.indexOf(S.cfg.tienda) < 0) { volverAPropia(true); return; }
      pintarCabecera();
    }
  }
  const d = N.desfaseMin(r.hora, Date.now());
  if (d !== null) S.desfase = d;
  if (r.marca && r.marca !== S.meta.marca) { S.meta.marca = r.marca; try { await DB.metaSet({ marca: r.marca }); } catch (e) {} }
  // (W3.2) el MODO PRUEBA: un servidor de pruebas que no pide claves lo dice en cada respuesta. Se guarda (para saberlo al abrir sin red)
  // y se ensena en una franja; con el, Inventario entra sin pedir la clave de gerencia. Un servidor con claves lo apaga solo.
  const sc = N.sinClavesDe(r);
  if (sc !== null && sc !== !!S.meta.sinClaves) {
    S.meta.sinClaves = sc;
    try { await DB.metaSet({ sinClaves: sc }); } catch (e) {}
    // (W4.0) al entrar en modo prueba, el nombre de gerente que el aparato recordaba ya no vale: lo dira el servidor
    if (sc && S.cfg && S.cfg.gerente) { delete S.cfg.gerente; S.meta.cfg = S.cfg; try { await DB.metaSet({ cfg: S.cfg }); } catch (e) {} }
    alCambiarPermisos();
  }
  // (W4.0) EL MODO LISTA: 'bajar' dice (tambien cuando contesta 'igual') si este aparato vende y quien es su gerente
  // (SUELDOS, 1/1) de que tiendas ve los sueldos el gerente de este aparato (lo dice el servidor; sale de la lista de David): con eso la
  // pagina de Inventario ensena o no su pestana Sueldos. Se guarda para saberlo al abrir; quien entra de verdad lo decide el servidor.
  const st = SOLO_VER ? null : N.sueldosTiendasDe(r);
  if (st !== null && JSON.stringify(st) !== JSON.stringify(S.meta.sueldosTiendas || [])) {
    S.meta.sueldosTiendas = st;
    try { await DB.metaSet({ sueldosTiendas: st }); } catch (e) {}
    alCambiarPermisos();
  }
  const li = N.listaDe(r);
  if (li && S.cfg && S.cfg.modo === 'lista' && (!S.meta.lista || S.meta.lista.venta !== li.venta || S.meta.lista.gerente !== li.gerente)) {
    S.meta.lista = li;
    try { await DB.metaSet({ lista: li }); } catch (e) {}
    alCambiarPermisos();
  }
}
// (W4.0) EL MODO LISTA: el aparato entra por la lista de aparatos de David (su fila dice si vende y quien es su gerente), sin claves.
// Con el servidor en modo prueba la lista no cuenta: el modo prueba gana a todo.
function enLista() { return !!(S.cfg && S.cfg.modo === 'lista' && !S.meta.sinClaves); }
function listaAqui() { return enLista() ? (S.meta.lista || { venta: true, gerente: '' }) : null; }
function ventaSePuede() { if (SOLO_INV) return false; const l = listaAqui(); return !l || l.venta !== false; }      // (INV) la pagina de inventario no vende nunca
// Inventario se ofrece: en modo lista, en el aparato al que David le puso gerente; si no, en uno con la clave de gerencia o, en modo
// prueba, en cualquiera
function invSePuede() { if (SOLO_VER) return false; const l = listaAqui(); return !!(S.cfg && (l ? l.gerente : (S.cfg.claveG || S.meta.sinClaves))); }
function verPestanas() {
  const v = ventaSePuede();
  document.querySelectorAll('#pestanas button').forEach(b => { const d = b.getAttribute('data-v'); ver(b, SOLO_VER ? (d === 'vHoy' || d === 'vCaja' || d === 'vMetas' || d === 'vRes') : d === 'vInv' ? invSePuede() : d === 'vSue' ? sueSePuede() : d === 'vRes' ? rvSePuede() : d === 'vCaja' && sinCaja() ? false : v); });
  $('pestanas').classList.toggle('muchas', document.querySelectorAll('#pestanas button:not(.oculto)').length >= 7);
  document.body.classList.toggle('conSue', SOLO_INV && sueSePuede());      // (1/1) la pagina de Inventario con Sueldos: su barra, con las dos pestanas
  $('pestanas').classList.toggle('ocho', document.querySelectorAll('#pestanas button:not(.oculto)').length >= 8);      // (1/1) con el Resumen son ocho (solo en PRUEBAS, con gerencia)      // (31/12) con Sueldos son siete: en un telefono, letra mas chica      // (28/12) la tienda sin caja no tiene esa pestana
}
const vistaAbierta = id => { const e = $(id); return !!e && !e.classList.contains('oculto'); };      // (22/12) una vista que la pagina no trae cuenta como cerrada
// un aparato sin permiso de venta (el celular de una gerente) abre en Inventario
function soloInventario() { if (SOLO_VER) { entrarAVer(); return; } verVista('vInv'); pintarCabecera(); pintarFranjas(); invAlVolver(); }
// lo que se ve cambia con los permisos: las pestanas, las franjas y, si el aparato deja de vender (o de llevar inventario), la vista.
// No se quita de delante una hoja abierta ni un ticket a medias: eso se mira otra vez cada minuto.
function alCambiarPermisos() {
  if (PERFIL.servidor && S.sue && !sueSePuede()) S.sue = null;      // (1/1) en un sitio de verdad, sin permiso de Sueldos no se guarda en memoria lo traido
  pintarFranjas(); verPestanas();
  if (!S.cfg) return;
  pintarCabecera();
  if (SOLO_VER) return;      // (SUP) la supervision no cambia de vista con los permisos
  if (!$('velo').classList.contains('oculto') || S.ticket.length) return;
  if ((vistaAbierta('vHoy') || vistaAbierta('vBuscar') || vistaAbierta('vCat') || vistaAbierta('vCaja') || vistaAbierta('vMetas') || vistaAbierta('vQuien')) && !ventaSePuede()) soloInventario();
  else if (vistaAbierta('vQuien')) ver($('quienGerencia'), !listaAqui() || invSePuede());
  else if ((vistaAbierta('vSue') && !sueSePuede()) || (vistaAbierta('vRes') && !rvSePuede())) { if (!ventaSePuede()) soloInventario(); else if (S.vendedora) { verVista('vHoy'); pintarTodo(); } else elegirVendedora(); }      // (1/1) y el Resumen
  else if (vistaAbierta('vInv') && !invSePuede() && ventaSePuede()) { if (S.vendedora) { verVista('vHoy'); pintarTodo(); } else elegirVendedora(); }
  else if (vistaAbierta('vInv')) pintarInv();
}

// ------------------------------------------------------------------------------------------- el secreto y el permiso
// (W4.0; contrato del alta, 2) EL SECRETO: 32 bytes al azar que este aparato crea una sola vez y guarda. No se ensena nunca. Sin azar de
// verdad (crypto) no se crea, y entonces no se pide el alta.
async function secretoDelAparato() {
  if (N.secretoValido(_secreto)) return _secreto;
  let x = await DB.metaGet('secreto');
  if (!N.secretoValido(x)) {
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error('este navegador no da azar seguro');
    const b = new Uint8Array(32); window.crypto.getRandomValues(b);
    x = N.secretoNuevo(Array.from(b));
    if (!N.secretoValido(x)) throw new Error('no se pudo crear el permiso');
    await DB.metaSet({ secreto: x });
  }
  _secreto = x;
  return x;
}
// (W4.0) UN APARATO YA PREPARADO al que el servidor le dice que no esta en la lista ('aparato': sin alta, o caducado) o que espera
// ('pendiente'): pide su permiso solo, con 'alta' y su secreto, y pregunta de vez en cuando. Lo vendido se queda guardado y sale al
// aprobarlo David. Devuelve true si la respuesta era eso.
function alFaltarPermiso(r) {
  const que = N.faltaPermiso(r);
  if (!que || !S.cfg) return false;
  if (!S.permiso) { S.permiso = { estado: que }; S.permisoN = 0; }
  else if (que !== 'PIDE' && S.permiso.estado !== que && !S.pidiendo) S.permiso = { estado: que };
  if (!S.pidiendo && !S.permisoT) pedirPermiso();
  return true;
}
function programarPermiso() { clearTimeout(S.permisoT); S.permisoT = setTimeout(() => { S.permisoT = null; pedirPermiso(); }, altaCadaMs(S.permisoN)); }
async function pedirPermiso(aMano) {
  clearTimeout(S.permisoT); S.permisoT = null;
  if (S.pidiendo || !S.cfg || !S.permiso || S.mundoMalo) return;      // (W4.4) a un servidor que no es el de este sitio no se le pide nada
  if (document.hidden && !aMano) return;                         // con la pantalla apagada no se pregunta: se pregunta al volver
  if (!enRed()) { programarPermiso(); return; }
  S.pidiendo = true;
  let otra = true;                                                // se pregunta otra vez dentro de un rato?
  try {
    await secretoDelAparato();
    S.permisoN++;
    let r = null;
    try { r = await llamar('alta', {}, 30000); } catch (e) { r = null; }
    await alResponder(r);
    const a = N.altaDe(r);
    if (a.modo === 'prueba') { otra = false; quitarPermiso(); }                     // el servidor volvio al modo prueba: todo como antes
    else if (a.modo === 'claves') { otra = false; S.permiso = null; }                // un servidor con claves: lo suyo es la franja de siempre
    else if (a.modo === 'lista') {
      if (altaSirve(a)) { otra = false; await pasarALista(a); }
      else if (a.estado === 'ACTIVO') S.permiso = { estado: 'FALTA' };
      else if (a.estado === 'PENDIENTE' || a.estado === 'CADUCADO') S.permiso = { estado: 'PENDIENTE' };
      else if (a.estado === 'LLENO' || a.estado === 'CERRADAS') S.permiso = { estado: a.estado, detalle: a.detalle };   // (W4.1) CERRADAS: David no ha abierto las altas de esta tienda; se sigue preguntando
      else if (a.estado === 'BLOQUEADO') { otra = false; S.permiso = null; S.error = 'aparato'; S.aparatoDetalle = 'bloqueado'; S.parado = true; }   // la franja de siempre: gerencia lo bloqueo
      else { otra = false; S.permiso = { estado: a.estado, detalle: a.detalle }; }   // OTRA, RARO: no se arregla preguntando
    } else if (a.error === 'version') { otra = false; S.versionVieja = true; renovarPantalla(); }
    // lo demas (no contesto, o no se entiende): se queda como estaba y se pregunta otra vez
  } catch (e) { otra = false; S.permiso = { estado: 'RARO', detalle: (e && e.message) || 'error' }; }
  finally { S.pidiendo = false; if (otra && S.permiso) programarPermiso(); pintarFranjas(); if (vistaAbierta('vInv')) pintarInv(); }
}
// David lo aprobo: el aparato pasa a modo lista (ya no guarda ninguna clave) y lo guardado sale
async function pasarALista(a) {
  const cfg = Object.assign({}, S.cfg, { modo: 'lista' });
  delete cfg.clave; delete cfg.claveG; delete cfg.gerente;
  const lista = { venta: a.venta, gerente: a.gerente };
  try { await DB.metaSet({ cfg, lista }); } catch (e) {}          // si no se guarda, al abrir otra vez lo pide de nuevo: no se pierde nada
  S.cfg = cfg; S.meta.cfg = cfg; S.meta.lista = lista;
  if (a.tienda && a.tienda !== cfg.tienda) S.tiendaLista = a.tienda;      // en la lista esta en otra tienda: lo dira cada llamada
  quitarPermiso();
}
function quitarPermiso() {
  S.permiso = null; clearTimeout(S.permisoT); S.permisoT = null; S.permisoN = 0;
  if (S.error === 'aparato' || S.error === 'pendiente') { S.error = ''; S.parado = false; }
  if (S.invError === 'aparato' || S.invError === 'pendiente') { S.invError = ''; S.invParado = false; }
  alCambiarPermisos();
  mandar(); bajarYa(0); invAlVolver();
}
function bajarYa(n) { if (S.bajando && n < 20) { setTimeout(() => bajarYa(n + 1), 500); return; } bajar(); }
function textoPermiso(pm, pend) {
  const cod = S.cfg.dispositivo;
  const guardado = (SOLO_VER || SOLO_INV) ? '' : pend ? ' Lo vendido se queda guardado aquí (' + pend + ' por mandar) y sale solo cuando lo apruebe.' : ' Lo que se venda se queda guardado aquí y sale solo cuando lo apruebe.';
  if (pm.estado === 'PENDIENTE') return ['ambar', 'Este aparato espera el permiso de David. Dile este código: ' + cod + '.' + guardado];
  if (pm.estado === 'FALTA' && SOLO_INV) return ['ambar', 'David ya aprobó este aparato (' + cod + '), pero falta que le ponga su Gerente en su lista.'];      // (INV) aqui la Venta no cuenta
  if (pm.estado === 'FALTA') return ['ambar', 'David ya aprobó este aparato (' + cod + '), pero falta que le marque Venta o le ponga un Gerente en su lista.' + guardado];
  if (pm.estado === 'CERRADAS') return ['ambar', 'Las altas de ' + S.cfg.tienda + ' están cerradas. Pide a David que las abra en su lista: este aparato (' + cod + ') pide su permiso solo en cuanto las abra.' + guardado];   // (W4.1)
  if (pm.estado === 'LLENO') return ['ambar', 'Hay demasiados aparatos esperando permiso' + (pm.detalle ? ' (' + pm.detalle + ')' : '') + '. Avisa a David: este aparato (' + cod + ') lo pide otra vez solo.' + guardado];
  if (pm.estado === 'OTRA') return ['roja', 'El código de este aparato (' + cod + ') ya está en la lista de David con otro permiso. Avisa a David: si borra esa fila, este aparato pide el suyo.' + (pend ? ' Lo vendido sigue guardado aquí (' + pend + ' por mandar).' : '')];
  if (pm.estado === 'PIDE') return ['ambar', 'Este servidor pide permiso por aparato: pidiéndolo… (código ' + cod + ').' + guardado];
  return ['roja', 'El servidor no acepta este aparato' + (pm.detalle ? ' (' + pm.detalle + ')' : '') + '. Avisa a David.' + (pend ? ' Lo vendido sigue guardado aquí (' + pend + ' por mandar).' : '')];
}

// ------------------------------------------------------------------------------------------------------ mandar
// 'subir' solo cuando hay filas por mandar; la tanda, de 50; lo repetido cuenta como mandado; con 'clave' o 'aparato'
// deja de reintentar sola hasta que alguien haga algo.
async function mandar(aMano) {
  if (SOLO_VER) return;      // (SUP) la supervision no manda nada: no tiene filas suyas
  if (S.enviando || !S.cfg || S.mundoMalo) return;      // (W4.4) a un servidor que no es el de este sitio no se le manda nada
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
        const espera = alFaltarPermiso(r);      // (W4.0) falta el permiso del aparato: se pide solo; al llegar, lo guardado sale
        S.error = s.error; S.parado = s.parar || espera; S.intentos++;
        if (s.error === 'tienda' && r && r.tienda) S.tiendaLista = String(r.tienda).slice(0, 40);
        if (s.error === 'aparato') S.aparatoDetalle = String((r && r.detalle) || '');
        if (!S.parado) programarReintento();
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
  // (W4.0) a un aparato sin permiso de venta el paquete le llega sin vendedoras, apartados ni listas: se quedan vacios
  const meta = { sello: r.sello, tiendaInfo: (r.tienda && typeof r.tienda === 'object') ? r.tienda : (S.meta.tiendaInfo || null), listas: r.listas || null,
                 vendedoras: Array.isArray(r.vendedoras) ? r.vendedoras : [], colores: r.colores, p6: r.p6, apartados: Array.isArray(r.apartados) ? r.apartados : [],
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
  if (!S.cfg) return;
  if (S.bajando) { if (aMano) S.bajarOtra = true; return; }      // (W4.0) pedido a mano mientras ya baja: se baja otra vez al acabar (lo de la lista pudo cambiar entre medias)
  if (!enRed()) { if (aMano) aviso('Sin red: se queda el catálogo que hay'); return; }
  S.bajando = true;
  try {
    let r = null;
    try { r = await llamar('bajar', { sello: S.meta.sello || '', exis: (S.meta.exis && S.meta.exis.sello) || '' }, ms || 45000); } catch (e) { r = null; }   // (W4) exis: el sello de las existencias que tiene (contrato v3, 3 i)
    if (!r) { if (aMano) aviso('El servidor no contestó: se queda el catálogo que hay'); return; }
    await alResponder(r);
    if (!r.ok) {
      const espera = alFaltarPermiso(r);      // (W4.0)
      if (r.error === 'clave' || r.error === 'aparato' || r.error === 'pendiente' || r.error === 'tienda') { S.error = r.error; S.parado = true; }
      if (r.error === 'tienda' && r.tienda) S.tiendaLista = String(r.tienda).slice(0, 40);
      if (r.error === 'aparato') S.aparatoDetalle = String(r.detalle || '');
      if (r.error === 'version') { S.versionVieja = true; renovarPantalla(); }
      if (aMano) aviso(espera ? 'Este aparato espera su permiso: se queda el catálogo que hay' : r.error === 'mundo' ? 'Ese servidor no es el de esta pantalla: se queda el catálogo que hay' : 'El servidor contestó: ' + r.error);      // (W4.4)
      return;
    }
    S.versionVieja = false;
    if (S.permiso) { S.permiso = null; clearTimeout(S.permisoT); S.permisoT = null; }      // (W4.0) ya entra: no hay nada que esperar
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
    if (S.parado && (S.error === 'clave' || S.error === 'aparato' || S.error === 'pendiente' || S.error === 'tienda' || (S.error === 'soloInventario' && ventaSePuede()))) { S.parado = false; S.error = ''; mandar(); }
    try { await trasBajar(r, aMano); } catch (e) {}
  } catch (e) { if (aMano) aviso('No se pudo guardar el catálogo (' + (e && (e.name || e.message)) + ')'); }
  finally { S.bajando = false; pintarTodo(); if (S.bajarOtra) { S.bajarOtra = false; setTimeout(() => bajar(true), 0); } }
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
    const meta = { diaTraido: { dia: r.dia, hora: r.hora, n: r.filas.length, truncada: !!r.truncada, ms: Date.now(), anuladas: N.anuladasDe(r), horasG: N.horasGDe(r) } };      // (23/12) y lo que gerencia anulo; (HG, 25/12) y las horas que paga la nomina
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
// (SUP, 21/12) mirar si hay pantalla nueva, como mucho cada 'ms': en la supervision se mira tambien con «Actualizar», al volver y con su ritmo
function renovarPantallaCada(ms) { if (Date.now() - (S.renovadaMs || 0) < ms) return; S.renovadaMs = Date.now(); renovarPantalla(); }
// (21/12) que version sirve esta pantalla: se le pregunta al sw (uno de antes no contesta: no se dice nada)
function pedirVersionSW() {
  try {
    const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (!c) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = e => { S.swVersion = String(e.data || '').slice(0, 40); if (SOLO_VER && S.cfg) pintarTodo(); };
    c.postMessage('version', [ch.port2]);
  } catch (e) {}
}

// ------------------------------------------------------------------------------------- guardar una operacion
// r: lo que devuelve el nucleo ({ ok, filas, texto }). Las filas entran todas o ninguna; el ticket en curso no se toca
// hasta que el guardado acaba bien. Devuelve true si quedo guardada.
async function guardar(r, ctx) {
  if (SOLO_VER) return false;      // (SUP) la supervision no guarda nada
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
  S.verDia = '';      // (22/12) al guardar algo, la lista vuelve a lo de hoy
  return true;
}
function grave(t) { S.grave = t || ''; pintarFranjas(); }

// --------------------------------------------------------------------------------------------------- la cabecera
function pintarCabecera() {
  if (!S.cfg) return;
  const ct = $('cabTienda');
  ct.textContent = viendoOtraTienda() ? S.cfg.tienda : (tiendaInfo().nombre || S.cfg.tienda);
  if (SOLO_VER) {      // (SUP, 24/12)
    const varias = tiendasVer().length > 1;
    ct.classList.toggle('elige', varias);
    if (varias) { ct.setAttribute('role', 'button'); ct.setAttribute('tabindex', '0'); ct.setAttribute('aria-label', 'Viendo ' + S.cfg.tienda + '. Cambiar de tienda'); }
    else { ct.removeAttribute('role'); ct.removeAttribute('tabindex'); ct.removeAttribute('aria-label'); }
  }
  const tv = S.vendedora ? turnoDe(S.vendedora.nombre) : null;
  $('cabVend').textContent = SOLO_VER ? textoVendVer() : SOLO_INV ? (invGerente() || 'Sin gerente') : !ventaSePuede() ? 'Solo inventario' : S.vendedora && sinTurno() ? S.vendedora.nombre : S.vendedora ? S.vendedora.nombre + ' · ' + (tv.deOtroDia ? 'sin entrada' : tv.estado === 'dentro' ? 'en turno' : tv.estado === 'pausa' ? 'en pausa' : (tv.hora && tv.dia === hoy()) ? 'salió' : 'sin entrada') : 'Elegir vendedora';      // (22/12) un turno que quedo abierto OTRO dia no es estar en turno hoy
  $('cabFecha').textContent = fechaBonita(hoy()) + (marca() && !SOLO_VER ? (SOLO_INV ? ' · aparato ' : ' · tablet ') + marca() : '');
  const con = enRed();
  $('red').textContent = con ? 'con red' : 'SIN RED: se vende igual';
  $('redPunto').classList.toggle('sin', !con);
  // (W4.5; David 12/12) con todo mandado no hay numero que leer: 'Todo mandado'; si hay algo guardado sin mandar, 'Por mandar: N'
  const porM = SOLO_INV ? invPorMandar() : S.filas.filter(f => f.estado === 'pendiente').length;      // (INV) lo suyo son los movimientos de inventario
  $('cabMandarTxt').textContent = SOLO_VER ? (S.actualizando ? 'Actualizando…' : 'Actualizar') : porM ? 'Por mandar: ' : 'Todo mandado';
  $('pendientes').textContent = SOLO_VER ? '' : porM ? String(porM) : '';
  $('cabMandar').setAttribute('data-n', String(porM));
}
function pintarFranjas() {
  const caja = $('franjas'); vaciar(caja);
  const franja = (color, t, boton) => caja.appendChild(el('div', { class: 'franja ' + color, role: color === 'roja' ? 'alert' : null }, [el('span', { text: t }), boton || null]));
  if (S.grave) franja('roja', S.grave);
  if (!S.cfg) return;
  if (SOLO_VER) { franjasVer(franja); return; }      // (SUP) las de la supervision: nada de vender, de turno ni de caja por abrir
  if (S.meta.sinClaves) franja('ambar', 'MODO PRUEBA: este servidor no pide claves. Es solo para probar.');      // (W3.2)
  const pend = S.filas.filter(f => f.estado === 'pendiente').length, mal = S.filas.filter(f => f.estado === 'rechazada');
  const probar = () => el('button', { type: 'button', text: 'Probar otra vez', onclick: () => { mandar(true); bajar(true); } });
  if (S.mundoMalo) franja('roja', textoMundo(S.mundoMalo) + (SOLO_INV ? ' No se manda nada. Avisa a David.' : ' No se manda nada: lo vendido sigue guardado aquí (' + pend + ' por mandar). Avisa a David.'),      // (W4.4) (INV)
    el('button', { type: 'button', id: 'mundoYa', text: 'Probar otra vez', onclick: () => bajar(true) }));
  else if (S.permiso) {      // (W4.0) el aparato pide o espera su permiso en la lista de David
    const tp = textoPermiso(S.permiso, pend);
    franja(tp[0], tp[1], el('button', { type: 'button', id: 'permisoYa', text: 'Preguntar ahora', onclick: () => pedirPermiso(true) }));
  }
  else if (S.error === 'tienda') franja('roja', 'En la lista de David este aparato está en ' + (S.tiendaLista || 'otra tienda') + ', y aquí está preparado para ' + S.cfg.tienda + '.' + (SOLO_INV ? '' : ' Lo vendido sigue guardado aquí (' + pend + ' por mandar).') + ' Avisa a David.', probar());
  else if (S.error === 'soloInventario') franja('roja', 'David dejó este aparato solo para inventario: ya no manda ventas. Lo vendido sigue guardado aquí (' + pend + ' por mandar). Avisa a David.', probar());
  else if (S.error === 'clave') franja('roja', 'La clave de la tienda no vale. Lo que se vende se queda guardado en esta tablet (' + pend + ' por mandar). Avisa a gerencia.',
    el('button', { type: 'button', text: 'Escribir la clave', onclick: escribirClave }));
  else if (S.error === 'aparato' && S.aparatoDetalle === 'secreto') franja('roja', textoPermiso({ estado: 'OTRA' }, pend)[1], probar());      // (W4.0) en la lista, su codigo tiene otro secreto (el aparato perdio el suyo)
  else if (S.error === 'aparato') franja('roja', SOLO_INV ? 'David bloqueó este aparato en su lista: no manda ni recibe nada. Avisa a David.' : 'Gerencia bloqueó esta tablet. Lo que se vende se queda guardado aquí (' + pend + ' por mandar). Avisa a gerencia.', SOLO_INV ? probar() : null);      // (INV)
  else if (S.parado && S.error) franja('roja', SOLO_INV ? 'El servidor no acepta este aparato (' + S.error + '). Avisa a David.' : 'El servidor no acepta lo que manda esta tablet (' + S.error + '). Lo vendido sigue guardado aquí (' + pend + '). Avisa a gerencia.',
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
  if (!ventaSePuede() && !SOLO_INV) franja('azul', 'Este aparato es solo de inventario: aquí no se vende.');      // (W4.0) (INV) en su pagina lo dice el letrero
  if (S.vendedora && ventaSePuede() && !sinTurno()) {      // W3: el turno de quien vende y la caja de hoy ((24/12) en una tienda sin turno, ni lo uno ni lo otro)
    const tv = turnoDe(S.vendedora.nombre);
    if (tv.deOtroDia) franja('ambar', S.vendedora.nombre + ': tu turno del ' + fechaBonita(tv.dia) + ' quedó sin salida. Para vender hoy, marca tu entrada de hoy (la salida que falta la pone gerencia).',
      el('button', { type: 'button', text: 'Marcar entrada', onclick: fTurno }));
    else if (tv.estado === 'fuera' && tv.hora && tv.dia === hoy()) franja('azul', S.vendedora.nombre + ' marcó su salida a las ' + tv.hora.slice(0, 5) + '. Si ahora vende otra persona, que elija su nombre.',
      el('button', { type: 'button', text: 'Cambiar', onclick: () => { if (S.ticket.length) { aviso('Termina o vacía el ticket antes de cambiar de vendedora'); return; } elegirVendedora(); } }));
    else if (tv.estado === 'fuera') franja('azul', S.vendedora.nombre + ': no has marcado tu entrada.', el('button', { type: 'button', text: 'Marcar entrada', onclick: fTurno }));
    const ec = cajaHoy();
    if (!ec.abierta) franja('ambar', 'Falta el inicio de caja de hoy.', el('button', { type: 'button', text: 'Abrir la caja', onclick: abrirCaja }));
    else if (ec.cerrada) {
      const ca = cierreAtrasadoHoy();      // (30/12, CP) si despues de contarla se movio efectivo, se dice cuanto y se ofrece corregir el cierre
      if (ca) franja('ambar', textoCierreAtrasado(ca), el('button', { type: 'button', id: 'hoyCorregirCierre', text: 'Corregir el cierre', onclick: cerrarCaja }));
      else franja('azul', 'La caja de hoy se cerró a las ' + ec.fin.hora.slice(0, 5) + '. Lo que se guarde ahora entra después del cierre.');
    }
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
const SUG_MAX = 30;
function pintarSug() {
  const q = $('caja').value, ul = $('sug'), nada = $('sugNada');
  vaciar(ul); vaciar(nada); ver(nada, false);
  if (!q.trim()) return;
  const r = N.buscar(S.arts, q, SUG_MAX);      // (28/12) eran 8: con un principio de codigo corto no salian todos y parecia que faltaba un articulo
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
// (David, 21/12) LAS MARCAS DE LO DE HOY (en todas las pantallas) Y LOS CODIGOS (solo en la supervision). De una linea: su codigo y si se vendio SIN CODIGO. La marca de la venta sin
// codigo es la del contrato (v3, 5 i): sus notas empiezan por 'proveedor: '; y tambien cuenta una prenda que sale (venta, apartado, lo que
// se lleva en un cambio) con el codigo vacio. Si la vendedora escribio el codigo de la etiqueta, se ensena como escrito.
function codigoVer(l) {
  const cod = String(l.codigo || '').trim(), sale = l.tipo === M.TIPO.VENTA || l.tipo === M.TIPO.APARTADO || l.tipo === M.TIPO.CAMBIO_LLEVA;
  return { cod, sin: sale && (/^proveedor: /.test(String(l.notas || '')) || !cod) };
}
// de un ticket: sus codigos de catalogo, sin repetir (cuatro como mucho, y cuantos mas), y si alguna linea va sin codigo
function codigosVer(t) {
  const cods = []; let sin = false;
  t.lineas.forEach(l => { const c = codigoVer(l); if (c.sin) sin = true; else if (c.cod && cods.indexOf(c.cod) < 0) cods.push(c.cod); });
  return { texto: cods.slice(0, 4).join(', ') + (cods.length > 4 ? ' +' + (cods.length - 4) : ''), sin };
}
// (SUP; David, 21/12) cuanto descuento lleva un ticket entre todas sus lineas (0 si no lleva): en la lista, a la pura vista, solo la marca
// 'DESCUENTO'; de que fue (en que pieza, de que precio y cuanto) se ve al abrir el ticket.
function descuentoVer(t) { let d = 0; t.lineas.forEach(l => { const x = Number(l.descuento) || 0; if (x > 0) d += x; }); return d; }
function queEs(t) {
  const l0 = t.lineas[0], mas = t.lineas.filter(l => l.tipo !== M.TIPO.PAGO && l.tipo !== M.TIPO.ABONO).length - 1;
  const nombre = l0.prenda || (l0.tipo === M.TIPO.ABONO ? 'Abono ' + l0.folio : l0.tipo);
  const pre = t.clase === 'VENTA' ? 'Venta: ' : (t.clase === 'CAMBIO' ? 'Cambio: ' : t.clase === 'APARTADO' ? 'Apartado: ' : t.clase === 'ABONO' ? '' :
    t.clase === 'ENTREGA' ? 'Entrega: ' : t.clase === 'DEVOLUCION (sin cambio)' ? 'Devolución: ' : t.clase === 'RETIRO DE PRENDA' ? 'Retiro: ' : 'Mover: ');
  return pre + nombre + (mas > 0 ? ' (+' + mas + ')' : '');
}
// (David, 22/12) LOS DIAS DE LA SEMANA (del lunes a hoy), para mirar el historial de un dia anterior. El lunes no hay nada que elegir.
// En la supervision salen tambien en la pestana Caja (alli la caja es la del dia que se mira); en la tienda, solo sobre la lista.
function pintarDias() {
  const h = hoy(), dv = diaVista(), dias = diasSemanaVer().concat([h]);
  ['verDias', 'cajaDias'].forEach(id => {
    const c = $(id); if (!c) return; vaciar(c);
    const si = dias.length > 1 && (SOLO_VER || (id === 'verDias' && ventaSePuede()));
    ver(c, si); if (!si) return;
    dias.forEach(d => c.appendChild(el('button', { type: 'button', class: d === dv ? 'sel' : '', 'data-dia': d, text: d === h ? 'Hoy' : fechaBonita(d), onclick: () => elegirDia(d) })));
  });
}
function elegirDia(d) {
  S.verDia = d === hoy() ? '' : d; S.verDiaMs = Date.now();
  pintarHoy();
  if (S.verDia && !diaTraidoVer(d)) traerSemana(false).catch(() => {});      // al acabar se repinta solo (repintarSemana)
}
// (David, 29/12) 'la cobró X' solo si X es una vendedora de la lista de esta tienda: una observacion que diga 'cobró: algo' no cuenta
function cobroVer(t) { return t && t.cobro && (S.meta.vendedoras || []).some(v => v[0] === t.cobro) ? t.cobro : ''; }
function pintarHoy() {
  if (!S.cfg) return;
  const dv = diaVista(), otro = dv !== hoy(), fv = filasVista();
  const r = otro ? N.resumen(fv, dv, marca(), S.cfg.dispositivo, anulGDe(dv)) : resumenHoy(), ul = $('hoyLista'); vaciar(ul);
  pintarDias();
  const tit = $('hoyTitulo'); if (tit) { tit.textContent = otro ? 'Lo del ' + fechaBonita(dv) + (SOLO_VER ? '' : ' · solo para ver') : 'Lo de hoy'; tit.classList.toggle('otro', otro); }
  // (W4.5; David 12/12) 'Lo de hoy' es el registro de actividad: los tickets y, entre ellos, las entradas y salidas de efectivo (el
  // inicio y el cierre de caja van solo en la pestana Caja). Tocar una de efectivo lleva a la Caja, donde esta con lo demas.
  // (22/12) En la supervision y en un dia anterior se ensena el dia entero (hasta 300); en la venta de hoy, lo ultimo (40).
  N.actividad(r.tickets, N.movimientosCaja(fv, dv)).slice(0, SOLO_VER || otro ? 300 : 40).forEach(x => {
    if (x.que === 'efectivo') {
      const m = x.m, fila = fv.find(f => f.id === m.id), est = fila ? fila.estado : '';
      ul.appendChild(el('li', { class: 'efe', 'data-q': m.que }, [el('button', { type: 'button', onclick: () => { if ((otro && !SOLO_VER) || sinCaja()) return; verVista('vCaja'); pintarTodo(); } }, [
        el('span', { class: 'h', text: m.hora.slice(0, 5) }), el('span', { class: 'que', text: m.que + (m.notas ? ': ' + m.notas : '') }),
        el('span', { class: 'm', text: (m.signo < 0 ? '− ' : '') + pesos(m.monto) }),
        el('span', { class: 'abajo' }, [m.vendedora + ' ',
          el('span', { class: 'marca ' + (m.deFuera ? 'fuera' : est === 'rechazada' ? 'mal' : est === 'pendiente' ? 'pend' : 'env'), text: m.deFuera ? 'de la otra tablet' : est === 'rechazada' ? 'no aceptado' : est === 'pendiente' ? 'por mandar' : 'mandado' })])])]));
      return;
    }
    const t = x.t;
    const mal = t.lineas.some(l => l.estado === 'rechazada'), provs = N.proveedoresDe(t.lineas, S.cat);
    const cv = codigosVer(t);      // (David, 21/12) las marcas SIN CODIGO y DESCUENTO van en todas las pantallas (15:35: tambien en la de venta); los codigos, solo en la supervision
    const deQuien = provs.length ? el('span', { class: 'provs' }, provs.slice(0, 3).map(chipProv).concat(provs.length > 3 ? ['+' + (provs.length - 3)] : [])) : null;
    ul.appendChild(el('li', { class: t.anulado ? 'anulado' : '' }, [el('button', { type: 'button', onclick: () => verTicket(t.ticket) }, [
      el('span', { class: 'h', text: t.hora.slice(0, 5) + ' · ' + t.etiqueta }), el('span', { class: 'que', text: queEs(t) }),
      el('span', { class: 'm', text: pesos(t.total) }),
      el('span', { class: 'pz', text: t.piezas ? t.piezas + ' pz' : '' }),      // (David, 1/1) las piezas del ticket, debajo de la hora y el ticket (vacio en un abono)
      el('span', { class: 'abajo' }, [cv.sin ? el('span', { class: 'sincod', text: 'SIN CÓDIGO' }) : null, descuentoVer(t) > 0 ? el('span', { class: 'condesc', text: 'DESCUENTO' }) : null,
        SOLO_VER && cv.texto ? el('span', { class: 'cods', text: cv.texto + ' · ' }) : null,
        (t.anulado ? (t.porGerencia ? 'ANULADO POR GERENCIA · ' : 'ANULADO · ') : '') + (t.pago ? M.verPago(t.pago) + ' · ' : '') + t.vendedora + (cobroVer(t) ? ' (la cobró ' + cobroVer(t) + ')' : '') + ' ',
        el('span', { class: 'marca ' + (t.deFuera ? 'fuera' : mal ? 'mal' : t.pendientes ? 'pend' : 'env'), text: t.deFuera ? 'de la otra tablet' : mal ? 'no aceptado' : t.pendientes ? 'por mandar' : 'mandado' }),
        deQuien])])]));
  });
  const deOtra = r.tickets.filter(t => t.deFuera).length;
  if (SOLO_VER) {
    $('hoyPie').textContent = r.tickets.length ? '' : !otro ? 'Todavía no hay ningún ticket hoy.' : diaTraidoVer(dv) ? 'Ese día no hubo ningún ticket.' : '';
    pintarVerCab(r); pintarCaja(r); return;
  }
  if (otro) {      // en la tienda, un dia anterior: solo su lista y su cuenta; la pestana Caja sigue siendo la de hoy
    pintarHoyResumen(null);      // (28/12) el resumen es solo de hoy
    pintarHoyTurno(null);      // (29/12) y lo vendido en turno tambien
    const vivos = r.tickets.filter(t => !t.anulado).length;
    $('hoyPie').textContent = !diaTraidoVer(dv) ? textoDiaSinTraer(dv) :
      (!r.tickets.length ? 'Ese día no hubo ningún ticket. ' : vivos + ' ticket(s) · venta neta ' + pesos(r.ventaNeta) + '. ') + 'Para volver a lo de hoy, toca «Hoy».';
    pintarCaja(); return;
  }
  $('hoyPie').textContent = !r.tickets.length ? 'Todavía no hay nada hoy en esta tablet.' :
    deOtra ? r.tickets.length + ' ticket(s) hoy: ' + (r.tickets.length - deOtra) + ' de esta tablet y ' + deOtra + ' de la otra' : r.tickets.length + ' ticket(s) hoy en esta tablet';
  pintarHoyResumen(r);      // (28/12) en la tienda sin caja, el resumen del dia va aqui
  pintarHoyTurno(r);      // (29/12) lo que lleva vendido cada vendedora en su turno
  pintarCaja(r);
}
function pintarCaja(r) {
  // (22/12) en la supervision, la caja del dia que se mira; en la tienda, SIEMPRE la de hoy
  const dv = SOLO_VER ? diaVista() : hoy(), otro = dv !== hoy(), fv = otro ? filasVista() : S.filas;
  const rr = r || (otro ? N.resumen(fv, dv, marca(), S.cfg.dispositivo, anulGDe(dv)) : resumenHoy()), c = rr.caja, caja = $('cajaVista'); vaciar(caja);
  const ec = otro ? N.estadoCaja(fv, null, dv) : cajaHoy(), a = otro ? N.arqueo(fv, dv, '', undefined) : arqueoHoy(''), otra = hayOtraTablet(), dt = S.meta.diaTraido;
  const tc = $('cajaTitulo'); if (tc) { tc.textContent = otro ? 'La caja del ' + fechaBonita(dv) : 'La caja'; tc.classList.toggle('otro', otro); }
  const dato = (x, y, fuerte) => caja.appendChild(el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: x }), el('span', { text: y })]));
  if (ec.abierta) dato('Inicio de caja (' + ec.inicio.hora.slice(0, 5) + (ec.inicio.aqui || SOLO_VER ? '' : ', la abrió la otra tablet') + ')', pesos(ec.inicio.monto));
  M.FORMAS_COBRO.forEach(f => { if (c.cobrado[f]) dato('Cobrado con ' + M.verPago(f).toLowerCase(), pesos(c.cobrado[f])); });
  if (c.entradas) dato('Entradas de efectivo', pesos(c.entradas));
  if (c.salidas) dato('Salidas de efectivo', pesos(c.salidas));
  dato('Venta neta del día', pesos(rr.ventaNeta), true);
  // (23/12) lo que gerencia anulo despues sale de la venta; lo cobrado por forma y la caja de ese dia NO cambian (ese dinero se conto)
  if (rr.anuladasG.n) caja.appendChild(el('div', { class: 'pie', id: 'cajaAnulG', text: 'Gerencia anuló después ' + rr.anuladasG.n + ' ticket(s) de este día (' + pesos(rr.anuladasG.neto) +
    '): la venta ya no lo cuenta; lo cobrado y la caja no cambian.' }));
  if (ec.abierta) dato('Efectivo que debe haber en la caja', pesos(a.esperado), true);
  if (ec.cerrada) {
    dato('Contado al cerrar (' + ec.fin.hora.slice(0, 5) + ')', pesos(ec.fin.monto));
    const dif = M.red2(ec.fin.monto - a.esperado);
    dato(Math.abs(dif) < 0.01 ? 'Cuadra' : dif < 0 ? 'Faltan' : 'Sobran', Math.abs(dif) < 0.01 ? '✓' : pesos(Math.abs(dif)), true);
    let ca = null;      // (30/12, CP) lo que se movio en efectivo despues de contar la caja (si la cuenta fallara, sin aviso)
    try { ca = N.cierreAtrasado(fv, otro ? null : vivoHoy(), dv); } catch (e) { ca = null; }
    if (ca) caja.appendChild(el('div', { class: 'franja ambar', id: 'cajaTrasCierre' }, [el('span', { text: textoCierreAtrasado(ca) + (SOLO_VER ? '' : ' Corrige el cierre.') })]));
  }
  caja.appendChild(el('div', { class: 'pie', id: 'cajaPie', text: SOLO_VER ? (otro ? (!diaTraidoVer(dv) ? '' : ec.abierta ? '' : 'Ese día no se abrió la caja. ') + textoTraidoDia(dv) : (ec.abierta ? '' : 'La caja de hoy no se ha abierto. ') + textoAlDia()) : !otra ? 'Lo de esta tablet.' :
    (dt && dt.dia === hoy() ? 'Con lo de la otra tablet hasta las ' + String(dt.hora || '').slice(11, 16) + (dt.truncada ? ' (hay más de 400 filas hoy: puede faltar algo)' : '') + '.' :
      'Hay otra tablet con filas de hoy: aquí todavía no está lo suyo.') }));
  const movs = N.movimientosCaja(fv, dv);      // (W3.6) el inicio, las entradas y salidas de efectivo y el cierre, en su orden
  if (movs.length) {
    caja.appendChild(el('div', { class: 'pie', style: 'margin-top:10px', text: 'Movimientos de la caja' }));
    caja.appendChild(el('ul', { class: 'elegir', id: 'cajaMovs' }, movs.map(x => el('li', { 'data-q': x.que }, [el('div', { class: 'dato2' }, [
      el('span', { text: x.hora.slice(0, 5) + ' · ' + x.que + (x.notas ? ': ' + x.notas : '') + ' · ' + x.vendedora + (x.deFuera && !SOLO_VER ? ' (la otra tablet)' : '') }),
      el('span', { text: (x.signo < 0 ? '− ' : '') + pesos(x.monto) })])]))));
  }
  const bot = el('div', { class: 'acciones', id: 'cajaBotones' });
  if (SOLO_VER) { bot.appendChild(el('button', { type: 'button', id: 'btnVerActualizarCaja', text: 'Actualizar', onclick: () => actualizarVer(true) })); caja.appendChild(bot); return; }
  if (!ec.abierta) bot.appendChild(el('button', { type: 'button', class: 'primario', id: 'btnAbrirCaja', text: 'Abrir la caja', onclick: abrirCaja }));
  else bot.appendChild(el('button', { type: 'button', id: 'btnCerrarCaja', text: ec.cerrada ? 'Corregir el cierre' : 'Cerrar la caja', onclick: cerrarCaja }));
  bot.appendChild(el('button', { type: 'button', id: 'btnEfectivo', text: 'Entrada o salida de efectivo', onclick: fEfectivo }));      // (W4.5; David 12/12) estaba en MAS
  if (otra) bot.appendChild(el('button', { type: 'button', id: 'btnTraerDia', text: 'Traer lo de la otra tablet', onclick: async () => {
    if (!enRed()) { aviso('Sin red: no se puede traer ahora'); return; }
    const ok = await traerDia(); aviso(ok ? 'Traído lo de la otra tablet' : 'No se pudo traer ahora'); pintarTodo();
  } }));
  caja.appendChild(bot);
}

// (28/12) EL RESUMEN DE HOY de la tienda sin caja: lo cobrado con cada forma (efectivo y tarjeta SIEMPRE, aunque vayan en cero; las demas,
// si las hay) y la venta neta del dia con sus tickets. Son las mismas cuentas que ensenaba su pestana Caja. Con otra tablet en la
// tienda, dice hasta donde llega lo suyo y deja traerlo. Solo de hoy: mirando un dia anterior no sale.
function pintarHoyResumen(r) {
  const c = $('hoyResumen'); if (!c) return;
  vaciar(c);
  const se = sinCaja() && !SOLO_INV && !viendoOtroDia() && !!r;
  ver(c, se); if (!se) return;
  const co = r.caja.cobrado, vivos = r.tickets.filter(t => !t.anulado).length, otra = hayOtraTablet(), dt = S.meta.diaTraido;
  const dato = (x, y, fuerte, id) => c.appendChild(el('div', { class: 'dato2' + (fuerte ? ' fuerte' : ''), id: id || null }, [el('span', { text: x }), el('span', { text: y })]));
  c.appendChild(el('div', { class: 'pie', id: 'hoyResTit', text: 'Resumen de hoy' }));
  M.FORMAS_COBRO.forEach(f => { if (co[f] || f === 'Efectivo' || f === 'Tarjeta') dato('Cobrado con ' + M.verPago(f).toLowerCase(), pesos(co[f] || 0)); });
  dato('Venta neta del día (' + vivos + (vivos === 1 ? ' ticket' : ' tickets') + ')', pesos(r.ventaNeta), true, 'hoyResVenta');
  if (r.anuladasG.n) c.appendChild(el('div', { class: 'pie', id: 'hoyResAnulG', text: 'Gerencia anuló después ' + r.anuladasG.n + ' ticket(s) de este día (' + pesos(r.anuladasG.neto) + '): la venta ya no lo cuenta; lo cobrado no cambia.' }));
  if (otra) c.appendChild(el('div', { class: 'al' }, [
    el('span', { class: 'pie', id: 'hoyResOtra', text: dt && dt.dia === hoy() ? 'Con lo de la otra tablet hasta las ' + String(dt.hora || '').slice(11, 16) + (dt.truncada ? ' (hay más de 400 filas hoy: puede faltar algo)' : '') + '.' : 'Hay otra tablet con filas de hoy: aquí todavía no está lo suyo.' }),
    el('button', { type: 'button', id: 'btnTraerDiaHoy', text: 'Traer lo de la otra tablet', onclick: async () => {
      if (!enRed()) { aviso('Sin red: no se puede traer ahora'); return; }
      const ok = await traerDia(); aviso(ok ? 'Traído lo de la otra tablet' : 'No se pudo traer ahora'); pintarTodo();
    } })]));
}

// (David, 29/12 21:13) EN HOY, LO QUE LLEVAN VENDIDO EN TURNO: cada vendedora que hoy marco su entrada (o que ya tiene ventas hoy), con como va
// su turno, sus tickets y lo que lleva; primero la elegida en la tablet y luego las que siguen dentro. Una venta que se le respeto cuenta
// para ella. Con mas de una, el total del dia (la tienda sin caja ya lo trae en su resumen). Es lo que esta tablet sabe: lo suyo y lo
// traido de la otra. Solo en la venta de hoy: ni en la supervision, ni en inventario, ni mirando otro dia.
// (29/12 noche) La tarjeta es informacion DE MAS: si algo en ella fallara, se esconde y lo demas de la pantalla (los tickets, la caja,
// cobrar) sigue como si no existiera. Nunca puede tumbar la venta.
function pintarHoyTurno(r) {
  try { hoyTurnoArmar(r); }
  catch (e) { const c = $('hoyTurno'); if (c) { try { vaciar(c); } catch (e2) {} ver(c, false); } }
}
function hoyTurnoArmar(r) {
  const c = $('hoyTurno'); if (!c) return;
  vaciar(c);
  if (!r || SOLO_VER || SOLO_INV || !ventaSePuede() || viendoOtroDia()) { ver(c, false); return; }
  const pv = porVendedoraVer(r), filas = [], visto = Object.create(null), yo = S.vendedora ? S.vendedora.nombre : '', st = sinTurno();
  const pon = n => {
    if (!n || visto[n]) return; visto[n] = true;
    const x = pv.find(y => y.n === n) || { tickets: 0, neto: 0 }, e = st ? null : turnoDe(n), hoyNo = !e || e.deOtroDia || e.cerradoSolo;
    filas.push({ n, tickets: x.tickets, neto: x.neto, turno: st ? '' : hoyNo ? 'sin entrada hoy' : textoTurno(e), dentro: !!e && !hoyNo && (e.estado === 'dentro' || e.estado === 'pausa') });
  };
  if (!st) turnosVer().forEach(x => { if (!x.e.deOtroDia && !x.e.cerradoSolo) pon(x.n); });
  pv.forEach(x => pon(x.n));
  const otra = hayOtraTablet() && !sinCaja(), dt = S.meta.diaTraido;      // (en la tienda sin caja lo de la otra tablet ya lo dice su resumen)
  if (!filas.length && !otra) { ver(c, false); return; }
  filas.sort((a, b) => (b.n === yo) - (a.n === yo) || b.dentro - a.dentro || b.neto - a.neto || (a.n < b.n ? -1 : 1));
  const fila = (x, cls) => el('div', { class: 'fila' + (cls ? ' ' + cls : '') }, [
    el('span', { class: 'tquien' }, [el('b', { text: x.n }), x.turno ? el('span', { class: 'pie', text: ' · ' + x.turno }) : null]),
    el('span', { class: 'pie', text: x.tickets + (x.tickets === 1 ? ' ticket' : ' tickets') }), el('span', { class: 'm', text: pesos(x.neto) })]);
  const nodos = [el('div', { class: 'pie', id: 'hoyTurnoTit', text: st ? 'Vendido hoy por vendedora' : 'Vendido hoy en turno' })].concat(filas.map(x => fila(x, x.n === yo ? 'yo' : '')));
  if (filas.length > 1 && !sinCaja()) nodos.push(fila({ n: 'Total del día', tickets: filas.reduce((s, x) => s + x.tickets, 0), neto: Math.round(filas.reduce((s, x) => s + x.neto, 0) * 100) / 100, turno: '' }, 'suma'));
  c.appendChild(el('div', { class: 'porvend' }, nodos));
  // con otra tablet vendiendo hoy, esta cuenta solo vale con lo suyo traido: lo dice y deja el boton (el mismo de la pestana Caja)
  if (otra) c.appendChild(el('div', { class: 'al' }, [
    el('span', { class: 'pie', id: 'hoyTurnoOtra', text: dt && dt.dia === hoy() ? 'Con lo de la otra tablet hasta las ' + String(dt.hora || '').slice(11, 16) + (dt.truncada ? ' (hay más de 400 filas hoy: puede faltar algo)' : '') + '.' : 'Hay otra tablet con filas de hoy: aquí todavía no está lo suyo.' }),
    el('button', { type: 'button', id: 'btnTraerDiaTurno', text: 'Traer lo de la otra tablet', onclick: async () => {
      if (!enRed()) { aviso('Sin red: no se puede traer ahora'); return; }
      const ok = await traerDia(); aviso(ok ? 'Traído lo de la otra tablet' : 'No se pudo traer ahora'); pintarTodo();
    } })]));
  ver(c, true);
}

function pintarTodo() { S.diaPintado = hoy(); pintarCabecera(); pintarFranjas(); pintarTicket(); pintarHoy(); if (vistaAbierta('vMetas')) pintarMetas(); if (vistaAbierta('vRes')) rvPintar(); }

// ------------------------------------------------------------------------------------------- (SUP) la supervision
// Entrar: lo de hoy, sin elegir vendedora; y se trae el dia.
function entrarAVer() { document.body.classList.add('soloVer'); verVista('vHoy'); pintarTodo(); actualizarVer(false, true); }
// (SUP, 24/12) AL ARRANCAR: si el telefono se quedo mirando otra tienda, se abre SU memoria y se le pone lo del aparato (lo mismo que
// tiene la de siempre: su codigo, su secreto, su marca y lo que la lista dice de el), con la tienda mirada. Si algo no cuadra, se
// queda en la de siempre y se olvida lo guardado.
async function elegirMemoriaVer() {
  const t = verGuardada();
  if (!t) return;
  let bien = false;
  try {
    const m = await DB.metaTodo(), cfg = m.cfg, suf = N.sufijoTienda(t);
    if (cfg && cfg.tienda && !cfg.propia && cfg.tienda !== t && suf && suf !== N.sufijoTienda(cfg.tienda) && DB.usar(suf)) {
      const ya = await DB.metaTodo();
      const copia = { cfg: Object.assign({}, cfg, { tienda: t, propia: cfg.tienda }), secreto: m.secreto, marca: m.marca, lista: m.lista, sinClaves: m.sinClaves, mundoMalo: m.mundoMalo };
      if (!Array.isArray(ya.verTiendas)) copia.verTiendas = m.verTiendas;      // la lista de esta memoria, si ya la tiene, es mas nueva
      delete copia.cfg.vendedora;
      await DB.metaSet(copia);
      bien = true;
    }
  } catch (e) { bien = false; }
  if (!bien) { DB.usar(''); verGuardar(''); }
}
// volver a la tienda del aparato: se olvida la que se miraba y se recarga (abre la memoria de siempre). conAviso: lo dice al volver
function volverAPropia(conAviso) {
  if (S.volviendo || !S.cfg) return;
  if (!verGuardar('')) { aviso('No se pudo volver a ' + tiendaPropia() + ': cierra y abre la página.', 8000); return; }
  S.volviendo = true;
  if (conAviso) { try { sessionStorage.setItem('verAviso', 'Este aparato ya no puede ver ' + S.cfg.tienda + ': vuelves a ' + tiendaPropia() + '.'); } catch (e) {} }
  location.reload();
}
// cambiar la tienda que se mira. Antes se le pregunta al servidor por el dia de esa tienda: si no deja o no contesta, no se cambia nada
async function cambiarTienda(t) {
  if (!SOLO_VER || !S.cfg || S.cambiando || S.volviendo) return;
  const actual = S.cfg.tienda;
  if (t === actual) { cerrarHoja(); return; }
  if (tiendasVer().indexOf(t) < 0) return;
  if (t === tiendaPropia()) { cerrarHoja(); volverAPropia(false); return; }      // a la suya se vuelve tambien sin red
  if (!enRed()) { enHoja('Sin red no se puede cambiar de tienda. Sigues en ' + actual + '.'); return; }
  S.cambiando = true;
  document.querySelectorAll('#verTiendas button').forEach(b => { b.disabled = true; if (b.getAttribute('data-tienda') === t) b.textContent = 'Cambiando a ' + t + '…'; });
  let r = null;
  try { r = await llamar('dia', { tienda: t, dia: hoy() }, 20000); } catch (e) { r = null; }
  S.cambiando = false;
  const sigue = que => { if (vistaAbierta('velo') && $('verTiendas')) { abrirTiendas(); enHoja(que + ' Sigues en ' + actual + '.'); } else aviso(que + ' Sigues en ' + actual + '.', 6000); };
  if (!r) { sigue('El servidor no contestó.'); return; }
  if (r.ok !== true || !Array.isArray(r.filas)) { sigue(r.error === 'tienda' ? 'Este aparato no tiene permiso para ver ' + t + '.' : 'El servidor no dejó ver ' + t + ' (' + String(r.error || 'sin motivo').slice(0, 40) + ').'); return; }
  if (!verGuardar(t)) { sigue('Este navegador no deja recordar la tienda: no se puede cambiar.'); return; }
  S.volviendo = true;
  location.reload();
}
function abrirTiendas() {
  if (!SOLO_VER || !S.cfg || S.volviendo) return;
  const ts = tiendasVer();
  if (ts.length < 2) return;
  const propia = tiendaPropia();
  hoja('Ver otra tienda', [
    el('p', { class: 'pie', id: 'verTiendasTxt', text: 'Estás viendo ' + S.cfg.tienda + '. Elige la tienda que quieres ver: aquí solo se mira, no se vende ni se cambia nada.' }),
    el('div', { class: 'menu', id: 'verTiendas' }, ts.map(t => el('button', { type: 'button', 'data-tienda': t, class: t === S.cfg.tienda ? 'sel' : '', onclick: () => cambiarTienda(t) },
      [el('span', { text: t }), el('small', { text: (t === S.cfg.tienda ? 'la que estás viendo' : '') + (t === propia ? (t === S.cfg.tienda ? ' · ' : '') + 'la de este aparato' : '') })])))]);
}
// hasta cuando esta al dia lo que se ve: la ultima vez que el servidor contesto a 'bajar' (dice cuantas filas lleva el dia; si faltaba alguna, se trajo)
function textoAlDia() {
  const ms = S.meta.bajadoMs || 0, dt = S.meta.diaTraido;
  if (!ms) return 'Todavía no se ha podido preguntar al servidor.';
  const f = N.fechaMx(ms);
  return 'Al día hasta las ' + f.hora.slice(0, 5) + (f.dia !== hoy() ? ' del ' + fechaBonita(f.dia) : '') + (dt && dt.dia === hoy() && dt.truncada ? ' (hay más de 400 filas hoy: puede faltar algo)' : '') + '.';
}
// Poner al dia: 'bajar' (si al aparato le faltan filas de hoy, trasBajar las trae con 'dia'); con el boton o al entrar, el dia se trae siempre.
async function actualizarVer(aMano, traer) {
  if (!S.cfg || S.actualizando) return;
  renovarPantallaCada(aMano ? 5000 : 60000);      // (21/12) «Actualizar» trae tambien la pantalla nueva, si la hay (se recarga sola)
  if (!enRed()) { if (aMano) aviso('Sin red: se ve lo último que se trajo'); pintarTodo(); return; }
  S.actualizando = true; pintarCabecera();
  const antes = S.meta.bajadoMs || 0, n0 = S.filas.length, t0 = Date.now();
  try {
    await bajar(false);
    // con el boton o al entrar el dia se trae siempre, salvo que 'bajar' ya lo acabe de traer (le faltaban filas)
    if ((aMano || traer) && !S.permiso && !S.mundoMalo && !(S.parado && S.error) && !(((S.meta.diaTraido || {}).ms || 0) >= t0)) await traerDia();
  } catch (e) {}
  finally {
    S.actualizando = false; pintarTodo();
    if (aMano) aviso((S.meta.bajadoMs || 0) > antes ? (S.filas.length > n0 ? 'Actualizado: ' + (S.filas.length - n0) + ' fila(s) nuevas' : 'Ya estaba al día') : 'No se pudo actualizar ahora');
    if (vistaAbierta('vRes')) rvPedir(!!aMano);      // (1/1) el Resumen se pone al dia con la supervision (cada cinco minutos, al volver y con «Actualizar»)
    traerSemana(aMano && viendoOtroDia() ? diaVista() : false).catch(() => {}).then(() => traerSemanaAnt(false)).catch(() => {});      // (22/12) los dias anteriores de la semana, por detras (al acabar se repinta solo); (27/12) y la pasada, si la esta mirando
  }
}
// quien esta en la tienda: de las marcas de turno que el telefono ha traido (las de hoy, y un turno que quedo abierto de otro dia)
function turnosVer() {
  const nombres = []; S.filas.forEach(f => { if (f.clase === 'TURNO' && f.vendedora && nombres.indexOf(f.vendedora) < 0) nombres.push(f.vendedora); });
  // (22/12) el turno de AYER que se cerro solo sale (solo al dia siguiente) en el renglon de turnos de la supervision; nunca en la cabecera
  return nombres.map(n => ({ n, e: turnoDe(n) })).filter(x => x.e.estado !== 'fuera' || (x.e.hora && x.e.dia === hoy()) || (x.e.cerradoSolo && x.e.dia === diaMenos(hoy(), 1)));
}
// (David, 21/12) en la cabecera, al lado de la tienda: LA VENDEDORA QUE ESTA EN TURNO AHORA (si son dos, las dos; en pausa, lo dice). Si ya
// no hay nadie, la ultima que salio hoy y a que hora. Si el telefono todavia no sabe como va el dia (no ha podido preguntar hoy), nada.
function textoVendVer() {
  if (sinTurno()) return '';      // (24/12) en una tienda sin turno no hay nadie 'en turno': quien vendio sale en lo vendido por vendedora
  const ts = turnosVer().filter(x => !x.e.deOtroDia && !x.e.cerradoSolo), dentro = ts.filter(x => x.e.estado !== 'fuera');      // (David, 22/12) un turno que quedo abierto OTRO dia no es estar en turno hoy
  if (dentro.length) return dentro.map(x => x.n + (x.e.estado === 'pausa' ? ' (en pausa)' : '')).join(' y ');
  if (ts.length) { const u = ts.slice().sort((a, b) => (a.e.hora < b.e.hora ? -1 : a.e.hora > b.e.hora ? 1 : 0)).pop(); return u.n + ' · salió ' + u.e.hora.slice(0, 5); }
  const ms = S.meta.bajadoMs || 0, alDia = !!ms && N.fechaMx(ms).dia === hoy() && !N.otrosDeHoy(vivoHoy(), S.filas, S.cfg.dispositivo, marca()).faltan;
  return alDia ? 'Sin vendedora en turno' : '';
}
// (David, 21/12 22:11) LO VENDIDO HOY POR CADA VENDEDORA, para el resumen de la supervision: sus tickets sin anular y su neto, con la
// misma cuenta que la 'venta neta del dia' (M.netos de cada ticket): la suma de todas es esa venta neta. De mayor a menor.
function porVendedoraVer(r) {
  const por = Object.create(null), orden = [];
  r.tickets.forEach(t => {
    if (t.anulado) return;
    const v = String(t.vendedora || '').trim() || 'Sin nombre';
    if (!por[v]) { por[v] = { n: v, tickets: 0, neto: 0 }; orden.push(por[v]); }
    por[v].tickets++; M.netos(t.lineas).forEach(u => { por[v].neto += u; });
  });
  orden.forEach(x => { x.neto = Math.round(x.neto * 100) / 100; });
  return orden.sort((a, b) => b.neto - a.neto || (a.n < b.n ? -1 : 1));
}
// (David, 22/12) LA SEMANA DE CADA VENDEDORA (del lunes a hoy) CONTRA SU META. Los dias anteriores de la semana se piden al servidor
// con 'dia' (uno por cada dia; se repiten como mucho cada hora, o al minuto si se pide a mano); lo de hoy es lo que el aparato ya tiene.
// Nada se guarda. En la supervision se piden al ponerse al dia; en la tienda, SOLO al abrir Metas o al elegir un dia anterior.
// forzar: true = todos los dias otra vez; un dia = ese dia otra vez; false = solo los que falten o tengan mas de una hora.
function diasSemanaVer() { const out = []; for (let d = lunesDe(hoy()); d < hoy(); d = diaMenos(d, -1)) out.push(d); return out; }
async function traerSemana(forzar) {
  if (!S.cfg || !enRed() || S.sinDia || S.permiso || S.mundoMalo || (S.parado && S.error)) return false;
  const l = lunesDe(hoy());
  if (!S.semana || S.semana.lunes !== l) S.semana = { lunes: l, dias: Object.create(null), trayendo: false };
  if (S.semana.trayendo) return false;
  // (23/12) EN LA TIENDA, lo de HOY que gerencia haya anulado desde la MATRIZ solo llega con 'dia', y la tablet no lo pide si no le faltan
  // filas: se pide aqui (al abrir Metas o elegir un dia), como mucho cada hora, o al minuto si se pide a mano. La supervision ya lo trae siempre.
  if (!SOLO_VER && !SOLO_INV) {
    const dt = S.meta.diaTraido, hace = dt && dt.dia === hoy() ? Date.now() - (dt.ms || 0) : Infinity;
    if (hace >= (forzar === true ? 60000 : SEMANA_REFRESCO_MS)) { try { if (await traerDia()) pintarTodo(); } catch (e) {} }
  }
  const piden = diasSemanaVer().filter(d => { const t = S.semana.dias[d]; return !t || Date.now() - t.ms >= (forzar === true || forzar === d ? 60000 : SEMANA_REFRESCO_MS); });
  if (!piden.length) return false;
  const sem = S.semana; sem.trayendo = true; repintarSemana(); let algo = false;
  try {
    for (const d of piden) {
      let r = null;
      try { r = await llamar('dia', { dia: d }, 20000); } catch (e) { r = null; }
      await alResponder(r);
      if (!r || !r.ok || !Array.isArray(r.filas) || r.dia !== d || S.semana !== sem) break;      // se reintenta en la siguiente puesta al dia
      sem.dias[d] = { filas: N.unirDia([], r, S.cfg.dispositivo), ms: Date.now(), truncada: !!r.truncada, anuladas: N.anuladasDe(r), horasG: N.horasGDe(r) };      // (23/12); (HG, 25/12)
      algo = true;
    }
  } catch (e) {}
  finally { sem.trayendo = false; repintarSemana(); }
  return algo;
}
// (David, 27/12) LOS SIETE DIAS DE LA SEMANA PASADA, con 'dia' (el servidor da cualquier dia del mes en curso y del anterior). Solo se
// piden si alguien los va a ver (quierePasada): al abrir Metas, con «Actualizar» o al elegir 'Semana pasada' en la supervision. Nada se
// guarda. Como esa semana ya esta cerrada, un dia traido vale seis horas (un minuto si se fuerza). Si un dia falla se deja ahi: se
// reintenta la proxima vez que se pida, NUNCA solo (pintar no pide).
async function traerSemanaAnt(forzar) {
  if (!S.cfg || !enRed() || S.sinDia || S.permiso || S.mundoMalo || (S.parado && S.error) || !quierePasada()) return false;
  const l = lunesAnt();
  if (!S.semanaAnt || S.semanaAnt.lunes !== l) S.semanaAnt = { lunes: l, dias: Object.create(null), trayendo: false };
  if (S.semanaAnt.trayendo) return false;
  const piden = diasSemanaAnt().filter(d => { const t = S.semanaAnt.dias[d]; return !t || Date.now() - t.ms >= (forzar === true ? 60000 : SEMANA_ANT_REFRESCO_MS); });
  if (!piden.length) return false;
  const sem = S.semanaAnt; sem.trayendo = true; repintarSemana(); let algo = false;
  try {
    for (const d of piden) {
      let r = null;
      try { r = await llamar('dia', { dia: d }, 20000); } catch (e) { r = null; }
      await alResponder(r);
      if (!r || !r.ok || !Array.isArray(r.filas) || r.dia !== d || S.semanaAnt !== sem) break;
      sem.dias[d] = { filas: N.unirDia([], r, S.cfg.dispositivo), ms: Date.now(), truncada: !!r.truncada, anuladas: N.anuladasDe(r), horasG: N.horasGDe(r) };
      algo = true;
    }
  } catch (e) {}
  finally { sem.trayendo = false; repintarSemana(); }
  return algo;
}
// lo que hay que volver a pintar cuando llegan (o se empiezan a pedir) los dias de la semana: Metas, si esta abierta, y la lista, si mira otro dia
function repintarSemana() {
  if (!S.cfg) return;
  if (vistaAbierta('vMetas')) pintarMetas();
  if (viendoOtroDia() && (vistaAbierta('vHoy') || vistaAbierta('vCaja'))) pintarHoy();
}
// los minutos trabajados de las marcas de turno de UN dia (en su orden): de cada entrada o regreso a la pausa o la salida que le sigue.
// Si el dia acaba sin salida: con 'ahora' (hoy) cuenta hasta ahora; sin el (un dia pasado) ese tramo no se cuenta y se dice que quedo abierto.
function minutosTurno(marcas, ahora) {
  const seg = h => { const q = String(h || '').split(':'); return (+q[0] || 0) * 3600 + (+q[1] || 0) * 60 + (+q[2] || 0); };
  let desde = null, t = 0;
  marcas.forEach(m => {
    if (m.tipo === 'ENTRADA' || m.tipo === 'REGRESO') { if (desde === null) desde = seg(m.hora); }
    else if (desde !== null) { t += Math.max(0, seg(m.hora) - desde); desde = null; }
  });
  const abierto = desde !== null;
  if (abierto && ahora) t += Math.max(0, seg(ahora) - desde);
  return { min: Math.floor(t / 60), abierto };
}
function horasMin(min) { return Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0') + ' min'; }
// la semana por vendedora: tickets sin anular, neto (el de hoy, aparte), minutos marcados, si esta en turno y los dias sin salida
// (David, 27/12) pasada: la semana ANTERIOR entera (sus siete dias traidos con traerSemanaAnt); no lleva nada de hoy ni nadie 'en turno'
function semanaVer(rHoy, pasada) {
  const h = hoy(), l = pasada ? lunesAnt() : lunesDe(h), por = Object.create(null), orden = [], faltan = [];
  let truncada = false;
  const de = v => { const n = N.nombreLlano(String(v || '')) || 'Sin nombre'; if (!por[n]) { por[n] = { n, tickets: 0, neto: 0, hoy: 0, min: 0, enTurno: false, sinSalida: [], tks: [], nomina: 0, ajustados: 0, solas: 0 }; orden.push(por[n]); } return por[n]; };
  const suma = (r, esHoy) => r.tickets.forEach(t => {
    if (t.anulado) return;
    const x = de(t.vendedora); x.tickets++;
    let tn = 0;
    M.netos(t.lineas).forEach(u => { x.neto += u; tn += u; if (esHoy) x.hoy += u; });
    x.tks.push(Math.round(tn * 100) / 100);      // (22/12 17:34) el neto de cada ticket: los que pasan del umbral son PLUS
  });
  // (HG, 25/12) hg: las horas que paga la nomina ese dia (N.horasGDe), o null si el servidor no lo dice. De quien tenga linea ese dia
  // MANDA la nomina (sus marcas redondeadas, el ajuste de gerencia o el cierre del sistema) y ya no se dice que le falta la salida;
  // de quien no, sus marcas de la tablet, como siempre. Quien solo tiene linea (un ajuste sin marcas) tambien sale.
  // El nombre se compara LLANO (N.nombreLlano): con dos espacios o escrito de dos maneras es la misma persona, y su linea cuenta UNA vez.
  const horas = (filas, dia, hg) => {
    const ns = []; filas.forEach(f => { if (f.clase === 'TURNO' && f.dia === dia && f.vendedora && ns.indexOf(f.vendedora) < 0) ns.push(f.vendedora); });
    const hecho = Object.create(null);
    (hg || []).forEach(g => { if (!ns.some(n => N.nombreLlano(String(n)) === g.n)) ns.push(g.n); });
    ns.forEach(n => {
      const m = minutosTurno(N.marcasDeTurno(filas, n, dia), dia === h ? N.fechaMx(Date.now()).hora : ''), x = de(n), ll = N.nombreLlano(String(n));
      const g = (hg || []).find(y => y.n === ll) || null;
      if (m.abierto && dia === h) x.enTurno = true;
      if (g) { if (hecho[ll]) return; hecho[ll] = true; x.min += g.min; x.nomina++; if (g.origen === 'ajustada') x.ajustados++; else if (g.origen === 'sola') x.solas++; return; }
      x.min += m.min; if (m.abierto && dia !== h) x.sinSalida.push(dia);
    });
  };
  (pasada ? diasSemanaAnt() : diasSemanaVer()).forEach(d => {
    const t = pasada ? diaTraidoAnt(d) : diaTraidoVer(d);
    if (!t) { faltan.push(d); return; }
    if (t.truncada) truncada = true;
    suma(N.resumen(t.filas, d, '', '', t.anuladas), false); horas(t.filas, d, t.horasG || null);
  });
  const dtH = S.meta.diaTraido;
  if (!pasada) { suma(rHoy, true); horas(S.filas, h, dtH && dtH.dia === h && Array.isArray(dtH.horasG) ? dtH.horasG : null); }
  orden.forEach(x => { x.neto = Math.round(x.neto * 100) / 100; x.hoy = Math.round(x.hoy * 100) / 100; });
  // (28/12; David 27/12 14:29) LO QUE SACO DE LA CAJA CON SU BOTON. El adelanto cuenta en la semana en que se toma; el 'Pago de sueldo'
  // es el de la semana ANTERIOR: lo retirado ESTA semana se le resta a la pasada. Solo a quien tiene fila en esa semana.
  const cajaEsta = [], cajaAnt = []; let cajaFaltan = 0;
  diasSemanaVer().forEach(d => { const t = diaTraidoVer(d); if (t) t.filas.forEach(f => cajaEsta.push(f)); else cajaFaltan++; });
  S.filas.forEach(f => { if (f.dia === h) cajaEsta.push(f); });
  if (pasada) diasSemanaAnt().forEach(d => { const t = diaTraidoAnt(d); if (t) t.filas.forEach(f => cajaAnt.push(f)); });
  const sEsta = N.sueldosDeCaja(cajaEsta), sSuya = pasada ? N.sueldosDeCaja(cajaAnt) : sEsta;
  orden.forEach(x => { x.adelantos = (sSuya[x.n] || {}).adelantos || 0; x.retirado = pasada ? ((sEsta[x.n] || {}).pagos || 0) : 0; });
  return { lunes: l, domingo: diaMenos(l, -6), filas: orden.sort((a, b) => b.neto - a.neto || (a.n < b.n ? -1 : 1)), faltan, truncada, cajaFaltan: pasada ? cajaFaltan : 0 };
}
// lo que dice de la meta: cuanto le falta para la siguiente y, si ya paso alguna, cual (lo que lleva lo dice la barra)
function textoMetaVer(neto, metas, pasada) {
  if (!metas.length) return '';
  const hechas = metas.filter(m => neto >= m.meta), sig = metas.find(m => neto < m.meta), u = hechas[hechas.length - 1];
  if (!sig) return 'Meta alcanzada: ' + pesos(u.meta) + ' (' + u.pct + ' %)';
  const falta = (pasada ? 'altaron ' : 'altan ') + pesos(sig.meta - neto) + ' para ' + pesos(sig.meta) + ' (' + sig.pct + ' %)';      // (27/12) la semana cerrada, en pasado
  return u ? (pasada ? 'Pasó ' : 'Ya pasó ') + pesos(u.meta) + ' (' + u.pct + ' %) · f' + falta : 'F' + falta;      // sin otro porcentaje: se confundiria con el de la comision
}
// (David, 22/12 09:44) LA PESTANA METAS, en la supervision y en la tienda: la semana de cada vendedora (del lunes a hoy) contra la meta de
// su tienda: lo vendido, lo que le falta, lo de hoy y las horas marcadas. Se ven todas ('que si lo puedan ver el de todas, no pasa
// nada'). (David, 22/12 17:34: 'como va su 5%, como va su salario base') Ensena tambien, APROXIMADOS, el sueldo por las horas marcadas y la
// comision que lleva (N.pagoAprox, la cuenta de la nomina). Lo que se PAGA lo calcula el sistema (las horas que se pagan llevan sus reglas y
// los ajustes de gerencia): cuando el sistema publique la semana, esto ensenara lo suyo y dejara de calcular.
// (27/12) lo que se pinta de UNA vendedora en Metas: su fila y, debajo, su avance. o: { metas, tope, ct, colec, colecHecha, pasada }.
// pasada: una semana ya cerrada (sin 'Vendido hoy' y con la meta dicha en pasado). (David, 27/12 21:43: 'que sume la comision mas el
// salario base') y, al final, el TOTAL aproximado. La tienda que comisiona por ticket no lleva salario base: su total es su comision.
function filaMetas(x, o) {
  const out = [el('div', { class: 'fila' }, [el('b', { text: x.n }), el('span', { class: 'pie', text: x.tickets + (x.tickets === 1 ? ' ticket' : ' tickets') }), el('span', { class: 'm', text: pesos(x.neto) })])];
  const det = [];
  // (28/12; David 27/12 14:29) lo que saco de la caja con su boton, debajo del total. En la semana en curso, sus adelantos; en una semana
  // cerrada, ademas el sueldo que ya retiro (el 'Pago de sueldo' de ESTA semana es el de la pasada) y lo que queda. o.verCaja: true (se
  // ensena en todas las filas: la supervision) o el nombre llano de la unica que lo ve (la elegida en la tablet).
  const lineasCaja = total => {
    if (!(o.verCaja === true || (o.verCaja && o.verCaja === x.n))) return;
    const ad = x.adelantos || 0, re = o.pasada ? (x.retirado || 0) : 0;
    if (ad > 0) det.push(el('span', { class: 'pie adelantos', text: 'Adelantos de ' + (o.pasada ? 'esa' : 'esta') + ' semana: ' + pesos(ad) }));
    if (re > 0) det.push(el('span', { class: 'pie retirado', text: 'Sueldo retirado esta semana: ' + pesos(re) + (o.cajaFaltan ? ' (puede faltar algo: hay días de esta semana sin traer)' : '') }));
    if (o.pasada && (ad > 0 || re > 0)) {
      const d = Math.round((total - ad - re) * 100) / 100;
      det.push(el('span', { class: 'pie porcobrar', text: d >= 0 ? 'Por cobrar (aprox.): ' + pesos(d) : 'Retirado de más (aprox.): ' + pesos(-d) }));
    }
  };
  if (o.tope) {
    const lleno = el('i'); lleno.style.width = Math.max(0, Math.min(100, 100 * x.neto / o.tope)) + '%';
    det.push(el('div', { class: 'barra2' }, [lleno])); det.push(el('span', { class: 'pie meta', text: textoMetaVer(x.neto, o.metas, o.pasada) }));
  }
  // (David, 22/12 11:04: 'no entiendo a que corresponde ese numero de hoy') dos renglones, cada uno con su nombre entero
  if (!o.pasada) det.push(el('span', { class: 'pie hoy', text: 'Vendido hoy: ' + pesos(x.hoy) }));
  if (o.ct) {      // (24/12) por ticket: cuantos comisionan, cuanto suman y lo que dan. Sin horas ni salario base
    const cm = N.comisionTickets(x.tks, o.ct);
    det.push(el('span', { class: 'pie plus', text: 'Tickets de ' + pesos(o.ct.desde) + ' o más: ' + cm.n + (cm.n ? ' (' + pesos(cm.venta) + ')' : '') }));
    det.push(el('span', { class: 'pie comision', text: 'Comisión (aprox.): ' + pesos(cm.comision) + (cm.n ? ' (' + o.ct.pct + '\u00a0% de ' + (cm.n === 1 ? 'ese ticket' : 'esos tickets') + ')' : '') }));
    lineasCaja(cm.comision);      // (28/12) sin salario base: lo que le toca es su comision
    out.push(el('div', { class: 'avance' }, det));
    return out;
  }
  const deNom = [x.ajustados ? (x.ajustados === 1 ? '1 día ajustado por gerencia' : x.ajustados + ' días ajustados por gerencia') : '', x.solas ? (x.solas === 1 ? '1 día cerrado por el sistema' : x.solas + ' días cerrados por el sistema') : ''].filter(Boolean);      // (HG, 25/12)
  det.push(el('span', { class: 'pie horas', text: (x.nomina ? 'Horas de la semana: ' : 'Horas marcadas en la semana: ') + horasMin(x.min) + (deNom.length ? ' (' + deNom.join('; ') + ')' : '') + (x.enTurno ? ' · en turno' : '') + x.sinSalida.map(d => ' · falta su salida del ' + fechaBonita(d)).join('') }));
  // (David, 22/12 17:34) lo que lleva ganado en la semana, aproximado: su sueldo por las horas marcadas y su comision
  const pg = N.pagoAprox({ neto: x.neto, tickets: x.tks, min: x.min }, PAGO_SEMANA, o.metas, o.colecHecha ? o.colec : null);
  det.push(el('span', { class: 'pie sueldo', text: 'Salario base (aprox.): ' + pesos(pg.sueldo) }));
  det.push(el('span', { class: 'pie comision', text: 'Comisión (aprox.): ' + pesos(pg.comision) + ' (' + pg.pct + ' %' + (pg.porColectiva ? ' por la meta colectiva' : pg.porMeta ? ' por meta' :
    pg.topada ? ', con el tope de ' + pesos(pg.tope) + ' por sus horas' + (pg.plus.n ? ' más ' + (pg.plus.n === 1 ? 'su venta plus' : 'sus ' + pg.plus.n + ' ventas plus') : '') : '') + ')' }));
  det.push(el('span', { class: 'pie pagototal', text: 'Total (aprox.): ' + pesos(Math.round((pg.sueldo + pg.comision) * 100) / 100) }));      // (27/12)
  lineasCaja(pg.sueldo + pg.comision);      // (28/12)
  out.push(el('div', { class: 'avance' + (o.tope && x.neto >= o.tope ? ' hecha' : '') }, det));
  return out;
}
// (David, 27/12) en la supervision, Metas deja elegir la semana: la de hoy o la pasada (de todas las vendedoras)
function elegirSemanaMetas(pasada) {
  if (!SOLO_VER) return;
  S.metasPasada = !!pasada; pintarMetas();
  if (S.metasPasada) traerSemanaAnt(false).catch(() => {});
}
// (David, 27/12 21:43) EN LA TIENDA, debajo de la semana en curso: el resumen de la semana PASADA de la vendedora elegida en la tablet, y
// SOLO el suyo ('de tal manera que no tienen que estar viendo lo de todas las demas'). El lunes lo de arriba vuelve a cero y esto es
// lo que le queda de como cerro. Aproximado, como lo de arriba: lo que se paga lo calcula la nomina. o: { metas, tope, ct, colec }.
function pintarMiSemanaPasada(c, o) {
  const v = S.vendedora, hs = [];
  let sp = null, fallo = false;
  if (v) { try { sp = semanaVer(null, true); } catch (e) { sp = null; fallo = true; } }
  hs.push(el('div', { class: 'pie', id: 'miPasadaTit', text: 'Semana pasada' + (v ? ' de ' + v.nombre : '') + ' (del ' + fechaBonita(lunesAnt()) + ' al ' + fechaBonita(diaMenos(lunesAnt(), -6)) + ')' }));
  if (!v) hs.push(el('div', { class: 'pie', id: 'miPasadaNada', text: 'Elige quién vende para ver el resumen de su semana pasada.' }));
  else if (fallo || !sp) hs.push(el('div', { class: 'pie', id: 'miPasadaNada', text: 'No se pudo hacer la cuenta de la semana pasada.' }));
  else {
    const total = Math.round(sp.filas.reduce((a, x) => a + x.neto, 0) * 100) / 100;      // la meta colectiva de ESA semana: lo de todas
    const ll = N.nombreLlano(String(v.nombre)), x = sp.filas.find(f => f.n === ll) || null;
    if (x) filaMetas(x, { metas: o.metas, tope: o.tope, ct: o.ct, colec: o.colec, colecHecha: N.colectivaHecha(total, o.colec), pasada: true, verCaja: true, cajaFaltan: sp.cajaFaltan }).forEach(e => hs.push(e));
    else if (!sp.faltan.length) hs.push(el('div', { class: 'pie', id: 'miPasadaNada', text: v.nombre + (o.ct ? ' no tiene ventas' : ' no tiene ventas ni turnos') + ' en la semana pasada.' }));
    if (sp.faltan.length) hs.push(el('div', { class: 'pie', id: 'miPasadaFalta', text: (S.semanaAnt && S.semanaAnt.trayendo ? 'Trayendo ' : !enRed() ? 'Sin red: falta traer ' : 'Falta traer ') + sp.faltan.length + (sp.faltan.length === 1 ? ' día' : ' días') + ' de la semana pasada' + (x ? ': lo de arriba es solo una parte.' : '.') }));
    if (sp.truncada) hs.push(el('div', { class: 'pie', text: 'Algún día de la semana pasada tiene más de 400 filas: puede faltar algo.' }));
  }
  c.appendChild(el('div', { class: 'porvend semana', id: 'miSemanaPasada' }, hs));
}
function pintarMetas() {
  const c = $('metasVista');
  if (!S.cfg || !c) return;
  vaciar(c);
  const pas = SOLO_VER && !!S.metasPasada;      // (27/12) la supervision mirando la semana pasada (de todas)
  let sv = null;
  try { sv = semanaVer(pas ? null : resumenHoy(), pas); } catch (e) { c.appendChild(el('div', { class: 'pie', id: 'metasFallo', text: 'No se pudo hacer la cuenta de la semana. Lo de hoy y la caja siguen en sus pestañas.' })); return; }
  const metas = METAS_SEMANA[S.cfg.tienda] || [], tope = metas.length ? metas[metas.length - 1].meta : 0;
  const colec = META_COLECTIVA[S.cfg.tienda] || null, totalTienda = Math.round(sv.filas.reduce((a, x) => a + x.neto, 0) * 100) / 100;      // (colectiva) lo de todas
  const colecHecha = N.colectivaHecha(totalTienda, colec);
  const ct = COMISION_TICKET[S.cfg.tienda] || null;      // (24/12) la tienda que comisiona por ticket (sin horas ni metas)
  const mt = $('metasTitulo'); if (mt) mt.textContent = ct ? 'Comisiones de la semana' : 'Metas de la semana';
  if (SOLO_VER) c.appendChild(el('div', { class: 'chips', id: 'metasSemanas' }, [      // (27/12)
    el('button', { type: 'button', id: 'btnSemEsta', class: pas ? '' : 'sel', text: 'Esta semana', onclick: () => elegirSemanaMetas(false) }),
    el('button', { type: 'button', id: 'btnSemPasada', class: pas ? 'sel' : '', text: 'Semana pasada', onclick: () => elegirSemanaMetas(true) })]));
  const hs = [el('div', { class: 'pie', id: 'verSemanaTit', text: 'Semana del ' + fechaBonita(sv.lunes) + ' al ' + fechaBonita(sv.domingo) + (ct ? ' · comisión: ' + ct.pct + '\u00a0% de cada ticket de ' + pesos(ct.desde) + ' o más' : metas.length ? ' · meta por vendedora: ' + metas.map(m => pesos(m.meta) + ' (' + m.pct + ' %)').join(' y ') : '') })];
  if (colec) {      // (colectiva) la tienda entera contra su meta: una barra arriba, antes de las vendedoras
    const llenoC = el('i'); llenoC.style.width = Math.max(0, Math.min(100, 100 * totalTienda / colec.meta)) + '%';
    hs.push(el('div', { class: 'colec' + (colecHecha ? ' hecha' : ''), id: 'metaColectiva' }, [
      el('div', { class: 'filaC' }, [el('b', { text: 'Toda la tienda' }), el('span', { class: 'pie', text: 'meta colectiva' }), el('span', { class: 'm', id: 'metaColectivaTotal', text: pesos(totalTienda) })]),
      el('div', { class: 'barra2' }, [llenoC]),
      el('span', { class: 'pie meta', id: 'metaColectivaTxt', text: colecHecha ? 'Meta colectiva alcanzada: ' + pesos(colec.meta) + ' (todas\u00a0al\u00a0' + colec.pct + '\u00a0%)'
        : (pas ? 'Faltaron ' : 'Faltan ') + pesos(colec.meta - totalTienda) + ' para la meta colectiva de ' + pesos(colec.meta) + ' (todas\u00a0al\u00a0' + colec.pct + '\u00a0%)' })]));
  }
  const o = { metas, tope, ct, colec, colecHecha, pasada: pas, verCaja: SOLO_VER ? true : (S.vendedora ? N.nombreLlano(String(S.vendedora.nombre)) : ''), cajaFaltan: sv.cajaFaltan };
  sv.filas.forEach(x => { filaMetas(x, o).forEach(e => hs.push(e)); });
  if (!sv.filas.length) hs.push(el('div', { class: 'pie', text: pas ? (ct ? 'Sin ventas en la semana pasada.' : 'Sin ventas ni turnos en la semana pasada.') : ct ? 'Sin ventas esta semana.' : 'Sin ventas ni turnos esta semana.' }));
  const trayendoEsa = pas ? !!(S.semanaAnt && S.semanaAnt.trayendo) : !!(S.semana && S.semana.trayendo);
  if (sv.faltan.length) hs.push(el('div', { class: 'pie', id: 'verSemanaFalta', text: (trayendoEsa ? 'Trayendo ' : !enRed() ? 'Sin red: falta traer ' : 'Falta traer ') + sv.faltan.length + (sv.faltan.length === 1 ? ' día' : ' días') + (pas ? ' de la semana pasada' : ' de la semana') + ': lo de arriba es solo una parte.' }));
  if (sv.truncada) hs.push(el('div', { class: 'pie', text: 'Algún día de la semana tiene más de 400 filas: puede faltar algo.' }));
  c.appendChild(el('div', { class: 'porvend semana', id: 'verSemana' }, hs));
  if (!SOLO_VER && !SOLO_INV) {      // (27/12) en la tienda, debajo: la semana pasada SOLO de la vendedora elegida
    const mi = miSueldoHay();      // (31/12) su sueldo como lo da el servidor (definido por gerencia o calculado): en lugar de la cuenta aproximada
    if (mi !== 'servidor') pintarMiSemanaPasada(c, { metas, tope, ct, colec });
    if (mi) miSueldoPinta(c);
  }
  const ocupado = !!(S.metasTrayendo || S.actualizando || (S.semana && S.semana.trayendo) || (S.semanaAnt && S.semanaAnt.trayendo));
  const ds = (pas ? diasSemanaAnt().map(diaTraidoAnt) : diasSemanaVer().map(diaTraidoVer)).filter(Boolean);
  c.appendChild(el('div', { class: 'al' }, [
    el('span', { class: 'pie', id: 'metasAlDia', text: SOLO_VER ? textoAlDia() : ds.length ? 'Días anteriores, traídos a las ' + N.fechaMx(Math.min.apply(null, ds.map(t => t.ms))).hora.slice(0, 5) + '.' : '' }),
    el('button', { type: 'button', id: 'btnMetasActualizar', text: ocupado ? 'Actualizando…' : 'Actualizar', disabled: ocupado ? true : null, onclick: actualizarMetas })]));
  c.appendChild(el('div', { class: 'pie nota', id: 'metasNota', text: ct ? 'La comisión de aquí es aproximada: lo que se paga lo calcula la nómina.' :
    sv.filas.some(x => x.nomina > 0) ? 'Las horas de los días que la nómina ya tiene son las que paga (con los ajustes de gerencia); las demás, las marcadas en la tablet, sin las pausas. El salario base y la comisión de aquí son aproximados: lo que se paga lo calcula la nómina.' :
    'Las horas son las marcadas en la tablet, sin las pausas. El salario base y la comisión de aquí son aproximados: lo que se paga lo calcula la nómina (por medias horas y con los ajustes de gerencia).' }));
  // (28/12) de donde salen los adelantos y lo retirado, si alguno se ve
  if (c.querySelector('.pie.adelantos, .pie.retirado')) c.appendChild(el('div', { class: 'pie nota', id: 'metasCajaNota', text: 'Adelantos y sueldo retirado: lo anotado en la caja con su botón (Salida de efectivo). Lo pagado por transferencia no sale aquí.' }));
}
// «Actualizar» de Metas: en la supervision, la puesta al dia de siempre; en la tienda, lo de hoy de la otra tablet (si la hay) y los dias anteriores otra vez
async function actualizarMetas() {
  if (SOLO_VER) { actualizarVer(true); return; }
  if (S.metasTrayendo) return;
  if (!enRed()) { aviso('Sin red: se ve lo que esta tablet tiene'); pintarMetas(); return; }
  S.metasTrayendo = true; pintarMetas();
  try { if (hayOtraTablet()) await traerDia(); await traerSemana(true); await traerSemanaAnt(false); } catch (e) {}      // (27/12) y lo que falte de la semana pasada
  finally { S.metasTrayendo = false; if (vistaAbierta('vMetas')) pintarMetas(); }
}
// las marcas de turno de un dia anterior, por vendedora: 'entró 09:01 · salió 16:46' (y si se quedo sin salida, lo dice)
// (HG, 25/12) lo que la nomina cuenta ese dia a una vendedora, para decirlo junto a sus marcas: SOLO si gerencia lo ajusto o el turno
// lo cerro el sistema (si son sus propias marcas, redondeadas, no se dice nada: ya estan a la vista)
function textoNominaDia(g) {
  return !g ? '' : g.origen === 'ajustada' ? 'la nómina cuenta ' + horasMin(g.min) + ' (ajuste de gerencia)' : g.origen === 'sola' ? 'la nómina cuenta ' + horasMin(g.min) + ' (turno cerrado por el sistema)' : '';
}
// hg: las horas que paga la nomina ese dia (N.horasGDe) o null. Quien solo tiene un ajuste (sin marcas) tambien sale. El nombre se
// compara llano y la linea de la nomina se dice UNA vez por persona.
function marcasDiaVer(filas, dia, hg) {
  const ns = [], TXT = { ENTRADA: 'entró', PAUSA: 'pausa', REGRESO: 'volvió', SALIDA: 'salió' }, dicho = Object.create(null);
  filas.forEach(f => { if (f.clase === 'TURNO' && f.dia === dia && f.vendedora && ns.indexOf(f.vendedora) < 0) ns.push(f.vendedora); });
  (hg || []).forEach(g => { if (textoNominaDia(g) && !ns.some(n => N.nombreLlano(String(n)) === g.n)) ns.push(g.n); });
  return ns.map(n => {
    const ms = N.marcasDeTurno(filas, n, dia), ult = ms[ms.length - 1], ll = N.nombreLlano(String(n));
    const tn = dicho[ll] ? '' : textoNominaDia((hg || []).find(y => y.n === ll) || null);
    if (tn) dicho[ll] = true;
    const marcas = ms.map(m => (TXT[m.tipo] || String(m.tipo).toLowerCase()) + ' ' + m.hora.slice(0, 5)).join(' · ') + (ult && ult.tipo !== 'SALIDA' ? ' · sin salida' : '');
    return { n, texto: (marcas || 'sin marcas') + (tn ? ' · ' + tn : '') };
  });
}
// el resumen de arriba: cuantos tickets, la venta neta, la caja y quien esta en turno. (22/12) De hoy o del dia anterior que se mira.
function pintarVerCab(r) {
  const c = $('verCab'); vaciar(c); ver(c, true);
  const dv = diaVista(), otro = dv !== hoy(), fv = filasVista();
  const alFinal = () => {
    c.appendChild(el('div', { class: 'al' }, [el('span', { class: 'pie', id: 'verAlDia', text: otro ? textoTraidoDia(dv) : textoAlDia() }),
      el('button', { type: 'button', id: 'btnVerActualizar', text: S.actualizando ? 'Actualizando…' : 'Actualizar', disabled: S.actualizando ? true : null, onclick: () => actualizarVer(true) })]));
    // (21/12) que version de la pantalla tiene este aparato (las ultimas letras del sello): para saber si ya tomo la nueva
    if (S.swVersion) c.appendChild(el('div', { class: 'pie version', id: 'verVersion', text: 'Versión ' + S.swVersion.split('-').pop() + (S.versionNueva ? ' · hay una nueva: se pone sola' : '') }));
  };
  if (otro && !diaTraidoVer(dv)) { alFinal(); return; }      // ese dia todavia no se ha traido: lo dice y deja el boton
  const ec = otro ? N.estadoCaja(fv, null, dv) : cajaHoy(), a = otro ? N.arqueo(fv, dv, '', undefined) : arqueoHoy('');
  const vivos = r.tickets.filter(t => !t.anulado).length, anulados = r.tickets.length - vivos;
  const num = (v, t) => el('div', { class: 'num' }, [el('b', { text: v }), el('span', { text: t })]);
  c.appendChild(el('div', { class: 'nums' }, [
    num(String(vivos), 'ticket(s)' + (anulados ? ' · ' + anulados + ' anulado(s)' : '')),
    num(pesos(r.ventaNeta), 'venta neta del día'),
    num(ec.abierta ? pesos(a.esperado) : '—', ec.cerrada ? 'efectivo esperado · caja cerrada ' + ec.fin.hora.slice(0, 5) : ec.abierta ? (otro ? 'efectivo esperado · la caja no se cerró' : 'efectivo que debe haber') : 'caja sin abrir')]));
  // quien esta en turno (David, 21/12: el nombre de la vendedora, bien a la vista): el nombre en negrita y desde cuando. (David, 22/12) Un
  // turno que quedo abierto OTRO dia no sale como 'en turno': dice que no marco su salida. De un dia anterior, sus marcas de ese dia.
  const linea = [], pon = (i, n, t) => { if (i) linea.push(el('span', { text: ' · ' })); linea.push(el('b', { text: n })); linea.push(el('span', { text: ': ' + t })); };
  if (otro) marcasDiaVer(fv, dv, (diaTraidoVer(dv) || {}).horasG || null).forEach((x, i) => pon(i, x.n, x.texto));      // (HG, 25/12) con lo que cuenta la nomina, si se ajusto
  else turnosVer().forEach((x, i) => pon(i, x.n, x.e.cerradoSolo ? 'su turno del ' + fechaBonita(x.e.dia) + ' se cerró solo (la hora de salida la pone gerencia)' : x.e.deOtroDia ? 'no marcó su salida del ' + fechaBonita(x.e.dia) : textoTurno(x.e)));
  if (linea.length || !sinTurno()) c.appendChild(linea.length ? el('div', { class: 'turno', id: 'verTurno' }, linea) : el('div', { class: 'pie turno', id: 'verTurno', text: otro ? 'Ese día nadie marcó su entrada.' : 'Nadie ha marcado su entrada hoy.' }));
  // (David, 21/12 22:11) lo vendido ese dia por cada vendedora. (22/12) La semana contra la meta va en su pestana: Metas.
  const pv = porVendedoraVer(r);
  if (pv.length) c.appendChild(el('div', { class: 'porvend', id: 'verPorVend' }, [el('div', { class: 'pie', text: otro ? 'Vendido ese día por vendedora' : 'Vendido hoy por vendedora' })].concat(
    pv.map(x => el('div', { class: 'fila' }, [el('b', { text: x.n }), el('span', { class: 'pie', text: x.tickets + (x.tickets === 1 ? ' ticket' : ' tickets') }), el('span', { class: 'm', text: pesos(x.neto) })])))));
  alFinal();
}
// las franjas de la supervision
function franjasVer(franja) {
  if (S.meta.sinClaves) franja('ambar', 'MODO PRUEBA: este servidor no pide claves. Es solo para probar.');
  const otraVez = () => el('button', { type: 'button', id: 'verOtraVez', text: 'Probar otra vez', onclick: () => actualizarVer(true) });
  if (S.mundoMalo) franja('roja', textoMundo(S.mundoMalo) + ' Avisa a David.', otraVez());
  else if (S.permiso) { const tp = textoPermiso(S.permiso, 0); franja(tp[0], tp[1], el('button', { type: 'button', id: 'permisoYa', text: 'Preguntar ahora', onclick: () => pedirPermiso(true) })); }
  else if (S.error === 'tienda') franja('roja', 'En la lista de David este aparato está en ' + (S.tiendaLista || 'otra tienda') + ', y aquí está preparado para ' + S.cfg.tienda + '. Avisa a David.', otraVez());
  else if (S.error === 'aparato' && S.aparatoDetalle === 'secreto') franja('roja', textoPermiso({ estado: 'OTRA' }, 0)[1], otraVez());
  else if (S.error === 'aparato') franja('roja', 'David bloqueó este aparato: ya no puede ver lo de la tienda. Avisa a David.', otraVez());
  else if (S.error === 'clave') franja('roja', 'La clave de la tienda no vale. Avisa a gerencia.', el('button', { type: 'button', text: 'Escribir la clave', onclick: escribirClave }));
  else if (S.parado && S.error) franja('roja', 'El servidor no acepta este aparato (' + S.error + '). Avisa a David.', otraVez());
  if (S.sinDia) franja('roja', 'Este servidor no da las filas del día: aquí no se puede ver lo de la tienda. Avisa a David.');
  else if (listaAqui() && listaAqui().venta === false) franja('ambar', 'En la lista de David este aparato no tiene marcada Venta: así puede que no lleguen las ventas del día. Avisa a David.');
  if (!enRed()) franja('ambar', 'Sin red: se ve lo último que se trajo. ' + textoAlDia());
  if (S.versionVieja) franja('azul', 'Hay una versión nueva de esta pantalla: se renueva sola al abrirla con red.');
  if (S.desfase !== null && Math.abs(S.desfase) > 5) {
    const d = Math.abs(S.desfase), cuanto = d < 90 ? d + ' min' : d < 2880 ? Math.round(d / 60) + ' h' : Math.round(d / 1440) + ' días';
    franja('ambar', 'Mira la fecha y la hora de este aparato: va ' + cuanto + ' ' + (S.desfase > 0 ? 'por delante' : 'por detrás') + ' de la hora del servidor. Lo de hoy puede salir en otro día.');
  }
}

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
// (CAT) el catalogo con fotos es una pagina aparte: se abre en otra pestana y la venta se queda como estaba.
// (28/12) Guardado en el aparato, abre tambien sin red. Sin red y sin guardar, avisa y no abre nada.
function catTiene() { return !SOLO_VER && !SOLO_INV && typeof GuardaCat !== 'undefined'; }
function catBase() { return new URL(CATALOGO_DIR, location.href).href; }
function catListo() { return !!(S.catFotos && S.catFotos.guardado && S.catSw); }      // guardado y con quien lo sirva sin red (su sw)
function abrirCatalogo() {
  if (navigator.onLine === false && !catListo()) { aviso('Sin internet, y el catálogo todavía no está guardado en este aparato.'); return; }
  const a = document.createElement('a'); a.href = CATALOGO_DIR; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  catGuardar(false);
}
function catTexto() {
  if (!catTiene()) return '';
  const e = S.catFotos || {}, av = S.catAvance, u = S.catUltimo;
  if (catListo()) return 'Guardado en este aparato' + (e.n > 2 ? ' (' + (e.n - 2) + ' fotos)' : '') + ': abre también sin internet.' + (e.al ? ' Datos del ' + e.al + '.' : '') +
    (u === 'falta' || u === 'sinred' || u === 'mala' ? ' No se pudo mirar si hay uno más nuevo: se intenta más tarde.' : '');
  if (S.catEnMarcha) return 'Guardando el catálogo en este aparato' + (av ? ': ' + av.hechos + ' de ' + av.total : '') + '…';
  if (u === 'sinespacio') return 'Este aparato no tiene espacio para guardar el catálogo: solo abre con internet.';
  if (u === 'sinsoporte') return 'Este navegador no guarda el catálogo: solo abre con internet.';
  return enRed() ? 'Todavía no está guardado en este aparato: se guarda solo, con internet, en unos minutos.' : 'Todavía no está guardado en este aparato: necesita internet una vez.';
}
function pintarCat() { const e = $('catEstado'); if (e) e.textContent = catTexto(); }
async function catMirar() {      // lo que hay guardado y si esta su sw (sin red)
  if (!catTiene()) return;
  try { S.catFotos = await GuardaCat.estado(catBase()); } catch (e) { S.catFotos = { guardado: false }; }
  try { const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration(catBase()) : null; S.catSw = !!(reg && reg.scope === catBase() && (reg.active || reg.waiting || reg.installing)); } catch (e) { S.catSw = false; }
  pintarCat();
}
// Bajar el catalogo o ponerlo al dia. Sola: cada CAT_CADA_MS. Si la ultima vez no hubo red, a los CAT_REINTENTO_MS (mirar no cuesta). Si
// se corto, algo no cuadro o no cabe: a los CAT_REINTENTO_MS y cada vez el doble, hasta CAT_TOPE_MS (un aparato sin espacio, o un archivo
// que no cuadra, no gasta datos cada 10 min). A mano (al abrirlo), una vez por minuto como mucho. No estorba a la venta: de dos en dos
// archivos, y entre uno y otro deja pasar lo que la tablet tenga por mandar.
function catEspera() {
  const u = S.catUltimo, re = window.__catReintentoMs || CAT_REINTENTO_MS;
  if (!u || u === 'guardado' || u === 'aldia') return window.__catCadaMs || CAT_CADA_MS;
  if (u === 'sinred' || u === 'parado') return re;
  return Math.min(re * Math.pow(2, Math.min(Math.max(S.catFallos, 1) - 1, 10)), window.__catTopeMs || CAT_TOPE_MS);
}
async function catGuardar(sola) {
  if (!catTiene() || !S.cfg || S.catEnMarcha || navigator.onLine === false) return;
  if (Date.now() - (S.catMs || 0) < (sola ? catEspera() : 60000)) return;
  S.catEnMarcha = true; S.catMs = Date.now(); S.catAvance = null; pintarCat();
  let r = null;
  try {
    r = await GuardaCat.guardar(catBase(), {
      avance: a => { S.catAvance = a; pintarCat(); },
      ceder: async () => { if (S.enviando || S.filas.some(f => f.estado === 'pendiente')) await new Promise(ok => setTimeout(ok, 1200)); }
    });
  } catch (e) { r = null; }
  S.catUltimo = r ? r.estado : 'falta';
  if (S.catUltimo === 'guardado' || S.catUltimo === 'aldia') S.catFallos = 0;
  else if (S.catUltimo !== 'sinred' && S.catUltimo !== 'parado') S.catFallos++;      // las veces seguidas que se corto, no cuadro o no cupo
  // el sw del catalogo (su carpeta, su alcance): sin el, lo guardado no abre sin red. Tambien lo registra la pagina del catalogo al abrirse.
  if (r && r.guardado && 'serviceWorker' in navigator && !window.__sinSW) { try { await navigator.serviceWorker.register(CATALOGO_DIR + 'sw.js', { scope: CATALOGO_DIR }); } catch (e) {} }
  S.catEnMarcha = false; S.catAvance = null;
  await catMirar();
}
function verVista(id) {
  ['vConfig', 'vEspera', 'vQuien', 'vHoy', 'vBuscar', 'vCat', 'vCaja', 'vMetas', 'vInv', 'vSue', 'vRes'].forEach(v => { const e = $(v); if (e) ver(e, v === id); });      // (W4.5) vCaja: la caja, en su pestana
  const dentro = id === 'vHoy' || id === 'vBuscar' || id === 'vCat' || id === 'vCaja' || id === 'vMetas' || id === 'vInv' || id === 'vSue' || id === 'vRes';
  ver($('pestanas'), dentro); ver($('cab'), !!S.cfg);
  verPestanas();                                               // Inventario, solo con gerente en la lista, con la clave de gerencia o en modo prueba; la venta, si el aparato vende
  document.querySelectorAll('#pestanas button').forEach(b => b.classList.toggle('activa', b.getAttribute('data-v') === id));
  if (id === 'vBuscar') { llenarFiltros(); pintarRes(); }
  if (id !== 'vHoy' || S.invCam) cerrarCamara();               // la camara de Inventario no se queda abierta al irse a vender
  if (id === 'vInv') pintarInv();
  document.body.classList.toggle('enSueldos', id === 'vSue');      // (31/12) en Sueldos no se ensenan los avisos de la venta (entrada, caja): solo los rojos
  if (id === 'vSue') sueAbrir();      // (31/12) Sueldos (gerencia): trae la semana que se mira
  document.body.classList.toggle('enResumen', id === 'vRes' && !SOLO_VER);      // (1/1) en el Resumen de PRUEBAS tampoco se ensenan los avisos de la venta
  if (id === 'vRes') rvAbrir();      // (1/1) el Resumen de ventas (gerencia): trae lo que falte del periodo que se mira
  if (id === 'vCat') pintarCat();      // (28/12) como va lo guardado en el aparato
  if (id === 'vMetas') { pintarMetas(); traerSemana(false).catch(() => {}).then(() => traerSemanaAnt(false)).catch(() => {}); miSueldoTraer(false).catch(() => {}); }      // (22/12) los dias anteriores de la semana se piden al abrirla; (27/12) y despues, si alguien la va a ver, la semana pasada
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
  if (N.secretoValido(S.meta.secreto)) _secreto = S.meta.secreto;      // (W4.0) el secreto no se queda en S
  delete S.meta.secreto;
  S.cfg = S.meta.cfg || null;
  if (!S.cfg) return;
  S.mundoMalo = S.meta.mundoMalo || '';      // (W4.4) lo ultimo que se supo del servidor: si no era el de este sitio, no se le manda nada hasta que conteste el que toca
  ponerCatalogo(await DB.catalogoTodo());
  // en memoria: lo de los ultimos 45 dias, lo que este por mandar y, sean de cuando sean, las filas de apartados
  const rec = await DB.filasDesde(diaMenos(hoy(), DIAS_EN_MEMORIA)), pend = await DB.filasPorEstado('pendiente'), aps = await DB.filasConFolio(), por = Object.create(null);   /* (W4.2) sin herencia: por id */
  rec.concat(pend, aps).forEach(f => { por[f.id] = f; });
  S.filas = Object.keys(por).map(k => por[k]);
  const v = S.meta.vendedora;
  S.vendedora = (v && (S.meta.vendedoras || []).some(x => x[0] === v.nombre)) ? v : null;
}
// 22/11: hasta 3 intentos. En el iPad de verdad la primera llamada no llego y, recargando, si: una llamada que falla al momento (la
// pestana recien vuelta de otra app, la red que despierta) suele pasar a la segunda. 'alta' (sin fila, o con la suya) y 'bajar' se
// pueden repetir. av: donde se dice 'Probando otra vez'.
async function llamar3(op, cuerpo, cfg, av) {
  let r = null, fallo = '';
  for (let i = 1; i <= 3 && !r; i++) {
    if (i > 1) {
      if (av) { vaciar(av); av.appendChild(el('div', { class: 'franja ambar' }, [el('span', { text: 'El servidor no contestó. Probando otra vez (' + i + ' de 3)…' })])); }
      await new Promise(ok => setTimeout(ok, 2000));
    }
    try { r = await llamar(op, cuerpo, 60000, cfg); } catch (e) { r = null; fallo = porQueFallo(e); if (e && e.name === 'AbortError') break; }
  }
  if (av) vaciar(av);
  return { r, fallo };
}
// (W4.0) PREPARAR EL APARATO. Sin clave escrita (lo normal: la casilla ni se ve), el aparato PIDE SU ALTA: en modo lista espera a que
// David lo apruebe; en modo prueba entra sin clave, como en la W3.2; y solo si el servidor dice que pide las claves de antes sale la
// casilla de la clave. Con una clave escrita, el camino de siempre.
async function guardarConfig() {
  const b = $('cfgGuardar'), av = $('cfgAviso'); b.disabled = true; vaciar(av);
  const decir = (t, color) => av.appendChild(el('div', { class: 'franja ' + (color || 'roja') }, [el('span', { text: t })]));
  try {
    const disp = (await DB.metaGet('dispositivo')) || N.nuevoDispositivo(Math.random);
    let escrita = $('cfgClave').value.trim();      // (W3.2) vacia: se prueba sin clave; solo entra si el servidor esta en modo prueba
    const cfg = { url: PERFIL.servidor || direccionLimpia($('cfgUrl').value), tienda: $('cfgTienda').value, clave: N.claveOSin(escrita), dispositivo: disp };
    const noContesto = fallo => {
      decir('El servidor no contestó. Mira la dirección y la red, y prueba otra vez. Si las dos están bien, recarga la página y vuelve a intentarlo.');
      if (fallo) av.appendChild(el('div', { class: 'franja ambar', id: 'cfgDetalle' }, [el('span', { text: 'Para gerencia: ' + fallo + ' · a ' + sitioDe(cfg.url) })]));
    };
    if (cfg.url !== $('cfgUrl').value) $('cfgUrl').value = cfg.url;          // lo que se usa es lo que se ve
    if (!window.__extremoLocal && !/^https?:\/\//.test(cfg.url)) { decir('Falta la dirección del servidor.'); return; }
    if (/^https?:\/\/script\.google\.com\//.test(cfg.url) && !/\/exec$/.test(cfg.url)) { decir('La dirección del servidor tiene que acabar en /exec: cópiala entera, sin nada detrás.'); return; }
    if (escrita && escrita.length < 24) { decir('La clave de la tienda tiene 24 letras o más: mírala bien.'); return; }
    await DB.metaSet({ dispositivo: disp });
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      if (!escrita) {      // (W4.0) el alta
        try { await secretoDelAparato(); } catch (e) { decir('Este navegador no deja crear el permiso del aparato (' + ((e && e.message) || 'error') + '). Prueba con otro navegador.'); return; }
        const x = await llamar3('alta', {}, cfg, av);
        if (!x.r) { noContesto(x.fallo); return; }
        const que = await trasAlta(N.altaDe(x.r), cfg, decir);
        if (que === 'claves') { ver($('cfgClaveCaja'), true); decir('Este servidor pide la clave de la tienda: escríbela.'); $('cfgClave').focus(); return; }
        if (que === 'fallo') { noContesto(''); return; }
        if (que !== 'prueba') return;      // ya entro, se quedo esperando, o ya se dijo por que no
      }
      const y = await llamar3('bajar', { sello: '', exis: '' }, cfg, av), r = y.r;
      if (!r) { noContesto(y.fallo); return; }
      if (r.ok) { await quedarPreparado(cfg, r, null); return; }
      if (escrita && N.faltaPermiso(r) && vuelta === 0) {      // se escribio una clave, pero este servidor va por lista: se pide el alta
        escrita = ''; $('cfgClave').value = ''; ver($('cfgClaveCaja'), false); cfg.clave = N.SIN_CLAVE;
        continue;
      }
      if (r.error === 'clave' && !escrita) ver($('cfgClaveCaja'), true);
      decir(r.error === 'clave' ? (escrita ? 'La clave o la tienda no valen.' : 'Este servidor pide la clave de la tienda: escríbela.') : r.error === 'aparato' ? 'Gerencia tiene bloqueada esta tablet.' :
        r.error === 'mundo' ? textoMundo(r.detalle) + (PERFIL.servidor ? ' Avisa a David.' : ' Mira la dirección.') : 'El servidor contestó: ' + r.error + '.');      // (W4.4)
      return;
    }
  } catch (e) { decir('No se pudo preparar (' + (e && (e.name || e.message)) + ').'); }
  finally { b.disabled = false; }
}
// el aparato queda preparado con lo que trajo 'bajar' (lista: lo que su fila dice de el, en modo lista)
async function quedarPreparado(cfg, r, lista) {
  const m = { cfg, marca: r.marca || '', vivo: r.vivo || null, bajadoMs: Date.now(), esperando: null };
  if (lista) m.lista = lista;
  await DB.metaSet(m);
  S.cfg = cfg; S.meta.cfg = cfg; S.meta.marca = r.marca || ''; S.meta.vivo = r.vivo || null; S.meta.esperando = null;
  if (lista) S.meta.lista = lista;
  S.espera = null; clearTimeout(S.esperaT);
  await alResponder(r);
  await guardarPaquete(r);
  await guardarExis(r.exis);      // (W4) las existencias, ya al preparar la tablet (antes no llegaban hasta el 'bajar' siguiente: 15 minutos sin ellas)
  if (ventaSePuede()) elegirVendedora(); else soloInventario();
}
// (W4.0) lo que toca tras preguntar por el alta, al preparar el aparato o mientras espera. Devuelve 'dentro' (ya entro), 'espera' (se
// queda esperando a David), 'prueba' (servidor en modo prueba: se entra sin clave), 'claves' (pide la clave de antes), 'fallo' (no se
// entendio la respuesta) o 'para' (ya se dijo por que no)
async function trasAlta(a, cfg, decir) {
  if (a.modo === 'prueba' || a.modo === 'claves') return a.modo;
  if (a.modo === 'fallo') {
    if (a.error === 'sin respuesta') return 'fallo';
    if (a.error === 'version') { decir('Esta pantalla es de una versión anterior a la que pide el servidor: recarga la página con red.'); renovarPantalla(); return 'para'; }
    if (a.error === 'mundo') { decir(textoMundo(a.detalle) + (PERFIL.servidor ? ' Avisa a David.' : ' Mira la dirección.')); return 'para'; }      // (W4.4) nada queda guardado: este aparato no se prepara con ese servidor
    decir('El servidor contestó: ' + a.error + (a.detalle ? ' (' + a.detalle + ')' : '') + '.');
    return 'para';
  }
  const cod = cfg.dispositivo;
  if (altaSirve(a)) return entrarLista(cfg, a, decir);
  if (a.estado === 'ACTIVO') { await ponerEspera(cfg, 'FALTA', '', a.tienda); return 'espera'; }
  if (a.estado === 'PENDIENTE' || a.estado === 'CADUCADO') { await ponerEspera(cfg, 'PENDIENTE', '', a.tienda); return 'espera'; }
  if (a.estado === 'LLENO') { await ponerEspera(cfg, 'LLENO', a.detalle, ''); return 'espera'; }
  if (a.estado === 'CERRADAS') { await ponerEspera(cfg, 'CERRADAS', '', ''); return 'espera'; }      // (W4.1) David no ha abierto las altas de esa tienda: se espera preguntando
  if (a.estado === 'BLOQUEADO') { decir('Este aparato (' + cod + ') está bloqueado en la lista de David. Avisa a David.'); return 'para'; }
  if (a.estado === 'OTRA') { decir('El código de este aparato (' + cod + ') ya está en la lista de David con otro permiso. Avisa a David: si borra esa fila, este aparato puede pedir el suyo.'); return 'para'; }
  decir('El servidor no acepta este aparato' + (a.detalle ? ' (' + a.detalle + ')' : '') + '. Avisa a David.');
  return 'para';
}
// David lo aprobo: se baja el paquete en modo lista y el aparato queda preparado, sin ninguna clave. La tienda es la de su fila.
async function entrarLista(cfg0, a, decir) {
  const cfg = { url: cfg0.url, tienda: a.tienda || cfg0.tienda, dispositivo: cfg0.dispositivo, modo: 'lista' };
  const x = await llamar3('bajar', { sello: '', exis: '' }, cfg, null), r = x.r;
  if (!r) return 'fallo';      // aprobado, pero al bajar el catalogo no contesto: es la red; quien llama lo dice y, en la espera, se pregunta otra vez sola
  if (!r.ok) {
    const falta = N.faltaPermiso(r);
    if (falta === 'PENDIENTE' || falta === 'FALTA') { await ponerEspera(cfg0, falta, '', a.tienda); return 'espera'; }
    decir('El servidor contestó: ' + r.error + (r.detalle ? ' (' + r.detalle + ')' : '') + '.');
    return 'para';
  }
  await quedarPreparado(cfg, r, { venta: a.venta, gerente: a.gerente });
  if (a.tienda && a.tienda !== cfg0.tienda) aviso('En la lista de David este aparato es de ' + a.tienda + ': queda preparado para esa tienda.', 7000);
  return 'dentro';
}

// ------------------------------------------------------------------------------------- la espera del permiso (al preparar)
// (W4.0) El aparato pidio su alta y David aun no lo aprueba: se ensena su codigo en grande y se pregunta sola. Lo pedido queda apuntado
// (meta.esperando): si se cierra la pagina, al abrirla sigue esperando.
async function ponerEspera(cfg, que, detalle, tiendaLista) {
  const e = { url: cfg.url, tienda: cfg.tienda, dispositivo: cfg.dispositivo };
  if (!S.meta.esperando || S.meta.esperando.url !== e.url || S.meta.esperando.tienda !== e.tienda || S.meta.esperando.dispositivo !== e.dispositivo) {
    try { await DB.metaSet({ esperando: e }); } catch (x) {}
    S.meta.esperando = e;
  }
  if (!S.espera || S.espera.url !== e.url || S.espera.tienda !== e.tienda || S.espera.dispositivo !== e.dispositivo) S.espera = Object.assign({ n: 0 }, e);
  S.espera.que = que; S.espera.detalle = detalle || ''; S.espera.tiendaLista = tiendaLista || S.espera.tiendaLista || '';
  pintarEspera('');
  if (!vistaAbierta('vEspera')) verVista('vEspera');
  programarEspera();
}
function pintarEspera(nota) {
  const e = S.espera; if (!e) return;
  $('espCodigo').textContent = e.dispositivo;
  $('espTexto').textContent = e.que === 'FALTA' && SOLO_INV ? 'David ya aprobó este aparato, pero falta que le ponga su Gerente en su lista. Dile este código:' :      // (INV)
    e.que === 'FALTA' ? 'David ya aprobó este aparato, pero falta que le marque Venta o le ponga un Gerente en su lista. Dile este código:' :
    e.que === 'LLENO' ? 'Hay demasiados aparatos esperando permiso' + (e.detalle ? ' (' + e.detalle + ')' : '') + '. Avisa a David: en cuanto haga sitio, este aparato lo pide solo. Su código:' :
    e.que === 'CERRADAS' ? 'Las altas de ' + e.tienda + ' están cerradas. Pide a David que las abra en su lista: en cuanto las abra, este aparato pide su permiso solo. Su código:' :      // (W4.1)
    'Dile este código a David. Cuando lo apruebe en su lista, esta pantalla entra sola.';
  $('espDatos').textContent = (e.que === 'CERRADAS' ? 'Tienda: ' + e.tienda + '. Si no es esa, toca Volver y elige la tuya.'      // (W4.1) las altas se abren por tienda: aun no hay fila que David pueda cambiar
    : 'Tienda: ' + (e.tiendaLista || e.tienda) + '. Si no es esa, David la cambia en su lista.') + (nota ? ' ' + nota : '');
}
function programarEspera() { clearTimeout(S.esperaT); if (S.espera) S.esperaT = setTimeout(() => preguntarEspera(false), altaCadaMs(S.espera.n)); }
async function preguntarEspera(aMano) {
  const e = S.espera;
  if (!e || S.esperando) return;
  clearTimeout(S.esperaT);
  if (document.hidden && !aMano) return;                         // con la pantalla apagada no se pregunta: se pregunta al volver
  if (!enRed()) { pintarEspera('Sin red: se pregunta cuando vuelva.'); programarEspera(); return; }
  const av = $('espAviso'), decir = (t, color) => av.appendChild(el('div', { class: 'franja ' + (color || 'roja') }, [el('span', { text: t })]));
  S.esperando = true; $('espProbar').disabled = true;
  let que = 'fallo';
  try {
    e.n++;
    const cfg = { url: e.url, tienda: e.tienda, dispositivo: e.dispositivo };
    let r = null;
    try { await secretoDelAparato(); r = await llamar('alta', {}, 30000, cfg); } catch (x) { r = null; }
    if (S.espera !== e) return;                                   // se volvio a 'Preparar' mientras se preguntaba
    vaciar(av);
    que = await trasAlta(N.altaDe(r), cfg, decir);
    if (que === 'fallo') pintarEspera('El servidor no contestó ahora: se pregunta otra vez sola.');
    else if (que === 'espera') pintarEspera('Preguntado a las ' + N.fechaMx(Date.now()).hora.slice(0, 5) + '.');
  } catch (x) { que = 'fallo'; }
  finally { S.esperando = false; $('espProbar').disabled = false; }
  if (S.espera !== e) return;
  if (que === 'prueba' || que === 'claves') {      // el servidor ya no va por lista: de vuelta a 'Preparar' (en modo prueba, entra solo)
    await dejarEspera();
    if (que === 'prueba') guardarConfig();
    else { ver($('cfgClaveCaja'), true); $('cfgAviso').appendChild(el('div', { class: 'franja roja' }, [el('span', { text: 'Este servidor pide la clave de la tienda: escríbela.' })])); }
  } else if (que === 'fallo' || que === 'espera') programarEspera();
  // 'para': ya se dijo por que; se pregunta otra vez con el boton
}
async function dejarEspera() {
  clearTimeout(S.esperaT);
  const e = S.espera; S.espera = null; S.meta.esperando = null;
  try { await DB.metaSet({ esperando: null }); } catch (x) {}
  if (e) { $('cfgUrl').value = e.url; $('cfgTienda').value = e.tienda; }
  vaciar($('cfgAviso')); vaciar($('espAviso'));
  verVista('vConfig');
}
function elegirVendedora() {
  if (SOLO_VER) { entrarAVer(); return; }      // (SUP) en la supervision no hay vendedora
  if (!ventaSePuede()) { soloInventario(); return; }      // (W4.0) un aparato solo de inventario no vende
  ver($('quienGerencia'), !listaAqui() || invSePuede());   // en modo lista, 'Gerencia: inventario' solo si David le puso gerente
  const caja = $('quienLista'); vaciar(caja);
  (S.meta.vendedoras || []).forEach(v => {
    caja.appendChild(el('button', { type: 'button', 'data-v': v[0], onclick: async () => {
      S.vendedora = { nombre: v[0], etiqueta: v[1] };
      try { await DB.metaSet({ vendedora: S.vendedora }); } catch (e) {}
      verVista('vHoy'); pintarTodo(); $('caja').focus();
    } }, [v[0], el('small', { text: sinTurno() ? '' : textoTurno(turnoDe(v[0])) })]));
  });
  if (!(S.meta.vendedoras || []).length) caja.appendChild(el('div', { class: 'franja ambar' }, [el('span', { text: 'Esta tienda no tiene vendedoras en lo publicado: avisa a gerencia.' })]));
  verVista('vQuien'); pintarCabecera();
}
function aplicarVersionNueva() {
  if (!S.versionNueva || S.ticket.length || S.flujo || !$('velo').classList.contains('oculto')) return;
  try {
    if (SOLO_VER) {      // (21/12) la de ver toma cada version nueva (puede haber varias en un dia): una recarga por minuto como mucho
      if (Date.now() - (Number(sessionStorage.getItem('recargadaMs')) || 0) < 60000) return;
      sessionStorage.setItem('recargadaMs', String(Date.now()));
    } else { if (sessionStorage.getItem('recargada') === '1') return; sessionStorage.setItem('recargada', '1'); }
  } catch (e) {}
  location.reload();
}
// (W4b) el letrero del sitio (la franja de arriba del todo, con la cabecera pegada debajo) y, con la direccion fija, sin casilla para escribirla
function pintarPerfil() {
  const t = PERFIL.letrero || '', e = $('perfil');
  e.textContent = t; ver(e, !!t);
  document.documentElement.style.setProperty('--perfil-alto', t ? '16px' : '0px');
  if (PERFIL.servidor) ver($('cfgUrlCaja'), false);      // la direccion fija no se escribe ni se ensena: sale solo de PERFIL.servidor
}
// (W4b) en el sitio de la tienda la direccion es la del SITIO: un aparato preparado (o esperando su permiso) con otra pasa a esa
async function servidorFijo() {
  if (S.cfg && S.cfg.url !== PERFIL.servidor) { S.cfg.url = PERFIL.servidor; S.meta.cfg = S.cfg; try { await DB.metaSet({ cfg: S.cfg }); } catch (e) {} }
  const e = S.meta.esperando;
  if (e && e.url && e.url !== PERFIL.servidor) { e.url = PERFIL.servidor; try { await DB.metaSet({ esperando: e }); } catch (x) {} }
}
async function iniciar() {
  if ('serviceWorker' in navigator && !window.__sinSW) {
    let habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').then(reg => { if (navigator.onLine) reg.update().catch(() => {}); }).catch(() => {});
    navigator.serviceWorker.ready.then(() => { S.sw = true; pedirVersionSW(); }).catch(() => {});
    // (28/12) 'habia = true': el primer cambio de una pagina abierta SIN sw (la primera vez de un aparato) es su propio sw tomando el mando y no
    // recarga; los siguientes ya son versiones nuevas. Antes esa pagina no tomaba ninguna hasta que se cerraba y se volvia a abrir.
    navigator.serviceWorker.addEventListener('controllerchange', () => { pedirVersionSW(); if (!habia) { habia = true; return; } S.versionNueva = true; aplicarVersionNueva(); });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { S.persistente = !!p; }).catch(() => {});
  $('cfgGuardar').addEventListener('click', guardarConfig);
  $('espProbar').addEventListener('click', () => preguntarEspera(true));      // (W4.0) la espera del permiso
  $('espVolver').addEventListener('click', dejarEspera);
  $('caja').addEventListener('input', pintarSug);
  $('caja').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); alTicketPorCodigo($('caja').value); } });
  $('btnEscanear').addEventListener('click', () => escanear(cod => { if (!alTicketPorCodigo(cod)) aviso('No está en el catálogo: ' + cod); }));
  $('camCerrar').addEventListener('click', cerrarCamara);
  $('btnMas').addEventListener('click', abrirMas);
  $('btnCobrar').addEventListener('click', abrirCobrar);
  $('cabVend').addEventListener('click', () => {
    if (SOLO_VER || !ventaSePuede()) return;
    if (sinTurno()) { if (S.ticket.length) aviso('Termina o vacía el ticket antes de cambiar de vendedora'); else elegirVendedora(); return; }      // (24/12) sin turno: el boton solo cambia quien vende
    if (S.vendedora) fTurno(); else elegirVendedora();
  });
  $('cabMandar').addEventListener('click', () => { if (SOLO_VER) { actualizarVer(true); return; } mandar(true); bajar(true); if (SOLO_INV) { invMandar(true); invConsultar(); } });
  $('bCaja').addEventListener('input', pintarRes); $('bCat').addEventListener('change', pintarRes); $('bProv').addEventListener('change', pintarRes);
  document.querySelectorAll('#pestanas button').forEach(b => b.addEventListener('click', () => { const v = b.getAttribute('data-v'); if (SOLO_VER) { if (v === 'vHoy' || v === 'vCaja' || v === 'vMetas' || v === 'vRes') { verVista(v); pintarTodo(); } return; } if ((v === 'vHoy' || v === 'vCaja') && !S.vendedora) elegirVendedora(); else if ((v === 'vSue' || v === 'vRes') && S.cfg && !invCred()) invEntrar().then(() => { if (invCred()) verVista(v); }); else if (v === 'vInv' && S.cfg && !invCred()) invEntrar(); /* (W3.2) en modo prueba la pestana sale sin clave puesta: entrar la pone */ else { verVista(v); if (v === 'vHoy' || v === 'vCaja') pintarTodo(); if (v === 'vCat') abrirCatalogo(); } }));
  $('catAbrir').addEventListener('click', abrirCatalogo);      // (CAT)
  $('quienGerencia').addEventListener('click', invEntrar);
  sueIniciar();      // (31/12) Sueldos
  rvIniciar();       // (1/1) el Resumen de ventas
  invIniciar();                                             // los botones de Inventario (22/11)
  $('velo').addEventListener('click', e => { if (e.target === $('velo') && !S.guardando) cerrarHoja(); });
  window.addEventListener('online', () => { pintarCabecera(); mandar(); bajar(); invAlVolver(); if (S.espera) preguntarEspera(false); if (S.permiso) pedirPermiso(); });
  window.addEventListener('offline', pintarCabecera);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cerrarCamara(); else { if (S.espera) preguntarEspera(false); if (!S.cfg) return; pintarTodo(); mandar(); if (SOLO_VER) { if (Date.now() - (S.meta.bajadoMs || 0) > (window.__verAlVolverMs || VER_AL_VOLVER_MS)) actualizarVer(false); } else if (Date.now() - (S.meta.bajadoMs || 0) > BAJAR_CADA_MS) bajar(); invAlVolver(); if (S.permiso) pedirPermiso(); } });
  setInterval(() => {
    if (S.cfg && S.filas.some(f => f.estado === 'pendiente')) mandar();
    aplicarVersionNueva();
    if (S.cfg && S.permiso && S.permiso.estado !== 'OTRA' && S.permiso.estado !== 'RARO' && !S.pidiendo && !S.permisoT) pedirPermiso();      // (W4.0) por si la pregunta del permiso se quedo sin programar (lo que no se arregla preguntando, solo con su boton)
    if (S.cfg && !ventaSePuede() && (vistaAbierta('vHoy') || vistaAbierta('vBuscar') || vistaAbierta('vCat') || vistaAbierta('vCaja') || vistaAbierta('vMetas') || vistaAbierta('vQuien'))) alCambiarPermisos();   // dejo de vender con una hoja abierta
    if (S.cfg && S.diaPintado !== hoy() && (vistaAbierta('vHoy') || vistaAbierta('vCaja') || vistaAbierta('vMetas'))) pintarTodo();     // paso la medianoche con la pantalla abierta
    if (S.cfg && S.verDia && diaVista() === hoy()) pintarTodo();      // (22/12) el dia anterior que se miraba en la tienda vuelve solo a hoy
  }, MIRAR_CADA_MS);
  setInterval(() => { if (S.cfg && !document.hidden && !SOLO_VER) { bajar(); renovarPantallaCada(window.__pantallaCadaMs || PANTALLA_CADA_MS); } }, window.__bajarCadaMs || BAJAR_CADA_MS);      // (SUP) la de ver lleva su propio ritmo (abajo); (28/12) y mira si hay pantalla nueva
  if (catTiene()) {      // (28/12) el catalogo con fotos, guardado en el aparato: se mira lo que hay y, con red, se baja o se pone al dia
    catMirar().then(() => setTimeout(() => catGuardar(true), window.__catArranqueMs || CAT_ARRANQUE_MS)).catch(() => {});
    setInterval(() => { if (!document.hidden) catGuardar(true); }, window.__catTicMs || 5 * 60000);
    window.addEventListener('online', () => setTimeout(() => catGuardar(true), 5000));
  }
  if (SOLO_VER) {      // (SUP)
    document.body.classList.add('soloVer');
    $('vConfig').querySelector('h1').textContent = 'Preparar este aparato para ver';
    $('cabTienda').addEventListener('click', abrirTiendas);      // (SUP, 24/12) con varias tiendas que ver, el nombre es el boton
    $('cabTienda').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirTiendas(); } });
    setInterval(() => { if (S.cfg && !document.hidden && !S.permiso && !S.espera) actualizarVer(false); }, window.__verCadaMs || VER_CADA_MS);
  }
  if (SOLO_INV) {      // (INV)
    document.body.classList.add('soloInv');
    S.sinDia = true;      // el dia de la tienda no es cosa suya: no se pide nunca
    $('vConfig').querySelector('h1').textContent = 'Preparar este aparato para inventario';
    $('vConfig').querySelector('p.pie').textContent = 'Se hace una sola vez y con red. El aparato pide permiso; David lo aprueba en su lista y le pone su gerente: no hay claves que escribir.';
    const lt = document.querySelector('label[for="cfgTienda"]'); if (lt) lt.textContent = 'Tienda (una de tu región: de ahí salen las zonas)';
  }
  pintarPerfil();      // (W4b)
  try { if (SOLO_VER) await elegirMemoriaVer(); await cargar(); }      // (SUP, 24/12) antes de leer nada: la memoria de la tienda que se mira
  catch (e) {
    S.grave = 'Esta tablet no deja guardar datos (' + (e && (e.name || e.message)) + '). No vendas aquí: usa la hoja y avisa a gerencia.';
    pintarFranjas(); window.__listo = true; return;
  }
  if (PERFIL.servidor) await servidorFijo();      // (W4b)
  if (!S.cfg && S.meta.esperando && S.meta.esperando.url && S.meta.esperando.dispositivo) {      // (W4.0) se quedo esperando su permiso
    await ponerEspera(S.meta.esperando, 'PENDIENTE', '', '');
    preguntarEspera(true);
  }
  else if (!S.cfg) { if (window.__extremoLocal) $('cfgUrl').value = 'demo'; verVista('vConfig'); }
  else if (!ventaSePuede()) soloInventario();
  else if (!S.vendedora) elegirVendedora();
  else { verVista('vHoy'); pintarTodo(); }
  if (S.cfg) { mandar(); bajar(); invAlVolver(); }
  try { sessionStorage.removeItem('recargada'); } catch (e) {}
  if (SOLO_VER) { try { const av = sessionStorage.getItem('verAviso'); if (av) { sessionStorage.removeItem('verAviso'); aviso(String(av).slice(0, 160), 8000); } } catch (e) {} }      // (SUP, 24/12)
  window.__listo = true;
}
// Para las simulaciones (no cambia nada de la pantalla):
window.__estado = () => ({
  perfil: PERFIL.letrero, servidorFijo: !!PERFIL.servidor, url: S.cfg ? S.cfg.url : '', soloVer: SOLO_VER, soloInv: SOLO_INV, sinDia: !!S.sinDia,      // (W4b) (SUP) (INV)
  cfg: S.cfg && { tienda: S.cfg.tienda, dispositivo: S.cfg.dispositivo }, marca: marca(), vendedora: S.vendedora && S.vendedora.nombre,
  pend: S.filas.filter(f => f.estado === 'pendiente').length, enviadas: S.filas.filter(f => f.estado === 'enviada' && !f.deFuera).length,
  rechazadas: S.filas.filter(f => f.estado === 'rechazada').length, total: S.filas.filter(f => !f.deFuera).length, sello: S.meta.sello, catalogoN: S.meta.catalogoN,
  ticket: S.ticket.length, error: S.error, fallo: S.fallo || '', parado: S.parado, intentos: S.intentos, enviando: S.enviando, desfase: S.desfase, reloj: S.relojFila,
  grave: S.grave || '', versionVieja: S.versionVieja, sw: S.sw, persistente: S.persistente, enLinea: navigator.onLine, vivo: S.meta.vivo || null,
  turno: S.vendedora ? turnoDe(S.vendedora.nombre).estado : '', caja: S.cfg ? cajaHoy() : null, deFuera: S.filas.filter(f => f.deFuera).length,
  reenviadas: S.reenviadas, diaTraido: S.meta.diaTraido || null, todas: S.filas.length,
  sinClaves: !!S.meta.sinClaves, claveFija: !!(S.cfg && S.cfg.clave === N.SIN_CLAVE),     // (W3.2) el modo prueba
  // (W4.0) el alta: el modo del aparato, lo que la lista dice de el, si pide o espera permiso y si tiene secreto (el secreto, NUNCA)
  modo: S.cfg ? (S.cfg.modo || '') : '', conClave: !!(S.cfg && S.cfg.clave), lista: S.meta.lista || null, enLista: enLista(), venta: ventaSePuede(), inventario: invSePuede(),
  permiso: S.permiso ? S.permiso.estado : '', espera: S.espera ? { codigo: S.espera.dispositivo, que: S.espera.que, n: S.espera.n } : null, conSecreto: N.secretoValido(_secreto),
  tiendaLista: S.tiendaLista || '', mundoMalo: S.mundoMalo || '',      // (W4.4)
  propia: tiendaPropia(), viendoOtra: viendoOtraTienda(), verTiendas: S.meta.verTiendas || null, sueldosTiendas: S.meta.sueldosTiendas || null, memoria: DB.nombre(),      // (SUP, 24/12)
  verDia: S.verDia || '', semana: S.semana ? { lunes: S.semana.lunes, dias: Object.keys(S.semana.dias), trayendo: !!S.semana.trayendo } : null      // (22/12)
});
window.__filas = () => S.filas.filter(f => !f.deFuera).map(f => Object.assign({}, f));       // las de esta tablet
window.__filasTodas = () => S.filas.map(f => Object.assign({}, f));                          // y con las traidas de la otra
window.__traerDia = () => traerDia().then(x => { pintarTodo(); return x; });
window.__trayendo = () => S.trayendo || S.bajando;
window.__mandar = () => mandar(true);
window.__exis = () => (S.meta.exis ? { sello: S.meta.exis.sello, zonas: S.meta.exis.zonas, n: S.meta.exis.filas.length, cortes: S.meta.exis.cortes, ms: S.meta.exisMs || 0, catalogoMs: S.meta.catalogoMs || 0 } : null);   // (W4) las existencias guardadas
window.__bajar = () => bajar(true);
if (!window.__arranqueAparte) window.addEventListener('DOMContentLoaded', iniciar);     // la demo arranca por su cuenta (demo.js)
