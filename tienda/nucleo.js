/* =====================================================================================================================
   nucleo.js - EL NUCLEO DE LA PANTALLA DE VENTA (W2, bloque 2). Claude, 18/11/2026.
   Funciones puras: sin pantalla, sin red, sin memoria y sin reloj propio (la hora y el azar entran por 'ctx'). Sirve
   igual en el navegador (window.Nucleo) y en Node (require). Los numeros los pone modelo.js; aqui se decide QUE FILAS de
   ENTRADA nacen de cada cosa que hace la vendedora, que le falta a lo que escribio, como queda el dia con las filas que
   la tablet tiene guardadas y que se manda al extremo y que se hace con su respuesta.

   REGLAS (contrato W1 y lo decidido el 18/11):
   - REGISTRAR PRIMERO: una operacion son 1 o mas filas que se guardan juntas en la tablet, o ninguna. Mandarlas es aparte.
   - ENTRADA solo crece: nada se corrige ni se borra. Un ticket se anula entero (clase ANULA), el mismo dia y antes del
     Fin de caja; despues, DEVOLUCION.
   - El dia y la hora de cada fila son los del reloj de la tablet, dichos en la hora de Mexico (no en la zona que tenga
     puesta la tablet).
   - Los ids: dispositivo-tiempo-azar-linea (letras, cifras y guiones: lo que pide E5).
   - Una fila que la HOJA autonoma daria por 'falta' no se deja guardar: se dice que falta. La unica diferencia querida:
     la ENTREGA de un apartado ya pagado (saldo 0) va sin forma de pago (la hoja la pide aunque no se cobre nada).
   ===================================================================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./modelo.js'));
  else root.Nucleo = factory(root.Modelo);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  var VERSION = 'w4.5';
  var T = M.TIPO;
  var ENC = ['id', 'recibida', 'tienda', 'dispositivo', 'version', 'vendedora', 'dia', 'hora', 'reloj', 'clase', 'tipo',
             'ticket', 'nticket', 'linea', 'codigo', 'prenda', 'cantidad', 'precio', 'descuento', 'monto', 'pago', 'folio',
             'genero', 'nacionalidad', 'edad', 'notas', 'ref', 'sello'];
  var NUMEROS = ['nticket', 'linea', 'cantidad', 'precio', 'descuento', 'monto'];
  var TZ = 'America/Mexico_City';
  var MAX_TANDA = 50, MAX_LINEAS = 40, MAX_TEXTO = 500;
  var ATRASO_MS = 120000, SALTO_MS = 36 * 3600 * 1000;

  function vacio(x) { return x === undefined || x === null || x === ''; }
  function txt(x) { return vacio(x) ? '' : String(x); }
  function limpio(s) { return txt(s).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXTO); }
  /* (W4.2) lo que un objeto que llega de fuera trae PROPIO en una clave (nunca lo heredado: 'constructor', '__proto__'...) */
  function propio(o, k) { return (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)) ? o[k] : undefined; }
  /* (W3.2, 03/12; David: 'avanzar sin claves y, terminadas las pruebas, establecer la seguridad') EL MODO PRUEBA. Un servidor
     de PRUEBAS puede no pedir claves: lo dice en sus respuestas (sinClaves: true). El aparato manda entonces este texto fijo
     donde iria la clave (la de la tienda o la de gerencia). No es un secreto: un servidor con claves lo rechaza como a
     cualquier clave mala. */
  var SIN_CLAVE = 'sin-clave-modo-de-prueba-0000';
  function claveOSin(k) { var s = txt(k).trim(); return s === '' ? SIN_CLAVE : s; }
  /* lo que una respuesta dice del modo prueba: true (lo trae); false (una respuesta buena que no lo trae, o un rechazo por
     la clave: ese servidor SI pide claves); null (no dice nada: un fallo cualquiera, se queda como estaba) */
  function sinClavesDe(r) {
    if (!r || typeof r !== 'object') return null;
    if (r.sinClaves === true) return true;
    if (r.ok === true || r.error === 'clave' || r.error === 'claveG') return false;
    /* (W4.0) los rechazos que solo da la puerta de la LISTA de aparatos: ese servidor esta en modo lista, no en modo prueba */
    if (r.error === 'pendiente' || LISTA_PARAN.indexOf(r.error) >= 0) return false;
    if (r.error === 'aparato' && (r.detalle === 'sin alta' || r.detalle === 'secreto' || r.detalle === 'caducado')) return false;
    return null;
  }
  /* (W4.4, 05/12; contrato del alta v1.3) EL MUNDO DEL SERVIDOR. Cada respuesta del extremo dice de que mundo es: mundo: 'SANDBOX' o
     'PRODUCCION' (un extremo de antes no lo dice). Hay dos sitios de esta pantalla: el de PRUEBAS y el de TIENDA (el de verdad).
     El de pruebas no trabaja con el servidor de las tiendas. El de tienda solo trabaja con el: nunca con uno en modo prueba (sin
     seguridad), ni con el de pruebas, ni con uno que no diga que es el de las tiendas.
     mundoMalo(deTienda, r): '' si esa respuesta vale para ese sitio (o no es una respuesta: no dice nada); si no, lo que no casa:
     'PRODUCCION' (sitio de pruebas, servidor de las tiendas), 'PRUEBA' (sitio de tienda, servidor en modo prueba), 'SANDBOX' (sitio
     de tienda, servidor de pruebas) o 'SIN' (sitio de tienda, servidor que no dice su mundo). */
  function mundoDe(r) {
    var v = (r && typeof r === 'object') ? propio(r, 'mundo') : '', m = typeof v === 'string' ? v.trim().toUpperCase() : '';   /* solo un texto */
    return (m === 'PRODUCCION' || m === 'SANDBOX') ? m : '';
  }
  function mundoMalo(deTienda, r) {
    if (!r || typeof r !== 'object') return '';
    var m = mundoDe(r);
    if (!deTienda) return m === 'PRODUCCION' ? 'PRODUCCION' : '';
    if (r.sinClaves === true) return 'PRUEBA';
    return m === 'PRODUCCION' ? '' : (m === 'SANDBOX' ? 'SANDBOX' : 'SIN');
  }
  /* (W4.0, 05/12; contrato del ALTA POR APROBACION v1, 04/12; el v5 del extremo) EL ALTA DEL APARATO. El aparato pide permiso con su
     codigo (el 'dispositivo' de siempre) y un SECRETO que crea el mismo una vez, al azar: 32 bytes en base64url, 43 letras de
     A-Z, a-z, 0-9, guion y guion bajo. Se guarda en el aparato, no se ensena nunca y va en el cuerpo de cada llamada. */
  var SECRETO_RE = /^[A-Za-z0-9_-]{43}$/;
  var B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function secretoValido(s) { return typeof s === 'string' && SECRETO_RE.test(s); }
  /* bytes: 32 numeros enteros de 0 a 255 (los da el navegador: crypto.getRandomValues). '' si no son 32 bytes de verdad. */
  function secretoNuevo(bytes) {
    var out = '', i, n;
    if (!bytes || bytes.length !== 32) return '';
    for (i = 0; i < 32; i++) { n = bytes[i]; if (typeof n !== 'number' || !(n >= 0 && n <= 255) || Math.floor(n) !== n) return ''; }
    for (i = 0; i < 30; i += 3) {
      n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64URL.charAt((n >> 18) & 63) + B64URL.charAt((n >> 12) & 63) + B64URL.charAt((n >> 6) & 63) + B64URL.charAt(n & 63);
    }
    n = (bytes[30] << 16) | (bytes[31] << 8);   /* los dos ultimos bytes: tres letras, sin relleno */
    return out + B64URL.charAt((n >> 18) & 63) + B64URL.charAt((n >> 12) & 63) + B64URL.charAt((n >> 6) & 63);
  }
  /* LO QUE DICE LA RESPUESTA DE 'alta': { modo, estado, tienda, venta, gerente, detalle, error }
     modo 'prueba': un servidor de pruebas sin claves (ok y sinClaves): se entra como en la W3.2.
     modo 'lista': el alta por aprobacion. estado: 'ACTIVO' (entra), 'PENDIENTE' (espera a que David lo apruebe), 'BLOQUEADO',
       'CADUCADO', 'OTRA' (ese codigo ya tiene otra alta: otro secreto), 'LLENO' (demasiadas solicitudes: 'altas'), 'CERRADAS' ((W4.1; contrato v1.2) 'altas' con el detalle
       'altas cerradas': David no ha abierto las altas de esa tienda; nada escrito, y se sigue preguntando) y 'RARO' (otro
       rechazo por el aparato, con su detalle). tienda, venta y gerente: los de su fila (solo con su secreto).
     modo 'claves': este servidor pide las claves de antes ('modo') o todavia no conoce el alta ('op').
     modo 'fallo': no contesto o no se entiende (error: lo que dijo). */
  var ALTA_ESTADOS = ['ACTIVO', 'PENDIENTE', 'BLOQUEADO', 'CADUCADO'];
  function altaDe(r) {
    var out = { modo: 'fallo', estado: '', tienda: '', venta: true, gerente: '', detalle: '', error: '' };
    if (!r || typeof r !== 'object') { out.error = 'sin respuesta'; return out; }
    out.detalle = txt(r.detalle);
    if (r.ok === true) {
      if (r.sinClaves === true) { out.modo = 'prueba'; out.estado = 'ACTIVO'; return out; }
      var e = txt(r.estado).trim().toUpperCase();
      if (ALTA_ESTADOS.indexOf(e) < 0) { out.error = 'estado ' + (e || 'vacio'); return out; }
      out.modo = 'lista'; out.estado = e; out.tienda = txt(r.tienda).trim(); out.venta = r.venta !== false; out.gerente = txt(r.gerente).trim();
      return out;
    }
    var err = txt(r.error) || 'rechazo';
    if (err === 'modo' || err === 'op') { out.modo = 'claves'; return out; }
    if (err === 'altas') { out.modo = 'lista'; out.estado = out.detalle === 'altas cerradas' ? 'CERRADAS' : 'LLENO'; return out; }
    if (err === 'aparato') {
      out.modo = 'lista';
      out.estado = out.detalle.indexOf('otra alta') >= 0 ? 'OTRA' : out.detalle === 'bloqueado' ? 'BLOQUEADO' : out.detalle === 'caducado' ? 'CADUCADO' : 'RARO';
      return out;
    }
    out.error = err;
    return out;
  }
  /* LO QUE 'bajar' DICE DEL APARATO EN MODO LISTA (tambien cuando contesta 'igual'): null si la respuesta no es de modo lista;
     si lo es, { venta: puede vender, gerente: la etiqueta de su gerente o '' }. */
  /* (SUP, 24/12) LA SUPERVISION CON VARIAS TIENDAS. 'alta' y 'bajar' pueden decir que tiendas puede VER este aparato ('verTiendas':
     nombres). Lo que llega es dato: solo textos de 1 a 40 letras, en una linea, sin repetir y 12 como mucho. null = la respuesta
     no lo dice (se deja lo que hubiera); [] = lo dice y no hay ninguna de mas. */
  function verTiendasDe(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.verTiendas)) return null;
    var out = [], visto = Object.create(null);
    r.verTiendas.forEach(function (x) {
      if (typeof x !== 'string') return;
      var t = x.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!t || t.length > 40 || visto[t] || out.length >= 12) return;
      visto[t] = true; out.push(t);
    });
    return out;
  }
  /* el sufijo de la memoria (base de datos del aparato) de una tienda que se mira: minusculas sin acentos, letras y numeros unidos
     por guiones. '' si no sale nada que sirva: esa tienda no se puede mirar */
  function sufijoTienda(nombre) {
    var s = typeof nombre === 'string' ? nombre : '';
    if (s.normalize) s = s.normalize('NFD');
    s = s.replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s.length > 40 ? '' : s;
  }
  /* las tiendas que ofrece el selector: la del aparato la primera y detras las demas de la lista. Se quedan fuera las que no dan
     sufijo y las que darian el MISMO sufijo que otra anterior (o que la del aparato): dos tiendas no comparten memoria nunca */
  function tiendasParaVer(propia, lista) {
    var p = typeof propia === 'string' ? propia : '', out = p ? [p] : [], usados = Object.create(null);
    if (!p) return out;
    usados[sufijoTienda(p)] = true;
    (Array.isArray(lista) ? lista : []).forEach(function (t) {
      if (typeof t !== 'string' || t === p) return;
      var s = sufijoTienda(t);
      if (!s || usados[s]) return;
      usados[s] = true; out.push(t);
    });
    return out;
  }
  /* (SUELDOS, 1/1) En modo lista, 'alta' y 'bajar' pueden decir de que tiendas ve los SUELDOS el gerente de este aparato ('sueldosTiendas':
     nombres; lo escribe David en su lista). Es dato, como 'verTiendas': null = la respuesta no lo dice (se deja lo que hubiera); [] = lo
     dice y no ve ninguna. Con eso la pagina de Inventario ensena o no su pestana Sueldos; quien entra de verdad lo decide el servidor. */
  function sueldosTiendasDe(r) { return r && typeof r === 'object' && Array.isArray(r.sueldosTiendas) ? verTiendasDe({ verTiendas: r.sueldosTiendas }) : null; }
  function listaDe(r) {
    if (!r || typeof r !== 'object' || r.ok !== true || r.lista !== true) return null;
    return { venta: r.venta !== false, gerente: txt(r.gerente).trim() };
  }
  /* UNA RESPUESTA QUE DICE QUE AL APARATO LE FALTA EL PERMISO DE LA LISTA (cualquier llamada, en modo lista): '' (no es eso), 'PIDE' (no
     esta en la lista, o su permiso caduco: hay que pedir el alta), 'PENDIENTE' (David aun no lo aprueba) o 'FALTA' (aprobado, pero sin
     Venta ni Gerente). Un 'aparato' bloqueado o con otro secreto NO es esto: eso no se arregla pidiendo. */
  function faltaPermiso(r) {
    if (!r || typeof r !== 'object' || r.ok === true) return '';
    var d = txt(r.detalle);
    if (r.error === 'pendiente') return d.indexOf('falta') >= 0 ? 'FALTA' : 'PENDIENTE';
    if (r.error === 'aparato' && (d === 'sin alta' || d === 'caducado')) return 'PIDE';
    return '';
  }
  /* la 'clave' con la que quedan atados los movimientos de inventario de un aparato en modo lista: no hay clave de gerencia,
     es el gerente que David le puso (con otro gerente, lo de antes ni se manda ni se pregunta, como con otra clave) */
  function claveDeLista(gerente) { var g = txt(gerente).trim(); return g ? 'L|' + g : ''; }
  /* ERRORES DEL MODO LISTA que dicen que el servidor NO escribio nada y que no se arreglan reintentando sin que alguien haga algo:
     'tienda' (el aparato esta dado de alta en otra tienda), 'soloInventario' (no tiene permiso de venta), 'sinGerente' (no tiene
     gerente o no esta activa), 'altas'. 'pendiente' (David aun no lo aprobo, o lo puso otra vez en espera) tampoco escribe nada,
     pero SI se reintenta sola: en cuanto David lo aprueba, lo guardado sale. */
  var LISTA_PARAN = ['tienda', 'soloInventario', 'sinGerente', 'altas'];
  /* (David, 29/12) VENTA DE OTRA VENDEDORA: lo que queda en las Notas de la primera fila del ticket, delante del nombre de quien lo cobro */
  var MARCA_COBRO = 'cobr\u00f3: ';
  var SIN_PROVEEDOR = 'no se sabe';   /* lo que va tras 'proveedor: ' en las notas de una venta sin codigo cuando no se eligio ninguno */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function num(x) {   /* lo tecleado -> numero, o NaN */
    if (typeof x === 'number') return isFinite(x) ? x : NaN;
    var s = txt(x).trim().replace(/^\$\s*/, '').replace(/,/g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    return parseFloat(s);
  }
  function entero(x) { var n = num(x); return (isFinite(n) && n === Math.floor(n)) ? n : NaN; }
  function sinAcentos(s) {
    var t = txt(s).toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return t;
  }
  function enumerar(xs) {
    if (xs.length <= 1) return xs.join('');
    return xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];
  }

  /* --------------------------------------------------------------------------------------------- la hora y los ids */
  /* { dia: 'AAAA-MM-DD', hora: 'HH:MM:SS' } de un instante, en la hora de Mexico */
  function fechaMx(ms) {
    var o = {};
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
                                         minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(ms)).forEach(function (x) { o[x.type] = x.value; });
      return { dia: o.year + '-' + o.month + '-' + o.day, hora: (o.hour === '24' ? '00' : o.hour) + ':' + o.minute + ':' + o.second };
    } catch (e) {   /* sin Intl: UTC-6, la hora de Mexico todo el ano desde 2022 */
      var u = new Date(ms - 6 * 3600000);
      return { dia: u.getUTCFullYear() + '-' + p2(u.getUTCMonth() + 1) + '-' + p2(u.getUTCDate()),
               hora: p2(u.getUTCHours()) + ':' + p2(u.getUTCMinutes()) + ':' + p2(u.getUTCSeconds()) };
    }
  }
  /* 'ok', 'atrasado' (la hora va mas de 2 min por detras de la ultima fila guardada) o 'salto' (mas de 36 h por delante) */
  function reloj(ultimoMs, ms) {
    if (!ultimoMs) return 'ok';
    if (ms < ultimoMs - ATRASO_MS) return 'atrasado';
    if (ms > ultimoMs + SALTO_MS) return 'salto';
    return 'ok';
  }
  /* lo que la tablet va por delante (+) o por detras (-) del servidor, en minutos; null si la hora del servidor no vale */
  function desfaseMin(horaServidor, ms) {
    var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(txt(horaServidor));
    if (!m) return null;
    var f = fechaMx(ms);
    var a = Date.UTC(+f.dia.slice(0, 4), +f.dia.slice(5, 7) - 1, +f.dia.slice(8, 10), +f.hora.slice(0, 2), +f.hora.slice(3, 5), +f.hora.slice(6, 8));
    var b = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    return Math.round((a - b) / 60000);
  }
  function nuevoDispositivo(azar) {   /* 6 letras o cifras, sin las que se confunden */
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 6; i++) s += abc.charAt(Math.floor(azar() * abc.length) % abc.length);
    return s;
  }
  function azar4(azar) {
    var abc = 'abcdefghijkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < 4; i++) s += abc.charAt(Math.floor(azar() * abc.length) % abc.length);
    return s;
  }
  /* el id de una operacion (un ticket o un hecho): dispositivo-tiempo-azar; sus filas, con '-linea' */
  function idOperacion(ctx) { return ctx.dispositivo + '-' + Math.floor(ctx.ms).toString(36) + '-' + (ctx.azar || 'aaaa'); }

  /* ------------------------------------------------------------------------------------------------ la fila comun */
  /* ctx: { tienda, etqTienda, dispositivo, marca, version, vendedora, etqVendedora, sello, cat (Map de Modelo.indice),
            ms (el instante), ultimoMs (el de la ultima fila guardada), azar (4 letras) } */
  function comun(ctx, clase, tipo) {
    var f = fechaMx(ctx.ms);
    return { id: '', recibida: '', tienda: txt(ctx.tienda), dispositivo: txt(ctx.dispositivo), version: txt(ctx.version || VERSION),
             vendedora: txt(ctx.vendedora), dia: f.dia, hora: f.hora, reloj: reloj(ctx.ultimoMs, ctx.ms), clase: clase, tipo: tipo,
             ticket: '', nticket: '', linea: '', codigo: '', prenda: '', cantidad: '', precio: '', descuento: '', monto: '', pago: '',
             folio: '', genero: '', nacionalidad: '', edad: '', notas: '', ref: '', sello: txt(ctx.sello) };
  }
  function hecho(ctx, clase, tipo, extra) {
    var f = comun(ctx, clase, tipo), k;
    f.id = idOperacion(ctx) + '-0';
    for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) f[k] = extra[k];
    return f;
  }
  /* las lineas de un ticket: tk = { id, nticket, desde (lineas que ya tiene), cliente } */
  function lineas(ctx, tk, defs) {
    return defs.map(function (d, i) {
      var f = comun(ctx, 'LINEA', d.tipo);
      f.ticket = tk.id; f.nticket = tk.nticket; f.linea = (tk.desde || 0) + i + 1; f.id = tk.id + '-' + f.linea;
      f.codigo = txt(d.codigo); f.prenda = txt(d.prenda);
      f.cantidad = d.cantidad === undefined ? 1 : d.cantidad;
      f.precio = d.precio === undefined ? 0 : d.precio;
      f.descuento = d.descuento === undefined ? 0 : d.descuento;
      f.monto = M.monto(d.tipo, f.cantidad, f.precio, f.descuento);
      f.pago = txt(d.pago); f.folio = txt(d.folio); f.notas = limpio(d.notas);
      var c = tk.cliente || {};
      f.genero = txt(c.genero); f.nacionalidad = txt(c.nacionalidad); f.edad = txt(c.edad);
      return f;
    });
  }
  /* el ticket de una operacion: nuevo (con el numero que toca) o uno del dia al que se anade */
  function ticketDe(ctx, b) {
    if (b.ticket && b.ticket.id) {
      return { id: b.ticket.id, nticket: b.ticket.nticket, desde: b.ticket.lineas || 0, cliente: b.cliente || b.ticket.cliente || null, anadido: true };
    }
    return { id: idOperacion(ctx), nticket: b.nticket, desde: 0, cliente: b.cliente || null, anadido: false };
  }
  function conObs(filas, obs) {   /* la observacion, en las Notas de la primera fila, junto a las que ya tenga */
    var o = limpio(obs);
    if (o && filas.length) filas[0].notas = limpio(filas[0].notas ? filas[0].notas + ' / ' + o : o);
    return filas;
  }
  function fin(faltas, filas, extra) {
    var r = { ok: faltas.length === 0, faltas: faltas, filas: faltas.length ? [] : filas, texto: faltas.length ? 'Falta ' + enumerar(faltas) + '.' : '' };
    for (var k in (extra || {})) r[k] = extra[k];
    return r;
  }

  /* ------------------------------------------------------------------------------------------------- lo que falta */
  function faltaCliente(c) {
    var f = [];
    c = c || {};
    if (!txt(c.genero)) f.push('el genero');
    if (!txt(c.nacionalidad)) f.push('la nacionalidad');
    if (!txt(c.edad)) f.push('la edad');
    return f;
  }
  function formaDeCobro(forma) { return M.FORMAS_COBRO.indexOf(txt(forma)) >= 0; }
  function faltaForma(forma, etq) {
    if (!txt(forma)) return [etq || 'la forma de pago'];
    if (forma === 'Mixto') return ['una forma de pago de verdad (Mixto es solo para una VENTA)'];
    if (!formaDeCobro(forma)) return ['una forma de pago de la lista'];
    return [];
  }
  /* (W4.5; David 12/12) LO QUE PIDE UNA FORMA DE COBRO ADEMAS DEL DINERO: la tarjeta de regalo, su FOLIO (3 letras o cifras como
     minimo); la transferencia internacional ('Wise' en las filas), su DETALLE (5 como minimo). formas: las formas usadas (la de la
     operacion, o las partes de un Mixto); x: { folio, detalle }. Devuelve { faltas, notas (lo que va a las Notas de la fila) }.
     Sin x (undefined: quien llama es de antes de la W4.5, como los casos del oraculo) no pide nada. */
  var PAGO_PIDE = [
    { forma: 'Tarjeta regalo', campo: 'folio', min: 3, falta: 'el folio de la tarjeta de regalo (3 letras o numeros como minimo)', etq: 'Tarjeta de regalo' },
    { forma: 'Wise', campo: 'detalle', min: 5, falta: 'el detalle de la transferencia internacional (5 letras o numeros como minimo)', etq: 'T. internacional' }];
  function letrasYCifras(s) { return (sinAcentos(s).match(/[a-z0-9]/g) || []).length; }
  function pagoPide(formas, x) {
    var out = { faltas: [], notas: '' }, partes = [];
    if (x === undefined || x === null) return out;
    PAGO_PIDE.forEach(function (p) {
      if ((formas || []).indexOf(p.forma) < 0) return;
      var v = limpio(x[p.campo]);
      if (letrasYCifras(v) < p.min) out.faltas.push(p.falta); else partes.push(p.etq + ': ' + v);
    });
    out.notas = partes.join(' / ');
    return out;
  }
  function obsCon(notasPago, obs) { var a = limpio(notasPago), b = limpio(obs); return a && b ? a + ' / ' + b : (a || b); }
  function conClientaEnNotas(s) {   /* dos letras y siete cifras: el nombre y el telefono */
    var t = txt(s);
    return (sinAcentos(t).match(/[a-z]/g) || []).length >= 2 && (t.match(/\d/g) || []).length >= 7;
  }
  /* una prenda con codigo: { art, cantidad, precio (el tecleado, o el del catalogo), faltas } */
  function prenda(ctx, d, etq) {
    var f = [], art = vacio(d.codigo) ? null : M.buscar(ctx.cat, d.codigo);
    var cant = d.cantidad === undefined ? 1 : entero(d.cantidad);
    var precio = vacio(d.precio) ? (art ? M.precioDe(art) : 0) : num(d.precio);
    if (!art) f.push((etq || 'la prenda') + ' (elige una del catalogo)');
    if (!(cant >= 1)) f.push('la cantidad de ' + (etq || 'la prenda'));
    if (!(precio > 0)) f.push('el precio de ' + (art ? M.prendaDe(art) : (etq || 'la prenda')));
    return { art: art, cantidad: cant, precio: precio, faltas: f };
  }

  /* ---------------------------------------------------------------------------------------------- las operaciones */
  /* VENTA: b = { lineas: [{ codigo | prenda, cantidad, precio, descuento, notas, proveedor }], pago: { forma, partes:
     [{ forma, monto }] }, cliente: { genero, nacionalidad, edad }, obs, nticket | ticket: { id, nticket, lineas, cliente } } */
  function venta(ctx, b) {
    var f = [], defs = [], total = 0;
    var ls = b.lineas || [], pago = b.pago || {}, tk = ticketDe(ctx, b);
    /* (David, 29/12 20:57) VENTA DE OTRA VENDEDORA DE LA MISMA TIENDA: la que atendio a la clienta ('vuelvo mas tarde') y aviso. b.ventaDe = su
       nombre, que tiene que estar en b.vendedoras (la lista de la tienda). Las filas del ticket van a SU nombre (asi cuenta en sus metas y
       en su comision) y en las Notas de la primera queda quien lo cobro ('cobro: X'), detras de las notas de la linea y delante de la
       observacion. Solo en un ticket NUEVO. Sin ventaDe, o si es la misma que cobra, todo queda como antes. */
    var cobra = txt(ctx.vendedora), de = txt(b.ventaDe).replace(/\s+/g, ' ').trim(), deOtra = !!de && de !== cobra;
    if (deOtra) {
      if (tk.anadido) f.push('cobrarlo en un ticket nuevo (a un ticket que ya existe no se le cambia de quien es)');
      else if ((b.vendedoras || []).indexOf(de) < 0) f.push('una vendedora de esta tienda (' + de + ' no esta en la lista)');
      else if (!cobra) f.push('quien cobra (elige tu nombre)');
    }
    if (!ls.length) f.push('una prenda en el ticket');
    ls.forEach(function (l, i) {
      var art = vacio(l.codigo) ? null : M.buscar(ctx.cat, l.codigo);
      var nombre = art ? M.prendaDe(art) : limpio(l.prenda);
      var cant = l.cantidad === undefined ? 1 : entero(l.cantidad);
      var precio = vacio(l.precio) ? (art ? M.precioDe(art) : 0) : num(l.precio);
      var desc = vacio(l.descuento) ? 0 : num(l.descuento);
      var etq = nombre || ('la prenda ' + (i + 1));
      if (!nombre) f.push('la prenda ' + (i + 1) + ' (su codigo o su nombre)');
      if (!(cant >= 1)) f.push('la cantidad de ' + etq);
      if (!(precio > 0)) f.push('el precio de ' + etq);
      if (!(desc >= 0)) f.push('un descuento que valga en ' + etq);
      var notas = limpio(l.notas);
      /* (contrato v3, 5 i) LA MARCA DE LA VENTA SIN CODIGO: sus notas empiezan SIEMPRE por 'proveedor: ' (por eso la reconoce el corte);
         si la vendedora no eligio ninguno, 'proveedor: no se sabe' */
      if (!art) notas = limpio('proveedor: ' + (limpio(l.proveedor) || SIN_PROVEEDOR) + (notas ? ' / ' + notas : ''));
      var d = { tipo: T.VENTA, codigo: art ? art.codigo : limpio(l.codigo), prenda: nombre, cantidad: cant, precio: precio, descuento: desc,
                pago: txt(pago.forma), notas: notas };
      if (f.length === 0) total += M.monto(T.VENTA, cant, precio, desc);
      defs.push(d);
    });
    total = M.red2(total);
    if (!tk.anadido) f = f.concat(faltaCliente(b.cliente));
    else if (!tk.cliente || faltaCliente(tk.cliente).length) f.push('los datos de la clienta del ticket');
    if (!txt(pago.forma)) f.push('la forma de pago');
    else if (M.PAGOS.indexOf(pago.forma) < 0) f.push('una forma de pago de la lista');
    else if (pago.forma === 'Mixto') {
      var partes = (pago.partes || []).filter(function (p) { return txt(p.forma) || !vacio(p.monto); }), suma = 0;
      if (partes.length < 2) f.push('al menos dos partes en el Mixto');
      partes.forEach(function (p, i) {
        var m = num(p.monto);
        if (!formaDeCobro(p.forma)) f.push('la forma de la parte ' + (i + 1) + ' del Mixto');
        if (!(m > 0)) f.push('el monto de la parte ' + (i + 1) + ' del Mixto'); else suma += m;
        defs.push({ tipo: T.PAGO, cantidad: 1, precio: m, descuento: 0, pago: txt(p.forma) });
      });
      suma = M.red2(suma);
      if (partes.length >= 2 && f.length === 0 && suma !== total) f.push('que las partes del Mixto sumen ' + M.dinero(total) + ' (suman ' + M.dinero(suma) + ')');
    }
    var ppV = pagoPide(pago.forma === 'Mixto' ? (pago.partes || []).map(function (p) { return txt(p.forma); }) : [txt(pago.forma)], b.pagoExtra);   /* (W4.5) */
    f = f.concat(ppV.faltas);
    if (defs.length > MAX_LINEAS) f.push('un ticket de ' + MAX_LINEAS + ' filas como mucho (partelo en dos)');
    if (f.length) return fin(f, []);
    var ctxV = ctx;
    if (deOtra) { ctxV = {}; for (var kV in ctx) if (Object.prototype.hasOwnProperty.call(ctx, kV)) ctxV[kV] = ctx[kV]; ctxV.vendedora = de; }
    var filasV = lineas(ctxV, tk, defs);
    if (deOtra) conObs(filasV, MARCA_COBRO + cobra);   /* delante de la observacion: asi no la corta el tope del texto */
    return fin([], conObs(filasV, obsCon(ppV.notas, b.obs)), { ticket: tk.id, nticket: tk.nticket, total: total, ventaDe: deOtra ? de : '' });
  }
  /* las Notas de una fila sin la marca de quien cobro (para ensenarlas: quien cobro ya se dice aparte) */
  function sinMarcaCobro(notas) { return txt(notas).replace(/(^| \/ )cobr[o\u00f3]: [^\/]+?(?= \/ |$)/, '').replace(/^ \/ /, ''); }
  /* quien COBRO un ticket que es de otra vendedora (lo dice la marca en las Notas de alguna de sus filas), o '' */
  function cobroDe(ls) {
    var out = '';
    (ls || []).forEach(function (l) {
      if (out) return;
      var m = /(?:^| \/ )cobr[o\u00f3]: ([^\/]+?)(?= \/ |$)/.exec(txt(l && l.notas));
      if (m) out = m[1].replace(/\s+/g, ' ').trim();
    });
    return out;
  }

  /* APARTADO: b = { codigo, precio (solo si el catalogo no lo trae), cliente, clienta ('nombre y telefono'), anticipo,
     forma, nticket, cuenta (el numero de apartado de este aparato hoy) } */
  function apartado(ctx, b) {
    var p = prenda(ctx, { codigo: b.codigo, cantidad: 1, precio: b.precio }, 'la pieza'), f = p.faltas.slice();
    var m = num(b.anticipo);
    f = f.concat(faltaCliente(b.cliente));
    if (!conClientaEnNotas(b.clienta)) f.push('el nombre y el telefono de la clienta (2 letras y 7 cifras)');
    var ppA = pagoPide([txt(b.forma)], b.pagoExtra);   /* (W4.5) */
    if (!(m > 0)) f.push('el anticipo'); else f = f.concat(faltaForma(b.forma, 'la forma de pago del anticipo')).concat(ppA.faltas);
    if (p.art && p.precio > 0 && m - p.precio > 0.005) f.push('un anticipo que no pase del precio (' + M.dinero(p.precio) + ')');
    if (!txt(ctx.marca)) f.push('la marca de esta tablet (abre una vez con red)');
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket, cliente: b.cliente });
    var fo = M.folio(ctx.etqTienda, fechaMx(ctx.ms).dia, ctx.etqVendedora, ctx.marca, b.cuenta);
    var fs = lineas(ctx, tk, [
      { tipo: T.APARTADO, codigo: p.art.codigo, prenda: M.prendaDe(p.art), cantidad: 1, precio: p.precio, folio: fo, notas: b.clienta },
      { tipo: T.ABONO, cantidad: 1, precio: M.red2(m), pago: b.forma, folio: fo, notas: ppA.notas }]);   /* (W4.5) el folio de la tarjeta, en la fila del dinero */
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, folio: fo, total: M.red2(m) });
  }

  /* ABONO: b = { apartado: { folio, saldo }, monto, forma, nticket, obs } */
  function abono(ctx, b) {
    var f = [], a = b.apartado, m = num(b.monto);
    if (!a || !txt(a.folio)) f.push('el folio');
    if (!(m > 0)) f.push('el importe');
    f = f.concat(faltaForma(b.forma));
    if (a && m > 0 && m - Number(a.saldo) > 0.005) f.push('un importe que no pase del saldo (' + M.dinero(Number(a.saldo) || 0) + ')');
    var ppB = pagoPide([txt(b.forma)], b.pagoExtra);   /* (W4.5) */
    f = f.concat(ppB.faltas);
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    var fs = conObs(lineas(ctx, tk, [{ tipo: T.ABONO, cantidad: 1, precio: M.red2(m), pago: b.forma, folio: a.folio }]), obsCon(ppB.notas, b.obs));
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, total: M.red2(m) });
  }

  /* ENTREGA: b = { apartado: { folio, saldo, codigo, prenda }, forma (solo si hay saldo), importe, nticket, obs }.
     (W4.5; David 12/12) EL IMPORTE SE ESCRIBE y tiene que ser el saldo: con menos no se entrega (una parte es un Abono). Si no viene
     (undefined: quien llama es de antes de la W4.5), se cobra el saldo como antes. */
  function entrega(ctx, b) {
    var f = [], a = b.apartado;
    if (!a || !txt(a.folio)) return fin(['el folio'], []);
    var saldo = M.red2(Number(a.saldo) || 0);
    if (saldo < 0) f.push('un apartado con el saldo bien (avisa a gerencia)');
    var ppE = pagoPide(saldo > 0 ? [txt(b.forma)] : [], b.pagoExtra);   /* (W4.5) */
    if (saldo > 0) {
      if (b.importe !== undefined) {
        var imp = num(b.importe);
        if (!(imp > 0)) f.push('el importe que se cobra (el saldo: ' + M.dinero(saldo) + ')');
        else if (saldo - imp > 0.005) f.push('el importe completo: faltan ' + M.dinero(M.red2(saldo - imp)) + ' para el saldo de ' + M.dinero(saldo) + ' (si paga solo una parte, es un Abono)');
        else if (imp - saldo > 0.005) f.push('un importe que no pase del saldo (' + M.dinero(saldo) + ')');
      }
      f = f.concat(faltaForma(b.forma, 'la forma de pago del saldo')).concat(ppE.faltas);
    }
    if (f.length) return fin(f, []);
    var art = vacio(a.codigo) ? null : M.buscar(ctx.cat, a.codigo);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    var fs = conObs(lineas(ctx, tk, [{ tipo: T.ENTREGA, codigo: art ? art.codigo : txt(a.codigo), prenda: art ? M.prendaDe(art) : txt(a.prenda),
                                       cantidad: 1, precio: saldo, pago: saldo > 0 ? b.forma : '', folio: a.folio }]), obsCon(ppE.notas, b.obs));
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, total: saldo });
  }

  /* CAMBIO: b = { devuelve: [{ codigo, cantidad, precio }], lleva: [{ codigo, cantidad, precio, descuento }], forma (si hay
     diferencia), cliente, nticket, obs } */
  function cambio(ctx, b) {
    var f = [], defs = [], dif = 0;
    var dv = b.devuelve || [], lv = b.lleva || [];
    if (!dv.length) f.push('la prenda que regresa');
    if (!lv.length) f.push('la prenda que se lleva');
    dv.forEach(function (d) {
      var p = prenda(ctx, d, 'la prenda que regresa'); f = f.concat(p.faltas);
      if (p.faltas.length) return;
      defs.push({ tipo: T.CAMBIO_DEVUELVE, codigo: p.art.codigo, prenda: M.prendaDe(p.art), cantidad: p.cantidad, precio: p.precio });
      dif += M.monto(T.CAMBIO_DEVUELVE, p.cantidad, p.precio, 0);
    });
    var primera = -1;
    lv.forEach(function (d) {
      var p = prenda(ctx, d, 'la prenda que se lleva'), desc = vacio(d.descuento) ? 0 : num(d.descuento); f = f.concat(p.faltas);
      if (!(desc >= 0)) f.push('un descuento que valga');
      if (p.faltas.length || !(desc >= 0)) return;
      if (primera < 0) primera = defs.length;
      defs.push({ tipo: T.CAMBIO_LLEVA, codigo: p.art.codigo, prenda: M.prendaDe(p.art), cantidad: p.cantidad, precio: p.precio, descuento: desc });
      dif += M.monto(T.CAMBIO_LLEVA, p.cantidad, p.precio, desc);
    });
    dif = M.red2(dif);
    f = f.concat(faltaCliente(b.cliente));
    /* (W4.5; David 12/12) con saldo a favor lo que falta no es 'la forma de pago': es COMO SE LE DEVUELVE */
    var ppC = pagoPide(dif !== 0 ? [txt(b.forma)] : [], b.pagoExtra);
    if (f.length === 0 && dif !== 0) f = f.concat(faltaForma(b.forma, dif < 0 ? 'como se le devuelve el saldo a favor (' + M.dinero(-dif) + ')' : 'la forma de pago de la diferencia (' + M.dinero(dif) + ')')).concat(ppC.faltas);
    if (f.length) return fin(f, [], { diferencia: dif });
    if (dif !== 0) defs[primera].pago = b.forma;
    var tk = ticketDe(ctx, { nticket: b.nticket, cliente: b.cliente });
    return fin([], conObs(lineas(ctx, tk, defs), obsCon(ppC.notas, b.obs)), { ticket: tk.id, nticket: tk.nticket, diferencia: dif, total: dif });
  }

  /* DEVOLUCION (sin cambio): b = { lineas: [{ codigo, cantidad, precio }], forma (como se devuelve el dinero), nticket, obs } */
  function devolucion(ctx, b) {
    var f = [], defs = [], total = 0;
    var ls = b.lineas || [];
    if (!ls.length) f.push('la prenda que regresa');
    ls.forEach(function (d) {
      var p = prenda(ctx, d, 'la prenda que regresa'); f = f.concat(p.faltas);
      if (p.faltas.length) return;
      defs.push({ tipo: T.DEVOLUCION, codigo: p.art.codigo, prenda: M.prendaDe(p.art), cantidad: p.cantidad, precio: p.precio, pago: txt(b.forma) });
      total += M.monto(T.DEVOLUCION, p.cantidad, p.precio, 0);
    });
    var ppD = pagoPide([txt(b.forma)], b.pagoExtra);   /* (W4.5) */
    f = f.concat(faltaForma(b.forma, 'como se devuelve el dinero')).concat(ppD.faltas);
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    return fin([], conObs(lineas(ctx, tk, defs), obsCon(ppD.notas, b.obs)), { ticket: tk.id, nticket: tk.nticket, total: M.red2(total) });
  }

  /* MOVER y RETIRO DE PRENDA: b = { codigo, cantidad, hacia: 'BODEGA' | 'TIENDA' | 'FUERA', tipos (los de la tienda), notas, nticket }.
     La fila lleva el precio de catalogo, como lo ensenaria la hoja; no es dinero (su neto de caja es 0). */
  function mover(ctx, b) {
    var f = [], tipo = b.hacia === 'BODEGA' ? T.MOVER_A_BODEGA : b.hacia === 'TIENDA' ? T.MOVER_A_TIENDA : b.hacia === 'FUERA' ? T.RETIRO_DE_PRENDA : '';
    var art = vacio(b.codigo) ? null : M.buscar(ctx.cat, b.codigo), cant = b.cantidad === undefined ? 1 : entero(b.cantidad);
    if (!tipo) f.push('hacia donde');
    else if (b.tipos && b.tipos.indexOf(tipo) < 0) f.push('un movimiento que esta tienda tenga (' + tipo + ' no esta en su lista)');
    if (!art) f.push('la pieza (elige una del catalogo)');
    if (!(cant >= 1)) f.push('la cantidad');
    if (tipo === T.RETIRO_DE_PRENDA && !limpio(b.notas)) f.push('el motivo del retiro');
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    var fs = lineas(ctx, tk, [{ tipo: tipo, codigo: art.codigo, prenda: M.prendaDe(art), cantidad: cant, precio: M.precioDe(art) || 0, notas: b.notas }]);
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, total: 0 });
  }

  /* ENTRADA o SALIDA DE EFECTIVO: b = { tipo: 'Entrada' | 'Salida', monto, concepto, detalle } */
  function efectivo(ctx, b) {
    var f = [], m = num(b.monto), con = limpio(b.concepto), det = limpio(b.detalle);
    if (b.tipo !== 'Entrada' && b.tipo !== 'Salida') f.push('si es Entrada o Salida');
    if (!(m > 0)) f.push('el monto');
    if (!con) f.push('el concepto');
    if (f.length) return fin(f, []);
    return fin([], [hecho(ctx, 'EFECTIVO', b.tipo, { monto: M.red2(m), notas: limpio(con + (det ? ': ' + det : '')) })]);
  }
  /* (28/12; David 23/12 08:19 y 27/12 14:29) LA SALIDA CON SU BOTON: 'Pago de sueldo', 'Adelanto de sueldo', 'Retiro' u 'Otra
     salida'. Sigue siendo UNA SALIDA DE EFECTIVO de siempre (clase EFECTIVO, tipo Salida): lo nuevo va en 'notas', con el
     formato acordado con el resumen de caja del CONTROL: '<que>: <quien>' y, si hay nota, ' - <nota>'. 'Otra salida' es la de
     antes: concepto escrito y detalle.
     b = { que, monto, quien, nota, concepto, detalle, vendedoras: [nombres de esta tienda] }. El sueldo y el adelanto son de una
     vendedora DE LA LISTA; el retiro lo hace cualquiera (David, 23/12 09:11: 'Todos pueden hacer retiro'): un nombre escrito. */
  var SALIDAS = ['Pago de sueldo', 'Adelanto de sueldo', 'Retiro', 'Otra salida'];
  function nombreSalida(s) { return limpio(txt(s).replace(/\s+-\s+/g, ' ').replace(/[:]/g, ' ')).slice(0, 60); }      /* ni ' - ' ni ':' dentro del nombre: son los separadores */
  function salida(ctx, b) {
    b = b || {};
    var que = txt(b.que), f = [];
    if (SALIDAS.indexOf(que) < 0) return fin(['que salida es (pago de sueldo, adelanto, retiro u otra)'], []);
    if (que === 'Otra salida') return efectivo(ctx, { tipo: 'Salida', monto: b.monto, concepto: b.concepto, detalle: b.detalle });
    var quien = nombreSalida(b.quien), nota = limpio(b.nota), deLista = que !== 'Retiro';
    if (!(num(b.monto) > 0)) f.push('el monto');
    if (!quien) f.push(deLista ? 'de quien es' : 'quien retira');
    else if (deLista && (b.vendedoras || []).indexOf(quien) < 0) f.push('una vendedora de esta tienda (' + quien + ' no esta en la lista)');
    if (f.length) return fin(f, []);
    return efectivo(ctx, { tipo: 'Salida', monto: b.monto, concepto: que, detalle: quien + (nota ? ' - ' + nota : '') });
  }
  /* lo que dice 'notas' de una salida hecha con su boton: { que, quien, nota }; que: '' si es de las escritas a mano */
  function claseSalida(notas) {
    var s = txt(notas), i, k, r;
    for (i = 0; i < 3; i++) {
      if (s.indexOf(SALIDAS[i] + ': ') === 0) {
        r = s.slice(SALIDAS[i].length + 2); k = r.indexOf(' - ');
        return { que: SALIDAS[i], quien: (k < 0 ? r : r.slice(0, k)).trim(), nota: k < 0 ? '' : r.slice(k + 3).trim() };
      }
    }
    return { que: '', quien: '', nota: '' };
  }
  /* (28/12) una 'Otra salida' cuyo concepto suena a sueldo o adelanto: se avisa UNA vez, por si era para su boton */
  function suenaASueldo(s) { return /adelant|anticip|sueldo|salario|n[oó]mina|quincena/i.test(txt(s)); }
  /* (28/12; David 27/12 14:29: 'se reste o se notifique en estos resumenes finales para hacer los pagos') LO QUE CADA VENDEDORA SACO
     DE LA CAJA CON SU BOTON, de unas filas: { '<nombre llano>': { adelantos, pagos } }. Solo las salidas de efectivo hechas con el
     boton del adelanto o del pago de sueldo (lo escrito a mano no se clasifica aqui: lo hace el CONTROL). Cada fila cuenta UNA vez
     (por su id), aunque llegue repetida. */
  function sueldosDeCaja(filas) {
    var out = Object.create(null), visto = Object.create(null);
    (filas || []).forEach(function (f) {
      if (!f || f.clase !== 'EFECTIVO' || f.tipo !== 'Salida') return;
      var c = claseSalida(f.notas), m = M.N(f.monto), id = txt(f.id);
      if ((c.que !== 'Adelanto de sueldo' && c.que !== 'Pago de sueldo') || !nombreLlano(c.quien) || !(m > 0)) return;
      if (id) { if (visto[id]) return; visto[id] = true; }
      var k = nombreLlano(c.quien), o = out[k] || (out[k] = { adelantos: 0, pagos: 0 });
      if (c.que === 'Adelanto de sueldo') o.adelantos = M.red2(o.adelantos + m); else o.pagos = M.red2(o.pagos + m);
    });
    return out;
  }
  /* TURNO: tipo ENTRADA, PAUSA, REGRESO o SALIDA. 'est' es lo que dice estadoTurno de esa vendedora: { estado: 'fuera',
     'dentro' o 'pausa', deOtroDia, cruza, cerradoSolo }.
     (David, 22/12 12:07) EL CIERRE SOLO: 'a partir de las 2 de la manana es totalmente un cierre automatico'. Un turno que sigue
     abierto de un dia anterior se da por CERRADO desde las 02:00 del dia siguiente (estado 'fuera' y cerradoSolo: la que llega
     marca su ENTRADA como cualquier dia; la hora de salida que falta la pone el sistema o gerencia). Antes de las 02:00 sigue
     siendo SU turno (cruza: el que pasa de la medianoche) y puede pausar o marcar su salida. Eso, cuando estadoTurno recibe la
     hora de ahora; sin ella, como antes (deOtroDia: SALIDA o ENTRADA nueva). */
  var PASOS = { fuera: ['ENTRADA'], dentro: ['PAUSA', 'SALIDA'], pausa: ['REGRESO', 'SALIDA'] };
  function pasosDeTurno(est) {
    var e = (est && est.estado) || 'fuera', ps = (PASOS[e] || PASOS.fuera).slice();
    if (est && est.deOtroDia && e !== 'fuera' && ps.indexOf('ENTRADA') < 0) ps.push('ENTRADA');
    return ps;
  }
  function turno(ctx, tipo, est) {
    if (['ENTRADA', 'PAUSA', 'REGRESO', 'SALIDA'].indexOf(tipo) < 0) return fin(['que hacer con el turno'], []);
    if (!txt(ctx.vendedora)) return fin(['quien eres (elige tu nombre)'], []);
    if (est && pasosDeTurno(est).indexOf(tipo) < 0) {
      var e = est.estado;
      return fin(['un paso que toque: ahora estas ' + (e === 'pausa' ? 'en pausa' : e === 'dentro' ? 'en turno' : 'fuera de turno')], []);
    }
    return fin([], [hecho(ctx, 'TURNO', tipo, {})]);
  }
  var CIERRE_SOLO_HORA = '02:00';
  function diaAntes(d) {
    var u = new Date(Date.UTC(+txt(d).slice(0, 4), +txt(d).slice(5, 7) - 1, +txt(d).slice(8, 10)) - 86400000);
    return u.getUTCFullYear() + '-' + p2(u.getUTCMonth() + 1) + '-' + p2(u.getUTCDate());
  }
  /* el turno de una vendedora en esta tablet, de su ultima fila TURNO (del dia que sea). hora = la de ahora ('HH:MM' o 'HH:MM:SS').
     (22/12, como el CT de la biblioteca) LA JORNADA ES DEL DIA DE SU ENTRADA, no del de su ultima marca: una PAUSA o un REGRESO
     pasada la medianoche no la cambia de dia (antes, con una marca asi y la salida olvidada, quedaba 'en turno' todo el dia
     siguiente). Sin ENTRADA delante (o con una SALIDA en medio), el dia de la ultima marca, como antes. Lo que devuelve: dia y hora
     son los de su ULTIMA marca, salvo en el cerrado solo, que lleva el DIA DE LA JORNADA (el de su ENTRADA). */
  function estadoTurno(filas, vendedora, hoy, hora) {
    var ms = [];
    filas.forEach(function (f, i) { if (f.clase === 'TURNO' && f.vendedora === vendedora) ms.push({ k: f.dia + ' ' + f.hora, i: i, f: f }); });
    if (!ms.length) return { estado: 'fuera', deOtroDia: false, dia: '', hora: '' };
    ms.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i; });      // por su hora; a la misma, la de mas abajo es la ultima (como antes)
    var ult = ms[ms.length - 1].f, diaJ = '';
    ms.forEach(function (m) { if (m.f.tipo === 'ENTRADA') diaJ = txt(m.f.dia); else if (m.f.tipo === 'SALIDA') diaJ = ''; });
    if (!diaJ) diaJ = txt(ult.dia);
    var e = (ult.tipo === 'ENTRADA' || ult.tipo === 'REGRESO') ? 'dentro' : ult.tipo === 'PAUSA' ? 'pausa' : 'fuera';
    if (e !== 'fuera' && hora && diaJ < txt(hoy)) {      // (22/12) el cierre solo: una jornada abierta de un dia anterior
      if (diaJ === diaAntes(hoy) && txt(hora).slice(0, 5) < CIERRE_SOLO_HORA) return { estado: e, deOtroDia: false, cruza: true, dia: ult.dia, hora: ult.hora };
      return { estado: 'fuera', deOtroDia: false, cerradoSolo: true, dia: diaJ, hora: ult.hora };
    }
    return { estado: e, deOtroDia: e !== 'fuera' && ult.dia !== hoy, dia: ult.dia, hora: ult.hora };
  }
  /* CAJA: b = { tipo: 'INICIO' | 'FIN', monto, propuesto (INICIO: el ultimo Fin, mas o menos lo que se movio despues), notas,
     conDespues ((30/12, CP) lo propuesto lleva efectivo de despues del fin: solo cambia el texto que pide la nota) } */
  function caja(ctx, b) {
    var f = [], m = num(b.monto), obs = limpio(b.notas);
    if (b.tipo !== 'INICIO' && b.tipo !== 'FIN') f.push('si es el inicio o el fin de la caja');
    if (!(m >= 0)) f.push(b.tipo === 'FIN' ? 'lo contado en la caja' : 'con cuanto empieza la caja');
    var prop = vacio(b.propuesto) ? '' : num(b.propuesto);
    if (b.tipo === 'INICIO' && prop !== '' && isFinite(prop) && isFinite(m) && M.red2(m) !== M.red2(prop) && !obs) {
      f.push(b.conDespues ? 'una nota: el inicio no es lo que debe haber (' + M.dinero(prop) + ': el último fin de caja y lo que se movió después)' :
        'una nota: el inicio no es el fin de ayer (' + M.dinero(prop) + ')');
    }
    if (f.length) return fin(f, []);
    var extra = { monto: M.red2(m), notas: obs };
    if (b.tipo === 'INICIO' && prop !== '' && isFinite(prop)) extra.precio = M.red2(prop);
    return fin([], [hecho(ctx, 'CAJA', b.tipo, extra)]);
  }
  /* ANULA: b = { ticket (su id), motivo }; 'permiso' es lo que dice puedeAnular */
  function anula(ctx, b, permiso) {
    var f = [], motivo = limpio(b.motivo);
    if (!txt(b.ticket)) f.push('el ticket');
    if (motivo.length < 3) f.push('el motivo');
    if (permiso && !permiso.ok) f.push('un ticket que se pueda anular (' + permiso.porque + ')');
    if (f.length) return fin(f, []);
    return fin([], [hecho(ctx, 'ANULA', '', { ref: b.ticket, notas: motivo })]);
  }

  /* --------------------------------------------------------------------------------------- el dia, de lo guardado */
  /* filas: las que la tablet tiene guardadas (de todos los dias); devuelve lo del dia 'dia' */
  function delDia(filas, dia) { return filas.filter(function (f) { return f.dia === dia; }); }
  function anulados(filas) {
    var a = Object.create(null);   /* sin herencia: un ticket que se llama 'constructor' es una clave como otra */
    filas.forEach(function (f) { if (f.clase === 'ANULA' && !vacio(f.ref)) a[f.ref] = f; });
    return a;
  }
  /* dispositivo (opcional): si la tablet guarda tambien filas de OTRO aparato de la tienda (las de 'dia': contrato v2, 3 f),
     el ticket y el apartado siguientes cuentan solo lo de este, y cada ticket dice si es de fuera */
  /* (23/12) LOS TICKETS QUE GERENCIA ANULO DESDE LA MATRIZ. Su fila ANULA no esta en ENTRADA (vive en otra pestana del LIBRO, con el
     dia en que se anulo), asi que no llega entre las filas: el extremo da sus ids en 'dia', campo 'anuladas'. Lo que llega del
     servidor se mira antes de usarlo: solo textos, sin repetir, 500 como mucho. Sin el campo (un extremo de antes), []. */
  /* (HG, 25/12; DIFF del extremo de Cowork) LAS HORAS QUE PAGA LA NOMINA de un dia: 'dia' las trae en 'horasG', una linea por
     vendedora: { vendedora, horas, origen }, con origen 'marcada' (sus marcas, ya redondeadas como las paga la nomina), 'ajustada'
     (por gerencia) o 'sola' (el turno lo cerro el sistema). Lo que llega es dato: solo lineas con nombre (texto de 1 a 80), horas
     numero entre 0 y 24 y uno de esos tres origenes; una por vendedora (manda la ultima). Devuelve [{ n, min, origen }], o null si
     la respuesta no lo dice (un extremo de antes): entonces se usan las marcas de la tablet, como siempre. */
  /* EL NOMBRE, LLANO: sin espacios a los lados y con los de dentro de uno en uno, para comparar el que escribe la tablet con el
     que dice la nomina (dos espacios seguidos o un tabulador no hacen otra persona). '' si no es texto. */
  function nombreLlano(s) { return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : ''; }
  function horasGDe(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.horasG)) return null;
    var out = [];
    r.horasG.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var n = nombreLlano(x.vendedora), h = x.horas, o = typeof x.origen === 'string' ? x.origen.trim() : '';
      if (!n || n.length > 80 || typeof h !== 'number' || !isFinite(h) || h < 0 || h > 24) return;
      if (o !== 'marcada' && o !== 'ajustada' && o !== 'sola') return;
      var y = { n: n, min: Math.round(h * 60), origen: o }, i = -1;
      out.forEach(function (z, k) { if (z.n === n) i = k; });
      if (i >= 0) out[i] = y; else out.push(y);
    });
    return out;
  }
  function anuladasDe(r) {
    var a = r && r.anuladas, out = [], hay = Object.create(null);
    if (!Array.isArray(a)) return out;
    a.forEach(function (x) {
      if (typeof x !== 'string') return;
      var t = x.trim();
      if (!t || t.length > 120 || hay[t] || out.length >= 500) return;
      hay[t] = true; out.push(t);
    });
    return out;
  }
  /* anulG (opcional): los ids de los tickets de ese dia que gerencia anulo despues (anuladasDe). Salen ANULADOS (porGerencia) y
     fuera de 'ventaNeta'; LA CAJA NO CAMBIA (ni lo esperado ni lo cobrado por forma): ese dinero se conto aquel dia. */
  /* (David, 1/1 23:33: 'en el historial hay que agregar el numero de pz del ticket') LAS PIEZAS DE UN TICKET: la suma de las cantidades de
     sus lineas de PRENDA, que son todas menos las del dinero (PAGO y ABONO). En un cambio cuentan la que se lleva y la que devuelve; un
     ticket de solo abono no tiene piezas (0). Una cantidad que no sea un entero de 1 en adelante cuenta como 1 (la fila existe). */
  function piezasDe(lineas) {
    var n = 0;
    (Array.isArray(lineas) ? lineas : []).forEach(function (l) {
      if (!l || l.tipo === T.PAGO || l.tipo === T.ABONO) return;
      var c = Math.floor(M.valor(l.cantidad));   /* valor(): tambien si la cantidad llega como texto */
      n += c >= 1 ? c : 1;
    });
    return n;
  }
  function resumen(filas, dia, marca, dispositivo, anulG) {
    var fs = delDia(filas, dia), an = anulados(filas), por = Object.create(null), orden = [];   /* (W4.2) sin herencia: por ticket */
    var ag = Object.create(null);
    (anulG || []).forEach(function (id) { if (!vacio(id)) ag[txt(id)] = true; });
    var mio = function (f) { return !dispositivo || txt(f.dispositivo) === txt(dispositivo); };
    fs.forEach(function (f) {
      if (f.clase !== 'LINEA') return;
      if (!por[f.ticket]) { por[f.ticket] = { ticket: f.ticket, nticket: f.nticket, hora: f.hora, lineas: [], anulado: !!an[f.ticket] || !!ag[f.ticket], motivo: an[f.ticket] ? an[f.ticket].notas : (ag[f.ticket] ? 'por gerencia' : ''), porGerencia: !an[f.ticket] && !!ag[f.ticket], deFuera: !mio(f) }; orden.push(por[f.ticket]); }
      por[f.ticket].lineas.push(f);
      if (f.hora < por[f.ticket].hora) por[f.ticket].hora = f.hora;
    });
    orden.forEach(function (t) {
      t.lineas.sort(function (a, b) { return M.N(a.linea) - M.N(b.linea); });
      t.total = M.totalDeTicket(t.lineas);
      t.piezas = piezasDe(t.lineas);   /* (1/1) cuantas piezas lleva: se ensena en el historial y en la hoja del ticket */
      t.etiqueta = t.deFuera ? (txt(t.lineas[0].marcaDeFuera) || 'otra') + '-' + t.nticket : txt(marca || '') + (marca ? '-' : '') + t.nticket;
      t.vendedora = t.lineas[0].vendedora;
      t.cobro = cobroDe(t.lineas);   /* (29/12) si lo cobro otra: 'venta de t.vendedora, cobro t.cobro' */
      if (t.cobro === txt(t.vendedora)) t.cobro = '';
      t.cliente = { genero: t.lineas[0].genero, nacionalidad: t.lineas[0].nacionalidad, edad: t.lineas[0].edad };
      t.pendientes = t.lineas.filter(function (l) { return l.estado !== 'enviada'; }).length;
      var formas = {};
      t.lineas.forEach(function (l) { if (l.pago) formas[l.pago] = true; });
      t.pago = formas.Mixto ? 'Mixto' : Object.keys(formas).join(', ');
      t.clase = t.lineas.some(function (l) { return l.tipo === T.APARTADO; }) ? 'APARTADO'
        : t.lineas.some(function (l) { return txt(l.tipo).indexOf('CAMBIO - ') === 0; }) ? 'CAMBIO' : t.lineas[0].tipo;
    });
    orden.sort(function (a, b) { return a.hora < b.hora ? 1 : a.hora > b.hora ? -1 : (a.nticket < b.nticket ? 1 : -1); });   /* lo ultimo, arriba */
    var maxT = 0, nAp = 0;
    fs.forEach(function (f) {
      if (f.clase !== 'LINEA' || !mio(f)) return;
      if (M.N(f.nticket) > maxT) maxT = M.N(f.nticket);
      if (f.tipo === T.APARTADO) nAp++;
    });
    var c = M.caja(fs), ng = 0, qg = 0;
    orden.forEach(function (t) { if (t.porGerencia) { ng++; M.netos(t.lineas).forEach(function (u) { qg += u; }); } });
    return { dia: dia, tickets: orden, caja: c, siguienteTicket: maxT + 1, siguienteApartado: nAp + 1,
             ventaNeta: ng ? M.red2(M.N(c.netoTotal) - qg) : c.netoTotal, anuladasG: { n: ng, neto: M.red2(qg) },   /* (23/12) */
             cajaIniciada: c.inicio !== '', cajaCerrada: c.fin !== '',
             efectivo: fs.filter(function (f) { return f.clase === 'EFECTIVO'; }) };
  }
  /* se puede anular? el ticket es de hoy, no esta anulado y la caja de hoy no esta cerrada */
  function puedeAnular(filas, ticket, hoy, anulG) {
    var ls = filas.filter(function (f) { return f.clase === 'LINEA' && f.ticket === ticket; });
    if (!ls.length) return { ok: false, porque: 'no esta en esta tablet' };
    if (anulados(filas)[ticket]) return { ok: false, porque: 'ya esta anulado' };
    if ((anulG || []).indexOf(ticket) >= 0) return { ok: false, porque: 'ya lo anulo gerencia' };   /* (23/12) */
    if (ls.some(function (l) { return l.dia !== hoy; })) return { ok: false, porque: 'es de otro dia: se hace con una devolucion' };
    if (delDia(filas, hoy).some(function (f) { return f.clase === 'CAJA' && f.tipo === 'FIN'; })) return { ok: false, porque: 'la caja de hoy ya se cerro: se hace con una devolucion' };
    return { ok: true, porque: '' };
  }
  /* LOS APARTADOS QUE VE LA TABLET (contrato v2, 5 f): los publicados (al ultimo corte) mas lo que esta tablet hizo despues.
     publicados: [[folio, origen, prenda, codigo, precio, abonado, saldo, ids]]; ids = los de las filas de ese folio que el
     corte ya resolvio (una lista, o un texto con espacios); al = 'apartadosAl': la 'recibida' mas alta de lo que el corte
     habia leido ('' si no hubo corte).
     (1) UN FOLIO PUBLICADO: las filas ABONO y ENTREGA de ese folio cuyo id NO esta en ids se aplican encima. Si el
         paquete no trae ids (un extremo de antes), vale la hora: la fila recibida hasta 'al' ya va contada.
     (2) UN FOLIO NO PUBLICADO con su fila APARTADO aqui: si esa fila aun no tiene 'recibida' o se recibio despues de 'al',
         es un apartado nuevo que el corte no ha visto: se ensena con lo suyo. Si se recibio hasta 'al', el corte ya lo vio
         y no lo publica (entregado o descartado): no se ensena, ni cuentan sus abonos. */
  function yaLoVio(al, f) { return !!(txt(al) && txt(f.recibida) && txt(f.recibida) <= txt(al)); }
  function apartados(publicados, al, filas) {
    var por = Object.create(null), orden = [], an = anulados(filas);   /* sin herencia (folios e ids) */
    (publicados || []).forEach(function (a) {
      var o = { folio: txt(a[0]), origen: txt(a[1]), prenda: txt(a[2]), codigo: txt(a[3]), precio: Number(a[4]) || 0, abonado: Number(a[5]) || 0,
                saldo: Number(a[6]) || 0, local: false, entregado: false, conIds: a.length > 7, ids: Object.create(null) };
      if (!o.folio || por[o.folio]) return;
      (Array.isArray(a[7]) ? a[7] : txt(a[7]).split(/\s+/)).forEach(function (i) { if (txt(i).trim()) o.ids[txt(i).trim()] = true; });
      por[o.folio] = o; orden.push(o);
    });
    filas.slice().sort(function (a, b) { return (a.dia + a.hora) < (b.dia + b.hora) ? -1 : 1; }).forEach(function (f) {
      if (f.clase !== 'LINEA' || an[f.ticket] || !txt(f.folio)) return;
      if (f.tipo !== T.APARTADO && f.tipo !== T.ABONO && f.tipo !== T.ENTREGA) return;
      var o = por[f.folio];
      if (f.tipo === T.APARTADO) {
        if (o) return;
        if (yaLoVio(al, f)) return;                               /* (2) el corte ya lo vio y no lo publica */
        o = { folio: f.folio, origen: f.dia, prenda: f.prenda, codigo: f.codigo, precio: M.N(f.monto), abonado: 0, saldo: M.N(f.monto), local: true, entregado: false, notas: f.notas };
        por[f.folio] = o; orden.push(o);
        return;
      }
      if (!o) return;
      if (!o.local && (o.conIds ? o.ids[f.id] : yaLoVio(al, f))) return;   /* (1) el corte ya la conto */
      o.abonado = M.red2(o.abonado + M.N(f.monto)); o.saldo = M.red2(o.saldo - M.N(f.monto));
      if (f.tipo === T.ENTREGA) o.entregado = true;
    });
    return orden.filter(function (o) { return !o.entregado; }).map(function (o) { delete o.ids; delete o.conIds; return o; });
  }

  /* ---------------------------------------------------------------------------------------------- el dia (W3) */
  /* LAS VENDEDORAS Y SU TURNO, en el orden de la lista publicada ([[nombre, etiqueta]]):
     [{ nombre, etiqueta, estado: 'fuera' | 'dentro' | 'pausa', deOtroDia, cruza, cerradoSolo, dia, hora }] (hora = la de ahora) */
  function turnos(filas, vendedoras, hoy, hora) {
    return (vendedoras || []).map(function (v) {
      var e = estadoTurno(filas, v[0], hoy, hora);
      return { nombre: txt(v[0]), etiqueta: txt(v[1]), estado: e.estado, deOtroDia: e.deOtroDia, cruza: !!e.cruza, cerradoSolo: !!e.cerradoSolo, dia: e.dia, hora: e.hora };
    });
  }
  /* las marcas de turno de una vendedora en un dia, en su orden: [{ tipo, hora }] */
  function marcasDeTurno(filas, vendedora, dia) {
    return filas.filter(function (f) { return f.clase === 'TURNO' && f.vendedora === vendedora && f.dia === dia; })
      .sort(function (a, b) { return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0; })
      .map(function (f) { return { tipo: f.tipo, hora: f.hora }; });
  }
  /* CON CUANTO SE PROPONE ABRIR LA CAJA: el FIN de caja de mayor dia y hora de un dia ANTERIOR a hoy, mirando lo que la
     tablet tiene guardado y lo que dijo el servidor (vivo.ultimoFin: mira todos los aparatos y el respaldo). A igual dia,
     vale el del servidor. null si no hay ninguno: la vendedora escribe con cuanto empieza y no hace falta nota. */
  /* (30/12, CP; lo pidio Cowork por lo que David vio el martes 29 en una tienda: se movio efectivo DESPUES de contar la caja y al
     dia siguiente lo propuesto no era lo que habia) 'monto' es LO QUE SE PROPONE: el fin MAS O MENOS EL EFECTIVO QUE SE MOVIO
     DESPUES DE ESE FIN (efectivoTrasFin, la misma regla que el corte de la 22); 'fin' es lo contado y 'despues' lo que se
     movio. Lo de despues sale de las filas que se le dan (la pagina le da las suyas y, con red, las de ese dia de todos los
     aparatos) cuando el fin esta entre ellas: el suyo, o el del servidor si es ese mismo (igual dia e igual monto). Con un fin
     del servidor que no esta entre las filas, se propone el fin a secas, como antes. Nunca se propone menos de cero:
     entonces, el fin a secas. Sin nada despues, { dia, monto, de } son los de siempre. A igual dia y hora, el fin de mayor id
     (el orden del corte). */
  function propuestaInicio(filas, vivo, hoy) {
    var mejor = null;
    (filas || []).forEach(function (f) {
      if (f.clase !== 'CAJA' || f.tipo !== 'FIN' || !(txt(f.dia) < txt(hoy))) return;
      var k = txt(f.dia) + ' ' + txt(f.hora) + ' ' + txt(f.id);
      if (!mejor || k >= mejor.k) mejor = { k: k, dia: txt(f.dia), hora: txt(f.hora), monto: M.N(f.monto), de: 'tablet' };
    });
    var despues = mejor ? efectivoTrasFin(filas, mejor.dia, '') : 0;
    var u = vivo && vivo.ultimoFin;
    if (u && txt(u.dia) && txt(u.dia) < txt(hoy) && typeof u.monto === 'number' && isFinite(u.monto) && (!mejor || txt(u.dia) >= mejor.dia)) {
      var mismo = !!mejor && txt(u.dia) === mejor.dia && Math.abs(u.monto - mejor.monto) < 0.005;
      despues = mismo ? despues : 0;
      mejor = { dia: txt(u.dia), hora: mismo ? mejor.hora : '', monto: u.monto, de: 'servidor' };
    }
    if (!mejor) return null;
    var fin = M.red2(mejor.monto), prop = M.red2(fin + despues);
    if (!(prop >= 0)) { prop = fin; despues = 0; }
    return { dia: mejor.dia, monto: prop, de: mejor.de, fin: fin, despues: despues, hora: mejor.hora };
  }
  /* (30/12, CP) EL EFECTIVO QUE SE MOVIO DESPUES DEL ULTIMO FIN DE CAJA DE UN DIA. LA REGLA DEL CORTE (Cowork, 30-12 (3) 3.a): lo
     de todas las filas del dia menos lo de las filas hasta su ultimo FIN, en el orden del corte (hora y luego id). Cuenta lo
     de siempre (ventas, abonos, entregas, cambios y devoluciones en efectivo; entradas y salidas) y, con signo menos, un
     ticket en efectivo de antes del fin que se anulo despues. El inicio no entra: es el mismo en las dos cuentas.
     horaFin: solo hace falta cuando el fin NO esta entre las filas (lo marco otro aparato y lo dijo el servidor): entonces el
     corte es por la hora. Si entre las filas hay un FIN de esa hora o posterior, manda el (como en el corte). Sin FIN entre
     las filas y sin hora, 0. */
  function ordenDia(a, b) { return txt(a.hora) < txt(b.hora) ? -1 : txt(a.hora) > txt(b.hora) ? 1 : txt(a.id) < txt(b.id) ? -1 : txt(a.id) > txt(b.id) ? 1 : 0; }
  function efectivoTrasFin(filas, dia, horaFin) {
    var todas = delDia(filas || [], dia).sort(ordenDia), h = txt(horaFin), u = -1, antes;
    todas.forEach(function (f, i) { if (f.clase === 'CAJA' && f.tipo === 'FIN') u = i; });
    if (u >= 0 && (!h || txt(todas[u].hora) >= h)) antes = todas.slice(0, u + 1);
    else if (h) antes = todas.filter(function (f) { return txt(f.hora) <= h; });
    else return 0;
    if (antes.length === todas.length) return 0;
    var mov = function (c) { return M.N(c.entradas) - M.N(c.salidas) + M.N(c.ventasEfectivo) + M.N(c.devolucionesEfectivo) + M.N(c.cambiosEfectivo); };
    var d = M.red2(mov(M.caja(todas)) - mov(M.caja(antes)));
    return isFinite(d) ? d : 0;
  }
  /* (30/12, CP) EL CIERRE DE ESE DIA SE QUEDO ATRAS? Con la caja cerrada, lo que se movio en efectivo despues del cierre. null si
     no esta cerrada o si no se movio nada; si no, { hora (la del cierre), fin (lo contado), despues, debe (fin + despues: lo que
     el cierre deberia decir), aqui (el cierre esta en esta tablet) }. */
  function cierreAtrasado(filas, vivoHoy, dia) {
    var ec = estadoCaja(filas, vivoHoy, dia);
    if (!ec.cerrada || !ec.fin) return null;
    var d = efectivoTrasFin(filas, dia, ec.fin.hora);
    if (!d) return null;
    var fin = M.red2(ec.fin.monto);
    return { hora: ec.fin.hora, fin: fin, despues: d, debe: M.red2(fin + d), aqui: !!ec.fin.aqui };
  }
  /* (30/12, NC; Cowork 30-12 (3) 4) LA CUENTA QUE NO COMISIONA: desde la 22, lo publicado lo dira en la ETIQUETA de la vendedora
     (el segundo dato de cada una), que acabara en MARCA_NC; el nombre no cambia. Esa cuenta no se ofrece en «Es venta de otra
     vendedora». La etiqueta entra en el folio de un apartado: se usa SIEMPRE sin la marca (etqSinMarca). Hoy ninguna la trae. */
  var MARCA_NC = ' (no comisiona)';
  function noComisiona(etq) { var e = txt(etq); return e.length > MARCA_NC.length && e.slice(-MARCA_NC.length) === MARCA_NC; }
  function etqSinMarca(etq) { var e = txt(etq); return noComisiona(e) ? e.slice(0, e.length - MARCA_NC.length) : e; }
  /* LA CAJA DE UN DIA, PARA LOS AVISOS: de las filas que la tablet tiene (las suyas y las de la otra tablet que haya
     traido) y de lo que dijo el servidor (vivoHoy = vivo.hoy; solo cuenta si es de ese dia). El inicio es el de hora
     menor y el fin el de hora mayor, como en el modelo. 'aqui' dice si la fila esta en esta tablet.
     { abierta, inicio: { hora, monto, aqui } | null, cerrada, fin: { hora, monto, aqui } | null } */
  function estadoCaja(filas, vivoHoy, dia) {
    var ini = null, fin = null;
    (filas || []).forEach(function (f) {
      if (f.clase !== 'CAJA' || f.dia !== dia) return;
      if (f.tipo === 'INICIO' && (!ini || txt(f.hora) < ini.hora)) ini = { hora: txt(f.hora), monto: M.N(f.monto), aqui: true };
      if (f.tipo === 'FIN' && (!fin || txt(f.hora) >= fin.hora)) fin = { hora: txt(f.hora), monto: M.N(f.monto), aqui: true };
    });
    var v = (vivoHoy && typeof vivoHoy === 'object' && txt(vivoHoy.dia) === txt(dia)) ? vivoHoy : null;
    if (v && v.inicio && txt(v.inicio.hora) && (!ini || txt(v.inicio.hora) < ini.hora)) ini = { hora: txt(v.inicio.hora), monto: Number(v.inicio.monto) || 0, aqui: false };
    if (v && v.fin && txt(v.fin.hora) && (!fin || txt(v.fin.hora) > fin.hora)) fin = { hora: txt(v.fin.hora), monto: Number(v.fin.monto) || 0, aqui: false };
    return { abierta: !!ini, inicio: ini, cerrada: !!fin, fin: fin };
  }
  /* EL ARQUEO QUE ENSENA LA TABLET (no viaja: el corte lo recalcula con la misma regla): de las filas de ese dia que tiene
     (suyas y de la otra tablet), con el inicio de sus filas o, si la caja la abrio otro aparato y esa fila aun no esta
     aqui, el que dijo el servidor (inicioDeFuera), y lo contado (lo que se esta tecleando; vacio = el FIN guardado).
     esperado = inicio + entradas - salidas + lo cobrado en efectivo (ventas, abonos, entregas, cambios y devoluciones). */
  function arqueo(filas, dia, contado, inicioDeFuera) {
    var c = M.caja(delDia(filas, dia));
    var ini = c.inicio !== '' ? c.inicio : (typeof inicioDeFuera === 'number' && isFinite(inicioDeFuera) ? inicioDeFuera : '');
    var efectivo = M.red2(M.N(c.ventasEfectivo) + M.N(c.devolucionesEfectivo) + M.N(c.cambiosEfectivo));
    var esperado = M.red2(M.N(ini) + M.N(c.entradas) - M.N(c.salidas) + efectivo);
    var cont = vacio(contado) ? c.fin : num(contado);
    if (typeof cont !== 'number' || !isFinite(cont) || cont < 0) cont = '';
    var dif = cont === '' ? '' : M.red2(cont - esperado);
    return { inicio: ini, entradas: c.entradas, salidas: c.salidas, efectivo: efectivo, esperado: esperado, contado: cont, diferencia: dif,
             estado: M.estadoArqueo(ini, cont, dif), cuadra: cont !== '' && ini !== '' && Math.abs(dif) < 0.01, cobrado: c.cobrado,
             netoTotal: c.netoTotal, doble: c.doble };
  }
  /* (22/11, W3.6; David, tras su prueba en el iPad) SE PUEDE GUARDAR UNA OPERACION AHORA? et = estadoTurno de quien vende;
     ec = estadoCaja de hoy. Devuelve lo PRIMERO que lo impide: { que, texto }.
       'turno'   no esta en turno (no marco su entrada, o ya marco su salida): se arregla marcando la entrada.
       'pausa'   esta en pausa: se arregla marcando el regreso.
       'caja'    la caja de hoy no esta abierta.
       'cerrada' la caja de hoy ya se cerro.
       ''        nada lo impide.
     La pantalla NO guarda con 'turno' ni 'pausa' (ofrece marcar el paso con un toque); con 'caja' y 'cerrada' avisa y pide
     un segundo toque (puede ser la otra tablet la que abrio, o una clienta que llega despues del cierre). */
  function puedeOperar(et, ec, hoy) {
    var e = (et && et.estado) || 'fuera', h5 = function (x) { return txt(x).slice(0, 5); };
    if (et && et.deOtroDia) {                               // el turno que quedo abierto otro dia no es el de hoy: hace falta la entrada de hoy
      return { que: 'turno', texto: 'Tu turno del ' + txt(et.dia).slice(8, 10) + '/' + txt(et.dia).slice(5, 7) + ' quedó abierto y hoy no has marcado tu entrada: marca tu entrada de hoy para seguir.' };
    }
    if (e === 'pausa') return { que: 'pausa', texto: 'Estás en pausa' + (et.hora && et.dia === hoy ? ' desde las ' + h5(et.hora) : '') + ': marca tu regreso para seguir.' };
    if (e !== 'dentro') {
      return { que: 'turno', texto: (et && et.hora && et.dia === hoy ? 'Ya marcaste tu salida de hoy (' + h5(et.hora) + ')' : 'No has marcado tu entrada de hoy') + ': marca tu entrada para seguir.' };
    }
    if (!ec || !ec.abierta) return { que: 'caja', texto: 'La caja de hoy no está abierta.' };
    if (ec.cerrada) return { que: 'cerrada', texto: 'La caja de hoy ya se cerró' + (ec.fin && ec.fin.hora ? ' a las ' + h5(ec.fin.hora) : '') + '.' };
    return { que: '', texto: '' };
  }
  /* LOS MOVIMIENTOS DE LA CAJA de un dia, en su orden: el inicio, las entradas y salidas de efectivo y el cierre (los
     cobros de los tickets no van aqui: estan en lo de hoy). [{ hora, que, monto, signo (+1 entra, -1 sale, 0 no mueve),
     notas, vendedora, deFuera, id }] */
  function movimientosCaja(filas, dia) {
    return delDia(filas || [], dia).filter(function (f) { return f.clase === 'CAJA' || f.clase === 'EFECTIVO'; })
      .sort(function (a, b) { return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : (a.id < b.id ? -1 : 1); })
      .map(function (f) {
        var que = f.clase === 'CAJA' ? (f.tipo === 'INICIO' ? 'Inicio de caja' : 'Cierre de caja') : (f.tipo === 'Salida' ? 'Salida de efectivo' : 'Entrada de efectivo');
        return { hora: txt(f.hora), que: que, monto: M.N(f.monto), signo: f.clase === 'CAJA' ? 0 : (f.tipo === 'Salida' ? -1 : 1), notas: txt(f.notas), vendedora: txt(f.vendedora), deFuera: !!f.deFuera, id: f.id };
      });
  }
  /* (W4.5; David 12/12) LO DE HOY ES EL REGISTRO DE ACTIVIDAD: los tickets y, entre ellos, las ENTRADAS y SALIDAS de efectivo (el
     inicio y el cierre de caja no: van solo en la pestana Caja). tickets: los de resumen, en su orden (lo ultimo, arriba), que no
     se cambia; movs: movimientosCaja(...). Cada movimiento queda encima del primer ticket que no es posterior a el.
     Devuelve [{ que: 'ticket', t } | { que: 'efectivo', m }]. */
  function actividad(tickets, movs) {
    var ms = (movs || []).filter(function (m) { return m.signo !== 0; }).slice()
      .sort(function (a, b) { return a.hora > b.hora ? -1 : a.hora < b.hora ? 1 : (a.id > b.id ? -1 : 1); });
    var out = [], j = 0;
    (tickets || []).forEach(function (t) {
      while (j < ms.length && ms[j].hora >= txt(t.hora)) out.push({ que: 'efectivo', m: ms[j++] });
      out.push({ que: 'ticket', t: t });
    });
    while (j < ms.length) out.push({ que: 'efectivo', m: ms[j++] });
    return out;
  }
  /* (W4.5; David 12/12) EL MIXTO SUGIERE LO QUE FALTA, TAMBIEN EN LA TERCERA PARTE. montos: los tres textos; autos: [bool x 3], true =
     ese monto lo puso la sugerencia y no la vendedora; cual: la parte que la vendedora acaba de escribir (0, 1 o 2). Al escribir la
     1, la 2 toma lo que falta (si esta vacia o era sugerida) y la 3 sugerida se borra; si la 2 es de la vendedora, lo que falta va a
     la 3. Al escribir la 2, la 3 toma lo que falta (si esta vacia o era sugerida), o se borra si ya no falta nada. Lo que la
     vendedora escribio no se toca nunca. Devuelve { montos, autos }. */
  function mixtoSugerir(total, montos, autos, cual) {
    var m = [0, 1, 2].map(function (i) { return txt((montos || [])[i]).trim(); }), a = [0, 1, 2].map(function (i) { return !!(autos || [])[i]; });
    var v = function (i) { var x = num(m[i]); return x > 0 ? x : 0; };
    var aLaTres = function () {
      var falta = M.red2(num(total) - v(0) - v(1));
      if (v(0) > 0 && v(1) > 0 && falta > 0) { m[2] = String(falta); a[2] = true; } else if (a[2]) { m[2] = ''; a[2] = false; }
    };
    if (cual === 0 || cual === 1 || cual === 2) a[cual] = false;
    if (cual === 0) {
      if (m[1] === '' || a[1]) {
        var falta2 = M.red2(num(total) - v(0));
        if (v(0) > 0 && falta2 > 0) { m[1] = String(falta2); a[1] = true; } else if (a[1]) { m[1] = ''; a[1] = false; }
        if (a[2]) { m[2] = ''; a[2] = false; }
      } else if (m[2] === '' || a[2]) aLaTres();
    } else if (cual === 1) {
      if (m[2] === '' || a[2]) aLaTres();
    }
    return { montos: m, autos: a };
  }
  /* A QUE TICKETS DE HOY SE PUEDE ANADIR (David: 'anadir a un ticket anterior del mismo turno', no solo al ultimo): los
     de venta de ESTA tablet, de hoy, sin anular y con los datos de la clienta; lo ultimo, arriba (como en resumen). */
  function ticketsParaAnadir(res) {
    return ((res && res.tickets) || []).filter(function (t) {
      return !t.anulado && !t.deFuera && t.lineas.some(function (l) { return l.tipo === T.VENTA; }) && t.lineas.some(function (l) { return l.genero; });
    });
  }
  /* (David, 23/12) ANADIR A UN TICKET QUE NO ES EL ULTIMO PIDE CONFIRMAR que es la misma clienta. El martes 22 se anadieron dos
     prendas a un ticket de media hora antes (habia otros dos despues) y eran de otra clienta: sobro un par en la venta del dia.
     'El ultimo' es el ticket mas reciente de hoy de ESTA tablet sin anular, sea de lo que sea (venta, apartado, cambio, mover):
     si despues de ese ticket hubo cualquier otro, se pregunta. Sin tickets, o con un id que no esta, tambien se pregunta. */
  function anadirPideConfirmar(res, id) {
    var ts = ((res && res.tickets) || []).filter(function (t) { return !t.anulado && !t.deFuera; });
    return !ts.length || vacio(id) || ts[0].ticket !== id;
  }
  /* QUIEN MAS SIGUE EN TURNO (para preguntar por la caja al marcar la salida): los nombres de las demas que estan dentro o
     en pausa hoy en esta tablet. ts = turnos(...) */
  function sigueEnTurno(ts, nombre) {
    return (ts || []).filter(function (v) { return v.nombre !== nombre && (v.estado === 'dentro' || v.estado === 'pausa') && !v.deOtroDia; }).map(function (v) { return v.nombre; });
  }
  /* EL CAMBIO, EN NUMEROS, mientras se arma (varias prendas de cada lado): lo que regresa, lo que se lleva y la diferencia.
     diferencia > 0: la paga la clienta; < 0: queda a su favor (la politica es no devolver dinero: se avisa, y se deja). */
  function cuentaCambio(devuelve, lleva) {
    var r = 0, l = 0;
    (devuelve || []).forEach(function (d) { var c = entero(d.cantidad), p = num(d.precio); if (c >= 1 && p >= 0) r += M.monto(T.CAMBIO_DEVUELVE, c, p, 0); });
    (lleva || []).forEach(function (d) { var c = entero(d.cantidad), p = num(d.precio), ds = vacio(d.descuento) ? 0 : num(d.descuento); if (c >= 1 && p >= 0 && ds >= 0) l += M.monto(T.CAMBIO_LLEVA, c, p, ds); });
    return { regresa: M.red2(-r), lleva: M.red2(l), diferencia: M.red2(r + l) };
  }

  /* LA COPIA DE LO GUARDADO, para sacarlo de la tablet por otro camino si un dia no se puede mandar: un texto (JSON) con
     lo que dice que tablet es y sus filas (las 28 columnas, el estado y el motivo si no se acepto), las mas viejas
     primero. que = 'todo', o lo que no esta mandado (por mandar y no aceptado). Las filas de otra tablet no van. La clave
     de la tienda no va nunca. Lleva lo escrito en las notas (el nombre y el telefono de un apartado): es para gerencia. */
  function copia(filas, info, que, ahoraMs) {
    info = info || {};
    var fs = (filas || []).filter(function (f) { return !f.deFuera && (que === 'todo' || f.estado !== 'enviada'); })
      .sort(function (a, b) { return (a.creadoMs || 0) - (b.creadoMs || 0) || (a.id < b.id ? -1 : 1); })
      .map(function (f) {
        var o = {};
        ENC.forEach(function (k) { o[k] = NUMEROS.indexOf(k) >= 0 ? ((typeof f[k] === 'number' && isFinite(f[k])) ? f[k] : '') : txt(f[k]); });
        o.estado = txt(f.estado);
        if (f.motivo) o.motivo = txt(f.motivo);
        return o;
      });
    var t = fechaMx(ahoraMs);
    return { nombre: 'davan-copia-' + txt(info.tienda).replace(/[^A-Za-z0-9]+/g, '') + '-' + txt(info.dispositivo) + '-' + t.dia + '-' + t.hora.replace(/:/g, '') + '.json',
             n: fs.length, porMandar: fs.filter(function (f) { return f.estado !== 'enviada'; }).length,
             texto: JSON.stringify({ que: 'COPIA DE UNA TABLET (Davan venta)', hecha: t.dia + ' ' + t.hora, tienda: txt(info.tienda), dispositivo: txt(info.dispositivo),
                                     marca: txt(info.marca), version: VERSION, columnas: ENC.concat(['estado', 'motivo']), filas: fs }) };
  }

  /* ------------------------------------------------------------------------------------------------------- buscar */
  /* por codigo exacto, por principio de codigo o por palabras del nombre; arts: lo de Modelo.indice (sus valores) */
  function buscar(arts, q, max, filtro) {
    var k = txt(q).trim().toUpperCase(), out = [], palabras = sinAcentos(q).split(/\s+/).filter(Boolean), i, a;
    max = max || 8; filtro = filtro || {};
    var pasa = function (x) {
      return (!filtro.categoria || txt(x.categoria) === filtro.categoria) && (!filtro.proveedor || txt(x.proveedor) === filtro.proveedor);
    };
    if (!k && !filtro.categoria && !filtro.proveedor) return { lista: [], total: 0 };
    var exactos = [], empiezan = [], nombre = [];
    for (i = 0; i < arts.length; i++) {
      a = arts[i];
      if (!pasa(a)) continue;
      var cod = txt(a.codigo).toUpperCase();
      if (k && cod === k) { exactos.push(a); continue; }
      if (k && cod.indexOf(k) === 0) { empiezan.push(a); continue; }
      if (!k) { nombre.push(a); continue; }
      var texto = a._t || (a._t = sinAcentos(txt(a.nombre) + ' ' + txt(a.categoria) + ' ' + txt(a.talla) + ' ' + txt(a.color) + ' ' + txt(a.proveedor)));
      var todas = true;
      for (var j = 0; j < palabras.length; j++) if (texto.indexOf(palabras[j]) < 0) { todas = false; break; }
      if (todas) nombre.push(a);
    }
    out = exactos.concat(empiezan, nombre);
    return { lista: out.slice(0, max), total: out.length };
  }

  /* --------------------------------------------------------------------------------------------- mandar al extremo */
  /* la tanda: las filas por mandar mas antiguas, limpias (las 28 columnas menos 'recibida'; los numeros, numero o '') */
  function tanda(pendientes) {
    return pendientes.slice().sort(function (a, b) { return (a.creadoMs || 0) - (b.creadoMs || 0) || (a.id < b.id ? -1 : 1); })
      .slice(0, MAX_TANDA).map(function (f) {
        var o = {};
        ENC.forEach(function (k) {
          if (k === 'recibida') return;
          var v = f[k];
          if (NUMEROS.indexOf(k) >= 0) o[k] = (typeof v === 'number' && isFinite(v)) ? v : '';
          else o[k] = vacio(v) ? '' : String(v);
        });
        return o;
      });
  }
  /* que hacer con la respuesta de 'subir' (r = null: no hubo respuesta). Devuelve:
     { enviadas: [ids], rechazadas: [{ id, motivo }], sinNoticia: [ids], error: '' | palabra, seguir: hay que mandar mas ya,
       parar: no reintentar sola hasta que alguien haga algo, recibida: la hora que quedo en las filas nuevas,
       recibidaDe: { id: la hora que tiene cada fila en ENTRADA } (contrato v2, 3 e: las repetidas traen la suya, que es
       anterior; con un extremo de antes, la hora de la respuesta) } */
  function trasSubir(r, ids) {
    var out = { enviadas: [], rechazadas: [], sinNoticia: [], error: '', seguir: false, parar: false, recibida: '', recibidaDe: {} };
    if (!r || typeof r !== 'object') { out.error = 'sin respuesta'; out.sinNoticia = ids.slice(); return out; }
    if (!r.ok) {
      out.error = txt(r.error) || 'rechazo'; out.sinNoticia = ids.slice();
      out.parar = out.error === 'clave' || out.error === 'aparato' || out.error === 'cuerpo' || out.error === 'op' || out.error === 'forma' ||
                  LISTA_PARAN.indexOf(out.error) >= 0;   /* (W4.0) */
      if (out.error === 'mundo') out.parar = true;   /* (W4.4) lo contesto un servidor que no es el de este sitio: no se reintenta solo */
      return out;
    }
    var visto = Object.create(null), mias = Object.create(null);   /* (W4.2) sin herencia: por id */
    ids.forEach(function (i) { mias[i] = true; });
    var rec = txt(r.recibida) || txt(r.hora), de = (r.recibidaDe && typeof r.recibidaDe === 'object') ? r.recibidaDe : {};
    (r.recibidas || []).forEach(function (i) { if (mias[i] && !visto[i]) { visto[i] = true; out.enviadas.push(i); out.recibidaDe[i] = rec; } });
    (r.repetidas || []).forEach(function (i) { if (mias[i] && !visto[i]) { visto[i] = true; out.enviadas.push(i); out.recibidaDe[i] = txt(propio(de, i)) || txt(r.hora); } });
    (r.rechazadas || []).forEach(function (x) { if (x && mias[x.id] && !visto[x.id]) { visto[x.id] = true; out.rechazadas.push({ id: x.id, motivo: txt(x.motivo) }); } });
    ids.forEach(function (i) { if (!visto[i]) out.sinNoticia.push(i); });
    out.recibida = rec;
    if (out.sinNoticia.length) out.error = 'respuesta incompleta';
    out.seguir = !out.sinNoticia.length;
    return out;
  }
  /* ESTA EN EL SERVIDOR LO QUE DI POR MANDADO? (contrato v2, 3 c) hoy = vivo.hoy: { dia, mias }; horaServidor = la 'hora' de
     esa misma respuesta. De las filas de ese dia de ESTE aparato: E las que el servidor TENIA QUE TENER al contestar (dadas
     por mandadas y recibidas hasta esa hora); P las que podia tener o no (por mandar, o recibidas despues de esa hora). Lo
     normal es E <= mias <= E + P. Menos de E: al servidor le faltan: se mandan otra vez (lo que ya este vuelve como
     repetido). Mas de E + P: a la tablet le faltan filas suyas: perdio lo guardado: se recupera con 'dia'. */
  function comprobarMias(hoy, filas, dispositivo, horaServidor) {
    var out = { que: 'nose', tengo: 0, porMandar: 0, tiene: 0, ids: [] };
    if (!hoy || typeof hoy !== 'object' || typeof hoy.mias !== 'number' || !isFinite(hoy.mias) || !txt(hoy.dia)) return out;
    var E = [], P = 0, hs = txt(horaServidor);
    filas.forEach(function (f) {
      if (f.dia !== hoy.dia || txt(f.dispositivo) !== txt(dispositivo) || f.deFuera) return;
      if (f.estado === 'enviada' && (!hs || !txt(f.recibida) || txt(f.recibida) <= hs)) E.push(f.id);
      else if (f.estado === 'enviada' || f.estado === 'pendiente') P++;
    });
    out.tengo = E.length; out.porMandar = P; out.tiene = hoy.mias;
    if (hoy.mias < E.length) { out.que = 'reenviar'; out.ids = E; }
    else if (hoy.mias > E.length + P) out.que = 'recuperar';
    else out.que = 'ok';
    return out;
  }
  /* HAY QUE TRAER LO DE LA OTRA TABLET? hoy = vivo.hoy. otros = las filas de ese dia que el servidor tiene de OTROS aparatos
     (todas - mias); tengo = las de otros que esta tablet ya guarda. Si tiene menos, le faltan: se pide 'dia'. Con un
     extremo que no da 'todas': si en 'aparatos' hay otra marca, no se sabe cuantas: 'quiza' (se pide de vez en cuando). */
  function otrosDeHoy(hoy, filas, dispositivo, marca) {
    var out = { otros: 0, tengo: 0, faltan: false, quiza: false };
    if (!hoy || typeof hoy !== 'object' || !txt(hoy.dia)) return out;
    (filas || []).forEach(function (f) { if (f.dia === hoy.dia && (f.deFuera || txt(f.dispositivo) !== txt(dispositivo))) out.tengo++; });
    if (typeof hoy.todas === 'number' && isFinite(hoy.todas) && typeof hoy.mias === 'number' && isFinite(hoy.mias)) {
      out.otros = Math.max(0, hoy.todas - hoy.mias); out.faltan = out.otros > out.tengo;
    } else if (Array.isArray(hoy.aparatos)) {
      out.quiza = hoy.aparatos.some(function (m) { return txt(m) !== '' && txt(m) !== txt(marca); });
    }
    return out;
  }
  /* LAS FILAS DE 'dia' (contrato v2, 3 f) -> lo que hay que guardar en la tablet: las que no tiene, como ya mandadas. Las de
     otro aparato van marcadas deFuera (no se mandan, no cuentan para su numero de ticket) con la marca de su aparato; las
     suyas (perdio lo guardado) vuelven como propias. r = la respuesta de 'dia': { dia, filas: [[28 columnas]], marcas }. */
  function unirDia(locales, r, dispositivo) {
    var tengo = Object.create(null), out = [];   /* (W4.2) sin herencia: por id */
    (locales || []).forEach(function (f) { tengo[f.id] = true; });
    ((r && r.filas) || []).forEach(function (a) {
      if (!Array.isArray(a) || a.length < ENC.length) return;
      var f = {};
      ENC.forEach(function (k, i) { f[k] = NUMEROS.indexOf(k) >= 0 ? ((typeof a[i] === 'number' && isFinite(a[i])) ? a[i] : '') : (vacio(a[i]) ? '' : String(a[i])); });
      if (!f.id || tengo[f.id]) return;
      tengo[f.id] = true;
      f.estado = 'enviada';
      var t = Date.parse(f.dia + 'T' + f.hora + '-06:00');
      f.creadoMs = isFinite(t) ? t : 0;
      if (txt(f.dispositivo) !== txt(dispositivo)) { f.deFuera = true; f.marcaDeFuera = txt(propio((r && r.marcas), f.dispositivo)); }   /* (W4.2) */
      else f.recuperada = true;
      out.push(f);
    });
    return out;
  }
  /* cuanto esperar antes del intento n (1, 2, 3...) tras un fallo de red o un 'ocupado' */
  var ESPERAS = [3000, 5000, 8000, 12000, 20000, 60000];
  function espera(n) { return ESPERAS[Math.min(Math.max(n, 1), ESPERAS.length) - 1]; }

  /* lo que la HOJA diria de las lineas de un ticket (para las pruebas y para no guardar una 'falta') */
  function estadoHoja(filasTicket, ctx, lista) {
    var h = M.entradaAHoja(filasTicket, { cat: ctx.cat });
    var r = M.hoja(h.filas, { cat: ctx.cat, apartados: lista || [], etqTienda: ctx.etqTienda, etqVendedora: ctx.etqVendedora, dia: filasTicket.length ? filasTicket[0].dia : '' });
    return r.filas.map(function (x, i) { return { id: h.ids[i], R: x.R, H: x.H, U: x.U }; });
  }

  /* ------------------------------------------------------------------------------ W3.1: EL COLOR DEL PROVEEDOR
     El de la tabla 'colores' del paquete si es un color de verdad ('#RGB' o '#RRGGBB'; el de seis, tambien sin '#'); si la
     tabla no lo trae o trae otra cosa, uno fijo de una paleta de 12 segun el nombre (sale del nombre sin mayusculas ni
     acentos: el mismo en todas las tablets). La tinta, negra o blanca: la que mas contrasta (siempre 4,5 a 1 o mas).
     Devuelve { nombre, fondo, tinta, deTabla } o null si no hay proveedor. Lo escrito en la tabla NUNCA va tal cual a un
     estilo: solo lo que sale de aqui. */
  var PALETA = ['#f8b4b4', '#fbd38d', '#faf089', '#c6f6d5', '#81e6d9', '#90cdf4', '#a3bffa', '#d6bcfa', '#fbb6ce', '#cbd5e0', '#e6c9a8', '#9ae6b4'];
  function colorValido(c) {
    if (typeof c !== 'string' && typeof c !== 'number') return '';
    var s = String(c).trim().toLowerCase(), m;
    if ((m = /^#?([0-9a-f]{6})$/.exec(s))) return '#' + m[1];
    if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s))) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
    return '';
  }
  function luminancia(hex) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function claveProveedor(p) { return sinAcentos(p).replace(/\s+/g, ' ').trim(); }
  function colorProveedor(proveedor, colores) {
    var nombre = limpio(proveedor), k = claveProveedor(nombre);
    if (!k) return null;
    var t = (colores && typeof colores === 'object') ? colores : {}, fondo = '', i, h = 5381;
    Object.keys(t).some(function (x) { if (claveProveedor(x) !== k) return false; fondo = colorValido(t[x]); return !!fondo; });
    var deTabla = !!fondo;
    if (!fondo) { for (i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; fondo = PALETA[h % PALETA.length]; }
    var L = luminancia(fondo);
    return { nombre: nombre, fondo: fondo, tinta: (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#000000' : '#ffffff', deTabla: deTabla };
  }
  /* El proveedor de una linea (del ticket en curso o una fila de ENTRADA): el del articulo de su codigo en el catalogo de
     la tablet; en una venta sin codigo, el que la vendedora eligio, que viaja al principio de las notas ('proveedor: X /
     ...'). '' si no se sabe (un codigo que ya no esta en el catalogo, un pago, un hecho del dia). */
  function proveedorDe(linea, cat) {
    if (!linea) return '';
    var cod = txt(linea.codigo).trim(), a = cod && cat ? M.buscar(cat, cod) : null;
    if (a) return limpio(a.proveedor);
    if (limpio(linea.proveedor)) return limpio(linea.proveedor);
    var m = /^proveedor: ([^\/]+?)(?: \/ |$)/.exec(txt(linea.notas));
    return (m && limpio(m[1]) !== SIN_PROVEEDOR) ? limpio(m[1]) : '';
  }
  /* los proveedores de las lineas de un ticket, sin repetir y en su orden */
  function proveedoresDe(lineas, cat) {
    var out = [], vistos = Object.create(null);   /* (W4.2) sin herencia: por proveedor */
    (lineas || []).forEach(function (l) {
      var p = proveedorDe(l, cat), k = claveProveedor(p);
      if (!k || vistos[k]) return;
      vistos[k] = true; out.push(p);
    });
    return out;
  }

  /* ------------------------------------------------------------------------ INVENTARIO POR ESCANEO (gerencia), 22/11 */
  /* Gerencia escanea (o escribe) codigos y va poniendo cantidades: eso es LA LISTA, que vive en el aparato. Al acabar dice
     que fue: una LLEGADA (a que zona entro) o un TRASPASO (de que zona a que zona). Eso es EL MOVIMIENTO: se guarda en el
     aparato y se manda aparte (REGISTRAR PRIMERO). El servidor lo pasa a las mismas filas de la captura rapida (RECEPCION
     o TRASPASOS, con Listo) y el director las aplica con el motor de siempre: aqui no se toca ninguna existencia.
     Una lista = un movimiento = una zona de destino. */
  var INV = { LLEGADA: 'LLEGADA', TRASPASO: 'TRASPASO', RECIBIR: 'RECIBIR', CONTEO: 'CONTEO' };
  var INV_MAX_LINEAS = 200, INV_MAX_PIEZAS = 9999, INV_MAX_NOTA = 120;
  /* las zonas de siempre, por si 'bajar' aun no las trae: zona, sucursal, region */
  var INV_ZONAS = [['Rinconcito Tienda', 'Rinconcito', 'COSTA'], ['Rinconcito Bodega', 'Rinconcito', 'COSTA'], ['Boutique', 'Boutique', 'COSTA'],
                   ['Zipolite Tienda', 'Zipolite', 'COSTA'], ['Zipolite Bodega', 'Zipolite', 'COSTA'],
                   ['Roma Norte Tienda', 'Roma Norte', 'CDMX'], ['Roma Norte Bodega', 'Roma Norte', 'CDMX']];
  function invClave(c) { return txt(c).trim().toUpperCase().slice(0, 40).trim(); }
  /* (W4, contar) una linea de la lista puede llevar 't': el momento (ms) en que se toco por ultima vez; solo lo usa el CONTEO */
  function invCopia(lista) { return (lista || []).map(function (l) { var o = { codigo: l.codigo, cantidad: l.cantidad }; if (l.t > 0) o.t = l.t; return o; }); }
  function invTope(n) { return Math.max(0, Math.min(INV_MAX_PIEZAS, n)); }
  /* LA LISTA: [{ codigo, cantidad }] en el orden en que entraron. Cada funcion devuelve una lista NUEVA.
     sumar: un escaneo (+1) o un toque de + o de - (n = -1); el codigo que no estaba entra al final */
  function invSumar(lista, codigo, n, ms) {
    var k = invClave(codigo), mas = n === undefined ? 1 : entero(n), out = invCopia(lista);
    if (!k || !isFinite(mas)) return out;
    for (var i = 0; i < out.length; i++) if (out[i].codigo === k) { out[i].cantidad = invTope(out[i].cantidad + mas); if (ms > 0) out[i].t = ms; return out; }
    var l = { codigo: k, cantidad: invTope(mas) };
    if (ms > 0) l.t = ms;
    out.push(l);
    return out;
  }
  /* poner: la cantidad tecleada, un entero de 0 a 9999; si no lo es, la lista queda como estaba y ok = false */
  function invPoner(lista, codigo, cantidad, ms) {
    var k = invClave(codigo), c = entero(cantidad), vale = isFinite(c) && c >= 0 && c <= INV_MAX_PIEZAS, ok = false;
    var out = invCopia(lista);
    if (vale) out.forEach(function (l) { if (l.codigo === k) { l.cantidad = c; if (ms > 0) l.t = ms; ok = true; } });
    return { lista: out, ok: ok };
  }
  function invQuitar(lista, codigo) { var k = invClave(codigo); return invCopia(lista).filter(function (l) { return l.codigo !== k; }); }
  /* lo que la lista vale contra el catalogo del aparato. validas: lo que entraria (esta en el catalogo y lleva 1 o mas),
     con el codigo como lo escribe el catalogo; sinAlta: codigos que el catalogo no tiene; enCero: los que estan en 0 */
  function invResumen(lista, cat) {
    var out = { lineas: [], validas: [], sinAlta: [], enCero: [], codigos: 0, piezas: 0, contables: [], contadas: 0 };
    (lista || []).forEach(function (l) {
      var a = cat ? M.buscar(cat, l.codigo) : null;
      out.lineas.push({ codigo: l.codigo, cantidad: l.cantidad, prenda: a ? M.prendaDe(a) : '', proveedor: a ? txt(a.proveedor) : '', enCatalogo: !!a });
      if (!a) { out.sinAlta.push(l.codigo); return; }
      /* (W4, contar) para un CONTEO vale todo lo que esta en el catalogo, tambien lo que esta en 0 ('no hay ninguna') */
      var c0 = l.cantidad >= 1 ? l.cantidad : 0;
      out.contables.push({ codigo: a.codigo, cantidad: c0, t: l.t > 0 ? l.t : 0 }); out.contadas += c0;
      if (!(l.cantidad >= 1)) { out.enCero.push(l.codigo); return; }
      out.validas.push({ codigo: a.codigo, cantidad: l.cantidad });
      out.codigos++; out.piezas += l.cantidad;
    });
    return out;
  }
  /* las zonas que ofrece el aparato: las de su region (o todas, si no se sabe la region). zonas: [[zona, sucursal, region]] */
  function invZonas(zonas, region) {
    var base = (zonas && zonas.length) ? zonas : INV_ZONAS, r = txt(region).toUpperCase();
    return base.map(function (z) { return { zona: txt(z[0]).trim(), sucursal: txt(z[1]).trim(), region: txt(z[2]).trim().toUpperCase() }; })
      .filter(function (z) { return z.zona !== '' && (!r || !z.region || z.region === r || z.region === 'AMBAS'); });
  }
  /* (W4, 23/11) LO QUE EL SERVIDOR SABE RECIBIR: 'tipos' del paquete (el extremo lo manda desde su 'c'). Un paquete que no lo
     trae es de un extremo de antes: solo sabe lo del contrato v0, llegadas y traspasos. La pantalla no ofrece lo que no sabe */
  function invSabe(tipos, tipo) {
    if (!Array.isArray(tipos)) return tipo === INV.LLEGADA || tipo === INV.TRASPASO;
    return tipos.some(function (x) { return txt(x).trim().toUpperCase() === tipo; });
  }
  /* que le falta a lo que se quiere registrar ('' = nada). d: { zona } (llegada) o { de, a } (traspaso); zonas: las de invZonas */
  function invFaltas(tipo, d, res, zonas) {
    d = d || {};
    var hay = function (z) { return txt(z) !== '' && (zonas || []).some(function (x) { return x.zona === z; }); };
    if (tipo !== INV.LLEGADA && tipo !== INV.TRASPASO && tipo !== INV.CONTEO) return 'Elige qué fue: una llegada, un traspaso o un conteo.';
    if (tipo === INV.CONTEO) {      /* (W4) el conteo: lo que esta en el catalogo, tambien en 0, y la zona que se conto */
      if (!res || !res.contables || !res.contables.length) return 'No hay nada que contar: escanea o escribe un código.';
      if (res.contables.length > INV_MAX_LINEAS) return 'Son más de ' + INV_MAX_LINEAS + ' códigos: regístralo en dos partes.';
      if (!hay(d.zona)) return 'Elige la zona que contaste.';
      return '';
    }
    if (!res || !res.validas.length) return 'No hay nada que registrar: escanea o escribe un código y ponle cantidad.';
    if (res.validas.length > INV_MAX_LINEAS) return 'Son más de ' + INV_MAX_LINEAS + ' códigos: regístralo en dos partes.';
    if (tipo === INV.LLEGADA) { if (!hay(d.zona)) return 'Elige la zona donde entró.'; return ''; }
    if (!hay(d.de)) return 'Elige de qué zona sale.';
    if (!hay(d.a)) return 'Elige a qué zona va.';
    if (d.de === d.a) return 'La zona de salida y la de llegada son la misma.';
    return '';
  }
  /* EL MOVIMIENTO, como se guarda en el aparato. ctx: { tienda, dispositivo, marca, version, ms, azar }. Solo se llama si
     invFaltas dijo ''. Nace 'pendiente' (por mandar). */
  function invMovimiento(tipo, d, res, ctx) {
    var f = fechaMx(ctx.ms);
    var m = { id: idOperacion(ctx), tipo: tipo, dia: f.dia, hora: f.hora, tienda: txt(ctx.tienda), dispositivo: txt(ctx.dispositivo), marca: txt(ctx.marca),
              version: txt(ctx.version), nota: limpio(d && d.nota).slice(0, INV_MAX_NOTA), lineas: invCopia(res.validas), codigos: res.codigos, piezas: res.piezas,
              creadoMs: ctx.ms, estado: 'pendiente', error: '', detalle: '', revisar: [], kg: txt(ctx.kg), dudoso: false };
    if (tipo === INV.CONTEO) {      /* (W4) cada linea, con el momento en que se toco por ultima vez (si no se sabe, el de registrar) */
      m.zona = txt(d.zona);
      m.lineas = res.contables.map(function (l) { var t = l.t > 0 && l.t <= ctx.ms ? l.t : ctx.ms; return { codigo: l.codigo, cantidad: l.cantidad, t: t, contadoEl: invMomento(t) }; });
      m.codigos = res.contables.length; m.piezas = res.contadas;
    } else if (tipo === INV.LLEGADA) m.zona = txt(d.zona); else { m.de = txt(d.de); m.a = txt(d.a); }
    return m;
  }
  /* un momento como lo quiere la hoja: 'AAAA-MM-DD HH:MM:SS' en el reloj de Mexico */
  function invMomento(ms) { var f = fechaMx(ms); return f.dia + ' ' + f.hora; }
  /* (W4, contar) LO CONTADO CONTRA LO QUE EL APARATO SABE DE ESA ZONA (las existencias bajadas: exis). { sabe, cambian:
     [{ codigo, habia, contado }], iguales }. sabe = false si esa zona no viene en las existencias (no se compara nada).
     Lo de la tienda del aparato va con lo que ella ha vendido y el corte aun no ha leido (pend: exisPendiente), como en
     la busqueda; lo de las demas zonas, tal cual se bajo. Es solo para ensenarlo antes de registrar: no frena nada. */
  function conteoContra(lineas, zona, ex, idx, zt, pend) {
    var out = { sabe: false, cambian: [], iguales: 0 }, z = txt(zona);
    var i = ex && Array.isArray(ex.zonas) ? ex.zonas.indexOf(z) : -1;
    if (z === '' || i < 0) return out;
    out.sabe = true;
    (lineas || []).forEach(function (l) {
      var k = invClave(l.codigo), ns = (idx && idx.get(k)) || [], p = (pend && pend[k]) || { v: 0, b: 0 };
      var mas = zt && z === zt.venta ? p.v : zt && z === zt.bodega ? p.b : 0;
      var habia = Math.max(0, (Number(ns[i]) || 0) + mas);
      if (habia === l.cantidad) out.iguales++; else out.cambian.push({ codigo: l.codigo, habia: habia, contado: l.cantidad });
    });
    return out;
  }
  /* ------------------------------------------------------------------------------------------ RECIBIR POR ESCANEO (W4)
     Un traspaso que esta EN CAMINO (salio de otra sucursal y aun no llega) se recibe escaneando lo que llego. El extremo
     dice lo que esta en camino para ese gerente ('enCamino': las lineas de EN CAMINO de su hoja de captura, por
     operacion). Se elige una operacion, se cuentan las piezas de cada linea y se dice en que zona entran. SOLO SE MANDAN
     LAS LINEAS TOCADAS (una fila de RECIBIR por linea, siempre con sus recibidas); las que no se tocan siguen en camino.
     (W4.1, 24/11; David 23/11 y el 1b-1 de la MATRIZ) LO QUE NO SE MARCA SIGUE EN CAMINO: de cada linea solo se reciben las
     piezas dichas y el resto se puede recibir despues (o en otra zona). Lo que NO llego se dice a proposito: el destino
     'Perdida' (REC_PERDIDA, el mismo texto que la lista de la MATRIZ) saca esas piezas de lo que esta en camino sin
     meterlas en ninguna zona. 'recibidas' nace en null (sin tocar); el 0 ya no se manda (es sin tocar) y un - nunca deja
     un 0. Lo ya registrado desde el aparato y aun sin aplicar se RESTA de lo que esta en camino (recRegistradas, recQuedan). */
  var REC_PERDIDA = 'Perdida';
  function recEsPerdida(z) { return txt(z).trim() === REC_PERDIDA; }
  /* lo que esta en camino, como lo trae 'enCamino', limpio: [{ numero, enviado, de, a, lineas: [{ codigo, enviadas }],
     codigos, piezas }] (de y a: SUCURSALES). Fuera las operaciones sin numero o sin lineas; las lineas del mismo codigo de
     una operacion se suman */
  function recOperaciones(ops) {
    return (Array.isArray(ops) ? ops : []).map(function (o) {
      var ls = [], por = Object.create(null);   /* (W4.2) sin herencia: por codigo */
      ((o && Array.isArray(o.lineas)) ? o.lineas : []).forEach(function (l) {
        var k = invClave(l && l.codigo), n = entero(l && l.enviadas);
        if (!k || !isFinite(n) || n < 1) return;
        if (por[k]) por[k].enviadas += n; else { por[k] = { codigo: k, enviadas: n }; ls.push(por[k]); }
      });
      return { numero: txt(o && o.numero).trim(), enviado: txt(o && o.enviado).trim(), de: txt(o && o.de).trim(), a: txt(o && o.a).trim(), lineas: ls,
               codigos: ls.length, piezas: ls.reduce(function (s, l) { return s + l.enviadas; }, 0) };
    }).filter(function (o) { return o.numero !== '' && o.lineas.length > 0; });
  }
  /* LA LISTA para recibir una operacion: sus lineas, con 'recibidas' en null (sin tocar). Cada funcion devuelve una NUEVA */
  function recLista(op) { return ((op && op.lineas) || []).map(function (l) { return { codigo: l.codigo, enviadas: l.enviadas, recibidas: null }; }); }
  /* (W4.1) al copiar, lo que no es una cantidad de 1 para arriba es sin tocar (un 0 guardado por la version anterior) */
  function recCopia(lista) { return (lista || []).map(function (l) { return { codigo: l.codigo, enviadas: l.enviadas, recibidas: l.recibidas > 0 ? l.recibidas : null }; }); }
  /* un escaneo (+1) o un toque de + o de - (n = -1). que: '' (conto), 'no viene' (ese codigo no va en la operacion) o
     'de mas' (ya estan todas las enviadas: la pieza de mas no entra aqui). Un - que la dejaria en 0 la deja SIN TOCAR */
  function recSumar(lista, codigo, n) {
    var k = invClave(codigo), mas = n === undefined ? 1 : entero(n), out = recCopia(lista), que = 'no viene';
    if (!k || !isFinite(mas)) return { lista: out, que: que };
    out.forEach(function (l) {
      if (l.codigo !== k) return;
      var v = (l.recibidas === null ? 0 : l.recibidas) + mas;
      if (v > l.enviadas) { que = 'de mas'; return; }
      l.recibidas = v <= 0 ? null : v; que = '';
    });
    return { lista: out, que: que };
  }
  /* la cantidad tecleada: un entero de 1 a las enviadas; vacia o 0 = sin tocar (W4.1: el 0 ya no dice 'no llego ninguna'). Si
     no vale, la lista queda como estaba y ok = false */
  function recPoner(lista, codigo, cantidad) {
    var k = invClave(codigo), out = recCopia(lista), ok = false;
    var vacia = cantidad === null || cantidad === undefined || txt(cantidad).trim() === '', c = vacia ? null : entero(cantidad);
    out.forEach(function (l) {
      if (l.codigo !== k) return;
      if (vacia || c === 0) { l.recibidas = null; ok = true; return; }
      if (isFinite(c) && c >= 1 && c <= l.enviadas) { l.recibidas = c; ok = true; }
    });
    return { lista: out, ok: ok };
  }
  /* 'llego completa': esa linea o, sin codigo, TODAS LAS QUE SIGUEN SIN TOCAR (lo ya contado no se pisa) */
  function recCompletar(lista, codigo) {
    var k = codigo === undefined ? null : invClave(codigo), out = recCopia(lista);
    out.forEach(function (l) { if (k === null ? l.recibidas === null : l.codigo === k) l.recibidas = l.enviadas; });
    return out;
  }
  /* lo que se va a mandar: solo las lineas tocadas. { lineas: [{ codigo, cantidad }], completas, parciales (tocadas con menos
     de las que hay en camino), piezasQuedan (las de esas lineas que SIGUEN en camino), sinTocar (lineas enteras que se
     quedan en camino), piezas }. Una linea en 0 (de una lista guardada por la version anterior) es sin tocar */
  function recResumen(lista) {
    var out = { lineas: [], completas: 0, parciales: 0, piezasQuedan: 0, sinTocar: 0, piezas: 0 };
    (lista || []).forEach(function (l) {
      if (l.recibidas === null || l.recibidas === undefined || !(l.recibidas > 0)) { out.sinTocar++; return; }
      out.lineas.push({ codigo: l.codigo, cantidad: l.recibidas });
      out.piezas += l.recibidas;
      if (l.recibidas < l.enviadas) { out.parciales++; out.piezasQuedan += l.enviadas - l.recibidas; } else out.completas++;
    });
    return out;
  }
  /* (W4.1) LO YA REGISTRADO desde este aparato de una operacion: { CODIGO: piezas }. movs: los RECIBIR de esta clave que aun
     no se aplican (el extremo los sigue contando en 'enCamino') */
  function recRegistradas(movs, numero) {
    var out = {}, num = txt(numero).trim();
    (movs || []).forEach(function (m) {
      if (!m || m.tipo !== INV.RECIBIR || txt(m.operacion).trim() !== num) return;
      (m.lineas || []).forEach(function (l) {
        var k = invClave(l && l.codigo), q = entero(l && l.cantidad);
        if (k && isFinite(q) && q > 0) out[k] = (out[k] || 0) + q;
      });
    });
    return out;
  }
  /* (W4.1) LO QUE QUEDA POR RECIBIR de una operacion: sus lineas en camino MENOS lo ya registrado; las que quedan en 0, fuera */
  function recQuedan(op, registradas) {
    return ((op && op.lineas) || []).map(function (l) { return { codigo: l.codigo, enviadas: l.enviadas - ((registradas && registradas[l.codigo]) || 0) }; })
      .filter(function (l) { return l.enviadas > 0; });
  }
  /* las zonas donde puede entrar: las de la SUCURSAL a la que llega la operacion (el director no admite otra). zonas: las de invZonas */
  function recZonas(op, zonas) {
    var s = txt(op && op.a).trim().toUpperCase();
    return s ? (zonas || []).filter(function (z) { return txt(z.sucursal).trim().toUpperCase() === s; }) : [];
  }
  /* que le falta ('' = nada). d: { zona, nota } */
  function recFaltas(op, d, res, zonas) {
    if (!op || !txt(op.numero)) return 'Elige el traspaso que vas a recibir.';
    if (!res || !res.lineas.length) return 'No hay nada que recibir: escanea lo que llegó o toca «Llegó completa».';
    if (res.lineas.length > INV_MAX_LINEAS) return 'Son más de ' + INV_MAX_LINEAS + ' códigos: recíbelo en dos partes.';
    var z = txt(d && d.zona);
    if (recEsPerdida(z)) return '';   /* (W4.1) lo que no llego no entra en ninguna zona */
    if (!z || !recZonas(op, zonas).some(function (x) { return x.zona === z; })) return 'Elige la zona donde entra' + (txt(op.a) ? ' (de ' + txt(op.a) + ')' : '') + ', o Perdida.';
    return '';
  }
  /* EL MOVIMIENTO de recibir, como se guarda en el aparato (solo si recFaltas dijo ''). 'desde' y 'llega' son sucursales */
  function recMovimiento(op, d, res, ctx) {
    var f = fechaMx(ctx.ms);
    return { id: idOperacion(ctx), tipo: INV.RECIBIR, dia: f.dia, hora: f.hora, tienda: txt(ctx.tienda), dispositivo: txt(ctx.dispositivo), marca: txt(ctx.marca),
             version: txt(ctx.version), nota: limpio(d && d.nota).slice(0, INV_MAX_NOTA), operacion: txt(op.numero), desde: txt(op.de), llega: txt(op.a),
             zona: recEsPerdida(d.zona) ? REC_PERDIDA : txt(d.zona), perdida: recEsPerdida(d.zona),
             lineas: invCopia(res.lineas), codigos: res.lineas.length, piezas: res.piezas, quedan: res.piezasQuedan,
             creadoMs: ctx.ms, estado: 'pendiente', error: '', detalle: '', revisar: [], kg: txt(ctx.kg), dudoso: false };
  }
  /* (22/11, W3.5) DE QUIEN ES CADA MOVIMIENTO. Cada gerente tiene SU clave y SU archivo de captura, y el servidor solo
     reconoce un id dentro del archivo de ese gerente. Por eso un movimiento queda ATADO a la clave con la que se registro
     (kg, una huella corta de la clave): con otra clave ni se manda ni se pregunta por el. Si no, en una tablet que usan
     dos gerentes, lo mandado con la clave de A y preguntado con la de B daria NO ESTA y, mandado otra vez, entraria en
     los dos archivos. La huella es FNV-1a de 32 bits (8 letras): sirve para comparar, no guarda ningun secreto (la clave
     ya esta en el aparato). Un movimiento sin kg (de la version anterior) es de la clave que haya. */
  function invHuella(clave) {
    var s = txt(clave), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return s ? ('0000000' + h.toString(16)).slice(-8) : '';
  }
  function invEsDe(m, kg) { return !!m && (!m.kg || m.kg === txt(kg)); }
  /* SE SABE QUE EL SERVIDOR NO LO ESCRIBIO? Estas respuestas salen antes de escribir nada: */
  var INV_NO_ESCRITO = ['op', 'claveG', 'clave', 'aparato', 'cuerpo', 'version', 'forma', 'zona', 'lleno',
                        'pendiente', 'tienda', 'soloInventario', 'sinGerente', 'altas'];   /* (W4.0) el modo lista mira su lista antes de abrir nada */
  /* dudoso: alguna vez se intento mandar y no se supo que paso (sin respuesta, 'ocupado' o algo que no se entiende): puede
     estar escrito. Queda marcado para siempre. Uno de la version anterior (sin la marca) se juzga por su ultimo error. */
  function invDudoso(m) { return m.dudoso === true || (m.dudoso === undefined && !!m.error && INV_NO_ESCRITO.indexOf(m.error) < 0); }
  /* DEVOLVER A LA LISTA: solo lo que seguro no esta en el servidor: por mandar o no aceptado ('forma', 'zona'), y sin duda */
  /* (AP, 24/12) y lo que gerencia ELIMINO entero: el servidor ya dijo que paso con el (no movio nada), asi que no hay duda */
  function invPuedeVolver(m) { return !!m && (m.estado === 'eliminada' || ((m.estado === 'pendiente' || m.estado === 'rechazada') && !invDudoso(m))); }
  /* (AP, 24/12) LO QUE DICE LA PANTALLA de lo que gerencia elimino entero, el boton para sacarlo de ahi y su aviso. Un RECIBIR no
     vuelve a la lista de llegadas: se quita, y su traspaso sigue en camino. (Aqui, para que lo prueben las pruebas del nucleo.) */
  /* el motivo llega del filtro como 'la elimino <quien>: <motivo>'. Si quien es 'gerencia' (cuenta sin nombre), sobra repetirlo */
  function invMotivo(det) { return invDet(det).replace(/^la elimin[oó] gerencia:\s*/i, ''); }
  function invLineaEliminada(det) { var d = invMotivo(det); return /^la elimin[oó]\s/i.test(d) ? d.charAt(0).toUpperCase() + d.slice(1) : 'Eliminada por gerencia' + (d ? ': ' + d : ''); }
  function invQueEliminada(m) {
    var d = m ? invMotivo(m.detalle) : '';
    return 'Gerencia lo eliminó: no movió nada en el inventario' + (d ? ' (' + d + ')' : '') + '. Si hace falta, ' +
      (m && m.tipo === INV.RECIBIR ? 'recíbelo otra vez: el traspaso sigue en camino.' : 'devuélvelo a la lista, corrígelo y regístralo otra vez.');
  }
  function invBotonVolver(m) { return m && m.tipo === INV.RECIBIR ? (m.estado === 'eliminada' ? 'Quitar de aquí' : 'Quitar (no se mandó)') : 'Devolver a la lista'; }
  function invAvisoQuitado(m) { return (m && m.estado === 'eliminada' ? 'Quitado: gerencia lo eliminó; el traspaso ' : 'Quitado: no se mandó nada; el traspaso ') + txt(m && m.operacion) + ' sigue en camino'; }
  function invDevolver(lista, m) {
    var out = invCopia(lista);
    (m && m.lineas || []).forEach(function (l) { out = invSumar(out, l.codigo, l.cantidad, l.t); });      /* (W4) lo contado vuelve con su momento */
    return out;
  }
  /* UNA LINEA 'POR REVISAR' PUEDE SER DE DOS CLASES (W3.5b), y se arreglan distinto:
     - DE FILA: su fila de la hoja de captura sigue sin Estado (el molde la bloqueo al escribirla, o se quedo sin su Listo). Se
       arregla EN ESA FILA: corregirla y marcar Listo otra vez la devuelve a la cola (el extremo la da EN COLA y luego APLICADA).
     - DEL DIRECTOR: el la dejo por revisar con su Estado; esa fila NO se vuelve a leer nunca: hay que registrarla otra vez.
     Se distinguen por el texto del extremo (los dos unicos que da para una fila sin Estado). */
  function invDeFila(detalle) { var d = txt(detalle); return /^la hoja de captura dice/i.test(d) || /no tiene Listo/i.test(d); }
  /* POR QUIEN SE PREGUNTA AL SERVIDOR (W3.5b): por lo que esta en la cola ('enviada') y, durante INV_SIGUE_MS, por lo que
     quedo 'por revisar' con alguna linea DE FILA (lo unico que puede cambiar). */
  /* (W4) LAS TRES CLASES de linea por revisar: 'vacia' (la fila ya no es de este movimiento: se vacio en la hoja o se uso para
     otra cosa; si no se habia aplicado y se quiere, se registra otra vez), 'fila' (se arregla en su fila) y 'otra' (la dejo
     el director: se registra otra vez). l: { codigo, detalle, noEsta } */
  function invClaseLinea(l) {
    if (!l) return 'otra';
    if (l.eliminada) return 'eliminada';   /* (AP, 24/12) gerencia la elimino: no entro y ya no cambia */
    if (l.noEsta || /ya no es de este movimiento/i.test(txt(l.detalle))) return 'vacia';
    return invDeFila(l.detalle) ? 'fila' : 'otra';
  }
  var INV_SIGUE_MS = 7 * 24 * 3600000;
  function invSeSigue(m, ahoraMs) {
    if (!m) return false;
    if (m.estado === 'enviada') return true;
    if (m.estado !== 'revisar' || ahoraMs - (m.enviadaMs || m.creadoMs || 0) >= INV_SIGUE_MS) return false;
    return (m.revisar || []).some(function (l) { return invClaseLinea(l) === 'fila'; });
  }
  /* por cuales se pregunta, en su orden: primero la cola y despues lo por revisar (una llamada lleva hasta 50 ids). kg: la
     huella de la clave de gerencia puesta en el aparato (solo los de esa clave) */
  function invPorPreguntar(movs, kg, ahoraMs) {
    var s = (movs || []).filter(function (m) { return invSeSigue(m, ahoraMs) && invEsDe(m, kg); });
    return s.filter(function (m) { return m.estado === 'enviada'; }).concat(s.filter(function (m) { return m.estado !== 'enviada'; }));
  }
  /* CADA CUANTO PREGUNTAR: seguido al principio (el director tarda 1 o 2 minutos) y cada vez menos si la cola tarda (0 = no
     hay por que preguntar). movs: los que se siguen de esta clave (invSeSigue). El ritmo lo marca lo mas nuevo de la cola;
     lo 'por revisar' se sigue sin prisa (si es lo unico que queda, al paso lento). */
  var INV_PASOS = [[5 * 60000, 20000], [60 * 60000, 120000]], INV_LENTO = 15 * 60000;
  function invCadaCuanto(movs, ahoraMs) {
    var joven = Infinity, hay = false;
    (movs || []).forEach(function (m) {
      hay = true;
      if (m.estado === 'revisar') return;
      var t = Math.max(0, ahoraMs - (m.enviadaMs || m.creadoMs || 0)); if (t < joven) joven = t;
    });
    if (!hay) return 0;
    for (var i = 0; i < INV_PASOS.length; i++) if (joven < INV_PASOS[i][0]) return INV_PASOS[i][1];
    return INV_LENTO;
  }
  /* lo que viaja al servidor: el movimiento sin lo que solo le sirve al aparato */
  function invCuerpo(m) {
    var o = { id: m.id, tipo: m.tipo, dia: m.dia, hora: m.hora, nota: txt(m.nota), lineas: invCopia(m.lineas).map(function (l) { return { codigo: l.codigo, cantidad: l.cantidad }; }) };
    if (m.tipo === INV.CONTEO) { o.zona = m.zona; o.lineas = (m.lineas || []).map(function (l) { return { codigo: l.codigo, cantidad: l.cantidad, contadoEl: txt(l.contadoEl) }; }); }
    else if (m.tipo === INV.LLEGADA) o.zona = m.zona;
    else if (m.tipo === INV.RECIBIR) { o.operacion = m.operacion; o.zona = m.zona; }
    else { o.de = m.de; o.a = m.a; }
    return o;
  }
  /* que hacer con la respuesta de 'inventario' (r = null: no hubo). { estado, error, parar, detalle }
     - ok y 'recibido' es su id (llegue nuevo o repetido): 'enviada' (en la cola del director).
     - 'forma' o 'zona': ESTE movimiento no vale tal como va: 'rechazada', no se manda mas.
     - 'op' (el servidor aun no recibe inventario), 'claveG', 'clave', 'aparato', 'cuerpo', 'lleno' (la hoja de captura
       de ese gerente no tiene filas libres): sigue 'pendiente' y no se reintenta sola hasta que alguien haga algo.
       Lo demas: 'pendiente' y se reintenta.
     'dudoso' (W3.5): true si tras este intento NO se sabe si el servidor lo escribio (sin respuesta, 'ocupado', algo que
     no se entiende); false si se sabe que no (las de INV_NO_ESCRITO) o que si (recibido). */
  function invTrasMandar(r, m) {
    if (!r || typeof r !== 'object') return { estado: 'pendiente', error: 'sin respuesta', parar: false, detalle: '', dudoso: true };
    if (!r.ok) {
      var e = txt(r.error) || 'rechazo', seguro = INV_NO_ESCRITO.indexOf(e) >= 0;
      /* (W4) 'aclara': un rechazo por la FORMA dice que ese cuerpo no vale, y es el mismo de los intentos de antes: si habia duda de si
         alguno llego a escribirse, ya no la hay (no se escribio) y se puede devolver a la lista. Por la zona no: pudo desactivarse despues. */
      if (e === 'forma' || e === 'zona') return { estado: 'rechazada', error: e, parar: false, detalle: txt(r.detalle), dudoso: false, aclara: e === 'forma' };
      /* (W4.4) 'mundo': lo contesto un servidor que no es el de este sitio. En el SUYO no hay nada escrito (no deja duda) y no se reintenta solo */
      if (e === 'mundo') return { estado: 'pendiente', error: e, parar: true, detalle: txt(r.detalle), dudoso: false };
      return { estado: 'pendiente', error: e, parar: e === 'op' || e === 'claveG' || e === 'clave' || e === 'aparato' || e === 'cuerpo' || e === 'lleno' || LISTA_PARAN.indexOf(e) >= 0,   /* (W4.0) */
               detalle: txt(r.detalle), dudoso: !seguro };
    }
    if (txt(r.recibido) !== m.id) return { estado: 'pendiente', error: 'respuesta incompleta', parar: false, detalle: '', dudoso: true };
    return { estado: 'enviada', error: '', parar: false, detalle: '', dudoso: false };
  }
  /* lo que el servidor dice de un movimiento ya mandado. e: { id, estado: 'EN COLA' | 'APLICADA' | 'POR REVISAR' | 'PARTE' |
     'NO ESTA', detalle, lineas: [{ codigo, estado, detalle }] }. Devuelve null si no cambia nada (sigue como estaba) o
     { estado: 'aplicada' | 'revisar' | 'enviada', detalle, revisar: [{ codigo, detalle }] }. 'PARTE': unas lineas
     entraron y otras no. 'NO ESTA' (W3.5): el servidor lo recibio y ahora, con ESTA clave, no lo encuentra (se registro
     con la de otro gerente, o alguien borro su apunte): NO se manda otra vez sola, porque el id solo protege dentro del
     archivo de un gerente y podria entrar dos veces; sigue 'enviada' con ese aviso y se sigue preguntando. */
  var INV_NO_ESTA = 'el servidor no lo encuentra con esta clave de gerencia';
  /* (AP, 24/12) EL FILTRO DE APROBACION. El extremo anade dos estados (los de la hoja POR APROBAR de la MATRIZ):
     - 'POR APROBAR': lo recibio y espera a gerencia; no mueve existencias. Aqui sigue 'enviada' (se sigue preguntando) con
       este aviso. Al aprobarlo vuelve a EN COLA y luego APLICADA.
     - 'ELIMINADA' (todas sus lineas): gerencia lo elimino; el detalle es su motivo. Aqui queda 'eliminada' (ya no cambia) y
       se puede devolver a la lista para corregirlo. Una LINEA eliminada dentro de PARTE o POR REVISAR va con las de por
       revisar, con su marca (eliminada), y no se sigue preguntando por ella.
     Lo que llega es dato del servidor: se guarda como texto, recortado, y la pantalla lo pinta como texto. */
  var INV_POR_APROBAR = 'espera la aprobacion de gerencia', INV_DET_MAX = 300;
  function invDet(x) { return (typeof x === 'string' || typeof x === 'number' ? String(x) : '').replace(/\s+/g, ' ').trim().slice(0, INV_DET_MAX); }   /* solo texto, en un renglon, recortado */
  function invTrasEstado(m, e) {
    if (!e || typeof e !== 'object' || txt(e.id) !== m.id) return null;
    var que = txt(e.estado), ls = Array.isArray(e.lineas) ? e.lineas : [], rev = m.estado === 'revisar';
    if (que === 'APLICADA') return { estado: 'aplicada', detalle: txt(e.detalle), revisar: [] };
    if (que === 'ELIMINADA') return { estado: 'eliminada', detalle: invDet(e.detalle), revisar: [] };   /* (AP) */
    if (que === 'POR REVISAR' || que === 'PARTE') {
      /* (W4) una linea 'NO ESTA' (su fila se vacio en la hoja de captura, o se uso para otra cosa) tampoco entro: va con las
         de por revisar, con su marca (noEsta), para que la pantalla no diga que 'lo que no lleva aviso si entro' */
      var t = { estado: 'revisar', detalle: txt(e.detalle),
                revisar: ls.filter(function (l) { return l && (txt(l.estado) === 'POR REVISAR' || txt(l.estado) === 'NO ESTA' || txt(l.estado) === 'ELIMINADA'); }).map(function (l) {
                  var x = { codigo: txt(l.codigo), detalle: txt(l.estado) === 'ELIMINADA' ? invDet(l.detalle) : txt(l.detalle) };
                  if (txt(l.estado) === 'NO ESTA') x.noEsta = true;
                  if (txt(l.estado) === 'ELIMINADA') x.eliminada = true;   /* (AP) */
                  return x;
                }) };
      return rev && txt(m.detalle) === t.detalle && JSON.stringify(m.revisar || []) === JSON.stringify(t.revisar) ? null : t;   /* sigue igual */
    }
    /* (W3.5b) lo que estaba 'por revisar': si el servidor lo da EN COLA, el gerente lo arreglo en su hoja y lo marco otra
       vez: vuelve a la cola. Si ya no lo encuentra (lo archivaron o lo borraron), se queda como estaba. */
    /* (AP) espera a gerencia: sigue vivo, con su aviso (tambien si antes estaba por revisar y se arreglo en la hoja) */
    if (que === 'POR APROBAR') return m.estado === 'enviada' && m.detalle === INV_POR_APROBAR ? null : { estado: 'enviada', detalle: INV_POR_APROBAR, revisar: [] };
    if (rev) return que === 'EN COLA' ? { estado: 'enviada', detalle: '', revisar: [] } : null;
    if (que === 'NO ESTA') return m.detalle === INV_NO_ESTA ? null : { estado: 'enviada', detalle: INV_NO_ESTA, revisar: [] };
    if (m.detalle === INV_POR_APROBAR) return que === 'EN COLA' ? { estado: 'enviada', detalle: '', revisar: [] } : null;   /* (AP) aprobado: otra vez en la cola; lo raro no le quita el aviso */
    if (m.detalle === INV_NO_ESTA) return { estado: 'enviada', detalle: '', revisar: [] };   /* volvio a aparecer: sigue en la cola */
    return null;
  }

  /* ============================================================ LAS EXISTENCIAS PARA LA BUSQUEDA (contrato v3, 3 i: 'exis')
     'bajar' trae, aparte del catalogo y con su sello, las existencias de las zonas de la REGION de la tienda:
     { sello, zonas: [nombre], filas: [[codigo, n por zona...]], cortes: { tienda: 'AAAA-MM-DD HH:MM:SS' } }. La pantalla las
     ENSENA en la busqueda (en que tienda hay); no frenan ninguna venta. A lo de SU tienda le aplica encima lo que la tienda
     ha movido y el corte aun no ha leido (exisPendiente): las existencias publicadas son las de la MATRIZ, que solo bajan
     por ventas al correr el corte. */
  /* lo que llego, limpio para guardar; null si no trae nada que guardar (no vino, o vino { igual: true }) */
  function exisLimpio(x) {
    if (!x || typeof x !== 'object' || x.igual || !Array.isArray(x.zonas)) return null;
    var zonas = x.zonas.map(function (z) { return txt(z).trim(); }), filas = [], cortes = {};
    (Array.isArray(x.filas) ? x.filas : []).forEach(function (f) {
      if (!Array.isArray(f)) return;
      var k = invClave(f[0]);
      if (!k) return;
      filas.push([k].concat(zonas.map(function (z, i) { var n = Number(f[i + 1]); return isFinite(n) ? n : 0; })));
    });
    if (x.cortes && typeof x.cortes === 'object') Object.keys(x.cortes).forEach(function (ti) { var v = txt(x.cortes[ti]).trim(); if (v) cortes[ti] = v; });
    return { sello: txt(x.sello), zonas: zonas, filas: filas, cortes: cortes };
  }
  /* el indice: CODIGO -> [n por zona] */
  function exisIndice(ex) {
    var m = new Map();
    ((ex && ex.filas) || []).forEach(function (f) { m.set(f[0], f.slice(1)); });
    return m;
  }
  /* LAS DOS ZONAS DE UNA TIENDA: { venta, bodega } (sus nombres; '' la que no haya). zonasPaq: [[zona, sucursal, region,
     ventas]] del paquete. La de venta (de la que el corte descuenta lo vendido): la UNICA de la sucursal que trae 'SI' en el
     cuarto dato; si no viene ese dato, la que se llama como la sucursal o '<sucursal> Tienda'. La bodega: '<sucursal>
     Bodega'; o, con el cuarto dato, la otra zona de la sucursal si solo hay una mas. */
  function exisZonasDe(zonasPaq, tienda) {
    var nom = function (x) { return sinAcentos(x).replace(/\s+/g, ' ').trim(); }, s = nom(tienda);
    var suyas = (Array.isArray(zonasPaq) ? zonasPaq : []).filter(function (z) { return Array.isArray(z) && s !== '' && nom(z[1]) === s; });
    var marcadas = suyas.filter(function (z) { return nom(z[3]) === 'si'; });
    var venta = marcadas.length === 1 ? marcadas[0] : (suyas.filter(function (z) { return nom(z[0]) === s || nom(z[0]) === s + ' tienda'; })[0] || null);
    var bodega = suyas.filter(function (z) { return z !== venta && nom(z[0]) === s + ' bodega'; })[0] || null;
    if (!bodega && venta && marcadas.length === 1) { var otras = suyas.filter(function (z) { return z !== venta; }); if (otras.length === 1) bodega = otras[0]; }
    return { venta: venta ? txt(venta[0]).trim() : '', bodega: bodega ? txt(bodega[0]).trim() : '' };
  }
  /* LO QUE LA TIENDA HA MOVIDO Y EL CORTE AUN NO HA LEIDO: { CODIGO: { v: cambio en la zona de venta, b: en la bodega } }.
     filas: las que guarda la tablet (las suyas y las de la otra tablet de la tienda). al: cortes[tienda] ('' si aun no hay
     corte). CON CORTE cuentan las filas sin 'recibida' o recibidas despues de 'al' (lo recibido hasta 'al', el corte ya lo
     leyo: va dentro de lo publicado). SIN CORTE, solo las de hoy. Con la tabla del corte (P5): VENTA, CAMBIO - lleva y
     RETIRO DE PRENDA, -cantidad; DEVOLUCION y CAMBIO - devuelve, +cantidad; ENTREGA, -1; los MOVER, entre las dos zonas;
     PAGO, APARTADO y ABONO, nada. Un ticket anulado no cuenta; SALVO (W4) el anulado DESPUES de que el corte leyera sus
     lineas y cuya anulacion el corte aun no ha leido: el corte desconto lo suyo y la tablet lo devuelve por su cuenta (el
     efecto contrario) hasta que el corte lea la anulacion y lo deshaga el. */
  function exisPendiente(filas, al, hoy) {
    var fs = (filas || []).filter(Boolean), an = anulados(fs), out = {}, corte = txt(al).trim();   /* (W4.2) claves = invClave: en MAYUSCULAS, no chocan con nada heredado; se devuelve un objeto corriente */
    var pon = function (cod, v, b) { var k = invClave(cod); if (!k) return; var o = out[k] || (out[k] = { v: 0, b: 0 }); o.v += v; o.b += b; };
    var leida = function (f) { return corte !== '' && txt(f.recibida) !== '' && txt(f.recibida) <= corte; };   /* el corte ya la leyo */
    fs.forEach(function (f) {
      if (f.clase !== 'LINEA') return;
      var s = 1;
      if (an[f.ticket]) {
        if (!(leida(f) && !leida(an[f.ticket]))) return;
        s = -1;
      } else if (corte) { if (leida(f)) return; } else if (f.dia !== hoy) return;
      var c = entero(f.cantidad), q = f.tipo;
      if (!(c >= 1)) c = 0;
      if (q === T.VENTA || q === T.CAMBIO_LLEVA || q === T.RETIRO_DE_PRENDA) pon(f.codigo, -c * s, 0);
      else if (q === T.DEVOLUCION || q === T.CAMBIO_DEVUELVE) pon(f.codigo, c * s, 0);
      else if (q === T.ENTREGA) pon(f.codigo, -1 * s, 0);
      else if (q === T.MOVER_A_BODEGA) pon(f.codigo, -c * s, c * s);
      else if (q === T.MOVER_A_TIENDA) pon(f.codigo, c * s, -c * s);
    });
    return out;
  }
  /* LO QUE SE ENSENA DE UN ARTICULO: { tienda: n | null, bodega: n | null, otras: [{ zona, n }] } (null = esa zona no se sabe);
     null si no hay existencias guardadas. Lo de la tienda, con lo pendiente encima y nunca menos de 0; las demas zonas de la
     region, solo las que tienen algo. ex: lo guardado; idx: exisIndice(ex); zt: exisZonasDe; pend: exisPendiente */
  function exisDe(codigo, ex, idx, zt, pend) {
    if (!ex || !Array.isArray(ex.zonas) || !ex.zonas.length) return null;
    var k = invClave(codigo), ns = (idx && idx.get(k)) || [], p = (pend && pend[k]) || { v: 0, b: 0 }, z = zt || { venta: '', bodega: '' };
    var de = function (zona, mas) { var i = zona ? ex.zonas.indexOf(zona) : -1; return i < 0 ? null : Math.max(0, (Number(ns[i]) || 0) + mas); };
    var out = { tienda: de(z.venta, p.v), bodega: de(z.bodega, p.b), otras: [] };
    ex.zonas.forEach(function (zona, i) {
      if (zona === z.venta || zona === z.bodega) return;
      var n = Number(ns[i]) || 0;
      if (n > 0) out.otras.push({ zona: zona, n: n });
    });
    return out;
  }
  /* la linea que se ensena: 'tienda 3 · bodega 10 · Zipolite Tienda 2'; 'sin existencia' si no hay en ningun sitio; '' sin datos */
  function exisTexto(e) {
    if (!e) return '';
    var ps = [];
    if (e.tienda !== null) ps.push('tienda ' + e.tienda);
    if (e.bodega !== null) ps.push('bodega ' + e.bodega);
    var hay = (e.tienda || 0) + (e.bodega || 0) > 0 || e.otras.length > 0;
    if (!hay) return 'sin existencia';
    e.otras.forEach(function (o) { ps.push(o.zona + ' ' + o.n); });
    return ps.join(' · ');
  }
  /* de cuando es lo que se ensena: 'Existencias bajadas hoy a las 14:05' (o 'el 21/11 a las 18:30') y hasta cuando van contadas
     las ventas de las otras tiendas. bajadoMs: cuando lo bajo la tablet; cortes: los de exis; tienda: la de la tablet; ahoraMs */
  function exisPie(ex, bajadoMs, tienda, ahoraMs) {
    if (!ex || !Array.isArray(ex.zonas) || !ex.zonas.length || !bajadoMs) return '';
    var b = fechaMx(bajadoMs), h = fechaMx(ahoraMs), dm = function (dia) { return dia.slice(8, 10) + '/' + dia.slice(5, 7); };
    var cuando = (b.dia === h.dia ? 'hoy' : 'el ' + dm(b.dia)) + ' a las ' + b.hora.slice(0, 5);
    var otros = Object.keys(ex.cortes || {}).filter(function (ti) { return ti !== tienda; }).map(function (ti) { return txt(ex.cortes[ti]); }).filter(Boolean).sort();
    var ventas = otros.length ? 'las ventas de las otras tiendas, al corte del ' + dm(otros[0].slice(0, 10)) + ' ' + otros[0].slice(11, 16)
                              : 'las ventas de las otras tiendas aún no se descuentan';
    var aqui = txt((ex.cortes || {})[tienda]) ? 'lo vendido aquí ya va restado' : 'lo vendido aquí hoy ya va restado';
    return 'Existencias bajadas ' + cuando + (ahoraMs - bajadoMs > EXIS_VIEJO_MS ? ' (hace más de media hora: toca Renovar si hay red)' : '') + ' · ' + aqui + ' · ' + ventas + '.';
  }
  var EXIS_VIEJO_MS = 30 * 60000;

  /* (David, 22/12 17:34) LO QUE LLEVA GANADO EN LA SEMANA, APROXIMADO, con la misma cuenta de la nomina (repComisionDe_ de la biblioteca):
     el sueldo son sus horas por lo que se paga la hora; un ticket es PLUS si su neto (ya con descuento) pasa de 'plusDesde'; la comision
     ordinaria es 'pct' de lo que NO es PLUS, con el tope de 'tope' por cada 'porJornada' horas; los PLUS llevan su 'pctPlus' aparte y sin
     tope; y si alcanzo una meta, el porcentaje de esa meta sobre TODO lo vendido sustituye a las dos. Es APROXIMADO porque las horas son las
     MARCADAS en la tablet: la nomina paga por medias horas, con el horario acordado y con los ajustes de gerencia.
     d: { neto, tickets: [el neto de cada ticket], min: minutos marcados }; regla: { porHora, pct, tope, porJornada, plusDesde, pctPlus };
     metas: [{ meta, pct }] de menor a mayor. Devuelve { horas, sueldo, comision, pct (el que se aplico), porMeta, topada, tope, plus: { n, venta } }. */
  /* (colectiva, 24/12) true si la tienda entera (lo vendido entre todas en la semana) ya llego a su meta colectiva: llegar justo cuenta */
  function colectivaHecha(total, colec) { return !!(colec && M.N(colec.meta) > 0 && M.N(total) >= M.N(colec.meta)); }
  /* (David, 24/12 17:57) LA COMISION POR TICKET de una tienda sin horas ni metas (Boutique): el porcentaje de CADA ticket de 'desde'
     pesos o mas (justo 'desde' ya cuenta). Los tickets menores no comisionan y no se suman entre si. tickets: el neto de cada ticket
     de la semana (sin los anulados). Devuelve { comision, n: cuantos tickets comisionan, venta: lo que suman, pct, desde }.
     Sin regla, o con una sin cifra o sin porcentaje, la comision es 0. Es APROXIMADA: lo que se paga lo calcula la nomina. */
  function comisionTickets(tickets, regla) {
    var desde = M.N(regla && regla.desde), pct = M.N(regla && regla.pct), venta = 0, n = 0;
    if (desde > 0 && pct > 0) (Array.isArray(tickets) ? tickets : []).forEach(function (x) { var v = M.N(x); if (v >= desde) { venta += v; n++; } });
    return { comision: M.red2(venta * pct / 100), n: n, venta: M.red2(venta), pct: pct > 0 ? pct : 0, desde: desde > 0 ? desde : 0 };
  }
  function pagoAprox(d, regla, metas, colec) {
    d = d || {}; regla = regla || {};
    var neto = M.N(d.neto), horas = Math.max(0, M.N(d.min)) / 60;
    var ventaPlus = 0, nPlus = 0;
    (d.tickets || []).forEach(function (t) { var x = M.N(t); if (x > M.N(regla.plusDesde)) { ventaPlus += x; nPlus++; } });
    var hecha = null;
    (metas || []).forEach(function (m) { if (m && m.meta > 0 && neto >= m.meta) hecha = m; });      /* la mas alta que ya alcanzo */
    /* (colectiva, 24/12) colec = { pct } SOLO si la tienda entera ya llego a su meta colectiva (lo decide quien llama): cuenta como
       meta alcanzada con ese porcentaje, salvo que ella sola ya tenga uno igual o mayor (la nomina: alcanzada = su meta O la colectiva) */
    var porColec = false;
    if (colec && M.N(colec.pct) > 0 && (!hecha || M.N(colec.pct) > M.N(hecha.pct))) { hecha = { meta: M.N(colec.meta), pct: M.N(colec.pct) }; porColec = true; }
    var tope = (regla.porJornada > 0 ? horas / regla.porJornada : 0) * M.N(regla.tope);
    var ord = (neto - ventaPlus) * M.N(regla.pct) / 100;
    var comBase = Math.max(0, hecha ? neto * hecha.pct / 100 : Math.min(ord, tope));
    var comPlus = hecha ? 0 : ventaPlus * M.N(regla.pctPlus) / 100;
    var r = { horas: horas, sueldo: M.red2(horas * M.N(regla.porHora)), comision: M.red2(comBase + comPlus), pct: hecha ? hecha.pct : M.N(regla.pct), porMeta: !!hecha,
              topada: !hecha && ord > tope, tope: M.red2(tope), plus: { n: nPlus, venta: M.red2(ventaPlus) } };
    if (porColec) r.porColectiva = true;      /* solo cuando aplica: lo demas sale igual que antes */
    return r;
  }

  return {
    VERSION: VERSION, ENC: ENC, NUMEROS: NUMEROS, MAX_TANDA: MAX_TANDA, SIN_CLAVE: SIN_CLAVE, claveOSin: claveOSin, sinClavesDe: sinClavesDe, mundoDe: mundoDe, mundoMalo: mundoMalo,
    secretoValido: secretoValido, secretoNuevo: secretoNuevo, altaDe: altaDe, listaDe: listaDe, faltaPermiso: faltaPermiso, claveDeLista: claveDeLista, LISTA_PARAN: LISTA_PARAN,
    fechaMx: fechaMx, reloj: reloj, desfaseMin: desfaseMin, nuevoDispositivo: nuevoDispositivo, azar4: azar4, idOperacion: idOperacion,
    venta: venta, apartado: apartado, abono: abono, entrega: entrega, cambio: cambio, devolucion: devolucion, mover: mover,
    efectivo: efectivo, salida: salida, SALIDAS: SALIDAS, claseSalida: claseSalida, suenaASueldo: suenaASueldo, sueldosDeCaja: sueldosDeCaja, turno: turno, pasosDeTurno: pasosDeTurno, estadoTurno: estadoTurno, caja: caja, anula: anula,
    resumen: resumen, puedeAnular: puedeAnular, apartados: apartados, buscar: buscar,
    tanda: tanda, trasSubir: trasSubir, espera: espera, estadoHoja: estadoHoja, comprobarMias: comprobarMias, unirDia: unirDia,
    otrosDeHoy: otrosDeHoy, turnos: turnos, marcasDeTurno: marcasDeTurno, propuestaInicio: propuestaInicio, efectivoTrasFin: efectivoTrasFin, cierreAtrasado: cierreAtrasado, MARCA_NC: MARCA_NC, noComisiona: noComisiona,
    etqSinMarca: etqSinMarca, estadoCaja: estadoCaja, arqueo: arqueo, copia: copia,
    colorProveedor: colorProveedor, proveedorDe: proveedorDe, proveedoresDe: proveedoresDe,
    num: num, limpio: limpio, sinAcentos: sinAcentos, enumerar: enumerar, conClientaEnNotas: conClientaEnNotas,
    INV: INV, INV_MAX_LINEAS: INV_MAX_LINEAS, INV_MAX_PIEZAS: INV_MAX_PIEZAS, invSumar: invSumar, invPoner: invPoner, invQuitar: invQuitar, invResumen: invResumen, invMomento: invMomento, conteoContra: conteoContra,
    invZonas: invZonas, invSabe: invSabe, invFaltas: invFaltas, invMovimiento: invMovimiento, invCuerpo: invCuerpo, invTrasMandar: invTrasMandar, invTrasEstado: invTrasEstado,
    puedeOperar: puedeOperar, movimientosCaja: movimientosCaja, ticketsParaAnadir: ticketsParaAnadir, anadirPideConfirmar: anadirPideConfirmar, anuladasDe: anuladasDe, sigueEnTurno: sigueEnTurno, cuentaCambio: cuentaCambio,
    pagoPide: pagoPide, letrasYCifras: letrasYCifras, mixtoSugerir: mixtoSugerir, actividad: actividad,      /* (W4.5) */
    pagoAprox: pagoAprox, colectivaHecha: colectivaHecha,      /* (22/12) */
    verTiendasDe: verTiendasDe, sueldosTiendasDe: sueldosTiendasDe, sufijoTienda: sufijoTienda, piezasDe: piezasDe, tiendasParaVer: tiendasParaVer,      /* (SUP, 24/12) */
    comisionTickets: comisionTickets,      /* (David, 24/12) */
    horasGDe: horasGDe,      /* (HG, 25/12) */
    nombreLlano: nombreLlano,
    cobroDe: cobroDe, MARCA_COBRO: MARCA_COBRO, sinMarcaCobro: sinMarcaCobro,      /* (David, 29/12) */
    INV_NO_ESTA: INV_NO_ESTA, INV_POR_APROBAR: INV_POR_APROBAR, INV_DET_MAX: INV_DET_MAX, invQueEliminada: invQueEliminada, invMotivo: invMotivo, invLineaEliminada: invLineaEliminada, invBotonVolver: invBotonVolver, invAvisoQuitado: invAvisoQuitado, invHuella: invHuella, invEsDe: invEsDe, invDudoso: invDudoso, invPuedeVolver: invPuedeVolver, invDevolver: invDevolver, invCadaCuanto: invCadaCuanto,
    INV_SIGUE_MS: INV_SIGUE_MS, invSeSigue: invSeSigue, invPorPreguntar: invPorPreguntar, invDeFila: invDeFila, invClaseLinea: invClaseLinea,
    exisLimpio: exisLimpio, exisIndice: exisIndice, exisZonasDe: exisZonasDe, exisPendiente: exisPendiente, exisDe: exisDe, exisTexto: exisTexto, exisPie: exisPie, EXIS_VIEJO_MS: EXIS_VIEJO_MS,
    recOperaciones: recOperaciones, recLista: recLista, recSumar: recSumar, recPoner: recPoner, recCompletar: recCompletar, recResumen: recResumen,
    recZonas: recZonas, recFaltas: recFaltas, recMovimiento: recMovimiento,
    REC_PERDIDA: REC_PERDIDA, recEsPerdida: recEsPerdida, recRegistradas: recRegistradas, recQuedan: recQuedan
  };
});
