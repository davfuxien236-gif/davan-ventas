// sueldos_demo.js - EL SERVIDOR DE SUELDOS DE MENTIRA, CON DATOS INVENTADOS. Claude, 31/12/2026.
// Hace lo que hara el servidor de verdad con las operaciones de la pantalla «Sueldos» (sueldos, sueldosGuardar, sueldosQuitar,
// sueldosPagada, sueldosDeuda, sueldosActualizar), pero en la memoria del aparato y con vendedoras y cifras INVENTADAS. Sirve para la
// demo de la pagina de PRUEBAS y para las simulaciones. NO va en los sitios de verdad (tools/sitio.js lo deja fuera): los sueldos de
// verdad nunca estan en el codigo; llegan del servidor solo a los aparatos de gerencia.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sueldos_n.js'));
  else root.SueldosDemo = factory(root.SueldosN);
})(typeof self !== 'undefined' ? self : this, function (SN) {
  'use strict';
  const copia = o => JSON.parse(JSON.stringify(o));
  const SABE = ['guardar', 'quitar', 'pagada', 'deuda', 'actualizar'];
  const TIENDAS = ['Rinconcito', 'Zipolite', 'Boutique'];
  const CERO = { dias: 0, horas: 0, horasDom: 0, porHora: 50, base: 0, recargoDom: 0, vendido: 0, comBase: 0, comPct: 5, comision: 0, comTope: false, plusBase: 0, plusPct: 5, comisionPlus: 0,
                 meta: 0, metaPct: 0, llego: '', metaHecha: false, nota: '', extras: [], total: 0 };
  const calc = (o, huella) => Object.assign({}, CERO, o, { huella });
  const d = (lunes, n) => SN.masDias(lunes, n);

  // LA SEMANA EN CURSO (W0), LA PASADA (W1) Y LA ANTERIOR (W2), de seis vendedoras que no existen
  function inicial(hoy) {
    const W0 = SN.lunesDe(hoy), W1 = d(W0, -7), W2 = d(W0, -14);
    const fijo = m => ({ id: 'fijo', concepto: 'Sueldo fijo: no se pagan horas', monto: -m });
    const pasada = {
      'Ana Ejemplo': { tiendas: ['Rinconcito'],
        calc: calc({ dias: 5, horas: 38.5, base: 1925, vendido: 31200, comBase: 31200, comPct: 7, comision: 2184, meta: 30000, metaPct: 7, llego: 'META', metaHecha: true, total: 4109 }, 'a1'),
        dias: [[0, '10:02', '18:01', 8, 6100, 9], [1, '10:00', '17:30', 7.5, 5200, 7], [3, '12:00', '20:00', 8, 7400, 11], [4, '10:05', '18:05', 8, 6900, 8], [5, '14:00', '21:00', 7, 5600, 6]],
        caja: { adelantos: [[2, '19:40', 300]], pagos: [[7, '10:12', 3000]] } },
      'Bety Ejemplo': { tiendas: ['Rinconcito'],
        calc: calc({ dias: 3, horas: 24, base: 1200, vendido: 14300, comBase: 14300, comision: 715, meta: 30000, metaPct: 7, total: 1915 }, 'b1'),
        dias: [[1, '10:00', '18:00', 8, 4300, 6], [2, '10:00', '18:00', 8, 5100, 7], [6, '11:00', '19:00', 8, 4900, 5]],
        caja: { adelantos: [], pagos: [[7, '10:20', 1190]] } },
      'Caro Ejemplo': { tiendas: ['Zipolite'],
        calc: calc({ dias: 4, horas: 30, base: 1500, vendido: 16400, comBase: 16400, comPct: 7, comision: 1148, meta: 16000, metaPct: 7, llego: 'META', metaHecha: true, total: 2648 }, 'c1'),
        dias: [[0, '11:00', '18:30', 7.5, 3900, 5], [2, '11:00', '18:30', 7.5, 4200, 6], [4, '11:00', '18:30', 7.5, 4600, 7], [5, '11:00', '18:30', 7.5, 3700, 4]], caja: { adelantos: [], pagos: [] } },
      'Dani Ejemplo': { tiendas: ['Zipolite'],
        calc: calc({ dias: 3, horas: 18, base: 900, vendido: 9800, comBase: 5600, comision: 280, plusBase: 4200, comisionPlus: 210, meta: 16000, metaPct: 7, total: 1390 }, 'd1'),
        dias: [[1, '16:00', '22:00', 6, 2100, 3], [3, '16:00', '22:00', 6, 5300, 4], [6, '16:00', '22:00', 6, 2400, 3]], caja: { adelantos: [[4, '21:50', 500]], pagos: [] } },
      'Eli Ejemplo': { tiendas: ['Zipolite', 'Rinconcito'],
        calc: calc({ dias: 5, horas: 40, base: 2000, vendido: 42000, comBase: 42000, comPct: 7, comision: 2940, meta: 16000, metaPct: 7, llego: 'META', metaHecha: true, extras: [fijo(2000)], total: 2940 }, 'e1'),
        dias: [[0, '10:00', '18:00', 8, 9000, 10], [1, '10:00', '18:00', 8, 8200, 9], [2, '10:00', '18:00', 8, 7600, 8], [4, '10:00', '18:00', 8, 9100, 12], [5, '10:00', '18:00', 8, 8100, 9]], caja: { adelantos: [], pagos: [] } },
      'Fer Ejemplo': { tiendas: ['Boutique'],
        calc: calc({ dias: 4, vendido: 6300, plusBase: 4900, comisionPlus: 245, total: 245 }, 'f1'),
        dias: [[0, '', '', 0, 1500, 2], [2, '', '', 0, 2200, 3], [3, '', '', 0, 1400, 2], [5, '', '', 0, 1200, 1]], caja: { adelantos: [], pagos: [] } }
    };
    const curso = {
      'Ana Ejemplo': { tiendas: ['Rinconcito'],
        calc: calc({ dias: 3, horas: 16.5, base: 825, vendido: 12780, comBase: 12780, comision: 639, meta: 30000, metaPct: 7, extras: [{ id: 'x1', concepto: 'Turno que marcó con la cuenta de la tienda', monto: 556.6 }], total: 2020.6 }, 'a0'),
        dias: [[0, '10:00', '15:30', 5.5, 4200, 6], [1, '10:00', '15:30', 5.5, 3980, 5], [2, '10:00', '15:30', 5.5, 4600, 7]], caja: { adelantos: [[1, '21:27', 129.5]], pagos: [] } },
      'Bety Ejemplo': { tiendas: ['Rinconcito'],
        calc: calc({ dias: 2, horas: 13, base: 650, vendido: 20400, comBase: 15720, comision: 786, plusBase: 4680, comisionPlus: 234, meta: 30000, metaPct: 7, total: 1670 }, 'b0'),
        dias: [[0, '15:30', '22:00', 6.5, 9700, 8], [2, '15:30', '22:00', 6.5, 10700, 9]], caja: { adelantos: [], pagos: [] } },
      'Caro Ejemplo': { tiendas: ['Zipolite'],
        calc: calc({ dias: 2, horas: 12, base: 600, vendido: 11060, comBase: 11060, comision: 553, meta: 16000, metaPct: 7, total: 1153 }, 'c0'),
        dias: [[0, '11:00', '17:00', 6, 5200, 6], [1, '11:00', '17:00', 6, 5860, 7]], caja: { adelantos: [], pagos: [] } },
      'Dani Ejemplo': { tiendas: ['Zipolite'],
        calc: calc({ dias: 1, horas: 5.5, base: 275, vendido: 7160, comBase: 7160, comision: 358, meta: 16000, metaPct: 7, total: 633 }, 'd0'),
        dias: [[2, '16:30', '22:00', 5.5, 7160, 5]], caja: { adelantos: [], pagos: [] } },
      'Eli Ejemplo': { tiendas: ['Zipolite'],
        calc: calc({ dias: 2, horas: 12, base: 600, vendido: 29020, comBase: 29020, comPct: 7, comision: 2031.4, meta: 16000, metaPct: 7, llego: 'COLECTIVA', metaHecha: true, extras: [fijo(600)], total: 2031.4 }, 'e0'),
        dias: [[0, '10:00', '16:00', 6, 13800, 11], [2, '10:00', '16:00', 6, 15220, 12]], caja: { adelantos: [], pagos: [] } },
      'Fer Ejemplo': { tiendas: ['Boutique'],
        calc: calc({ dias: 2, vendido: 4120, plusBase: 3900, comisionPlus: 195, total: 195 }, 'f0'),
        dias: [[0, '', '', 0, 2920, 2], [1, '', '', 0, 1200, 1]], caja: { adelantos: [], pagos: [] } }
    };
    const arma = (lunes, datos) => {
      const o = {};
      Object.keys(datos).forEach(v => {
        const x = datos[v], t = x.tiendas[0];
        o[v] = { tiendas: x.tiendas, calc: x.calc, dias: x.dias.map(q => ({ dia: d(lunes, q[0]), tienda: t, entrada: q[1], salida: q[2], horas: q[3], vendido: q[4], tickets: q[5] })),
                 caja: { adelantos: x.caja.adelantos.map(q => ({ dia: d(lunes, q[0]), hora: q[1], tienda: t, monto: q[2] })), pagos: x.caja.pagos.map(q => ({ dia: d(lunes, q[0]), hora: q[1], tienda: t, monto: q[2] })) },
                 ficha: null, pagado: null, registrada: null };
      });
      return o;
    };
    const E = { hoy, semanas: {}, deudas: { 'Ana Ejemplo': [{ id: 'dv1', concepto: 'Vestido bordado (compra a pagos)', total: 1400, abono: 300, previos: 500 }] }, actualizada: false };
    E.semanas[W0] = { estado: 'ABIERTA', filas: arma(W0, curso) };
    E.semanas[W1] = { estado: 'CERRADA', filas: arma(W1, pasada) };
    E.semanas[W2] = { estado: 'CERRADA', filas: arma(W2, pasada) };
    // la anterior: todo aprobado tal cual, pagado y registrado
    Object.keys(E.semanas[W2].filas).forEach(v => {
      const f = E.semanas[W2].filas[v]; f.calc = Object.assign({}, f.calc, { huella: f.calc.huella + 'z' }); f.caja = { adelantos: [], pagos: [] };
      f.ficha = { version: 1, campos: {}, lineas: [], abonos: [], pagos: [{ id: 'pz1', forma: 'transferencia', monto: f.calc.total, nota: '' }], nota: '', base: f.calc, por: 'Gerente de ejemplo', el: d(W1, 0) + ' 09:30' };
      f.pagado = { por: 'vendedora', quien: v, el: d(W1, 1) + ' 10:05', monto: f.calc.total }; f.registrada = { el: d(W1, 5) + ' 03:00' };
    });
    // la pasada: una definida con cambios y ya pagada, una aprobada tal cual, una pagada por transferencia; las demas, solo calculadas
    const P = E.semanas[W1].filas;
    P['Bety Ejemplo'].ficha = { version: 2, campos: { horas: 25.5 }, lineas: [{ id: 'lb1', tipo: 'extra', concepto: 'Bono por el inventario', monto: 200 }], abonos: [],
      pagos: [{ id: 'pb1', forma: 'transferencia', monto: 1000, nota: '' }], nota: 'El martes no marcó la salida: se le suma hora y media.', base: P['Bety Ejemplo'].calc, por: 'Gerente de ejemplo', el: d(W0, 0) + ' 09:10' };
    P['Bety Ejemplo'].pagado = { por: 'vendedora', quien: 'Bety Ejemplo', el: d(W0, 0) + ' 10:25', monto: 2190 };
    P['Caro Ejemplo'].ficha = { version: 1, campos: {}, lineas: [], abonos: [], pagos: [], nota: '', base: P['Caro Ejemplo'].calc, por: 'Gerente de ejemplo', el: d(W0, 0) + ' 09:12' };
    P['Eli Ejemplo'].ficha = { version: 1, campos: {}, lineas: [], abonos: [], pagos: [{ id: 'pe1', forma: 'transferencia', monto: 2940, nota: '' }], nota: '', base: P['Eli Ejemplo'].calc, por: 'Gerente de ejemplo', el: d(W0, 0) + ' 09:15' };
    P['Eli Ejemplo'].pagado = { por: 'gerencia', quien: 'Gerente de ejemplo', el: d(W0, 0) + ' 09:16', monto: 2940 };
    // en curso: una que ya termino su semana y se aprobo el jueves (y luego trabajara otro dia: ver 'actualizar')
    const C = E.semanas[W0].filas;
    C['Caro Ejemplo'].ficha = { version: 1, campos: {}, lineas: [], abonos: [], pagos: [], nota: 'Ya no viene esta semana.', base: C['Caro Ejemplo'].calc, por: 'Gerente de ejemplo', el: d(W0, 2) + ' 20:10' };
    return E;
  }

  // guardado: lo que devolvio estado() la vez anterior (o nada); hoy: 'AAAA-MM-DD'; ahora(): 'AAAA-MM-DD HH:MM'; quien(): el gerente del aparato
  function crear(o) {
    o = o || {};
    const hoy = o.hoy, W0 = SN.lunesDe(hoy);
    let E = o.guardado && o.guardado.semanas && o.guardado.semanas[W0] ? copia(o.guardado) : inicial(hoy);      // otra semana que la guardada: se empieza de nuevo
    const ahora = () => (o.ahora ? o.ahora() : hoy + ' 12:00'), quien = () => (o.quien && o.quien()) || 'Gerencia';
    const lunes = Object.keys(E.semanas).sort();
    // lo que debe de una compra SIN contar el abono de la semana que se mira
    function saldo(v, deuda, semana) {
      let s = deuda.total - (deuda.previos || 0);
      Object.keys(E.semanas).forEach(w => { if (w === semana) return; const f = E.semanas[w].filas[v]; if (f && f.ficha) (f.ficha.abonos || []).forEach(a => { if (a.deuda === deuda.id) s -= a.monto; }); });
      return SN.r2(Math.max(0, s));
    }
    function fila(semana, v) {
      const f = E.semanas[semana].filas[v];
      return { vendedora: v, tiendas: f.tiendas, calc: f.calc, dias: f.dias, caja: f.caja, ficha: f.ficha, pagado: f.pagado, registrada: f.registrada,
               deudas: (E.deudas[v] || []).filter(x => !x.baja).map(x => ({ id: x.id, concepto: x.concepto, total: x.total, saldo: saldo(v, x, semana), abono: x.abono })) };
    }
    function semana(s) {
      const W = E.semanas[s];
      return { ok: true, semana: s, hasta: SN.masDias(s, 6), estado: W.estado, al: ahora(), tiendas: TIENDAS, sabe: SABE, desde: lunes[0], ultima: lunes[lunes.length - 1],
               filas: Object.keys(W.filas).sort().map(v => fila(s, v)) };
    }
    function procesar(op, c) {
      c = c || {};
      const s = String(c.semana || ''), W = E.semanas[s];
      if (op === 'sueldosDeuda') {
        const v = String(c.vendedora || ''), q = c.deuda || {};
        if (!Object.keys(E.semanas[W0].filas).concat(Object.keys(E.deudas)).some(x => x === v)) return { ok: false, error: 'vendedora' };
        const l = E.deudas[v] = E.deudas[v] || [];
        if (q.id) {
          const x = l.find(y => y.id === q.id); if (!x) return { ok: false, error: 'deuda' };
          if (q.baja === true) x.baja = true;
          else { const ab = SN.r2(Number(q.abono)); if (!(ab >= 0) || ab > x.total) return { ok: false, error: 'forma' }; x.abono = ab; if (SN.txt(q.concepto, 80)) x.concepto = SN.txt(q.concepto, 80); }
        } else {
          const con = SN.txt(q.concepto, 80), tot = SN.r2(Number(q.total)), ab = SN.r2(Number(q.abono));
          if (!con || !(tot > 0) || !(ab >= 0) || ab > tot || l.length >= 20) return { ok: false, error: 'forma' };
          l.push({ id: 'dv' + (l.length + 1) + Math.floor(Math.random() * 1e6).toString(36), concepto: con, total: tot, abono: ab, previos: 0 });
        }
        return { ok: true };
      }
      if (!W) return { ok: false, error: 'semana' };
      // LA TABLET: la fila de una vendedora (la de la semana pasada). A quien no esta en los datos de ejemplo se le inventa una semana, para
      // que cualquier vendedora que se elija en la pagina de pruebas vea un ejemplo (y gerencia la vea en Sueldos con ese nombre)
      if (op === 'miSueldo' || op === 'miSueldoPagado') {
        const mv = SN.txt(c.vendedora, 60);
        if (!mv) return { ok: false, error: 'vendedora' };
        if (!W.filas[mv]) {
          if (op !== 'miSueldo') return { ok: false, error: 'vendedora' };
          const t = SN.txt(c.tienda, 40) || TIENDAS[0];
          W.filas[mv] = { tiendas: [t], calc: calc({ dias: 3, horas: 24, base: 1200, vendido: 14300, comBase: 14300, comision: 715, total: 1915 }, 'm' + Object.keys(W.filas).length),
            dias: [1, 2, 6].map((n, i) => ({ dia: SN.masDias(s, n), tienda: t, entrada: '10:00', salida: '18:00', horas: 8, vendido: [4300, 5100, 4900][i], tickets: 5 + i })),
            caja: { adelantos: [{ dia: SN.masDias(s, 2), hora: '19:40', tienda: t, monto: 200 }], pagos: [] }, ficha: null, pagado: null, registrada: null };
        }
        const mf = W.filas[mv];
        if (op === 'miSueldoPagado') {
          if (mf.registrada) return { ok: false, error: 'registrada' };
          mf.pagado = { por: 'vendedora', quien: mv, el: ahora(), monto: SN.r2(Number(c.monto) || 0) };
        }
        const out = fila(s, mv); delete out.dias;
        return { ok: true, fila: out, sabe: ['pagado'] };
      }
      if (op === 'sueldos') return semana(s);
      if (op === 'sueldosActualizar') {
        // el sistema vuelve a calcular. En la demo, la primera vez, a la que ya estaba aprobada en la semana en curso le entra otro dia de trabajo
        const f = E.semanas[W0].filas['Caro Ejemplo'];
        if (s === W0 && !E.actualizada && f) {
          E.actualizada = true;
          f.calc = Object.assign({}, f.calc, { huella: 'c0b', dias: 3, horas: 17.5, base: 875, vendido: 14060, comBase: 14060, comision: 703, total: 1578 });
          f.dias = f.dias.concat([{ dia: SN.masDias(W0, 3), tienda: 'Zipolite', entrada: '11:00', salida: '16:30', horas: 5.5, vendido: 3000, tickets: 4 }]);
        }
        return semana(s);
      }
      const v = String(c.vendedora || ''), f = W.filas[v];
      if (!f) return { ok: false, error: 'vendedora' };
      if (f.registrada) return { ok: false, error: 'registrada', fila: fila(s, v) };
      const ver = f.ficha ? f.ficha.version : 0;
      if (op === 'sueldosGuardar' || op === 'sueldosQuitar') {
        if (Number(c.version) !== ver) return { ok: false, error: 'version', fila: fila(s, v) };      // otra persona de gerencia la guardo mientras tanto
        if (op === 'sueldosQuitar') { f.ficha = null; return { ok: true, fila: fila(s, v) }; }
        const limpia = SN.limpiaFila(Object.assign(fila(s, v), { ficha: Object.assign({ version: ver + 1 }, c.ficha || {}) }));
        const r = limpia && limpia.ficha ? SN.revisa(limpia, limpia.ficha) : null;
        if (!r || r.faltan.length) return { ok: false, error: 'forma', detalle: r ? r.faltan[0] : '' };
        f.ficha = { version: ver + 1, campos: r.b.campos, lineas: r.b.lineas, abonos: r.b.abonos, pagos: r.b.pagos, nota: r.b.nota, base: limpia.ficha.base, por: quien(), el: ahora() };
        return { ok: true, fila: fila(s, v) };
      }
      if (op === 'sueldosPagada') {
        if (c.pagada === true) f.pagado = { por: 'gerencia', quien: quien(), el: ahora(), monto: SN.r2(Number(c.monto) || 0) };
        else f.pagado = null;
        return { ok: true, fila: fila(s, v) };
      }
      return { ok: false, error: 'op' };
    }
    return { procesar, estado: () => copia(E),
             // para las simulaciones: otra persona de gerencia guarda la ficha mientras este aparato la tiene abierta
             otraGuarda: (s, v) => { const f = E.semanas[s].filas[v], b = SN.borradorDe(SN.limpiaFila(fila(s, v))); f.ficha = Object.assign(b, { version: (f.ficha ? f.ficha.version : 0) + 1, nota: 'La guardó otra persona.', por: 'Otra gerente de ejemplo', el: ahora() }); } };
  }
  return { crear, OPS: ['sueldos', 'sueldosGuardar', 'sueldosQuitar', 'sueldosPagada', 'sueldosDeuda', 'sueldosActualizar', 'miSueldo', 'miSueldoPagado'] };
});
