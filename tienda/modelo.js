/* =====================================================================================================================
   modelo.js - EL MODELO DE NUMEROS de la web de venta (W2, bloque 1). Claude, 18/11/2026.
   Funciones puras: sin pantalla, sin red y sin reloj. Sirve igual en el navegador (window.Modelo) y en Node (require).

   LA REGLA: la web tiene que dar LOS MISMOS NUMEROS que la hoja autonoma con las mismas filas. Por eso este archivo
   tiene dos mitades que se comprueban una contra otra:
     1) Modelo.hoja(filas, ctx): la hoja autonoma tal cual, formula por formula (el molde del 16/11: columnas A a AA de
        las filas 3 a 44, la caja de C47 a C56 y lo cobrado de C73 a C77). Es lo que SIM-1 compara con la hoja de verdad.
     2) Lo que usa la pantalla: monto, prenda, netos de un ticket, caja de un dia a partir de filas de ENTRADA.
     Modelo.entradaAHoja pasa las filas de ENTRADA de una tienda y un dia a filas de hoja: las dos mitades tienen que
     dar lo mismo (tests/modelo.test.js).

   LO QUE SE SUPONE DE HOJAS y solo la hoja de verdad puede confirmar (SIM-1):
     S1  VALUE de una celda vacia vale 0 (no es un error): un articulo sin precio en el catalogo sale con Precio 0.
     S2  MATCH con 0 no distingue mayusculas de minusculas: el codigo 'ab12' encuentra 'AB12'.
     S3  SEARCH no distingue mayusculas de minusculas y el catalogo no trae comodines en talla ni color.
     S4  La Cantidad nace en 1 y el Tipo en 'VENTA' en una fila sin tocar (asi lo piden las formulas).
   ===================================================================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Modelo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 'm1';
  var VALUE_VACIO_ES_CERO = true;   /* S1 */
  var SEP = ' \u00b7 ';             /* espacio, punto medio, espacio */
  var NO_ESTA = '(no esta en el catalogo: escribe la prenda)';
  var TIPO = {
    VENTA: 'VENTA', DEVOLUCION: 'DEVOLUCION (sin cambio)', CAMBIO_DEVUELVE: 'CAMBIO - devuelve', CAMBIO_LLEVA: 'CAMBIO - lleva',
    PAGO: 'PAGO', APARTADO: 'APARTADO', ABONO: 'ABONO', ENTREGA: 'ENTREGA', MOVER_A_BODEGA: 'MOVER A BODEGA',
    MOVER_A_TIENDA: 'MOVER A TIENDA', RETIRO_DE_PRENDA: 'RETIRO DE PRENDA',
    RETIRO_HOJA: 'RETIRO'   /* solo en la hoja: dinero que sale; en la web es EFECTIVO Salida */
  };
  var TIPOS_WEB = [TIPO.VENTA, TIPO.DEVOLUCION, TIPO.CAMBIO_DEVUELVE, TIPO.CAMBIO_LLEVA, TIPO.PAGO, TIPO.APARTADO, TIPO.ABONO,
                   TIPO.ENTREGA, TIPO.MOVER_A_BODEGA, TIPO.MOVER_A_TIENDA, TIPO.RETIRO_DE_PRENDA];
  var PAGOS = ['Efectivo', 'Tarjeta', 'Transferencia', 'Tarjeta regalo', 'Wise', 'Mixto'];
  var FORMAS_COBRO = ['Efectivo', 'Tarjeta', 'Transferencia', 'Tarjeta regalo', 'Wise'];
  /* (W4.5; David 12/12) COMO SE VE una forma de pago en la pantalla. En las filas se sigue guardando el nombre de siempre ('Wise'):
     la lista de pagos, la caja y los reportes del sistema lo conocen asi; el cambio de nombre en todo el sistema va aparte. */
  var PAGO_SE_VE = { 'Wise': 'T. internacional' };
  function verPago(f) { var t = txt(f); return Object.prototype.hasOwnProperty.call(PAGO_SE_VE, t) ? PAGO_SE_VE[t] : t; }

  /* ------------------------------------------------------------------------------------------ lo que hace Hojas */
  function vacio(x) { return x === undefined || x === null || x === ''; }
  function txt(x) { return vacio(x) ? '' : String(x); }
  function N(x) { return (typeof x === 'number' && isFinite(x)) ? x : (x === true ? 1 : 0); }   /* N() */
  function valor(x) {   /* IFERROR(VALUE(x), 0) */
    if (typeof x === 'number') return isFinite(x) ? x : 0;
    if (vacio(x) || typeof x === 'boolean') return 0;
    var s = String(x).trim().replace(/^\$\s*/, '').replace(/,/g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return 0;
    return parseFloat(s);
  }
  function esNumero(x) {   /* VALUE(x) no da error */
    if (typeof x === 'number') return isFinite(x);
    if (vacio(x)) return VALUE_VACIO_ES_CERO;
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(String(x).trim().replace(/^\$\s*/, '').replace(/,/g, ''));
  }
  function red2(x) { var s = x < 0 ? -1 : 1; return s * Math.round(Math.abs(x) * 100 + 1e-7) / 100; }   /* ROUND(x, 2) */
  function limpio(x) { return x === 0 ? 0 : x; }   /* -0 es 0 */
  function clave(cod) { return txt(cod).trim().toUpperCase(); }   /* S2 */
  function iguales(a, b) { return txt(a).trim().toUpperCase() === txt(b).trim().toUpperCase(); }

  /* ------------------------------------------------------------------------------------------------ el catalogo */
  /* filas: [codigo, proveedor, nombre, categoria, talla, color, precio, existTienda?, existBodega?] (lo que baja el
     extremo, con el precio ya de la region). Devuelve un Map de clave -> articulo. */
  function indice(filas) {
    var m = new Map();
    (filas || []).forEach(function (f) {
      var k = clave(f[0]);
      if (!k || m.has(k)) return;
      m.set(k, { codigo: txt(f[0]).trim(), proveedor: f[1], nombre: f[2], categoria: f[3], talla: f[4], color: f[5],
                 precio: f[6], existTienda: f[7], existBodega: f[8] });
    });
    return m;
  }
  function buscar(cat, cod) { var k = clave(cod); return k ? (cat.get(k) || null) : null; }

  /* La Prenda (columna Z del molde): el nombre; ' . categoria' si el nombre no tiene ninguna mayuscula; y la talla y el
     color que el nombre no traiga ya como palabra suelta. */
  function yaVa(parte, nombre) { return (' ' + nombre + ' ').toLowerCase().indexOf((' ' + parte + ' ').toLowerCase()) >= 0; }
  function prendaDe(art) {
    var nombre = txt(art.nombre), talla = txt(art.talla), color = txt(art.color);
    var p = nombre;
    if (nombre.toLowerCase() === nombre) p += SEP + txt(art.categoria);
    var cola = [];
    if (talla !== '' && !yaVa(talla, nombre)) cola.push(talla);
    if (color !== '' && !yaVa(color, nombre)) cola.push(color);
    if (cola.length) p += SEP + cola.join(SEP);
    return p;
  }
  /* El precio de catalogo de un articulo: numero, o '' si VALUE daria error. */
  function precioDe(art) {
    if (!art) return '';
    if (vacio(art.precio)) return VALUE_VACIO_ES_CERO ? 0 : '';
    return esNumero(art.precio) ? valor(art.precio) : '';
  }

  /* ---------------------------------------------------------------------------------------------------- el monto */
  /* Columna H: signo x (cantidad x precio - el menor de descuento y cantidad x precio); signo -1 en DEVOLUCION y en
     CAMBIO - devuelve. */
  function monto(tipo, cantidad, precio, descuento) {
    var bruto = N(cantidad) * valor(precio);
    var m = bruto - Math.min(N(descuento), bruto);
    return limpio((tipo === TIPO.DEVOLUCION || tipo === TIPO.CAMBIO_DEVUELVE) ? -m : m);
  }

  function ddmmaa(dia) {   /* 'AAAA-MM-DD' -> 'ddmmaa' */
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(txt(dia));
    return m ? m[3] + m[2] + m[1].slice(2) : '';
  }
  function primerTrozo(p) { var s = txt(p); var i = s.indexOf(' '); return i < 0 ? s : s.slice(0, i); }
  function dinero(x) {   /* TEXT(x, "$#,##0.00") */
    var a = Math.abs(red2(x)).toFixed(2).split('.');
    return (x < 0 ? '-' : '') + '$' + a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + a[1];
  }

  /* ====================================================================================================================
     1) LA HOJA, FORMULA POR FORMULA
     filas: una por fila de la hoja desde la 3, en orden. Cada una, SOLO lo escrito:
       { A cantidad, D codigo, E prenda escrita, F precio escrito, G descuento, I forma de pago, J genero, K nacionalidad,
         L edad, M hora, N notas, O misma clienta (true), P folio escrito, Q tipo, S listo (true) }
       A y Q sin dar valen 1 y 'VENTA' (S4).
     ctx: { cat: Map de indice(), apartados: [{ lista, folio, saldo }], etqTienda, etqVendedora, dia: 'AAAA-MM-DD',
            caja: { inicio, fin, movs: [{ tipo: 'Entrada' | 'Salida', monto }] } }
     Devuelve { filas: [{ B, C, E, F, H, P, R, T, U, X, Y, usada }], caja: { ... }, netoTotal }
     ==================================================================================================================== */
  function hoja(filas, ctx) {
    ctx = ctx || {};
    var cat = ctx.cat || new Map(), aps = ctx.apartados || [];
    var n = filas.length, r = [], i, j;
    var etqT = txt(ctx.etqTienda), etqV = txt(ctx.etqVendedora), fecha = ddmmaa(ctx.dia);
    for (i = 0; i < n; i++) {
      var f = filas[i] || {};
      var o = { A: f.A === undefined ? 1 : f.A, D: txt(f.D), G: f.G, I: txt(f.I), J: txt(f.J), K: txt(f.K), L: txt(f.L), M: txt(f.M),
                Nn: txt(f.N), O: f.O === true, Q: f.Q === undefined ? TIPO.VENTA : txt(f.Q), S: f.S === true, Fe: f.F, Pe: f.P, Ee: f.E };
      if (o.A === null) o.A = '';
      o.art = o.D !== '' ? buscar(cat, o.D) : null;
      o.Z = o.D === '' ? '' : (o.art ? prendaDe(o.art) : NO_ESTA);
      o.E = !vacio(o.Ee) ? o.Ee : o.Z;
      o.B = (o.D !== '' && o.art) ? txt(o.art.proveedor) : '';
      o.C = (o.D !== '' && o.art) ? txt(o.art.categoria) : '';
      o.usadaT = (o.A !== '' && o.A !== 1) || o.D !== '' || o.E !== '' || !vacio(o.G) || o.I !== '' || o.J !== '' || o.K !== '' ||
                 o.L !== '' || o.M !== '' || o.Nn !== '' || o.O || (o.Q !== '' && o.Q !== TIPO.VENTA) || o.S;
      r.push(o);
    }
    /* T, el ticket: sigue al de la fila de arriba con 'Misma clienta'; si no, el mayor + 1 */
    var mayor = 0;
    for (i = 0; i < n; i++) {
      if (!r[i].usadaT) { r[i].T = ''; continue; }
      var arriba = i > 0 ? N(r[i - 1].T) : 0;
      r[i].T = (r[i].O && arriba > 0) ? arriba : mayor + 1;
      if (r[i].T > mayor) mayor = r[i].T;
    }
    var delTicket = function (t, q) {   /* filas del ticket t con ese tipo (q puede ser una funcion) */
      var out = [];
      if (t === '') return out;
      for (var k = 0; k < n; k++) if (r[k].T === t && (typeof q === 'function' ? q(r[k].Q) : r[k].Q === q)) out.push(k);
      return out;
    };
    var esCambio = function (q) { return q.indexOf('CAMBIO - ') === 0; };
    /* P, el folio */
    for (i = 0; i < n; i++) {
      var pf = '';
      if (r[i].Q === TIPO.APARTADO) pf = etqT + '-' + fecha + '-' + etqV + '-' + (i + 3);
      else if (r[i].Q === TIPO.ABONO && r[i].T !== '') {
        var ap = delTicket(r[i].T, TIPO.APARTADO);
        pf = ap.length ? etqT + '-' + fecha + '-' + etqV + '-' + (ap[0] + 3) : '';
      }
      r[i].P = !vacio(r[i].Pe) ? txt(r[i].Pe) : pf;
    }
    /* AA y F, el precio; H, el monto */
    var saldoDe = function (folio) {
      for (var k = 0; k < aps.length; k++) if (iguales(aps[k].folio, folio)) return esNumero(aps[k].saldo) ? valor(aps[k].saldo) : '';
      return '';
    };
    for (i = 0; i < n; i++) {
      var q = r[i].Q, aa;
      if (q === TIPO.ENTREGA) aa = r[i].P === '' ? '' : saldoDe(primerTrozo(r[i].P));
      else if (q === TIPO.PAGO || q === TIPO.ABONO || q === TIPO.RETIRO_HOJA) aa = '';
      else if (r[i].D === '') aa = '';
      else aa = r[i].art ? precioDe(r[i].art) : '';
      r[i].AA = aa;
      r[i].F = !vacio(r[i].Fe) ? r[i].Fe : aa;
      r[i].H = monto(q, r[i].A, r[i].F, r[i].G);
    }
    /* U, el neto de caja */
    var sumaH = function (idx) { var s = 0; idx.forEach(function (k) { s += r[k].H; }); return s; };
    for (i = 0; i < n; i++) {
      var qq = r[i].Q, u;
      if (r[i].T === '') u = 0;
      else if (qq === TIPO.PAGO || qq === TIPO.APARTADO || qq === TIPO.ABONO || qq === TIPO.ENTREGA || qq === TIPO.RETIRO_HOJA ||
               qq === TIPO.MOVER_A_BODEGA || qq === TIPO.MOVER_A_TIENDA) u = 0;
      else if (qq === TIPO.DEVOLUCION) u = -Math.abs(r[i].H);
      else if (qq === TIPO.CAMBIO_DEVUELVE) u = 0;
      else if (qq !== TIPO.CAMBIO_LLEVA) u = r[i].H;
      else {
        var antes = delTicket(r[i].T, TIPO.CAMBIO_LLEVA).filter(function (k) { return k <= i; }).length;
        u = antes > 1 ? 0 : sumaH(delTicket(r[i].T, esCambio));
      }
      r[i].U = limpio(u);
    }
    /* X, las faltas; Y, los avisos; R, el estado */
    var enLista = function (p) {
      for (var k = 0; k < aps.length; k++) if (iguales(aps[k].lista, p) || iguales(aps[k].folio, primerTrozo(p))) return true;
      return false;
    };
    for (i = 0; i < n; i++) {
      var w = r[i];
      w.usada = w.usadaT || !vacio(w.F) || w.P !== '';
      if (!w.usada) { w.X = ''; w.Y = ''; w.R = ''; continue; }
      var X = [], Y = [], Q = w.Q, vf = valor(w.F), t = w.T;
      var es = function () { for (var a = 0; a < arguments.length; a++) if (Q === arguments[a]) return true; return false; };
      if (Q === '') X.push('tipo');
      if (N(w.A) < 1 || N(w.A) !== Math.floor(N(w.A))) X.push('cantidad');
      if (Q === TIPO.VENTA && w.D === '' && w.E === '') X.push('codigo o prenda');
      if (w.E === NO_ESTA) X.push('prenda');
      if (es(TIPO.VENTA, TIPO.CAMBIO_LLEVA, TIPO.CAMBIO_DEVUELVE, TIPO.DEVOLUCION, TIPO.PAGO, TIPO.ABONO, TIPO.RETIRO_HOJA, TIPO.APARTADO) && vf <= 0) X.push('precio');
      if (es(TIPO.VENTA, TIPO.DEVOLUCION, TIPO.PAGO, TIPO.ABONO, TIPO.ENTREGA) && w.I === '') X.push('forma de pago');
      if (Q === TIPO.CAMBIO_LLEVA && w.I === '' && t !== '' &&
          delTicket(t, TIPO.CAMBIO_LLEVA).filter(function (k) { return k <= i; }).length === 1 &&
          red2(sumaH(delTicket(t, esCambio))) !== 0) X.push('forma de pago (el cambio tiene diferencia)');
      if (w.I === 'Mixto' && Q !== TIPO.VENTA) X.push('Mixto solo en VENTA');
      if (es(TIPO.DEVOLUCION, TIPO.CAMBIO_DEVUELVE, TIPO.CAMBIO_LLEVA, TIPO.APARTADO, TIPO.MOVER_A_BODEGA, TIPO.MOVER_A_TIENDA) && w.D === '') X.push('codigo');
      if (t !== '') {
        var primera = true;
        for (j = 0; j < i; j++) if (r[j].T === t) { primera = false; break; }
        var conClienta = delTicket(t, TIPO.VENTA).length + delTicket(t, TIPO.APARTADO).length + delTicket(t, TIPO.CAMBIO_LLEVA).length;
        if (primera && conClienta > 0 && (w.J === '' || w.K === '' || w.L === '')) X.push('clienta (genero, nacionalidad, edad)');
      }
      if (Q === TIPO.APARTADO && w.Nn === '') X.push('nombre y telefono en Notas');
      if (Q === TIPO.APARTADO && w.I !== '') X.push('sin forma de pago en el APARTADO');
      if (Q === TIPO.APARTADO && delTicket(t, TIPO.ABONO).length === 0) X.push('su ABONO en el mismo ticket');
      if (es(TIPO.ABONO, TIPO.ENTREGA) && w.P === '') X.push('folio');
      if (es(TIPO.ABONO, TIPO.ENTREGA) && w.P !== '' && !enLista(w.P)) {
        var suApartado = false;
        if (Q === TIPO.ABONO) for (j = 0; j < n; j++) if (r[j].Q === TIPO.APARTADO && r[j].P === w.P) { suApartado = true; break; }
        if (!suApartado) X.push('folio que no esta en la lista');
      }
      if (Q === TIPO.RETIRO_HOJA && w.Nn === '') X.push('concepto en Notas');
      if (Q === TIPO.CAMBIO_DEVUELVE && delTicket(t, TIPO.CAMBIO_LLEVA).length === 0) X.push('su CAMBIO - lleva en el mismo ticket');
      if (Q === TIPO.CAMBIO_LLEVA && delTicket(t, TIPO.CAMBIO_DEVUELVE).length === 0) X.push('su CAMBIO - devuelve en el mismo ticket');
      var mixtas = delTicket(t, TIPO.VENTA).filter(function (k) { return r[k].I === 'Mixto'; });
      if (Q === TIPO.PAGO && mixtas.length === 0) X.push('una VENTA con Mixto en el mismo ticket');
      if (Q === TIPO.VENTA && w.I === 'Mixto' && red2(sumaH(delTicket(t, TIPO.PAGO))) !== red2(sumaH(mixtas))) X.push('los PAGO no suman las ventas Mixto del ticket');

      if (Q === TIPO.VENTA && w.D === '' && w.E !== '') Y.push('sin codigo: queda pendiente');
      if (w.D !== '' && !w.art) Y.push('codigo fuera del catalogo (queda pendiente)');
      if (w.D !== '' && vf > 0 && es(TIPO.VENTA, TIPO.CAMBIO_LLEVA) && w.art && esNumero(w.F)) {
        var pc = w.art ? (vacio(w.art.precio) ? (VALUE_VACIO_ES_CERO ? 0 : null) : (esNumero(w.art.precio) ? valor(w.art.precio) : null)) : null;
        if (pc !== null && vf !== pc) Y.push('precio distinto del catalogo');
      }
      if (N(w.G) > N(w.A) * vf) Y.push('descuento mayor que el precio (Monto en 0)');
      w.X = X.join(', '); w.Y = Y.join(', ');
      w.R = w.X !== '' ? 'falta: ' + w.X : (w.Y !== '' ? 'aviso: ' + w.Y : 'OK');
    }
    /* la caja del dia */
    var c = ctx.caja || {}, movs = c.movs || [];
    var suma = function (campo, cond) { var s = 0; for (var k = 0; k < n; k++) if (cond(r[k])) s += r[k][campo]; return s; };
    var entradas = 0, salidas = 0;
    movs.forEach(function (m) { if (m.tipo === 'Entrada') entradas += N(m.monto); else if (m.tipo === 'Salida') salidas += N(m.monto); });
    var cobro = function (forma) {
      return suma('H', function (x) { return x.I === forma && (x.Q === TIPO.PAGO || x.Q === TIPO.ABONO || x.Q === TIPO.ENTREGA); });
    };
    var caja = {
      inicio: vacio(c.inicio) ? '' : c.inicio, fin: vacio(c.fin) ? '' : c.fin, entradas: entradas, salidas: salidas,
      ventasEfectivo: suma('U', function (x) { return x.I === 'Efectivo' && x.Q === TIPO.VENTA; }) + cobro('Efectivo'),
      devolucionesEfectivo: suma('U', function (x) { return x.I === 'Efectivo' && x.Q.indexOf('DEVOLUCION') === 0; }),
      cambiosEfectivo: suma('U', function (x) { return x.I === 'Efectivo' && esCambio(x.Q); }),
      retirosHoja: suma('H', function (x) { return x.Q === TIPO.RETIRO_HOJA; }),
      cobrado: {}
    };
    caja.esperado = N(caja.inicio) + entradas - salidas + caja.ventasEfectivo + caja.devolucionesEfectivo + caja.cambiosEfectivo - caja.retirosHoja;
    caja.diferencia = caja.fin === '' ? '' : N(caja.fin) - caja.esperado;
    caja.estado = estadoArqueo(caja.inicio, caja.fin, caja.diferencia);
    FORMAS_COBRO.forEach(function (fo) { caja.cobrado[fo] = suma('U', function (x) { return x.I === fo; }) + cobro(fo); });
    redondearCaja(caja);
    var salida = r.map(function (w) {
      return { B: w.B, C: w.C, E: w.E, F: w.F, H: w.H, P: w.P, R: w.R, T: w.T, U: w.U, X: w.X, Y: w.Y, usada: !!w.usada };
    });
    return { filas: salida, caja: caja, netoTotal: red2(suma('U', function () { return true; })) };
  }

  function estadoArqueo(inicio, fin, diferencia) {
    if (vacio(inicio) && vacio(fin)) return 'INCOMPLETO: falta inicio y fin de caja';
    if (vacio(inicio)) return 'INCOMPLETO: falta inicio de caja';
    if (vacio(fin)) return 'INCOMPLETO: falta fin de caja';
    return Math.abs(diferencia) < 0.01 ? 'CUADRA' : 'DESCUADRE de ' + dinero(diferencia);
  }
  function redondearCaja(c) {
    ['entradas', 'salidas', 'ventasEfectivo', 'devolucionesEfectivo', 'cambiosEfectivo', 'retirosHoja', 'esperado'].forEach(function (k) {
      if (typeof c[k] === 'number') c[k] = limpio(red2(c[k]));
    });
    if (typeof c.diferencia === 'number') c.diferencia = limpio(red2(c.diferencia));
    Object.keys(c.cobrado).forEach(function (k) { c.cobrado[k] = limpio(red2(c.cobrado[k])); });
  }

  /* ====================================================================================================================
     2) LO QUE USA LA PANTALLA: FILAS DE ENTRADA (las 28 columnas del contrato W1, como objetos)
     ==================================================================================================================== */
  /* El neto de caja de cada linea de UN ticket (en el orden dado): lo mismo que la columna U, con el ticket por su id. */
  function netos(lineas) {
    var sumaCambio = 0, vistaLleva = false;
    lineas.forEach(function (l) { if (txt(l.tipo).indexOf('CAMBIO - ') === 0) sumaCambio += N(l.monto); });
    return lineas.map(function (l) {
      var q = l.tipo;
      if (q === TIPO.VENTA) return limpio(N(l.monto));
      if (q === TIPO.DEVOLUCION) return limpio(-Math.abs(N(l.monto)));
      if (q === TIPO.CAMBIO_LLEVA) { if (vistaLleva) return 0; vistaLleva = true; return limpio(sumaCambio); }
      return 0;
    });
  }
  /* Lo que la clienta paga (o recibe, en negativo) por un ticket: la suma de sus netos mas sus ABONO y ENTREGA. */
  function totalDeTicket(lineas) {
    var s = 0, ne = netos(lineas);
    lineas.forEach(function (l, i) { s += ne[i]; if (l.tipo === TIPO.ABONO || l.tipo === TIPO.ENTREGA) s += N(l.monto); });
    return limpio(red2(s));
  }
  /* El folio de un APARTADO hecho en la web: etiqueta de tienda - ddmmaa - etiqueta de vendedora - marca y cuenta. */
  function folio(etqTienda, dia, etqVendedora, marca, cuenta) {
    return txt(etqTienda) + '-' + ddmmaa(dia) + '-' + txt(etqVendedora) + '-' + txt(marca) + String(cuenta);
  }
  function ordenar(filas) {
    return filas.slice().sort(function (a, b) {
      return txt(a.hora) < txt(b.hora) ? -1 : txt(a.hora) > txt(b.hora) ? 1 : txt(a.id) < txt(b.id) ? -1 : txt(a.id) > txt(b.id) ? 1 : 0;
    });
  }
  /* Los tickets de un dia: [{ ticket, hora (la de su primera linea), lineas (por 'linea') }], sin los anulados. */
  function tickets(filas) {
    var anulados = Object.create(null), por = Object.create(null), orden = [];   /* sin herencia: un ticket que se llama 'constructor' es una clave como otra */
    filas.forEach(function (f) { if (f.clase === 'ANULA' && !vacio(f.ref)) anulados[f.ref] = true; });
    filas.forEach(function (f) {
      if (f.clase !== 'LINEA' || anulados[f.ticket]) return;
      if (!por[f.ticket]) { por[f.ticket] = { ticket: f.ticket, hora: txt(f.hora), lineas: [] }; orden.push(por[f.ticket]); }
      por[f.ticket].lineas.push(f);
      if (txt(f.hora) < por[f.ticket].hora) por[f.ticket].hora = txt(f.hora);
    });
    orden.forEach(function (t) { t.lineas.sort(function (a, b) { return N(a.linea) - N(b.linea); }); });
    orden.sort(function (a, b) { return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : (a.ticket < b.ticket ? -1 : a.ticket > b.ticket ? 1 : 0); });
    return orden;
  }
  /* LA CAJA DE UNA TIENDA Y UN DIA, de sus filas de ENTRADA (LINEA, CAJA, EFECTIVO y ANULA de ese dia). */
  function caja(filas) {
    var ini = ordenar(filas.filter(function (f) { return f.clase === 'CAJA' && f.tipo === 'INICIO'; }));
    var fin = ordenar(filas.filter(function (f) { return f.clase === 'CAJA' && f.tipo === 'FIN'; }));
    var c = { inicio: ini.length ? N(ini[0].monto) : '', fin: fin.length ? N(fin[fin.length - 1].monto) : '',
              doble: ini.length > 1 || fin.length > 1, entradas: 0, salidas: 0, ventasEfectivo: 0, devolucionesEfectivo: 0,
              cambiosEfectivo: 0, retirosHoja: 0, cobrado: {}, netoTotal: 0 };
    FORMAS_COBRO.forEach(function (fo) { c.cobrado[fo] = 0; });
    filas.forEach(function (f) {
      if (f.clase !== 'EFECTIVO') return;
      if (f.tipo === 'Entrada') c.entradas += N(f.monto); else if (f.tipo === 'Salida') c.salidas += N(f.monto);
    });
    tickets(filas).forEach(function (t) {
      var ne = netos(t.lineas);
      t.lineas.forEach(function (l, i) {
        var q = l.tipo, pago = txt(l.pago), u = ne[i], h = N(l.monto);
        var cobro = (q === TIPO.PAGO || q === TIPO.ABONO || q === TIPO.ENTREGA) ? h : 0;
        c.netoTotal += u;
        if (pago === 'Efectivo') {
          if (q === TIPO.VENTA) c.ventasEfectivo += u;
          c.ventasEfectivo += cobro;
          if (q === TIPO.DEVOLUCION) c.devolucionesEfectivo += u;
          if (txt(q).indexOf('CAMBIO - ') === 0) c.cambiosEfectivo += u;
        }
        if (c.cobrado.hasOwnProperty(pago)) c.cobrado[pago] += u + cobro;
      });
    });
    c.esperado = N(c.inicio) + c.entradas - c.salidas + c.ventasEfectivo + c.devolucionesEfectivo + c.cambiosEfectivo;
    c.diferencia = c.fin === '' ? '' : N(c.fin) - c.esperado;
    c.estado = estadoArqueo(c.inicio, c.fin, c.diferencia);
    redondearCaja(c);
    c.netoTotal = limpio(red2(c.netoTotal));
    return c;
  }

  /* LAS FILAS DE ENTRADA DE UNA TIENDA Y UN DIA, COMO FILAS DE LA HOJA (para SIM-1 y para comprobar 1 contra 2).
     ctx.cat: el catalogo; ctx.apartados: la lista que tendria la hoja ese dia. Un ticket, sus lineas seguidas con
     'Misma clienta'. El RETIRO DE PRENDA no existe en la hoja: sale en 'fuera'. EFECTIVO va a la tabla de movimientos. */
  function entradaAHoja(filas, ctx) {
    ctx = ctx || {};
    var cat = ctx.cat || new Map(), out = [], ids = [], fuera = [];
    tickets(filas).forEach(function (t) {
      var apartadoEnTicket = t.lineas.some(function (l) { return l.tipo === TIPO.APARTADO; });
      var primera = true;
      t.lineas.forEach(function (l) {
        if (l.tipo === TIPO.RETIRO_DE_PRENDA) { fuera.push(l.id); return; }
        var art = vacio(l.codigo) ? null : buscar(cat, l.codigo);
        var h = { A: l.cantidad, D: txt(l.codigo), Q: l.tipo, S: true, M: txt(l.hora) };
        if (vacio(l.codigo) || !art) { if (!vacio(l.prenda)) h.E = l.prenda; }
        if (l.tipo === TIPO.PAGO || l.tipo === TIPO.ABONO) h.F = l.precio;
        else if (l.tipo !== TIPO.ENTREGA && !vacio(l.precio) && (!art || precioDe(art) !== l.precio)) h.F = l.precio;
        if (!vacio(l.descuento) && l.descuento !== 0) h.G = l.descuento;
        if (!vacio(l.pago)) h.I = l.pago;
        if (!vacio(l.genero)) h.J = l.genero;
        if (!vacio(l.nacionalidad)) h.K = l.nacionalidad;
        if (!vacio(l.edad)) h.L = l.edad;
        if (!vacio(l.notas)) h.N = l.notas;
        if (!primera) h.O = true;
        if (l.tipo === TIPO.ENTREGA || (l.tipo === TIPO.ABONO && !apartadoEnTicket)) h.P = l.folio;
        primera = false;
        out.push(h); ids.push(l.id);
      });
    });
    var ini = ordenar(filas.filter(function (f) { return f.clase === 'CAJA' && f.tipo === 'INICIO'; }));
    var fin = ordenar(filas.filter(function (f) { return f.clase === 'CAJA' && f.tipo === 'FIN'; }));
    var movs = filas.filter(function (f) { return f.clase === 'EFECTIVO'; }).map(function (f) { return { tipo: f.tipo, monto: f.monto }; });
    return { filas: out, ids: ids, fuera: fuera,
             caja: { inicio: ini.length ? ini[0].monto : '', fin: fin.length ? fin[fin.length - 1].monto : '', movs: movs } };
  }

  return {
    VERSION: VERSION, TIPO: TIPO, TIPOS_WEB: TIPOS_WEB, PAGOS: PAGOS, FORMAS_COBRO: FORMAS_COBRO, NO_ESTA: NO_ESTA, SEP: SEP,
    indice: indice, buscar: buscar, prendaDe: prendaDe, precioDe: precioDe, monto: monto, netos: netos, totalDeTicket: totalDeTicket,
    folio: folio, tickets: tickets, caja: caja, hoja: hoja, entradaAHoja: entradaAHoja, estadoArqueo: estadoArqueo, dinero: dinero,
    valor: valor, N: N, red2: red2, ddmmaa: ddmmaa, verPago: verPago
  };
});
