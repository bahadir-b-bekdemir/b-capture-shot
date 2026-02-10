/**
 * eraser.js – Silgi çizim aracı.
 *
 * onDrawMove: globalCompositeOperation "destination-out" ile sadece çizim katmanındaki pikselleri siler;
 * altındaki görüntü (previewImg) etkilenmez. strokeStyle rgba(0,0,0,1), lineWidth 2 * api.pencilSize.
 * İşlem sonunda compositeOperation tekrar "source-over" yapılır.
 */
(function () {
  "use strict";
  var registry = window.PreviewDrawTools;
  if (!registry) return;

  registry.eraser = {
    onDrawMove: function (api, coords) {
      var ctx = api.drawCtx;
      var state = api.drawState;
      if (!ctx || !state.isDrawing) return;
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
      ctx.lineWidth = 2 * api.pencilSize;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(state.lastX, state.lastY);
      ctx.lineTo(coords.x, coords.y);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      state.lastX = coords.x;
      state.lastY = coords.y;
    }
  };
})();
