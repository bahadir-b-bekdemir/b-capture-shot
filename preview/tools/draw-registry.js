/**
 * draw-registry.js – Çizim araçları kayıt defteri.
 *
 * window.PreviewDrawTools = { pencil, eraser, arrow, mosaic } şeklinde doldurulur.
 * Her araç nesnesi: onDrawMove(api, coords), onDrawEnd(api, coords) (isteğe bağlı), needsPreviewCanvas (true ise ok/mozaik gibi önizleme canvas kullanır).
 * preview.js mousedown'da drawState günceller, mousemove/mouseup'ta PreviewDrawTools[currentTool] üzerinden onDrawMove/onDrawEnd çağırır.
 * Bu script preview.html'de diğer tool dosyalarından (pencil.js, eraser.js, arrow.js, mosaic.js) önce yüklenmelidir.
 */
(function () {
  "use strict";
  window.PreviewDrawTools = window.PreviewDrawTools || {};
})();
