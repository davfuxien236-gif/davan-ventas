// sueldos.js - LA PANTALLA «SUELDOS» DE GERENCIA. Claude, 31/12/2026.
// (David, 30/12 22:19 a 22:31) Por semana y por sucursal, la FICHA de cada vendedora: lo que arroja el sistema (horas, vendido, comision,
// total) y, al lado, lo que deja gerencia. TODO se puede cambiar y se puede anadir: extras, descuentos, abonos a deudas, adelantos de fuera
// de la caja y como se le paga (transferencia, efectivo). Gerencia APRUEBA la ficha de cada una cuando toca (sin esperar al domingo) y eso
// es lo que ella ve; si nadie toca nada, ve lo calculado. Aprobada se puede volver a cambiar. Las cuentas estan en sueldos_n.js; aqui solo
// la pantalla y las llamadas. Lo que llega del servidor es DATO: se limpia (SueldosN.limpiaFila) y se pinta como texto.
// Solo entra gerencia (como Inventario). En la pagina de PRUEBAS, si el servidor todavia no sabe de sueldos, se ven DATOS DE EJEMPLO
// inventados (sueldos_demo.js, que no va en los sitios de verdad).
'use strict';
const SN = window.SueldosN;
const SUE_LS = 'davan-sueldos-demo', SUE_COLOR = { calculada: 'gris', definida: 'azul', pagada: 'verde', registrada: 'gris' };
const sueD = () => (S.sue || (S.sue = { semana: SN.lunesDe(hoy()), tienda: '', sem: {}, cargando: false, error: '', enDemo: false, demo: null, ficha: null, desde: '', ultima: '' }));
// (gerencia, y solo gerencia)
// (1/1; David 09:35) DONDE SE OFRECE. En la pagina de PRUEBAS: a quien puede Inventario (con datos de ejemplo si su servidor no sabe). En la
// pagina de INVENTARIO de gerencia: solo si el servidor dijo que el gerente de este aparato ve sueldos de alguna tienda ('sueldosTiendas',
// que sale de la lista de David). En la tienda y en la supervision: nunca.
function sueSePuede() {
  if (SOLO_VER || !invSePuede()) return false;
  if (!PERFIL.servidor) return true;
  return SOLO_INV && Array.isArray(S.meta.sueldosTiendas) && S.meta.sueldosTiendas.length > 0;
}
const sueH = n => String(Math.round((Number(n) || 0) * 100) / 100);
const sueNum = (v, u) => (u === '$' ? pesos(v) : sueH(v) + (u === '%' ? ' %' : ' h'));
const sueVal = (v, u) => (u === '$' && Math.round(v * 100) % 100 ? Number(v).toFixed(2) : sueH(v));      // lo que se pone en una casilla
const sueId = p => p + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
const sueAl = t => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(t || '')); return m ? fechaBonita(m[1]) + ' ' + m[2] : String(t || ''); };
const sueFila = v => { const W = sueD().sem[sueD().semana]; return W ? W.filas.find(f => f.vendedora === v) || null : null; };

// ------------------------------------------------------------------------------------------------------------- el servidor (o la demo)
function sueDemo() {
  const D = sueD();
  if (!D.demo && typeof SueldosDemo !== 'undefined') {
    let g = null; try { g = JSON.parse(localStorage.getItem(SUE_LS) || 'null'); } catch (e) { g = null; }
    D.demo = SueldosDemo.crear({ hoy: hoy(), guardado: g, ahora: () => { const f = N.fechaMx(Date.now()); return f.dia + ' ' + String(f.hora || '').slice(0, 5); }, quien: () => invGerente() || 'Gerencia' });
  }
  return D.demo;
}
async function sueLlamar(op, cuerpo) {
  const D = sueD();
  if (op !== 'sueldos') S.mi = null;      // gerencia cambia algo: lo que la tablet tenia traido de «Mi sueldo» ya no vale
  if (D.enDemo) {
    const r = JSON.parse(JSON.stringify(sueDemo().procesar(op, cuerpo)));
    try { localStorage.setItem(SUE_LS, JSON.stringify(D.demo.estado())); } catch (e) {}      // lo que se juega en la demo se conserva en este aparato (si deja)
    await new Promise(ok => setTimeout(ok, 120));
    return r;
  }
  let r = null;
  try { r = await llamar(op, Object.assign({}, invCuerpoG(), cuerpo), 60000); } catch (e) { return { ok: false, error: 'red', fallo: porQueFallo(e) }; }
  if (r && r.error === 'op' && !PERFIL.servidor && sueDemo()) { D.enDemo = true; return sueLlamar(op, cuerpo); }      // solo en PRUEBAS
  return r || { ok: false, error: 'red' };
}
function sueError(r) {
  const e = r && r.error;
  return e === 'op' ? 'El servidor todavía no sabe de sueldos.' : e === 'red' ? 'No hubo conexión con el servidor' + (r.fallo ? ' (' + r.fallo + ')' : '') + '. No se guardó nada.' :
    e === 'sinGerente' && r.detalle === 'sin Sueldos' ? 'El gerente de este aparato no tiene permiso para ver sueldos: pídeselo a David.' :
    e === 'sinGerente' || e === 'claveG' ? 'Este aparato no entra como gerencia: pídeselo a David.' : e === 'semana' ? 'El servidor no tiene esa semana.' :
    e === 'ocupado' ? 'El servidor está ocupado o todavía no tiene la semana calculada. Prueba otra vez en un momento.' :
    e === 'vendedora' ? 'El servidor no encontró a esa vendedora en esa semana, o no es de las tiendas de este gerente.' :
    e === 'version' ? 'Otra persona de gerencia la cambió mientras tanto: ábrela otra vez. No se guardó nada.' :
    e === 'deuda' ? 'El servidor no aceptó la compra a pagos' + (r.detalle ? ': ' + SN.txt(r.detalle, 120) : '.') :
    e === 'registrada' ? 'Esa semana ya quedó registrada en el CONTROL: no se cambia desde aquí.' : e === 'forma' ? 'El servidor no aceptó la ficha' + (r.detalle ? ': ' + SN.txt(r.detalle, 120) : '.') :
    'El servidor contestó: ' + SN.txt(e || 'nada', 40) + '.';
}
function sueRecibe(s, r) {
  const D = sueD(), dia = /^\d{4}-\d{2}-\d{2}$/;
  D.sem[s] = { estado: r.estado === 'ABIERTA' ? 'ABIERTA' : 'CERRADA', al: SN.txt(r.al, 16), tiendas: (Array.isArray(r.tiendas) ? r.tiendas : []).slice(0, 12).map(t => SN.txt(t, 40)).filter(Boolean),
               sabe: (Array.isArray(r.sabe) ? r.sabe : []).slice(0, 20).map(x => SN.txt(x, 20)), filas: r.filas.slice(0, 300).map(SN.limpiaFila).filter(Boolean) };
  if (dia.test(String(r.desde))) D.desde = String(r.desde);
  if (D.tienda && D.sem[s].tiendas.indexOf(D.tienda) < 0) D.tienda = '';
}
function suePonFila(cruda) {
  const W = sueD().sem[sueD().semana], f = SN.limpiaFila(cruda);
  if (!W || !f) return null;
  const i = W.filas.findIndex(x => x.vendedora === f.vendedora);
  if (i >= 0) W.filas[i] = f; else W.filas.push(f);
  return f;
}
// traer la semana que se mira. fuerza: aunque ya este traida; rehacer: pedir al sistema que la vuelva a calcular ahora
async function sueTraer(fuerza, rehacer) {
  const D = sueD(), s = D.semana;
  if (D.cargando || (!fuerza && D.sem[s])) { pintarSue(); return; }
  D.cargando = true; D.error = ''; pintarSue();
  const sabe = D.sem[s] && D.sem[s].sabe.indexOf('actualizar') >= 0;
  const r = await sueLlamar(rehacer && sabe ? 'sueldosActualizar' : 'sueldos', { semana: s });
  D.cargando = false;
  if (r && r.ok && Array.isArray(r.filas)) sueRecibe(s, r);
  else {
    D.error = sueError(r);
    // (1/1) un 'no' de permiso (ya no es gerencia, o su gerente ya no ve sueldos): lo traido antes no se sigue ensenando
    if (r && ['sinGerente', 'claveG', 'aparato', 'pendiente', 'tienda'].indexOf(r.error) >= 0) { D.sem = {}; D.ficha = null; }
  }
  if (D.ficha && D.semana === s && !D.error) sueFichaAlDia();
  pintarSue();
}
function sueAbrir() {
  const D = sueD();
  if (D.viejo) { D.viejo = false; Object.keys(D.sem).forEach(k => { if (k !== D.semana) delete D.sem[k]; }); sueTraer(true, false); return; }      // la tablet cambio algo (ejemplo): se lee otra vez
  if (!D.ficha) sueTraer(!D.sem[D.semana] || !!D.error, false); else pintarSue();
}
function sueSemana(n) {
  const D = sueD(), s = SN.masDias(D.semana, n * 7);
  if (D.cargando || s > SN.lunesDe(hoy()) || (D.desde && s < D.desde)) return;
  D.semana = s; D.error = ''; sueTraer(false, false);
}
function sueDemoReinicia() {
  hoja('Empezar de nuevo', [el('p', { text: 'Se borran los cambios que hiciste en los datos de ejemplo de este aparato y vuelven a estar como al principio.' }),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cancelar', onclick: cerrarHoja }), el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Empezar de nuevo', onclick: () => {
      const D = sueD(); try { localStorage.removeItem(SUE_LS); } catch (e) {}
      D.demo = null; D.sem = {}; D.ficha = null; D.semana = SN.lunesDe(hoy()); cerrarHoja(); sueTraer(true, false);
    } })])]);
}

// --------------------------------------------------------------------------------------------------------------------- la semana
function pintarSueFranjas() {
  const D = sueD(), caja = $('sueFranjas'); vaciar(caja);
  const franja = (color, t, boton) => caja.appendChild(el('div', { class: 'franja ' + color, role: color === 'roja' ? 'alert' : null }, [el('span', { text: t }), boton || null]));
  if (D.enDemo) franja('azul', 'DATOS DE EJEMPLO (inventados). El servidor de pruebas todavía no sabe de sueldos: lo que cambies aquí se queda solo en este aparato.', el('button', { type: 'button', id: 'sueReinicia', text: 'Empezar de nuevo', onclick: sueDemoReinicia }));
  if (D.error) franja('roja', D.error, el('button', { type: 'button', id: 'sueOtraVez', text: 'Probar otra vez', onclick: () => sueTraer(true, false) }));
}
function sueRenglon(f) {
  const c = SN.cuenta(f), e = SN.estado(f);
  const abajo = [el('span', { class: 'chipE ' + SUE_COLOR[e], text: SN.ESTADOS[e] })];
  if (c.cambio) abajo.push(el('span', { class: 'chipE ambar', text: 'El cálculo cambió' }));
  if (c.deudaSinAbono) abajo.push(el('span', { class: 'chipE ambar', text: 'Deuda sin abono' }));
  if (c.descuadre) abajo.push(el('span', { class: 'chipE roja', text: 'El total no cuadra' }));
  const queda = e === 'pagada' || e === 'registrada' ? '' : c.deMas > 0 ? 'Se llevó de más ' + pesos(c.deMas) : c.falta > 0 ? (c.pagado > 0 || c.adelantos > 0 || c.abonado > 0 ? 'Falta ' : 'Por pagar ') + pesos(c.falta) : 'Pagado completo';
  abajo.push(el('span', { text: (c.v.horas ? sueH(c.v.horas) + ' h · ' : '') + 'vendió ' + pesos(f.calc.vendido) + (queda ? ' · ' + queda : '') }));
  return el('li', {}, [el('button', { type: 'button', 'data-vend': f.vendedora, onclick: () => sueAbrirFicha(f.vendedora) }, [
    el('span', { class: 'quien' }, [el('b', { text: f.vendedora }), el('small', { text: f.tiendas.join(' · ') })]),
    el('span', { class: 'm', text: pesos(c.total) }), el('span', { class: 'abajo' }, abajo)])]);
}
function pintarSue() {
  if (!vistaAbierta('vSue')) return;
  const D = sueD(), W = D.sem[D.semana], w0 = SN.lunesDe(hoy());
  pintarSueFranjas();
  ver($('sueSemana'), !D.ficha); ver($('sueFicha'), !!D.ficha);
  if (D.ficha) return;      // la ficha se pinta al abrirla: no se rehace entera con cada cosa (se perderia lo que se esta escribiendo)
  $('sueRango').textContent = SN.rango(D.semana);
  $('sueCual').textContent = D.semana === w0 ? 'Semana en curso' : D.semana === SN.masDias(w0, -7) ? 'Semana pasada' : W && W.estado === 'CERRADA' ? 'Semana cerrada' : '';
  $('sueAntes').disabled = D.cargando || (!!D.desde && D.semana <= D.desde); $('sueDespues').disabled = D.cargando || D.semana >= w0;
  const ct = $('sueTiendas'); vaciar(ct);
  if (W && W.tiendas.length > 1) [''].concat(W.tiendas).forEach(t => ct.appendChild(el('button', { type: 'button', class: D.tienda === t ? 'sel' : null, 'aria-pressed': D.tienda === t ? 'true' : 'false', text: t || 'Todas', onclick: () => { D.tienda = t; pintarSue(); } })));
  const res = $('sueResumen'), lista = $('sueLista'), pend = $('suePend'); vaciar(res); vaciar(lista); vaciar(pend);
  ver(res, !!W); ver(pend, false); ver($('sueActualizar'), !!W);
  $('sueActualizar').disabled = D.cargando; $('sueActualizar').textContent = D.cargando ? 'Trayendo…' : 'Actualizar';
  if (!W) { $('suePie').textContent = D.cargando ? 'Trayendo la semana…' : ''; return; }
  const filas = W.filas.filter(f => !D.tienda || f.tiendas.indexOf(D.tienda) >= 0), R = SN.resumen(W.filas, D.tienda);
  const dato = (etq, v, fuerte) => el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: etq }), el('span', { text: v })]);
  res.appendChild(dato('Total de la semana' + (D.tienda ? ' · ' + D.tienda : ''), pesos(R.total), true));
  if (R.abonado > 0) res.appendChild(dato('Abonos a deudas', '−' + pesos(R.abonado)));
  if (R.adelantos > 0) res.appendChild(dato('Adelantos ya entregados', '−' + pesos(R.adelantos)));
  if (R.pagado > 0) res.appendChild(dato('Pagado', pesos(R.pagado)));
  res.appendChild(dato('Falta por pagar', pesos(R.falta), true));
  if (R.deMas > 0) res.appendChild(dato('Se llevaron de más', pesos(R.deMas)));
  const cuantas = Object.keys(SN.ESTADOS).filter(k => R.porEstado[k]).map(k => R.porEstado[k] + ' ' + SN.ESTADOS[k].toLowerCase() + (R.porEstado[k] === 1 ? '' : 's'));
  res.appendChild(el('div', { class: 'pie', id: 'sueCuantas', text: cuantas.join(' · ') + (R.cambiadas ? ' · ' + R.cambiadas + ' con el cálculo cambiado' : '') }));
  filas.forEach(f => lista.appendChild(sueRenglon(f)));
  if (!filas.length) lista.appendChild(el('li', { class: 'pie', text: 'Nadie trabajó esta semana' + (D.tienda ? ' en ' + D.tienda : '') + '.' }));
  // (David, 30/12 22:31) 'pedir una confirmacion para que los salarios se confirmen que ya fueron pagados': en una semana ya cerrada, quien falta
  const sc = W.estado === 'CERRADA' ? SN.sinConfirmar(filas) : [];
  if (sc.length) {
    ver(pend, true);
    pend.appendChild(el('h2', { text: 'Falta confirmar el pago (' + sc.length + ')', style: 'margin-top:0' }));
    sc.forEach(x => pend.appendChild(dato(x.vendedora, x.falta > 0 ? 'falta ' + pesos(x.falta) : 'sin confirmar')));
    pend.appendChild(el('div', { class: 'pie', text: 'Se confirma cuando ella marca «Ya me pagaron» en su pantalla o cuando gerencia marca la ficha como pagada.' }));
  }
  $('suePie').textContent = (W.estado === 'ABIERTA' ? 'La semana sigue abierta: lo calculado cambia con cada día. ' : '') + (W.al ? 'Calculado por el sistema: ' + sueAl(W.al) + '.' : '');
}

// ----------------------------------------------------------------------------------------------------------------------- la ficha
function sueAbrirFicha(v) {
  const D = sueD(), f = sueFila(v);
  if (!f) return;
  D.ficha = { vendedora: v, b: SN.borradorDe(f), ui: {}, mal: {}, guardando: false };
  pintarSue(); pintarSueFicha(); window.scrollTo(0, 0);
}
function sueCerrarFicha() {
  const D = sueD(), X = D.ficha, f = X && sueFila(X.vendedora);
  const salir = () => { D.ficha = null; cerrarHoja(); pintarSue(); window.scrollTo(0, 0); };
  if (!X || X.guardando) return;
  if (!f || !SN.seCambia(f) || !SN.tocado(f, X.b)) { salir(); return; }
  hoja('Hay cambios sin guardar', [el('p', { text: 'Cambiaste la ficha de ' + X.vendedora + ' y no la has guardado. Si sales, los cambios se pierden.' }),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', id: 'sueSalirSin', text: 'Salir sin guardar', onclick: salir }), el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Seguir en la ficha', onclick: cerrarHoja })])]);
}
// llego la semana otra vez con la ficha abierta (se actualizo, o se dio de alta una deuda): el borrador se conserva; a una deuda nueva se le pone su abono propuesto
function sueFichaAlDia() {
  const X = sueD().ficha, f = X && sueFila(X.vendedora);
  if (!f) { sueD().ficha = null; return; }
  f.deudas.forEach(d => { if (d.saldo > 0 && !X.b.abonos.some(a => a.deuda === d.id) && !(f.ficha && f.ficha.abonos.some(a => a.deuda === d.id))) X.b.abonos.push({ deuda: d.id, monto: Math.min(d.abono, d.saldo) }); });
  if (!f.ficha && !SN.cambioCalc(X.b.base, f.calc)) X.b.base = f.calc;
  else if (!f.ficha) X.b = SN.tomarNuevo(f, X.b);      // sin ficha guardada no hay nada aprobado que respetar: se parte de lo calculado ahora
  pintarSueFicha();
}
function sueCasilla(X, k, etq, u, fijo, conSigno) {
  const id = 'sf_' + k.replace(/[^A-Za-z0-9_-]/g, '_');
  const inp = el('input', { type: 'text', inputmode: conSigno ? 'text' : 'decimal', autocomplete: 'off', id, disabled: fijo });
  const pista = el('small', { class: 'pista', id: id + '_p' });
  inp.addEventListener('input', () => { X.mal[k] = SN.ponCampo(X.b, k, inp.value.trim() === '' ? null : inp.value.trim()); sueFichaVivo(); });
  inp.addEventListener('blur', () => setTimeout(sueFichaVivo, 0));      // al salir, la casilla ensena lo que vale
  X.ui[k] = { inp, pista, u };
  return el('div', { class: 'sueDato' }, [el('label', { for: id, text: etq }), inp, pista]);
}
// un renglon anadido por gerencia (extra, descuento, adelanto de fuera) o un pago: sus casillas escriben en el borrador
function sueLinea(X, l, lista, fijo, conForma) {
  const quitar = () => { lista.splice(lista.indexOf(l), 1); pintarSueFicha(); };
  const monto = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'monto', placeholder: '$', 'aria-label': 'Importe', value: l.monto === '' || l.monto === undefined ? '' : sueVal(Number(l.monto) || 0, '$'), disabled: fijo });
  monto.addEventListener('input', () => { const n = SN.numero(monto.value); l.monto = isFinite(n) && n > 0 ? SN.r2(n) : ''; monto.classList.toggle('mal', monto.value.trim() !== '' && l.monto === ''); sueFichaVivo(); });
  const texto = el('input', { type: 'text', autocomplete: 'off', maxlength: '80', placeholder: conForma ? 'Nota (opcional)' : '¿De qué es?', 'aria-label': conForma ? 'Nota' : 'Concepto', value: conForma ? (l.nota || '') : (l.concepto || ''), disabled: fijo });
  texto.addEventListener('input', () => { if (conForma) l.nota = texto.value; else l.concepto = texto.value; sueFichaVivo(); });
  return el('div', { class: 'sueLinea', 'data-id': l.id }, [el('span', { class: 'chipE gris', text: conForma ? SN.FORMAS[l.forma] : SN.TIPOS[l.tipo] }), texto, monto,
    fijo ? null : el('button', { type: 'button', class: 'quitar', 'aria-label': 'Quitar', text: '×', onclick: quitar })]);
}
function pintarSueFicha() {
  const D = sueD(), X = D.ficha, caja = $('sueFicha');
  if (!X) return;
  const f = sueFila(X.vendedora);
  vaciar(caja); X.ui = {};
  if (!f) { D.ficha = null; pintarSue(); return; }
  const W = D.sem[D.semana], e = SN.estado(f), b = X.b;
  const sabe = q => !!W && W.sabe.indexOf(q) >= 0, fijo = !SN.seCambia(f) || !sabe('guardar');      // lo que este servidor todavia no hace, no se ofrece
  const titulo = (t, id) => el('h2', { text: t, id: id || null });
  const tot = (etq, id) => el('div', { class: 'total', id }, [el('span', { text: etq }), el('span', { text: '' })]);
  const mas = (txtB, id, alTocar) => (fijo ? null : el('button', { type: 'button', id, text: txtB, onclick: alTocar }));
  caja.appendChild(el('div', { class: 'barra' }, [el('button', { type: 'button', id: 'sueVolver', text: '‹ La semana', onclick: sueCerrarFicha })]));
  caja.appendChild(el('div', { class: 'tarjeta sueCab' }, [
    el('div', { class: 'quien' }, [el('b', { id: 'sueFichaQuien', text: f.vendedora }), el('span', { class: 'chipE ' + SUE_COLOR[e], id: 'sueFichaEstado', text: SN.ESTADOS[e] })]),
    el('div', { class: 'pie', text: f.tiendas.join(' · ') + ' · ' + SN.rango(D.semana) + (W && W.estado === 'ABIERTA' ? ' (semana abierta)' : '') }),
    el('div', { class: 'pie', id: 'sueFichaQuienLa', text: f.registrada ? 'Registrada en el CONTROL el ' + sueAl(f.registrada.el) + ': ya no se cambia desde aquí.' :
      f.ficha ? 'Definida por ' + (f.ficha.por || 'gerencia') + (f.ficha.el ? ' el ' + sueAl(f.ficha.el) : '') + '. Es lo que ella ve.' : 'Nadie la ha cambiado: ella ve lo que calcula el sistema.' }),
    !f.registrada && !sabe('guardar') ? el('div', { class: 'pie', id: 'sueSoloVer', text: 'Este servidor todavía no guarda fichas: aquí solo se ve lo calculado.' }) : null,
    f.pagado ? el('div', { class: 'pie', id: 'sueFichaPagada', text: 'Pagada: lo marcó ' + (f.pagado.por === 'vendedora' ? 'ella' : (f.pagado.quien || 'gerencia')) + (f.pagado.el ? ' el ' + sueAl(f.pagado.el) : '') + (f.pagado.monto ? ' (' + pesos(f.pagado.monto) + ')' : '') + '.' }) : null]));
  caja.appendChild(el('div', { id: 'sueCambio' }));
  // lo que gano
  const g = el('div', { class: 'tarjeta' }, [titulo('Lo que ganó')]);
  const grupo = ks => el('div', { class: 'sueGrupo' }, ks.map(k => sueCasilla(X, k, SN.CAMPO[k].etq + (SN.CAMPO[k].u === '%' ? ' (%)' : ''), SN.CAMPO[k].u, fijo)));
  g.appendChild(grupo(['horas', 'porHora', 'base']));
  g.appendChild(grupo(['comBase', 'comPct', 'comision']));
  // la venta PLUS y el recargo de domingo solo se ensenan si el sistema los manda aparte (el servidor de hoy los da ya dentro de la comision y de la base)
  const conPlus = b.base.plusBase || b.base.comisionPlus || ['plusBase', 'plusPct', 'comisionPlus'].some(k => Object.prototype.hasOwnProperty.call(b.campos, k));
  const conDom = b.base.recargoDom || Object.prototype.hasOwnProperty.call(b.campos, 'recargoDom');
  if (conPlus) g.appendChild(grupo(['plusBase', 'plusPct', 'comisionPlus']));
  if (conDom) g.appendChild(el('div', { class: 'sueGrupo' }, [sueCasilla(X, 'recargoDom', SN.CAMPO.recargoDom.etq, '$', fijo)]));
  const llego = { META: 'alcanzó su meta', COLECTIVA: 'entra por la meta de toda la tienda', INTERMEDIA: 'llegó a la meta intermedia' }[b.base.llego] || (b.base.metaHecha ? 'alcanzó su meta' : 'no llegó a la meta');
  g.appendChild(el('div', { class: 'pie', id: 'sueMeta', text: b.base.meta ? 'Meta de la semana: ' + pesos(b.base.meta) + '. Vendió ' + pesos(b.base.vendido) + ': ' + llego + '.' : 'Vendió ' + pesos(b.base.vendido) + (b.base.llego ? ': ' + llego : '') + '.' }));
  if (b.base.nota) g.appendChild(el('div', { class: 'pie', id: 'sueNotaSis', text: 'Nota del sistema: ' + b.base.nota }));
  caja.appendChild(g);
  // extras y descuentos
  const x = el('div', { class: 'tarjeta' }, [titulo('Extras y descuentos')]);
  b.base.extras.forEach(q => x.appendChild(sueCasilla(X, 'x:' + q.id, q.concepto || 'Extra', '$', fijo, true)));
  b.lineas.filter(l => l.tipo !== 'adelanto').forEach(l => x.appendChild(sueLinea(X, l, b.lineas, fijo, false)));
  if (!b.base.extras.length && !b.lineas.some(l => l.tipo !== 'adelanto')) x.appendChild(el('div', { class: 'pie', text: 'Ninguno.' }));
  x.appendChild(el('div', { class: 'chips', style: 'margin-top:10px' }, [mas('+ Pago extra', 'sueMasExtra', () => { b.lineas.push({ id: sueId('l'), tipo: 'extra', concepto: '', monto: '' }); pintarSueFicha(); sueFoco('extra'); }),
    mas('+ Descuento', 'sueMasDesc', () => { b.lineas.push({ id: sueId('l'), tipo: 'descuento', concepto: '', monto: '' }); pintarSueFicha(); sueFoco('descuento'); })]));
  x.appendChild(tot('Total de la semana', 'sueT_total'));
  caja.appendChild(x);
  // deudas
  const dd = el('div', { class: 'tarjeta' }, [titulo('Deudas (compras a pagos)')]);
  f.deudas.forEach(q => {
    // el abono de esta deuda en el borrador. Si no esta (la deuda se dio de alta despues de aprobar), no se inventa: se crea al escribirlo
    let a = b.abonos.find(y => y.deuda === q.id) || null;
    const inp = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', id: 'sa_' + q.id, value: a ? sueVal(a.monto, '$') : '', placeholder: a ? null : 'Sin definir', disabled: fijo || q.saldo <= 0 });
    const pista = el('small', { class: 'pista', id: 'sa_' + q.id + '_p' });
    inp.addEventListener('input', () => {
      const n = inp.value.trim() === '' ? 0 : SN.numero(inp.value);
      if (!a) { a = { deuda: q.id, monto: 0 }; b.abonos.push(a); }
      a.monto = isFinite(n) && n >= 0 ? SN.r2(n) : 0; inp.classList.toggle('mal', !isFinite(n) || n < 0 || n > q.saldo); sueFichaVivo();
    });
    X.ui['a:' + q.id] = { inp, pista };
    dd.appendChild(el('div', { class: 'sueDato' }, [el('label', { for: 'sa_' + q.id, text: 'Abono de esta semana · ' + q.concepto }), inp, pista]));
  });
  if (!f.deudas.length) dd.appendChild(el('div', { class: 'pie', text: 'No tiene.' }));
  if (!fijo && sabe('deuda')) dd.appendChild(el('div', { class: 'chips', style: 'margin-top:10px' }, [mas('+ Nueva deuda…', 'sueMasDeuda', () => sueNuevaDeuda(f))]));
  dd.appendChild(tot('A pagar', 'sueT_aPagar'));
  caja.appendChild(dd);
  // adelantos
  const ad = el('div', { class: 'tarjeta' }, [titulo('Adelantos de esta semana')]);
  f.caja.adelantos.forEach(m => ad.appendChild(el('div', { class: 'dato2' }, [el('span', { text: ['De la caja', m.dia ? fechaBonita(m.dia) : '', m.tienda].filter(Boolean).join(' · ') }), el('span', { text: pesos(m.monto) })])));
  b.lineas.filter(l => l.tipo === 'adelanto').forEach(l => ad.appendChild(sueLinea(X, l, b.lineas, fijo, false)));
  if (!f.caja.adelantos.length && !b.lineas.some(l => l.tipo === 'adelanto')) ad.appendChild(el('div', { class: 'pie', text: 'Ninguno.' }));
  ad.appendChild(el('div', { class: 'chips', style: 'margin-top:10px' }, [mas('+ Adelanto fuera de la caja', 'sueMasAdel', () => { b.lineas.push({ id: sueId('l'), tipo: 'adelanto', concepto: '', monto: '' }); pintarSueFicha(); sueFoco('adelanto'); })]));
  ad.appendChild(tot('Por pagar', 'sueT_porPagar'));
  caja.appendChild(ad);
  // como se le paga
  const pg = el('div', { class: 'tarjeta' }, [titulo('Cómo se le paga')]);
  f.caja.pagos.forEach(m => pg.appendChild(el('div', { class: 'dato2' }, [el('span', { text: ['Retiro de caja', m.dia ? fechaBonita(m.dia) : '', m.tienda].filter(Boolean).join(' · ') }), el('span', { text: pesos(m.monto) })])));
  b.pagos.forEach(p => pg.appendChild(sueLinea(X, p, b.pagos, fijo, true)));
  if (!f.caja.pagos.length && !b.pagos.length) pg.appendChild(el('div', { class: 'pie', text: 'Todavía no hay pagos. Lo que retire de la caja con «Pago de sueldo» aparece aquí solo.' }));
  pg.appendChild(el('div', { class: 'chips', style: 'margin-top:10px' }, Object.keys(SN.FORMAS).map(k => mas('+ ' + SN.FORMAS[k], 'sueMasPago_' + k, () => {
    // (David, 1/1 01:07: 'al seleccionar metodo de pago debe arrojar el total por default y ya uno corrige si se quiere') el importe ya viene
    // con LO QUE FALTA POR PAGAR en ese momento (con la primera forma, todo; con la segunda, el resto) y queda seleccionado para corregirlo
    const resto = SN.cuenta(f, b).falta;
    b.pagos.push({ id: sueId('p'), forma: k, monto: resto > 0 ? resto : '', nota: '' }); pintarSueFicha(); sueFoco(k, true);
  }))));
  pg.appendChild(tot('Falta', 'sueT_falta'));
  caja.appendChild(pg);
  // nota y dias
  const nota = el('textarea', { id: 'sueNota', rows: '2', maxlength: '300', placeholder: 'Nota de gerencia (opcional)', 'aria-label': 'Nota de gerencia', disabled: fijo }); nota.value = b.nota || '';
  nota.addEventListener('input', () => { b.nota = nota.value; sueFichaVivo(); });
  const dias = el('details', { id: 'sueDias' }, [el('summary', { text: 'Sus días (' + f.dias.length + ')' })].concat(f.dias.map(q => el('div', { class: 'dato2' }, [
    el('span', { text: fechaBonita(q.dia) + ' · ' + q.tienda + (q.entrada ? ' · ' + q.entrada + ' a ' + (q.salida || '¿?') : '') + (q.horas ? ' · ' + sueH(q.horas) + ' h' : '') }), el('span', { text: pesos(q.vendido) + ' (' + q.tickets + ')' })]))));
  caja.appendChild(el('div', { class: 'tarjeta' }, [titulo('Nota'), nota, f.dias.length ? dias : null]));
  // lo que se puede hacer
  caja.appendChild(el('div', { id: 'sueFichaAviso' }));
  caja.appendChild(el('div', { class: 'acciones sueAcc' }, [el('button', { type: 'button', id: 'sueVista', text: 'Así lo ve ella', onclick: () => sueVistaElla(f) }),
    fijo ? null : el('button', { type: 'button', class: 'primario', id: 'sueGuardar', text: 'Guardar y aprobar', onclick: () => sueGuardar() })]));
  if (!fijo) caja.appendChild(el('div', { class: 'acciones sueAcc' }, [
    f.ficha && sabe('quitar') ? el('button', { type: 'button', id: 'sueQuitar', class: 'peligro', text: 'Volver a lo calculado', onclick: () => sueQuitar(f) }) : null,
    sabe('pagada') ? el('button', { type: 'button', id: 'suePagada', text: f.pagado ? 'Quitar la marca de pagada' : 'Marcar como pagada', onclick: () => suePagada(f) }) : null]));
  sueFichaVivo();
}
// el cursor, al renglon recien anadido: a su texto o (alImporte) a su importe, que queda seleccionado para escribir encima
function sueFoco(que, alImporte) {
  const l = $('sueFicha').querySelectorAll('.sueLinea');
  for (let i = l.length - 1; i >= 0; i--) {
    const c = l[i].querySelector('.chipE');
    if (c && (c.textContent === SN.TIPOS[que] || c.textContent === SN.FORMAS[que])) { const t = l[i].querySelector(alImporte ? 'input.monto' : 'input'); if (t) { t.focus(); if (alImporte && t.select) t.select(); } return; }
  }
}
function sueFichaAviso(t) { const a = $('sueFichaAviso'); if (!a) return; vaciar(a); if (t) { a.appendChild(el('div', { class: 'franja roja', role: 'alert' }, [el('span', { text: t })])); a.scrollIntoView({ block: 'nearest' }); } }
// lo que cambia mientras se escribe: los importes que salen de otros, los avisos de cada casilla, los totales y los botones. Las casillas no se rehacen.
function sueFichaVivo() {
  const D = sueD(), X = D.ficha, f = X && sueFila(X.vendedora);
  if (!X || !f || !$('sueT_total')) return;
  const c = SN.cuenta(f, X.b), W = D.sem[D.semana], fijo = !SN.seCambia(f) || !W || W.sabe.indexOf('guardar') < 0;
  Object.keys(X.ui).forEach(k => {
    const ui = X.ui[k]; vaciar(ui.pista);
    if (k.slice(0, 2) === 'a:') {
      const a = c.abonos.find(y => y.deuda === k.slice(2));
      if (a) ui.pista.textContent = a.saldoAntes <= 0 ? 'Ya está pagada.' : 'Debe ' + pesos(a.saldoAntes) + ' · propuesto ' + pesos(a.propuesto) + ' · le quedarían ' + pesos(a.saldoDespues) + (ui.inp.classList.contains('mal') ? ' · el abono no puede pasar de lo que debe' : '');
      return;
    }
    const esX = k.slice(0, 2) === 'x:', q = esX ? c.extrasSis.find(y => y.id === k.slice(2)) : null;
    const val = esX ? q.monto : c.v[k], sis = esX ? q.sis : c.sis[k], de = esX ? (q.cambiado ? 'gerencia' : 'sistema') : c.de[k];
    ui.inp.classList.toggle('mal', !!X.mal[k]); ui.inp.classList.toggle('cambiado', de !== 'sistema');
    if (document.activeElement !== ui.inp && !X.mal[k]) ui.inp.value = sueVal(val, ui.u);
    if (X.mal[k]) ui.pista.textContent = X.mal[k];
    else if (de === 'gerencia') {
      ui.pista.appendChild(document.createTextNode('Cambiado. El sistema dice ' + sueNum(sis, ui.u) + '. '));
      if (!fijo) ui.pista.appendChild(el('button', { type: 'button', class: 'enlace', 'data-quita': k, text: 'Quitar el cambio', onclick: () => { SN.ponCampo(X.b, k, null); X.mal[k] = ''; sueFichaVivo(); } }));
    } else if (de === 'recalculado') ui.pista.textContent = 'Recalculado con lo que cambiaste. El sistema decía ' + sueNum(sis, ui.u) + '.';
    else if (k === 'comision' && X.b.base.comTope) ui.pista.textContent = 'Con tope por jornada.';
  });
  const pon = (id, etq, v) => { const e = $(id); e.firstChild.textContent = etq; e.lastChild.textContent = v; };
  pon('sueT_total', 'Total de la semana', pesos(c.total));
  pon('sueT_aPagar', c.abonado > 0 ? 'A pagar (ya sin ' + pesos(c.abonado) + ' de abono)' : 'A pagar', pesos(c.aPagar));
  pon('sueT_porPagar', c.adelantos > 0 ? 'Por pagar (ya sin ' + pesos(c.adelantos) + ' de adelantos)' : 'Por pagar', pesos(c.porPagar));
  pon('sueT_falta', c.deMas > 0 ? 'Se llevó de más' : c.pagado > 0 ? 'Falta (pagado ' + pesos(c.pagado) + ')' : 'Falta', pesos(c.deMas > 0 ? c.deMas : c.falta));
  $('sueT_falta').classList.toggle('demas', c.deMas > 0);
  // lo calculado cambio desde que se aprobo
  const av = $('sueCambio'); vaciar(av);
  if (c.cambio) {
    av.appendChild(el('div', { class: 'franja ambar', id: 'sueCambioFranja' }, [
      el('span', { text: 'Desde que se aprobó, el sistema calcula otra cosa: ' + c.cambio.map(q => q.etq + ' ' + sueNum(q.antes, q.u) + ' → ' + sueNum(q.ahora, q.u)).join(' · ') + '. Mientras no la apruebes otra vez, ella ve lo aprobado.' }),
      fijo ? null : el('button', { type: 'button', id: 'sueTomar', text: 'Tomar lo nuevo', onclick: () => { X.b = SN.tomarNuevo(f, X.b); pintarSueFicha(); } })]));
  }
  // el total que manda el sistema no es la suma de sus partes: se dice (la ficha cuenta con las partes)
  if (c.descuadre) av.appendChild(el('div', { class: 'franja roja', id: 'sueDescuadre', role: 'alert' }, [el('span', { text: 'El total que calcula el sistema (' + pesos(c.sisTotal) + ') no es la suma de sus partes (' + pesos(SN.r2(c.sisTotal - c.descuadre)) + '). La ficha cuenta con las partes. Avisa a David.' })]));
  const g = $('sueGuardar');
  if (g) {
    const toc = SN.tocado(f, X.b);
    g.disabled = X.guardando || (!!f.ficha && !toc); g.textContent = X.guardando ? 'Guardando…' : !f.ficha && !toc ? 'Aprobar como está' : 'Guardar y aprobar';
    if ($('suePagada')) $('suePagada').disabled = X.guardando || toc;
    if ($('sueQuitar')) $('sueQuitar').disabled = X.guardando;
  }
}
async function sueGuardar(encima) {
  const D = sueD(), X = D.ficha, f = X && sueFila(X.vendedora);
  if (!X || !f || X.guardando) return;
  const mal = Object.keys(X.mal).map(k => X.mal[k]).filter(Boolean), r = SN.revisa(f, X.b);
  if (mal.length || r.faltan.length) { sueFichaAviso(mal.concat(r.faltan).join(' ')); return; }
  X.guardando = true; sueFichaAviso(''); sueFichaVivo();
  const resp = await sueLlamar('sueldosGuardar', { semana: D.semana, vendedora: f.vendedora, version: f.ficha ? f.ficha.version : 0, ficha: r.b });
  X.guardando = false;
  if (resp && resp.ok && resp.fila) { suePonFila(resp.fila); D.ficha = null; pintarSue(); window.scrollTo(0, 0); aviso('Ficha de ' + f.vendedora + ' aprobada: es lo que ella ve.', 5000); return; }
  if (resp && resp.error === 'version' && resp.fila && !encima) {
    const suya = suePonFila(resp.fila);
    hoja('Otra persona la guardó', [el('p', { text: 'Mientras tenías abierta la ficha de ' + f.vendedora + ', ' + ((suya && suya.ficha && suya.ficha.por) || 'otra persona de gerencia') + ' la guardó. Nada se pisó.' }),
      el('div', { class: 'acciones' }, [el('button', { type: 'button', id: 'sueVerSuya', text: 'Ver la suya (pierdo lo mío)', onclick: () => { cerrarHoja(); sueAbrirFicha(f.vendedora); } }),
        el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Guardar lo mío encima', onclick: () => { cerrarHoja(); sueGuardar(true); } })])]);
    sueFichaVivo(); return;
  }
  sueFichaAviso(sueError(resp)); sueFichaVivo();
}
function sueQuitar(f) {
  hoja('Volver a lo calculado', [el('p', { text: 'Se quita lo que gerencia definió en la ficha de ' + f.vendedora + ' (cambios, añadidos, abonos y pagos capturados) y ella vuelve a ver lo que calcula el sistema.' }),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cancelar', onclick: cerrarHoja }), el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Volver a lo calculado', onclick: async () => {
      const D = sueD(); cerrarHoja();
      const r = await sueLlamar('sueldosQuitar', { semana: D.semana, vendedora: f.vendedora, version: f.ficha ? f.ficha.version : 0 });
      if (r && r.fila) suePonFila(r.fila);
      if (r && r.ok) { aviso('La ficha de ' + f.vendedora + ' vuelve a lo calculado.', 5000); sueAbrirFicha(f.vendedora); }
      else { if (r && r.error === 'version') sueAbrirFicha(f.vendedora); sueFichaAviso(r && r.error === 'version' ? 'Otra persona de gerencia la guardó mientras tanto: aquí está la suya. No se quitó nada.' : sueError(r)); }
    } })])]);
}
async function suePagada(f) {
  const D = sueD(), X = D.ficha; if (!X || X.guardando) return;
  X.guardando = true; sueFichaVivo();
  const r = await sueLlamar('sueldosPagada', { semana: D.semana, vendedora: f.vendedora, pagada: !f.pagado, monto: Math.max(0, SN.cuenta(f).porPagar) });      // (1/1) si ya se llevo de mas, el resto es negativo: se marca con cero
  X.guardando = false;
  if (r && r.fila) suePonFila(r.fila);
  if (r && r.ok) { aviso(f.pagado ? 'Se quitó la marca de pagada.' : 'Ficha de ' + f.vendedora + ' marcada como pagada.', 5000); sueAbrirFicha(f.vendedora); }
  else { sueFichaAviso(sueError(r)); sueFichaVivo(); }
}
// LO QUE VE ELLA DE SU SEMANA, renglon por renglon (v: lo que da SueldosN.loQueVe). Lo usan la vista previa de gerencia y la tarjeta de la tablet.
function sueRenglonesElla(v, idDe) {
  const dato = (etq, m, fuerte) => el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: etq }), el('span', { text: m })]);
  const n = [el('p', { class: 'pie', id: idDe, text: v.origen === 'gerencia' ? 'Definido por gerencia.' : 'Calculado por el sistema (gerencia todavía no lo define).' })];
  v.renglones.forEach(q => n.push(dato(q.etq, (q.monto < 0 ? '−' : '') + pesos(Math.abs(q.monto)))));
  n.push(dato('Tu semana', pesos(v.total), true));
  v.abonos.forEach(a => n.push(dato('Abono a ' + a.concepto + ' (te quedan ' + pesos(a.queda) + ')', '−' + pesos(a.monto))));
  if (v.deudaSinAbono) n.push(el('p', { class: 'pie', text: 'Tienes una compra a pagos: el abono de esta semana lo define gerencia.' }));
  if (v.adelantos > 0) n.push(dato('Adelantos que ya tomaste', '−' + pesos(v.adelantos)));
  if (v.abonos.length || v.adelantos > 0) n.push(dato('Te toca recibir', pesos(v.porPagar), true));
  v.pagos.forEach(p => n.push(dato(p.forma === 'caja' ? 'Retiraste de la caja' : 'Te pagaron · ' + SN.FORMAS[p.forma].toLowerCase(), pesos(p.monto))));
  if (v.pagos.length) n.push(dato(v.deMas > 0 ? 'Te llevaste de más' : 'Falta', pesos(v.deMas > 0 ? v.deMas : v.falta), true));
  return n;
}
// (David, 30/12 22:26: 'esta definicion de su salario ... lo tienen que ver las chicas en su hoja de ventas') como queda para ella, con lo que hay en la ficha ahora
function sueVistaElla(f) {
  const X = sueD().ficha, r = SN.revisa(f, X.b);
  const conBorrador = SN.seCambia(f) && (SN.tocado(f, X.b) || !!f.ficha);
  const v = SN.loQueVe(conBorrador ? Object.assign({}, f, { ficha: Object.assign({ version: 0, por: '', el: '' }, r.b) }) : f);
  const n = sueRenglonesElla(v, 'sueVistaDe');
  n.push(el('div', { class: 'acciones' }, [el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Cerrar', onclick: cerrarHoja })]));
  hoja('Así lo ve ' + f.vendedora, [el('div', { id: 'sueVistaCaja' }, n)]);
}
function sueNuevaDeuda(f) {
  const con = el('input', { type: 'text', id: 'sdCon', maxlength: '80', autocomplete: 'off', placeholder: 'Vestido, bolsa…' }), tot = el('input', { type: 'text', id: 'sdTot', inputmode: 'decimal', autocomplete: 'off' }), ab = el('input', { type: 'text', id: 'sdAb', inputmode: 'decimal', autocomplete: 'off' });
  hoja('Nueva deuda de ' + f.vendedora, [campo('¿Qué compró?', con), el('div', { class: 'dos' }, [campo('Total que debe', tot), campo('Abono por semana', ab)]),
    el('p', { class: 'pie', text: 'Cada semana la ficha trae el abono propuesto: se puede dejar, cambiar o saltar. Lo que debe baja solo con lo que se aprueba.' }),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cancelar', onclick: cerrarHoja }), el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Dar de alta', onclick: async () => {
      const c = SN.txt(con.value, 80), t = SN.numero(tot.value), a = SN.numero(ab.value);
      if (!c) { enHoja('Falta decir qué compró.'); return; }
      if (!(t > 0)) { enHoja('Falta el total que debe.'); return; }
      if (!(a >= 0) || a > t) { enHoja('El abono por semana va de cero al total.'); return; }
      const r = await sueLlamar('sueldosDeuda', { vendedora: f.vendedora, deuda: { concepto: c, total: SN.r2(t), abono: SN.r2(a) } });
      if (!r || !r.ok) { enHoja(sueError(r)); return; }
      cerrarHoja(); aviso('Deuda dada de alta.', 4000); sueTraer(true, false);
    } })])]);
}
// ------------------------------------------------------------------------------------ LO QUE VE LA VENDEDORA EN LA TABLET («Mi sueldo»)
// (David, 30/12 22:26 y 22:31) En Metas, la vendedora elegida ve su sueldo de la SEMANA PASADA: lo que definio gerencia o, si nadie lo toco,
// lo calculado. Y puede decir «Ya me pagaron»: se le pregunta al marcar su entrada (cada dia, hasta que lo diga), al anotar su propio
// «Pago de sueldo» y con el boton de Metas. Vale como aviso, no como firma (en la tablet cualquiera elige a cualquiera).
// Lo trae la operacion 'miSueldo' (la FILA de sueldos de esa vendedora); 'miSueldoPagado' pone la marca. Un servidor que no las conoce
// contesta 'op': no se le pregunta mas en esta sesion y Metas sigue como antes. No se guarda en el aparato: vive en la memoria de la pagina.
const MI_CADA_MS = 10 * 60000;
// (1/1 23:53) EL INTERRUPTOR de esta parte en las tablets de las tiendas DE VERDAD: APAGADO. David dijo 'Si' a subir la pantalla de venta
// «con 'Tu sueldo de la semana pasada' apagado en las tablets». Apagado no se le pregunta nada al servidor, Metas queda como antes y la
// entrada no pregunta. En la pagina de PRUEBAS (sin servidor fijo) sigue encendida. Se enciende en otra subida, con su si.
const MI_EN_TIENDAS = false;
const miEncendido = () => !PERFIL.servidor || MI_EN_TIENDAS;
// CON LOS DATOS DE EJEMPLO (pagina de PRUEBAS) la pregunta sola -al marcar la entrada o al anotar su pago- esta APAGADA hasta que se
// enciende en ese aparato (boton en la tarjeta de Metas): asi no estorba a quien esta probando otra cosa. Con un servidor de verdad, siempre.
const MI_LS = 'davan-misueldo-pregunta-ejemplo';
const miDemoPregunta = () => { try { return localStorage.getItem(MI_LS) === '1'; } catch (e) { return false; } };
async function miLlamar(op, cuerpo) {
  if (S.miDemo) {
    const D = sueD(), r = JSON.parse(JSON.stringify(sueDemo().procesar(op, Object.assign({ tienda: S.cfg.tienda }, cuerpo))));
    try { localStorage.setItem(SUE_LS, JSON.stringify(D.demo.estado())); } catch (e) {}
    D.viejo = true;      // lo que cambia aqui lo ve Sueldos (gerencia) al abrirse otra vez
    await new Promise(ok => setTimeout(ok, 120));
    r.demo = true; return r;
  }
  let r = null;
  try { r = await llamar(op, cuerpo, 8000); } catch (e) { return { ok: false, error: 'red' }; }
  if (r && r.error === 'op' && !PERFIL.servidor && sueDemo()) { S.miDemo = true; return miLlamar(op, cuerpo); }      // solo en PRUEBAS: datos de ejemplo
  return r || { ok: false, error: 'red' };
}
function miRecibe(v, s, r) {
  const f = r.fila ? SN.limpiaFila(r.fila) : null;
  if (f && N.nombreLlano(f.vendedora) !== N.nombreLlano(v)) return;      // no es la que se pidio: no se usa
  S.mi = { vendedora: v, semana: s, fila: f, sabe: (Array.isArray(r.sabe) ? r.sabe : []).slice(0, 10).map(x => SN.txt(x, 20)), demo: r.demo === true, ms: Date.now() };
}
// la de la vendedora elegida, de la semana pasada. Con lo traido hace menos de 10 minutos no se pide otra vez (fuerza: si).
async function miSueldoTraer(fuerza) {
  if (!miEncendido() || SOLO_VER || SOLO_INV || !S.vendedora || !S.cfg || S.miNo || !enRed()) return null;
  const v = S.vendedora.nombre, s = lunesAnt(), de = m => !!m && m.vendedora === v && m.semana === s;
  if ((!fuerza && de(S.mi) && Date.now() - S.mi.ms < MI_CADA_MS) || S.miTrayendo) return de(S.mi) ? S.mi : null;
  S.miTrayendo = true;
  let r = null;
  try { r = await miLlamar('miSueldo', { vendedora: v, semana: s }); } finally { S.miTrayendo = false; }
  if (r && r.ok) miRecibe(v, s, r);
  else if (r && r.error === 'op') S.miNo = true;      // este servidor todavia no sabe: no se le pregunta mas
  if (vistaAbierta('vMetas')) pintarMetas();
  return de(S.mi) ? S.mi : null;
}
// lo que hay para ensenar en Metas: '' (nada: Metas como antes), 'demo' (datos de ejemplo: ademas de lo de antes) o 'servidor' (en lugar de lo de antes)
function miSueldoHay() {
  const v = S.vendedora, m = S.mi;
  return !miEncendido() || SOLO_VER || SOLO_INV || !v || !m || m.vendedora !== v.nombre || m.semana !== lunesAnt() ? '' : m.demo ? 'demo' : 'servidor';
}
const miPuedeDecir = m => !!m.fila && !m.fila.pagado && !m.fila.registrada && m.sabe.indexOf('pagado') >= 0 && SN.cuenta(m.fila).porPagar > 0;
function miSueldoPinta(c) {
  const m = S.mi;
  if (!miSueldoHay()) return;
  const hs = [el('div', { class: 'pie', id: 'miSueldoTit', text: 'Tu sueldo de la semana pasada (' + SN.rango(m.semana) + ')' + (m.demo ? ' · EJEMPLO: datos inventados' : '') })];
  if (!m.fila) hs.push(el('div', { class: 'pie', id: 'miSueldoNada', text: 'No hay sueldo tuyo en esa semana.' }));
  else {
    sueRenglonesElla(SN.loQueVe(m.fila), 'miSueldoDe').forEach(e => hs.push(e));
    const p = m.fila.pagado;
    if (p) hs.push(el('div', { class: 'pie', id: 'miSueldoPagado', text: 'Pagado: lo ' + (p.por === 'vendedora' ? 'dijiste tú' : 'marcó gerencia') + (p.el ? ' el ' + sueAl(p.el) : '') + (p.monto ? ' (' + pesos(p.monto) + ')' : '') + '.' }));
    else if (miPuedeDecir(m)) hs.push(el('div', { class: 'acciones' }, [el('button', { type: 'button', id: 'miYaPagaron', text: 'Ya me pagaron…', onclick: () => miSueldoPregunta('boton') })]));
  }
  if (m.demo) {
    const on = miDemoPregunta();
    hs.push(el('div', { class: 'pie', id: 'miDemoPreg', style: 'margin-top:10px' }, [
      'En el ejemplo, la pregunta «¿Ya te pagaron?» al marcar la entrada o al anotar tu pago de sueldo está ' + (on ? 'ENCENDIDA' : 'apagada') + ' en este aparato. ',
      el('button', { type: 'button', class: 'enlace', id: on ? 'miDemoApaga' : 'miDemoEnciende', text: on ? 'Apagarla' : 'Encenderla', onclick: () => { try { if (on) localStorage.removeItem(MI_LS); else localStorage.setItem(MI_LS, '1'); } catch (e) {} pintarMetas(); } })]));
  }
  c.appendChild(el('div', { class: 'porvend semana', id: 'miSueldo' }, hs));
}
// «¿Ya te pagaron?» porque: 'entrada' (acaba de marcar su entrada), 'pago' (acaba de anotar su pago de sueldo) o 'boton' (lo pide ella en Metas)
async function miSueldoPregunta(porque) {
  if (porque !== 'boton' && S.miDemo && !miDemoPregunta()) return;      // con los datos de ejemplo, la pregunta sola esta apagada hasta encenderla
  const m = await miSueldoTraer(porque !== 'boton');
  if (!m || !miPuedeDecir(m) || !S.vendedora || S.vendedora.nombre !== m.vendedora) return;
  if (porque !== 'boton' && m.demo && !miDemoPregunta()) return;
  if (!$('velo').classList.contains('oculto')) return;      // hay otra hoja delante (esta vendiendo): no se le quita; se le preguntara otra vez
  const x = SN.loQueVe(m.fila), dato = (etq, t, fuerte) => el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: etq }), el('span', { text: t })]);
  const n = [el('p', { class: 'pie', id: 'miPregDe', text: (m.demo ? 'EJEMPLO (datos inventados). ' : '') + m.vendedora + ', tu semana ' + SN.rango(m.semana) + (x.origen === 'gerencia' ? ', definida por gerencia:' : ', como la calcula el sistema:') }), dato('Tu semana', pesos(x.total))];
  x.abonos.forEach(a => n.push(dato('Abono a ' + a.concepto, '−' + pesos(a.monto))));
  if (x.adelantos > 0) n.push(dato('Adelantos que ya tomaste', '−' + pesos(x.adelantos)));
  n.push(dato('Te tocaba recibir', pesos(x.porPagar), true));
  n.push(el('p', { class: 'pie', text: porque === 'pago' ? 'Acabas de anotar tu pago de sueldo. ¿Con eso ya te pagaron completa esa semana (en efectivo, por transferencia o las dos)?' : '¿Ya te la pagaron completa (en efectivo, por transferencia o las dos)?' }));
  n.push(el('div', { class: 'acciones' }, [el('button', { type: 'button', id: 'miTodaviaNo', text: 'Todavía no', onclick: cerrarHoja }),
    alTocar(el('button', { type: 'button', class: 'primario', id: 'hojaHacer', text: 'Ya me pagaron' }), async () => {
      const r = await miLlamar('miSueldoPagado', { vendedora: m.vendedora, semana: m.semana, monto: Math.max(0, x.porPagar) });
      if (!r || !r.ok) { enHoja(r && r.error === 'red' ? 'No hubo conexión: no se anotó. Inténtalo otra vez.' : 'El servidor no lo anotó (' + SN.txt(r && r.error, 30) + ').'); return; }
      miRecibe(m.vendedora, m.semana, Object.assign({ sabe: m.sabe }, r));
      cerrarHoja(); aviso('Anotado: ya te pagaron la semana pasada.', 5000);
      if (vistaAbierta('vMetas')) pintarMetas();
    })]));
  hoja('¿Ya te pagaron?', n);
}
// despues de guardar algo en la tablet: si fue SU entrada o SU pago de sueldo, se le pregunta
function miSueldoTras(r) {
  if (!miEncendido() || SOLO_VER || SOLO_INV || !S.vendedora || S.miNo || !r || !Array.isArray(r.filas)) return;
  const yo = N.nombreLlano(String(S.vendedora.nombre));
  const entrada = r.filas.some(f => f.clase === 'TURNO' && f.tipo === 'ENTRADA');
  const pago = r.filas.some(f => { if (f.clase !== 'EFECTIVO' || f.tipo !== 'Salida') return false; const c = N.claseSalida(f.notas); return c.que === 'Pago de sueldo' && N.nombreLlano(String(c.quien)) === yo; });
  if (entrada || pago) setTimeout(() => { miSueldoPregunta(pago ? 'pago' : 'entrada').catch(() => {}); }, 600);
}
function sueIniciar() {
  $('sueAntes').addEventListener('click', () => sueSemana(-1));
  $('sueDespues').addEventListener('click', () => sueSemana(1));
  $('sueActualizar').addEventListener('click', () => sueTraer(true, true));
}
window.__sue = () => { const D = sueD(), W = D.sem[D.semana]; return { semana: D.semana, tienda: D.tienda, enDemo: D.enDemo, cargando: D.cargando, error: D.error, ficha: D.ficha ? { vendedora: D.ficha.vendedora, b: JSON.parse(JSON.stringify(D.ficha.b)) } : null,
  filas: W ? W.filas.map(f => ({ vendedora: f.vendedora, estado: SN.estado(f), total: SN.cuenta(f).total, falta: SN.cuenta(f).falta, version: f.ficha ? f.ficha.version : 0 })) : null }; };
window.__sueDemo = () => sueDemo();
