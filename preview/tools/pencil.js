/**
 * pencil.js – Kalem (serbest çizgi) çizim aracı.
 *
 * onDrawMove: Her harekette state.lastX/lastY'den coords.x/coords.y'ye çizgi çizer; strokeStyle api.drawColor,
 * lineWidth 2 * api.pencilSize, lineCap "round". Undo preview.js tarafında çizim bitince pushDrawState ile kaydedilir.
 */
(function () {
  "use strict";
  var registry = window.PreviewDrawTools;
  if (!registry) return;

  registry.pencil = {
    onDrawMove: function (api, coords) {
      var ctx = api.drawCtx;
      var state = api.drawState;
      if (!ctx || !state.isDrawing) return;
      ctx.strokeStyle = api.drawColor || "#e11";
      ctx.lineWidth = 2 * api.pencilSize;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(state.lastX, state.lastY);
      ctx.lineTo(coords.x, coords.y);
      ctx.stroke();
      state.lastX = coords.x;
      state.lastY = coords.y;
    }
  };
})();
