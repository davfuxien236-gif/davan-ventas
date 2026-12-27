// inventario.js - INVENTARIO POR ESCANEO (gerencia). Claude, 22/11/2026.
// Gerencia escanea (o escribe) codigos y pone cantidades: LA LISTA. Al acabar dice que fue (una llegada a una zona, o un
// traspaso de una zona a otra) y lo confirma viendo el total: EL MOVIMIENTO. Se guarda en el aparato y se manda aparte
// (registrar primero). El servidor lo pasa a las filas de la captura rapida y el director las aplica: esta pantalla no
// toca ninguna existencia; solo ensena despues si quedo aplicado o por revisar. Las reglas estan en nucleo.js (inv...).
// Solo se ve en un aparato que tenga puesta la CLAVE DE GERENCIA (ademas de la de su tienda): Mas -> Inventario.
'use strict';

const INV_RECORDAR = 60;                                   // movimientos acabados que el aparato recuerda (los vivos, siempre)
const invMismoMs = () => window.__invMismoMs || 1200;      // la misma etiqueta cuenta otra vez solo si dejo de verse este rato
// cada cuanto se pregunta por lo que esta en la cola del director: seguido al principio y menos si tarda (nucleo: invCadaCuanto)
// (las simulaciones ponen window.__invCadaMs: reciben el ritmo que tocaba y devuelven el suyo, mas corto)
const invCadaMs = cola => { const ms = N.invCadaCuanto(cola, Date.now()) || 20000; return window.__invCadaMs ? window.__invCadaMs(ms) : ms; };

function invDatos() {
  if (!S.inv) { const g = S.meta.inv || {}; S.inv = { borrador: Array.isArray(g.borrador) ? g.borrador : [], movs: Array.isArray(g.movs) ? g.movs : [], rec: g.rec || null, camino: g.camino || null }; }
  return S.inv;
}
const invVivo = m => m.estado === 'pendiente' || m.estado === 'enviada';
// lo de Inventario se guarda entero y de una vez (la lista y los movimientos): o queda todo, o queda como estaba
async function invGuardar() {
  const I = invDatos();
  let acabados = 0;
  I.movs = I.movs.filter(m => invVivo(m) || ++acabados <= INV_RECORDAR);
  const g = { borrador: I.borrador, movs: I.movs, rec: I.rec || null, camino: I.camino || null };      // (W4) rec: el traspaso que se esta recibiendo; camino: lo ultimo bajado de 'enCamino'
  await DB.metaSet({ inv: g });
  S.meta.inv = g;
}
function invZonasAqui() { return N.invZonas(S.meta.zonas, tiendaInfo().region); }
// (W4, 23/11) el Conteo solo se ofrece si el extremo dice que lo sabe ('tipos' del paquete): si no, se contaria una zona para nada
const invSabeConteo = () => N.invSabe(S.meta.tipos, N.INV.CONTEO);
// de quien es la clave de gerencia de este aparato: lo dice el servidor en cada respuesta (una clave por gerente)
async function invDeQuien(r) {
  if (!r || !S.cfg) return;
  // (W4.0) en modo lista el gerente es el de la fila del aparato: si el servidor dice otro (David lo cambio), el aparato se entera aqui, y lo
  // que tenia registrado con el de antes deja de ser suyo (ni se manda ni se pregunta, como con otra clave)
  const l = listaAqui(), g = r.gerente ? String(r.gerente) : '';
  if (l && g && g !== l.gerente && (r.ok || r.error === 'sinGerente')) {
    S.meta.lista = { venta: l.venta, gerente: g };
    try { await DB.metaSet({ lista: S.meta.lista }); } catch (e) {}
    alCambiarPermisos();
  }
  if (!r.ok || !r.gerente || r.gerente === S.cfg.gerente) return;
  S.cfg.gerente = String(r.gerente); S.meta.cfg = S.cfg;
  try { await DB.metaSet({ cfg: S.cfg }); } catch (e) {}
  if (!$('vInv').classList.contains('oculto')) $('invQuien').textContent = invGerente() ? 'Gerente: ' + invGerente() : '';      // (W4.0) el letrero, al momento
}
// (W4.0) CON QUE ENTRA ESTE APARATO A INVENTARIO: en modo lista, con el gerente que David le puso en su lista (no hay clave); si no,
// con la clave de gerencia guardada (o el texto fijo del modo prueba). '' = no entra.
const invCred = () => { if (!S.cfg) return ''; const l = listaAqui(); return l ? N.claveDeLista(l.gerente) : (S.cfg.claveG || ''); };
// lo que va en el cuerpo de las llamadas de inventario: fuera del modo lista, la clave de gerencia; en modo lista, de que gerente cree ser
// el aparato (asi, si David se lo cambio y el aparato aun no lo sabe, un servidor que lo mire no escribe nada en el archivo del otro)
const invCuerpoG = () => { const l = listaAqui(); return l ? { gerente: l.gerente } : (S.cfg.claveG ? { claveG: S.cfg.claveG } : {}); };
// (W3.5) cada movimiento es de la clave con la que se registro: con otra clave ni se manda ni se pregunta por el
// (W4.0) en modo lista, del gerente del aparato: con otro gerente, igual que con otra clave
const invK = () => { const c = invCred(); return c ? N.invHuella(c) : ''; };
const invGerente = () => { const l = listaAqui(); return l ? (l.gerente || '') : ((S.cfg && S.cfg.gerente) || ''); };      // (22/12) en modo lista manda su fila: sin gerente en la lista, ninguno (no el que recordaba)
const invMio = m => N.invEsDe(m, invK());
const invAjenos = () => invDatos().movs.filter(m => invVivo(m) && !invMio(m));
// de los de otra clave, los que quien esta delante puede hacer suyos: solo lo que seguro no llego al servidor
const invAdoptables = () => invAjenos().filter(m => m.estado === 'pendiente' && N.invPuedeVolver(m));
function invPorMandar() { return invDatos().movs.filter(m => m.estado === 'pendiente' && invMio(m)).length; }
// los de la version anterior no llevan su clave: se atan a la que tenga el aparato la primera vez que esta version los ve
async function invAtarViejos() {
  const k = invK(), sin = k ? invDatos().movs.filter(m => invVivo(m) && !m.kg) : [];
  if (!sin.length) return;
  sin.forEach(m => { m.kg = k; });
  try { await invGuardar(); } catch (e) {}
}

// ------------------------------------------------------------------------------------------------------- entrar
async function invEntrar() {
  if (!S.cfg) return;
  if (listaAqui()) {      // (W4.0) modo lista: sin clave; entra el aparato al que David le puso gerente
    if (!invCred()) { aviso('Este aparato no tiene gerente en la lista de David: pídeselo a él.', 6000); return; }
    verVista('vInv'); invAlVolver(); return;
  }
  if (!S.cfg.claveG && S.meta.sinClaves) {      // (W3.2) modo prueba: el servidor no pide la clave de gerencia; va el texto fijo y el servidor dice quien es
    S.cfg.claveG = N.SIN_CLAVE; delete S.cfg.gerente; S.meta.cfg = S.cfg;
    try { await DB.metaSet({ cfg: S.cfg }); } catch (e) { delete S.cfg.claveG; }
    if (S.cfg.claveG) { S.invParado = false; S.invError = ''; }
  }
  if (S.cfg.claveG) { verVista('vInv'); invAlVolver(); return; }
  invPedirClave();
}
function invPedirClave() {
  const inp = el('input', { type: 'password', autocomplete: 'off', id: 'invClave' });
  hoja('Inventario (gerencia)', [
    el('p', { class: 'pie', text: 'Para registrar llegadas y traspasos hace falta la clave de gerencia. Se queda guardada en este aparato.' }), campo('Clave de gerencia', inp),
    acciones('Guardar y entrar', async () => {
      const k = inp.value.trim();
      if (k.length < 24) { enHoja('La clave de gerencia tiene 24 letras o más: mírala bien.'); return; }
      const antes = S.cfg.claveG, quien = S.cfg.gerente;
      S.cfg.claveG = k; if (k !== antes) delete S.cfg.gerente;      // otra clave puede ser de otra persona: el nombre lo dira el servidor
      S.meta.cfg = S.cfg;
      try { await DB.metaSet({ cfg: S.cfg }); } catch (e) { S.cfg.claveG = antes; if (quien) S.cfg.gerente = quien; enHoja('No se pudo guardar la clave en este aparato.'); return; }
      S.invParado = false; S.invError = '';
      cerrarHoja(); verVista('vInv'); invMandar(true); invConsultar();
    })]);
}
function invQuitarClave() {
  const n = invDatos().movs.filter(invVivo).length;
  hoja('Quitar la clave de gerencia', [
    el('p', { text: 'Este aparato dejará de ver Inventario. Lo registrado no se borra' + (n ? ': hay ' + n + ' movimiento(s) sin acabar, que siguen su camino cuando se vuelva a poner la clave con la que se registraron.' : '.') }),
    acciones('Quitar la clave', async () => {
      const antes = S.cfg.claveG, quien = S.cfg.gerente;
      delete S.cfg.claveG; delete S.cfg.gerente; S.meta.cfg = S.cfg;
      try { await DB.metaSet({ cfg: S.cfg }); } catch (e) { S.cfg.claveG = antes; if (quien) S.cfg.gerente = quien; enHoja('No se pudo guardar en este aparato.'); return; }
      cerrarHoja();
      if (S.vendedora) { verVista('vHoy'); pintarTodo(); } else elegirVendedora();
    })]);
}

// ------------------------------------------------------------------------------------------------------ la lista
async function invCambiar(lista, nuevo) {
  const I = invDatos(), antes = I.borrador;
  I.borrador = lista; S.invNuevo = nuevo || '';
  try { await invGuardar(); } catch (e) { I.borrador = antes; aviso('No se pudo guardar la lista en este aparato'); }
  pintarInv();
}
// una lectura de la camara, o un codigo escrito: suma 1 (si no esta en el catalogo, entra marcado: no se registrara)
function invLeido(cod) {
  const k = codigoLimpio(cod);
  if (!k) return;
  if (invDatos().rec) return recLeido(k);      // (W4) recibiendo un traspaso: la lectura cuenta en su linea
  const a = M.buscar(S.cat, k), lista = N.invSumar(invDatos().borrador, k, 1, Date.now()), l = lista.filter(x => x.codigo === k)[0];      // (W4, contar) cada linea guarda cuando se toco
  aviso(a ? '+1 · ' + a.codigo + ' · ' + M.prendaDe(a) + ' · van ' + (l ? l.cantidad : 1) : k + ' no está en el catálogo', 1800);
  invPitar(!!a);
  return invCambiar(lista, k);
}
function invPitar(bien) {      // un pitido corto (si el aparato deja): agudo si entro, grave si no esta en el catalogo
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = S.invAudio || (S.invAudio = new C()), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = bien ? 880 : 220; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
    o.start(); o.stop(c.currentTime + (bien ? 0.08 : 0.25));
  } catch (e) {}
}
function invLinea(l) {
  const I = invDatos();
  const inp = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Cantidad de ' + l.codigo });
  inp.value = String(l.cantidad);
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('change', () => {
    const p = N.invPoner(I.borrador, l.codigo, inp.value.trim(), Date.now());
    if (!p.ok) { aviso('La cantidad es un número entero de 0 a 9999'); inp.value = String(l.cantidad); return; }
    invCambiar(p.lista);
  });
  const menos = el('button', { type: 'button', text: '−', 'aria-label': 'Una menos de ' + l.codigo, onclick: () => invCambiar(N.invSumar(I.borrador, l.codigo, -1, Date.now())) });
  const mas = el('button', { type: 'button', text: '+', 'aria-label': 'Una más de ' + l.codigo, onclick: () => invCambiar(N.invSumar(I.borrador, l.codigo, 1, Date.now())) });
  const que = el('div', { class: 'que' }, [l.enCatalogo ? l.codigo + ' · ' + l.prenda : l.codigo + ' · NO ESTÁ EN EL CATÁLOGO',
    el('small', { text: !l.enCatalogo ? 'No entra: primero su alta en la MATRIZ' : l.cantidad < 1 ? (invSabeConteo() ? 'En 0: solo vale en un conteo' : 'En 0: no entra') : (l.proveedor || '') })]);
  const quitar = el('button', { type: 'button', class: 'quitar', text: 'Quitar', onclick: () => invCambiar(N.invQuitar(I.borrador, l.codigo)) });
  return el('li', { class: (!l.enCatalogo ? 'sinalta' : l.cantidad < 1 ? 'cero' : '') + (S.invNuevo === l.codigo ? ' nuevo' : ''), 'data-c': l.codigo }, [el('div', { class: 'cant' }, [menos, inp, mas]), que, quitar]);
}
const invPl = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
function pintarInv() {
  const I = invDatos(), R = N.invResumen(I.borrador, S.cat), ul = $('invLista');
  $('invQuien').textContent = invGerente() ? 'Gerente: ' + invGerente() : '';
  ver($('invSalir'), !listaAqui() && !!(S.cfg && S.cfg.claveG && S.cfg.claveG !== N.SIN_CLAVE));      // (W4.0) en modo lista no hay clave que quitar; (W4.2) ni en modo prueba, que entra con el texto fijo
  if (I.rec) { pintarRec(); pintarInvMovs(); pintarInvFranjas(); return; }      // (W4)
  ver($('recCab'), false); ver($('recTodo'), false); ver($('recEmpezar'), true); ver($('invVaciar'), true);
  $('invRegistrar').textContent = 'Registrar…'; $('invTituloLista').textContent = 'La lista';
  vaciar(ul);
  R.lineas.slice().reverse().forEach(l => ul.appendChild(invLinea(l)));           // lo ultimo leido, arriba
  ver($('invVacio'), !R.lineas.length);
  $('invCuenta').textContent = R.lineas.length ? invPl(R.codigos, 'código', 'códigos') + ' · ' + invPl(R.piezas, 'pieza', 'piezas') +
    (R.sinAlta.length ? ' · ' + R.sinAlta.length + ' sin alta' : '') + (R.enCero.length ? ' · ' + R.enCero.length + ' en 0' : '') : '';
  $('invRegistrar').disabled = !(invSabeConteo() ? R.contables.length : R.validas.length); $('invVaciar').disabled = !R.lineas.length;      // (W4) una lista solo con ceros se puede registrar: como conteo (si el extremo sabe contar)
  pintarInvMovs(); pintarInvFranjas();
}

// ------------------------------------------------------------------------------- (W4) RECIBIR UN TRASPASO POR ESCANEO
// El gerente elige un traspaso que esta en camino, escanea lo que llego y dice en que zona entra. Solo se mandan las lineas
// tocadas; las demas siguen en camino. (W4.1) Lo que falta de una linea tocada TAMBIEN sigue en camino (se recibe despues, o en
// otra zona); lo que no llego se dice a proposito: el destino 'Perdida'.
async function recCambiar(lista, nuevo) {
  const I = invDatos(), antes = I.rec.lista;
  I.rec.lista = lista; S.invNuevo = nuevo || '';
  try { await invGuardar(); } catch (e) { I.rec.lista = antes; aviso('No se pudo guardar en este aparato'); }
  pintarInv();
}
function recLeido(k) {
  const I = invDatos(), a = M.buscar(S.cat, k), s = N.recSumar(I.rec.lista, k), l = s.lista.filter(x => x.codigo === String(k).toUpperCase())[0];
  if (s.que === 'no viene') { aviso(k + ' no viene en este traspaso: no cuenta aquí', 2500); invPitar(false); return; }
  if (s.que === 'de mas') { aviso('De ' + l.codigo + ' hay ' + l.enviadas + ' en camino y ya están todas: la pieza de más no entra aquí', 3000); invPitar(false); return; }
  aviso('+1 · ' + l.codigo + (a ? ' · ' + M.prendaDe(a) : '') + ' · van ' + l.recibidas + ' de ' + l.enviadas, 1800);
  invPitar(true);
  return recCambiar(s.lista, l.codigo);
}
function recLinea(l) {
  const I = invDatos(), a = M.buscar(S.cat, l.codigo), tocada = l.recibidas !== null && l.recibidas !== undefined && l.recibidas > 0;   // (W4.1) un 0 guardado por la version anterior es sin tocar
  const inp = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '–', 'aria-label': 'Recibidas de ' + l.codigo });
  inp.value = tocada ? String(l.recibidas) : '';
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('change', () => {
    const p = N.recPoner(I.rec.lista, l.codigo, inp.value.trim());
    if (!p.ok) { aviso('Recibidas: un número entero de 1 a ' + l.enviadas + ' (las que hay en camino); vacía, sin tocar'); inp.value = tocada ? String(l.recibidas) : ''; return; }
    recCambiar(p.lista);
  });
  const menos = el('button', { type: 'button', text: '−', 'aria-label': 'Una menos de ' + l.codigo, onclick: () => recCambiar(N.recSumar(I.rec.lista, l.codigo, -1).lista) });
  const mas = el('button', { type: 'button', text: '+', 'aria-label': 'Una más de ' + l.codigo, onclick: () => {
    const s = N.recSumar(I.rec.lista, l.codigo, 1);
    if (s.que) { aviso('De ' + l.codigo + ' hay ' + l.enviadas + ' en camino: no pueden llegar más'); return; }
    recCambiar(s.lista, l.codigo);
  } });
  const nQ = l.enviadas - l.recibidas;   // (W4.1) lo que no se marca sigue en camino; en singular cuando es una
  const estado = !tocada ? 'sin tocar: se queda en camino' : l.recibidas === l.enviadas ? 'completa' : (nQ === 1 ? 'queda 1 en camino' : 'quedan ' + nQ + ' en camino');
  const que = el('div', { class: 'que' }, [l.codigo + (a ? ' · ' + M.prendaDe(a) : ''), el('small', { text: 'En camino ' + l.enviadas + ' · ' + estado })]);
  const comp = el('button', { type: 'button', class: 'quitar', text: 'Llegó completa', onclick: () => recCambiar(N.recCompletar(I.rec.lista, l.codigo), l.codigo) });
  return el('li', { class: (!tocada ? 'cero' : '') + (S.invNuevo === l.codigo ? ' nuevo' : ''), 'data-c': l.codigo, 'data-r': tocada ? String(l.recibidas) : '' },      // (W4.1) la linea a medias ya no va en rojo: lo que falta sigue en camino
    [el('div', { class: 'cant' }, [menos, inp, mas]), que, comp]);
}
const recFecha = t => (/^\d{4}-\d{2}-\d{2}$/.test(String(t || '')) ? fechaBonita(t) : String(t || ''));
// (W4) de cuando es la lista: el extremo da 'AAAA-MM-DD HH:MM' (contrato v1 de RECIBIR, 2.1); otra cosa, tal cual
const recAl = t => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(t || '')); return m ? fechaBonita(m[1]) + ' ' + m[2] : String(t || ''); };
// (W4) quita el aviso de abajo si sigue diciendo eso (el 'Buscando...' cuando ya llego la respuesta)
function avisoQuita(empieza) { const a = $('aviso'); if (a && String(a.textContent || '').indexOf(empieza) === 0) ver(a, false); }
function pintarRec() {
  const I = invDatos(), rec = I.rec, R = N.recResumen(rec.lista), ul = $('invLista');
  vaciar(ul);
  rec.lista.forEach(l => ul.appendChild(recLinea(l)));            // en el orden del traspaso
  ver($('invVacio'), false);
  // (W4.1) cada numero con lo que cuenta: piezas marcadas, piezas de lineas tocadas que siguen en camino y lineas enteras que se quedan
  $('invCuenta').textContent = invPl(R.lineas.length, 'línea tocada', 'líneas tocadas') + ' de ' + rec.lista.length + ' · ' + (R.piezas === 1 ? '1 pieza marcada' : R.piezas + ' piezas marcadas') +
    (R.piezasQuedan ? ' · de lo tocado ' + invPl(R.piezasQuedan, 'sigue', 'siguen') + ' en camino' : '') +
    (R.sinTocar ? ' · ' + invPl(R.sinTocar, 'línea se queda', 'líneas se quedan') + ' en camino' : '');
  $('invRegistrar').disabled = !R.lineas.length; $('invRegistrar').textContent = 'Recibir…';
  ver($('invVaciar'), false); ver($('recEmpezar'), false); ver($('recTodo'), true); $('recTodo').disabled = !R.sinTocar;
  ver($('recCab'), true);
  $('recTitulo').textContent = 'Recibiendo el traspaso ' + rec.op.numero + ': de ' + rec.op.de + ' a ' + rec.op.a + (rec.op.enviado ? ' · salió el ' + recFecha(rec.op.enviado) : '') + '. Escanea lo que llegó: lo que no marques sigue en camino.';
  $('invTituloLista').textContent = 'Recibir un traspaso';
}
// (W4.1) lo que queda por recibir de una operacion: lo que esta en camino MENOS las piezas que este aparato ya registro con esta
// clave y que aun no se aplican (el extremo las sigue contando en 'enCamino')
function recQuedanAqui(o) {
  return N.recQuedan(o, N.recRegistradas(invDatos().movs.filter(m => invVivo(m) && invMio(m)), o.numero));
}
async function recEmpezar() {
  const I = invDatos();
  if (!S.cfg || !invCred()) return;
  let r = null, fallo = '';
  if (enRed()) {
    aviso('Buscando lo que está en camino…', 2000);
    try { r = await llamar('enCamino', invCuerpoG(), 20000); } catch (e) { r = null; }
    avisoQuita('Buscando lo que');
    await alResponder(r); await invDeQuien(r); alFaltarPermiso(r);
  }
  if (r && r.ok && Array.isArray(r.operaciones)) {
    I.camino = { al: String(r.al || ''), ops: N.recOperaciones(r.operaciones), ms: Date.now() };
    try { await invGuardar(); } catch (e) {}
  } else if (r && r.error === 'op') {
    hoja('Recibir un traspaso', [el('p', { id: 'recNoSabe', text: 'El servidor todavía no recibe traspasos por escaneo. Mientras tanto se reciben en la hoja de captura (pestaña RECIBIR).' }),
      el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja })])]);
    return;
  } else fallo = r && r.error ? invPorQue(r.error) : enRed() ? 'el servidor no contestó' : 'no hay red';
  recElegirHoja(fallo);
}
function recElegirHoja(fallo) {
  const I = invDatos(), C = I.camino, aqui = o => (S.cfg && o.a === S.cfg.tienda ? 1 : 0);
  const ops = (C ? C.ops : []).slice().sort((x, y) => aqui(y) - aqui(x));     // (W4) primero lo que llega a ESTA tienda (los gerentes reciben en cualquier sucursal)
  const items = ops.map(o => {
    const quedan = recQuedanAqui(o), piezas = quedan.reduce((s, l) => s + l.enviadas, 0);
    const b = el('button', { type: 'button', 'data-op': o.numero, onclick: () => recElegir(o, quedan) }, [
      el('div', { text: 'Traspaso ' + o.numero + ' · de ' + o.de + ' a ' + o.a }),      // (W4) el titulo, en su renglon; debajo, el detalle
      el('small', { text: (o.enviado ? 'salió el ' + recFecha(o.enviado) + ' · ' : '') + (quedan.length ? invPl(quedan.length, 'código', 'códigos') + ', ' + invPl(piezas, 'pieza', 'piezas') : 'ya registrado desde este aparato: en la cola') +
        (quedan.length && piezas < o.piezas ? ' · lo demás ya está registrado desde este aparato' : '') })]);
    b.disabled = !quedan.length;
    return el('li', {}, [b]);
  });
  hoja('Recibir un traspaso', [
    fallo ? el('div', { class: 'franja ambar', id: 'recFallo' }, [el('span', { text: 'No pude bajar ahora lo que está en camino (' + fallo + ').' + (C ? ' Esta es la última lista que bajó este aparato.' : '') })]) : null,
    ops.length ? el('ul', { class: 'elegir', id: 'recOps' }, items) : el('p', { id: 'recNada', text: C ? (listaAqui() ? 'No hay ningún traspaso en camino para este gerente.' : 'No hay ningún traspaso en camino para esta clave de gerencia.') : 'Todavía no se ha podido bajar lo que está en camino.' }),
    C ? el('p', { class: 'pie', id: 'recAl', text: 'Lo que está en camino' + (C.al ? ' (último cambio: ' + recAl(C.al) + ')' : '') + '. Sale lo que llega a las sucursales en las que recibes; primero, lo que llega a esta tienda.' }) : null,
    // (W4.5; David 12/12) lo recien aplicado tarda en salir aqui (el sistema rehace la lista despues de aplicar): se dice, y se puede buscar otra vez sin cerrar
    el('p', { class: 'pie', id: 'recTarda', text: 'Un traspaso recién aplicado tarda 1 o 2 minutos en salir aquí. Si no lo ves, toca «Buscar otra vez».' }),
    el('div', { class: 'acciones' }, [el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja }),
      el('button', { type: 'button', id: 'recOtraVez', text: 'Buscar otra vez', onclick: async e => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await recEmpezar(); } finally { b.disabled = false; } } })])]);
}
async function recElegir(o, quedan) {
  const I = invDatos();
  I.rec = { op: { numero: o.numero, enviado: o.enviado, de: o.de, a: o.a }, lista: N.recLista({ lineas: quedan }) };
  try { await invGuardar(); } catch (e) { I.rec = null; enHoja('No se pudo guardar en este aparato.'); return; }
  S.invNuevo = ''; cerrarHoja(); pintarInv();
}
function recDejar() {
  const I = invDatos();
  if (!I.rec) return;
  const R = N.recResumen(I.rec.lista), fuera = async () => { const antes = I.rec; I.rec = null; try { await invGuardar(); } catch (e) { I.rec = antes; aviso('No se pudo guardar en este aparato'); } cerrarHoja(); pintarInv(); };
  if (!R.lineas.length) { fuera(); return; }
  hoja('Dejar de recibir', [el('p', { text: 'Lo contado de este traspaso (' + invPl(R.lineas.length, 'línea', 'líneas') + ') se borra de la pantalla. No se registra nada: el traspaso sigue en camino.' }), acciones('Dejar de recibir', fuera)]);
}
function recRegistrar() {
  const I = invDatos(), rec = I.rec, nombres = N.recZonas(rec.op, invZonasAqui()).map(z => z.zona);
  let revisado = false;
  // (W4.1) el destino: una zona de la sucursal a la que llega, o 'Perdida' (lo que no llego, dicho a proposito)
  const selZona = selector(nombres.concat([N.REC_PERDIDA]), 'Elige la zona, o Perdida', nombres.length === 1 ? nombres[0] : ''), nota = textoLibre('Algo que anotar (opcional)'); nota.maxLength = 120;
  Array.from(selZona.options).forEach(o => { if (o.value === N.REC_PERDIDA) o.textContent = 'Perdida (no llegaron)'; });
  selZona.id = 'recZona'; nota.id = 'recNota';
  const conf = el('div', { id: 'recConfirma', style: 'margin-top:12px' });
  // (W4.1) lo primero, las piezas y a donde van; despues, lo que sigue en camino (de lo tocado y lo no tocado)
  const frase = (r, perdida) => (perdida ? (r.piezas === 1 ? 'Se da por PERDIDA 1 pieza' : 'Se dan por PERDIDAS ' + r.piezas + ' piezas') : (r.piezas === 1 ? 'Entra 1 pieza' : 'Entran ' + r.piezas + ' piezas')) +
    ': ' + invPl(r.completas, 'línea completa', 'líneas completas') +
    (r.parciales ? '; ' + invPl(r.parciales, 'línea', 'líneas') + ' a medias (' + invPl(r.piezasQuedan, 'pieza sigue', 'piezas siguen') + ' en camino)' : '') +
    (r.sinTocar ? '; ' + invPl(r.sinTocar, 'línea se queda', 'líneas se quedan') + ' en camino' : '');
  selZona.addEventListener('change', () => {      // (W4) el aviso de 'elige la zona' no se queda al elegirla; (W4.1) y el resumen dice lo que se eligio
    if (revisado) return;
    enHoja(''); const rr = $('recResumen'); if (rr) rr.textContent = frase(N.recResumen(I.rec.lista), N.recEsPerdida(selZona.value));
  });
  hoja('Recibir el traspaso ' + rec.op.numero, [
    nombres.length ? null : el('div', { class: 'franja roja', id: 'recSinZonas' }, [el('span', { text: 'Este aparato no tiene las zonas de ' + rec.op.a + ': recíbelo desde un aparato de esa sucursal.' })]),
    campo('Zona donde entra (de ' + rec.op.a + '), o qué pasó', selZona), campo('Nota', nota),
    el('div', { class: 'invRes', id: 'recResumen', text: frase(N.recResumen(rec.lista), false) }), conf,
    acciones('Revisar', async () => {
      const r = N.recResumen(I.rec.lista), d = { zona: selZona.value, nota: nota.value }, falta = N.recFaltas(rec.op, d, r, invZonasAqui());
      if (falta) { enHoja(falta); return; }
      if (!revisado) {                                  // RECIBIR, el primer toque: ensena lo que se va a recibir y lo congela
        revisado = true; enHoja(''); selZona.disabled = true; nota.disabled = true;
        const perd = N.recEsPerdida(d.zona), sigue = r.piezasQuedan || r.sinTocar ? ' Lo que no marcaste sigue en camino: se puede recibir después.' : '';
        vaciar(conf); conf.appendChild(el('div', { class: 'franja ' + (perd ? 'roja' : 'azul') }, [el('span', { text: perd ?
          'OJO: lo que se da por perdido NO ENTRA EN NINGUNA ZONA y ya no se podrá recibir. Traspaso ' + rec.op.numero + '. ' + frase(r, true) + '.' + sigue + ' Si de verdad no llegó, toca «Sí, dar por perdidas»; si no, Cancelar.' :
          'Se va a recibir en ' + d.zona + '. ' + frase(r, false) + '.' + sigue + ' Si está bien, toca «Sí, recibir»; si no, Cancelar.' })]));
        $('hojaHacer').textContent = perd ? 'Sí, dar por perdidas' : 'Sí, recibir';
        return;
      }
      const m = N.recMovimiento(rec.op, d, r, { tienda: S.cfg.tienda, dispositivo: S.cfg.dispositivo, marca: marca(), version: N.VERSION, ms: Date.now(), azar: N.azar4(Math.random), kg: invK() });
      const antesR = I.rec, antesM = I.movs;
      I.movs = [m].concat(I.movs); I.rec = null;
      try { await invGuardar(); }
      catch (e) { I.rec = antesR; I.movs = antesM; enHoja('No se guardó. Inténtalo otra vez.'); return; }
      S.invNuevo = '';
      cerrarHoja(); pintarInv(); aviso(m.perdida ? 'Registrado en este aparato: ' + invPl(m.piezas, 'pieza', 'piezas') + ' del traspaso ' + m.operacion + ' dadas por perdidas. Se manda solo.' :
        'Registrado en este aparato: recibido el traspaso ' + m.operacion + ' en ' + d.zona + '. Se manda solo.', 3500);
      invMandar();
    })]);
}
function invSugerir() {
  const ul = $('invSug'); vaciar(ul);
  const q = $('invCaja').value;
  if (!q.trim()) return;
  N.buscar(S.arts, q, 5).lista.forEach(a => {
    ul.appendChild(el('li', {}, [el('button', { type: 'button', onclick: () => { $('invCaja').value = ''; vaciar(ul); invLeido(a.codigo); $('invCaja').focus(); } }, [a.codigo + ' · ' + M.prendaDe(a)])]));
  });
}
function invEscrito() {      // Enter en la caja: el codigo exacto; si no, la unica sugerencia
  const q = $('invCaja').value, a = M.buscar(S.cat, codigoLimpio(q)), sug = a ? [a] : N.buscar(S.arts, q, 2).lista;
  if (sug.length !== 1) { aviso(q.trim() ? (sug.length ? 'Elige cuál de la lista' : 'No está en el catálogo: ' + q.trim()) : 'Escribe un código o un nombre'); return; }
  $('invCaja').value = ''; vaciar($('invSug')); invLeido(sug[0].codigo);
}
function invVaciar() {
  const R = N.invResumen(invDatos().borrador, S.cat);
  hoja('Vaciar la lista', [el('p', { text: 'Se quitan de la lista ' + invPl(R.lineas.length, 'código', 'códigos') + ' sin registrar nada.' }),
    acciones('Vaciar', async () => { await invCambiar([]); cerrarHoja(); })]);
}

// --------------------------------------------------------------------------------------------- la camara, seguida
// No se cierra a la primera lectura: se van pasando etiquetas. Cada etiqueta distinta cuenta al verla; la misma vuelve
// a contar solo si dejo de verse un rato (asi una etiqueta quieta delante de la camara cuenta 1 y no 20).
async function invEscanear() {
  if (S.flujo) { cerrarCamara(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof jsQR !== 'function') { aviso('Este aparato no deja usar la cámara aquí: escribe el código'); return; }
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) { aviso('No se pudo abrir la cámara (' + (e && e.name) + '): escribe el código'); return; }
  const cam = $('camara');
  S.camCasa = { padre: cam.parentNode, antes: cam.nextSibling }; $('invCam').appendChild(cam);
  S.flujo = flujo; S.invCam = true; ver(cam, true); $('invEscanear').textContent = 'Cerrar cámara';
  const v = $('video'); v.srcObject = flujo;
  try { await v.play(); } catch (e) {}
  const lienzo = $('lienzo'), g = lienzo.getContext('2d', { willReadFrequently: true });
  let visto = '', vistoMs = 0;
  const paso = () => {
    if (S.flujo !== flujo) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const esc = Math.min(1, 640 / v.videoWidth);
      lienzo.width = Math.round(v.videoWidth * esc); lienzo.height = Math.round(v.videoHeight * esc);
      g.drawImage(v, 0, 0, lienzo.width, lienzo.height);
      const img = g.getImageData(0, 0, lienzo.width, lienzo.height);
      const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }), cod = r && r.data ? codigoLimpio(r.data) : '', t = Date.now();
      if (cod) {
        if (cod !== visto || t - vistoMs >= invMismoMs()) invLeido(cod);
        visto = cod; vistoMs = t;
      }
    }
    setTimeout(paso, 80);
  };
  paso();
}

// ------------------------------------------------------------------------------------------------- registrar
// Dos toques: 'Revisar' ensena que se va a registrar (y ya no deja cambiarlo); 'Sí, registrar' lo guarda.
function invRegistrar() {
  if (invDatos().rec) return recRegistrar();      // (W4)
  const I = invDatos(), Z = invZonasAqui(), nombres = Z.map(z => z.zona);
  let tipo = '', revisado = false;
  const selZona = selector(nombres, 'Elige la zona', S.invZona || ''), selDe = selector(nombres, 'Elige la zona'), selA = selector(nombres, 'Elige la zona');
  const nota = textoLibre('Proveedor, pedido… (opcional)'); nota.maxLength = 120;
  const selCont = selector(nombres, 'Elige la zona'); selCont.id = 'invZonaC';      // (W4, contar)
  selZona.id = 'invZona'; selDe.id = 'invDe'; selA.id = 'invA'; nota.id = 'invNota';
  const cLleg = el('div', { class: 'oculto' }, [campo('Zona donde entró', selZona)]);
  const cTras = el('div', { class: 'oculto' }, [el('div', { class: 'dos' }, [campo('Sale de', selDe), campo('Va a', selA)])]);
  const cCont = el('div', { class: 'oculto' }, [campo('Zona que contaste', selCont)]);
  const res = el('div', { id: 'invResumen', style: 'margin-top:12px' }), conf = el('div', { id: 'invConfirma', style: 'margin-top:12px' });
  const R = () => N.invResumen(I.borrador, S.cat);
  const esCont = () => tipo === N.INV.CONTEO;
  const datos = () => (esCont() ? { zona: selCont.value, nota: nota.value } : tipo === N.INV.LLEGADA ? { zona: selZona.value, nota: nota.value } : { de: selDe.value, a: selA.value, nota: nota.value });
  const queEs = (r, d) => (esCont() ? 'CONTEO de ' + d.zona + ': ' + invPl(r.contables.length, 'código', 'códigos') + ', ' + invPl(r.contadas, 'pieza', 'piezas')
    : (tipo === N.INV.LLEGADA ? 'LLEGADA a ' + d.zona : 'TRASPASO de ' + d.de + ' a ' + d.a) + ': ' + invPl(r.codigos, 'código', 'códigos') + ', ' + invPl(r.piezas, 'pieza', 'piezas'));
  // (W4, contar) lo contado contra lo que este aparato sabe de esa zona (las existencias bajadas): se ensena antes de registrar; no frena nada
  const contra = (r, d) => {
    const x = typeof exisDatos === 'function' ? exisDatos() : null, c = x ? N.conteoContra(r.contables, d.zona, S.meta.exis, x.idx, x.zt, x.pend) : { sabe: false };
    if (!c.sabe) return null;
    const hora = S.meta.exisMs ? ' (bajadas a las ' + N.fechaMx(S.meta.exisMs).hora.slice(0, 5) + ')' : '';
    if (!c.cambian.length) return el('div', { class: 'pie', id: 'invContra', 'data-cambian': '0', text: 'Todo coincide con las existencias que tiene este aparato' + hora + '.' });
    const ver8 = c.cambian.slice(0, 8).map(q => q.codigo + ': había ' + q.habia + ', contaste ' + q.contado).join(' · ');
    return el('div', { class: 'franja ambar', id: 'invContra', 'data-cambian': String(c.cambian.length), style: 'margin-top:8px' }, [el('span', { text: invPl(c.cambian.length, 'código no coincide', 'códigos no coinciden') +
      ' con las existencias que tiene este aparato' + hora + ': ' + ver8 + (c.cambian.length > 8 ? ' · y ' + (c.cambian.length - 8) + ' más' : '') + '.' })]);
  };
  const pintar = () => {
    ver(cLleg, tipo === N.INV.LLEGADA); ver(cTras, tipo === N.INV.TRASPASO); ver(cCont, esCont());
    nota.placeholder = esCont() ? 'Estante, quién contó… (opcional)' : 'Proveedor, pedido… (opcional)';
    const r = R(); vaciar(res);
    res.appendChild(el('div', { class: 'invRes', text: esCont() ? 'Se cuentan ' + invPl(r.contables.length, 'código', 'códigos') + ' · ' + invPl(r.contadas, 'pieza', 'piezas') : 'Entran ' + invPl(r.codigos, 'código', 'códigos') + ' · ' + invPl(r.piezas, 'pieza', 'piezas') }));
    if (esCont()) res.appendChild(el('div', { class: 'pie', text: 'La existencia de esos códigos en esa zona quedará en lo contado (también los que están en 0). Lo que no está en la lista no se toca.' }));
    if (r.sinAlta.length) res.appendChild(el('div', { class: 'franja ambar', style: 'margin-top:8px' }, [el('span', { text: (esCont() ? 'No se cuentan' : 'No entran') + ' por no tener alta (se quedan en la lista): ' + r.sinAlta.join(', ') })]));
    if (r.enCero.length && !esCont()) res.appendChild(el('div', { class: 'pie', text: 'No entran por estar en 0: ' + r.enCero.join(', ') }));
  };
  const sabeC = invSabeConteo();
  const elegir = chips(sabeC ? ['Llegada', 'Traspaso', 'Conteo'] : ['Llegada', 'Traspaso'], o => { tipo = o === 'Llegada' ? N.INV.LLEGADA : o === 'Conteo' ? N.INV.CONTEO : N.INV.TRASPASO; enHoja(''); pintar(); });
  hoja('Registrar la lista', [campo('¿Qué fue?', elegir), sabeC ? null : el('div', { class: 'pie', id: 'invSinConteo', text: 'El conteo por escaneo todavía no está encendido en el servidor.' }), cLleg, cTras, cCont, campo('Nota', nota), res, conf,
    acciones('Revisar', async () => {
      const r = R(), d = datos(), falta = N.invFaltas(tipo, d, r, Z);
      if (falta) { enHoja(falta); return; }
      if (!revisado) {                                  // primer toque: se ensena y se congela
        revisado = true; enHoja('');
        [selZona, selDe, selA, selCont, nota].forEach(x => { x.disabled = true; }); elegir.querySelectorAll('button').forEach(b => { b.disabled = true; });
        vaciar(conf); conf.appendChild(el('div', { class: 'franja azul' }, [el('span', { text: 'Se va a registrar: ' + queEs(r, d) + '. Si está bien, toca «Sí, registrar»; si no, Cancelar.' })]));
        if (esCont()) { const cc = contra(r, d); if (cc) conf.appendChild(cc); }
        $('hojaHacer').textContent = 'Sí, registrar';
        return;
      }
      const m = N.invMovimiento(tipo, d, r, { tienda: S.cfg.tienda, dispositivo: S.cfg.dispositivo, marca: marca(), version: N.VERSION, ms: Date.now(), azar: N.azar4(Math.random), kg: invK() });
      const antesB = I.borrador, antesM = I.movs;
      I.movs = [m].concat(I.movs);
      I.borrador = I.borrador.filter(l => !M.buscar(S.cat, l.codigo));          // lo que no tiene alta se queda a la vista; lo demas ya esta en el movimiento
      try { await invGuardar(); }
      catch (e) { I.borrador = antesB; I.movs = antesM; enHoja('No se guardó. Inténtalo otra vez.'); return; }
      S.invZona = tipo === N.INV.LLEGADA ? d.zona : S.invZona; S.invNuevo = '';
      cerrarHoja(); pintarInv(); aviso('Registrado en este aparato: ' + queEs(r, d) + '. Se manda solo.', 3500);
      invMandar();
    })]);
  pintar();
}

// --------------------------------------------------------------------------------------------- los movimientos
function invChip(m) {
  if (invVivo(m) && !invMio(m)) return ['gris', listaAqui() ? 'De otro gerente' : 'De otra clave'];
  if (m.estado === 'enviada' && m.detalle === N.INV_NO_ESTA) return ['ambar', 'No aparece'];
  if (m.estado === 'enviada' && m.detalle === N.INV_POR_APROBAR) return ['ambar', 'Por aprobar'];      // (AP, 24/12) espera a gerencia
  if (m.estado === 'eliminada') return ['gris', 'Eliminado'];      // (AP) gerencia lo elimino entero
  if (m.estado === 'aplicada') return ['verde', 'Aplicado'];
  if (m.estado === 'revisar') {
    // (AP) si lo unico que no entro es lo que elimino gerencia, no hay nada que revisar: entro una parte
    const r = (m.revisar || []).filter(x => x), elim = r.filter(x => x.eliminada).length;
    if (r.length && elim === r.length) return ['ambar', 'En parte'];
    return ['roja', 'Por revisar' + (r.length - elim ? ' (' + (r.length - elim) + ')' : '')];
  }
  if (m.estado === 'rechazada') return ['roja', 'No aceptado'];
  if (m.estado === 'enviada') return ['azul', 'En la cola'];
  return ['ambar', 'Por mandar'];
}
const invTitulo = m => (m.tipo === N.INV.CONTEO ? 'Conteo de ' + m.zona : m.tipo === N.INV.LLEGADA ? 'Llegada a ' + m.zona : m.tipo === N.INV.RECIBIR ? (N.recEsPerdida(m.zona) ? 'Dadas por perdidas' : 'Recibido en ' + m.zona) + ' · traspaso ' + m.operacion : 'Traspaso de ' + m.de + ' a ' + m.a);
// (W4) un traspaso entre zonas de sucursales distintas no entra directo: sale a Transito y hay que recibirlo alla
function invSaleA(m) {
  if (m.tipo !== N.INV.TRASPASO) return '';
  const Z = invZonasAqui(), s = z => { const x = Z.filter(y => y.zona === z)[0]; return x ? x.sucursal : ''; }, de = s(m.de), a = s(m.a);
  return de && a && de !== a ? a : '';
}
function pintarInvMovs() {
  const I = invDatos(), ul = $('invMovs');
  vaciar(ul);
  I.movs.forEach(m => {
    const c = invChip(m);
    ul.appendChild(el('li', { 'data-id': m.id, 'data-e': m.estado }, [el('button', { type: 'button', onclick: () => invVer(m.id) }, [
      el('span', { text: invTitulo(m) }), el('span', { class: 'chipE ' + c[0], text: c[1] }),
      el('span', { class: 'abajo', text: fechaBonita(m.dia) + ' ' + String(m.hora).slice(0, 5) + ' · ' + invPl(m.codigos, 'código', 'códigos') + ', ' + invPl(m.piezas, 'pieza', 'piezas') + (m.quedan ? ' · ' + (m.quedan === 1 ? 'quedó 1' : 'quedaron ' + m.quedan) + ' en camino' : m.faltan ? ' · ' + m.faltan + ' sin recibir' : '') + (m.nota ? ' · ' + m.nota : '') })])]));
  });
  const hayAp = I.movs.some(m => m.estado === 'enviada' && m.detalle === N.INV_POR_APROBAR);      // (AP)
  $('invPie').textContent = I.movs.length ? 'Toca un movimiento para ver sus líneas. «En la cola» pasa a «Aplicado» cuando el sistema lo mete al inventario (1 o 2 minutos).' + (hayAp ? ' «Por aprobar» espera a gerencia: hasta que lo apruebe no mueve el inventario.' : '')
    : 'Aquí sale lo que registres desde este aparato y si ya quedó aplicado en el inventario.';
}
function invPorQue(e) {
  return e === 'op' ? 'el servidor todavía no recibe inventario' : e === 'claveG' ? 'la clave de gerencia no vale' : e === 'clave' ? 'la clave de la tienda no vale' :
    e === 'aparato' ? 'gerencia tiene bloqueado este aparato' : e === 'pendiente' ? 'este aparato espera el permiso de David' :
    e === 'sinGerente' ? 'este aparato no tiene gerente en la lista de David (o esa gerente no está activa)' : e === 'tienda' ? 'en la lista de David este aparato está en otra tienda' :
    e === 'altas' ? 'hay demasiados aparatos esperando permiso' : e === 'mundo' ? 'ese servidor no es el de esta pantalla' : e === 'lleno' ? 'la hoja de captura de este gerente no tiene filas libres' : e === 'sin red' ? 'no hay red' : e === 'sin respuesta' ? 'el servidor no contestó' : e;
}
function invVer(id) {
  const m = invDatos().movs.filter(x => x.id === id)[0];
  if (!m) return;
  const c = invChip(m), mal = {};
  (m.revisar || []).forEach(x => { if (x) mal[String(x.codigo).toUpperCase()] = { texto: x.detalle || 'por revisar', motivo: x.detalle || '', clase: N.invClaseLinea(x) }; });
  const soloElim = m.estado === 'revisar' && (m.revisar || []).filter(x => x).length > 0 && (m.revisar || []).filter(x => x).every(x => x.eliminada);      // (AP)
  const lineas = el('ul', { class: 'elegir', id: 'invVerLineas' }, m.lineas.map(l => {
    const a = M.buscar(S.cat, l.codigo), r = mal[String(l.codigo).toUpperCase()];
    // (W3.5b) cada linea por revisar dice que hacer: si es de su fila (el molde la bloqueo, o se quedo sin Listo) se arregla en la hoja; si la dejo el director, se registra otra vez
    // (W4) y si su fila ya no esta en la hoja (se vacio a mano o se uso para otra cosa), no entro: se registra otra vez solo si no se habia aplicado
    const queHacer = !r ? null : r.clase === 'fila' ? el('div', { class: 'pie', 'data-que': 'fila', text: 'Se arregla en tu hoja de captura: corrige esa fila y marca Listo otra vez. Aquí cambia solo.' })
      : r.clase === 'eliminada' ? el('div', { class: 'pie', 'data-que': 'eliminada', text: 'No entró al inventario. Si hace falta, regístrala otra vez.' })      // (AP)
      : r.clase === 'vacia' ? el('div', { class: 'pie', 'data-que': 'vacia', text: 'Esa fila ya no está en tu hoja de captura (se vació o se usó para otra cosa). Si no se había aplicado y la quieres, regístrala otra vez.' })
      : el('div', { class: 'pie', 'data-que': 'otra', text: 'Esa fila ya no se vuelve a leer: registra esta línea otra vez (aquí, o en una fila nueva de tu hoja).' });
    return el('li', { style: 'padding:6px 0;border-bottom:1px solid var(--linea)' }, [(m.tipo === N.INV.CONTEO ? 'contado ' + l.cantidad + ' · ' : l.cantidad + ' × ') + l.codigo + (a ? ' · ' + M.prendaDe(a) : ''), r ? el('div', { class: 'franja ' + (r.clase === 'eliminada' ? 'ambar' : 'roja'), style: 'margin:6px 0 0' }, [el('span', { text: r.clase === 'eliminada' ? N.invLineaEliminada(r.motivo) : 'Por revisar: ' + r.texto })]) : null, queHacer]);
  }));
  const saleA = invSaleA(m);
  const que = m.estado === 'aplicada' ? 'Aplicado en el inventario' + (m.detalle ? ' (' + m.detalle + ')' : '') + '.' + (saleA ? ' Salió hacia ' + saleA + ': queda EN CAMINO hasta que lo reciban allá («Recibir un traspaso»).' : '') :
    m.estado === 'eliminada' ? N.invQueEliminada(m) :      // (AP) el texto, en el nucleo
    soloElim ? 'Entró una parte' + (m.detalle ? ' (' + m.detalle + ')' : '') + ': gerencia eliminó las líneas marcadas abajo y lo demás sí entró.' :
    m.estado === 'revisar' ? 'El sistema dejó líneas por revisar' + (m.detalle ? ' (' + m.detalle + ')' : '') + '. Lo que no lleva aviso sí entró. En cada línea por revisar dice qué hacer.' :
    m.estado === 'rechazada' && m.error === 'forma' && m.detalle === 'tipo' ? 'El servidor todavía no recibe ' + (m.tipo === N.INV.CONTEO ? 'conteos' : 'este tipo de movimiento') + '. No se mandó nada: devuélvelo a la lista y regístralo cuando esté listo.' :
    m.estado === 'rechazada' ? 'El servidor no lo aceptó (' + (m.error || '') + (m.detalle ? ': ' + m.detalle : '') + '). No se manda más: avisa a gerencia.' :
    m.estado === 'enviada' && m.detalle === N.INV_NO_ESTA ? 'El servidor lo recibió, pero ' + (listaAqui() ? 'con el gerente de este aparato' : 'con esta clave de gerencia') + ' ahora no lo encuentra. No se manda otra vez solo (podría entrar dos veces): míralo en la hoja de captura de quien lo registró.' :
    m.estado === 'enviada' && m.detalle === N.INV_POR_APROBAR ? 'Recibido por el servidor. Espera la aprobación de gerencia: mientras tanto no mueve el inventario.' + (m.tipo === N.INV.TRASPASO ? ' Las piezas siguen en ' + m.de + '.' : '') :
    m.estado === 'enviada' ? 'Recibido por el servidor. Está en la cola: el sistema lo mete al inventario en 1 o 2 minutos.' :
    'Guardado en este aparato, por mandar' + (m.error ? ' (' + invPorQue(m.error) + ')' : '') + '.';
  const ajeno = invVivo(m) && !invMio(m), vuelve = N.invPuedeVolver(m);
  const deOtra = ajeno ? el('div', { class: 'franja azul', id: 'invVerAjeno' }, [el('span', { text: listaAqui() ? 'Se registró con otro permiso de gerencia (otro gerente, o una clave de antes): con el de ahora ni se manda ni se pregunta por él. Sigue su camino cuando este aparato vuelva a tenerlo.' : 'Se registró con otra clave de gerencia: con la de ahora ni se manda ni se pregunta por él. Sigue su camino cuando esa persona entre con la suya.' })]) : null;
  const volver = vuelve ? el('button', { type: 'button', id: 'invVolver', text: N.invBotonVolver(m), onclick: () => invDevolver(m.id) }) : null;
  const noVuelve = !vuelve && m.estado === 'pendiente' ? el('p', { class: 'pie', id: 'invNoVuelve', text: 'Se intentó mandar y no se sabe si llegó: por eso no se puede devolver a la lista. Se sigue mandando solo; el servidor no lo mete dos veces.' }) : null;
  const deQuien = m.gerente ? ' · ' + m.gerente : '';
  hoja(invTitulo(m), [el('p', {}, [el('span', { class: 'chipE ' + c[0], text: c[1] }), ' ' + fechaBonita(m.dia) + ' ' + String(m.hora).slice(0, 5) + deQuien + (m.nota ? ' · ' + m.nota : '')]),
    el('p', { id: 'invVerQue', text: que }), deOtra, el('div', { class: 'invRes', text: invPl(m.codigos, 'código', 'códigos') + ' · ' + invPl(m.piezas, 'pieza', 'piezas') }), lineas, noVuelve,
    el('div', { class: 'acciones' }, [volver, el('button', { type: 'button', text: 'Cerrar', onclick: cerrarHoja })])]);
}
// (W3.5) devolver a la lista un movimiento que seguro no esta en el servidor: sus lineas vuelven a la lista y el movimiento se quita
async function invDevolver(id) {
  const I = invDatos(), m = I.movs.filter(x => x.id === id)[0];
  if (!m || !N.invPuedeVolver(m)) return;
  const antesB = I.borrador, antesM = I.movs;
  const esRec = m.tipo === N.INV.RECIBIR;      // (W4) lo de recibir no vuelve a la lista de llegadas: se quita, y el traspaso sigue en camino
  const avisoRec = N.invAvisoQuitado(m);      // (AP) lo que elimino gerencia si se mando, pero no entro: se dice distinto
  I.borrador = esRec ? I.borrador : N.invDevolver(I.borrador, m); I.movs = I.movs.filter(x => x.id !== id);
  try { await invGuardar(); } catch (e) { I.borrador = antesB; I.movs = antesM; enHoja('No se pudo guardar en este aparato.'); return; }
  if (!invPorMandar()) { S.invError = ''; S.invParado = false; }
  cerrarHoja(); pintarInv();
  aviso(esRec ? avisoRec : 'Devuelto a la lista: ' + invPl(m.codigos, 'código', 'códigos') + ', ' + invPl(m.piezas, 'pieza', 'piezas'), 3000);
}
// (W3.5) lo registrado con otra clave que nunca se mando: quien esta delante dice que es suyo y sale con su clave
function invSonMios() {
  const k = invK(), suyos = invAdoptables();
  if (!k || !suyos.length) return;
  hoja(listaAqui() ? 'Mandar con mi gerente' : 'Mandar con mi clave', [el('p', { text: invPl(suyos.length, 'movimiento que nunca se mandó quedará', 'movimientos que nunca se mandaron quedarán') +
      (listaAqui() ? ' a nombre del gerente que tiene ahora este aparato en la lista de David (' + invGerente() + ').' : ' a nombre de la clave de gerencia que tiene ahora este aparato.') }),
    acciones('Son míos: mandar', async () => {
      suyos.forEach(m => { m.kg = k; });
      try { await invGuardar(); } catch (e) { enHoja('No se pudo guardar en este aparato.'); return; }
      cerrarHoja(); pintarInv(); invMandar(true);
    })]);
}
function pintarInvFranjas() {
  const caja = $('invFranjas'); vaciar(caja);
  const franja = (color, t, boton) => caja.appendChild(el('div', { class: 'franja ' + color, role: color === 'roja' ? 'alert' : null }, [el('span', { text: t }), boton || null]));
  const pend = invPorMandar(), e = S.invError || '';
  if (SOLO_INV) pintarCabecera();      // (INV) la cabecera lleva lo suyo por mandar
  // (INV) en su pagina, un aparato al que David le quito el gerente no pasa a vender: se queda aqui, y lo dice
  if (SOLO_INV && S.cfg && listaAqui() && !invCred() && !S.permiso) franja('roja', 'Este aparato no tiene gerente en la lista de David: así no se puede registrar nada. Pídeselo a él; en cuanto se lo ponga, toca «Probar otra vez».',
    el('button', { type: 'button', id: 'invSinGerenteYa', text: 'Probar otra vez', onclick: () => bajar(true) }));
  if (!S.meta.zonas) franja('azul', 'Este servidor todavía no manda la lista de zonas: se usan las de siempre.');
  const aj = invAjenos(), adoptables = invAdoptables().length;
  if (aj.length) franja('azul', 'Hay ' + aj.length + (listaAqui() ? ' movimiento(s) registrados con otro permiso de gerencia (otro gerente, o una clave de antes): siguen su camino cuando este aparato vuelva a tenerlo.' : ' movimiento(s) registrados con otra clave de gerencia: siguen su camino cuando esa persona entre con la suya.') + (adoptables ? ' ' + adoptables + ' nunca se mandaron.' : ''),
    adoptables ? el('button', { type: 'button', id: 'invSonMios', text: 'Son míos', onclick: invSonMios }) : null);
  if (!pend) return;
  const guardado = 'Lo registrado sigue guardado en este aparato (' + pend + ' por mandar)';
  if (S.mundoMalo) franja('roja', textoMundo(S.mundoMalo) + ' No se manda nada. ' + guardado + '. Avisa a David.', el('button', { type: 'button', id: 'invMundoYa', text: 'Probar otra vez', onclick: () => bajar(true) }));      // (W4.4)
  else if (e === 'op') franja('ambar', 'El servidor todavía no recibe inventario. ' + guardado + ' y se manda cuando esté listo.', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e === 'claveG') franja('roja', 'La clave de gerencia no vale. ' + guardado + '.', el('button', { type: 'button', text: 'Escribir la clave', onclick: invPedirClave }));
  else if (e === 'lleno') franja('roja', 'La hoja de captura de este gerente no tiene filas libres para esto. ' + guardado + '. Cuando gerencia haga sitio en esa hoja, toca «Probar otra vez».', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (S.permiso) franja('ambar', 'Este aparato espera su permiso en la lista de David (código ' + S.cfg.dispositivo + '). ' + guardado + ' y se manda solo cuando lo apruebe.');      // (W4.0)
  else if (e === 'sinGerente') franja('roja', 'Este aparato no tiene gerente en la lista de David, o esa gerente no está activa. ' + guardado + '. Avisa a David.', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e === 'clave' || e === 'aparato' || e === 'cuerpo' || e === 'tienda' || e === 'altas') franja('roja', 'El servidor no acepta lo que manda este aparato (' + invPorQue(e) + '). ' + guardado + '.', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e) franja('ambar', 'Hay ' + pend + ' movimiento(s) sin mandar (' + invPorQue(e) + (e === 'sin respuesta' && S.invFallo ? ': ' + S.invFallo : '') + '). Se mandan solos.');
}

// ------------------------------------------------------------------------------------- mandar y preguntar despues
async function invMandar(aMano) {
  if (S.invEnviando || !S.cfg || !invCred() || S.mundoMalo) return;      // (W4.4) a un servidor que no es el de este sitio no se le manda nada
  if (S.invParado && !aMano) return;
  S.invEnviando = true; clearTimeout(S.invReintento);
  const I = invDatos();
  try {
    for (;;) {
      const m = I.movs.filter(x => x.estado === 'pendiente' && invMio(x)).sort((a, b) => (a.creadoMs || 0) - (b.creadoMs || 0))[0];
      if (!m) { if (!S.invParado) S.invError = ''; S.invIntentos = 0; break; }
      if (!enRed()) { S.invError = 'sin red'; break; }
      // antes de llamar queda apuntada la duda (si el aparato se apaga a media llamada, no se sabra si llego); la respuesta la quita o la deja
      const dudaAntes = N.invDudoso(m);
      m.dudoso = true; if (!m.kg) m.kg = invK();
      try { await invGuardar(); } catch (e) {}
      let r = null;
      try { r = await llamar('inventario', Object.assign(invCuerpoG(), { movimiento: N.invCuerpo(m) })); S.invFallo = ''; } catch (e) { r = null; S.invFallo = porQueFallo(e); }
      await alResponder(r); await invDeQuien(r);
      const espera = alFaltarPermiso(r);      // (W4.0) falta el permiso del aparato: se pide solo; al llegar, lo registrado sale
      const t = N.invTrasMandar(r, m);
      m.dudoso = t.aclara ? false : (dudaAntes || t.dudoso); if (t.estado === 'enviada') m.enviadaMs = Date.now();      // (W4) un rechazo por la forma quita la duda de antes
      m.estado = t.estado; m.error = t.error; if (t.detalle) m.detalle = t.detalle; if (r && r.ok && r.gerente) m.gerente = String(r.gerente);
      // (W4.0) en modo lista el servidor escribe en el archivo del gerente de la fila del aparato y dice cual fue: el movimiento queda atado a ESE
      // (si David se lo cambio y el servidor no miro el 'gerente' del cuerpo, es de el de quien hay que preguntar por el)
      if (t.estado === 'enviada' && r.gerente && listaAqui()) m.kg = N.invHuella(N.claveDeLista(String(r.gerente)));
      if (t.estado === 'rechazada') aviso('El servidor no aceptó «' + invTitulo(m) + '»: tócalo para ver por qué.', 5000);      // (W4) que no se quede a la vista el 'Se manda solo' de al registrar
      try { await invGuardar(); } catch (e) {}
      if (t.estado === 'pendiente') {
        S.invError = t.error; S.invParado = t.parar || espera; S.invIntentos = (S.invIntentos || 0) + 1;
        if (t.error === 'sinGerente' && !invMio(m)) { S.invError = ''; S.invParado = false; break; }      // (W4.0) el gerente cambio: ese movimiento ya no es de este aparato; nada suyo esta parado
        if (!S.invParado) S.invReintento = setTimeout(() => invMandar(), window.__esperaMs ? window.__esperaMs(S.invIntentos) : N.espera(S.invIntentos));
        break;
      }
      S.invError = ''; S.invParado = false; S.invIntentos = 0;
    }
  } finally { S.invEnviando = false; if (!$('vInv').classList.contains('oculto')) pintarInv(); invConsultar(); }
}
// lo que esta en la cola del director: se pregunta de vez en cuando hasta que diga aplicado o por revisar
async function invConsultar() {
  clearTimeout(S.invConsulta);
  if (!S.cfg || !invCred() || S.permiso) return;      // (W4.0) esperando el permiso no se pregunta: al llegar, se vuelve a empezar
  if (S.mundoMalo) return;      // (W4.4) ni a un servidor que no es el de este sitio: cuando conteste el que toca, se vuelve a empezar
  // (W3.5b) se pregunta por lo que esta en la cola y por lo que quedo por revisar (puede arreglarse en la hoja de captura); primero, la cola
  const I = invDatos(), cola = N.invPorPreguntar(I.movs, invK(), Date.now());
  if (!cola.length) return;
  if (!S.invConsultando && enRed()) {
    S.invConsultando = true;
    try {
      let r = null;
      try { r = await llamar('invEstado', Object.assign(invCuerpoG(), { ids: cola.slice(0, 50).map(m => m.id) }), 20000); } catch (e) { r = null; }
      await alResponder(r); await invDeQuien(r);
      if (alFaltarPermiso(r)) return;
      if (r && r.ok && Array.isArray(r.estados)) {
        let cambio = false;
        r.estados.forEach(e => {
          const m = cola.filter(x => e && x.id === e.id)[0], t = m ? N.invTrasEstado(m, e) : null;
          if (!t) return;
          if (m.estado === 'revisar' && t.estado === 'enviada') m.enviadaMs = Date.now();      // arreglado en la hoja: otra vez en la cola, y se pregunta seguido
          m.estado = t.estado; m.detalle = t.detalle; m.revisar = t.revisar; cambio = true;
        });
        if (cambio) { try { await invGuardar(); } catch (e) {} if (!$('vInv').classList.contains('oculto')) pintarInv(); if (invPorMandar()) invMandar(); }
      }
    } finally { S.invConsultando = false; }
  }
  const sigue = N.invPorPreguntar(invDatos().movs, invK(), Date.now());
  if (sigue.length) S.invConsulta = setTimeout(invConsultar, invCadaMs(sigue));
}
async function invAlVolver() { if (!SOLO_VER && S.cfg && invCred()) { await invAtarViejos(); invMandar(); invConsultar(); } }
function invIniciar() {
  $('invEscanear').addEventListener('click', invEscanear);
  $('invCaja').addEventListener('input', invSugerir);
  $('invCaja').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); invEscrito(); } });
  $('invRegistrar').addEventListener('click', invRegistrar);
  $('invVaciar').addEventListener('click', invVaciar);
  $('invActualizar').addEventListener('click', () => { invMandar(true); invConsultar(); });
  $('invSalir').addEventListener('click', invQuitarClave);
  $('recEmpezar').addEventListener('click', recEmpezar);      // (W4)
  $('recTodo').addEventListener('click', () => { const I = invDatos(); if (I.rec) recCambiar(N.recCompletar(I.rec.lista)); });
  $('recDejar').addEventListener('click', recDejar);
}
// Para las simulaciones (no cambia nada de la pantalla):
window.__inv = () => { const I = invDatos(); return { gerente: invGerente(), borrador: I.borrador.map(l => ({ codigo: l.codigo, cantidad: l.cantidad })), tocadas: I.borrador.map(l => l.t || 0), movs: I.movs.map(m => JSON.parse(JSON.stringify(m))), error: S.invError || '', parado: !!S.invParado, camara: !!S.invCam, claveG: !!(S.cfg && S.cfg.claveG), cred: !!invCred(), enLista: !!listaAqui(), kg: invK(), ajenos: invAjenos().length, rec: I.rec ? JSON.parse(JSON.stringify(I.rec)) : null, camino: I.camino ? JSON.parse(JSON.stringify(I.camino)) : null }; };
window.__invLeido = cod => invLeido(cod);
window.__invSinAtar = async () => { invDatos().movs.forEach(m => { delete m.kg; delete m.dudoso; }); await invGuardar(); };   // como los dejo la version anterior
window.__invConsultar = () => invConsultar();
