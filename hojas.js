// hojas.js - las hojas de la pantalla: cobrar, lo de MAS (apartado, abono, entrega, cambio, devolucion, mover, retiro, sin
// codigo, efectivo), ver y anular un ticket, y las del dia (W3): mi turno, abrir y cerrar la caja y la copia de lo guardado. Cada una arma lo que la vendedora puso y se lo da al nucleo: el nucleo dice
// que falta o devuelve las filas; aqui se guardan (todas o ninguna) y se avisa.
'use strict';

// ----------------------------------------------------------------------------------------------- piezas de una hoja
function hoja(titulo, nodos) {
  const h = $('hoja'); vaciar(h);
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
function campo(etq, control) { return el('div', {}, [el('label', { text: etq }), control]); }
function chips(opciones, alElegir, actual) {
  const caja = el('div', { class: 'chips' });
  opciones.forEach(o => {
    const b = el('button', { type: 'button', text: o, class: o === actual ? 'sel' : '' });
    b.addEventListener('click', () => { caja.querySelectorAll('button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); alElegir(o); });
    caja.appendChild(b);
  });
  return caja;
}
function selector(opciones, vacio, actual) {
  const s = el('select');
  s.appendChild(el('option', { value: '', text: vacio }));
  opciones.forEach(o => { const op = el('option', { value: o, text: o }); if (o === actual) op.selected = true; s.appendChild(op); });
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
function operacion() {
  let ctxFijo = null;
  return async function (armar, textoOk, antesDePintar) {
    if (!S.vendedora) { enHoja('Falta saber quién vende: elige tu nombre arriba.'); return false; }
    const ctx = ctxFijo || ctxAhora(), r = armar(ctx);
    if (!r.ok) { enHoja(r.texto); return false; }
    ctxFijo = ctx;
    if (!(await guardar(r, ctx))) { enHoja('No se guardó. Inténtalo otra vez.'); return false; }
    cerrarHoja();
    if (antesDePintar) antesDePintar(r);
    aviso(typeof textoOk === 'function' ? textoOk(r) : textoOk, 4500);
    pintarTodo(); mandar();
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
  const mixto = el('div', { class: 'oculto', id: 'mixto' }), masCaja = el('div', { class: 'oculto', style: 'margin-top:10px' });
  const partes = () => filas.map(f => ({ forma: f.s.value, monto: f.i.value.trim() }));
  const rehacer = () => {
    let t = 0; partes().forEach(x => { const m = N.num(x.monto); if (m > 0) t += m; });
    suma.textContent = 'Suman ' + pesos(M.red2(t)) + ' de ' + pesos(total);
  };
  for (let k = 0; k < 3; k++) {
    const s = selector(todas, k < 2 ? 'Forma ' + (k + 1) : 'Forma 3 (si hay)'), i = importe('Monto ' + (k + 1));
    s.addEventListener('change', rehacer); i.addEventListener('input', rehacer);
    filas.push({ s, i });
    mixto.appendChild(el('div', { class: 'dos', style: 'margin-top:8px' }, [s, i]));
  }
  filas[0].i.addEventListener('input', () => {      // la segunda parte, lo que falta
    const m = N.num(filas[0].i.value);
    if (m > 0 && m < total && !filas[2].i.value.trim()) filas[1].i.value = String(M.red2(total - m));
    rehacer();
  });
  mixto.appendChild(suma);
  masCaja.appendChild(chips(mas, v => { p.forma = v; }));
  const ops = prim.concat(hayMixto ? ['Mixto'] : []).concat(mas.length ? ['Más formas'] : []);
  p.nodo = el('div', { id: 'pago' }, [campo(etq || 'Forma de pago', chips(ops, v => {
    ver(mixto, v === 'Mixto'); ver(masCaja, v === 'Más formas');
    p.forma = v === 'Más formas' ? '' : v; rehacer();
  })), masCaja, mixto]);
  p.valor = () => ({ forma: p.forma, partes: p.forma === 'Mixto' ? partes() : [] });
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
  hoja('Cobrar ' + pesos(total), [
    fijo ? el('p', { class: 'pie', text: 'Se añade al ticket ' + fijo.etiqueta + ': es la misma clienta y sus datos se copian.' }) : c.nodo,
    p.nodo, campo('Observación', obs),
    acciones('Cobrar ' + pesos(total), () => op(ctx => N.venta(ctx, {
      lineas: S.ticket.map(l => ({ codigo: l.sinCodigo ? (l.codigoEscrito || '') : l.codigo, prenda: l.prenda, cantidad: l.cantidad, precio: l.precio,
                                   descuento: l.descuento, notas: l.notas, proveedor: l.proveedor })),
      pago: p.valor(), cliente: fijo ? fijo.cliente : c.datos(), obs: obs.value, nticket: resumenHoy().siguienteTicket,
      ticket: fijo ? { id: fijo.ticket, nticket: fijo.nticket, lineas: Math.max.apply(null, fijo.lineas.map(l => Number(l.linea) || 0)), cliente: fijo.cliente } : null
    }), r => 'Guardado: ticket ' + marca() + '-' + r.nticket + ' · ' + pesos(r.total), () => { S.ticket = []; S.fijo = null; }))]);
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
  items.push(['Entrada o salida de efectivo', 'dinero que entra o sale de la caja sin ser una venta', fEfectivo]);
  items.push(['Mi turno', 'entrada, pausa, regreso y salida', fTurno]);
  items.push(['La caja', 'abrirla al empezar y cerrarla con su arqueo', () => { cerrarHoja(); if (cajaHoy().abierta) cerrarCaja(); else abrirCaja(); }]);
  items.push(['Renovar el catálogo', 'baja lo último publicado (con red)', () => { cerrarHoja(); bajar(true); }]);
  items.push(['Inventario (gerencia)', 'llegadas y traspasos escaneando; pide la clave de gerencia', () => { cerrarHoja(); invEntrar(); }]);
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
      anticipo: ant.value, forma: p.valor().forma, nticket: resumenHoy().siguienteTicket, cuenta: resumenHoy().siguienteApartado }),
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
    acciones('Abonar', () => op(ctx => N.abono(ctx, { apartado: f.de(), monto: monto.value, forma: p.valor().forma, nticket: resumenHoy().siguienteTicket, obs: obs.value }),
      r => 'Abono guardado: ' + pesos(r.total)))]);
}
function fEntrega() {
  const f = selFolio(false), info = el('div', { class: 'pie' }), p = formaDePago('Forma de pago del saldo', false), obs = textoLibre('Opcional'), op = operacion();
  f.s.addEventListener('change', () => {
    const x = f.de();
    info.textContent = x ? 'Saldo: ' + pesos(x.saldo) + (x.saldo > 0 ? ' (se cobra exacto)' : ' (ya está pagado: no se cobra nada)') : '';
    ver(p.nodo, !x || x.saldo > 0);
  });
  hoja('Entrega', [el('p', { class: 'pie', text: 'La clienta se lleva su apartado.' }), campo('Folio', f.s), info, p.nodo, campo('Observación', obs),
    acciones('Entregar', () => op(ctx => N.entrega(ctx, { apartado: f.de(), forma: p.valor().forma, nticket: resumenHoy().siguienteTicket, obs: obs.value }),
      r => 'Entrega guardada' + (r.total > 0 ? ': se cobró ' + pesos(r.total) : '')))]);
}
function fCambio() {
  const r = lineaPrenda('La prenda que regresa', true, 'Lo que pagó por pieza'), l = lineaPrenda('La que se lleva', false);
  const c = clienteCampos(null), p = formaDePago('Forma de pago de la diferencia', false), dif = el('div', { class: 'franja azul', id: 'cambioDif' }), obs = textoLibre('Opcional'), op = operacion();
  const armar = ctx => N.cambio(ctx, { devuelve: [r.datos()], lleva: [l.datos()], forma: p.valor().forma, cliente: c.datos(), nticket: resumenHoy().siguienteTicket, obs: obs.value });
  const pintar = () => {
    vaciar(dif);
    if (!(r.a && l.a)) { dif.appendChild(el('span', { text: 'Elige las dos prendas para ver la diferencia.' })); ver(p.nodo, true); return; }
    const x = armar(ctxAhora()).diferencia || 0;
    dif.appendChild(el('span', { text: 'Diferencia: ' + pesos(x) + (x > 0 ? ' (la paga la clienta)' : x < 0 ? ' (se le devuelve a la clienta)' : ' (parejo: sin forma de pago)') }));
    ver(p.nodo, x !== 0);
  };
  r.alCambiar = pintar; l.alCambiar = pintar;
  hoja('Cambio', [r.nodo, l.nodo, dif, c.nodo, p.nodo, campo('Observación', obs),
    acciones('Cambiar', () => op(armar, x => 'Cambio guardado' + (x.diferencia ? ': diferencia ' + pesos(x.diferencia) : '')))]);
  pintar();
}
function fDevolucion() {
  const r = lineaPrenda('La prenda que regresa', true, 'Lo que pagó por pieza'), p = formaDePago('Cómo se le devuelve el dinero', false), obs = textoLibre('Opcional'), op = operacion();
  hoja('Devolución (sin cambio)', [r.nodo, p.nodo, campo('Observación', obs),
    acciones('Devolver', () => op(ctx => N.devolucion(ctx, { lineas: [r.datos()], forma: p.valor().forma, nticket: resumenHoy().siguienteTicket, obs: obs.value }),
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
function fEfectivo() {
  let tipo = '';
  const mon = importe('Monto'), con = textoLibre('Para qué'), det = textoLibre('Opcional'), op = operacion();
  hoja('Entrada o salida de efectivo', [
    el('p', { class: 'pie', text: 'Dinero que entra o sale de la caja sin ser una venta. Cuenta en el efectivo esperado al cerrar.' }),
    campo('Qué es', chips(['Entrada', 'Salida'], v => { tipo = v; })), campo('Monto', mon), campo('Concepto', con), campo('Detalle', det),
    acciones('Anotar', () => op(ctx => N.efectivo(ctx, { tipo, monto: mon.value, concepto: con.value, detalle: det.value }), () => tipo + ' de efectivo anotada'))]);
}

// ------------------------------------------------------------------------------------------ el dia (W3): mi turno
const PASO_TXT = { ENTRADA: 'Marcar mi entrada', PAUSA: 'Salir a pausa', REGRESO: 'Volver de la pausa', SALIDA: 'Marcar mi salida' };
const PASO_HECHO = { ENTRADA: 'Entrada marcada', PAUSA: 'Pausa marcada', REGRESO: 'Regreso marcado', SALIDA: 'Salida marcada' };
function fTurno() {
  if (!S.vendedora) { elegirVendedora(); return; }
  const nombre = S.vendedora.nombre, e = turnoDe(nombre), pasos = N.pasosDeTurno(e), op = operacion();
  const marcas = N.marcasDeTurno(S.filas, nombre, hoy()), ec = cajaHoy();
  const botones = pasos.map(p => alTocar(el('button', { type: 'button', class: 'primario', 'data-paso': p, text: PASO_TXT[p] }),
    () => op(ctx => N.turno(ctx, p, turnoDe(nombre)), r => PASO_HECHO[p] + ': ' + r.filas[0].hora.slice(0, 5))));
  hoja(nombre, [
    el('p', { id: 'turnoEstado', text: nombre + ': ' + textoTurno(e) + '.' }),
    e.deOtroDia ? el('div', { class: 'franja ambar' }, [el('span', { text: 'Ese turno quedó abierto: no se cierra solo. Marca tu salida ahora si sigues aquí, o tu entrada de hoy; la hora que falte la pone gerencia.' })]) : null,
    marcas.length ? el('p', { class: 'pie', id: 'turnoMarcas', text: 'Hoy: ' + marcas.map(m => m.hora.slice(0, 5) + ' ' + m.tipo.toLowerCase()).join(' · ') }) : null,
    el('div', { class: 'menu', id: 'turnoPasos' }, botones),
    (pasos.indexOf('SALIDA') >= 0 && ec.abierta && !ec.cerrada) ? el('p', { class: 'pie', text: 'La caja de hoy sigue abierta: si eres la última en salir, ciérrala antes.' }) : null,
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
  try { if (enRed() && !cajaHoy().abierta) await bajar(false, 8000); } finally { S.mirandoCaja = false; }
  const ec = cajaHoy();
  if (ec.abierta) { aviso('La caja de hoy ya está abierta' + (ec.inicio.aqui ? '' : ' (la abrió la otra tablet)') + ': ' + pesos(ec.inicio.monto), 5000); pintarTodo(); return; }
  fCajaInicio();
}
function fCajaInicio() {
  const prop = N.propuestaInicio(S.filas, S.meta.vivo, hoy());
  const monto = importe('Con cuánto empieza', prop ? prop.monto : ''), nota = textoLibre('Solo si no es lo mismo'), op = operacion();
  monto.id = 'cajaMonto'; nota.id = 'cajaNota';
  hoja('Abrir la caja', [
    el('p', { class: 'pie', id: 'cajaPropuesta', text: prop ? 'El último fin de caja (' + fechaBonita(prop.dia) + ') fue de ' + pesos(prop.monto) + '. Cuenta el efectivo: si es eso, guarda; si no, escribe lo que hay y una nota.' :
      'No hay un fin de caja anterior en esta tablet ni en el servidor. Cuenta el efectivo y escribe con cuánto empieza.' }),
    campo('Efectivo al empezar', monto), campo('Nota', nota),
    acciones('Abrir la caja', () => op(ctx => N.caja(ctx, { tipo: 'INICIO', monto: monto.value, propuesto: prop ? prop.monto : '', notas: nota.value }), r => 'Caja abierta con ' + pesos(r.filas[0].monto)))]);
}
async function cerrarCaja() {
  if (S.guardando || S.mirandoCaja) return;
  S.mirandoCaja = true;
  try { if (enRed()) await bajar(false, 8000); } finally { S.mirandoCaja = false; }
  fCajaFin();
}
function fCajaFin() {
  const ec = cajaHoy(), contado = importe('Lo que hay en la caja'), nota = textoLibre('Si no cuadra, por qué'), op = operacion(), vista = el('div', { id: 'arqueo' });
  contado.id = 'cajaContado'; nota.id = 'cajaNota';
  let avisado = null;                       // el contado con el que ya se dijo que no cuadra: el segundo toque cierra
  const otra = hayOtraTablet(), dt = S.meta.diaTraido, alDia = !!(dt && dt.dia === hoy() && Date.now() - dt.ms < 120000);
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
  const t = resumenHoy().tickets.find(x => x.ticket === id); if (!t) return;
  const filas = t.lineas.map(l => el('div', { class: 'dato2' }, [
    el('span', {}, [chipProv(N.proveedorDe(l, S.cat)), (l.tipo === M.TIPO.VENTA ? '' : l.tipo + ' · ') + (l.prenda || l.folio || '') + (l.cantidad > 1 ? ' × ' + l.cantidad : '') + (l.descuento ? ' (desc. ' + pesos(l.descuento) + ')' : '') +
      (l.pago ? ' · ' + l.pago : '') + (l.notas ? ' · ' + l.notas : '')]), el('span', { text: pesos(l.monto) })]));
  const puede = N.puedeAnular(S.filas, id, hoy()), motivo = textoLibre('Por qué se anula'), op = operacion();
  const anular = el('div', { class: 'oculto' }, [campo('Motivo', motivo),
    acciones('Anular el ticket', () => op(ctx => N.anula(ctx, { ticket: id, motivo: motivo.value }, N.puedeAnular(S.filas, id, hoy())), 'Ticket ' + t.etiqueta + ' anulado'))]);
  hoja('Ticket ' + t.etiqueta + ' · ' + t.hora.slice(0, 5), [
    t.anulado ? el('div', { class: 'franja ambar' }, [el('span', { text: 'ANULADO: ' + (t.motivo || '') })]) : null,
    el('div', {}, filas), el('div', { class: 'dato2 fuerte' }, [el('span', { text: 'Total' }), el('span', { text: pesos(t.total) })]),
    el('p', { class: 'pie', text: t.vendedora + (t.cliente.genero ? ' · ' + [t.cliente.genero, t.cliente.nacionalidad, t.cliente.edad].join(', ') : '') +
      (t.lineas.some(l => l.folio) ? ' · folio ' + t.lineas.find(l => l.folio).folio : '') + ' · ' + (t.pendientes ? 'por mandar' : 'mandado') }),
    anular,
    el('div', { class: 'acciones', id: 'ticketBotones' }, [
      el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja }),
      t.anulado ? null : el('button', { type: 'button', class: 'peligro', id: 'btnAnular', text: 'Anular', onclick: () => {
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
