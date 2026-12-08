'use strict';

// Selector de materias: la pagina. Elige las secciones aqui mismo, en el
// navegador (motor.js), con el catalogo del ciclo (datos.json) y, cuando la
// abre el bot en tu equipo, con tus datos (yo.json). No envia nada a ningun
// sitio: ni al portal de UTESA ni a un servidor.

(() => {
  const CLAVE = 'utesa-bot:v1';
  const CLAVE_IDIOMA = 'utesa-bot:idioma';
  const CLAVE_YO = 'utesa-bot:yo';
  const DIAS = ['L', 'MA', 'MI', 'J', 'V', 'S'];
  const INICIO = 420;       // 7:00 am, en minutos
  const PERIODO = 45;
  const PERIODOS = 20;      // la hoja termina a las 10:00 pm
  const RUTAS = 10;
  const MAX_MATERIAS = 24;
  const MAX_RESULTADOS = 40;
  const LABORABLES = DIAS.slice(0, 5);
  const ATAJOS = {
    manana: { dias: LABORABLES, desde: 0, hasta: 8 },    // 7:00 am a 1:00 pm
    tarde: { dias: LABORABLES, desde: 8, hasta: 14 },    // 1:00 a 5:30 pm
    noche: { dias: LABORABLES, desde: 14, hasta: 20 },   // 5:30 a 10:00 pm
    sabado: { dias: ['S'], desde: 0, hasta: 20 },
  };
  // La cifra y su unidad van unidas por un espacio duro para que no se separen.
  const NB = ' ';
  const ES_LOCAL = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const TEXTOS = window.UtesaTextos;
  const LECTOR = window.UtesaLector;

  const $ = (id) => document.getElementById(id);
  const nodo = {
    mesa: $('mesa'), datos: $('datos-ciclo'),
    idioma: $('idioma'), idiomaNombre: $('idioma-nombre'), idiomaCodigo: $('idioma-codigo'),
    buscar: $('buscar'), lista: $('lista-materias'), cuentaMaterias: $('cuenta-materias'),
    carrera: $('carrera'), campoTope: $('campo-tope'), tope: $('tope'), topeError: $('tope-error'),
    cerradas: $('cerradas'),
    hoja: $('hoja'), cuentaLibre: $('cuenta-libre'), borrar: $('borrar-libre'),
    sinHorario: $('sin-horario'), estado: $('estado-calculo'), resultado: $('resultado'),
    panelMaterias: $('panel-materias'), marcadas: $('marcadas'), alternar: $('alternar-materias'),
    barra: $('barra'), barraTitulo: $('barra-titulo'), barraDetalle: $('barra-detalle'),
    barraCopiar: $('barra-copiar'), barraAviso: $('barra-aviso'),
    perfilEstado: $('perfil-estado'), perfilTexto: $('perfil-texto'), perfilOlvidar: $('perfil-olvidar'),
    perfil: $('perfil'), lector: $('lector'), lectorCopiar: $('lector-copiar'), lectorAviso: $('lector-aviso'),
    requisito: $('requisito'), requisitoTitulo: $('requisito-titulo'), requisitoTexto: $('requisito-texto'),
    requisitoLista: $('requisito-lista'), requisitoPregunta: $('requisito-pregunta'),
    requisitoBotones: $('requisito-botones'), requisitoSeguir: $('requisito-seguir'), requisitoNo: $('requisito-no'),
    recomendadas: $('recomendadas'), recAyuda: $('recomendadas-ayuda'), recDetalle: $('recomendadas-detalle'),
    recFilas: $('recomendadas-filas'), recLeyenda: $('recomendadas-leyenda'),
    recMarcar: $('recomendadas-marcar'), recNota: $('recomendadas-nota'),
  };

  let motor = null;                 // elige en este hilo: da el catalogo y hace de respaldo
  let fuente = null;                // { datos, yo }: lo que se le pasa al motor
  let catalogo = null;              // el ciclo y la lista de materias
  let conPensum = false;            // se conocen tus pendientes (y con ellos, los creditos)
  const porCodigo = new Map();
  let pendientes = new Set();
  const estado = {
    materias: [], rutas: {}, libre: hojaVacia(),
    carrera: '', tope: null, cerradas: false, opcion: 0,
  };
  let respuesta = null;             // lo ultimo que devolvio el motor
  let falla = null;                 // { tipo: 'datos' | 'calculo' }
  let deshacer = null;              // la hoja de antes de «Borrar todo»
  let conservarOpcion = true;       // al abrir se respeta la opcion guardada
  let avisoLista = '';
  let perfil = null;                // { leido }: el perfil se trajo del portal (y no del bot)
  let perfilVisita = null;          // el perfil, si este navegador no deja guardarlo
  let perfilMalo = false;           // llego un perfil que no se pudo leer
  let perfilNuevo = false;          // el perfil acaba de llegar en esta visita
  let avisoLector = null;           // el aviso junto al boton del lector: una funcion que da su texto
  let avisoRecomendadas = null;     // lo que acaba de hacer «Marcar las más antiguas»: otra funcion que da su texto
  let fuenteLector = '';            // lector.js, listo para ir en un marcador

  // ------------------------------------------------------------------ idioma

  let idioma = TEXTOS.idiomas.find((i) => i.id === document.documentElement.dataset.idioma) || TEXTOS.idiomas[0];
  let T, numero, reglas, fechaLarga, relativo, enumeracion;

  function prepararIdioma() {
    T = TEXTOS.textos[idioma.id];
    numero = new Intl.NumberFormat(idioma.intl);
    reglas = idioma.sinPlural ? null : new Intl.PluralRules(idioma.intl);
    fechaLarga = new Intl.DateTimeFormat(idioma.intl, { dateStyle: 'long' });
    relativo = new Intl.RelativeTimeFormat(idioma.intl, { numeric: 'auto' });
    enumeracion = new Intl.ListFormat(idioma.intl, { style: 'long', type: 'conjunction' });
  }

  // El texto de una clave, con sus huecos {asi} rellenos. Si el texto cambia
  // con la cantidad, la forma se elige con datos.n.
  function t(clave, datos) {
    let v = T[clave];
    if (v === undefined) v = TEXTOS.textos[TEXTOS.porDefecto][clave];
    if (v === undefined) return clave;
    if (typeof v === 'object') v = (reglas && v[reglas.select(datos.n)]) || v.other;
    if (!datos) return v;
    return v.replace(/\{(\w+)\}/g, (hueco, k) => {
      if (!(k in datos)) return hueco;
      return typeof datos[k] === 'number' ? numero.format(datos[k]) : String(datos[k]);
    });
  }

  const nombreDia = (d) => T.dias[DIAS.indexOf(d)] || d;
  const diaCorto = (d) => T.diasCortos[DIAS.indexOf(d)] || d;

  function lista(items) {
    if (!idioma.y) return enumeracion.format(items);
    return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${idioma.y} ${items[items.length - 1]}`;
  }

  function fechaTexto(f) {
    return idioma.meses ? `${f.getDate()} ${idioma.meses[f.getMonth()]} ${f.getFullYear()}` : fechaLarga.format(f);
  }

  function haceTexto(dias) {
    if (!idioma.hace) return relativo.format(-dias, 'day');
    if (dias === 0) return idioma.hace.hoy;
    return dias === 1 ? idioma.hace.ayer : idioma.hace.dias.replace('{n}', numero.format(dias));
  }

  // ------------------------------------------------------------------ utilidades

  function el(etiqueta, attrs, ...hijos) {
    const n = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden') n[k] = true;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const h of hijos.flat()) if (h != null && h !== false) n.append(h);
    return n;
  }

  function hojaVacia() {
    return Object.fromEntries(DIAS.map((d) => [d, new Array(PERIODOS).fill(false)]));
  }
  const copiaHoja = (h) => Object.fromEntries(DIAS.map((d) => [d, h[d].slice()]));
  const periodosLibres = () => DIAS.reduce((n, d) => n + estado.libre[d].filter(Boolean).length, 0);
  const limitar = (x, a, b) => Math.min(b, Math.max(a, x));
  const plano = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

  // Las horas, como se escriben en cada idioma: «5:30 pm», «5:30 PM» o «17:30».
  function hora(min) {
    const h = Math.floor(min / 60), m = String(min % 60).padStart(2, '0');
    return idioma.reloj === 24 ? `${h}:${m}` : `${((h + 11) % 12) + 1}:${m}`;
  }
  const meridiano = (min) => (min < 720 ? idioma.am : idioma.pm);
  const horaLarga = (min) => (idioma.reloj === 24 ? hora(min) : `${hora(min)}${NB}${meridiano(min)}`);
  function tramo(ini, fin) {
    if (idioma.reloj === 24) return `${hora(ini)}${idioma.hasta}${hora(fin)}`;
    return meridiano(ini) === meridiano(fin)
      ? `${hora(ini)}${idioma.hasta}${hora(fin)}${NB}${meridiano(fin)}`
      : `${horaLarga(ini)}${idioma.hasta}${horaLarga(fin)}`;
  }
  function duracion(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return [h ? `${h}${NB}h` : '', m ? `${m}${NB}min` : ''].filter(Boolean).join(' ') || `0${NB}min`;
  }

  // «Lun y Mié, 6:15 a 7:45 pm; Vie, 8:30 a 10:00 am»
  function textoBloques(bloques) {
    const grupos = new Map();
    for (const [dia, ini, fin] of bloques) {
      const k = `${ini}-${fin}`;
      if (!grupos.has(k)) grupos.set(k, { ini, fin, dias: [] });
      grupos.get(k).dias.push(dia);
    }
    return [...grupos.values()].map((g) => {
      const dias = g.dias.sort((a, b) => DIAS.indexOf(a) - DIAS.indexOf(b)).map(diaCorto);
      return `${lista(dias)}, ${tramo(g.ini, g.fin)}`;
    }).join('; ');
  }

  const partesCodigo = (cod) => {
    const m = /^([A-Z]+)(.*)$/.exec(cod);
    return m ? [m[1], m[2]] : ['', cod];
  };
  const codigoBonito = (cod) => partesCodigo(cod).filter(Boolean).join('-');
  // El portal numera los ciclos pegados: «12027» es el ciclo 1 de 2027.
  const cicloTexto = (c) => (/^\d{5}$/.test(c) ? `${c[0]}-${c.slice(1)}` : String(c));

  function crearPlaca(cod, ruta) {
    const [letras, num] = partesCodigo(cod);
    return el('span', { class: ruta == null ? 'placa' : `placa ruta-${ruta}`, translate: 'no' },
      el('span', { class: 'placa__letras', text: letras }), ' ',
      el('span', { class: 'placa__num', text: num }));
  }

  // El nombre de una materia viene del portal, en espanol, sea cual sea el idioma.
  const nombreDe = (m) => (m && m.nombre ? { lang: 'es', text: m.nombre } : { text: t('sinNombre') });

  function textoCreditos(cr, incompleto) {
    const texto = t('creditos', { n: cr });
    return incompleto ? texto.replace(numero.format(cr), `${numero.format(cr)}+`) : texto;
  }

  // ------------------------------------------------------------------ guardado

  function guardar() {
    try {
      localStorage.setItem(CLAVE, JSON.stringify({
        materias: estado.materias, rutas: estado.rutas,
        libre: Object.fromEntries(DIAS.map((d) => [d, estado.libre[d].map((x) => (x ? '1' : '0')).join('')])),
        carrera: estado.carrera, tope: estado.tope, cerradas: estado.cerradas, opcion: estado.opcion,
      }));
    } catch { /* sin almacenamiento la pagina funciona igual, solo no recuerda */ }
    try { history.replaceState(null, '', aEnlace()); } catch { /* sin historial tampoco pasa nada */ }
  }

  // El plan viaja tambien en la direccion (#m=...&l=...): se puede guardar en
  // favoritos o abrir en otra pestaña. Es un fragmento: no se envia a ningun sitio.
  function aEnlace() {
    const p = new URLSearchParams();
    p.set('m', estado.materias.join('.'));
    p.set('r', estado.materias.map((c) => estado.rutas[c]).join(''));
    p.set('l', DIAS.map((d) => parseInt(estado.libre[d].map((x) => (x ? 1 : 0)).join(''), 2).toString(16).padStart(5, '0')).join(''));
    if (estado.carrera !== catalogo.carrera) p.set('c', estado.carrera || '-');
    if (estado.tope != null) p.set('t', String(estado.tope));
    if (estado.cerradas) p.set('x', '1');
    if (estado.opcion) p.set('o', String(estado.opcion + 1));
    return `#${p}`;
  }

  function deEnlace() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (!p.has('m')) return null;
    const materias = (p.get('m') || '').split('.').filter(Boolean);
    const rutas = p.get('r') || '';
    const hex = /^[0-9a-f]{30}$/.test(p.get('l') || '') ? p.get('l') : '0'.repeat(30);
    return {
      materias,
      rutas: Object.fromEntries(materias.map((c, i) => [c, /^\d$/.test(rutas[i] || '') ? Number(rutas[i]) : null])),
      libre: Object.fromEntries(DIAS.map((d, i) => [d, parseInt(hex.slice(i * 5, i * 5 + 5), 16).toString(2).padStart(PERIODOS, '0')])),
      carrera: p.has('c') ? (p.get('c') === '-' ? '' : p.get('c')) : catalogo.carrera,
      tope: p.has('t') ? Number(p.get('t')) : null,
      cerradas: p.get('x') === '1',
      opcion: p.has('o') ? Number(p.get('o')) - 1 : 0,
    };
  }

  function leerGuardado() {
    try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch { return null; }
  }

  const recuperar = () => aplicar(deEnlace() || leerGuardado());

  function aplicar(g) {
    if (!g || typeof g !== 'object' || !Array.isArray(g.materias)) return false;
    avisoRecomendadas = null;         // el plan es otro: lo que se acababa de marcar ya no cuenta
    estado.materias =[...new Set(g.materias)].filter((c) => porCodigo.has(c)).slice(0, MAX_MATERIAS);
    estado.rutas = {};
    for (const c of estado.materias) {
      const r = g.rutas && g.rutas[c];
      if (Number.isInteger(r) && r >= 0 && r < RUTAS) estado.rutas[c] = r; else asignarRuta(c);
    }
    for (const d of DIAS) {
      const marcas = g.libre && typeof g.libre[d] === 'string' ? g.libre[d] : '';
      estado.libre[d] = Array.from({ length: PERIODOS }, (_, p) => marcas[p] === '1');
    }
    estado.carrera = catalogo.carreras.includes(g.carrera) ? g.carrera : (g.carrera === '' ? '' : catalogo.carrera);
    // Sin tus pendientes no se conocen los creditos: el tope no tendria efecto.
    estado.tope = conPensum && Number.isInteger(g.tope) && g.tope >= 1 && g.tope <= 60 ? g.tope : null;
    estado.cerradas = g.cerradas === true;
    estado.opcion = Number.isInteger(g.opcion) && g.opcion >= 0 ? g.opcion : 0;
    return true;
  }

  function asignarRuta(cod) {
    const usadas = new Set(estado.materias.filter((c) => c !== cod).map((c) => estado.rutas[c]));
    let r = 0;
    while (r < RUTAS && usadas.has(r)) r++;
    estado.rutas[cod] = r < RUTAS ? r : estado.materias.indexOf(cod) % RUTAS;
  }

  // ------------------------------------------------------------------ materias

  // «Décimo Primer Cuatrimestre» -> 11. Las electivas no llevan numero.
  const ORDINALES = {
    primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4, quinto: 5, sexto: 6,
    septimo: 7, octavo: 8, noveno: 9, decimo: 10, undecimo: 11, duodecimo: 12,
  };
  function numeroDeCuatrimestre(nombre) {
    let n = 0;
    for (const palabra of plano(nombre || '').split(/[^a-z]+/)) n += ORDINALES[palabra] || 0;
    return n;
  }

  // Lo que una materia exige y el estudiante aun no ha aprobado: `sinCursar`,
  // lo que ni siquiera cursa ahora (tiene que darlo antes), y `enCurso`. Los
  // prerrequisitos vienen con las pendientes de su perfil: uno que no esta
  // entre ellas ya esta aprobado. Devuelve null si no se conocen sus
  // pendientes o si no le falta nada.
  function requisitosDe(cod) {
    const yo = conPensum && fuente && fuente.yo;
    const p = yo && yo.pendientes.find((m) => m.codigo === cod);
    if (!p) return null;
    const cursando = new Set(yo.cursando || []);
    // «Aprobar todas las asignaturas hasta el cuatrimestre 9, incluido.»
    const hasta = Number((/hasta el cuatrimestre\s+(\d+)/i.exec(p.nota_requisitos || '') || [])[1]) || null;
    const faltan = yo.pendientes.filter((m) => {
      if (m.codigo === cod) return false;
      if ((p.prerrequisitos || []).includes(m.codigo)) return true;
      const n = hasta ? numeroDeCuatrimestre(m.cuatrimestre) : 0;
      return n > 0 && n <= hasta;
    }).map((m) => m.codigo);
    if (!faltan.length) return null;
    return { hasta, sinCursar: faltan.filter((c) => !cursando.has(c)), enCurso: faltan.filter((c) => cursando.has(c)) };
  }

  // La alerta: dice que falta y pregunta si se marca de todos modos. Devuelve
  // una promesa con la respuesta (true: marcarla). Tiene dos mensajes. Si
  // algo no esta aprobado ni en curso, hay que darlo antes y lo prudente es
  // no marcarla. Si todo lo que falta se esta cursando ahora, solo depende de
  // aprobarlo, y lo normal es seguir: por eso cambia cual es el boton principal.
  function preguntarRequisito(cod, req) {
    const d = nodo.requisito;
    // Sin <dialog> no se pregunta: el aviso sale igual junto a las secciones.
    if (typeof d.showModal !== 'function') return Promise.resolve(true);
    const materia = codigoBonito(cod);
    const soloEnCurso = req.sinCursar.length === 0;
    nodo.requisitoTitulo.textContent = t(soloEnCurso ? 'reqTituloCurso' : 'reqTitulo');
    if (req.hasta) nodo.requisitoTexto.textContent = t(soloEnCurso ? 'reqTextoHastaCurso' : 'reqTextoHasta', { materia, n: req.hasta });
    else nodo.requisitoTexto.textContent = t(soloEnCurso ? 'reqTextoCurso' : 'reqTexto', { materia });
    nodo.requisitoPregunta.textContent = t(soloEnCurso ? 'reqSiApruebas' : 'reqPrimero');
    // El boton principal va al final y recibe el foco.
    const principal = soloEnCurso ? nodo.requisitoSeguir : nodo.requisitoNo;
    const otro = soloEnCurso ? nodo.requisitoNo : nodo.requisitoSeguir;
    principal.classList.add('boton--primario');
    otro.classList.remove('boton--primario');
    nodo.requisitoBotones.append(otro, principal);
    const fila = (c, enCurso) => el('li', { class: 'dialogo__fila' }, crearPlaca(c, null),
      el('span', { class: 'materia__texto' },
        el('span', { class: 'materia__nombre', ...nombreDe(porCodigo.get(c)) }), ' ',
        el('span', { class: 'materia__meta', text: mayuscula(t(enCurso ? 'metaEnCurso' : 'reqFalta')) })));
    nodo.requisitoLista.replaceChildren(
      ...req.sinCursar.map((c) => fila(c, false)), ...req.enCurso.map((c) => fila(c, true)));
    return new Promise((resolver) => {
      responderRequisito = resolver;
      d.showModal();
      principal.focus();
      nodo.requisitoLista.scrollTop = 0;
    });
  }

  // La respuesta se da al pulsar, sin esperar al evento `close` del dialogo:
  // el navegador lo entrega con el siguiente fotograma y, con la pestaña en
  // segundo plano, ese fotograma no llega. `close` queda para Escape.
  let responderRequisito = null;
  function cerrarRequisito(seguir) {
    const responder = responderRequisito;
    responderRequisito = null;
    if (nodo.requisito.open) nodo.requisito.close();
    if (responder) responder(seguir);
  }
  nodo.requisitoSeguir.addEventListener('click', () => cerrarRequisito(true));
  nodo.requisitoNo.addEventListener('click', () => cerrarRequisito(false));
  nodo.requisito.addEventListener('close', () => cerrarRequisito(false));

  function metaDe(m) {
    const partes = [];
    if (m.creditos != null) partes.push(t('cr', { n: m.creditos }));
    if (!m.secciones) partes.push(t('metaSinSecciones'));
    else if (!m.abiertas) partes.push(m.secciones === 1 ? t('metaUnaCerrada') : t('metaTodasCerradas', { n: m.secciones }));
    else if (m.abiertas === m.secciones) partes.push(t('secciones', { n: m.secciones }));
    else partes.push(t('metaAbiertas', { a: m.abiertas, n: m.secciones }));
    if (m.electiva) partes.push(t('metaElectiva'));
    if (m.preseleccionada) partes.push(t('metaPreseleccionada'));
    else if (m.cursando) partes.push(t('metaEnCurso'));
    const req = requisitosDe(m.codigo);
    if (req && req.hasta) partes.push(t('metaRequiereHasta', { n: req.hasta }));
    else if (req && req.sinCursar.length) partes.push(t('metaRequiere', { de: lista(req.sinCursar.map(codigoBonito)) }));
    else if (req) partes.push(t('metaDepende', { de: lista(req.enCurso.map(codigoBonito)) }));
    return mayuscula(partes.join(' · '));
  }

  function filaMateria(cod) {
    const m = porCodigo.get(cod);
    const marcada = estado.materias.includes(cod);
    return el('li', null, el('label', { class: 'materia' },
      el('input', { type: 'checkbox', name: 'materia', value: cod, checked: marcada }),
      crearPlaca(cod, marcada ? estado.rutas[cod] : null),
      el('span', { class: 'materia__texto' },
        el('span', { class: 'materia__nombre', ...nombreDe(m) }), ' ',
        el('span', { class: 'materia__meta', text: metaDe(m) }))));
  }

  function buscarMaterias(texto) {
    const q = plano(texto).trim();
    const qc = q.replace(/[^a-z0-9]/g, '');
    const palabras = q.split(/\s+/).filter(Boolean);
    const hallazgos = [];
    for (const m of catalogo.materias) {
      const porCod = qc !== '' && m.cod.startsWith(qc);
      if (porCod || palabras.every((p) => m.busca.includes(p))) {
        hallazgos.push({ m, orden: (porCod ? 0 : 2) + (pendientes.has(m.codigo) ? 0 : 1) });
      }
    }
    hallazgos.sort((a, b) => a.orden - b.orden || (a.m.codigo < b.m.codigo ? -1 : 1));
    return hallazgos.map((x) => x.m.codigo);
  }

  // Sin buscar nada, la lista trae lo tuyo: tus pendientes si se conocen y, si
  // no, las materias con el codigo de tu carrera.
  function listaInicial() {
    if (conPensum) {
      const otras = estado.materias.filter((c) => !pendientes.has(c));
      const codigos = [...otras, ...catalogo.pendientes.filter((c) => porCodigo.has(c))];
      return { codigos, nota: codigos.length ? null : t('listaSinPendientes') };
    }
    if (!estado.carrera) return { codigos: estado.materias.slice(), nota: t('listaElegirCarrera') };
    const propias = catalogo.materias.filter((m) => m.codigo.startsWith(estado.carrera)).map((m) => m.codigo);
    return {
      codigos: [...estado.materias.filter((c) => !c.startsWith(estado.carrera)), ...propias],
      nota: t(propias.length ? 'listaCarreraNota' : 'listaCarreraVacia', { c: estado.carrera }),
    };
  }

  function pintarLista() {
    const texto = nodo.buscar.value.trim();
    let codigos, nota = null;
    if (texto === '') {
      ({ codigos, nota } = listaInicial());
    } else {
      const todas = buscarMaterias(texto);
      codigos = todas.slice(0, MAX_RESULTADOS);
      if (!todas.length) nota = t('listaNinguna', { q: texto });
      else if (todas.length > codigos.length) nota = t('listaMas', { n: todas.length - codigos.length });
    }
    nodo.lista.replaceChildren(...codigos.map(filaMateria));
    if (nota) nodo.lista.append(el('li', { class: 'lista__nota', text: nota }));
    nodo.lista.scrollTop = 0;
  }

  function pintarCuentaMaterias() {
    const n = estado.materias.length;
    let cr = 0, sinDato = false;
    for (const c of estado.materias) {
      const v = porCodigo.get(c).creditos;
      if (v == null) sinDato = true; else cr += v;
    }
    let cuenta = t('cuentaNinguna');
    if (n) cuenta = conPensum ? `${t('cuentaMarcadas', { n })} · ${textoCreditos(cr, sinDato)}` : t('cuentaMarcadas', { n });
    nodo.cuentaMaterias.textContent = avisoLista || cuenta;
    // Las placas marcadas: lo que queda a la vista en el telefono con la lista plegada.
    nodo.marcadas.replaceChildren(...(n
      ? estado.materias.map((c) => el('li', null, crearPlaca(c, estado.rutas[c]),
        el('span', { class: 'sr', lang: 'es', text: ` ${porCodigo.get(c).nombre || ''}` })))
      : [el('li', { class: 'marcadas__nada', text: t('marcadasNada') })]));
  }

  function plegarMaterias(abierta) {
    nodo.panelMaterias.classList.toggle('materias--abierta', abierta);
    nodo.alternar.setAttribute('aria-expanded', String(abierta));
    nodo.alternar.textContent = t(abierta ? 'ocultarLista' : 'cambiarMaterias');
  }

  nodo.alternar.addEventListener('click', () => {
    plegarMaterias(nodo.alternar.getAttribute('aria-expanded') !== 'true');
  });

  // Una materia se marca en dos sitios, su casilla de la lista y su placa de
  // las recomendadas: los dos quedan como diga el estado.
  function reflejarMateria(cod) {
    const marcada = estado.materias.includes(cod);
    const clase = marcada ? `placa ruta-${estado.rutas[cod]}` : 'placa';
    const casilla = [...nodo.lista.querySelectorAll('input[name="materia"]')].find((i) => i.value === cod);
    if (casilla) {
      casilla.checked = marcada;
      casilla.closest('.materia').querySelector('.placa').className = clase;
    }
    const marca = [...nodo.recFilas.querySelectorAll('.marca')].find((b) => b.dataset.cod === cod);
    if (marca) {
      marca.setAttribute('aria-pressed', String(marcada));
      marca.querySelector('.placa').className = clase;
    }
  }

  // Marca o quita una materia, se pida en la lista o en las recomendadas.
  function cambiarMateria(cod, marcar) {
    avisoLista = '';
    avisoRecomendadas = null;
    pintarAccionRecomendadas();
    const hecho = () => {
      reflejarMateria(cod);
      pintarCuentaMaterias();
      guardar();
      programar();
    };
    if (!marcar) {
      estado.materias = estado.materias.filter((c) => c !== cod);
      delete estado.rutas[cod];
      hecho();
      return;
    }
    if (estado.materias.includes(cod)) {
      reflejarMateria(cod);
      return;
    }
    if (estado.materias.length >= MAX_MATERIAS) {
      avisoLista = t('maximoMaterias', { n: MAX_MATERIAS });
      reflejarMateria(cod);
      pintarCuentaMaterias();
      return;
    }
    const poner = () => {
      estado.materias.push(cod);
      asignarRuta(cod);
      hecho();
    };
    const req = requisitosDe(cod);
    if (!req) {
      poner();
      return;
    }
    // Le falta un prerrequisito: queda sin marcar hasta que responda en la alerta.
    reflejarMateria(cod);
    pintarCuentaMaterias();
    preguntarRequisito(cod, req).then((seguir) => {
      if (seguir && !estado.materias.includes(cod) && estado.materias.length < MAX_MATERIAS) poner();
    });
  }

  nodo.lista.addEventListener('change', (e) => {
    const casilla = e.target;
    if (!(casilla instanceof HTMLInputElement) || casilla.name !== 'materia') return;
    cambiarMateria(casilla.value, casilla.checked);
  });

  // ------------------------------------------------------------------ recomendadas

  // Lo que le falta y no cursa ahora, por cuatrimestre de su pensum: lo mas
  // antiguo arriba, que es lo que conviene tomar primero. Las electivas y lo
  // que no dice cuatrimestre van al final.
  function gruposRecomendados() {
    const grupos = new Map();
    for (const cod of catalogo.pendientes) {
      const m = porCodigo.get(cod);
      if (!m || m.cursando) continue;
      const n = m.electiva ? 0 : numeroDeCuatrimestre(m.cuatrimestre);
      const clave = m.electiva ? 'electivas' : (n ? `c${n}` : 'otras');
      if (!grupos.has(clave)) grupos.set(clave, { clave, n, orden: m.electiva ? 1000 : (n || 2000), codigos: [] });
      grupos.get(clave).codigos.push(cod);
    }
    return [...grupos.values()].sort((a, b) => a.orden - b.orden);
  }

  // Aun no se puede tomar: le falta un prerrequisito que ni siquiera cursa, o
  // este ciclo no tiene secciones donde entrar.
  function enEspera(m) {
    const req = requisitosDe(m.codigo);
    return Boolean(req && req.sinCursar.length) || !(estado.cerradas ? m.secciones : m.abiertas);
  }

  function pintarRecomendadas() {
    const grupos = conPensum ? gruposRecomendados() : [];
    nodo.recomendadas.hidden = grupos.length === 0;
    let hayEspera = false;
    nodo.recFilas.replaceChildren(...grupos.map((g) => {
      const id = `rec-${g.clave}`;
      const rotulo = g.clave === 'electivas' ? t('recElectivas') : g.clave === 'otras' ? t('recOtras') : t('recCiclo', { n: g.n });
      return el('div', { class: 'recomendadas__fila', role: 'group', 'aria-labelledby': id },
        el('span', { class: 'recomendadas__ciclo', id, text: rotulo }),
        el('div', { class: 'recomendadas__marcas' }, g.codigos.map((cod) => {
          const m = porCodigo.get(cod);
          const marcada = estado.materias.includes(cod);
          const espera = enEspera(m);
          hayEspera = hayEspera || espera;
          return el('button', {
            type: 'button', class: espera ? 'marca marca--espera' : 'marca',
            'aria-pressed': String(marcada), 'data-cod': cod,
          },
          crearPlaca(cod, marcada ? estado.rutas[cod] : null),
          el('span', { class: 'sr' }, ' ', el('span', nombreDe(m)), `. ${metaDe(m)}`));
        })));
    }));
    nodo.recLeyenda.hidden = !hayEspera;
    verRecomendada(null);
    pintarAccionRecomendadas();
  }

  // Junto al boton: lo que hara (hasta que tope) o lo que acaba de hacer.
  function pintarAccionRecomendadas() {
    if (avisoRecomendadas) nodo.recNota.textContent = avisoRecomendadas();
    else nodo.recNota.textContent = estado.tope == null ? t('recSinTope') : t('recConTope', { n: estado.tope });
  }

  // Una materia con sus correquisitos pendientes que no cursa ahora: van
  // juntas o no van (la teoria y su taller, por ejemplo).
  function conCorrequisitos(cod) {
    const juntas = [cod];
    for (let i = 0; i < juntas.length; i++) {
      for (const p of fuente.yo.pendientes) {
        const lazos = p.correquisitos || [];
        const ligadas = p.codigo === juntas[i] ? lazos : (lazos.includes(juntas[i]) ? [p.codigo] : []);
        for (const c of ligadas) {
          const m = porCodigo.get(c);
          if (m && pendientes.has(c) && !m.cursando && !juntas.includes(c)) juntas.push(c);
        }
      }
    }
    return juntas;
  }

  // Marca lo mas antiguo que se puede tomar, en el orden de las filas, hasta
  // el tope de creditos; sin tope, todo. Suma a lo que ya este marcado y no
  // toca lo que esta en espera. Los correquisitos entran juntos o no entran.
  // No pregunta por los prerrequisitos en curso, que al pre-seleccionar son
  // lo normal: lo dice al terminar, y el aviso sale tambien junto a las secciones.
  function marcarAntiguas() {
    if (!conPensum) return;
    verRecomendada(null);
    const tope = estado.tope;
    let creditos = 0;
    for (const c of estado.materias) creditos += porCodigo.get(c).creditos || 0;
    const nuevas = [];
    const vistas = new Set();
    let tomables = 0, sinSitio = false, llena = false;
    for (const g of gruposRecomendados()) {
      for (const cod of g.codigos) {
        if (vistas.has(cod)) continue;
        const juntas = conCorrequisitos(cod);
        juntas.forEach((c) => vistas.add(c));
        if (juntas.some((c) => enEspera(porCodigo.get(c)))) continue;
        tomables += juntas.length;
        const faltan = juntas.filter((c) => !estado.materias.includes(c));
        if (!faltan.length) continue;
        const suma = faltan.reduce((s, c) => s + (porCodigo.get(c).creditos || 0), 0);
        if (estado.materias.length + faltan.length > MAX_MATERIAS) {
          llena = true;
        } else if (tope != null && creditos + suma > tope) {
          sinSitio = true;
        } else {
          for (const c of faltan) {
            estado.materias.push(c);
            asignarRuta(c);
            nuevas.push(c);
          }
          creditos += suma;
        }
      }
    }
    avisoLista = '';
    if (nuevas.length) {
      // Ninguna de las nuevas esta en espera: si exige algo, es algo en curso.
      const dependen = nuevas.filter((c) => requisitosDe(c)).length;
      avisoRecomendadas = () => (dependen
        ? `${t('recHecho', { n: nuevas.length })} ${t('recHechoCurso', { n: dependen })}`
        : t('recHecho', { n: nuevas.length }));
      nuevas.forEach(reflejarMateria);
      pintarCuentaMaterias();
      guardar();
      programar();
    } else if (!tomables) {
      avisoRecomendadas = () => t('recNinguna');
    } else if (llena) {
      avisoRecomendadas = () => t('maximoMaterias', { n: MAX_MATERIAS });
    } else if (sinSitio) {
      avisoRecomendadas = () => t('recSinSitio', { n: tope });
    } else {
      avisoRecomendadas = () => t('recYaTodas');
    }
    pintarAccionRecomendadas();
  }

  nodo.recMarcar.addEventListener('click', marcarAntiguas);

  // Bajo el titulo va la ayuda y, al pasar por una placa o pulsarla, la materia
  // de esa placa: en el telefono no hay otra manera de leer su nombre sin
  // bajar a la lista. Quien usa un lector de pantalla ya lo oye en el boton.
  function verRecomendada(cod) {
    const m = cod ? porCodigo.get(cod) : null;
    nodo.recAyuda.hidden = Boolean(m);
    nodo.recDetalle.hidden = !m;
    if (!m) return;
    nodo.recDetalle.replaceChildren(
      el('strong', null, el('span', { translate: 'no', text: codigoBonito(cod) }), ' ', el('span', nombreDe(m))),
      el('span', { class: 'recomendadas__meta', text: metaDe(m) }));
  }

  const marcaDe = (e) => (e.target instanceof Element ? e.target.closest('.marca') : null);
  const marcaEnFoco = () => {
    const a = document.activeElement;
    return a instanceof HTMLElement && a.classList.contains('marca') && nodo.recFilas.contains(a) ? a.dataset.cod : null;
  };

  nodo.recFilas.addEventListener('click', (e) => {
    const marca = marcaDe(e);
    if (!marca) return;
    verRecomendada(marca.dataset.cod);
    cambiarMateria(marca.dataset.cod, marca.getAttribute('aria-pressed') !== 'true');
  });
  nodo.recFilas.addEventListener('pointerover', (e) => {
    const marca = marcaDe(e);
    if (marca && e.pointerType === 'mouse') verRecomendada(marca.dataset.cod);
  });
  nodo.recFilas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') verRecomendada(marcaEnFoco());
  });
  nodo.recFilas.addEventListener('focusin', (e) => {
    const marca = marcaDe(e);
    if (marca) verRecomendada(marca.dataset.cod);
  });
  nodo.recFilas.addEventListener('focusout', (e) => {
    if (!(e.relatedTarget instanceof Node) || !nodo.recFilas.contains(e.relatedTarget)) verRecomendada(null);
  });

  nodo.buscar.addEventListener('input', pintarLista);

  // ------------------------------------------------------------------ el perfil del portal

  // El lector (lector.js), pulsado en el portal, abre esta pagina con el perfil
  // en la direccion: #yo=... Se comprueba, se guarda en este navegador y la
  // direccion deja de llevarlo.
  // Devuelve null si la direccion no trae perfil, true si lo trajo y se guardo,
  // y false si lo que trajo no se pudo leer.
  function tomarPerfilDeLaDireccion() {
    const cifrado = new URLSearchParams(location.hash.slice(1)).get('yo');
    if (cifrado === null) return null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sin historial */ }
    const leido = LECTOR ? LECTOR.descifrar(cifrado) : null;
    if (!leido) {
      perfilMalo = true;
      return false;
    }
    if (!leido.leido) leido.leido = new Date().toISOString();
    // «nuevo» sobrevive a una recarga: la primera vez que se usa el perfil se
    // empieza por su carrera y por lo ya pre-seleccionado.
    try {
      localStorage.setItem(CLAVE_YO, JSON.stringify({ ...leido, nuevo: true }));
    } catch {
      perfilVisita = leido;
      perfilNuevo = true;
    }
    return true;
  }

  function perfilGuardado() {
    if (perfilVisita) return perfilVisita;
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE_YO) || 'null');
      // Lo guardado pasa otra vez por la comprobacion del lector.
      const bueno = g && g.yo ? LECTOR.descifrar(LECTOR.codificar(g.yo, g.leido)) : null;
      if (bueno && g.nuevo) {
        perfilNuevo = true;
        localStorage.setItem(CLAVE_YO, JSON.stringify(bueno));
      }
      return bueno;
    } catch {
      return null;
    }
  }

  function pintarPerfil() {
    nodo.perfilEstado.hidden = !perfil && !perfilMalo;
    nodo.perfilOlvidar.hidden = !perfil;
    const partes = [];
    if (perfilMalo) partes.push(t('perfilMalo'));
    if (perfil) {
      // El tablero del portal cuenta las pendientes del pensum; las electivas van aparte.
      const electivas = fuente.yo.pendientes.filter((p) => /electiv/i.test(p.cuatrimestre || '')).length;
      partes.push(t('perfilEstado', {
        fecha: fechaTexto(new Date(perfil.leido)), n: fuente.yo.pendientes.length - electivas,
        e: electivas ? t('perfilElectivas', { n: electivas }) : '',
      }));
    }
    nodo.perfilTexto.textContent = partes.join(' ');
    nodo.lectorAviso.textContent = avisoLector ? avisoLector() : '';
  }

  // El marcador: lector.js entero mas la llamada que lo pone a leer, con la
  // direccion de esta pagina y los textos del aviso en el idioma elegido.
  function marcador() {
    const destino = location.origin + location.pathname;
    const textos = {
      titulo: t('titulo'), leyendo: t('lectorLeyendo'), listo: t('lectorListo'),
      listoElectiva: t('lectorListoElectiva'), listoElectivas: t('lectorListoElectivas'),
      abrir: t('lectorAbrir'),
      cerrar: t('lectorCerrar'), sinSesion: t('lectorSinSesion'), otroSitio: t('lectorOtroSitio'), fallo: t('lectorFallo'),
    };
    const llamada = `UtesaLector.leer(${JSON.stringify(destino)},${JSON.stringify(textos)});void 0;`;
    return `javascript:${encodeURIComponent(`${fuenteLector}\n${llamada}`)}`;
  }

  async function prepararLector() {
    try {
      if (!fuenteLector) {
        const r = await fetch('lector.js', { cache: 'no-cache' });
        if (!r.ok) throw new Error(String(r.status));
        // Sin comentarios ni sangrias: el marcador pesa menos.
        fuenteLector = (await r.text()).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n');
      }
      nodo.lector.href = marcador();
      return true;
    } catch {
      avisoLector = () => t('perfilNoListo');
      pintarPerfil();
      return false;
    }
  }

  nodo.perfil.addEventListener('toggle', () => {
    if (nodo.perfil.open) prepararLector();
  });

  // El marcador se arrastra a la barra de marcadores: pulsado aqui no hace nada.
  nodo.lector.addEventListener('click', (e) => {
    e.preventDefault();
    avisoLector = () => t('perfilArrastra');
    pintarPerfil();
  });

  nodo.lectorCopiar.addEventListener('click', async () => {
    if (!(await prepararLector())) return;
    avisoLector = (await copiar(marcador())) ? () => t('perfilCopiado') : () => t('copiaFallo');
    pintarPerfil();
  });

  nodo.perfilOlvidar.addEventListener('click', () => {
    try { localStorage.removeItem(CLAVE_YO); } catch { /* no habia nada guardado */ }
    location.reload();
  });

  // ------------------------------------------------------------------ ajustes

  function pintarCarreras() {
    nodo.carrera.replaceChildren(el('option', { value: '', text: t('carreraCualquiera') }),
      ...catalogo.carreras.map((c) => el('option', { value: c, text: c, translate: 'no' })));
    nodo.carrera.value = estado.carrera;
  }

  nodo.carrera.addEventListener('change', () => {
    estado.carrera = nodo.carrera.value;
    // Sin tus pendientes, la lista inicial son las materias de la carrera.
    if (!conPensum && nodo.buscar.value.trim() === '') pintarLista();
    guardar();
    programar();
  });

  nodo.cerradas.addEventListener('change', () => {
    estado.cerradas = nodo.cerradas.checked;
    if (catalogo) pintarRecomendadas();   // una materia con todo cerrado deja de estar en espera
    guardar();
    programar();
  });

  nodo.tope.addEventListener('input', () => {
    const texto = nodo.tope.value.trim();
    const v = texto === '' ? null : Number(texto);
    const valido = !nodo.tope.validity.badInput && (v === null || (Number.isInteger(v) && v >= 1 && v <= 60));
    nodo.topeError.hidden = valido;
    if (valido) {
      nodo.tope.removeAttribute('aria-invalid');
      nodo.tope.removeAttribute('aria-describedby');
      if (v !== estado.tope) {
        estado.tope = v;
        avisoRecomendadas = null;
        pintarAccionRecomendadas();
        guardar();
        programar();
      }
    } else {
      nodo.tope.setAttribute('aria-invalid', 'true');
      nodo.tope.setAttribute('aria-describedby', 'tope-error');
    }
  });

  // ------------------------------------------------------------------ hoja semanal

  const celdas = [];                // celdas[dia][periodo]
  const titulos = [];
  const capaClases = {};            // dia -> contenedor de las barras
  const barras = new Map();         // clave de la barra -> elemento
  let foco = [0, 0];
  let arrastre = null;
  let punteroReciente = -1e9;

  // Se vuelve a construir al cambiar de idioma: los dias y las horas van escritos.
  function construirHoja() {
    celdas.length = 0;
    titulos.length = 0;
    barras.clear();
    const cab = el('div', { class: 'hoja__cab' }, el('span', { 'aria-hidden': 'true' }));
    const cuerpo = el('div', { class: 'hoja__cuerpo' });
    const horas = el('div', { class: 'horas', 'aria-hidden': 'true' });
    for (let p = 0; p < PERIODOS; p++) horas.append(el('span', { text: horaLarga(INICIO + p * PERIODO) }));
    cuerpo.append(horas);
    DIAS.forEach((d, i) => {
      const titulo = el('button', {
        type: 'button', class: 'dia__titulo', 'data-dia': i, 'aria-pressed': 'false',
        'aria-label': t('diaTodo', { dia: nombreDia(d) }),
      }, el('span', { class: 'dia__largo', text: nombreDia(d) }), el('span', { class: 'dia__corto', text: diaCorto(d) }));
      titulos.push(titulo);
      cab.append(titulo);
      const columna = el('div', { class: 'dia', role: 'group', 'aria-label': nombreDia(d) });
      celdas.push([]);
      for (let p = 0; p < PERIODOS; p++) {
        const ini = INICIO + p * PERIODO;
        const c = el('button', {
          type: 'button', class: 'celda', 'data-dia': i, 'data-p': p, 'aria-pressed': 'false',
          tabindex: i === foco[0] && p === foco[1] ? '0' : '-1',
          'aria-label': t('celda', { dia: nombreDia(d), a: horaLarga(ini), b: horaLarga(ini + PERIODO) }),
        });
        celdas[i].push(c);
        columna.append(c);
      }
      capaClases[d] = el('div', { class: 'dia__clases', 'aria-hidden': 'true' });
      columna.append(capaClases[d]);
      cuerpo.append(columna);
    });
    nodo.hoja.replaceChildren(cab, cuerpo);
  }

  function pintarHoja() {
    DIAS.forEach((d, i) => {
      let todo = true;
      for (let p = 0; p < PERIODOS; p++) {
        const libre = Boolean(estado.libre[d][p]);
        const v = libre ? 'true' : 'false';
        const c = celdas[i][p];
        if (c.getAttribute('aria-pressed') !== v) c.setAttribute('aria-pressed', v);
        // Filo del tramo pintado: el lado que no toca otro período disponible.
        c.classList.toggle('celda--filo-i', libre && !(i > 0 && estado.libre[DIAS[i - 1]][p]));
        c.classList.toggle('celda--filo-d', libre && !(i < DIAS.length - 1 && estado.libre[DIAS[i + 1]][p]));
        if (!libre) todo = false;
      }
      titulos[i].setAttribute('aria-pressed', String(todo));
    });
    for (const boton of document.querySelectorAll('[data-atajo]')) {
      const a = ATAJOS[boton.dataset.atajo];
      boton.setAttribute('aria-pressed', String(a.dias.every((d) => estado.libre[d].slice(a.desde, a.hasta).every(Boolean))));
    }
    const n = periodosLibres();
    if (n) {
      // «75 h disponibles»: en el telefono queda solo la cifra, que va junto al titulo.
      const [antes, despues] = t('cuentaLibre', { t: '{t}' }).split('{t}');
      nodo.cuentaLibre.replaceChildren(
        el('span', { class: 'solo-ancho', text: antes }), duracion(n * PERIODO),
        el('span', { class: 'solo-ancho', text: despues }));
    } else {
      nodo.cuentaLibre.textContent = t('sinMarcar');
    }
    nodo.borrar.textContent = t(deshacer ? 'deshacer' : 'borrar');
    nodo.borrar.setAttribute('aria-label', t(deshacer ? 'deshacerAria' : 'borrarAria'));
    nodo.borrar.hidden = !deshacer && n === 0;
  }

  function cambioLibre() {
    deshacer = null;
    pintarHoja();
    guardar();
    programar();
  }

  function enfocar(d, p) {
    celdas[foco[0]][foco[1]].tabIndex = -1;
    foco = [d, p];
    celdas[d][p].tabIndex = 0;
    celdas[d][p].focus();
  }

  function rectangulo(d2, p2) {
    const { d, p, valor, base } = arrastre;
    const [d0, d1] = d < d2 ? [d, d2] : [d2, d];
    const [p0, p1] = p < p2 ? [p, p2] : [p2, p];
    DIAS.forEach((dia, i) => {
      for (let j = 0; j < PERIODOS; j++) {
        estado.libre[dia][j] = i >= d0 && i <= d1 && j >= p0 && j <= p1 ? valor : base[dia][j];
      }
    });
    pintarHoja();
  }

  // La hoja se mide una vez por arrastre, en coordenadas de pagina, para no
  // forzar el calculo de la disposicion en cada movimiento.
  function medirHoja() {
    const primera = celdas[0][0].getBoundingClientRect();
    const ultima = celdas[0][PERIODOS - 1].getBoundingClientRect();
    return {
      izquierdas: celdas.map((columna) => columna[0].getBoundingClientRect().left + window.scrollX),
      arriba: primera.top + window.scrollY,
      alto: (ultima.bottom - primera.top) / PERIODOS,
    };
  }

  function celdaBajo(x, y) {
    const { izquierdas, arriba, alto } = arrastre.medida;
    let d = 0;
    izquierdas.forEach((izquierda, i) => { if (x >= izquierda) d = i; });
    return [d, limitar(Math.floor((y - arriba) / alto), 0, PERIODOS - 1)];
  }

  function alMover(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const [d, p] = celdaBajo(e.pageX, e.pageY);
    if (d !== arrastre.ud || p !== arrastre.up) {
      arrastre.ud = d;
      arrastre.up = p;
      rectangulo(d, p);
    }
  }

  function terminarArrastre(cancelado) {
    window.removeEventListener('pointermove', alMover);
    window.removeEventListener('pointerup', alSoltar);
    window.removeEventListener('pointercancel', alSoltar);
    if (cancelado) estado.libre = arrastre.base;
    arrastre = null;
    punteroReciente = performance.now();
    cambioLibre();
  }

  function alSoltar(e) {
    if (arrastre && e.pointerId === arrastre.id) terminarArrastre(e.type === 'pointercancel');
  }

  // Raton y lapiz pintan un rectangulo al arrastrar; el dedo marca con un toque
  // (asi la pagina se puede seguir desplazando).
  nodo.hoja.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.celda');
    if (!c || e.button !== 0 || e.pointerType === 'touch') return;
    if (arrastre) terminarArrastre(false);      // un arrastre que se quedo sin soltar
    const d = Number(c.dataset.dia), p = Number(c.dataset.p);
    celdas[foco[0]][foco[1]].tabIndex = -1;
    foco = [d, p];
    c.tabIndex = 0;
    arrastre = {
      id: e.pointerId, d, p, ud: d, up: p, medida: medirHoja(),
      valor: !estado.libre[DIAS[d]][p], base: copiaHoja(estado.libre),
    };
    rectangulo(d, p);
    window.addEventListener('pointermove', alMover);
    window.addEventListener('pointerup', alSoltar);
    window.addEventListener('pointercancel', alSoltar);
  });

  nodo.hoja.addEventListener('click', (e) => {
    const titulo = e.target.closest('.dia__titulo');
    if (titulo) {
      const dia = DIAS[Number(titulo.dataset.dia)];
      estado.libre[dia].fill(!estado.libre[dia].every(Boolean));
      cambioLibre();
      return;
    }
    const c = e.target.closest('.celda');
    // Un clic de raton ya se atendio en pointerdown; aqui llegan teclado y dedo.
    if (!c || (e.detail !== 0 && performance.now() - punteroReciente < 400)) return;
    const d = Number(c.dataset.dia), p = Number(c.dataset.p);
    estado.libre[DIAS[d]][p] = !estado.libre[DIAS[d]][p];
    celdas[foco[0]][foco[1]].tabIndex = -1;
    foco = [d, p];
    c.tabIndex = 0;
    cambioLibre();
  });

  nodo.hoja.addEventListener('keydown', (e) => {
    const c = e.target.closest('.celda');
    if (!c || e.altKey || e.ctrlKey || e.metaKey) return;
    const d0 = Number(c.dataset.dia), p0 = Number(c.dataset.p);
    let d = d0, p = p0;
    switch (e.key) {
      case 'ArrowUp': p--; break;
      case 'ArrowDown': p++; break;
      case 'ArrowLeft': d--; break;
      case 'ArrowRight': d++; break;
      case 'Home': p = 0; break;
      case 'End': p = PERIODOS - 1; break;
      default: return;
    }
    e.preventDefault();
    d = limitar(d, 0, DIAS.length - 1);
    p = limitar(p, 0, PERIODOS - 1);
    if (e.shiftKey) {
      // Con Mayus, el estado de la celda de salida se extiende hasta la de llegada.
      const valor = estado.libre[DIAS[d0]][p0];
      let cambio = false;
      for (let j = Math.min(p0, p); j <= Math.max(p0, p); j++) {
        if (estado.libre[DIAS[d]][j] !== valor) {
          estado.libre[DIAS[d]][j] = valor;
          cambio = true;
        }
      }
      if (cambio) cambioLibre();
    }
    enfocar(d, p);
  });

  for (const boton of document.querySelectorAll('[data-atajo]')) {
    boton.addEventListener('click', () => {
      const a = ATAJOS[boton.dataset.atajo];
      const valor = boton.getAttribute('aria-pressed') !== 'true';
      for (const d of a.dias) estado.libre[d].fill(valor, a.desde, a.hasta);
      cambioLibre();
    });
  }

  nodo.borrar.addEventListener('click', () => {
    if (deshacer) {
      estado.libre = deshacer;
      deshacer = null;
    } else {
      deshacer = copiaHoja(estado.libre);
      estado.libre = hojaVacia();
    }
    pintarHoja();
    guardar();
    programar();
  });

  function pintarClases(opcion) {
    const vistas = new Set();
    const sinHora = [];
    for (const s of opcion ? opcion.secciones : []) {
      const ruta = estado.rutas[s.codigo] ?? RUTAS - 1;
      const [letras, num] = partesCodigo(s.codigo);
      if (!s.bloques.length) {
        sinHora.push(el('span', { class: `ficha ruta-${ruta}`, translate: 'no', text: `${letras} ${num}` }));
        continue;
      }
      const sub = [t('sec', { s: s.clave.split('-').pop() }), s.aula].filter(Boolean).join(' · ');
      for (const [dia, ini, fin] of s.bloques) {
        if (!capaClases[dia]) continue;
        const k = [s.clave, dia, ini, fin, ruta, sub].join('|');
        vistas.add(k);
        if (barras.has(k)) continue;
        const desde = limitar(ini, INICIO, INICIO + PERIODOS * PERIODO);
        const hasta = limitar(fin, desde, INICIO + PERIODOS * PERIODO);
        const barra = el('div', { class: `clase ruta-${ruta}` },
          el('span', { class: 'clase__cod' },
            el('span', { class: 'clase__letras', text: `${letras} ` }),
            el('span', { text: num })),
          el('span', { class: 'clase__sub', text: sub }));
        barra.style.setProperty('--ini', String(desde));
        barra.style.setProperty('--dur', String(hasta - desde));
        capaClases[dia].append(barra);
        barras.set(k, barra);
      }
    }
    for (const [k, barra] of barras) {
      if (!vistas.has(k)) {
        barra.remove();
        barras.delete(k);
      }
    }
    nodo.sinHorario.hidden = !sinHora.length;
    nodo.sinHorario.replaceChildren(...(sinHora.length ? [t('sinHorarioLista'), ...sinHora] : []));
  }

  // ------------------------------------------------------------------ resultado

  function textoMotivo(m) {
    if (m.tipo === 'no_ofrecida') return t('motivoNoOfrecida');
    if (m.tipo === 'correquisito') return t('motivoCorrequisito', { de: lista(m.de.map(codigoBonito)) });
    if (m.tipo === 'choque') return t(m.tope ? 'motivoChoqueTope' : 'motivoChoque');
    const partes = [];
    if (m.cerradas) partes.push(t('parteCerradas', { n: m.cerradas }));
    if (m.otra_carrera) partes.push(t('parteOtraCarrera', { n: m.otra_carrera }));
    if (m.fuera_total) partes.push(t('parteFuera', { n: m.fuera_total }));
    return t('motivoNinguna', { partes: partes.join(', ') });
  }

  function textoAviso(a) {
    if (a.tipo === 'cortado') return t('avisoCortado');
    const cod = codigoBonito(a.codigo);
    const de = lista((a.de || []).map(codigoBonito));
    switch (a.tipo) {
      case 'no_pendiente': return t(estado.tope ? 'avisoNoPendienteTope' : 'avisoNoPendiente', { cod });
      case 'depende_en_curso': return t('avisoDependeEnCurso', { cod, de });
      case 'prerrequisito_pendiente': return t('avisoPrerrequisito', { cod, de });
      case 'correquisito': return t('avisoCorrequisito', { cod, de });
      case 'nota': return `${cod}: ${a.texto || ''}`;
      default: return '';
    }
  }

  // Con que materias elegidas se pisa un horario.
  function sePisaCon(bloques, opcion) {
    return opcion.secciones
      .filter((s) => s.bloques.some(([d, i, f]) => bloques.some(([d2, i2, f2]) => d === d2 && i < f2 && i2 < f)))
      .map((s) => codigoBonito(s.codigo));
  }

  function itemFuera(f, opcion) {
    const m = f.motivo;
    const texto = el('div', { class: 'fuera__texto' },
      el('span', { class: 'fuera__nombre', ...nombreDe(f) }),
      el('span', { class: 'fuera__motivo', text: textoMotivo(m) }));
    let soloTope = false;               // si no entro solo por el tope, otras horas no ayudan
    if (m.tipo === 'choque' && opcion && m.candidatas && m.candidatas.length) {
      const huecos = el('ul', { class: 'fuera__huecos' });
      soloTope = Boolean(m.tope);
      for (const s of m.candidatas) {
        const con = sePisaCon(s.bloques, opcion);
        if (con.length) soloTope = false;
        const horario = s.bloques.length ? textoBloques(s.bloques) : t('sinHorarioFijo');
        const causa = con.length ? t('sePisaCon', { x: lista(con) }) : t(m.tope ? 'noCabeTope' : 'noCabeDemas');
        huecos.append(el('li', { text: t('seccionCausa', { s: s.seccion, horario, causa }) }));
      }
      if (m.candidatas_total > m.candidatas.length) {
        huecos.append(el('li', { class: 'fuera__motivo', text: t('masSecciones', { n: m.candidatas_total - m.candidatas.length }) }));
      }
      texto.append(huecos);
    }
    // Sugerencia, tanto si ninguna seccion cabe como si las que caben chocan:
    // los horarios en que si se ofrece, fuera de lo marcado como disponible.
    // Cada fila es un horario con todas sus secciones; el motor los entrega
    // ordenados, primero el mas cercano a lo marcado.
    if (!soloTope && m.fuera_de_horario && m.fuera_de_horario.length) {
      const huecos = el('ul', { class: 'fuera__huecos' });
      for (const s of m.fuera_de_horario) {
        if (!s.bloques.length) continue;
        const horario = textoBloques(s.bloques);
        const secciones = [s.seccion, ...(s.otras || [])];
        let quien;
        if (secciones.length === 1) quien = t('seccionHorario', { s: s.seccion, horario });
        else if (secciones.length > 5) quien = t('seccionesHorarioMas', { lista: secciones.slice(0, 4).join(', '), n: secciones.length - 4, horario });
        else quien = t('seccionesHorario', { lista: lista(secciones), horario });
        const boton = el('button', { type: 'button', class: 'boton boton--chico', text: t('anadirHorario') });
        boton.setAttribute('aria-label', t('anadirHorarioAria', { cod: codigoBonito(f.codigo), horario }));
        boton.addEventListener('click', () => anadirHorario(s.bloques));
        huecos.append(el('li', { class: 'fuera__hueco' }, el('span', { text: quien }), boton));
      }
      const horarios = m.fuera_horarios || m.fuera_de_horario.length;
      if (horarios > m.fuera_de_horario.length) {
        huecos.append(el('li', { class: 'fuera__motivo', text: t('masHorarios', { n: horarios - m.fuera_de_horario.length }) }));
      }
      if (huecos.children.length) {
        texto.append(el('p', { class: 'fuera__sugerencia', text: horarios > 1 ? t('sugerenciaVarias') : t('sugerenciaUna') }), huecos);
      }
    }
    return el('li', { class: 'fuera' }, crearPlaca(f.codigo, estado.rutas[f.codigo] ?? null), texto);
  }

  // Marca como disponible el horario de una seccion que se quedo fuera.
  function anadirHorario(bloques) {
    for (const [dia, ini, fin] of bloques) {
      if (!estado.libre[dia]) continue;
      const desde = limitar(Math.floor((ini - INICIO) / PERIODO), 0, PERIODOS);
      const hasta = limitar(Math.ceil((fin - INICIO) / PERIODO), 0, PERIODOS);
      estado.libre[dia].fill(true, desde, hasta);
    }
    cambioLibre();
    nodo.hoja.focus({ preventScroll: true });
    nodo.hoja.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }

  function bloqueFuera(fuera, opcion) {
    return fuera.length
      ? el('section', { class: 'bloque' }, el('h3', { text: t('noEntraron') }), el('ul', null, fuera.map((f) => itemFuera(f, opcion))))
      : null;
  }

  function bloqueAvisos() {
    const textos = (respuesta.avisos || []).map(textoAviso).filter(Boolean);
    return textos.length
      ? el('section', { class: 'bloque' }, el('h3', { text: t('avisos') }),
        el('ul', { class: 'avisos' }, textos.map((texto) => el('li', { text: texto }))))
      : null;
  }

  const horarioDe = (s) => (s.bloques.length ? textoBloques(s.bloques) : t('SinHorarioFijo'));

  function itemClave(s) {
    const extra = [];
    if (s.modalidad && s.modalidad !== 'Presencial') extra.push(s.modalidad);
    if (s.nota) extra.push(s.nota);
    if (s.otras.length === 1) extra.push(t('tambienUna', { s: s.otras[0] }));
    else if (s.otras.length > 5) extra.push(t('tambienMuchas', { lista: s.otras.slice(0, 4).join(', '), n: s.otras.length - 4 }));
    else if (s.otras.length) extra.push(t('tambienVarias', { lista: lista(s.otras) }));
    const horario = horarioDe(s);
    return el('li', { class: 'clave' },
      crearPlaca(s.codigo, estado.rutas[s.codigo] ?? RUTAS - 1),
      el('div', { class: 'clave__texto' },
        el('div', { class: 'clave__linea' },
          el('span', { class: 'clave__codigo', translate: 'no', text: s.clave }),
          s.creditos != null && el('span', { class: 'clave__creditos', text: t('cr', { n: s.creditos }) })),
        el('span', { class: 'clave__nombre', ...nombreDe(s) }),
        el('span', { class: 'clave__horario', text: s.aula ? `${horario} · ${t('aula', { a: s.aula })}` : horario }),
        s.cerrada && el('span', { class: 'clave__extra clave__alerta', text: t('seccionCerrada') }),
        extra.length > 0 && el('span', { class: 'clave__extra', text: `${extra.join(' · ')}.` })));
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch { /* sin permiso o sin API: se intenta a la antigua */ }
    const antes = document.activeElement;
    const area = el('textarea', { class: 'sr', readonly: true, tabindex: '-1', 'aria-hidden': 'true' });
    area.value = texto;
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* tampoco */ }
    area.remove();
    if (antes instanceof HTMLElement) antes.focus({ preventScroll: true });
    return ok;
  }

  let opcionVista = null;           // la opcion que se esta mostrando

  async function copiarClaves() {
    const lineas = opcionVista.secciones.map((s) => `${s.clave}  ${s.nombre}  (${s.bloques.length ? textoBloques(s.bloques) : t('sinHorarioFijo')})`);
    const ok = await copiar(lineas.join('\n').replaceAll(NB, ' '));
    return ok ? t('copiadas', { n: lineas.length }) : '';
  }

  // La barra del telefono: el resultado y «Copiar claves» sin bajar hasta el final.
  function pintarBarra(titulo, detalle, conCopia, destino = '#panel-resultado') {
    nodo.barra.hidden = !titulo;
    nodo.barra.querySelector('.barra__resumen').setAttribute('href', destino);
    nodo.barraTitulo.textContent = titulo || '';
    nodo.barraDetalle.textContent = detalle || '';
    nodo.barraCopiar.hidden = !conCopia;
    nodo.barraAviso.textContent = '';
  }

  nodo.barraCopiar.addEventListener('click', async () => {
    if (!opcionVista) return;
    const hecho = await copiarClaves();
    nodo.barraDetalle.textContent = hecho || t('copiaFalloBarra');
    nodo.barraAviso.textContent = hecho ? `${hecho}.` : t('copiaFallo');
  });

  function pintarFallo() {
    const reintentar = el('button', { type: 'button', class: 'boton', text: t('reintentar') });
    reintentar.addEventListener('click', () => (catalogo ? calcular() : location.reload()));
    const caja = el('div', { class: 'fallo', role: 'alert' },
      el('strong', { text: t(falla.tipo === 'datos' ? 'falloTitulo' : 'falloCalculo') }));
    if (falla.tipo === 'datos') {
      if (ES_LOCAL) caja.append(el('p', { text: t('falloLocal') }), el('code', { translate: 'no', text: 'python bot/utesa_bot.py web' }));
      else caja.append(el('p', { text: t('falloConexion') }));
    }
    caja.append(reintentar);
    nodo.resultado.replaceChildren(caja);
    nodo.estado.textContent = t('estadoSinDatos');
    pintarBarra(t('barraSinDatos'), t('barraVerAviso'), false);
    pintarClases(null);
  }

  function pintarResultado() {
    const r = nodo.resultado;
    r.removeAttribute('aria-busy');
    opcionVista = null;

    if (falla) {
      pintarFallo();
      return;
    }
    if (!catalogo) {
      r.replaceChildren(el('p', { class: 'vacio', text: t('cargandoMaterias') }));
      return;
    }
    if (!estado.materias.length) {
      r.replaceChildren(el('p', { class: 'vacio' },
        el('strong', { text: t('vacioMarcaTitulo') }), t(conPensum ? 'vacioMarcaTexto' : 'vacioMarcaTextoPublico')));
      nodo.estado.textContent = '';
      pintarBarra('', '', false);
      pintarClases(null);
      return;
    }
    if (!periodosLibres()) {
      // Las materias marcadas quedan listadas, a la espera de horario.
      r.replaceChildren(
        el('p', { class: 'vacio' }, el('strong', { text: t('vacioPintaTitulo') }), t('vacioPintaTexto')),
        el('p', { class: 'resumen resumen--espera' },
          el('strong', { text: t('materiasN', { n: estado.materias.length }) }), ` ${t('enEspera')}`),
        el('ol', { class: 'claves' }, estado.materias.map((cod) => {
          const m = porCodigo.get(cod);
          return el('li', { class: 'clave' }, crearPlaca(cod, estado.rutas[cod]),
            el('div', { class: 'clave__texto' },
              el('span', { class: 'clave__codigo', translate: 'no', text: codigoBonito(cod) }),
              el('span', { class: 'clave__nombre', ...nombreDe(m) }),
              el('span', { class: 'clave__extra', text: metaDe(m) })));
        })));
      nodo.estado.textContent = t('estadoEnEspera');
      pintarBarra(mayuscula(t('vacioPintaTitulo')).replace(/\.$/, ''), t('barraEnEspera', { n: estado.materias.length }), false, '#hoja');
      pintarClases(null);
      return;
    }
    if (!respuesta) {
      r.replaceChildren(el('p', { class: 'vacio', text: t('buscando') }));
      pintarBarra(t('barraBuscando'), '', false);
      pintarClases(null);
      return;
    }

    const opciones = respuesta.opciones;
    if (!opciones.length) {
      r.replaceChildren(...[
        el('p', { class: 'vacio' }, el('strong', { text: t('ningunaTitulo') }), t('ningunaTexto')),
        bloqueFuera(respuesta.fuera, null), bloqueAvisos(),
      ].filter(Boolean));
      nodo.estado.textContent = t('estadoSinCombinacion');
      pintarBarra(t('barraNinguna'), t('barraVerPorQue'), false);
      pintarClases(null);
      return;
    }

    estado.opcion = limitar(estado.opcion, 0, opciones.length - 1);
    const op = opciones[estado.opcion];
    const piezas = [];

    if (opciones.length > 1) {
      piezas.push(el('fieldset', { class: 'opciones' }, el('legend', { class: 'sr', text: t('opcionesLeyenda') }),
        opciones.map((_, i) => el('label', { class: 'opcion' },
          el('input', { type: 'radio', name: 'opcion', value: i, checked: i === estado.opcion }),
          el('span', { text: t('opcionN', { n: i + 1 }) })))));
    }

    // Con tus pendientes se cuentan creditos; sin ellos, las horas de clase.
    const minutos = op.secciones.reduce((n, s) => n + s.bloques.reduce((x, [, ini, fin]) => x + fin - ini, 0), 0);
    const conCreditos = op.secciones.some((s) => s.creditos != null);
    const carga = conCreditos
      ? textoCreditos(op.creditos, op.secciones.some((s) => s.creditos == null))
      : (minutos ? t('horasSemana', { t: duracion(minutos) }) : '');
    const cuantas = t('resumenMaterias', { n: op.secciones.length, m: respuesta.pedidas });
    const datos = [carga, t('diasConClase', { n: op.dias }), op.huecos ? t('espera', { t: duracion(op.huecos) }) : ''];
    piezas.push(el('p', { class: 'resumen' }, el('strong', { text: cuantas }), ` · ${datos.filter(Boolean).join(' · ')}`));

    const aviso = el('span', { class: 'acciones__estado', role: 'status' });
    const boton = el('button', { type: 'button', class: 'boton boton--primario', text: t('copiar') });
    boton.addEventListener('click', async () => {
      const hecho = await copiarClaves();
      aviso.textContent = hecho ? t('copiadasPega', { hecho }) : t('copiaFalloLargo');
    });
    piezas.push(el('div', { class: 'acciones' }, boton, aviso));

    piezas.push(el('ol', { class: 'claves' }, op.secciones.map(itemClave)));
    piezas.push(bloqueFuera(op.fuera, op), bloqueAvisos());
    r.replaceChildren(...piezas.filter(Boolean));
    nodo.estado.textContent = opciones.length > 1
      ? t('estadoOpcion', { n: estado.opcion + 1, m: opciones.length })
      : t('estadoUnaOpcion');
    opcionVista = op;
    // En la barra del telefono caben los creditos; las horas de clase, no.
    pintarBarra(cuantas, conCreditos ? `${carga} · ${t('barraVerSecciones')}` : mayuscula(t('barraVerSecciones')), true);
    pintarClases(op);
  }

  nodo.resultado.addEventListener('change', (e) => {
    if (e.target.name !== 'opcion') return;
    estado.opcion = Number(e.target.value);
    guardar();
    pintarResultado();
    nodo.resultado.querySelector('input[name="opcion"]:checked')?.focus();
  });

  // ------------------------------------------------------------------ el motor

  // La busqueda corre en un hilo aparte (un Worker con motor.js) para que la
  // pagina no se quede quieta con las combinaciones largas. Si el navegador no
  // lo permite, elige el motor de este hilo.
  let obrero = null;
  let obreroRoto = typeof Worker === 'undefined';
  let enCurso = null;               // { pedido, ok, mal }: la busqueda que espera respuesta

  function crearObrero() {
    if (obreroRoto) return null;
    try {
      const w = new Worker('motor.js');
      w.onmessage = ({ data }) => {
        const busqueda = enCurso;
        enCurso = null;
        if (!busqueda) return;
        if (data && data.respuesta) busqueda.ok(data.respuesta);
        else busqueda.mal(new Error((data && data.error) || 'motor'));
      };
      w.onerror = (e) => {
        // El hilo no arranco o se rompio: desde ahora elige este.
        e.preventDefault();
        obreroRoto = true;
        w.terminate();
        obrero = null;
        const busqueda = enCurso;
        enCurso = null;
        if (busqueda) elegirAqui(busqueda.pedido).then(busqueda.ok, busqueda.mal);
      };
      w.postMessage({ tipo: 'datos', datos: fuente.datos, yo: fuente.yo });
      return w;
    } catch {
      obreroRoto = true;
      return null;
    }
  }

  const elegirAqui = (pedido) => new Promise((ok) => { ok(motor.elegir(pedido)); });

  function cancelarBusqueda() {
    if (!enCurso) return;
    // Un Worker no se interrumpe: se cierra y el siguiente pedido abre otro.
    obrero.terminate();
    obrero = null;
    enCurso.mal(Object.assign(new Error('cancelada'), { name: 'AbortError' }));
    enCurso = null;
  }

  function elegir(pedido) {
    cancelarBusqueda();
    if (!obrero) obrero = crearObrero();
    if (!obrero) return elegirAqui(pedido);
    return new Promise((ok, mal) => {
      enCurso = { pedido, ok, mal };
      obrero.postMessage({ tipo: 'elegir', pedido });
    });
  }

  function pedido() {
    const libre = {};
    for (const d of DIAS) {
      const tramos = [];
      let ini = -1;
      for (let p = 0; p <= PERIODOS; p++) {
        const marcado = p < PERIODOS && estado.libre[d][p];
        if (marcado && ini < 0) ini = p;
        if (!marcado && ini >= 0) {
          tramos.push([INICIO + ini * PERIODO, INICIO + p * PERIODO]);
          ini = -1;
        }
      }
      if (tramos.length) libre[d] = tramos;
    }
    return {
      materias: estado.materias, libre, carrera: estado.carrera,
      max_creditos: estado.tope, incluir_cerradas: estado.cerradas,
    };
  }

  let temporizador = 0;
  let turno = 0;

  function programar() {
    clearTimeout(temporizador);
    if (!catalogo) return;
    if (!estado.materias.length || !periodosLibres()) calcular();
    else temporizador = setTimeout(calcular, 220);
  }

  async function calcular() {
    clearTimeout(temporizador);
    const mio = ++turno;
    falla = null;
    if (!estado.materias.length || !periodosLibres()) {
      cancelarBusqueda();
      respuesta = null;
      pintarResultado();
      return;
    }
    nodo.estado.textContent = t('calculando');
    nodo.resultado.setAttribute('aria-busy', 'true');
    try {
      const r = await elegir(pedido());
      if (mio !== turno) return;
      respuesta = r;
      if (!conservarOpcion) estado.opcion = 0;
      conservarOpcion = false;
    } catch (e) {
      if (e.name === 'AbortError' || mio !== turno) return;
      respuesta = null;
      falla = { tipo: 'calculo' };
    }
    pintarResultado();
    guardar();
  }

  // ------------------------------------------------------------------ arranque

  function pintarCabecera() {
    if (!catalogo) {
      nodo.datos.textContent = t(falla ? 'cabeceraSinDatos' : 'cabeceraCargando');
      return;
    }
    const partes = [t('cabeceraCiclo', { c: cicloTexto(catalogo.ciclo) }), t('secciones', { n: catalogo.secciones })];
    const fecha = catalogo.exportado ? new Date(catalogo.exportado) : null;
    if (fecha && !Number.isNaN(fecha.getTime())) {
      const dias = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(fecha).setHours(0, 0, 0, 0)) / 86400000);
      partes.push(dias >= 0
        ? t('cabeceraDatos', { fecha: fechaTexto(fecha), hace: haceTexto(dias) })
        : t('cabeceraDatosFecha', { fecha: fechaTexto(fecha) }));
    }
    nodo.datos.textContent = partes.join(' · ');
  }

  // Pone la pagina entera en el idioma elegido: lo escrito en el HTML, la hoja
  // y todo lo que ya este pintado.
  function aplicarIdioma() {
    prepararIdioma();
    const raiz = document.documentElement;
    raiz.lang = idioma.lang;
    raiz.dataset.idioma = idioma.id;
    document.title = t('titulo');
    for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
    for (const n of document.querySelectorAll('[data-t-attr]')) {
      for (const par of n.dataset.tAttr.split(';')) {
        const [atributo, clave] = par.split(':');
        n.setAttribute(atributo, t(clave));
      }
    }
    nodo.idioma.value = idioma.id;
    nodo.idiomaNombre.textContent = idioma.nombre;
    nodo.idiomaCodigo.textContent = idioma.codigo;
    construirHoja();
    pintarHoja();
    pintarCabecera();
    plegarMaterias(nodo.alternar.getAttribute('aria-expanded') === 'true');
    if (catalogo) {
      pintarCarreras();
      pintarLista();
      pintarRecomendadas();
      pintarCuentaMaterias();
    }
    pintarPerfil();
    if (fuenteLector) nodo.lector.href = marcador();
    pintarResultado();
    raiz.removeAttribute('data-traduciendo');
  }

  nodo.idioma.addEventListener('change', () => {
    const elegido = TEXTOS.idiomas.find((i) => i.id === nodo.idioma.value);
    if (!elegido) return;
    idioma = elegido;
    try { localStorage.setItem(CLAVE_IDIOMA, idioma.id); } catch { /* vale para esta visita */ }
    try {
      // Si la direccion traia ?lang=, deja de mandar: manda lo elegido.
      const direccion = new URL(location.href);
      if (direccion.searchParams.has('lang')) {
        direccion.searchParams.delete('lang');
        history.replaceState(null, '', direccion);
      }
    } catch { /* sin historial tampoco pasa nada */ }
    aplicarIdioma();
  });

  async function traer(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
  }

  async function iniciar() {
    tomarPerfilDeLaDireccion();
    aplicarIdioma();
    try {
      // yo.json solo trae algo en la pagina local; en la publica es `null`.
      // Un perfil traido del portal en este navegador va por delante.
      const guardado = LECTOR ? perfilGuardado() : null;
      const [datos, yoBot] = await Promise.all([traer('datos.json'), traer('yo.json').catch(() => null)]);
      perfil = guardado ? { leido: guardado.leido } : null;
      fuente = { datos, yo: guardado ? guardado.yo : yoBot };
      motor = window.UtesaMotor.crear(datos, fuente.yo);
    } catch {
      falla = { tipo: 'datos' };
      nodo.mesa.removeAttribute('aria-busy');
      pintarCabecera();
      pintarResultado();
      return;
    }
    catalogo = motor.catalogo;
    conPensum = catalogo.pendientes.length > 0;
    for (const m of catalogo.materias) {
      m.cod = m.codigo.toLowerCase();
      m.busca = plano(`${m.codigo} ${m.nombre || ''}`);
      porCodigo.set(m.codigo, m);
    }
    pendientes = new Set(catalogo.pendientes);
    nodo.campoTope.hidden = !conPensum;

    // Sin nada guardado, o con un perfil recien traido y ninguna materia marcada,
    // se empieza por la carrera del perfil y por lo ya pre-seleccionado.
    const habia = recuperar();
    if (!habia || perfilNuevo) {
      if (catalogo.carreras.includes(catalogo.carrera)) estado.carrera = catalogo.carrera;
      else if (!habia) estado.carrera = '';
      if (!estado.materias.length) {
        for (const c of catalogo.pendientes) {
          const m = porCodigo.get(c);
          if (m && m.preseleccionada) {
            estado.materias.push(c);
            asignarRuta(c);
          }
        }
      }
    }
    pintarPerfil();
    pintarCabecera();
    pintarCarreras();
    pintarTodo();
    // Un perfil recien llegado (o uno que no se pudo leer) se muestra: en el
    // telefono la lista va plegada y su linea de estado quedaria escondida.
    plegarMaterias(estado.materias.length === 0 || perfilNuevo || perfilMalo);
    nodo.mesa.removeAttribute('aria-busy');
    guardar();
    programar();
  }

  function pintarTodo() {
    nodo.carrera.value = estado.carrera;
    nodo.tope.value = estado.tope == null ? '' : String(estado.tope);
    nodo.cerradas.checked = estado.cerradas;
    pintarLista();
    pintarRecomendadas();
    pintarCuentaMaterias();
    pintarHoja();
  }

  // Otra direccion con un plan, pegada en esta misma pestaña.
  window.addEventListener('hashchange', () => {
    // El lector abrio el perfil en esta misma pestaña: se guarda y se empieza de nuevo.
    const llegado = tomarPerfilDeLaDireccion();
    if (llegado) {
      location.reload();
      return;
    }
    if (llegado === false) {
      pintarPerfil();
      if (catalogo) plegarMaterias(true);
      if (catalogo) guardar();        // la direccion vuelve a llevar el plan
      return;
    }
    if (!catalogo) return;
    if (!aplicar(deEnlace())) {
      // Un salto interno (#panel-resultado): se repone la direccion del plan.
      try { history.replaceState(null, '', aEnlace()); } catch { /* sin historial */ }
      return;
    }
    conservarOpcion = true;
    deshacer = null;
    pintarTodo();
    guardar();
    programar();
  });

  iniciar();
})();
