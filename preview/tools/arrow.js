/**
 * arrow.js – Ok çizim aracı.
 *
 * needsPreviewCanvas: true; sürüklerken ok arrowPreviewCtx üzerinde çizilir (mouseup'ta temizlenir).
 * onDrawEnd: asıl ok drawCtx'e drawArrowHead ile çizilir. Ok ucu üçgen; boyut pencilSize ile ölçeklenir (head, wing).
 */
(function () {
  "use strict";
  var registry = window.PreviewDrawTools;
  if (!registry) return;

  /** (startX, startY) ile (tipX, tipY) arasında çizgi ve tip noktasında üçgen ok ucu çizer; renk ve kalınlık pencilSize ile. */
  function drawArrowHead(ctx, startX, startY, tipX, tipY, pencilSize, color) {
    var head = 10 + pencilSize * 1.4;
    var angle = Math.atan2(tipY - startY, tipX - startX);
    var baseX = tipX - head * Math.cos(angle);
    var baseY = tipY - head * Math.sin(angle);
    var wing = head * 0.65;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2 * pencilSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(baseX, baseY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(
      baseX - wing * Math.cos(angle - Math.PI / 2),
      baseY - wing * Math.sin(angle - Math.PI / 2)
    );
    ctx.lineTo(
      baseX - wing * Math.cos(angle + Math.PI / 2),
      baseY - wing * Math.sin(angle + Math.PI / 2)
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  registry.arrow = {
    needsPreviewCanvas: true,
    onDrawMove: function (api, coords) {
      var previewCtx = api.arrowPreviewCtx;
      var previewCanvas = api.arrowPreviewCanvas;
      var state = api.drawState;
      if (!state.isDrawing || !previewCtx || !previewCanvas || previewCanvas.width <= 0) return;
      previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      var color = api.drawColor || "#e11";
      drawArrowHead(
        previewCtx,
        state.startX,
        state.startY,
        coords.x,
        coords.y,
        api.pencilSize,
        color
      );
    },
    onDrawEnd: function (api, coords) {
      var ctx = api.drawCtx;
      var state = api.drawState;
      if (!ctx) return;
      var color = api.drawColor || "#e11";
      drawArrowHead(
        ctx,
        state.startX,
        state.startY,
        coords.x,
        coords.y,
        api.pencilSize,
        color
      );
    }
  };
})();
