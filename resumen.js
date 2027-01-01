// resumen.js - LA PANTALLA «RESUMEN» DE GERENCIA: como van las ventas de todas las tiendas. Claude, 1/1/2027.
// (David, 1/1 08:41) 'un resumen web ... para dejar de ver el sheets, donde veamos como van las ventas totales de las sucursales'; (08:47) 'Gerencia'.
// Solo se mira. Por periodo (hoy, semana, mes, mes pasado): lo vendido de todas las tiendas y de cada una, lo cobrado por forma, tickets y piezas,
// la comparacion con lo de antes y la tabla dia por dia. Las cuentas estan en resumen_n.js; aqui, la pantalla y las llamadas.
// DE DONDE SALE: de la operacion 'dia' que el servidor ya tiene (un dia de una tienda; da este mes y el anterior), tienda por tienda de las que
// este aparato puede VER. Lo que llega es DATO: se resume con el nucleo (como «Hoy»), se guarda EN CORTO (totales, nunca filas) y se pinta como
// texto. Los dias ya cerrados se recuerdan mientras la pagina siga abierta (sessionStorage), para no pedirlos otra vez al cambiar de tienda.
// DONDE SE VE: en la pagina de supervision (gerencia). En la de PRUEBAS, gerencia la ve con DATOS DE EJEMPLO inventados (resumen_demo.js, que
// no va en los sitios de verdad). Nunca en la pantalla de venta de una tienda ni en la de inventario.
'use strict';
const RN = window.ResumenN;
const RV_SS = 'davan-resumen-v1', RV_A_LA_VEZ = 2, RV_HOY_MS = 60000, RV_AYER_MS = 600000, RV_SEMANA_MS = 3600000, RV_ANTES_MS = 21600000;
const RV_NOMBRE = { hoy: 'Hoy', semana: 'Semana', mes: 'Mes', mesAnt: 'Mes pasado' };
const rvD = () => (S.rv || (S.rv = { per: 'semana', datos: Object.create(null), ms: Object.create(null), trunc: Object.create(null), sin: Object.create(null),
                                       cola: [], enMarcha: 0, total: 0, hechos: 0, fallos: 0, leido: false, ultima: 0, pintaT: null }));
function rvSePuede() { return SOLO_VER ? !!S.cfg : (!PERFIL.servidor && !SOLO_INV && invSePuede()); }
function rvDemo() { return !SOLO_VER; }
function rvTiendas() {
  if (rvDemo()) return typeof ResumenDemo !== 'undefined' ? ResumenDemo.TIENDAS.slice() : [];
  const ts = tiendasVer();
  return ts.length ? ts : (S.cfg ? [tiendaPropia()] : []);
}
function rvPuedeTraer() { return rvDemo() ? typeof ResumenDemo !== 'undefined' : !!(S.cfg && enRed() && !S.sinDia && !S.permiso && !S.mundoMalo && !(S.parado && S.error)); }
const rvEspera = ms => new Promise(ok => setTimeout(ok, ms));
const rvMinuto = () => RN.minutoDe(String(horaAhora() || ''));      // el minuto del dia que es ahora (hora de Mexico): la comparacion es 'a esta hora'

// ------------------------------------------------------------------------------------------------------------- traer (o la demo)
// un dia de una tienda -> en corto, o null si no se pudo. Nunca pasa la respuesta a 'alResponder': es de OTRA tienda que la que se mira.
async function rvTraeUno(t, d) {
  const D = rvD();
  if (rvDemo()) { await rvEspera(25); return RN.limpiaDia(ResumenDemo.dia(t, d, hoy(), rvMinuto())); }
  let r = null;
  for (let i = 0; i < 2; i++) {
    try { r = await llamar('dia', { tienda: t, dia: d }, 20000); } catch (e) { r = null; }
    if (!(r && r.ok === false && r.error === 'ocupado')) break;      // el servidor estaba ocupado: se espera y se pide una vez mas
    await rvEspera(2500);
  }
  if (!r || typeof r !== 'object') return null;
  if (r.ok !== true || !Array.isArray(r.filas) || r.dia !== d) { if (r.ok === false && r.error === 'tienda') D.sin[t] = true; return null; }
  let x = null;
  try { x = RN.deDia(N.resumen(RN.sinAnuladas(N.unirDia([], r, S.cfg.dispositivo), N.anuladasDe(r)), d, '', S.cfg.dispositivo, [])); } catch (e) { return null; }
  if (r.truncada) D.trunc[t + '|' + d] = true; else delete D.trunc[t + '|' + d];
  return x;
}
function rvPon(t, d, x) { const D = rvD(); (D.datos[t] || (D.datos[t] = Object.create(null)))[d] = x; D.ms[t + '|' + d] = Date.now(); }
// lo traido sigue valiendo? hoy, un minuto; ayer, diez; lo demas de esta semana, una hora; lo de antes, seis. Con el boton, hoy y ayer se piden otra vez.
function rvVale(t, d, forzar) {
  const D = rvD(), m = D.datos[t];
  if (!m || !m[d]) return false;
  const h = hoy(), ayer = diaMenos(h, 1), edad = Date.now() - (D.ms[t + '|' + d] || 0);
  const tope = d >= h ? RV_HOY_MS : d >= ayer ? RV_AYER_MS : d >= lunesDe(h) ? RV_SEMANA_MS : RV_ANTES_MS;
  return edad < (forzar && d >= ayer ? 5000 : tope);
}
// arma la cola de lo que falta del periodo que se mira (lo mas nuevo, primero; despues, los dias con que se compara) y la echa a andar
function rvPedir(forzar) {
  const D = rvD(), per = RN.periodo(D.per, hoy());
  if (!per || !rvPuedeTraer()) { rvPintar(); return; }
  const ts = rvTiendas().filter(t => !D.sin[t]);
  let ds = per.dias.slice().reverse();
  if (per.comparar && (D.per === 'hoy' || D.per === 'semana')) ds = ds.concat(RN.dias(per.comparar.desde, per.comparar.hasta).reverse());      // el mes no se compara: serian muchas llamadas
  const cola = [];
  ds.forEach(d => ts.forEach(t => { if (!rvVale(t, d, forzar)) cola.push([t, d]); }));
  D.cola = cola; D.total = cola.length + D.enMarcha; D.hechos = 0; D.fallos = 0;
  rvEmpuja(); rvPintar();
}
function rvEmpuja() {
  const D = rvD();
  while (D.enMarcha < RV_A_LA_VEZ && D.cola.length) {
    if (!rvPuedeTraer()) { D.total -= D.cola.length; D.cola = []; break; }
    const par = D.cola.shift(), t = par[0], d = par[1];
    if (D.sin[t]) { D.hechos++; continue; }      // ya se sabe que esa tienda no se deja ver: no se pregunta mas
    D.enMarcha++;
    rvTraeUno(t, d).then(x => { if (x) rvPon(t, d, x); else D.fallos++; }, () => { D.fallos++; })
      .then(() => { D.enMarcha--; D.hechos++; if (!D.enMarcha && !D.cola.length) { D.ultima = Date.now(); rvGuardar(); } rvPintarLuego(); rvEmpuja(); });
  }
}
function rvPintarLuego() { const D = rvD(); clearTimeout(D.pintaT); D.pintaT = setTimeout(rvPintar, 120); }

// ---------------------------------------------------------------------------- lo que se recuerda mientras la pagina siga abierta
// Solo con datos de verdad, solo dias ya cerrados y solo totales: [neto, efectivo, tarjeta, transferencia, regalo, wise, tickets, piezas, cuando,
// tk], con tk = a que minuto se vendio cada ticket y cuanto (sin nombres, codigos ni nada mas), o null.
function rvGuardar() {
  if (rvDemo()) return;
  try {
    const D = rvD(), h = hoy(), out = {};
    rvTiendas().forEach(t => {
      const m = D.datos[t], o = {};
      if (!m) return;
      Object.keys(m).forEach(d => { if (RN.esDia(d) && d < h && !D.trunc[t + '|' + d]) o[d] = [m[d].neto].concat(RN.FORMAS.map(f => m[d].cobrado[f]), [m[d].tickets, m[d].piezas, D.ms[t + '|' + d] || 0, Array.isArray(m[d].tk) ? m[d].tk : null]); });
      out[t] = o;
    });
    sessionStorage.setItem(RV_SS, JSON.stringify({ v: 1, de: tiendaPropia(), t: out }));
  } catch (e) {}
}
function rvLeer() {
  if (rvDemo()) return;
  let g = null;
  try { g = JSON.parse(sessionStorage.getItem(RV_SS) || 'null'); } catch (e) { g = null; }
  if (!g || typeof g !== 'object' || g.v !== 1 || g.de !== tiendaPropia() || !g.t || typeof g.t !== 'object') return;
  const D = rvD(), h = hoy(), ahora = Date.now();
  let n = 0;
  rvTiendas().forEach(t => {
    const o = Object.prototype.hasOwnProperty.call(g.t, t) ? g.t[t] : null;
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(d => {
      const a = o[d];
      if (n >= 400 || !RN.esDia(d) || d >= h || !Array.isArray(a) || a.length !== 10 || !a.slice(0, 9).every(x => typeof x === 'number' && isFinite(x))) return;
      if (!(a[8] > 0 && a[8] <= ahora && ahora - a[8] < RV_ANTES_MS)) return;      // lo de hace mas de seis horas (o con un reloj raro) no se usa
      const c = {}; RN.FORMAS.forEach((f, i) => { c[f] = a[1 + i]; });
      const x = RN.limpiaDia({ neto: a[0], cobrado: c, tickets: a[6], piezas: a[7], tk: a[9] });
      if (!x) return;
      (D.datos[t] || (D.datos[t] = Object.create(null)))[d] = x; D.ms[t + '|' + d] = a[8]; n++;
    });
  });
}

// ------------------------------------------------------------------------------------------------------------------- la pantalla
function rvRango(per) { return per.desde === per.hasta ? fechaBonita(per.desde) : 'del ' + fechaBonita(per.desde) + ' al ' + fechaBonita(per.hasta); }
const rvMiles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function rvCuenta(d) {
  return rvMiles(d.tickets) + (d.tickets === 1 ? ' ticket' : ' tickets') + ' · ' + rvMiles(d.piezas) + (d.piezas === 1 ? ' pieza' : ' piezas') + (d.tickets ? ' · ticket promedio ' + pesos(RN.promedio(d)) : '');
}
function rvFormasTxt(d) {
  const out = [];
  RN.FORMAS.forEach(f => { if (d.cobrado[f] || f === 'Efectivo' || f === 'Tarjeta') out.push(M.verPago(f).toLowerCase() + ' ' + pesos(d.cobrado[f])); });
  return out.join(' · ');
}
// la comparacion: entera en la tarjeta de todas ('▲ 12 % más que la semana pasada a esta altura ($52,000)'); en cada tienda, en corto
function rvComp(dif, antes, con, id) {
  const cls = 'rvComp ' + (dif > 0 ? 'sube' : dif < 0 ? 'baja' : '');
  if (!con) return el('div', { class: cls, text: (dif > 0 ? '▲ ' + dif + ' %' : dif < 0 ? '▼ ' + (-dif) + ' %' : 'Igual') + ' · antes ' + pesos(antes) });
  return el('div', { class: cls, id: id || null, text: (dif > 0 ? '▲ ' + dif + ' % más que ' : dif < 0 ? '▼ ' + (-dif) + ' % menos que ' : 'Igual que ') + con + ' (' + pesos(antes) + ')' });
}
const rvSinPesos = x => pesos(x).replace(/^(-?)\$/, '$1');      // en la tabla dia por dia los importes van sin el signo de pesos: caben mas tiendas
function rvPintar() {
  if (!$('vRes') || !vistaAbierta('vRes')) return;
  const D = rvD(), per = RN.periodo(D.per, hoy());
  if (!per) return;
  // las tiendas que el servidor no deja ver no entran en las cuentas (ni frenan la comparacion): salen al final, dichas
  const todas = rvTiendas(), ts = todas.filter(t => !D.sin[t]), negadas = todas.filter(t => D.sin[t]);
  const a = RN.arma(ts, D.datos, per, rvMinuto()), partes = RN.partes(a), trayendo = D.enMarcha > 0 || D.cola.length > 0;
  const chips = $('rvPer'); vaciar(chips);
  RN.PERIODOS.forEach(p => chips.appendChild(el('button', { type: 'button', class: p === D.per ? 'sel' : '', 'data-per': p, text: RV_NOMBRE[p],
    onclick: () => { if (D.per !== p) { D.per = p; rvPedir(false); } } })));
  // todas las tiendas
  const T = $('rvTodas'); vaciar(T);
  T.appendChild(el('div', { class: 'rvCual' }, [el('b', { text: todas.length > 1 ? 'Todas las tiendas' : (todas[0] || 'Sin tiendas') }), el('span', { class: 'pie', id: 'rvRango', text: rvRango(per) })]));
  T.appendChild(el('div', { class: 'rvGrande', id: 'rvTotal', text: pesos(a.total.neto) }));
  T.appendChild(el('div', { class: 'pie', id: 'rvCuenta', text: rvCuenta(a.total) }));
  if (a.dif !== null) T.appendChild(rvComp(a.dif, a.comp.neto, per.con, 'rvDif'));
  RN.FORMAS.forEach(f => { if (a.total.cobrado[f] || f === 'Efectivo' || f === 'Tarjeta') T.appendChild(el('div', { class: 'dato2', 'data-forma': f }, [el('span', { text: 'Cobrado con ' + M.verPago(f).toLowerCase() }), el('span', { text: pesos(a.total.cobrado[f]) })])); });
  // cada tienda
  const L = $('rvTiendas'); vaciar(L);
  a.tiendas.forEach((t, i) => {
    const li = el('li', { class: 'tarjeta', 'data-tienda': t.tienda }), barra = el('i');
    barra.style.width = partes[i] + '%';
    li.appendChild(el('div', { class: 'arriba' }, [el('b', { text: t.tienda }), el('span', { class: 'm', text: pesos(t.total.neto) })]));
    li.appendChild(el('div', { class: 'barra' }, [barra]));
    li.appendChild(el('div', { class: 'pie', text: rvCuenta(t.total) }));
    li.appendChild(el('div', { class: 'pie', text: rvFormasTxt(t.total) }));
    if (t.dif !== null) li.appendChild(rvComp(t.dif, t.comp.neto, ''));
    if (t.faltan) li.appendChild(el('div', { class: 'pie falta', text: trayendo ? 'Trayendo sus días…' : (t.faltan === 1 ? 'Falta 1 día: no se pudo traer.' : 'Faltan ' + t.faltan + ' días: no se pudieron traer.') }));
    L.appendChild(li);
  });
  negadas.forEach(t => L.appendChild(el('li', { class: 'tarjeta', 'data-tienda': t }, [el('div', { class: 'arriba' }, [el('b', { text: t }), el('span', { class: 'm', text: '' })]),
    el('div', { class: 'pie falta', text: 'Este aparato no tiene permiso para ver esta tienda.' })])));
  // dia por dia
  const C = $('rvDias'); vaciar(C); ver(C, per.dias.length > 1 && ts.length > 0);
  if (per.dias.length > 1 && ts.length > 0) {
    const cab = el('tr', {}, [el('th', { text: 'Día' })].concat(ts.map(t => el('th', { text: t })), ts.length > 1 ? [el('th', { text: 'Total' })] : []));
    const filas = a.porDia.map(f => el('tr', { 'data-dia': f.dia }, [el('td', { text: fechaBonita(f.dia) })].concat(
      f.porTienda.map(v => el('td', { class: v === null ? 'falta' : '', text: v === null ? (trayendo ? '…' : '?') : v ? rvSinPesos(v) : '–' })),
      ts.length > 1 ? [el('td', { class: 'tot', text: f.faltan === ts.length ? (trayendo ? '…' : '?') : f.total ? rvSinPesos(f.total) : '–' })] : [])));
    C.appendChild(el('div', { class: 'rvCual' }, [el('b', { text: 'Día por día' }), el('span', { class: 'pie', text: 'en pesos' })]));
    C.appendChild(el('div', { class: 'rvTablaCaja' }, [el('table', { class: 'rvTabla' }, [el('thead', {}, [cab]), el('tbody', {}, filas)])]));
  }
  // el pie: de cuando es, lo que falta y como se cuenta
  const P = $('rvPie'); vaciar(P);
  const linea = (t, cls) => P.appendChild(el('div', { class: cls || '', text: t }));
  if (rvDemo()) linea('Datos de ejemplo (tiendas y cifras inventadas): así se verá con las tiendas de verdad, en la página de supervisión.', 'rvDemo');
  if (trayendo) linea('Trayendo… ' + Math.min(D.hechos, D.total) + ' de ' + D.total, 'rvTrae');
  else if (!rvPuedeTraer()) linea(!rvDemo() && !enRed() ? 'Sin red: se ve lo último que se trajo.' : 'Ahora no se le puede preguntar al servidor: se ve lo último que se trajo.', 'falta');
  else if (D.fallos) linea((D.fallos === 1 ? 'No se pudo traer 1 día.' : 'No se pudieron traer ' + D.fallos + ' días.') + ' «Actualizar» los pide otra vez.', 'falta');
  if (!trayendo && D.ultima) linea('Actualizado a las ' + String(N.fechaMx(D.ultima).hora || '').slice(0, 5) + '.');
  if (Object.keys(D.trunc).length) linea('Algún día tiene más de 400 movimientos: su total puede estar incompleto.', 'falta');
  linea('Vendido es el neto, sin lo anulado. Hay datos desde que cada tienda vende por la web; el servidor da este mes y el anterior.');
  $('rvActualizar').disabled = trayendo;
  ver($('rvActualizar').parentElement, !SOLO_VER);      // en la supervision ya esta el «Actualizar» de arriba, que tambien pone al dia el resumen
}
function rvAbrir() { const D = rvD(); if (!D.leido) { D.leido = true; rvLeer(); } rvPedir(false); }
function rvIniciar() { const b = $('rvActualizar'); if (b) b.addEventListener('click', () => rvPedir(true)); }
