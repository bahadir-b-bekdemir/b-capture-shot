/**
 * mosaic.js – Mozaik (pikselleştirme/bulanıklaştırma) aracı.
 *
 * Sürüklerken seçilen dikdörtgen arrowPreviewCtx üzerinde strokeRect ile çizilir.
 * onDrawEnd: applyMosaicToRect ile (img + drawCanvas) birleştirilir, seçili bölgede getImageData/putImageData
 * kullanılarak blok başına ortalama renk hesaplanıp uygulanır; sonuç draw canvas'a çizilir. Blok boyutu pencilSize ile artar.
 */
(function () {
  "use strict";
  var registry = window.PreviewDrawTools;
  if (!registry) return;

  /** Mozaik blok piksel boyutu; pencilSize ile ölçeklenir, 4–32 arası sınırlı. */
  function getMosaicBlockSize(pencilSize) {
    return Math.max(4, Math.min(32, pencilSize * 2));
  }

  /** Önce img+drawCanvas'ı geçici canvas'ta birleştirir; (x1,y1,w,h) bölgesinde blok ortalama renk uygulayıp sonucu drawCtx'e çizer. */
  function applyMosaicToRect(api, x1, y1, w, h) {
    var previewImg = api.previewImg;
    var drawCanvas = api.drawCanvas;
    var drawCtx = api.drawCtx;
    if (!previewImg || !previewImg.src || !drawCanvas || !drawCtx) return;
    var sx = Math.max(0, Math.floor(x1));
    var sy = Math.max(0, Math.floor(y1));
    var sw = Math.max(1, Math.min(Math.ceil(w), drawCanvas.width - sx));
    var sh = Math.max(1, Math.min(Math.ceil(h), drawCanvas.height - sy));
    if (sw < 1 || sh < 1) return;
    var composite = document.createElement("canvas");
    composite.width = drawCanvas.width;
    composite.height = drawCanvas.height;
    var cctx = composite.getContext("2d");
    cctx.drawImage(
      previewImg,
      0,
      0,
      previewImg.naturalWidth,
      previewImg.naturalHeight,
      0,
      0,
      composite.width,
      composite.height
    );
    cctx.drawImage(drawCanvas, 0, 0);
    var data = cctx.getImageData(sx, sy, sw, sh);
    var d = data.data;
    var block = getMosaicBlockSize(api.pencilSize);
    var by, bx, py, px, i, r, g, b, a, n;
    for (by = 0; by < sh; by += block) {
      for (bx = 0; bx < sw; bx += block) {
        r = g = b = a = n = 0;
        for (py = 0; py < block && by + py < sh; py++) {
          for (px = 0; px < block && bx + px < sw; px++) {
            i = ((by + py) * sw + (bx + px)) * 4;
            r += d[i];
            g += d[i + 1];
            b += d[i + 2];
            a += d[i + 3];
            n++;
          }
        }
        if (n > 0) {
          r = Math.round(r / n);
          g = Math.round(g / n);
          b = Math.round(b / n);
          a = Math.round(a / n);
          for (py = 0; py < block && by + py < sh; py++) {
            for (px = 0; px < block && bx + px < sw; px++) {
              i = ((by + py) * sw + (bx + px)) * 4;
              d[i] = r;
              d[i + 1] = g;
              d[i + 2] = b;
              d[i + 3] = a;
            }
          }
        }
      }
    }
    var temp = document.createElement("canvas");
    temp.width = sw;
    temp.height = sh;
    temp.getContext("2d").putImageData(data, 0, 0);
    drawCtx.drawImage(temp, 0, 0, sw, sh, sx, sy, sw, sh);
  }

  registry.mosaic = {
    needsPreviewCanvas: true,
    onDrawMove: function (api, coords) {
      var previewCtx = api.arrowPreviewCtx;
      var previewCanvas = api.arrowPreviewCanvas;
      var state = api.drawState;
      if (!state.isDrawing || !previewCtx || !previewCanvas || previewCanvas.width <= 0) return;
      var x1 = Math.min(state.startX, coords.x);
      var y1 = Math.min(state.startY, coords.y);
      var w = Math.abs(coords.x - state.startX);
      var h = Math.abs(coords.y - state.startY);
      previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      previewCtx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      previewCtx.lineWidth = 1;
      previewCtx.strokeRect(x1, y1, w, h);
    },
    onDrawEnd: function (api, coords) {
      var state = api.drawState;
      var x1 = Math.min(state.startX, coords.x);
      var y1 = Math.min(state.startY, coords.y);
      var w = Math.abs(coords.x - state.startX);
      var h = Math.abs(coords.y - state.startY);
      if (w >= 4 && h >= 4) {
        applyMosaicToRect(api, x1, y1, w, h);
      }
    }
  };
})();
