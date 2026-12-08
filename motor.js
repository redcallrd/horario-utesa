'use strict';

// Motor de eleccion: elige las secciones en el navegador, sin servidor.
// Es el mismo algoritmo que `seleccionar` y `elegir_json` de bot/utesa_bot.py;
// bot/pruebas/paridad.py comprueba que los dos responden igual.
//
//   const motor = UtesaMotor.crear(datos, yo);   // datos.json y yo.json (o null)
//   motor.catalogo                               // el ciclo y la lista de materias
//   motor.elegir({ materias, libre, carrera, max_creditos, incluir_cerradas })

(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.UtesaMotor = fabrica();
})(typeof self !== 'undefined' ? self : this, () => {
  const DIAS = ['L', 'MA', 'MI', 'J', 'V', 'S', 'D'];
  const MAX_MATERIAS = 24;
  const MAX_NODOS = 400000;
  const PRIMERA_HORA = 7 * 60;      // la primera clase del dia empieza a las 7:00
  const CUANTAS = 3;                // opciones que se devuelven
  const MAX_FUERA = 6;              // horarios fuera de lo disponible que se sugieren por materia

  // 'iid-905', 'IID 905', 'IID-905-001' -> 'IID905'
  function codigo(texto) {
    const m = /^([A-Z]{3}\d{3})(\d{3})?$/.exec(String(texto).replace(/[^A-Za-z0-9]/g, '').toUpperCase());
    return m ? m[1] : null;
  }
  const bonito = (cod, seccion) => `${cod.slice(0, 3)}-${cod.slice(3)}${seccion ? `-${seccion}` : ''}`;
  const entero = (x, minimo, maximo) => Number.isInteger(x) && x >= minimo && x <= maximo;
  const porInicio = (a, b) => a[0] - b[0] || a[1] - b[1];

  function unir(tramos) {            // une tramos pegados o solapados
    const unidos = [];
    for (const [ini, fin] of tramos.slice().sort(porInicio)) {
      const ultimo = unidos[unidos.length - 1];
      if (ultimo && ini <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], fin);
      else unidos.push([ini, fin]);
    }
    return unidos;
  }

  function cabe(bloques, libre) {
    if (libre === null) return true;
    return bloques.every(([d, ini, fin]) => (libre[d] || []).some(([a, b]) => a <= ini && fin <= b));
  }

  // Que tan lejos queda un horario de lo marcado como disponible: los minutos
  // que lo separan de un tramo marcado ese mismo dia (un dia sin nada marcado
  // cuenta como un dia entero) y los minutos que se salen de lo marcado.
  function distancia(bloques, libre) {
    let lejos = 0;
    let faltan = 0;
    for (const [d, ini, fin] of bloques) {
      let dentro = 0;
      let cerca = 1440;
      for (const [a, b] of (libre[d] || [])) {
        dentro += Math.max(0, Math.min(fin, b) - Math.max(ini, a));
        cerca = Math.min(cerca, Math.max(0, ini - b, a - fin));
      }
      lejos += cerca;
      faltan += fin - ini - dentro;
    }
    return { lejos, faltan };
  }

  function chocan(b1, b2) {         // se llama en cada paso de la busqueda
    for (let i = 0; i < b1.length; i++) {
      const a = b1[i];
      for (let j = 0; j < b2.length; j++) {
        const b = b2[j];
        if (a[0] === b[0] && a[1] < b[2] && b[1] < a[2]) return true;
      }
    }
    return false;
  }

  // Huecos entre clases, retraso del inicio y dias con clase (ver metricas_horario).
  // Se llama una vez por combinacion probada: reparte los bloques por dia de una pasada.
  const INDICE = { L: 0, MA: 1, MI: 2, J: 3, V: 4, S: 5, D: 6 };
  const porHora = (a, b) => a[1] - b[1] || a[2] - b[2];
  function metricas(bloques, libre) {
    const semana = [null, null, null, null, null, null, null];
    for (const b of bloques) {
      const i = INDICE[b[0]];
      if (semana[i]) semana[i].push(b); else semana[i] = [b];
    }
    let huecos = 0, inicio = 0, dias = 0;
    for (let i = 0; i < 7; i++) {
      const delDia = semana[i];
      if (!delDia) continue;
      if (delDia.length > 1) delDia.sort(porHora);
      dias++;
      const primera = delDia[0][1], fin = delDia[0][2];
      let abre = PRIMERA_HORA;
      if (libre !== null) {
        const tramo = (libre[DIAS[i]] || []).find(([a, b]) => a <= primera && fin <= b);
        abre = tramo ? tramo[0] : primera;
      }
      inicio += Math.max(0, primera - abre);
      for (let k = 1; k < delDia.length; k++) huecos += Math.max(0, delDia[k][1] - delDia[k - 1][2]);
    }
    return [huecos, inicio, dias];
  }

  function menor(a, b) {             // compara dos puntajes, como las tuplas de Python
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  }

  function crear(datos, yo) {
    const materias = new Map();     // codigo -> { nombre, secciones }
    const carreras = new Set();
    let total = 0;
    for (const m of datos.materias) {
      const secciones = m.secciones.map(([seccion, cerrada, cars, bloques, aula, modalidad, nota]) => {
        for (const c of cars) carreras.add(c);
        return {
          seccion, clave: m.codigo + seccion, cerrada: Boolean(cerrada), carreras: cars,
          bloques, firma: JSON.stringify(bloques), aula, modalidad, nota,
        };
      });
      total += secciones.length;
      materias.set(m.codigo, { nombre: m.nombre, secciones });
    }

    const persona = yo && typeof yo === 'object' ? yo : {};
    const pendientes = Array.isArray(persona.pendientes) ? persona.pendientes : [];
    const pend = new Map(pendientes.map((p) => [p.codigo, p]));
    const cursando = new Set(persona.cursando || []);
    const preseleccionadas = new Set(persona.preseleccionadas || []);

    // Lo que la pagina necesita al abrir: el ciclo y la lista de materias.
    const fichas = new Map();
    for (const [cod, m] of materias) {
      fichas.set(cod, {
        codigo: cod, nombre: m.nombre, secciones: m.secciones.length,
        abiertas: m.secciones.filter((s) => !s.cerrada).length,
      });
    }
    for (const [cod, p] of pend) {
      if (!fichas.has(cod)) fichas.set(cod, { codigo: cod, secciones: 0, abiertas: 0 });
      Object.assign(fichas.get(cod), {
        nombre: p.nombre, creditos: p.creditos, cuatrimestre: p.cuatrimestre,
        electiva: /electiv/i.test(p.cuatrimestre || ''),
        cursando: cursando.has(cod), preseleccionada: preseleccionadas.has(cod),
      });
    }
    const catalogo = {
      ciclo: datos.ciclo, exportado: datos.exportado || null, secciones: total,
      carrera: persona.carrera || '', carreras: [...carreras].sort(),
      pendientes: pendientes.map((p) => p.codigo),
      materias: [...fichas.values()].sort((a, b) => (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0)),
    };

    // Agrupa las secciones utiles por horario y cuenta por que se descartan.
    function candidatos(cod, libre, carrera, incluirCerradas) {
      const m = materias.get(cod);
      const todas = m ? m.secciones : [];
      const info = { total: todas.length, cerradas: 0, otra_carrera: 0, fuera_de_horario: [], nombre: m ? m.nombre : '' };
      const grupos = new Map();
      for (const s of todas) {
        if (s.cerrada && !incluirCerradas) info.cerradas++;
        else if (s.carreras.length && carrera && !s.carreras.includes(carrera)) info.otra_carrera++;
        else if (!cabe(s.bloques, libre)) info.fuera_de_horario.push(s);
        else if (grupos.has(s.firma)) grupos.get(s.firma).push(s);
        else grupos.set(s.firma, [s]);
      }
      const porClave = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
      const lista = [...grupos.values()];
      for (const g of lista) g.sort(porClave);
      // Lo que queda fuera, por horario: primero el que menos se sale de lo marcado.
      const fuera = new Map();
      for (const s of info.fuera_de_horario) {
        if (fuera.has(s.firma)) fuera.get(s.firma).secciones.push(s);
        else fuera.set(s.firma, { ...distancia(s.bloques, libre), secciones: [s] });
      }
      info.fuera_horarios = [...fuera.values()];
      for (const h of info.fuera_horarios) h.secciones.sort(porClave);
      info.fuera_horarios.sort((a, b) => a.lejos - b.lejos || a.faltan - b.faltan || porClave(a.secciones[0], b.secciones[0]));
      return [lista, info];
    }

    function buscar(pedidas, cands, creditos, pares, tope, libre) {
      // Primero las materias con menos secciones posibles (orden estable).
      const orden = pedidas.map((c, i) => [c, i])
        .sort((a, b) => cands.get(a[0]).length - cands.get(b[0]).length || a[1] - b[1])
        .map((x) => x[0]);
      const mejores = [];           // [puntaje, eleccion], del mejor al peor
      const eleccion = new Map();
      let maximo = -1, nodos = 0, cortado = false;

      function puntaje() {
        const bloques = [];
        let cr = 0;
        for (const [cod, grupo] of eleccion) {
          for (const b of grupo[0].bloques) bloques.push(b);
          cr += creditos.get(cod) || 0;
        }
        return [-eleccion.size, -cr, ...metricas(bloques, libre)];
      }

      function bajar(i, ocupados, cr) {
        if (++nodos > MAX_NODOS) {
          cortado = true;
          return;
        }
        if (eleccion.size + orden.length - i < maximo) return;
        if (i === orden.length) {
          if (!pares.every(([a, b]) => eleccion.has(a) === eleccion.has(b))) return;
          maximo = Math.max(maximo, eleccion.size);
          // Se inserta detras de los de igual puntaje: gana el que se hallo antes.
          const pts = puntaje();
          let k = mejores.length;
          while (k > 0 && menor(pts, mejores[k - 1][0])) k--;
          if (k < CUANTAS) {
            mejores.splice(k, 0, [pts, new Map(eleccion)]);
            if (mejores.length > CUANTAS) mejores.pop();
          }
          return;
        }
        const cod = orden[i];
        const crM = creditos.get(cod) || 0;
        if (tope === null || cr + crM <= tope) {
          for (const grupo of cands.get(cod)) {
            const bl = grupo[0].bloques;
            if (!chocan(bl, ocupados)) {
              eleccion.set(cod, grupo);
              bajar(i + 1, ocupados.concat(bl), cr + crM);
              eleccion.delete(cod);
            }
          }
        }
        bajar(i + 1, ocupados, cr);
      }

      bajar(0, [], 0);
      return [mejores.map((x) => x[1]), cortado];
    }

    // Por que una materia no entro.
    function motivoFuera(cod, cands, info, tope, pares) {
      const i = info.get(cod);
      const corta = (lista) => lista.slice(0, 4).map((s) => ({ seccion: s.seccion, bloques: s.bloques }));
      if (i.total === 0) return { tipo: 'no_ofrecida' };
      // Lo que se sugiere: los horarios en que si se ofrece, fuera de lo disponible.
      const sugeridos = {
        fuera_de_horario: i.fuera_horarios.slice(0, MAX_FUERA).map((h) => ({
          seccion: h.secciones[0].seccion, otras: h.secciones.slice(1).map((s) => s.seccion),
          bloques: h.secciones[0].bloques,
        })),
        fuera_total: i.fuera_de_horario.length, fuera_horarios: i.fuera_horarios.length,
      };
      if (!cands.get(cod).length) {
        return { tipo: 'ninguna', cerradas: i.cerradas, otra_carrera: i.otra_carrera, ...sugeridos };
      }
      // Tiene secciones que caben, pero va junto con otra que no tiene ninguna.
      const de = [];
      for (const [a, b] of pares) {
        const otra = a === cod ? b : (b === cod ? a : null);
        if (otra && !cands.get(otra).length && !de.includes(otra)) de.push(otra);
      }
      if (de.length) return { tipo: 'correquisito', de };
      const candidatas = cands.get(cod).map((g) => g[0]);
      return { tipo: 'choque', tope: Boolean(tope), candidatas: corta(candidatas), candidatas_total: candidatas.length, ...sugeridos };
    }

    // Avisos de prerrequisitos y correquisitos; solo si se conocen tus pendientes.
    function avisosDe(pedidas, cortado) {
      const avisos = [];
      for (const cod of pedidas) {
        const p = pend.get(cod);
        if (!p) {
          if (pendientes.length) avisos.push({ tipo: 'no_pendiente', codigo: cod });
          continue;
        }
        const falta = (p.prerrequisitos || []).filter((r) => pend.has(r));
        const ahora = falta.filter((r) => cursando.has(r));
        const despues = falta.filter((r) => !cursando.has(r));
        if (ahora.length) avisos.push({ tipo: 'depende_en_curso', codigo: cod, de: ahora });
        if (despues.length) avisos.push({ tipo: 'prerrequisito_pendiente', codigo: cod, de: despues });
        if (p.nota_requisitos) avisos.push({ tipo: 'nota', codigo: cod, texto: p.nota_requisitos });
        for (const co of p.correquisitos || []) {
          if (pend.has(co) && !pedidas.includes(co)) avisos.push({ tipo: 'correquisito', codigo: cod, de: [co] });
        }
      }
      if (cortado) avisos.push({ tipo: 'cortado' });
      return avisos;
    }

    function elegir(pedido) {
      if (!pedido || typeof pedido !== 'object') throw new Error('Se esperaba un objeto.');
      const pedidas = [];
      for (const texto of pedido.materias || []) {
        const cod = codigo(texto);
        if (cod && !pedidas.includes(cod)) pedidas.push(cod);
      }
      if (pedidas.length > MAX_MATERIAS) throw new Error(`Demasiadas materias: el maximo es ${MAX_MATERIAS}.`);

      // `libre` ausente o null = sin restriccion de horario; {} = nada disponible.
      let libre = null;
      if (pedido.libre != null) {
        const entrada = pedido.libre;
        const mal = () => new Error('Horario disponible mal formado.');
        if (typeof entrada !== 'object' || Array.isArray(entrada)) throw mal();
        libre = {};
        for (const d of DIAS) libre[d] = [];
        for (const [d, tramos] of Object.entries(entrada)) {
          if (!DIAS.includes(d) || !Array.isArray(tramos)) throw mal();
          for (const t of tramos) {
            if (!(Array.isArray(t) && t.length === 2 && entero(t[0], 0, 1440) && entero(t[1], 0, 1440) && t[0] < t[1])) throw mal();
          }
          libre[d] = unir(tramos.map((t) => [t[0], t[1]]));
        }
      }

      const tope = pedido.max_creditos == null ? null : pedido.max_creditos;
      if (tope !== null && !entero(tope, 1, 60)) throw new Error('El tope de creditos debe ser un numero entre 1 y 60.');
      const carrera = String(pedido.carrera || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

      const cands = new Map(), info = new Map();
      for (const cod of pedidas) {
        const [c, i] = candidatos(cod, libre, carrera, Boolean(pedido.incluir_cerradas));
        cands.set(cod, c);
        info.set(cod, i);
      }
      const creditos = new Map();
      const nombres = new Map();
      const pares = [];
      for (const cod of pedidas) {
        const p = pend.get(cod);
        if (p) creditos.set(cod, p.creditos);
        nombres.set(cod, (p ? p.nombre : info.get(cod).nombre) || '?');
        for (const co of (p && p.correquisitos) || []) if (pedidas.includes(co)) pares.push([cod, co]);
      }

      const [mejores, cortado] = buscar(pedidas, cands, creditos, pares, tope, libre);

      const fuera = (eleccion) => pedidas.filter((c) => !eleccion.has(c)).map((c) => ({
        codigo: c, nombre: nombres.get(c), motivo: motivoFuera(c, cands, info, tope, pares),
      }));
      const seccion = (cod, grupo) => {
        const s = grupo[0];
        return {
          codigo: cod, clave: bonito(cod, s.seccion), nombre: nombres.get(cod),
          creditos: creditos.has(cod) ? creditos.get(cod) : null,
          aula: s.aula, modalidad: s.modalidad, nota: s.nota, cerrada: s.cerrada,
          bloques: s.bloques, otras: grupo.slice(1).map((x) => x.seccion),
        };
      };
      const opciones = mejores.filter((e) => e.size).map((e) => {
        const elegidas = pedidas.filter((c) => e.has(c));
        const [huecos, , dias] = metricas(elegidas.flatMap((c) => e.get(c)[0].bloques), libre);
        return {
          creditos: elegidas.reduce((n, c) => n + (creditos.get(c) || 0), 0), dias, huecos,
          secciones: elegidas.map((c) => seccion(c, e.get(c))), fuera: fuera(e),
        };
      });
      return {
        pedidas: pedidas.length, opciones,
        fuera: opciones.length ? opciones[0].fuera : fuera(new Map()),
        avisos: avisosDe(pedidas, cortado),
      };
    }

    return { catalogo, elegir };
  }

  return { crear, MAX_MATERIAS };
});

// Este mismo archivo sirve de Worker: la pagina le pasa los datos una vez
// ({ tipo: 'datos' }) y despues le pide elecciones ({ tipo: 'elegir' }), para
// que las busquedas largas no dejen quieta la pantalla.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let motor = null;
  self.onmessage = ({ data }) => {
    try {
      if (data.tipo === 'datos') motor = self.UtesaMotor.crear(data.datos, data.yo);
      else if (data.tipo === 'elegir') self.postMessage({ respuesta: motor.elegir(data.pedido) });
    } catch (e) {
      self.postMessage({ error: String((e && e.message) || e) });
    }
  };
}
