// resumen_n.js - LAS CUENTAS DEL «RESUMEN DE VENTAS» DE GERENCIA. Claude, 1/1/2027.
// (David, 1/1 08:41) 'un resumen web ... para dejar de ver el sheets, donde veamos como van las ventas totales de las sucursales'.
// Aqui no hay pantalla ni red: de lo que la pagina ya sabe sacar de un dia de una tienda (N.resumen: lo vendido, lo cobrado por forma y
// los tickets) se hace UN DIA en corto; y de los dias, los totales por tienda y de todas, dia por dia, y la comparacion con lo de antes.
// Cuenta como el CONTROL (RESUMEN_TIENDAS; comprobado con sus filas del 22 al 31/12): el neto es lo vendido sin lo anulado; lo cobrado va
// por su forma (el mixto, repartido); tickets = los que tienen alguna linea de venta, cambio o devolucion y no estan anulados (un apartado,
// un abono o un movimiento de prendas no es un ticket de venta); piezas = la suma de las cantidades de esas lineas.
// LA COMPARACION ES A LA MISMA HORA: de cada dia se guarda tambien, ticket por ticket, a que minuto se vendio y cuanto ('tk'), para poder
// decir cuanto se llevaba vendido 'a esta hora' el dia con que se compara (lo de hoy esta a medias: compararlo con un dia entero enganaria).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ResumenN = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FORMAS = ['Efectivo', 'Tarjeta', 'Transferencia', 'Tarjeta regalo', 'Wise'];
  var PERIODOS = ['hoy', 'semana', 'mes', 'mesAnt'];
  var VENDE = ['VENTA', 'DEVOLUCION (sin cambio)', 'CAMBIO - devuelve', 'CAMBIO - lleva'];      // los tipos de linea que son venta (modelo.js, TIPO)
  var TOPE = 1e9;      // ningun importe de un dia pasa de aqui: lo que llegue mayor (o no sea un numero) cuenta 0
  function num(v) { var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return isFinite(n) && Math.abs(n) <= TOPE ? n : 0; }
  function red2(x) { var s = x < 0 ? -1 : 1; return s * Math.round(Math.abs(x) * 100 + 1e-7) / 100; }
  function entero(v) { var n = num(v); return n > 0 ? Math.min(Math.floor(n), 1000000) : 0; }

  // ------------------------------------------------------------------------------------------------------------------ los dias
  function esDia(d) {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    var t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
    return isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d;
  }
  function masDias(d, n) { return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000).toISOString().slice(0, 10); }
  function lunesDe(d) { var t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))); return masDias(d, -((t.getUTCDay() + 6) % 7)); }
  function primeroDe(d) { return d.slice(0, 8) + '01'; }
  function ultimoDe(d) { var a = +d.slice(0, 4), m = +d.slice(5, 7); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); }      // el ultimo dia de su mes
  function dias(desde, hasta) {      // de 'desde' a 'hasta', los dos dentro; como mucho 62
    var out = [];
    if (!esDia(desde) || !esDia(hasta)) return out;
    for (var d = desde; d <= hasta && out.length < 62; d = masDias(d, 1)) out.push(d);
    return out;
  }

  // -------------------------------------------------------------------------------------------------- un dia de una tienda
  function vacio() { var c = {}; FORMAS.forEach(function (f) { c[f] = 0; }); return { neto: 0, cobrado: c, tickets: 0, piezas: 0, tk: [] }; }
  // 'HH:MM...' -> el minuto del dia (0 a 1439); lo que no se entienda, el ultimo (asi nunca entra antes de tiempo en un 'hasta esta hora')
  function minutoDe(hora) {
    var m = /^(\d{1,2}):(\d{2})/.exec(typeof hora === 'string' ? hora : '');
    if (!m) return 1439;
    var h = +m[1], mi = +m[2];
    return h <= 23 && mi <= 59 ? h * 60 + mi : 1439;
  }
  // lo vendido de un ticket, de sus lineas de venta (como el modelo): sus ventas, menos sus devoluciones, mas la diferencia de su cambio
  function netoDeTicket(lineas) {
    var s = 0;
    lineas.forEach(function (l) { var m = num(l.monto); if (l.tipo === VENDE[0]) s += m; else if (l.tipo === VENDE[1]) s -= Math.abs(m); else s += m; });
    return red2(s);
  }
  // tk: [[minuto, neto], ...] -> limpio y en orden, o null si no es eso o no suma lo vendido del dia (entonces no se corta por hora)
  function limpiaTk(tk, neto) {
    if (!Array.isArray(tk) || tk.length > 2000) return null;
    var out = [], s = 0;
    for (var i = 0; i < tk.length; i++) {
      var p = tk[i];
      if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number' || !isFinite(p[0]) || !isFinite(p[1]) || p[0] < 0 || p[0] > 1439 || Math.floor(p[0]) !== p[0] || Math.abs(p[1]) > TOPE) return null;
      out.push([p[0], red2(p[1])]); s += p[1];
    }
    if (Math.abs(s - neto) > 0.011) return null;
    return out.sort(function (a, b) { return a[0] - b[0]; });
  }
  // cuanto se llevaba vendido ese dia al llegar ese minuto (dentro). Sin 'tk', o sin minuto, lo vendido del dia entero.
  function netoHasta(d, minuto) {
    if (!d) return 0;
    if (!Array.isArray(d.tk) || typeof minuto !== 'number' || !isFinite(minuto)) return num(d.neto);
    var s = 0;
    d.tk.forEach(function (p) { if (p[0] <= minuto) s += p[1]; });
    return red2(s);
  }
  // LO QUE GERENCIA ANULO DESPUES (sus ids llegan con 'dia', campo 'anuladas'): sus lineas se quitan ANTES de resumir. Asi lo vendido, lo
  // cobrado por forma, los tickets y las piezas salen como en el CONTROL, que tampoco los cuenta. (En «Hoy» y en la caja de la tienda ese
  // dinero SI sigue contando: alli se cuadra lo que entro aquel dia.)
  function sinAnuladas(filas, ids) {
    var m = Object.create(null);
    (Array.isArray(ids) ? ids : []).forEach(function (id) { if (typeof id === 'string' && id !== '') m[id] = true; });
    return (Array.isArray(filas) ? filas : []).filter(function (f) { return !(f && f.clase === 'LINEA' && m[f.ticket]); });
  }
  // res: lo que da N.resumen(filas, dia, ...). Lo que no sea un numero cuenta 0; nada se pinta desde aqui.
  function deDia(res) {
    var d = vacio();
    if (!res || typeof res !== 'object') return d;
    d.neto = red2(num(res.ventaNeta));
    var cob = res.caja && res.caja.cobrado;
    if (cob && typeof cob === 'object') FORMAS.forEach(function (f) { if (Object.prototype.hasOwnProperty.call(cob, f)) d.cobrado[f] = red2(num(cob[f])); });
    (Array.isArray(res.tickets) ? res.tickets : []).forEach(function (t) {
      if (!t || t.anulado) return;
      var suyas = (Array.isArray(t.lineas) ? t.lineas : []).filter(function (l) { return l && VENDE.indexOf(l.tipo) >= 0; });
      if (!suyas.length) return;
      d.tickets++;
      suyas.forEach(function (l) { d.piezas += entero(l.cantidad); });
      d.tk.push([minutoDe(t.hora), netoDeTicket(suyas)]);
    });
    d.tk = limpiaTk(d.tk, d.neto);
    return d;
  }
  // lo guardado o lo que llega ya en corto (de la memoria de la pagina o de los datos de ejemplo): se limpia igual
  function limpiaDia(x) {
    var d = vacio();
    if (!x || typeof x !== 'object') return null;
    d.neto = red2(num(x.neto)); d.tickets = entero(x.tickets); d.piezas = entero(x.piezas);
    var c = x.cobrado && typeof x.cobrado === 'object' ? x.cobrado : {};
    FORMAS.forEach(function (f) { if (Object.prototype.hasOwnProperty.call(c, f)) d.cobrado[f] = red2(num(c[f])); });
    d.tk = limpiaTk(x.tk, d.neto);
    return d;
  }
  function suma(lista) {
    var s = vacio();
    (lista || []).forEach(function (d) {
      if (!d) return;
      s.neto += num(d.neto); s.tickets += entero(d.tickets); s.piezas += entero(d.piezas);
      FORMAS.forEach(function (f) { s.cobrado[f] += num(d.cobrado && d.cobrado[f]); });
    });
    s.neto = red2(s.neto); FORMAS.forEach(function (f) { s.cobrado[f] = red2(s.cobrado[f]); });
    s.tk = null;      // una suma de dias no tiene hora
    return s;
  }
  function cobradoTotal(d) { var s = 0; FORMAS.forEach(function (f) { s += num(d && d.cobrado && d.cobrado[f]); }); return red2(s); }
  function promedio(d) { return d && d.tickets > 0 ? red2(num(d.neto) / d.tickets) : 0; }
  // cuanto cambia a contra b, en tanto por ciento (entero); null si no hay con que comparar
  function cambio(a, b) { a = num(a); b = num(b); if (!(b > 0)) return null; return Math.round((a - b) / b * 100); }

  // ---------------------------------------------------------------------------------------------------------------- el periodo
  // hoy: el dia de hoy (dia ya resuelto en hora de Mexico). comparar: los mismos dias, una semana o un mes antes (null = no se compara).
  function periodo(cual, hoy) {
    if (PERIODOS.indexOf(cual) < 0) cual = 'semana';
    if (!esDia(hoy)) return null;
    var p = { cual: cual, desde: hoy, hasta: hoy, comparar: null, con: '' };
    if (cual === 'hoy') { p.comparar = { desde: masDias(hoy, -7), hasta: masDias(hoy, -7) }; p.con = 'el mismo día de la semana pasada a esta hora'; }
    else if (cual === 'semana') { p.desde = lunesDe(hoy); p.comparar = { desde: masDias(p.desde, -7), hasta: masDias(hoy, -7) }; p.con = 'la semana pasada a esta altura'; }
    else if (cual === 'mes') {
      p.desde = primeroDe(hoy);
      var finAnt = masDias(p.desde, -1), iniAnt = primeroDe(finAnt), mismo = iniAnt.slice(0, 8) + hoy.slice(8, 10);
      p.comparar = { desde: iniAnt, hasta: esDia(mismo) && mismo <= finAnt ? mismo : finAnt }; p.con = 'el mes pasado a esta altura';
    } else { p.hasta = masDias(primeroDe(hoy), -1); p.desde = primeroDe(p.hasta); }      // el mes pasado, entero: el servidor no da nada de antes
    p.dias = dias(p.desde, p.hasta);
    return p;
  }

  // ------------------------------------------------------------------------------------------------------------------ la tabla
  // tiendas: los nombres, en su orden. datos[tienda][dia] = un dia en corto; si falta, ese dia no se pudo traer (cuenta 0 y se dice).
  // Devuelve lo de cada tienda y lo de todas en el periodo, lo mismo en los dias con que se compara, y la tabla dia por dia (el mas nuevo arriba).
  // corte (opcional): el minuto del dia que es ahora. Si el periodo llega hasta hoy, el ULTIMO dia de antes solo cuenta hasta ese minuto.
  function arma(tiendas, datos, per, corte) {
    var ts = (tiendas || []).filter(function (t) { return typeof t === 'string' && t !== ''; });
    var de = function (t, d) { var m = datos && datos[t]; var x = m && Object.prototype.hasOwnProperty.call(m, d) ? m[d] : null; return x || null; };
    var out = { tiendas: [], total: vacio(), faltan: 0, comp: null, dif: null, compFaltan: 0, porDia: [] };
    if (!per || !Array.isArray(per.dias)) return out;
    var dc = per.comparar ? dias(per.comparar.desde, per.comparar.hasta) : [];
    var conCorte = typeof corte === 'number' && isFinite(corte) && per.cual !== 'mesAnt' && !!per.comparar;
    var todos = [], todosC = [];
    ts.forEach(function (t) {
      var lista = [], faltan = 0, listaC = [], faltanC = 0;
      per.dias.forEach(function (d) { var x = de(t, d); if (x) lista.push(x); else faltan++; });
      dc.forEach(function (d) {
        var x = de(t, d);
        if (!x) { faltanC++; return; }
        if (conCorte && d === per.comparar.hasta) { var y = vacio(); y.neto = netoHasta(x, corte); y.tk = null; x = y; }      // de ese dia, solo lo vendido hasta esta hora
        listaC.push(x);
      });
      var tot = suma(lista), comp = dc.length && !faltanC ? suma(listaC) : null;      // solo se compara si estan TODOS los dias de antes
      out.tiendas.push({ tienda: t, total: tot, faltan: faltan, comp: comp, dif: comp && !faltan ? cambio(tot.neto, comp.neto) : null });
      out.faltan += faltan; out.compFaltan += faltanC;
      todos = todos.concat(lista); todosC = todosC.concat(listaC);
    });
    out.total = suma(todos);
    if (dc.length && !out.compFaltan && ts.length) { out.comp = suma(todosC); out.dif = out.faltan ? null : cambio(out.total.neto, out.comp.neto); }
    per.dias.slice().reverse().forEach(function (d) {
      var fila = { dia: d, porTienda: [], total: 0, faltan: 0 };
      ts.forEach(function (t) { var x = de(t, d); if (x) { fila.porTienda.push(num(x.neto)); fila.total += num(x.neto); } else { fila.porTienda.push(null); fila.faltan++; } });
      fila.total = red2(fila.total);
      out.porDia.push(fila);
    });
    return out;
  }
  // cuanto pesa cada tienda en el total (0 a 100, enteros), para la barra; con total 0, todas 0
  function partes(arm) {
    var tot = arm && arm.total ? num(arm.total.neto) : 0;
    return (arm && arm.tiendas ? arm.tiendas : []).map(function (t) { return tot > 0 ? Math.max(0, Math.min(100, Math.round(num(t.total.neto) / tot * 100))) : 0; });
  }

  return { FORMAS: FORMAS, PERIODOS: PERIODOS, VENDE: VENDE, num: num, red2: red2, esDia: esDia, masDias: masDias, lunesDe: lunesDe, primeroDe: primeroDe, ultimoDe: ultimoDe,
           dias: dias, vacio: vacio, sinAnuladas: sinAnuladas, minutoDe: minutoDe, netoHasta: netoHasta, deDia: deDia, limpiaDia: limpiaDia, suma: suma, cobradoTotal: cobradoTotal, promedio: promedio, cambio: cambio,
           periodo: periodo, arma: arma, partes: partes };
});
