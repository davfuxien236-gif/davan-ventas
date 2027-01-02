// hojas.js - las hojas de la pantalla: cobrar, lo de MAS (apartado, abono, entrega, cambio, devolucion, mover, retiro, sin
// codigo, efectivo), ver y anular un ticket, y las del dia (W3): mi turno, abrir y cerrar la caja y la copia de lo guardado. Cada una arma lo que la vendedora puso y se lo da al nucleo: el nucleo dice
// que falta o devuelve las filas; aqui se guardan (todas o ninguna) y se avisa.
'use strict';

// ----------------------------------------------------------------------------------------------- piezas de una hoja
function hoja(titulo, nodos) {
  const h = $('hoja'); vaciar(h);
  // (W4.5; David 12/12) toda hoja se cierra tambien con su X, arriba a la derecha: hace lo mismo que tocar fuera (no cierra mientras guarda)
  h.appendChild(el('button', { type: 'button', id: 'hojaX', class: 'hojaX', 'aria-label': 'Cerrar', text: '×', onclick: () => { if (!S.guardando) cerrarHoja(); } }));
  h.appendChild(el('h1', { text: titulo }));
  nodos.forEach(n => { if (n) h.appendChild(n); });
  h.appendChild(el('div', { id: 'hojaAviso' }));
  ver($('velo'), true); $('velo').scrollTop = 0;
}
function cerrarHoja() { cerrarCamara(); ver($('velo'), false); vaciar($('hoja')); aplicarVersionNueva(); }
function enHoja(t) {
  const a = $('hojaAviso'); if (!a) return;
  vaciar(a);
  if (t) { a.appendChild(el('div', { class: 'franja roja', role: 'alert' }, [el('span', { text: t })])); a.scrollIntoView({ block: 'nearest' }); }
}
// un aviso de la hoja con sus botones (lo que se puede hacer ahi mismo)
function enHojaCon(t, botones) {
  const a = $('hojaAviso'); if (!a) return;
  vaciar(a);
  a.appendChild(el('div', { class: 'franja roja', role: 'alert', id: 'hojaGuarda' }, [el('span', { text: t })].concat(botones || [])));
  a.scrollIntoView({ block: 'nearest' });
}
function campo(etq, control) { return el('div', {}, [el('label', { text: etq }), control]); }
function chips(opciones, alElegir, actual, seVe) {      // (W4.5) seVe: como se ensena cada opcion (lo que vale no cambia)
  const caja = el('div', { class: 'chips' });
  opciones.forEach(o => {
    const b = el('button', { type: 'button', text: seVe ? seVe(o) : o, 'data-o': o, class: o === actual ? 'sel' : '' });
    b.addEventListener('click', () => { caja.querySelectorAll('button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); alElegir(o); });
    caja.appendChild(b);
  });
  return caja;
}
function selector(opciones, vacio, actual, seVe) {
  const s = el('select');
  s.appendChild(el('option', { value: '', text: vacio }));
  opciones.forEach(o => { const op = el('option', { value: o, text: seVe ? seVe(o) : o }); if (o === actual) op.selected = true; s.appendChild(op); });
  return s;
}
function importe(ph, valor) {
  const i = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: ph || '' });
  if (valor !== undefined && valor !== null && valor !== '') i.value = String(valor);
  return i;
}
function textoLibre(ph) { return el('input', { type: 'text', autocomplete: 'off', placeholder: ph || '' }); }
// un boton que guarda: no se puede tocar dos veces mientras guarda
function alTocar(b, fn) {
  b.addEventListener('click', async () => {
    if (S.guardando) return;
    S.guardando = true; b.disabled = true;
    try { await fn(); } finally { S.guardando = false; b.disabled = false; }
  });
  return b;
}
// los botones de una hoja: Cancelar y el de hacer
function acciones(txt, fn) {
  const b = alTocar(el('button', { type: 'button', class: 'primario', text: txt, id: 'hojaHacer' }), fn);
  return el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cancelar', onclick: () => { if (!S.guardando) cerrarHoja(); } }), b]);
}
// Una operacion de una hoja: 'armar' recibe el contexto (quien, donde, cuando) y devuelve lo del nucleo. Si falta algo,
// se dice en la hoja. El instante (y con el el id) se fija en el primer intento bueno: repetir el toque no duplica.
// (W3.6) LA GUARDA DEL DIA: lo que se vende, se aparta, se cambia o mueve dinero pide estar en turno y mira la caja de hoy.
// Fuera de turno o en pausa NO se guarda: el aviso trae el boton que lo arregla con un toque. Con la caja sin abrir o ya
// cerrada se avisa y hace falta un SEGUNDO toque (puede haberla abierto la otra tablet sin que esta lo sepa, o llegar una
// clienta despues del cierre). El turno y la caja mismos van sin guarda (opc.libre).
function guardaDia() {
  if (window.__sinGuarda || !S.vendedora || sinTurno()) return { que: '', texto: '' };      // (24/12) en una tienda sin turno no se pide entrada ni caja      // __sinGuarda: solo las simulaciones de la venta, que no abren el dia
  return N.puedeOperar(turnoDe(S.vendedora.nombre), cajaHoy(), hoy());
}
async function marcarPasoAqui(paso) {      // desde el aviso de una hoja: marca la entrada o el regreso sin cerrar la hoja
  const nombre = S.vendedora.nombre, ctx = ctxAhora(), r = N.turno(ctx, paso, turnoDe(nombre));
  if (!r.ok) { enHoja(r.texto); return; }
  if (!(await guardar(r, ctx))) { enHoja('No se guardó. Inténtalo otra vez.'); return; }
  enHoja(''); aviso(PASO_HECHO[paso] + ': ' + r.filas[0].hora.slice(0, 5) + '. Ya puedes seguir.', 3500);
  pintarCabecera(); pintarFranjas(); pintarHoy(); mandar();
}
function operacion(opc) {
  let ctxFijo = null, avisado = '';
  return async function (armar, textoOk, antesDePintar) {
    if (SOLO_VER) { enHoja('Esta pantalla es solo para ver: aquí no se registra nada.'); return false; }      // (SUP)
    if (!S.vendedora) { enHoja('Falta saber quién vende: elige tu nombre arriba.'); return false; }
    const ctx = ctxFijo || ctxAhora(), r = armar(ctx);
    if (!r.ok) { enHoja(r.texto); return false; }
    if (!(opc && opc.libre)) {
      const g = guardaDia();
      if (g.que === 'turno' || g.que === 'pausa') {
        const paso = g.que === 'turno' ? 'ENTRADA' : 'REGRESO';
        enHojaCon(g.texto, [alTocar(el('button', { type: 'button', id: 'guardaPaso', text: PASO_TXT[paso] }), () => marcarPasoAqui(paso))]);
        return false;
      }
      if ((g.que === 'caja' || g.que === 'cerrada') && avisado !== g.que) {
        avisado = g.que;
        enHojaCon(g.texto + (g.que === 'caja' ? ' Ábrela antes; o, si ya la abrió la otra tablet, toca otra vez para guardar.' : ' Si de verdad hay que guardar esto ahora, toca otra vez: después habrá que corregir el cierre.'),
          g.que === 'caja' ? [el('button', { type: 'button', id: 'guardaCaja', text: 'Abrir la caja', onclick: () => { if (!S.guardando) { cerrarHoja(); abrirCaja(); } } })] : []);
        return false;
      }
    }
    ctxFijo = ctx;
    if (!(await guardar(r, ctx))) { enHoja('No se guardó. Inténtalo otra vez.'); return false; }
    cerrarHoja();
    if (antesDePintar) antesDePintar(r);
    aviso(typeof textoOk === 'function' ? textoOk(r) : textoOk, 4500);
    pintarTodo(); mandar();
    try { miSueldoTras(r); } catch (e) {}      // (31/12) si fue su entrada o su pago de sueldo: «¿ya te pagaron la semana pasada?»
    return true;
  };
}
function clienteCampos(previo) {
  const L = listas(), c = { genero: previo ? previo.genero : '', nacionalidad: previo ? previo.nacionalidad : '', edad: previo ? previo.edad : '' };
  const sNac = selector(L.nacionalidades || [], 'Elige la nacionalidad', c.nacionalidad);
  sNac.id = 'cliNac';
  sNac.addEventListener('change', () => { c.nacionalidad = sNac.value; });
  c.nodo = el('div', { id: 'cliente' }, [campo('Género', chips(L.generos || [], v => { c.genero = v; }, c.genero)), campo('Nacionalidad', sNac),
    campo('Edad', chips(L.edades || [], v => { c.edad = v; }, c.edad))]);
  c.datos = () => ({ genero: c.genero, nacionalidad: c.nacionalidad, edad: c.edad });
  return c;
}
// la forma de pago: las tres de siempre, Mixto (dos o tres partes que sumen el total) y las demas en 'Mas formas'
function formaDePago(etq, conMixto, total) {
  const todas = (listas().pagos || []).filter(x => x !== 'Mixto');
  const prim = ['Efectivo', 'Tarjeta', 'Transferencia'].filter(x => todas.indexOf(x) >= 0), mas = todas.filter(x => prim.indexOf(x) < 0);
  const hayMixto = conMixto && (listas().pagos || []).indexOf('Mixto') >= 0;
  const p = { forma: '' }, filas = [], suma = el('div', { class: 'pie', id: 'mixtoSuma' });
  const mixto = el('div', { class: 'oculto', id: 'mixto' }), masCaja = el('div', { class: 'oculto', id: 'pagoMas', style: 'margin-top:10px' });
  // (W4.5; David 12/12) lo que pide la forma ademas del dinero: el folio de la tarjeta de regalo y el detalle de la transferencia
  // internacional ('Wise' en las filas). Salen solo cuando esa forma esta puesta (sola o como parte de un Mixto); el nucleo los exige.
  const inFolio = textoLibre('Letras o números: 3 como mínimo'), inDet = textoLibre('Referencia, banco, quién la mandó… (5 como mínimo)');
  inFolio.id = 'pagoFolio'; inDet.id = 'pagoDetalle'; inFolio.maxLength = 40; inDet.maxLength = 120;
  const cFolio = campo('Folio de la tarjeta de regalo', inFolio), cDet = campo('Detalle de la transferencia internacional', inDet);
  const partes = () => filas.map(f => ({ forma: f.s.value, monto: f.i.value.trim() }));
  const formas = () => (p.forma === 'Mixto' ? partes().map(x => x.forma).filter(Boolean) : p.forma ? [p.forma] : []);
  const pedir = () => { const fs = formas(); ver(cFolio, fs.indexOf('Tarjeta regalo') >= 0); ver(cDet, fs.indexOf('Wise') >= 0); };
  const rehacer = () => {
    let t = 0; partes().forEach(x => { const m = N.num(x.monto); if (m > 0) t += m; });
    suma.textContent = 'Suman ' + pesos(M.red2(t)) + ' de ' + pesos(total);
    pedir();
  };
  const autos = [false, false, false];      // (W4.5) los montos que puso la sugerencia y no la vendedora
  for (let k = 0; k < 3; k++) {
    const s = selector(todas, k < 2 ? 'Forma ' + (k + 1) : 'Forma 3 (si hay)', '', M.verPago), i = importe('Monto ' + (k + 1));
    s.addEventListener('change', rehacer);
    i.addEventListener('input', () => {      // (W4.5) lo que falta se sugiere en la parte siguiente: tambien en la tercera
      if (total > 0) {
        const r = N.mixtoSugerir(total, filas.map(f => f.i.value), autos, k);
        r.montos.forEach((m, j) => { if (j !== k) filas[j].i.value = m; autos[j] = r.autos[j]; });
      }
      rehacer();
    });
    filas.push({ s, i });
    mixto.appendChild(el('div', { class: 'dos', style: 'margin-top:8px' }, [s, i]));
  }
  mixto.appendChild(suma);
  masCaja.appendChild(chips(mas, v => { p.forma = v; pedir(); }, undefined, M.verPago));
  const ops = prim.concat(hayMixto ? ['Mixto'] : []).concat(mas.length ? ['Más formas'] : []);
  const sinElegir = caja => caja.querySelectorAll('.chips button').forEach(x => x.classList.remove('sel'));
  p.nodo = el('div', { id: 'pago' }, [campo(etq || 'Forma de pago', chips(ops, v => {
    ver(mixto, v === 'Mixto'); ver(masCaja, v === 'Más formas');
    if (v === 'Más formas') sinElegir(masCaja);      // (W4.5) al volver a 'Mas formas' no queda marcada la de antes: se elige otra vez
    p.forma = v === 'Más formas' ? '' : v; rehacer();
  }, undefined, M.verPago)), masCaja, mixto, cFolio, cDet]);
  ver(cFolio, false); ver(cDet, false);
  p.valor = () => ({ forma: p.forma, partes: p.forma === 'Mixto' ? partes() : [] });
  p.extra = () => ({ folio: inFolio.value, detalle: inDet.value });      // (W4.5) va al nucleo como pagoExtra
  // (W4.5) vuelve a 'sin elegir'. El folio y el detalle escritos tambien se quitan: eran de la forma de antes (la tarjeta con la que
  // pagaba no es la tarjeta que se le da al devolverle)
  p.limpiar = () => { p.forma = ''; sinElegir(p.nodo); ver(mixto, false); ver(masCaja, false); inFolio.value = ''; inDet.value = ''; pedir(); };
  return p;
}
// elegir un articulo del catalogo dentro de una hoja: por codigo, por nombre o con la camara
function elegirArticulo(etq, alElegir) {
  const inp = el('input', { type: 'search', inputmode: 'search', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters', placeholder: 'Código o nombre' });
  const ul = el('ul', { class: 'elegir' }), info = el('div', { class: 'pie' }), camAqui = el('div');
  const poner = a => {
    vaciar(ul); inp.value = a.codigo + ' · ' + M.prendaDe(a);
    info.textContent = precioArt(a) + (existencias(a) ? ' · ' + existencias(a) : '') + (S.p6[a.codigo.toUpperCase()] ? ' · CÓDIGO DE CUIDADO: mira que la prenda sea esta' : '');
    alElegir(a);
  };
  const sugerir = () => {
    vaciar(ul); alElegir(null); info.textContent = '';
    N.buscar(S.arts, inp.value, 5).lista.forEach(a => {
      ul.appendChild(el('li', {}, [el('button', { type: 'button', onclick: () => poner(a) }, [el('span', { class: 'precio', text: precioArt(a) }), a.codigo + ' · ' + M.prendaDe(a)])]));
    });
  };
  inp.addEventListener('input', sugerir);
  inp.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const a = M.buscar(S.cat, codigoLimpio(inp.value)); if (a) poner(a); });
  const esc = el('button', { type: 'button', text: 'Escanear', onclick: () => escanear(cod => { const a = M.buscar(S.cat, cod); if (a) poner(a); else { inp.value = cod; sugerir(); } }, camAqui) });
  return el('div', {}, [el('label', { text: etq }), el('div', { class: 'barra' }, [inp, esc]), camAqui, ul, info]);
}
function lineaPrenda(etq, conPrecio, etqPrecio) {
  const o = { a: null }, cant = el('input', { type: 'number', inputmode: 'numeric', step: '1', min: '1', value: '1' });
  const pre = conPrecio ? importe('Precio') : null;
  const nodos = [elegirArticulo(etq, a => { o.a = a; if (pre) pre.value = a && M.precioDe(a) > 0 ? String(M.precioDe(a)) : ''; if (o.alCambiar) o.alCambiar(); })];
  nodos.push(pre ? el('div', { class: 'dos' }, [campo('Cantidad', cant), campo(etqPrecio || 'Precio', pre)]) : campo('Cantidad', cant));
  cant.addEventListener('input', () => { if (o.alCambiar) o.alCambiar(); });
  if (pre) pre.addEventListener('input', () => { if (o.alCambiar) o.alCambiar(); });
  o.nodo = el('div', {}, nodos);
  o.datos = () => ({ codigo: o.a ? o.a.codigo : '', cantidad: cant.value.trim() === '' ? 0 : cant.value.trim(), precio: pre ? pre.value.trim() : undefined });
  return o;
}

// ------------------------------------------------------------------------------------------------------- cobrar
function abrirCobrar() {
  if (!S.ticket.length) return;
  const sinP = S.ticket.findIndex(l => !(l.precio > 0));
  if (sinP >= 0) { aviso('Falta el precio de ' + S.ticket[sinP].prenda); editarLinea(sinP); return; }
  const total = totalTicket(), fijo = S.fijo, c = fijo ? null : clienteCampos(null), p = formaDePago('Forma de pago', true, total);
  const obs = textoLibre('Opcional'), op = operacion();
  // (David, 23/12) ANADIR A UN TICKET QUE NO ES EL ULTIMO: antes de cobrar hay que decir si es la misma clienta. La franja ensena de
  // quien es ese ticket (su hora, sus datos, lo que lleva y su total). Sin contestar no se cobra. 'No, es otra clienta' lo deja como
  // una venta de clienta nueva, con lo mismo en el ticket. Anadir al ultimo sigue como antes, sin pregunta.
  const pide = !!fijo && N.anadirPideConfirmar(resumenHoy(), fijo.ticket);
  let misma = !pide;
  const SI_MISMA = 'Sí, es la misma', NO_MISMA = 'No, es otra clienta';
  // (David, 29/12 20:57) VENTA DE OTRA VENDEDORA DE LA MISMA TIENDA: la que atendio a la clienta ('vuelvo mas tarde') y aviso. Hay que tocar el
  // boton y elegirla: sin tocarlo todo queda como siempre. El ticket queda a SU nombre (sus metas y su comision) y en las notas, quien lo
  // cobro. Solo en un ticket nuevo (al que ya existe no se le cambia de quien es) y solo con las de la lista de ESTA tienda.
  const yo = S.vendedora ? S.vendedora.nombre : '', lista = (S.meta.vendedoras || []).filter(v => !N.noComisiona(v[1])).map(v => v[0]), otras = fijo || !yo || PERFIL.sinVentaDe ? [] : lista.filter(n => n !== yo);      // PERFIL.sinVentaDe: un sitio armado sin la opcion
  let ventaDe = '';
  const vdCaja = el('div', { id: 'ventaDe' });
  const vdPintar = paso => {
    vaciar(vdCaja);
    const hacer = $('hojaHacer');
    if (hacer) hacer.textContent = 'Cobrar ' + pesos(total) + (ventaDe ? ' · venta de ' + ventaDe : '');
    if (!otras.length) return;
    if (ventaDe) {
      vdCaja.appendChild(el('div', { class: 'franja azul', id: 'ventaDeFranja' }, [
        el('span', {}, [el('b', { text: 'Venta de ' + ventaDe + '.' }), ' Cuenta para ella: sus metas y su comisión. La cobra ' + yo + '.']),
        el('button', { type: 'button', id: 'ventaDeQuitar', text: 'Quitar', onclick: () => { ventaDe = ''; vdPintar(''); enHoja(''); } })]));
    } else if (paso === 'elegir') {
      vdCaja.appendChild(campo('¿Quién la atendió? (se le respeta la venta)', chips(otras, o => { ventaDe = o; vdPintar(''); enHoja(''); }, '')));
      vdCaja.appendChild(el('button', { type: 'button', id: 'ventaDeNo', text: 'No, es mía', onclick: () => vdPintar('') }));
    } else {
      vdCaja.appendChild(el('button', { type: 'button', id: 'ventaDeBtn', text: 'Es venta de otra vendedora', onclick: () => vdPintar('elegir') }));
    }
  };
  vdPintar('');
  const ojo = !pide ? null : el('div', { class: 'franja ambar', id: 'anadirOjo' }, [
    el('span', {}, [el('b', { text: 'OJO: el ticket ' + fijo.etiqueta + ' no es el último de hoy.' }), el('br', {}),
      ' Es de las ' + fijo.hora.slice(0, 5) + ' · ' + [fijo.cliente.genero, fijo.cliente.nacionalidad, fijo.cliente.edad].filter(x => x).join(', ') + ' · ' + queEs(fijo) + ' · ' + pesos(fijo.total) + '.',
      el('br', {}), el('b', { text: ' ¿Es la misma clienta?' })]),
    chips([SI_MISMA, NO_MISMA], o => {
      if (o === NO_MISMA) { S.fijo = null; pintarTicket(); abrirCobrar(); aviso('Se cobra como clienta nueva: pon sus datos.', 4000); return; }
      misma = true; enHoja('');
    }, '')]);
  hoja('Cobrar ' + pesos(total), [
    !fijo ? c.nodo : pide ? ojo : el('p', { class: 'pie', text: 'Se añade al ticket ' + fijo.etiqueta + ': es la misma clienta y sus datos se copian.' }),
    p.nodo, campo('Observación', obs), vdCaja,
    acciones('Cobrar ' + pesos(total), () => op(ctx => !misma ? { ok: false, texto: 'Falta decir si es la misma clienta del ticket ' + fijo.etiqueta + '.' } : N.venta(ctx, {
      ventaDe: ventaDe, vendedoras: lista,
      lineas: S.ticket.map(l => ({ codigo: l.sinCodigo ? (l.codigoEscrito || '') : l.codigo, prenda: l.prenda, cantidad: l.cantidad, precio: l.precio,
                                   descuento: l.descuento, notas: l.notas, proveedor: l.proveedor })),
      pago: p.valor(), pagoExtra: p.extra(), cliente: fijo ? fijo.cliente : c.datos(), obs: obs.value, nticket: resumenHoy().siguienteTicket,
      ticket: fijo ? { id: fijo.ticket, nticket: fijo.nticket, lineas: Math.max.apply(null, fijo.lineas.map(l => Number(l.linea) || 0)), cliente: fijo.cliente } : null
    }), r => 'Guardado: ticket ' + marca() + '-' + r.nticket + ' · ' + pesos(r.total) + (r.ventaDe ? ' · venta de ' + r.ventaDe : ''), () => { S.ticket = []; S.fijo = null; }))]);
}
function editarLinea(i) {
  const l = S.ticket[i]; if (!l) return;
  const cant = el('input', { type: 'number', inputmode: 'numeric', step: '1', min: '1', value: String(l.cantidad) });
  const pre = importe('Precio', l.precio > 0 ? l.precio : ''), des = importe('0', l.descuento || ''), notas = textoLibre('Opcional');
  notas.value = l.notas || '';
  hoja(l.prenda, [
    el('p', { class: 'pie', text: (l.sinCodigo ? 'Sin código' : l.codigo) + (l.precioCat > 0 ? ' · precio de catálogo ' + pesos(l.precioCat) : ' · sin precio en el catálogo: escríbelo') }),
    el('div', { class: 'dos' }, [campo('Cantidad', cant), campo('Precio por pieza', pre)]),
    el('div', { class: 'dos' }, [campo('Descuento en pesos (de esta línea)', des), campo('Nota', notas)]),
    acciones('Aplicar', async () => {
      const c = N.num(cant.value), p = N.num(pre.value), d = des.value.trim() === '' ? 0 : N.num(des.value), f = [];
      if (!(c >= 1) || c !== Math.floor(c)) f.push('la cantidad');
      if (!(p > 0)) f.push('el precio');
      if (!(d >= 0)) f.push('un descuento que valga');
      if (f.length) { enHoja('Falta ' + N.enumerar(f) + '.'); return; }
      l.cantidad = c; l.precio = p; l.descuento = d; l.notas = N.limpio(notas.value);
      l.tocado = (l.precioCat > 0 && p !== l.precioCat) || d > 0 || !!l.notas || l.sinCodigo;
      cerrarHoja(); pintarTicket();
    })]);
}
function fSinCodigo(escrito) {
  const pareceCodigo = /^[A-Za-z0-9\/\-.]{2,20}$/.test(String(escrito || '').trim()) && /\d/.test(String(escrito || ''));
  const cod = textoLibre('Si la etiqueta trae uno'), des = textoLibre('Qué es'), pre = importe('Precio');
  const cant = el('input', { type: 'number', inputmode: 'numeric', step: '1', min: '1', value: '1' });
  const provs = {}; S.arts.forEach(a => { if (a.proveedor) provs[a.proveedor] = true; });
  const prov = selector(Object.keys(provs).sort(), 'No se sabe');
  if (pareceCodigo) cod.value = codigoLimpio(escrito); else if (escrito) des.value = String(escrito).trim();
  hoja('Venta sin código', [
    el('p', { class: 'pie', text: 'Cae en el ticket como una prenda más. Gerencia la revisa después: escribe bien qué es.' }),
    campo('Código de la etiqueta', cod), campo('La prenda', des),
    el('div', { class: 'dos' }, [campo('Precio', pre), campo('Cantidad', cant)]), campo('Proveedor', prov),
    acciones('Al ticket', async () => {
      const f = [], p = N.num(pre.value), c = N.num(cant.value);
      if (!N.limpio(des.value)) f.push('la prenda');
      if (!(p > 0)) f.push('el precio');
      if (!(c >= 1) || c !== Math.floor(c)) f.push('la cantidad');
      if (f.length) { enHoja('Falta ' + N.enumerar(f) + '.'); return; }
      const escritoCod = codigoLimpio(cod.value), a = escritoCod ? M.buscar(S.cat, escritoCod) : null;
      if (a) { enHoja('Ese código sí está en el catálogo: ' + M.prendaDe(a) + '. Cierra y escríbelo en la barra.'); return; }
      S.ticket.push({ sinCodigo: true, codigo: '', codigoEscrito: escritoCod, prenda: N.limpio(des.value), cantidad: c, precio: p, precioCat: 0, descuento: 0, notas: '',
                      proveedor: prov.value, tocado: true });
      cerrarHoja(); $('caja').value = ''; pintarSug(); pintarTicket();
    })]);
}

// ---------------------------------------------------------------------------------------------------------- MAS
function abrirMas() {
  const items = [
    ['Apartado', 'una pieza con su anticipo', fApartado], ['Abono', 'dinero de un apartado', fAbono], ['Entrega', 'la clienta se lleva su apartado', fEntrega],
    ['Cambio', 'entra una prenda, sale otra', fCambio], ['Devolución', 'sin cambio: se devuelve el dinero', fDevolucion]];
  if (tiene(M.TIPO.MOVER_A_BODEGA) || tiene(M.TIPO.MOVER_A_TIENDA)) items.push(['Mover', 'entre la tienda y la bodega', fMover]);
  if (tiene(M.TIPO.RETIRO_DE_PRENDA)) items.push(['Retiro de prenda', 'sale una pieza sin venderse', fRetiro]);
  items.push(['Sin código', 'una prenda que no está en el catálogo', () => fSinCodigo('')]);
  // (W4.5; David 12/12) fuera de MAS: 'Mi turno' (es el boton con el nombre de la vendedora, arriba), 'La caja' y 'Entrada o salida de
  // efectivo' (estan en la pestana Caja) e 'Inventario (gerencia)' (su pestana sale sola en el aparato que puede; si no, por '¿Quien vende?')
  items.push(['Renovar el catálogo', 'baja lo último publicado (con red)', () => { cerrarHoja(); bajar(true); }]);
  items.push(['Copia de lo guardado', 'para sacar de la tablet lo que tiene, si un día no se puede mandar', fCopia]);
  hoja('Más', [el('div', { class: 'menu' }, items.map(x => el('button', { type: 'button', 'data-m': x[0], onclick: x[2] }, [x[0], el('small', { text: x[1] })]))),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja })])]);
}
function fApartado() {
  let a = null;
  const c = clienteCampos(null), p = formaDePago('Forma de pago del anticipo', false), clienta = textoLibre('Nombre y teléfono'), ant = importe('Anticipo');
  const pre = importe('Precio'), preCaja = campo('Precio (el catálogo no lo trae)', pre), op = operacion();
  ver(preCaja, false);
  hoja('Apartado', [
    el('p', { class: 'pie', text: 'Una pieza. Su dinero entra como abono; el folio nace al guardar.' }),
    elegirArticulo('La pieza', x => { a = x; ver(preCaja, !!x && !(M.precioDe(x) > 0)); }), preCaja, c.nodo,
    campo('Nombre y teléfono de la clienta', clienta), campo('Anticipo', ant), p.nodo,
    acciones('Apartar', () => op(ctx => N.apartado(ctx, { codigo: a ? a.codigo : '', precio: a && !(M.precioDe(a) > 0) ? pre.value : undefined, cliente: c.datos(), clienta: clienta.value,
      anticipo: ant.value, forma: p.valor().forma, pagoExtra: p.extra(), nticket: resumenHoy().siguienteTicket, cuenta: resumenHoy().siguienteApartado }),
      r => 'Apartado guardado. Folio ' + r.folio))]);
}
function selFolio(soloConSaldo) {
  const aps = apartadosVivos().filter(x => !soloConSaldo || x.saldo > 0), s = el('select', { id: 'selFolio' });
  s.appendChild(el('option', { value: '', text: aps.length ? 'Elige el folio' : 'No hay apartados abiertos en esta tablet' }));
  aps.forEach(x => s.appendChild(el('option', { value: x.folio, text: x.folio + ' · ' + x.prenda + ' · saldo ' + pesos(x.saldo) })));
  return { s, de: () => aps.find(x => x.folio === s.value) || null };
}
function fAbono() {
  const f = selFolio(true), monto = importe('Importe'), p = formaDePago('Forma de pago', false), obs = textoLibre('Opcional'), op = operacion();
  hoja('Abono', [el('p', { class: 'pie', text: 'Dinero de un apartado, con su folio. Nunca más que el saldo.' }),
    campo('Folio', f.s), campo('Importe', monto), p.nodo, campo('Observación', obs),
    acciones('Abonar', () => op(ctx => N.abono(ctx, { apartado: f.de(), monto: monto.value, forma: p.valor().forma, pagoExtra: p.extra(), nticket: resumenHoy().siguienteTicket, obs: obs.value }),
      r => 'Abono guardado: ' + pesos(r.total)))]);
}
function fEntrega() {
  const f = selFolio(false), info = el('div', { class: 'pie', id: 'entregaInfo' }), p = formaDePago('Forma de pago del saldo', false), obs = textoLibre('Opcional'), op = operacion();
  // (W4.5; David 12/12) el importe se ESCRIBE y tiene que ser el saldo: con menos no se entrega (lo dice el nucleo, con lo que falta)
  const imp = importe('Lo que paga ahora'), cImp = campo('Importe que se cobra', imp);
  imp.id = 'entregaImporte';
  f.s.addEventListener('change', () => {
    const x = f.de();
    info.textContent = x ? 'Saldo: ' + pesos(x.saldo) + (x.saldo > 0 ? '. Escribe lo que paga: tiene que ser el saldo completo. Si paga solo una parte, es un Abono.' : ' (ya está pagado: no se cobra nada)') : '';
    ver(p.nodo, !x || x.saldo > 0); ver(cImp, !x || x.saldo > 0); imp.value = '';
  });
  hoja('Entrega', [el('p', { class: 'pie', text: 'La clienta se lleva su apartado.' }), campo('Folio', f.s), info, cImp, p.nodo, campo('Observación', obs),
    acciones('Entregar', () => op(ctx => N.entrega(ctx, { apartado: f.de(), forma: p.valor().forma, importe: imp.value, pagoExtra: p.extra(), nticket: resumenHoy().siguienteTicket, obs: obs.value }),
      r => 'Entrega guardada' + (r.total > 0 ? ': se cobró ' + pesos(r.total) : '')))]);
}
// (W3.6; David) EL CAMBIO CON VARIAS PRENDAS DE CADA LADO. Cada lado tiene su caja de elegir y 'Añadir otra': lo ya puesto
// queda en una lista (con Quitar) y la caja se vacia para la siguiente. La prenda que este en la caja cuenta tambien, asi el
// cambio de una por una sigue siendo elegir dos prendas y ya. Se ve lo que regresa, lo que se lleva y la diferencia.
function ladoCambio(etq, conPrecio, etqPrecio, alCambiar, id) {
  const lista = [], ul = el('ul', { class: 'elegir', id: id + 'Lista' }), hueco = el('div', { id: id + 'Nueva' });
  let nueva = null;
  const precioDe = d => (d.precio !== undefined && String(d.precio).trim() !== '' ? N.num(d.precio) : (nueva && nueva.a ? M.precioDe(nueva.a) : 0));
  const pintar = () => {
    vaciar(ul);
    lista.forEach((x, i) => ul.appendChild(el('li', {}, [el('div', { class: 'dato2' }, [el('span', { text: x.cantidad + ' × ' + x.codigo + ' · ' + x.prenda }),
      el('span', {}, [pesos(M.red2(x.cantidad * x.precio)) + ' ', el('button', { type: 'button', class: 'quitar', text: 'Quitar', onclick: () => { lista.splice(i, 1); pintar(); alCambiar(); } })])])])));
  };
  const otra = () => { nueva = lineaPrenda(etq, conPrecio, etqPrecio); nueva.alCambiar = alCambiar; vaciar(hueco); hueco.appendChild(nueva.nodo); };
  const anadir = el('button', { type: 'button', id: id + 'Otra', text: 'Añadir otra', onclick: () => {
    if (!nueva.a) { enHoja('Elige la prenda antes de añadir otra.'); return; }
    const d = nueva.datos(), cant = Math.floor(N.num(d.cantidad)), precio = precioDe(d);
    if (!(cant >= 1)) { enHoja('Falta la cantidad de ' + M.prendaDe(nueva.a) + '.'); return; }
    if (!(precio > 0)) { enHoja('Falta el precio de ' + M.prendaDe(nueva.a) + '.'); return; }
    enHoja('');
    lista.push({ codigo: nueva.a.codigo, prenda: M.prendaDe(nueva.a), cantidad: cant, precio: precio });
    otra(); pintar(); alCambiar();
  } });
  otra();
  return { nodo: el('div', { id: id }, [ul, hueco, anadir]),
    hay: () => lista.length > 0 || !!nueva.a,
    datos: () => lista.map(x => ({ codigo: x.codigo, cantidad: x.cantidad, precio: x.precio })).concat(nueva.a ? [nueva.datos()] : []),
    paraCuenta: () => lista.map(x => ({ cantidad: x.cantidad, precio: x.precio })).concat(nueva.a ? [{ cantidad: nueva.datos().cantidad, precio: precioDe(nueva.datos()) }] : []) };
}
function fCambio() {
  let avisado = null;                        // el saldo a favor (y como se devuelve) con el que ya se aviso: el segundo toque guarda
  let signo = 0;                             // (W4.5) de que lado esta la diferencia: al cambiar de lado, la forma elegida se quita
  const c = clienteCampos(null), p = formaDePago('Forma de pago de la diferencia', false), dif = el('div', { class: 'franja azul', id: 'cambioDif' }), obs = textoLibre('Opcional'), op = operacion();
  const pintar = () => {
    vaciar(dif);
    if (!(r.hay() && l.hay())) { dif.appendChild(el('span', { text: 'Elige lo que regresa y lo que se lleva para ver la diferencia.' })); dif.className = 'franja azul'; ver(p.nodo, true); return; }
    const x = N.cuentaCambio(r.paraCuenta(), l.paraCuenta()), d = x.diferencia, sg = d > 0 ? 1 : d < 0 ? -1 : 0;
    // (W4.5; David 12/12) una forma elegida para PAGAR no vale para DEVOLVER (ni al reves): al cambiar de lado se elige otra vez
    if (sg !== signo) { if (!(signo === 0 && sg === 1)) p.limpiar(); signo = sg; avisado = null; }
    dif.className = 'franja ' + (d < 0 ? 'ambar' : 'azul');
    dif.appendChild(el('span', { text: 'Regresa ' + pesos(x.regresa) + ' · Se lleva ' + pesos(x.lleva) + ' · Diferencia: ' + pesos(Math.abs(d)) +
      (d > 0 ? ' (la paga la clienta)' : d < 0 ? ' A FAVOR de la clienta. La política es no devolver dinero: solo cambio. Que se lleve algo más; si de todos modos se le devuelve, elige cómo.' : ' (parejo: sin forma de pago)') }));
    ver(p.nodo, d !== 0);
    p.nodo.querySelector('label').textContent = d < 0 ? 'Cómo se le devuelve la diferencia' : 'Forma de pago de la diferencia';
  };
  const r = ladoCambio('La prenda que regresa', true, 'Lo que pagó por pieza', () => pintar(), 'cambioRegresa'), l = ladoCambio('La que se lleva', false, '', () => pintar(), 'cambioLleva');
  const armar = ctx => N.cambio(ctx, { devuelve: r.datos(), lleva: l.datos(), forma: p.valor().forma, pagoExtra: p.extra(), cliente: c.datos(), nticket: resumenHoy().siguienteTicket, obs: obs.value });
  const como = () => M.verPago(p.valor().forma).toLowerCase() + (p.valor().forma === 'Tarjeta regalo' && N.limpio(p.extra().folio) ? ', folio ' + N.limpio(p.extra().folio) : '');      // (W4.5) como se devuelve
  hoja('Cambio', [el('p', { class: 'pie', text: 'Pueden ser varias prendas de cada lado: «Añadir otra» guarda la que está puesta y deja sitio para la siguiente.' }),
    r.nodo, l.nodo, dif, c.nodo, p.nodo, campo('Observación', obs),
    acciones('Cambiar', async () => {
      const x = armar(ctxAhora());
      if (x.ok && x.diferencia < 0 && avisado !== x.diferencia + '|' + como()) {      // (W4.5) el aviso dice COMO se devuelve; si cambia, avisa otra vez
        avisado = x.diferencia + '|' + como();
        enHoja('Queda un saldo a favor de la clienta de ' + pesos(-x.diferencia) + ' y la política es NO devolver dinero: solo cambio. Si de todos modos se le devuelve (' + como() + '), toca otra vez.');
        return;
      }
      const comoFue = como();
      await op(armar, y => 'Cambio guardado: ' + (y.diferencia > 0 ? 'la clienta pagó ' + pesos(y.diferencia) + ' de diferencia' : y.diferencia < 0 ? 'se le devolvieron ' + pesos(-y.diferencia) + ' a la clienta (' + comoFue + ')' : 'sin diferencia'));
    })]);
  pintar();
}
function fDevolucion() {
  const r = lineaPrenda('La prenda que regresa', true, 'Lo que pagó por pieza'), p = formaDePago('Cómo se le devuelve el dinero', false), obs = textoLibre('Opcional'), op = operacion();
  hoja('Devolución (sin cambio)', [r.nodo, p.nodo, campo('Observación', obs),
    acciones('Devolver', () => op(ctx => N.devolucion(ctx, { lineas: [r.datos()], forma: p.valor().forma, pagoExtra: p.extra(), nticket: resumenHoy().siguienteTicket, obs: obs.value }),
      x => 'Devolución guardada: ' + pesos(x.total)))]);
}
function fMover() {
  let hacia = '';
  const r = lineaPrenda('La pieza', false), ops = [], obs = textoLibre('Opcional'), op = operacion();
  if (tiene(M.TIPO.MOVER_A_BODEGA)) ops.push('A bodega');
  if (tiene(M.TIPO.MOVER_A_TIENDA)) ops.push('A tienda');
  hoja('Mover', [campo('Hacia', chips(ops, v => { hacia = v === 'A bodega' ? 'BODEGA' : 'TIENDA'; })), r.nodo, campo('Nota', obs),
    acciones('Mover', () => op(ctx => N.mover(ctx, Object.assign(r.datos(), { hacia, tipos: listas().tipos, notas: obs.value, nticket: resumenHoy().siguienteTicket })), 'Movimiento guardado'))]);
}
function fRetiro() {
  const r = lineaPrenda('La pieza', false), motivo = textoLibre('Por qué sale (dañada, muestra, regalo...)'), op = operacion();
  hoja('Retiro de prenda', [el('p', { class: 'pie', text: 'Sale de la tienda sin venderse. No es dinero: para dinero que sale de la caja, usa Salida de efectivo.' }),
    r.nodo, campo('Motivo', motivo),
    acciones('Retirar', () => op(ctx => N.mover(ctx, Object.assign(r.datos(), { hacia: 'FUERA', tipos: listas().tipos, notas: motivo.value, nticket: resumenHoy().siguienteTicket })), 'Retiro guardado'))]);
}
// (28/12; David 23/12 08:19 y 27/12 14:29) LA SALIDA CON SU BOTON. Al elegir 'Salida' se pregunta que salida es: 'Pago de sueldo',
// 'Adelanto de sueldo', 'Retiro' u 'Otra salida'. El sueldo y el adelanto son de una vendedora de la lista de la tienda (por
// defecto, la que tiene la tablet); el retiro lo hace cualquiera (David, 23/12: 'Todos pueden hacer retiro'): la lista y 'Otra
// persona', escrita. 'Otra salida' es la de antes (concepto escrito y detalle) y la entrada no cambia. Lo que se guarda es una
// salida de efectivo de siempre: lo nuevo va en su nota (N.salida).
function fEfectivo() {
  let tipo = '', que = '', quien = S.vendedora ? S.vendedora.nombre : '', otra = false, avisada = null;
  const mon = importe('Monto'), con = textoLibre('Para qué'), det = textoLibre('Opcional'), op = operacion();
  const nota = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Nota (opcional)', id: 'efNota' });
  const per = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Nombre de quien retira', id: 'efPersona' });
  const nombres = (S.meta.vendedoras || []).map(v => v[0]), resto = el('div', { id: 'efResto' });
  const conId = (id, nodo) => { nodo.id = id; return nodo; };
  const pinta = () => {
    vaciar(resto);
    const libre = () => { resto.appendChild(campo('Concepto', con)); resto.appendChild(campo('Detalle', det)); };
    if (tipo === 'Entrada') { libre(); return; }
    if (tipo !== 'Salida') return;
    resto.appendChild(campo('Qué salida es', conId('efQue', chips(N.SALIDAS, v => { que = v; pinta(); }, que))));
    const enLista = nombres.indexOf(quien) >= 0 ? quien : '';
    if (que === 'Pago de sueldo' || que === 'Adelanto de sueldo') {
      resto.appendChild(campo('De quién es', conId('efQuien', chips(nombres, v => { quien = v; }, enLista))));
      resto.appendChild(campo('Nota', nota));
    } else if (que === 'Retiro') {
      resto.appendChild(campo('Quién retira', conId('efQuien', chips(nombres.concat(['Otra persona']), v => { otra = v === 'Otra persona'; if (!otra) quien = v; pinta(); }, otra ? 'Otra persona' : enLista))));
      if (otra) resto.appendChild(campo('Quién', per));
      resto.appendChild(campo('Nota', nota));
    } else if (que === 'Otra salida') libre();
  };
  const armar = ctx => tipo !== 'Salida' ? N.efectivo(ctx, { tipo, monto: mon.value, concepto: con.value, detalle: det.value }) :
    N.salida(ctx, { que, monto: mon.value, quien: que === 'Retiro' && otra ? per.value : quien, nota: nota.value, concepto: con.value, detalle: det.value, vendedoras: nombres });
  const hecho = r => { const c = N.claseSalida(r.filas[0].notas); return c.que ? c.que + ' de ' + c.quien + ': anotado' : tipo + ' de efectivo anotada'; };
  hoja('Entrada o salida de efectivo', [
    el('p', { class: 'pie', text: 'Dinero que entra o sale de la caja sin ser una venta. Cuenta en el efectivo esperado al cerrar.' }),
    campo('Qué es', chips(['Entrada', 'Salida'], v => { tipo = v; pinta(); })), campo('Monto', mon), resto,
    acciones('Anotar', () => {
      // una 'Otra salida' que suena a sueldo o adelanto: se avisa UNA vez (por si era para su boton); el segundo toque la anota tal cual
      const dicho = con.value + '|' + det.value;
      if (tipo === 'Salida' && que === 'Otra salida' && N.suenaASueldo(dicho) && avisada !== dicho) {
        avisada = dicho;
        enHoja('Si es el sueldo o un adelanto de una vendedora, elige arriba «Pago de sueldo» o «Adelanto de sueldo»: así sale en su resumen. Si es otra cosa, toca Anotar otra vez.');
        return false;
      }
      return op(armar, hecho);
    })]);
}

// ------------------------------------------------------------------------------------------ el dia (W3): mi turno
const PASO_TXT = { ENTRADA: 'Marcar mi entrada', PAUSA: 'Salir a pausa', REGRESO: 'Volver de la pausa', SALIDA: 'Marcar mi salida' };
const PASO_HECHO = { ENTRADA: 'Entrada marcada', PAUSA: 'Pausa marcada', REGRESO: 'Regreso marcado', SALIDA: 'Salida marcada' };
function fTurno() {
  if (!S.vendedora) { elegirVendedora(); return; }
  const nombre = S.vendedora.nombre, e = turnoDe(nombre), pasos = N.pasosDeTurno(e), op = operacion({ libre: true });
  const marcas = N.marcasDeTurno(S.filas, nombre, hoy()), ec = cajaHoy();
  const marcar = p => op(ctx => N.turno(ctx, p, turnoDe(nombre)), r => PASO_HECHO[p] + ': ' + r.filas[0].hora.slice(0, 5));
  // (W3.6) al marcar la SALIDA con la caja de hoy abierta se pregunta: cerrarla antes, o salir sin cerrarla (sigue otra vendedora)
  const salir = async () => {
    const c = cajaHoy();
    const otras = N.sigueEnTurno(N.turnos(S.filas, S.meta.vendedoras || [], hoy(), horaAhora()), nombre);
    if (!(c.abierta && !c.cerrada)) {
      // (30/12, CP) con la caja ya cerrada: si despues de contarla se movio efectivo y en esta tablet no queda nadie mas en turno, se ofrece corregir el cierre antes de salir
      const ca = c.cerrada && !otras.length ? cierreAtrasadoHoy() : null;
      if (!ca) return marcar('SALIDA');
      enHojaCon(textoCierreAtrasado(ca) + ' Corrige el cierre antes de salir.', [
        el('button', { type: 'button', id: 'salirCorregir', text: 'Corregir el cierre', onclick: () => { if (!S.guardando) { cerrarHoja(); cerrarCaja(); } } }),
        alTocar(el('button', { type: 'button', id: 'salirAsi', text: 'Salir así' }), () => marcar('SALIDA'))]);
      return;
    }
    enHojaCon('La caja de hoy sigue abierta. ' + (otras.length ? 'Sigue en turno ' + otras.join(' y ') + '.' : 'En esta tablet no queda nadie más en turno: si hoy ya no se vende, ciérrala antes de salir.'), [
      el('button', { type: 'button', id: 'salirCerrar', text: 'Cerrar la caja', onclick: () => { if (!S.guardando) { cerrarHoja(); cerrarCaja(); } } }),
      alTocar(el('button', { type: 'button', id: 'salirSinCerrar', text: 'Salir sin cerrarla' }), () => marcar('SALIDA'))]);
  };
  // (David, 22/12) con un turno que quedo abierto OTRO dia, lo normal es empezar el de hoy: la entrada va primero y lo dice; la salida, solo si es el mismo turno
  const orden = e.deOtroDia ? ['ENTRADA', 'SALIDA'].filter(p => pasos.indexOf(p) >= 0) : pasos;
  const textoPaso = p => !e.deOtroDia ? PASO_TXT[p] : p === 'ENTRADA' ? 'Marcar mi entrada de hoy' : 'Sigo en el turno del ' + fechaBonita(e.dia) + ': marcar mi salida';
  const botones = orden.map(p => alTocar(el('button', { type: 'button', class: e.deOtroDia && p !== 'ENTRADA' ? '' : 'primario', 'data-paso': p, text: textoPaso(p) }), () => (p === 'SALIDA' ? salir() : marcar(p))));
  hoja(nombre, [
    el('p', { id: 'turnoEstado', text: nombre + ': ' + textoTurno(e) + '.' }),
    e.deOtroDia ? el('div', { class: 'franja ambar' }, [el('span', { text: 'Ese turno quedó sin salida. Si hoy empiezas turno, marca tu entrada de hoy: la hora de salida que falta la pone gerencia.' })]) : null,
    marcas.length ? el('p', { class: 'pie', id: 'turnoMarcas', text: 'Hoy: ' + marcas.map(m => m.hora.slice(0, 5) + ' ' + m.tipo.toLowerCase()).join(' · ') }) : null,
    el('div', { class: 'menu', id: 'turnoPasos' }, botones),
    el('div', { class: 'acciones' }, [
      el('button', { type: 'button', text: 'Cerrar', onclick: () => { if (!S.guardando) cerrarHoja(); } }),
      el('button', { type: 'button', id: 'btnCambiarVend', text: 'Cambiar de vendedora', onclick: () => {
        if (S.ticket.length) { enHoja('Termina o vacía el ticket antes de cambiar de vendedora.'); return; }
        if (!S.guardando) { cerrarHoja(); elegirVendedora(); }
      } })])]);
}

// ------------------------------------------------------------------------------------- el dia (W3): la caja
// Antes de abrir o de cerrar, con red, se pregunta al servidor (por si la otra tablet ya abrio, y para traer lo suyo).
async function abrirCaja() {
  if (S.guardando || S.mirandoCaja) return;
  S.mirandoCaja = true;
  try { if (enRed() && !cajaHoy().abierta) { await bajar(false, 8000); if (!cajaHoy().abierta) await traerDiaDelFin(); } } finally { S.mirandoCaja = false; }      // (30/12, CP) y el dia del ultimo fin, de todos los aparatos
  const ec = cajaHoy();
  if (ec.abierta) { aviso('La caja de hoy ya está abierta' + (ec.inicio.aqui ? '' : ' (la abrió la otra tablet)') + ': ' + pesos(ec.inicio.monto), 5000); pintarTodo(); return; }
  fCajaInicio();
}
function fCajaInicio() {
  // (30/12, CP) con las filas del dia del ultimo fin de los demas aparatos, si se pudieron traer. Si la cuenta fallara por dentro, con lo de
  // esta tablet; y si tambien fallara, sin propuesta: la caja se abre igual escribiendo con cuanto empieza.
  let prop = null;
  try { prop = N.propuestaInicio(filasConDiaDelFin(), S.meta.vivo, hoy()); }
  catch (e) { try { prop = N.propuestaInicio(S.filas, S.meta.vivo, hoy()); } catch (e2) { prop = null; } }
  const monto = importe('Con cuánto empieza', prop ? prop.monto : ''), nota = textoLibre('Solo si no es lo mismo'), op = operacion({ libre: true });
  monto.id = 'cajaMonto'; nota.id = 'cajaNota';
  hoja('Abrir la caja', [
    el('p', { class: 'pie', id: 'cajaPropuesta', text: prop ? 'El último fin de caja (' + fechaBonita(prop.dia) + ') fue de ' + pesos(prop.fin) +
      (prop.despues ? ' y después de contarla ' + (prop.despues > 0 ? 'entraron ' : 'salieron ') + pesos(Math.abs(prop.despues)) + ' en efectivo: debe haber ' + pesos(prop.monto) : '') +      // (30/12, CP)
      '. Cuenta el efectivo: si es eso, guarda; si no, escribe lo que hay y una nota.' :
      'No hay un fin de caja anterior en esta tablet ni en el servidor. Cuenta el efectivo y escribe con cuánto empieza.' }),
    campo('Efectivo al empezar', monto), campo('Nota', nota),
    acciones('Abrir la caja', () => op(ctx => N.caja(ctx, { tipo: 'INICIO', monto: monto.value, propuesto: prop ? prop.monto : '', conDespues: !!(prop && prop.despues), notas: nota.value }), r => 'Caja abierta con ' + pesos(r.filas[0].monto)))]);
}
async function cerrarCaja() {
  if (S.guardando || S.mirandoCaja) return;
  S.mirandoCaja = true;
  try { if (enRed()) await bajar(false, 8000); } finally { S.mirandoCaja = false; }
  fCajaFin();
}
function fCajaFin() {
  const ec = cajaHoy(), contado = importe('Lo que hay en la caja'), nota = textoLibre('Si no cuadra, por qué'), op = operacion({ libre: true }), vista = el('div', { id: 'arqueo' });
  contado.id = 'cajaContado'; nota.id = 'cajaNota';
  let avisado = null;                       // el contado con el que ya se dijo que no cuadra: el segundo toque cierra
  const otra = hayOtraTablet(), dt = S.meta.diaTraido, alDia = !!(dt && dt.dia === hoy() && Date.now() - dt.ms < 120000);
  const ca = ec.cerrada ? cierreAtrasadoHoy() : null;      // (30/12, CP) al corregir el cierre: lo que se movio en efectivo despues de contar
  const pintar = () => {
    const a = arqueoHoy(contado.value); vaciar(vista);
    const dato = (x, y, fuerte) => vista.appendChild(el('div', { class: 'dato2' + (fuerte ? ' fuerte' : '') }, [el('span', { text: x }), el('span', { text: y })]));
    dato('Inicio de caja', a.inicio === '' ? 'sin abrir' : pesos(a.inicio));
    dato('Cobrado en efectivo (ventas, abonos, entregas, cambios y devoluciones)', pesos(a.efectivo));
    if (a.entradas) dato('Entradas de efectivo', pesos(a.entradas));
    if (a.salidas) dato('Salidas de efectivo', '− ' + pesos(a.salidas));
    dato('Debe haber', pesos(a.esperado), true);
    if (contado.value.trim() !== '' && a.contado !== '') dato(a.cuadra ? 'Cuadra' : a.diferencia < 0 ? 'Faltan' : a.diferencia > 0 ? 'Sobran' : 'Sin inicio no se puede decir', a.cuadra ? '✓' : pesos(Math.abs(a.diferencia)), true);
  };
  contado.addEventListener('input', pintar);
  hoja(ec.cerrada ? 'Corregir el cierre de caja' : 'Cerrar la caja', [
    el('p', { class: 'pie', text: 'Cuenta el efectivo de la caja y escribe lo que hay.' + (ec.cerrada ? ' Ya hay un cierre de las ' + ec.fin.hora.slice(0, 5) + ' con ' + pesos(ec.fin.monto) + ': vale el último.' : '') }),
    !ec.abierta ? el('div', { class: 'franja ambar' }, [el('span', { text: 'Hoy no se abrió la caja: lo que debe haber no cuenta el inicio.' })]) : null,
    ca ? el('div', { class: 'franja ambar', id: 'cierreAtrasado' }, [el('span', { text: textoCierreAtrasado(ca) })]) : null,
    otra ? el('div', { class: 'franja ' + (alDia ? 'azul' : 'ambar'), id: 'arqueoOtra' }, [el('span', { text: alDia ? 'Con lo de la otra tablet hasta las ' + String(dt.hora || '').slice(11, 16) + '.' :
      'No se pudo traer ahora lo de la otra tablet: lo que debe haber puede no llevar lo suyo. La caja de la tienda la revisa gerencia.' })]) : null,
    otra && alDia && dt.truncada ? el('div', { class: 'franja ambar', id: 'arqueoCortado' }, [el('span', { text: 'Hoy hay más de 400 filas en la tienda y solo se trajeron 400: lo que debe haber puede no llevar todo lo de la otra tablet. La caja de la tienda la revisa gerencia.' })]) : null,
    vista, campo('Contado', contado), campo('Nota', nota),
    acciones(ec.cerrada ? 'Guardar el cierre' : 'Cerrar la caja', async () => {
      const a = arqueoHoy(contado.value);
      if (contado.value.trim() === '' || a.contado === '') { enHoja('Falta lo contado en la caja.'); return; }
      if (a.inicio !== '' && !a.cuadra && avisado !== a.contado) {
        avisado = a.contado;
        enHoja('No cuadra: ' + (a.diferencia < 0 ? 'faltan ' : 'sobran ') + pesos(Math.abs(a.diferencia)) + '. Cuenta otra vez. Si es así, escribe por qué en la nota y toca otra vez para cerrar.');
        return;
      }
      await op(ctx => N.caja(ctx, { tipo: 'FIN', monto: contado.value, notas: nota.value }), r => 'Caja cerrada con ' + pesos(r.filas[0].monto));
    })]);
  pintar();
}

// --------------------------------------------------------------------------- el dia (W3): la copia de lo guardado
function fCopia() {
  let que = 'pendientes', c = null;
  const info = el('p', { class: 'pie', id: 'copiaInfo' }), area = el('textarea', { id: 'copiaTexto', readonly: true, rows: '5', 'aria-label': 'La copia' });
  const hacer = () => {
    c = N.copia(S.filas, { tienda: S.cfg.tienda, dispositivo: S.cfg.dispositivo, marca: marca() }, que, Date.now());
    area.value = c.texto;
    info.textContent = c.n + ' fila(s) en la copia' + (que === 'todo' ? ' (lo de los últimos ' + DIAS_EN_MEMORIA + ' días; ' + c.porMandar + ' sin mandar)' : ' (lo que no está mandado)') + '.';
  };
  const copiar = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(c.texto); ok = true; } catch (e) { try { area.focus(); area.select(); ok = document.execCommand('copy'); } catch (x) { ok = false; } }
    aviso(ok ? 'Copiado: pégalo en un mensaje para gerencia' : 'No se pudo copiar sola: mantén el dedo sobre el texto y elige Copiar', 6000);
  };
  const archivo = () => {
    try {
      const u = URL.createObjectURL(new Blob([c.texto], { type: 'application/json' })), a = el('a', { href: u, download: c.nombre });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      aviso('Guardado en los archivos de la tablet: ' + c.nombre, 6000);
    } catch (e) { aviso('Esta tablet no deja guardar el archivo: usa Copiar'); }
  };
  hoja('Copia de lo guardado', [
    el('p', { class: 'pie', text: 'Lo que esta tablet tiene guardado, en un texto, para sacarlo por otro camino si un día no se puede mandar. No borra ni cambia nada. Lleva los nombres y teléfonos de los apartados: es solo para gerencia.' }),
    campo('Qué va en la copia', chips(['Lo que no está mandado', 'Todo'], v => { que = v === 'Todo' ? 'todo' : 'pendientes'; hacer(); }, 'Lo que no está mandado')),
    info, area,
    el('div', { class: 'acciones' }, [
      el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja }),
      window.__extremoLocal ? null : el('button', { type: 'button', id: 'copiaArchivo', text: 'Guardar archivo', onclick: archivo }),
      el('button', { type: 'button', class: 'primario', id: 'copiaCopiar', text: 'Copiar', onclick: copiar })])]);
  hacer();
}

// ----------------------------------------------------------------------------------------- ver y anular un ticket
function verTicket(id) {
  // (David, 22/12) un ticket de un dia anterior de la semana solo se mira: ni se anula ni se le anade nada (como en la supervision)
  const otroDia = viendoOtroDia(), soloVer = SOLO_VER || otroDia;
  const t = resumenVista().tickets.find(x => x.ticket === id); if (!t) return;
  const notasVer = l => cobroVer(t) ? N.sinMarcaCobro(l.notas) : (l.notas || '');      // (29/12) quien la cobro se dice abajo, una vez
  // (SUP; David, 21/12) en la supervision cada linea lleva delante su codigo, o la marca de que se vendio sin codigo (y el escrito a mano, si lo hay)
  const filas = t.lineas.map(l => { const cv = SOLO_VER ? codigoVer(l) : null; return el('div', { class: 'dato2' }, [
    el('span', {}, [chipProv(N.proveedorDe(l, S.cat)), cv && cv.sin ? el('span', { class: 'sincod', text: 'SIN CÓDIGO' }) : null,
      cv && cv.cod ? el('span', { class: 'cods', text: (cv.sin ? 'escrito: ' : '') + cv.cod + ' · ' }) : null,
      (l.tipo === M.TIPO.VENTA ? '' : l.tipo + ' · ') + (l.prenda || l.folio || '') + (l.cantidad > 1 ? ' × ' + l.cantidad : '') +
      (l.descuento ? (SOLO_VER ? ' (precio ' + pesos(l.precio) + (l.cantidad > 1 ? ' c/u' : '') + ', descuento ' + pesos(l.descuento) + ')' : ' (desc. ' + pesos(l.descuento) + ')') : '') +      // (David, 21/12) en la supervision: de que fue el descuento
      (l.pago ? ' · ' + M.verPago(l.pago) : '') + (notasVer(l) ? ' · ' + notasVer(l) : '')]), el('span', { text: pesos(l.monto) })]); });
  const puede = soloVer ? { ok: false, porque: 'es solo para ver' } : N.puedeAnular(S.filas, id, hoy(), anulGHoy()), motivo = textoLibre('Por qué se anula'), op = operacion();
  const anular = el('div', { class: 'oculto' }, [campo('Motivo', motivo),
    acciones('Anular el ticket', () => op(ctx => N.anula(ctx, { ticket: id, motivo: motivo.value }, N.puedeAnular(S.filas, id, hoy(), anulGHoy())), 'Ticket ' + t.etiqueta + ' anulado'))]);
  hoja('Ticket ' + t.etiqueta + ' · ' + t.hora.slice(0, 5), [
    otroDia && !SOLO_VER ? el('p', { class: 'pie', id: 'ticketOtroDia', text: 'Del ' + fechaBonita(diaVista()) + ': solo para ver.' }) : null,
    t.anulado ? el('div', { class: 'franja ambar' }, [el('span', { text: 'ANULADO: ' + (t.motivo || '') })]) : null,
    el('div', {}, filas), el('div', { class: 'dato2 fuerte', id: 'ticketTotal' }, [el('span', { text: 'Total' + (t.piezas ? ' · ' + t.piezas + ' pz' : '') }), el('span', { text: pesos(t.total) })]),      // (David, 1/1) con sus piezas
    el('p', { class: 'pie', id: 'ticketDeQuien', text: (cobroVer(t) ? 'Venta de ' + t.vendedora + ' · la cobró ' + cobroVer(t) : t.vendedora) + (t.cliente.genero ? ' · ' + [t.cliente.genero, t.cliente.nacionalidad, t.cliente.edad].join(', ') : '') +
      (t.lineas.some(l => l.folio) ? ' · folio ' + t.lineas.find(l => l.folio).folio : '') + (soloVer ? '' : ' · ' + (t.pendientes ? 'por mandar' : 'mandado')) }),
    soloVer ? null : anular,      // (SUP) en la supervision un ticket solo se mira
    el('div', { class: 'acciones', id: 'ticketBotones' }, [
      el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja }),
      !soloVer && N.ticketsParaAnadir({ tickets: [t] }).length ? el('button', { type: 'button', id: 'btnAnadirAEste', text: 'Añadir a este ticket', onclick: () => {
        S.fijo = t; cerrarHoja(); verVista('vHoy'); pintarTicket(); aviso('Lo que cobres ahora se añade al ticket ' + t.etiqueta, 4000); $('caja').focus();
      } }) : null,
      t.anulado || soloVer ? null : el('button', { type: 'button', class: 'peligro', id: 'btnAnular', text: 'Anular', onclick: () => {
        if (!puede.ok) { enHoja('No se puede anular: ' + puede.porque + '.'); return; }
        ver(anular, true); ver($('ticketBotones'), false); motivo.focus();
      } })])]);
}
function escribirClave() {
  const inp = el('input', { type: 'password', autocomplete: 'off' });
  hoja('La clave de la tienda', [el('p', { class: 'pie', text: 'La da gerencia. Lo que está guardado en esta tablet se manda en cuanto la clave valga.' }), campo('Clave', inp),
    acciones('Guardar la clave', async () => {
      const k = inp.value.trim();
      if (k.length < 24) { enHoja('La clave tiene 24 letras o más: mírala bien.'); return; }
      S.cfg.clave = k; S.meta.cfg = S.cfg;
      try { await DB.metaSet({ cfg: S.cfg }); } catch (e) { enHoja('No se pudo guardar la clave en esta tablet.'); return; }
      S.parado = false; S.error = ''; cerrarHoja(); pintarFranjas();
      await mandar(true); bajar(true);
    })]);
}
