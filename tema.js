/* Día o noche. Va en <head>, sin «defer», para fijar el tema antes de que se
   pinte nada: así la página no parpadea en claro al abrirla de noche.

   Orden de quién decide:
     1. ?tema=noche o ?tema=dia en la dirección (solo vale para esa visita);
     2. lo que se eligió con el selector de la cabecera, si es distinto de
        lo que dice el sistema (se recuerda en este navegador);
     3. lo que diga el sistema (claro u oscuro), al que la página sigue. */
(function () {
  'use strict';

  var CLAVE = 'utesa-bot:tema';
  var raiz = document.documentElement;
  var medio = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function valido(v) { return v === 'noche' || v === 'dia' ? v : null; }

  function deEnlace() {
    var m = /[?&]tema=(noche|dia)(?:&|$)/.exec(location.search);
    return m ? m[1] : null;
  }

  function guardado() {
    try { return valido(localStorage.getItem(CLAVE)); } catch (e) { return null; }
  }

  var visita = deEnlace();

  function actual() {
    return visita || guardado() || (medio && medio.matches ? 'noche' : 'dia');
  }

  function aplicar() {
    var tema = actual();
    if (raiz.getAttribute('data-tema') !== tema) {
      // Durante un instante se apagan las transiciones (ver estilos.css):
      // así los botones no cruzan despacio mientras los paneles cambian en seco.
      raiz.setAttribute('data-cambiando', '');
      raiz.setAttribute('data-tema', tema);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { raiz.removeAttribute('data-cambiando'); });
      });
    }
    // La barra del navegador del teléfono toma el azul de la cabecera.
    var meta = document.querySelector('meta[name="theme-color"]');
    var azul = getComputedStyle(raiz).getPropertyValue('--senal').trim();
    if (meta && azul) meta.setAttribute('content', azul);
    var radios = document.querySelectorAll('input[name="tema"]');
    for (var i = 0; i < radios.length; i += 1) radios[i].checked = radios[i].value === tema;
  }

  function elegir(tema) {
    if (!valido(tema)) return;
    visita = null;
    var sistema = medio && medio.matches ? 'noche' : 'dia';
    try {
      // Elegir lo mismo que ya dice el sistema es volver a seguirlo: un toque
      // no deja la página fija para siempre.
      if (tema === sistema) localStorage.removeItem(CLAVE);
      else localStorage.setItem(CLAVE, tema);
    } catch (e) {
      visita = tema;   // sin almacenamiento vale para esta visita
    }
    aplicar();
  }

  aplicar();

  document.addEventListener('DOMContentLoaded', function () {
    aplicar();
    var selector = document.getElementById('tema');
    if (selector) {
      selector.addEventListener('change', function (ev) {
        if (ev.target && ev.target.name === 'tema') elegir(ev.target.value);
      });
    }
  });

  // Si no se ha elegido nada, la página sigue al sistema cuando cambia.
  if (medio && medio.addEventListener) medio.addEventListener('change', aplicar);
  // Y si se elige en otra pestaña, esta la acompaña.
  window.addEventListener('storage', function (ev) { if (ev.key === CLAVE) aplicar(); });
})();
