/* El idioma de la página. Va en <head>, sin «defer», para saberlo antes de
   que se pinte nada. El HTML llega en inglés, el idioma por defecto; si toca
   otro, el contenido espera oculto (ver estilos.css) hasta que app.js lo
   traduce, y así la página no parpadea en inglés al abrirla.

   Orden de quién decide:
     1. ?lang=en, es, fr o ht en la dirección (solo vale para esa visita);
     2. lo que se eligió con el selector de la cabecera (se recuerda en este
        navegador);
     3. inglés. */
(function () {
  'use strict';

  var CLAVE = 'utesa-bot:idioma';
  var LANG = { en: 'en-US', es: 'es-US', fr: 'fr', ht: 'ht' };
  var raiz = document.documentElement;

  function valido(v) { return Object.prototype.hasOwnProperty.call(LANG, v) ? v : null; }

  var m = /[?&]lang=(en|es|fr|ht)(?:&|$)/.exec(location.search);
  var idioma = m ? m[1] : null;
  if (!idioma) {
    try { idioma = valido(localStorage.getItem(CLAVE)); } catch (e) { idioma = null; }
  }
  idioma = idioma || 'en';

  raiz.setAttribute('data-idioma', idioma);
  raiz.lang = LANG[idioma];
  if (idioma !== 'en') {
    raiz.setAttribute('data-traduciendo', '');
    // Si app.js no llegara a cargar, la página se muestra igual, en inglés.
    setTimeout(function () { raiz.removeAttribute('data-traduciendo'); }, 4000);
  }
})();
