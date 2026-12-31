// sueldos_n.js - LAS REGLAS DE LA FICHA DE SUELDO (pantalla «Sueldos» de gerencia y lo que ve la vendedora). Claude, 31/12/2026.
// (David, 30/12 22:19 a 22:31) El sistema ARROJA los datos de la semana de cada vendedora (horas, vendido, comision, total) y gerencia
// los puede CAMBIAR TODOS y ANADIR extras, descuentos, abonos a deudas y formas de pago. Lo que gerencia aprueba es lo que la vendedora
// ve; si gerencia no toca nada, ve lo calculado. Se define POR VENDEDORA (sin esperar al domingo) y se puede volver a cambiar.
// Aqui no hay pantalla ni red: solo las cuentas. Y NO hay reglas de pago (cuanto vale la hora, que porcentaje toca, las metas): eso lo
// calcula el servidor y llega en 'calc'. Lo unico que aqui se multiplica es lo que gerencia cambia: horas x pago por hora, venta x %.
//
// UNA FILA = una vendedora en una semana (como llega del servidor, ya pasada por limpiaFila):
//   { vendedora, tiendas: [..],
//     calc:  { horas, porHora, base, vendido, comPct, comision, meta, llego, nota, extras: [{ concepto, monto }], total      lo que ARROJA el sistema
//              y, si el servidor los da: huella, dias, horasDom, recargoDom, comBase, comTope, plusBase, plusPct, comisionPlus, id en cada extra },
//     dias:  [{ dia, tienda, entrada, salida, horas, vendido, tickets }],                                               para verlo
//     caja:  { adelantos: [{ dia, hora, tienda, monto }], pagos: [{ dia, hora, tienda, monto }] },      lo que salio de la caja con sus botones
//     deudas:[{ id, concepto, total, saldo, abono }],      compras a pagos; saldo = lo que debe SIN contar el abono de esta semana
//     ficha: null | { version, campos: { horas: 17, 'x:<id>': 0, .. }, lineas: [{ id, tipo, concepto, monto }], abonos: [{ deuda, monto }],
//                     pagos: [{ id, forma, monto, nota }], nota, base: <el calc de cuando se aprobo>, por, el },      lo que DEFINIO gerencia
//     pagado: null | { por: 'vendedora' | 'gerencia', quien, el, monto },      la marca «ya me pagaron»
//     registrada: null | { el } }                                              ya quedo en el CONTROL: no se cambia mas
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SueldosN = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const r2 = x => Math.round((Number(x) || 0) * 100 + Number.EPSILON) / 100;
  const fin = x => { const n = Number(x); return typeof x === 'number' && isFinite(n) ? n : (typeof x === 'string' && x.trim() !== '' && isFinite(n) ? n : 0); };
  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // un texto que llega de fuera (o que se escribio): sin caracteres de control, espacios de uno en uno y con tope
  const txt = (t, max) => String(t === null || t === undefined ? '' : t).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 80);
  const ID = /^[A-Za-z0-9_-]{1,40}$/;
  // un id que llega: solo si es un texto (o un numero) con forma de id; lo que falta no es el id 'undefined'
  const idDado = v => { const s = typeof v === 'string' || typeof v === 'number' ? String(v) : ''; return ID.test(s) ? s : ''; };
  const DIA = /^\d{4}-\d{2}-\d{2}$/;

  // LOS DATOS DE LA FICHA QUE SE PUEDEN CAMBIAR. 'de' + 'por': el que sale de otros dos (solo se vuelve a multiplicar si gerencia cambio
  // alguno de los dos; si no, vale lo que calculo el sistema, que conoce los topes y las reglas).
  const CAMPOS = [
    { k: 'horas', etq: 'Horas', u: 'h', max: 168 },
    { k: 'porHora', etq: 'Pago por hora', u: '$', max: 100000 },
    { k: 'base', etq: 'Salario base', u: '$', max: 1000000, de: ['horas', 'porHora'], por: (a, b) => a * b },
    { k: 'recargoDom', etq: 'Recargo de domingo', u: '$', max: 1000000 },
    { k: 'comBase', etq: 'Venta que comisiona', u: '$', max: 100000000 },
    { k: 'comPct', etq: 'Porcentaje de comisión', u: '%', max: 100 },
    { k: 'comision', etq: 'Comisión', u: '$', max: 1000000, de: ['comBase', 'comPct'], por: (a, b) => a * b / 100 },
    { k: 'plusBase', etq: 'Venta PLUS', u: '$', max: 100000000 },
    { k: 'plusPct', etq: 'Porcentaje PLUS', u: '%', max: 100 },
    { k: 'comisionPlus', etq: 'Comisión PLUS', u: '$', max: 1000000, de: ['plusBase', 'plusPct'], por: (a, b) => a * b / 100 }
  ];
  const CAMPO = {}; CAMPOS.forEach(f => { CAMPO[f.k] = f; });
  const SUMAN = ['base', 'recargoDom', 'comision', 'comisionPlus'];
  const TIPOS = { extra: 'Pago extra', descuento: 'Descuento', adelanto: 'Adelanto (fuera de la caja)' };
  const FORMAS = { transferencia: 'Transferencia', efectivo: 'Efectivo en mano', otro: 'Otra forma' };
  const ESTADOS = { calculada: 'Calculada', definida: 'Definida', pagada: 'Pagada', registrada: 'Registrada' };
  const MAX_LINEAS = 30, MAX_PAGOS = 20, MAX_MONTO = 1000000;

  // lo que escribe una persona en una casilla de numero: '1,870.50', '1870,5', ' $ 300 '. NaN si no es un numero.
  function numero(t) {
    let s = String(t === null || t === undefined ? '' : t).replace(/[\s$]/g, '');
    if (s === '') return NaN;
    if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) s = s.replace(/,/g, '');
    else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    return /^-?\d+(\.\d+)?$|^-?\.\d+$/.test(s) ? Number(s) : NaN;
  }

  // ------------------------------------------------------------------------------------------ lo que llega: limpiarlo antes de usarlo
  // el id de un extra que llega sin el: sale de su concepto (el mismo concepto da siempre el mismo id)
  function idDe(t) { let h = 2166136261; const s = String(t); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return 'e' + (h >>> 0).toString(36); }
  const LLEGO = ['INTERMEDIA', 'META', 'COLECTIVA'];
  function limpiaCalc(c) {
    c = c && typeof c === 'object' ? c : {};
    const llego = txt(c.llego, 12).toUpperCase();
    const o = { huella: txt(c.huella, 40), dias: fin(c.dias), horasDom: fin(c.horasDom), vendido: r2(fin(c.vendido)), comTope: c.comTope === true,
                meta: r2(fin(c.meta)), metaPct: fin(c.metaPct), llego: LLEGO.indexOf(llego) >= 0 ? llego : '', metaHecha: c.metaHecha === true || llego === 'META' || llego === 'COLECTIVA',
                nota: txt(c.nota, 160), extras: [], total: r2(fin(c.total)) };
    CAMPOS.forEach(f => { o[f.k] = f.u === '$' ? r2(fin(c[f.k])) : fin(c[f.k]); });
    // LA VENTA QUE COMISIONA: la que diga el servidor. Si no la dice, la que da ESA comision con ESE porcentaje (asi venta x % = comision, haya
    // tope, tickets que no cuentan o lo que sea: la regla es del servidor); sin porcentaje, lo vendido.
    if (typeof c.comBase !== 'number' || !isFinite(c.comBase)) o.comBase = o.comPct > 0 ? r2(o.comision * 100 / o.comPct) : o.vendido;
    (Array.isArray(c.extras) ? c.extras : []).slice(0, 40).forEach(x => {
      if (!x || typeof x !== 'object') return;
      const concepto = txt(x.concepto, 120);
      let id = idDado(x.id) || idDe(concepto);
      if (o.extras.some(y => y.id === id)) { let n = 2; while (o.extras.some(y => y.id === id + '_' + n)) n++; id = id + '_' + n; }      // repetido (o dos con el mismo concepto): el segundo, con su numero. Un importe que llega no se pierde nunca
      o.extras.push({ id, concepto, monto: r2(fin(x.monto)) });
    });
    return o;
  }
  function limpiaMovs(l) {
    return (Array.isArray(l) ? l : []).slice(0, 60).filter(m => m && fin(m.monto) > 0)
      .map(m => ({ dia: DIA.test(String(m.dia)) ? String(m.dia) : '', hora: txt(m.hora, 5), tienda: txt(m.tienda, 40), monto: r2(fin(m.monto)) }));
  }
  function limpiaFicha(f, deudas) {
    if (!f || typeof f !== 'object') return null;
    const o = { version: Math.max(0, Math.floor(fin(f.version))), campos: {}, lineas: [], abonos: [], pagos: [], nota: txt(f.nota, 300),
                base: limpiaCalc(f.base), por: txt(f.por, 60), el: txt(f.el, 16) };
    const c = f.campos && typeof f.campos === 'object' ? f.campos : {};
    Object.keys(c).slice(0, 80).forEach(k => {
      const v = c[k];
      if (typeof v !== 'number' || !isFinite(v)) return;
      if (CAMPO[k]) o.campos[k] = CAMPO[k].u === '$' ? r2(v) : v;
      else if (k.slice(0, 2) === 'x:' && o.base.extras.some(x => x.id === k.slice(2))) o.campos[k] = r2(v);
    });
    (Array.isArray(f.lineas) ? f.lineas : []).slice(0, MAX_LINEAS).forEach(l => {
      if (l && idDado(l.id) && TIPOS[l.tipo] && fin(l.monto) > 0 && !o.lineas.some(y => y.id === idDado(l.id))) o.lineas.push({ id: idDado(l.id), tipo: l.tipo, concepto: txt(l.concepto, 80), monto: r2(fin(l.monto)) });
    });
    (Array.isArray(f.abonos) ? f.abonos : []).slice(0, 40).forEach(a => {
      if (a && idDado(a.deuda) && (deudas || []).some(d => d.id === idDado(a.deuda)) && fin(a.monto) >= 0 && !o.abonos.some(x => x.deuda === idDado(a.deuda))) o.abonos.push({ deuda: idDado(a.deuda), monto: r2(fin(a.monto)) });
    });
    (Array.isArray(f.pagos) ? f.pagos : []).slice(0, MAX_PAGOS).forEach(p => {
      if (p && idDado(p.id) && FORMAS[p.forma] && fin(p.monto) > 0 && !o.pagos.some(y => y.id === idDado(p.id))) o.pagos.push({ id: idDado(p.id), forma: p.forma, monto: r2(fin(p.monto)), nota: txt(p.nota, 80) });
    });
    return o;
  }
  // una fila de las que manda el servidor -> la misma, limpia. null si no trae de quien es.
  function limpiaFila(f) {
    if (!f || typeof f !== 'object' || !txt(f.vendedora, 60)) return null;
    const o = { vendedora: txt(f.vendedora, 60), tiendas: (Array.isArray(f.tiendas) ? f.tiendas : []).slice(0, 8).map(t => txt(t, 40)).filter(Boolean),
                calc: limpiaCalc(f.calc), dias: [], caja: { adelantos: limpiaMovs(f.caja && f.caja.adelantos), pagos: limpiaMovs(f.caja && f.caja.pagos) },
                deudas: [], ficha: null, pagado: null, registrada: null };
    (Array.isArray(f.dias) ? f.dias : []).slice(0, 40).forEach(d => {
      if (d && DIA.test(String(d.dia))) o.dias.push({ dia: String(d.dia), tienda: txt(d.tienda, 40), entrada: txt(d.entrada, 5), salida: txt(d.salida, 5),
                                                      horas: fin(d.horas), vendido: r2(fin(d.vendido)), tickets: Math.max(0, Math.floor(fin(d.tickets))) });
    });
    (Array.isArray(f.deudas) ? f.deudas : []).slice(0, 40).forEach(d => {
      if (d && idDado(d.id) && !o.deudas.some(x => x.id === idDado(d.id)))
        o.deudas.push({ id: idDado(d.id), concepto: txt(d.concepto, 80), total: r2(Math.max(0, fin(d.total))), saldo: r2(Math.max(0, fin(d.saldo))), abono: r2(Math.max(0, fin(d.abono))) });
    });
    o.ficha = limpiaFicha(f.ficha, o.deudas);
    if (f.pagado && typeof f.pagado === 'object') o.pagado = { por: f.pagado.por === 'vendedora' ? 'vendedora' : 'gerencia', quien: txt(f.pagado.quien, 60), el: txt(f.pagado.el, 16), monto: r2(fin(f.pagado.monto)) };
    if (f.registrada && typeof f.registrada === 'object') o.registrada = { el: txt(f.registrada.el, 16) };
    return o;
  }

  // ------------------------------------------------------------------------------------------------------------ la cuenta de una ficha
  // b: el borrador que gerencia tiene abierto (campos, lineas, abonos, pagos, nota, base). Sin el: la ficha guardada; sin ficha: lo calculado.
  function cuenta(fila, b) {
    const F = b || fila.ficha || null;
    const B = F && F.base ? F.base : fila.calc;      // el punto de partida: lo calculado cuando se aprobo (lo aprobado manda) o lo de ahora
    const campos = (F && F.campos) || {};
    const v = {}, de = {}, sis = {};
    CAMPOS.forEach(f => {
      sis[f.k] = B[f.k];
      if (tiene(campos, f.k)) { v[f.k] = campos[f.k]; de[f.k] = 'gerencia'; }
      else if (!(f.de && f.de.some(k => tiene(campos, k)))) { v[f.k] = B[f.k]; de[f.k] = 'sistema'; }
    });
    CAMPOS.forEach(f => { if (!tiene(v, f.k)) { v[f.k] = r2(f.por(v[f.de[0]], v[f.de[1]])); de[f.k] = 'recalculado'; } });
    const extrasSis = B.extras.map(x => {
      const k = 'x:' + x.id, cambiado = tiene(campos, k);
      return { id: x.id, concepto: x.concepto, sis: x.monto, monto: cambiado ? campos[k] : x.monto, cambiado };
    });
    const pos = x => r2(Math.max(0, fin(x)));      // un importe a medio escribir cuenta cero
    const lineas = (F ? F.lineas : []).map(l => Object.assign({}, l, { monto: pos(l.monto) }));
    const suma = l => r2(l.reduce((s, x) => s + x.monto, 0));
    const ganado = r2(SUMAN.reduce((s, k) => s + v[k], 0));
    const extras = r2(suma(extrasSis.filter(x => x.monto > 0)) + suma(lineas.filter(l => l.tipo === 'extra')));
    const descuentos = r2(-suma(extrasSis.filter(x => x.monto < 0)) + suma(lineas.filter(l => l.tipo === 'descuento')));
    const total = r2(ganado + extras - descuentos);
    // las deudas: sin ficha no se descuenta nada (el abono lo define gerencia): se avisa
    const abonos = fila.deudas.map(d => {
      const a = F ? F.abonos.find(x => x.deuda === d.id) : null, monto = a ? Math.min(pos(a.monto), d.saldo) : 0;
      return { deuda: d.id, concepto: d.concepto, total: d.total, saldoAntes: d.saldo, propuesto: Math.min(d.abono, d.saldo), monto: r2(monto), saldoDespues: r2(d.saldo - monto), definido: !!a };
    });
    const abonado = suma(abonos);
    const aPagar = r2(total - abonado);
    const adelCaja = suma(fila.caja.adelantos), adelFuera = suma(lineas.filter(l => l.tipo === 'adelanto'));
    const adelantos = r2(adelCaja + adelFuera);
    const porPagar = r2(aPagar - adelantos);
    const pagos = fila.caja.pagos.map(p => ({ forma: 'caja', monto: p.monto, dia: p.dia, tienda: p.tienda, nota: '' })).concat((F ? F.pagos : []).map(p => ({ id: p.id, forma: p.forma, monto: pos(p.monto), nota: p.nota })));
    const pagado = suma(pagos);
    return { origen: F ? 'gerencia' : 'sistema', v, de, sis, extrasSis, lineas, ganado, extras, descuentos, total, abonos, abonado, aPagar,
             adelCaja, adelFuera, adelantos, porPagar, pagos, pagado, falta: r2(Math.max(0, porPagar - pagado)), deMas: r2(Math.max(0, pagado - porPagar)),
             deudaSinAbono: abonos.some(a => !a.definido && a.saldoAntes > 0),
             sisTotal: B.total, descuadre: r2(B.total - (SUMAN.reduce((s, k) => s + B[k], 0) + B.extras.reduce((s, x) => s + x.monto, 0))),
             cambio: F && F.base ? cambioCalc(F.base, fila.calc) : null };
  }
  // lo que el sistema calcula AHORA frente a lo que calculaba cuando se aprobo: la lista de lo que cambio (null = nada)
  function cambioCalc(antes, ahora) {
    const l = [];
    CAMPOS.forEach(f => { if (r2(antes[f.k]) !== r2(ahora[f.k])) l.push({ k: f.k, etq: f.etq, u: f.u, antes: antes[f.k], ahora: ahora[f.k] }); });
    ahora.extras.forEach(x => {
      const a = antes.extras.find(y => y.id === x.id);
      if (!a) l.push({ k: 'x:' + x.id, etq: x.concepto || 'Extra', u: '$', antes: 0, ahora: x.monto, nuevo: true });
      else if (a.monto !== x.monto) l.push({ k: 'x:' + x.id, etq: x.concepto || 'Extra', u: '$', antes: a.monto, ahora: x.monto });
    });
    antes.extras.forEach(x => { if (!ahora.extras.some(y => y.id === x.id)) l.push({ k: 'x:' + x.id, etq: x.concepto || 'Extra', u: '$', antes: x.monto, ahora: 0, quitado: true }); });
    return l.length ? l : null;
  }

  // ------------------------------------------------------------------------------------------------------------------- el borrador
  const copia = o => JSON.parse(JSON.stringify(o));
  // con lo que se abre la ficha para cambiarla: la guardada; o, si no hay, lo calculado con el abono PROPUESTO de cada deuda ya puesto
  function borradorDe(fila) {
    if (fila.ficha) return { campos: copia(fila.ficha.campos), lineas: copia(fila.ficha.lineas), abonos: copia(fila.ficha.abonos), pagos: copia(fila.ficha.pagos), nota: fila.ficha.nota, base: fila.ficha.base };
    return { campos: {}, lineas: [], abonos: fila.deudas.filter(d => d.saldo > 0).map(d => ({ deuda: d.id, monto: Math.min(d.abono, d.saldo) })), pagos: [], nota: '', base: fila.calc };
  }
  // tomar lo que el sistema calcula ahora (lo cambiado a mano se conserva; un cambio sobre un extra que ya no existe se cae)
  function tomarNuevo(fila, b) {
    const n = copia(b); n.base = fila.calc;
    Object.keys(n.campos).forEach(k => { if (k.slice(0, 2) === 'x:' && !fila.calc.extras.some(x => x.id === k.slice(2))) delete n.campos[k]; });
    return n;
  }
  // poner (o quitar, con valor null o igual al del sistema) un dato cambiado por gerencia. Devuelve '' o lo que esta mal.
  function ponCampo(b, k, valor) {
    const f = CAMPO[k], esExtra = k.slice(0, 2) === 'x:' && b.base.extras.some(x => x.id === k.slice(2));
    if (!f && !esExtra) return 'Ese dato no se puede cambiar.';
    if (valor === null || valor === '' || valor === undefined) { delete b.campos[k]; return ''; }
    const n = typeof valor === 'number' ? valor : numero(valor);
    if (!isFinite(n)) return 'Escribe un número.';
    if (f) {
      if (n < 0) return f.etq + ': no puede ser menos de cero.';
      if (n > f.max) return f.etq + ': es demasiado (' + n + ').';
    } else if (Math.abs(n) > MAX_MONTO) return 'Es demasiado (' + n + ').';
    const val = f && f.u !== '$' ? Math.round(n * 100) / 100 : r2(n);
    const delSistema = f ? b.base[k] : b.base.extras.find(x => x.id === k.slice(2)).monto;
    // igual a lo del sistema = sin cambio; pero un dato que se multiplica (base, comision) se deja si alguno de los suyos esta cambiado: ahi fija el importe
    if (r2(val) === r2(delSistema) && !(f && f.de && f.de.some(d => tiene(b.campos, d)))) delete b.campos[k]; else b.campos[k] = val;
    return '';
  }
  // el borrador completo, antes de guardarlo: lo que falta (con palabras) y el borrador limpio
  function revisa(fila, b) {
    const faltan = [], o = { campos: {}, lineas: [], abonos: [], pagos: [], nota: txt(b.nota, 300), base: b.base };
    const cs = b.campos || {};
    CAMPOS.map(f => f.k).filter(k => tiene(cs, k)).concat(Object.keys(cs).filter(k => !CAMPO[k])).forEach(k => { const m = ponCampo({ campos: o.campos, base: b.base }, k, cs[k]); if (m) faltan.push(m); });
    (b.lineas || []).forEach(l => {
      const c = txt(l.concepto, 80), m = r2(fin(l.monto));
      if (!TIPOS[l.tipo] || !idDado(l.id)) return;
      if (!c) faltan.push(TIPOS[l.tipo] + ': falta decir de qué es.');
      else if (!(m > 0)) faltan.push(c + ': falta el importe.');
      else if (m > MAX_MONTO) faltan.push(c + ': el importe es demasiado.');
      else o.lineas.push({ id: String(l.id), tipo: l.tipo, concepto: c, monto: m });
    });
    if (o.lineas.length > MAX_LINEAS) faltan.push('Son demasiados renglones añadidos (' + o.lineas.length + '): el tope es ' + MAX_LINEAS + '.');
    fila.deudas.forEach(d => {
      const a = (b.abonos || []).find(x => x.deuda === d.id);
      if (!a) return;
      const m = r2(fin(a.monto));
      if (m < 0) faltan.push(d.concepto + ': el abono no puede ser menos de cero.');
      else if (m > d.saldo) faltan.push(d.concepto + ': el abono (' + m + ') es más de lo que debe (' + d.saldo + ').');
      else o.abonos.push({ deuda: d.id, monto: m });
    });
    (b.pagos || []).forEach(p => {
      const m = r2(fin(p.monto));
      if (!FORMAS[p.forma] || !idDado(p.id)) return;
      if (!(m > 0)) faltan.push(FORMAS[p.forma] + ': falta el importe.');
      else if (m > MAX_MONTO) faltan.push(FORMAS[p.forma] + ': el importe es demasiado.');
      else o.pagos.push({ id: String(p.id), forma: p.forma, monto: m, nota: txt(p.nota, 80) });
    });
    if (o.pagos.length > MAX_PAGOS) faltan.push('Son demasiados pagos (' + o.pagos.length + '): el tope es ' + MAX_PAGOS + '.');
    return { faltan, b: o };
  }
  // el borrador, ¿es distinto de como se abrio? (para saber si hay algo que guardar)
  function tocado(fila, b) {
    const forma = x => JSON.stringify([Object.keys(x.campos).sort().map(k => [k, x.campos[k]]), x.lineas, x.abonos.slice().sort((p, q) => (p.deuda < q.deuda ? -1 : 1)), x.pagos, x.nota,
                                       CAMPOS.map(f => x.base[f.k]), x.base.extras, x.base.total]);
    return forma(revisa(fila, b).b) !== forma(revisa(fila, borradorDe(fila)).b);
  }

  // ------------------------------------------------------------------------------------------------------------- estados y resumenes
  function estado(fila) { return fila.registrada ? 'registrada' : fila.pagado ? 'pagada' : fila.ficha ? 'definida' : 'calculada'; }
  const seCambia = fila => !fila.registrada;
  // la suma de una lista de filas (de una tienda: las que trabajaron en ella; '' = todas)
  function resumen(filas, tienda) {
    const o = { n: 0, total: 0, abonado: 0, aPagar: 0, adelantos: 0, pagado: 0, falta: 0, deMas: 0, cambiadas: 0, sinAbono: 0, porEstado: { calculada: 0, definida: 0, pagada: 0, registrada: 0 } };
    filas.forEach(f => {
      if (tienda && f.tiendas.indexOf(tienda) < 0) return;
      const c = cuenta(f);
      o.n++; o.porEstado[estado(f)]++;
      ['total', 'abonado', 'aPagar', 'adelantos', 'pagado', 'falta', 'deMas'].forEach(k => { o[k] = r2(o[k] + c[k]); });
      if (c.cambio) o.cambiadas++;
      if (c.descuadre) o.descuadradas = (o.descuadradas || 0) + 1;
      if (c.deudaSinAbono) o.sinAbono++;
    });
    return o;
  }
  // (David, 30/12 22:31: 'pedir una confirmacion para que los salarios se confirmen que ya fueron pagados') las que tienen algo por
  // recibir y nadie ha marcado como pagadas
  function sinConfirmar(filas) {
    return filas.filter(f => { const e = estado(f); return (e === 'calculada' || e === 'definida') && cuenta(f).aPagar > 0; })
      .map(f => { const c = cuenta(f); return { vendedora: f.vendedora, tiendas: f.tiendas, aPagar: c.aPagar, porPagar: c.porPagar, falta: c.falta }; });
  }
  // LO QUE VE LA VENDEDORA de su semana: la ficha aprobada si la hay; si no, lo calculado. Renglones ya armados (etiqueta e importe).
  function loQueVe(fila) {
    const c = cuenta(fila), v = c.v, r = [];
    const h = n => String(Math.round(n * 100) / 100);
    if (v.base || v.horas) r.push({ etq: 'Salario base' + (v.horas ? ' (' + h(v.horas) + ' h)' : ''), monto: v.base });
    if (v.recargoDom) r.push({ etq: 'Recargo de domingo', monto: v.recargoDom });
    if (v.comision || v.comBase) r.push({ etq: 'Comisión' + (v.comPct ? ' (' + h(v.comPct) + ' %)' : ''), monto: v.comision });
    if (v.comisionPlus) r.push({ etq: 'Comisión PLUS' + (v.plusPct ? ' (' + h(v.plusPct) + ' %)' : ''), monto: v.comisionPlus });
    c.extrasSis.forEach(x => { if (x.monto) r.push({ etq: x.concepto || (x.monto > 0 ? 'Extra' : 'Descuento'), monto: x.monto }); });
    c.lineas.forEach(l => { if (l.tipo !== 'adelanto') r.push({ etq: l.concepto, monto: l.tipo === 'descuento' ? -l.monto : l.monto }); });
    return { origen: c.origen, estado: estado(fila), horas: v.horas, vendido: fila.calc.vendido, renglones: r, total: c.total,
             abonos: c.abonos.filter(a => a.monto > 0).map(a => ({ concepto: a.concepto, monto: a.monto, queda: a.saldoDespues })),
             deudaSinAbono: c.deudaSinAbono, aPagar: c.aPagar, adelantos: c.adelantos, porPagar: c.porPagar,
             pagos: c.pagos.map(p => ({ forma: p.forma, monto: p.monto })), pagado: c.pagado, falta: c.falta, deMas: c.deMas };
  }

  // ------------------------------------------------------------------------------------------------------------------- las semanas
  const aDia = ms => new Date(ms).toISOString().slice(0, 10);
  const msDe = dia => Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10));
  const masDias = (dia, n) => aDia(msDe(dia) + n * 86400000);
  const lunesDe = dia => masDias(dia, -((new Date(msDe(dia)).getUTCDay() + 6) % 7));
  const corto = dia => dia.slice(8, 10) + '/' + dia.slice(5, 7);
  const rango = lunes => 'lun ' + corto(lunes) + ' a dom ' + corto(masDias(lunes, 6));

  return { CAMPOS, CAMPO, SUMAN, TIPOS, FORMAS, ESTADOS, MAX_LINEAS, MAX_PAGOS, r2, numero, txt, limpiaCalc, limpiaFila, cuenta, cambioCalc,
           borradorDe, tomarNuevo, ponCampo, revisa, tocado, estado, seCambia, resumen, sinConfirmar, loQueVe, masDias, lunesDe, rango, corto, idDe };
});
