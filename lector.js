'use strict';

// Lector del perfil. Lee del portal de estudiantes de UTESA, desde la sesion
// que el estudiante YA abrio por su cuenta en su navegador, lo que hace falta
// para elegir materias: las pendientes (con creditos y requisitos), las que
// cursa y las pre-seleccionadas.
//
// Lo que hace y lo que no:
//   - Pide las mismas tres consultas que el portal ofrece en su menu
//     (asignaturas pendientes, inscritas y pre-seleccionadas). Solo lee.
//   - No ve ni pide el usuario o la contrasena, no envia formularios y no toca
//     la pre-seleccion.
//   - No manda nada a ningun servidor: el perfil pasa al selector dentro de la
//     direccion (#yo=...), y esa parte de la direccion no sale del navegador.
//
// Este mismo archivo se usa de tres maneras:
//   - la pagina del selector arma con el un marcador (un «bookmarklet») que el
//     estudiante pulsa estando en el portal;
//   - la pagina lo carga para comprobar el perfil que le llega (`descifrar`);
//   - bot/pruebas/lector.py lo ejecuta en Node para comprobar `interpretar`.
//
// Al armar el marcador se quitan las lineas que empiezan por dos barras: por
// eso aqui no hay comentarios al final de una linea de codigo ni cadenas de
// varias lineas.

(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.UtesaLector = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = 1;
  var ID = 'utesa-selector-lector';
  var PAGINAS = ['asignaturas-pendientes.aspx', 'asignaturas-inscritas.aspx', 'asignaturas-preseleccionadas.aspx'];
  var ES_CODIGO = /^[A-Z]{3}\d{3}$/;
  var MAX_MATERIAS = 400;
  var LETRAS = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
    iexcl: '¡', iquest: '¿', ordf: 'ª', ordm: 'º', deg: '°'
  };

  // ---------------------------------------------------------------- las tablas del portal
  // El mismo recorrido que `_pendientes` y `_lista_secciones` de bot/utesa_bot.py.

  function texto(html) {
    var sinEtiquetas = String(html).replace(/<[^>]+>/g, '');
    var suelto = sinEtiquetas.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function (todo, nombre) {
      if (nombre.charAt(0) !== '#') return Object.prototype.hasOwnProperty.call(LETRAS, nombre) ? LETRAS[nombre] : todo;
      var numero = /^#x/i.test(nombre) ? parseInt(nombre.slice(2), 16) : parseInt(nombre.slice(1), 10);
      return numero > 0 && numero < 0x110000 ? String.fromCodePoint(numero) : todo;
    });
    return suelto.replace(/\s+/g, ' ').trim();
  }

  function celdas(fila) {
    var salida = [];
    var celda = /<td[^>]*>([\s\S]*?)<\/td>/g;
    var m;
    while ((m = celda.exec(fila))) salida.push(texto(m[1]));
    return salida;
  }

  function codigo(clave) {
    var m = /^([A-Z]{3}\d{3})(\d{3})?$/.exec(String(clave).replace(/[^A-Za-z0-9]/g, '').toUpperCase());
    return m ? [m[1], m[2] || null] : [null, null];
  }

  function codigosEn(frase) {
    return frase.match(/[A-Z]{3}\d{3}/g) || [];
  }

  function entero(cifra) {
    var n = parseInt(cifra, 10);
    return n > 0 ? n : 0;
  }

  function pendientes(pagina) {
    var materias = [];
    var cuatrimestre = '';
    var trozo = /<h3[^>]*>([\s\S]*?)<\/h3>|<tr[^>]*>([\s\S]*?)<\/tr>/g;
    var m;
    while ((m = trozo.exec(pagina))) {
      if (m[1] !== undefined) {
        cuatrimestre = texto(m[1]);
        continue;
      }
      var c = celdas(m[2]);
      var cod = c.length >= 7 ? codigo(c[1])[0] : null;
      if (!cod) continue;
      var partes = c[6].split(/Co-?Req\.?/i);
      var pre = codigosEn(partes[0]);
      var co = partes.length > 1 ? codigosEn(partes[1]) : [];
      materias.push({
        codigo: cod, nombre: c[2], creditos: entero(c[3]), cuatrimestre: cuatrimestre,
        prerrequisitos: pre, correquisitos: co, nota_requisitos: pre.length || co.length ? '' : c[6]
      });
    }
    return materias;
  }

  function codigosDeLista(pagina) {
    var vistos = {};
    var fila = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
    var m;
    while ((m = fila.exec(pagina))) {
      var c = celdas(m[1]);
      var clave = c.length >= 6 ? codigo(c[1]) : [null, null];
      if (clave[0] && clave[1]) vistos[clave[0]] = true;
    }
    return Object.keys(vistos).sort();
  }

  // La carrera es el prefijo que mas se repite entre las pendientes.
  function carreraDe(materias) {
    var cuenta = {};
    var mejor = '';
    materias.forEach(function (m) {
      var prefijo = m.codigo.slice(0, 3);
      cuenta[prefijo] = (cuenta[prefijo] || 0) + 1;
      if (!mejor || cuenta[prefijo] > cuenta[mejor]) mejor = prefijo;
    });
    return mejor;
  }

  // De las tres paginas del portal al perfil que lee el selector (como yo.json).
  function interpretar(paginas) {
    var lista = pendientes(paginas[0] || '');
    return {
      carrera: carreraDe(lista), pendientes: lista,
      cursando: codigosDeLista(paginas[1] || ''), preseleccionadas: codigosDeLista(paginas[2] || '')
    };
  }

  // ---------------------------------------------------------------- del portal al selector

  function codificar(yo, leido) {
    var bytes = new TextEncoder().encode(JSON.stringify({
      v: VERSION, leido: leido, carrera: yo.carrera, pendientes: yo.pendientes,
      cursando: yo.cursando, preseleccionadas: yo.preseleccionadas
    }));
    var binario = '';
    for (var i = 0; i < bytes.length; i++) binario += String.fromCharCode(bytes[i]);
    return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // Lo que llega en la direccion puede venir de cualquiera: se comprueba pieza
  // a pieza y solo se conserva lo que tiene la forma esperada.
  function descifrar(cifrado) {
    var perfil;
    try {
      var binario = atob(String(cifrado).replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = new Uint8Array(binario.length);
      for (var i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
      perfil = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (e) {
      return null;
    }
    if (!perfil || typeof perfil !== 'object' || perfil.v !== VERSION || !Array.isArray(perfil.pendientes)) return null;

    function frase(x, largo) {
      return typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, largo) : '';
    }
    function codigos(x) {
      var vistos = {};
      (Array.isArray(x) ? x : []).forEach(function (c) {
        if (typeof c === 'string' && ES_CODIGO.test(c)) vistos[c] = true;
      });
      return Object.keys(vistos).sort().slice(0, MAX_MATERIAS);
    }
    var vistas = {};
    var lista = [];
    perfil.pendientes.slice(0, MAX_MATERIAS).forEach(function (m) {
      if (!m || typeof m !== 'object' || typeof m.codigo !== 'string' || !ES_CODIGO.test(m.codigo) || vistas[m.codigo]) return;
      vistas[m.codigo] = true;
      lista.push({
        codigo: m.codigo, nombre: frase(m.nombre, 120),
        creditos: Number.isInteger(m.creditos) && m.creditos >= 0 && m.creditos <= 30 ? m.creditos : 0,
        cuatrimestre: frase(m.cuatrimestre, 60),
        prerrequisitos: codigos(m.prerrequisitos), correquisitos: codigos(m.correquisitos),
        nota_requisitos: frase(m.nota_requisitos, 200)
      });
    });
    var cursando = codigos(perfil.cursando);
    var preseleccionadas = codigos(perfil.preseleccionadas);
    if (!lista.length && !cursando.length && !preseleccionadas.length) return null;
    var fecha = new Date(typeof perfil.leido === 'string' ? perfil.leido : NaN);
    return {
      leido: isNaN(fecha.getTime()) ? null : fecha.toISOString(),
      yo: {
        carrera: typeof perfil.carrera === 'string' && /^[A-Z]{3}$/.test(perfil.carrera) ? perfil.carrera : carreraDe(lista),
        pendientes: lista, cursando: cursando, preseleccionadas: preseleccionadas
      }
    };
  }

  // ---------------------------------------------------------------- en la pestaña del portal

  // Una consulta del portal, como texto. `null` si el portal pide iniciar sesion.
  function traer(pagina) {
    var direccion = new URL(pagina, location.href);
    return fetch(direccion.href, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      if (r.redirected && new URL(r.url).pathname !== direccion.pathname) return null;
      return r.arrayBuffer().then(function (bytes) {
        var juego = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '');
        var html;
        try {
          html = new TextDecoder(juego ? juego[1] : 'utf-8').decode(bytes);
        } catch (e) {
          html = new TextDecoder('utf-8').decode(bytes);
        }
        if (!juego && html.indexOf('�') >= 0) html = new TextDecoder('windows-1252').decode(bytes);
        return /type\s*=\s*["']?password/i.test(html) ? null : html;
      });
    });
  }

  function pieza(etiqueta, estilo, contenido) {
    var n = document.createElement(etiqueta);
    n.style.cssText = estilo;
    if (contenido) n.textContent = contenido;
    return n;
  }

  // El aviso que se muestra sobre el portal: dice que se leyo y ofrece el
  // boton que abre el selector. Se dibuja en la pestaña del estudiante; el
  // portal no se entera.
  function aviso(titulo, cerrar) {
    var viejo = document.getElementById(ID);
    if (viejo) viejo.remove();
    var caja = pieza('div', 'position:fixed;top:16px;right:16px;z-index:2147483647;box-sizing:border-box;width:320px;max-width:calc(100vw - 32px);margin:0;padding:14px 16px 16px;background:#ffffff;color:#16181d;border:2px solid #0f3d8a;border-radius:8px;font:400 15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;text-align:left;');
    caja.id = ID;
    caja.setAttribute('role', 'dialog');
    caja.setAttribute('aria-label', titulo);
    var estado = pieza('p', 'margin:6px 0 0;padding:0;color:#16181d;font:inherit;');
    estado.setAttribute('role', 'status');
    var enlace = pieza('a', 'display:none;box-sizing:border-box;margin:12px 0 0;padding:10px 12px;background:#0f3d8a;color:#ffffff;border-radius:6px;font:inherit;font-weight:600;text-align:center;text-decoration:none;');
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    var boton = pieza('button', 'display:block;margin:10px 0 0;padding:6px 10px;background:#ffffff;color:#16181d;border:1px solid #8a9099;border-radius:6px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;', cerrar);
    boton.type = 'button';
    boton.addEventListener('click', function () { caja.remove(); });
    caja.appendChild(pieza('strong', 'display:block;margin:0;font:inherit;font-weight:700;color:#0f3d8a;', titulo));
    caja.appendChild(estado);
    caja.appendChild(enlace);
    caja.appendChild(boton);
    document.body.appendChild(caja);
    return { estado: estado, enlace: enlace };
  }

  // Lo que hace el marcador: lee el perfil y ofrece abrir el selector con el.
  // `destino` es la direccion del selector; `t`, los textos del aviso.
  function leer(destino, t) {
    var a = aviso(t.titulo, t.cerrar);
    var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    var portal = /(^|\.)utesa\.edu$/i.test(location.hostname) && location.pathname.toLowerCase().indexOf('/webestudi/') === 0;
    if (!portal && !local) {
      a.estado.textContent = t.otroSitio;
      return Promise.resolve(null);
    }
    a.estado.textContent = t.leyendo;
    return Promise.all(PAGINAS.map(traer)).then(function (paginas) {
      var yo = paginas.indexOf(null) >= 0 ? null : interpretar(paginas);
      if (!yo || (!yo.pendientes.length && !yo.cursando.length && !yo.preseleccionadas.length)) {
        a.estado.textContent = t.sinSesion;
        return null;
      }
      var electivas = yo.pendientes.filter(function (m) { return /electiv/i.test(m.cuatrimestre); }).length;
      var frase = (electivas === 1 ? t.listoElectiva : electivas ? t.listoElectivas : '') || t.listo;
      a.estado.textContent = frase.replace('{p}', yo.pendientes.length - (frase === t.listo ? 0 : electivas)).replace('{e}', electivas).replace('{c}', yo.cursando.length).replace('{s}', yo.preseleccionadas.length);
      a.enlace.href = destino + '#yo=' + codificar(yo, new Date().toISOString());
      a.enlace.textContent = t.abrir;
      a.enlace.style.display = 'block';
      a.enlace.focus();
      return yo;
    }).catch(function () {
      a.estado.textContent = t.fallo;
      return null;
    });
  }

  return { interpretar: interpretar, codificar: codificar, descifrar: descifrar, leer: leer, PAGINAS: PAGINAS };
});
