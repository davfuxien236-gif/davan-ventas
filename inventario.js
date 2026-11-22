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
  if (!S.inv) { const g = S.meta.inv || {}; S.inv = { borrador: Array.isArray(g.borrador) ? g.borrador : [], movs: Array.isArray(g.movs) ? g.movs : [] }; }
  return S.inv;
}
const invVivo = m => m.estado === 'pendiente' || m.estado === 'enviada';
// lo de Inventario se guarda entero y de una vez (la lista y los movimientos): o queda todo, o queda como estaba
async function invGuardar() {
  const I = invDatos();
  let acabados = 0;
  I.movs = I.movs.filter(m => invVivo(m) || ++acabados <= INV_RECORDAR);
  const g = { borrador: I.borrador, movs: I.movs };
  await DB.metaSet({ inv: g });
  S.meta.inv = g;
}
function invZonasAqui() { return N.invZonas(S.meta.zonas, tiendaInfo().region); }
// de quien es la clave de gerencia de este aparato: lo dice el servidor en cada respuesta (una clave por gerente)
async function invDeQuien(r) {
  if (!r || !r.ok || !r.gerente || !S.cfg || r.gerente === S.cfg.gerente) return;
  S.cfg.gerente = String(r.gerente); S.meta.cfg = S.cfg;
  try { await DB.metaSet({ cfg: S.cfg }); } catch (e) {}
}
// (W3.5) cada movimiento es de la clave con la que se registro: con otra clave ni se manda ni se pregunta por el
const invK = () => (S.cfg && S.cfg.claveG ? N.invHuella(S.cfg.claveG) : '');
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
function invEntrar() {
  if (!S.cfg) return;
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
  const a = M.buscar(S.cat, k), lista = N.invSumar(invDatos().borrador, k, 1), l = lista.filter(x => x.codigo === k)[0];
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
    const p = N.invPoner(I.borrador, l.codigo, inp.value.trim());
    if (!p.ok) { aviso('La cantidad es un número entero de 0 a 9999'); inp.value = String(l.cantidad); return; }
    invCambiar(p.lista);
  });
  const menos = el('button', { type: 'button', text: '−', 'aria-label': 'Una menos de ' + l.codigo, onclick: () => invCambiar(N.invSumar(I.borrador, l.codigo, -1)) });
  const mas = el('button', { type: 'button', text: '+', 'aria-label': 'Una más de ' + l.codigo, onclick: () => invCambiar(N.invSumar(I.borrador, l.codigo, 1)) });
  const que = el('div', { class: 'que' }, [l.enCatalogo ? l.codigo + ' · ' + l.prenda : l.codigo + ' · NO ESTÁ EN EL CATÁLOGO',
    el('small', { text: !l.enCatalogo ? 'No entra: primero su alta en la MATRIZ' : l.cantidad < 1 ? 'En 0: no entra' : (l.proveedor || '') })]);
  const quitar = el('button', { type: 'button', class: 'quitar', text: 'Quitar', onclick: () => invCambiar(N.invQuitar(I.borrador, l.codigo)) });
  return el('li', { class: (!l.enCatalogo ? 'sinalta' : l.cantidad < 1 ? 'cero' : '') + (S.invNuevo === l.codigo ? ' nuevo' : ''), 'data-c': l.codigo }, [el('div', { class: 'cant' }, [menos, inp, mas]), que, quitar]);
}
const invPl = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
function pintarInv() {
  const I = invDatos(), R = N.invResumen(I.borrador, S.cat), ul = $('invLista');
  vaciar(ul);
  R.lineas.slice().reverse().forEach(l => ul.appendChild(invLinea(l)));           // lo ultimo leido, arriba
  ver($('invVacio'), !R.lineas.length);
  $('invCuenta').textContent = R.lineas.length ? invPl(R.codigos, 'código', 'códigos') + ' · ' + invPl(R.piezas, 'pieza', 'piezas') +
    (R.sinAlta.length ? ' · ' + R.sinAlta.length + ' sin alta' : '') + (R.enCero.length ? ' · ' + R.enCero.length + ' en 0' : '') : '';
  $('invRegistrar').disabled = !R.validas.length; $('invVaciar').disabled = !R.lineas.length;
  $('invQuien').textContent = S.cfg && S.cfg.gerente ? 'Gerente: ' + S.cfg.gerente : '';
  pintarInvMovs(); pintarInvFranjas();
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
  const I = invDatos(), Z = invZonasAqui(), nombres = Z.map(z => z.zona);
  let tipo = '', revisado = false;
  const selZona = selector(nombres, 'Elige la zona', S.invZona || ''), selDe = selector(nombres, 'Elige la zona'), selA = selector(nombres, 'Elige la zona');
  const nota = textoLibre('Proveedor, pedido… (opcional)'); nota.maxLength = 120;
  selZona.id = 'invZona'; selDe.id = 'invDe'; selA.id = 'invA'; nota.id = 'invNota';
  const cLleg = el('div', { class: 'oculto' }, [campo('Zona donde entró', selZona)]);
  const cTras = el('div', { class: 'oculto' }, [el('div', { class: 'dos' }, [campo('Sale de', selDe), campo('Va a', selA)])]);
  const res = el('div', { id: 'invResumen', style: 'margin-top:12px' }), conf = el('div', { id: 'invConfirma', style: 'margin-top:12px' });
  const R = () => N.invResumen(I.borrador, S.cat);
  const datos = () => (tipo === N.INV.LLEGADA ? { zona: selZona.value, nota: nota.value } : { de: selDe.value, a: selA.value, nota: nota.value });
  const queEs = (r, d) => (tipo === N.INV.LLEGADA ? 'LLEGADA a ' + d.zona : 'TRASPASO de ' + d.de + ' a ' + d.a) + ': ' + invPl(r.codigos, 'código', 'códigos') + ', ' + invPl(r.piezas, 'pieza', 'piezas');
  const pintar = () => {
    ver(cLleg, tipo === N.INV.LLEGADA); ver(cTras, tipo === N.INV.TRASPASO);
    const r = R(); vaciar(res);
    res.appendChild(el('div', { class: 'invRes', text: 'Entran ' + invPl(r.codigos, 'código', 'códigos') + ' · ' + invPl(r.piezas, 'pieza', 'piezas') }));
    if (r.sinAlta.length) res.appendChild(el('div', { class: 'franja ambar', style: 'margin-top:8px' }, [el('span', { text: 'No entran por no tener alta (se quedan en la lista): ' + r.sinAlta.join(', ') })]));
    if (r.enCero.length) res.appendChild(el('div', { class: 'pie', text: 'No entran por estar en 0: ' + r.enCero.join(', ') }));
  };
  const elegir = chips(['Llegada', 'Traspaso'], o => { tipo = o === 'Llegada' ? N.INV.LLEGADA : N.INV.TRASPASO; enHoja(''); pintar(); });
  hoja('Registrar la lista', [campo('¿Qué fue?', elegir), cLleg, cTras, campo('Nota', nota), res, conf,
    acciones('Revisar', async () => {
      const r = R(), d = datos(), falta = N.invFaltas(tipo, d, r, Z);
      if (falta) { enHoja(falta); return; }
      if (!revisado) {                                  // primer toque: se ensena y se congela
        revisado = true; enHoja('');
        [selZona, selDe, selA, nota].forEach(x => { x.disabled = true; }); elegir.querySelectorAll('button').forEach(b => { b.disabled = true; });
        vaciar(conf); conf.appendChild(el('div', { class: 'franja azul' }, [el('span', { text: 'Se va a registrar: ' + queEs(r, d) + '. Si está bien, toca «Sí, registrar»; si no, Cancelar.' })]));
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
  if (invVivo(m) && !invMio(m)) return ['gris', 'De otra clave'];
  if (m.estado === 'enviada' && m.detalle === N.INV_NO_ESTA) return ['ambar', 'No aparece'];
  if (m.estado === 'aplicada') return ['verde', 'Aplicado'];
  if (m.estado === 'revisar') return ['roja', 'Por revisar' + (m.revisar && m.revisar.length ? ' (' + m.revisar.length + ')' : '')];
  if (m.estado === 'rechazada') return ['roja', 'No aceptado'];
  if (m.estado === 'enviada') return ['azul', 'En la cola'];
  return ['ambar', 'Por mandar'];
}
const invTitulo = m => (m.tipo === N.INV.LLEGADA ? 'Llegada a ' + m.zona : 'Traspaso de ' + m.de + ' a ' + m.a);
function pintarInvMovs() {
  const I = invDatos(), ul = $('invMovs');
  vaciar(ul);
  I.movs.forEach(m => {
    const c = invChip(m);
    ul.appendChild(el('li', { 'data-id': m.id, 'data-e': m.estado }, [el('button', { type: 'button', onclick: () => invVer(m.id) }, [
      el('span', { text: invTitulo(m) }), el('span', { class: 'chipE ' + c[0], text: c[1] }),
      el('span', { class: 'abajo', text: fechaBonita(m.dia) + ' ' + String(m.hora).slice(0, 5) + ' · ' + invPl(m.codigos, 'código', 'códigos') + ', ' + invPl(m.piezas, 'pieza', 'piezas') + (m.nota ? ' · ' + m.nota : '') })])]));
  });
  $('invPie').textContent = I.movs.length ? 'Toca un movimiento para ver sus líneas. «En la cola» pasa a «Aplicado» cuando el sistema lo mete al inventario (1 o 2 minutos).'
    : 'Aquí sale lo que registres desde este aparato y si ya quedó aplicado en el inventario.';
}
function invPorQue(e) {
  return e === 'op' ? 'el servidor todavía no recibe inventario' : e === 'claveG' ? 'la clave de gerencia no vale' : e === 'clave' ? 'la clave de la tienda no vale' :
    e === 'aparato' ? 'gerencia tiene bloqueado este aparato' : e === 'lleno' ? 'la hoja de captura de este gerente no tiene filas libres' : e === 'sin red' ? 'no hay red' : e === 'sin respuesta' ? 'el servidor no contestó' : e;
}
function invVer(id) {
  const m = invDatos().movs.filter(x => x.id === id)[0];
  if (!m) return;
  const c = invChip(m), mal = {};
  (m.revisar || []).forEach(x => { mal[String(x.codigo).toUpperCase()] = x.detalle || 'por revisar'; });
  const lineas = el('ul', { class: 'elegir', id: 'invVerLineas' }, m.lineas.map(l => {
    const a = M.buscar(S.cat, l.codigo), r = mal[String(l.codigo).toUpperCase()];
    // (W3.5b) cada linea por revisar dice que hacer: si es de su fila (el molde la bloqueo, o se quedo sin Listo) se arregla en la hoja; si la dejo el director, se registra otra vez
    const queHacer = !r ? null : N.invDeFila(r) ? el('div', { class: 'pie', 'data-que': 'fila', text: 'Se arregla en tu hoja de captura: corrige esa fila y marca Listo otra vez. Aquí cambia solo.' })
      : el('div', { class: 'pie', 'data-que': 'otra', text: 'Esa fila ya no se vuelve a leer: registra esta línea otra vez (aquí, o en una fila nueva de tu hoja).' });
    return el('li', { style: 'padding:6px 0;border-bottom:1px solid var(--linea)' }, [l.cantidad + ' × ' + l.codigo + (a ? ' · ' + M.prendaDe(a) : ''), r ? el('div', { class: 'franja roja', style: 'margin:6px 0 0' }, [el('span', { text: 'Por revisar: ' + r })]) : null, queHacer]);
  }));
  const que = m.estado === 'aplicada' ? 'Aplicado en el inventario' + (m.detalle ? ' (' + m.detalle + ')' : '') + '.' :
    m.estado === 'revisar' ? 'El sistema dejó líneas por revisar' + (m.detalle ? ' (' + m.detalle + ')' : '') + '. Lo que no lleva aviso sí entró. En cada línea por revisar dice qué hacer.' :
    m.estado === 'rechazada' ? 'El servidor no lo aceptó (' + (m.error || '') + (m.detalle ? ': ' + m.detalle : '') + '). No se manda más: avisa a gerencia.' :
    m.estado === 'enviada' && m.detalle === N.INV_NO_ESTA ? 'El servidor lo recibió, pero con esta clave de gerencia ahora no lo encuentra. No se manda otra vez solo (podría entrar dos veces): míralo en la hoja de captura de quien lo registró.' :
    m.estado === 'enviada' ? 'Recibido por el servidor. Está en la cola: el sistema lo mete al inventario en 1 o 2 minutos.' :
    'Guardado en este aparato, por mandar' + (m.error ? ' (' + invPorQue(m.error) + ')' : '') + '.';
  const ajeno = invVivo(m) && !invMio(m), vuelve = N.invPuedeVolver(m);
  const deOtra = ajeno ? el('div', { class: 'franja azul', id: 'invVerAjeno' }, [el('span', { text: 'Se registró con otra clave de gerencia: con la de ahora ni se manda ni se pregunta por él. Sigue su camino cuando esa persona entre con la suya.' })]) : null;
  const volver = vuelve ? el('button', { type: 'button', id: 'invVolver', text: 'Devolver a la lista', onclick: () => invDevolver(m.id) }) : null;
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
  I.borrador = N.invDevolver(I.borrador, m); I.movs = I.movs.filter(x => x.id !== id);
  try { await invGuardar(); } catch (e) { I.borrador = antesB; I.movs = antesM; enHoja('No se pudo guardar en este aparato.'); return; }
  if (!invPorMandar()) { S.invError = ''; S.invParado = false; }
  cerrarHoja(); pintarInv(); aviso('Devuelto a la lista: ' + invPl(m.codigos, 'código', 'códigos') + ', ' + invPl(m.piezas, 'pieza', 'piezas'), 3000);
}
// (W3.5) lo registrado con otra clave que nunca se mando: quien esta delante dice que es suyo y sale con su clave
function invSonMios() {
  const k = invK(), suyos = invAdoptables();
  if (!k || !suyos.length) return;
  hoja('Mandar con mi clave', [el('p', { text: invPl(suyos.length, 'movimiento que nunca se mandó quedará', 'movimientos que nunca se mandaron quedarán') + ' a nombre de la clave de gerencia que tiene ahora este aparato.' }),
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
  if (!S.meta.zonas) franja('azul', 'Este servidor todavía no manda la lista de zonas: se usan las de siempre.');
  const aj = invAjenos(), adoptables = invAdoptables().length;
  if (aj.length) franja('azul', 'Hay ' + aj.length + ' movimiento(s) registrados con otra clave de gerencia: siguen su camino cuando esa persona entre con la suya.' + (adoptables ? ' ' + adoptables + ' nunca se mandaron.' : ''),
    adoptables ? el('button', { type: 'button', id: 'invSonMios', text: 'Son míos', onclick: invSonMios }) : null);
  if (!pend) return;
  const guardado = 'Lo registrado sigue guardado en este aparato (' + pend + ' por mandar)';
  if (e === 'op') franja('ambar', 'El servidor todavía no recibe inventario. ' + guardado + ' y se manda cuando esté listo.', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e === 'claveG') franja('roja', 'La clave de gerencia no vale. ' + guardado + '.', el('button', { type: 'button', text: 'Escribir la clave', onclick: invPedirClave }));
  else if (e === 'lleno') franja('roja', 'La hoja de captura de este gerente no tiene filas libres para esto. ' + guardado + '. Cuando gerencia haga sitio en esa hoja, toca «Probar otra vez».', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e === 'clave' || e === 'aparato' || e === 'cuerpo') franja('roja', 'El servidor no acepta lo que manda este aparato (' + invPorQue(e) + '). ' + guardado + '.', el('button', { type: 'button', text: 'Probar otra vez', onclick: () => invMandar(true) }));
  else if (e) franja('ambar', 'Hay ' + pend + ' movimiento(s) sin mandar (' + invPorQue(e) + (e === 'sin respuesta' && S.invFallo ? ': ' + S.invFallo : '') + '). Se mandan solos.');
}

// ------------------------------------------------------------------------------------- mandar y preguntar despues
async function invMandar(aMano) {
  if (S.invEnviando || !S.cfg || !S.cfg.claveG) return;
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
      try { r = await llamar('inventario', { claveG: S.cfg.claveG, movimiento: N.invCuerpo(m) }); S.invFallo = ''; } catch (e) { r = null; S.invFallo = porQueFallo(e); }
      await alResponder(r); await invDeQuien(r);
      const t = N.invTrasMandar(r, m);
      m.dudoso = dudaAntes || t.dudoso; if (t.estado === 'enviada') m.enviadaMs = Date.now();
      m.estado = t.estado; m.error = t.error; if (t.detalle) m.detalle = t.detalle; if (r && r.ok && r.gerente) m.gerente = String(r.gerente);
      try { await invGuardar(); } catch (e) {}
      if (t.estado === 'pendiente') {
        S.invError = t.error; S.invParado = t.parar; S.invIntentos = (S.invIntentos || 0) + 1;
        if (!t.parar) S.invReintento = setTimeout(() => invMandar(), window.__esperaMs ? window.__esperaMs(S.invIntentos) : N.espera(S.invIntentos));
        break;
      }
      S.invError = ''; S.invParado = false; S.invIntentos = 0;
    }
  } finally { S.invEnviando = false; if (!$('vInv').classList.contains('oculto')) pintarInv(); invConsultar(); }
}
// lo que esta en la cola del director: se pregunta de vez en cuando hasta que diga aplicado o por revisar
async function invConsultar() {
  clearTimeout(S.invConsulta);
  if (!S.cfg || !S.cfg.claveG) return;
  // (W3.5b) se pregunta por lo que esta en la cola y por lo que quedo por revisar (puede arreglarse en la hoja de captura); primero, la cola
  const I = invDatos(), cola = N.invPorPreguntar(I.movs, invK(), Date.now());
  if (!cola.length) return;
  if (!S.invConsultando && enRed()) {
    S.invConsultando = true;
    try {
      let r = null;
      try { r = await llamar('invEstado', { claveG: S.cfg.claveG, ids: cola.slice(0, 50).map(m => m.id) }, 20000); } catch (e) { r = null; }
      await alResponder(r); await invDeQuien(r);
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
async function invAlVolver() { if (S.cfg && S.cfg.claveG) { await invAtarViejos(); invMandar(); invConsultar(); } }
function invIniciar() {
  $('invEscanear').addEventListener('click', invEscanear);
  $('invCaja').addEventListener('input', invSugerir);
  $('invCaja').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); invEscrito(); } });
  $('invRegistrar').addEventListener('click', invRegistrar);
  $('invVaciar').addEventListener('click', invVaciar);
  $('invActualizar').addEventListener('click', () => { invMandar(true); invConsultar(); });
  $('invSalir').addEventListener('click', invQuitarClave);
}
// Para las simulaciones (no cambia nada de la pantalla):
window.__inv = () => { const I = invDatos(); return { gerente: (S.cfg && S.cfg.gerente) || '', borrador: I.borrador.map(l => Object.assign({}, l)), movs: I.movs.map(m => JSON.parse(JSON.stringify(m))), error: S.invError || '', parado: !!S.invParado, camara: !!S.invCam, claveG: !!(S.cfg && S.cfg.claveG), kg: invK(), ajenos: invAjenos().length }; };
window.__invLeido = cod => invLeido(cod);
window.__invSinAtar = async () => { invDatos().movs.forEach(m => { delete m.kg; delete m.dudoso; }); await invGuardar(); };   // como los dejo la version anterior
window.__invConsultar = () => invConsultar();
