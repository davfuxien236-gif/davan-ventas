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

  var VERSION = 'w3.1';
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
      if (!art && limpio(l.proveedor)) notas = limpio('proveedor: ' + limpio(l.proveedor) + (notas ? ' / ' + notas : ''));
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
    if (defs.length > MAX_LINEAS) f.push('un ticket de ' + MAX_LINEAS + ' filas como mucho (partelo en dos)');
    if (f.length) return fin(f, []);
    return fin([], conObs(lineas(ctx, tk, defs), b.obs), { ticket: tk.id, nticket: tk.nticket, total: total });
  }

  /* APARTADO: b = { codigo, precio (solo si el catalogo no lo trae), cliente, clienta ('nombre y telefono'), anticipo,
     forma, nticket, cuenta (el numero de apartado de este aparato hoy) } */
  function apartado(ctx, b) {
    var p = prenda(ctx, { codigo: b.codigo, cantidad: 1, precio: b.precio }, 'la pieza'), f = p.faltas.slice();
    var m = num(b.anticipo);
    f = f.concat(faltaCliente(b.cliente));
    if (!conClientaEnNotas(b.clienta)) f.push('el nombre y el telefono de la clienta (2 letras y 7 cifras)');
    if (!(m > 0)) f.push('el anticipo'); else f = f.concat(faltaForma(b.forma, 'la forma de pago del anticipo'));
    if (p.art && p.precio > 0 && m - p.precio > 0.005) f.push('un anticipo que no pase del precio (' + M.dinero(p.precio) + ')');
    if (!txt(ctx.marca)) f.push('la marca de esta tablet (abre una vez con red)');
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket, cliente: b.cliente });
    var fo = M.folio(ctx.etqTienda, fechaMx(ctx.ms).dia, ctx.etqVendedora, ctx.marca, b.cuenta);
    var fs = lineas(ctx, tk, [
      { tipo: T.APARTADO, codigo: p.art.codigo, prenda: M.prendaDe(p.art), cantidad: 1, precio: p.precio, folio: fo, notas: b.clienta },
      { tipo: T.ABONO, cantidad: 1, precio: M.red2(m), pago: b.forma, folio: fo }]);
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, folio: fo, total: M.red2(m) });
  }

  /* ABONO: b = { apartado: { folio, saldo }, monto, forma, nticket, obs } */
  function abono(ctx, b) {
    var f = [], a = b.apartado, m = num(b.monto);
    if (!a || !txt(a.folio)) f.push('el folio');
    if (!(m > 0)) f.push('el importe');
    f = f.concat(faltaForma(b.forma));
    if (a && m > 0 && m - Number(a.saldo) > 0.005) f.push('un importe que no pase del saldo (' + M.dinero(Number(a.saldo) || 0) + ')');
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    var fs = conObs(lineas(ctx, tk, [{ tipo: T.ABONO, cantidad: 1, precio: M.red2(m), pago: b.forma, folio: a.folio }]), b.obs);
    return fin([], fs, { ticket: tk.id, nticket: tk.nticket, total: M.red2(m) });
  }

  /* ENTREGA: b = { apartado: { folio, saldo, codigo, prenda }, forma (solo si hay saldo), nticket, obs } */
  function entrega(ctx, b) {
    var f = [], a = b.apartado;
    if (!a || !txt(a.folio)) return fin(['el folio'], []);
    var saldo = M.red2(Number(a.saldo) || 0);
    if (saldo < 0) f.push('un apartado con el saldo bien (avisa a gerencia)');
    if (saldo > 0) f = f.concat(faltaForma(b.forma, 'la forma de pago del saldo'));
    if (f.length) return fin(f, []);
    var art = vacio(a.codigo) ? null : M.buscar(ctx.cat, a.codigo);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    var fs = conObs(lineas(ctx, tk, [{ tipo: T.ENTREGA, codigo: art ? art.codigo : txt(a.codigo), prenda: art ? M.prendaDe(art) : txt(a.prenda),
                                       cantidad: 1, precio: saldo, pago: saldo > 0 ? b.forma : '', folio: a.folio }]), b.obs);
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
    if (f.length === 0 && dif !== 0) f = f.concat(faltaForma(b.forma, 'la forma de pago de la diferencia (' + M.dinero(dif) + ')'));
    if (f.length) return fin(f, [], { diferencia: dif });
    if (dif !== 0) defs[primera].pago = b.forma;
    var tk = ticketDe(ctx, { nticket: b.nticket, cliente: b.cliente });
    return fin([], conObs(lineas(ctx, tk, defs), b.obs), { ticket: tk.id, nticket: tk.nticket, diferencia: dif, total: dif });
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
    f = f.concat(faltaForma(b.forma, 'como se devuelve el dinero'));
    if (f.length) return fin(f, []);
    var tk = ticketDe(ctx, { nticket: b.nticket });
    return fin([], conObs(lineas(ctx, tk, defs), b.obs), { ticket: tk.id, nticket: tk.nticket, total: M.red2(total) });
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
  /* TURNO: tipo ENTRADA, PAUSA, REGRESO o SALIDA. 'est' es lo que dice estadoTurno de esa vendedora: { estado: 'fuera',
     'dentro' o 'pausa', deOtroDia }. Un turno que quedo abierto OTRO dia no se cierra solo (lo lista el corte): la
     vendedora puede marcar su SALIDA (el turno que cruza la medianoche) o una ENTRADA nueva. */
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
  /* el turno de una vendedora en esta tablet, de su ultima fila TURNO (del dia que sea) */
  function estadoTurno(filas, vendedora, hoy) {
    var ult = null;
    filas.forEach(function (f) {
      if (f.clase !== 'TURNO' || f.vendedora !== vendedora) return;
      if (!ult || (f.dia + ' ' + f.hora) >= (ult.dia + ' ' + ult.hora)) ult = f;
    });
    if (!ult) return { estado: 'fuera', deOtroDia: false, dia: '', hora: '' };
    var e = (ult.tipo === 'ENTRADA' || ult.tipo === 'REGRESO') ? 'dentro' : ult.tipo === 'PAUSA' ? 'pausa' : 'fuera';
    return { estado: e, deOtroDia: e !== 'fuera' && ult.dia !== hoy, dia: ult.dia, hora: ult.hora };
  }
  /* CAJA: b = { tipo: 'INICIO' | 'FIN', monto, propuesto (INICIO: el ultimo Fin), notas } */
  function caja(ctx, b) {
    var f = [], m = num(b.monto), obs = limpio(b.notas);
    if (b.tipo !== 'INICIO' && b.tipo !== 'FIN') f.push('si es el inicio o el fin de la caja');
    if (!(m >= 0)) f.push(b.tipo === 'FIN' ? 'lo contado en la caja' : 'con cuanto empieza la caja');
    var prop = vacio(b.propuesto) ? '' : num(b.propuesto);
    if (b.tipo === 'INICIO' && prop !== '' && isFinite(prop) && isFinite(m) && M.red2(m) !== M.red2(prop) && !obs) {
      f.push('una nota: el inicio no es el fin de ayer (' + M.dinero(prop) + ')');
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
    var a = {};
    filas.forEach(function (f) { if (f.clase === 'ANULA' && !vacio(f.ref)) a[f.ref] = f; });
    return a;
  }
  /* dispositivo (opcional): si la tablet guarda tambien filas de OTRO aparato de la tienda (las de 'dia': contrato v2, 3 f),
     el ticket y el apartado siguientes cuentan solo lo de este, y cada ticket dice si es de fuera */
  function resumen(filas, dia, marca, dispositivo) {
    var fs = delDia(filas, dia), an = anulados(filas), por = {}, orden = [];
    var mio = function (f) { return !dispositivo || txt(f.dispositivo) === txt(dispositivo); };
    fs.forEach(function (f) {
      if (f.clase !== 'LINEA') return;
      if (!por[f.ticket]) { por[f.ticket] = { ticket: f.ticket, nticket: f.nticket, hora: f.hora, lineas: [], anulado: !!an[f.ticket], motivo: an[f.ticket] ? an[f.ticket].notas : '', deFuera: !mio(f) }; orden.push(por[f.ticket]); }
      por[f.ticket].lineas.push(f);
      if (f.hora < por[f.ticket].hora) por[f.ticket].hora = f.hora;
    });
    orden.forEach(function (t) {
      t.lineas.sort(function (a, b) { return M.N(a.linea) - M.N(b.linea); });
      t.total = M.totalDeTicket(t.lineas);
      t.etiqueta = t.deFuera ? (txt(t.lineas[0].marcaDeFuera) || 'otra') + '-' + t.nticket : txt(marca || '') + (marca ? '-' : '') + t.nticket;
      t.vendedora = t.lineas[0].vendedora;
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
    var c = M.caja(fs);
    return { dia: dia, tickets: orden, caja: c, siguienteTicket: maxT + 1, siguienteApartado: nAp + 1,
             cajaIniciada: c.inicio !== '', cajaCerrada: c.fin !== '',
             efectivo: fs.filter(function (f) { return f.clase === 'EFECTIVO'; }) };
  }
  /* se puede anular? el ticket es de hoy, no esta anulado y la caja de hoy no esta cerrada */
  function puedeAnular(filas, ticket, hoy) {
    var ls = filas.filter(function (f) { return f.clase === 'LINEA' && f.ticket === ticket; });
    if (!ls.length) return { ok: false, porque: 'no esta en esta tablet' };
    if (anulados(filas)[ticket]) return { ok: false, porque: 'ya esta anulado' };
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
    var por = {}, orden = [], an = anulados(filas);
    (publicados || []).forEach(function (a) {
      var o = { folio: txt(a[0]), origen: txt(a[1]), prenda: txt(a[2]), codigo: txt(a[3]), precio: Number(a[4]) || 0, abonado: Number(a[5]) || 0,
                saldo: Number(a[6]) || 0, local: false, entregado: false, conIds: a.length > 7, ids: {} };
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
     [{ nombre, etiqueta, estado: 'fuera' | 'dentro' | 'pausa', deOtroDia, dia, hora }] */
  function turnos(filas, vendedoras, hoy) {
    return (vendedoras || []).map(function (v) {
      var e = estadoTurno(filas, v[0], hoy);
      return { nombre: txt(v[0]), etiqueta: txt(v[1]), estado: e.estado, deOtroDia: e.deOtroDia, dia: e.dia, hora: e.hora };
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
  function propuestaInicio(filas, vivo, hoy) {
    var mejor = null;
    (filas || []).forEach(function (f) {
      if (f.clase !== 'CAJA' || f.tipo !== 'FIN' || !(txt(f.dia) < txt(hoy))) return;
      var k = txt(f.dia) + ' ' + txt(f.hora);
      if (!mejor || k >= mejor.k) mejor = { k: k, dia: txt(f.dia), monto: M.N(f.monto), de: 'tablet' };
    });
    var u = vivo && vivo.ultimoFin;
    if (u && txt(u.dia) && txt(u.dia) < txt(hoy) && typeof u.monto === 'number' && isFinite(u.monto) && (!mejor || txt(u.dia) >= mejor.dia)) {
      mejor = { dia: txt(u.dia), monto: u.monto, de: 'servidor' };
    }
    return mejor ? { dia: mejor.dia, monto: M.red2(mejor.monto), de: mejor.de } : null;
  }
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
      out.parar = out.error === 'clave' || out.error === 'aparato' || out.error === 'cuerpo' || out.error === 'op' || out.error === 'forma';
      return out;
    }
    var visto = {}, mias = {};
    ids.forEach(function (i) { mias[i] = true; });
    var rec = txt(r.recibida) || txt(r.hora), de = (r.recibidaDe && typeof r.recibidaDe === 'object') ? r.recibidaDe : {};
    (r.recibidas || []).forEach(function (i) { if (mias[i] && !visto[i]) { visto[i] = true; out.enviadas.push(i); out.recibidaDe[i] = rec; } });
    (r.repetidas || []).forEach(function (i) { if (mias[i] && !visto[i]) { visto[i] = true; out.enviadas.push(i); out.recibidaDe[i] = txt(de[i]) || txt(r.hora); } });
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
    var tengo = {}, out = [];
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
      if (txt(f.dispositivo) !== txt(dispositivo)) { f.deFuera = true; f.marcaDeFuera = txt(((r && r.marcas) || {})[f.dispositivo]); }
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
    return m ? limpio(m[1]) : '';
  }
  /* los proveedores de las lineas de un ticket, sin repetir y en su orden */
  function proveedoresDe(lineas, cat) {
    var out = [], vistos = {};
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
  var INV = { LLEGADA: 'LLEGADA', TRASPASO: 'TRASPASO' };
  var INV_MAX_LINEAS = 200, INV_MAX_PIEZAS = 9999, INV_MAX_NOTA = 120;
  /* las zonas de siempre, por si 'bajar' aun no las trae: zona, sucursal, region */
  var INV_ZONAS = [['Rinconcito Tienda', 'Rinconcito', 'COSTA'], ['Rinconcito Bodega', 'Rinconcito', 'COSTA'], ['Boutique', 'Boutique', 'COSTA'],
                   ['Zipolite Tienda', 'Zipolite', 'COSTA'], ['Zipolite Bodega', 'Zipolite', 'COSTA'],
                   ['Roma Norte Tienda', 'Roma Norte', 'CDMX'], ['Roma Norte Bodega', 'Roma Norte', 'CDMX']];
  function invClave(c) { return txt(c).trim().toUpperCase().slice(0, 40).trim(); }
  function invCopia(lista) { return (lista || []).map(function (l) { return { codigo: l.codigo, cantidad: l.cantidad }; }); }
  function invTope(n) { return Math.max(0, Math.min(INV_MAX_PIEZAS, n)); }
  /* LA LISTA: [{ codigo, cantidad }] en el orden en que entraron. Cada funcion devuelve una lista NUEVA.
     sumar: un escaneo (+1) o un toque de + o de - (n = -1); el codigo que no estaba entra al final */
  function invSumar(lista, codigo, n) {
    var k = invClave(codigo), mas = n === undefined ? 1 : entero(n), out = invCopia(lista);
    if (!k || !isFinite(mas)) return out;
    for (var i = 0; i < out.length; i++) if (out[i].codigo === k) { out[i].cantidad = invTope(out[i].cantidad + mas); return out; }
    out.push({ codigo: k, cantidad: invTope(mas) });
    return out;
  }
  /* poner: la cantidad tecleada, un entero de 0 a 9999; si no lo es, la lista queda como estaba y ok = false */
  function invPoner(lista, codigo, cantidad) {
    var k = invClave(codigo), c = entero(cantidad), vale = isFinite(c) && c >= 0 && c <= INV_MAX_PIEZAS, ok = false;
    var out = invCopia(lista);
    if (vale) out.forEach(function (l) { if (l.codigo === k) { l.cantidad = c; ok = true; } });
    return { lista: out, ok: ok };
  }
  function invQuitar(lista, codigo) { var k = invClave(codigo); return invCopia(lista).filter(function (l) { return l.codigo !== k; }); }
  /* lo que la lista vale contra el catalogo del aparato. validas: lo que entraria (esta en el catalogo y lleva 1 o mas),
     con el codigo como lo escribe el catalogo; sinAlta: codigos que el catalogo no tiene; enCero: los que estan en 0 */
  function invResumen(lista, cat) {
    var out = { lineas: [], validas: [], sinAlta: [], enCero: [], codigos: 0, piezas: 0 };
    (lista || []).forEach(function (l) {
      var a = cat ? M.buscar(cat, l.codigo) : null;
      out.lineas.push({ codigo: l.codigo, cantidad: l.cantidad, prenda: a ? M.prendaDe(a) : '', proveedor: a ? txt(a.proveedor) : '', enCatalogo: !!a });
      if (!a) { out.sinAlta.push(l.codigo); return; }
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
  /* que le falta a lo que se quiere registrar ('' = nada). d: { zona } (llegada) o { de, a } (traspaso); zonas: las de invZonas */
  function invFaltas(tipo, d, res, zonas) {
    d = d || {};
    var hay = function (z) { return txt(z) !== '' && (zonas || []).some(function (x) { return x.zona === z; }); };
    if (tipo !== INV.LLEGADA && tipo !== INV.TRASPASO) return 'Elige qué fue: una llegada o un traspaso.';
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
              creadoMs: ctx.ms, estado: 'pendiente', error: '', detalle: '', revisar: [] };
    if (tipo === INV.LLEGADA) m.zona = txt(d.zona); else { m.de = txt(d.de); m.a = txt(d.a); }
    return m;
  }
  /* lo que viaja al servidor: el movimiento sin lo que solo le sirve al aparato */
  function invCuerpo(m) {
    var o = { id: m.id, tipo: m.tipo, dia: m.dia, hora: m.hora, nota: txt(m.nota), lineas: invCopia(m.lineas) };
    if (m.tipo === INV.LLEGADA) o.zona = m.zona; else { o.de = m.de; o.a = m.a; }
    return o;
  }
  /* que hacer con la respuesta de 'inventario' (r = null: no hubo). { estado, error, parar, detalle }
     - ok y 'recibido' es su id (llegue nuevo o repetido): 'enviada' (en la cola del director).
     - 'forma' o 'zona': ESTE movimiento no vale tal como va: 'rechazada', no se manda mas.
     - 'op' (el servidor aun no recibe inventario), 'claveG', 'clave', 'aparato', 'cuerpo', 'lleno' (la hoja de captura
       de ese gerente no tiene filas libres): sigue 'pendiente' y no se reintenta sola hasta que alguien haga algo.
       Lo demas: 'pendiente' y se reintenta. */
  function invTrasMandar(r, m) {
    if (!r || typeof r !== 'object') return { estado: 'pendiente', error: 'sin respuesta', parar: false, detalle: '' };
    if (!r.ok) {
      var e = txt(r.error) || 'rechazo';
      if (e === 'forma' || e === 'zona') return { estado: 'rechazada', error: e, parar: false, detalle: txt(r.detalle) };
      return { estado: 'pendiente', error: e, parar: e === 'op' || e === 'claveG' || e === 'clave' || e === 'aparato' || e === 'cuerpo' || e === 'lleno', detalle: txt(r.detalle) };
    }
    if (txt(r.recibido) !== m.id) return { estado: 'pendiente', error: 'respuesta incompleta', parar: false, detalle: '' };
    return { estado: 'enviada', error: '', parar: false, detalle: '' };
  }
  /* lo que el servidor dice de un movimiento ya mandado. e: { id, estado: 'EN COLA' | 'APLICADA' | 'POR REVISAR' | 'PARTE' |
     'NO ESTA', detalle, lineas: [{ codigo, estado, detalle }] }. Devuelve null si no cambia nada (sigue en la cola) o
     { estado: 'aplicada' | 'revisar' | 'pendiente', detalle, revisar: [{ codigo, detalle }] }. 'PARTE': unas lineas
     entraron y otras no. 'NO ESTA': el servidor no lo tiene: se manda otra vez (su id impide que entre dos veces). */
  function invTrasEstado(m, e) {
    if (!e || typeof e !== 'object' || txt(e.id) !== m.id) return null;
    var que = txt(e.estado), ls = Array.isArray(e.lineas) ? e.lineas : [];
    if (que === 'APLICADA') return { estado: 'aplicada', detalle: txt(e.detalle), revisar: [] };
    if (que === 'POR REVISAR' || que === 'PARTE') {
      return { estado: 'revisar', detalle: txt(e.detalle),
               revisar: ls.filter(function (l) { return l && txt(l.estado) === 'POR REVISAR'; }).map(function (l) { return { codigo: txt(l.codigo), detalle: txt(l.detalle) }; }) };
    }
    if (que === 'NO ESTA') return { estado: 'pendiente', detalle: 'el servidor no lo tiene: se manda otra vez', revisar: [] };
    return null;
  }

  return {
    VERSION: VERSION, ENC: ENC, NUMEROS: NUMEROS, MAX_TANDA: MAX_TANDA,
    fechaMx: fechaMx, reloj: reloj, desfaseMin: desfaseMin, nuevoDispositivo: nuevoDispositivo, azar4: azar4, idOperacion: idOperacion,
    venta: venta, apartado: apartado, abono: abono, entrega: entrega, cambio: cambio, devolucion: devolucion, mover: mover,
    efectivo: efectivo, turno: turno, pasosDeTurno: pasosDeTurno, estadoTurno: estadoTurno, caja: caja, anula: anula,
    resumen: resumen, puedeAnular: puedeAnular, apartados: apartados, buscar: buscar,
    tanda: tanda, trasSubir: trasSubir, espera: espera, estadoHoja: estadoHoja, comprobarMias: comprobarMias, unirDia: unirDia,
    otrosDeHoy: otrosDeHoy, turnos: turnos, marcasDeTurno: marcasDeTurno, propuestaInicio: propuestaInicio, estadoCaja: estadoCaja, arqueo: arqueo, copia: copia,
    colorProveedor: colorProveedor, proveedorDe: proveedorDe, proveedoresDe: proveedoresDe,
    num: num, limpio: limpio, sinAcentos: sinAcentos, enumerar: enumerar, conClientaEnNotas: conClientaEnNotas,
    INV: INV, INV_MAX_LINEAS: INV_MAX_LINEAS, INV_MAX_PIEZAS: INV_MAX_PIEZAS, invSumar: invSumar, invPoner: invPoner, invQuitar: invQuitar, invResumen: invResumen,
    invZonas: invZonas, invFaltas: invFaltas, invMovimiento: invMovimiento, invCuerpo: invCuerpo, invTrasMandar: invTrasMandar, invTrasEstado: invTrasEstado
  };
});
