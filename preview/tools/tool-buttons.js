/**
 * tool-buttons.js – Önizleme footer'ındaki çizim aracı butonları ve geri al/ileri al/boyut bağlantıları.
 *
 * footer-pencil, footer-silgi, footer-ok, footer-mosaic tıklanınca PreviewDraw.setDrawTool("pencil"|"eraser"|"arrow"|"mosaic") çağrılır.
 * footer-undo / footer-redo tıklanınca PreviewDraw.undo() / redo(). footer-size-slider input değişince PreviewDraw.setPencilSize ve footer-size-value güncellenir.
 */
(function () {
  "use strict";
  var PreviewDraw = window.PreviewDraw;

  var tools = [
    { id: "footer-pencil", tool: "pencil" },
    { id: "footer-silgi", tool: "eraser" },
    { id: "footer-ok", tool: "arrow" },
    { id: "footer-mosaic", tool: "mosaic" }
  ];
  if (PreviewDraw && PreviewDraw.setDrawTool) {
    tools.forEach(function (t) {
      var el = document.getElementById(t.id);
      if (el) {
        el.addEventListener("click", function () {
          if (window.PreviewDraw && window.PreviewDraw.setDrawTool) window.PreviewDraw.setDrawTool(t.tool);
        });
      }
    });
  }

  /* Geri al / İleri al: her zaman bağla, tıklamada güncel window.PreviewDraw kullan */
  var undoBtn = document.getElementById("footer-undo");
  var redoBtn = document.getElementById("footer-redo");
  if (undoBtn) {
    undoBtn.addEventListener("click", function () {
      if (window.PreviewDraw && window.PreviewDraw.undo) window.PreviewDraw.undo();
    });
  }
  if (redoBtn) {
    redoBtn.addEventListener("click", function () {
      if (window.PreviewDraw && window.PreviewDraw.redo) window.PreviewDraw.redo();
    });
  }

  var slider = document.getElementById("footer-size-slider");
  var valueEl = document.getElementById("footer-size-value");
  if (slider && valueEl && PreviewDraw && PreviewDraw.setPencilSize && PreviewDraw.getPencilSize) {
    slider.addEventListener("input", function () {
      var n = parseInt(slider.value, 10);
      PreviewDraw.setPencilSize(n);
      slider.value = PreviewDraw.getPencilSize();
      valueEl.textContent = PreviewDraw.getPencilSize();
    });
  }
})();
