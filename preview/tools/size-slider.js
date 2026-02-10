/**
 * size-slider.js – Çizim araçları (kalem, silgi, ok, mozaik) için boyut state'i.
 *
 * window.PreviewDrawSize: getPencilSize(), setPencilSize(n), getMin(), getMax(). PENCIL_SIZE_MIN=2, MAX=24.
 * setPencilSize çağrıldığında footer-size-slider ve footer-size-value güncellenir; tool-buttons.js slider input'unu bu API ile bağlar.
 */
(function () {
  "use strict";
  var pencilSize = 2;
  var PENCIL_SIZE_MIN = 2;
  var PENCIL_SIZE_MAX = 24;

  function getPencilSize() {
    return pencilSize;
  }

  function setPencilSize(n) {
    pencilSize = Math.max(PENCIL_SIZE_MIN, Math.min(PENCIL_SIZE_MAX, n));
    var slider = document.getElementById("footer-size-slider");
    var valueEl = document.getElementById("footer-size-value");
    if (slider) slider.value = pencilSize;
    if (valueEl) valueEl.textContent = pencilSize;
  }

  function getMin() {
    return PENCIL_SIZE_MIN;
  }

  function getMax() {
    return PENCIL_SIZE_MAX;
  }

  window.PreviewDrawSize = {
    getPencilSize: getPencilSize,
    setPencilSize: setPencilSize,
    getMin: getMin,
    getMax: getMax
  };
})();
