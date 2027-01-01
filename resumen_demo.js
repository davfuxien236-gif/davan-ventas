// resumen_demo.js - DATOS DE EJEMPLO DEL RESUMEN DE VENTAS: tiendas y cifras INVENTADAS. Claude, 1/1/2027.
// Solo va en la pagina de PRUEBAS (tools/sitio.js lo quita de los sitios de verdad): alli la pantalla «Resumen» ensena como se vera, sin
// tocar nada de las tiendas. Cada tienda y cada dia da SIEMPRE los mismos tickets (salen de su nombre y su fecha, sin azar de verdad); de
// hoy solo van los de antes de la hora que es, como en una tienda de verdad a media jornada.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ResumenDemo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TIENDAS = ['Tienda Norte', 'Tienda Sur', 'Tienda Centro'];
  var TAM = { 'Tienda Norte': 15, 'Tienda Sur': 12, 'Tienda Centro': 4 };      // tickets de un dia normal
  var CIERRA = { 'Tienda Centro': 1 };      // el dia de la semana que no abre (1 = lunes)
  function azar(t, d, k) {      // de 0 a 1, fijo para esa tienda, ese dia y ese uso
    var s = t + '|' + d + '|' + k, h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 10000) / 10000;
  }
  // un dia de una tienda, en corto: { neto, cobrado, tickets, piezas, tk: [[minuto del dia, neto], ...] }.
  // hoy: el dia de hoy; minuto: el minuto del dia que es ahora (de hoy solo van los tickets de antes). Lo de despues de hoy no existe.
  function dia(t, d, hoy, minuto) {
    if (TIENDAS.indexOf(t) < 0 || typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || (typeof hoy === 'string' && d > hoy)) return null;
    var sem = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
    var out = { neto: 0, cobrado: { Efectivo: 0, Tarjeta: 0, Transferencia: 0, 'Tarjeta regalo': 0, Wise: 0 }, tickets: 0, piezas: 0, tk: [] };
    if (CIERRA[t] === sem) return out;
    var n = Math.max(0, Math.round(TAM[t] * (sem === 6 || sem === 0 ? 1.35 : sem === 5 ? 1.15 : 0.9) * (0.65 + 0.7 * azar(t, d, 'f'))));
    var hasta = d === hoy && typeof minuto === 'number' && isFinite(minuto) ? minuto : 1439;
    for (var i = 0; i < n; i++) {
      var m = 600 + Math.floor(azar(t, d, 'm' + i) * 690);      // de las 10:00 a las 21:30
      if (m > hasta) continue;
      var a = azar(t, d, 'n' + i), neto = Math.round((350 + 1900 * a * a) / 10) * 10, p = azar(t, d, 'p' + i);
      out.neto += neto; out.tickets++; out.piezas += 1 + (azar(t, d, 'q' + i) > 0.65 ? 1 : 0) + (azar(t, d, 'r' + i) > 0.93 ? 1 : 0);
      out.cobrado[p < 0.22 ? 'Efectivo' : p < 0.27 ? 'Transferencia' : 'Tarjeta'] += neto;
      out.tk.push([m, neto]);
    }
    out.tk.sort(function (x, y) { return x[0] - y[0]; });
    return out;
  }
  return { TIENDAS: TIENDAS, dia: dia };
});
