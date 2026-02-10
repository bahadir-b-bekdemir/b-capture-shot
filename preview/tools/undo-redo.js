/**
 * undo-redo.js – Çizim katmanı (draw canvas) için geri al / ileri al.
 *
 * drawHistory: Her çizim adımından sonra canvas.toDataURL("image/png") ile alınan snapshot'lar.
 * preview.js her kalem/silgi/ok/mozaik bitişinde pushDrawState çağırır; kırpma sonrası reset() çağrılır.
 * window.PreviewDrawUndoRedo: pushDrawState(canvas, ctx), restoreDrawState(canvas, ctx, index), undo, redo, reset, initState, updateUndoRedoButtons, getCurrentIndex.
 */
(function () {
  "use strict";
  var drawHistory = [];
  var currentHistoryIndex = -1;

  /** Footer'daki Geri Al / İleri Al butonlarının disabled state'ini günceller */
  function updateUndoRedoButtons() {
    var canUndo = currentHistoryIndex > 0;
    var canRedo = currentHistoryIndex >= 0 && currentHistoryIndex < drawHistory.length - 1;
    var undoBtn = document.getElementById("footer-undo");
    var redoBtn = document.getElementById("footer-redo");
    if (undoBtn) undoBtn.disabled = !canUndo;
    if (redoBtn) redoBtn.disabled = !canRedo;
  }

  /** Mevcut canvas durumunu history'ye ekler; ileri tarafı keser */
  function pushDrawState(canvas, ctx) {
    if (!canvas || !ctx || canvas.width <= 0 || canvas.height <= 0) return;
    if (currentHistoryIndex < drawHistory.length - 1) {
      drawHistory = drawHistory.slice(0, currentHistoryIndex + 1);
    }
    drawHistory.push(canvas.toDataURL("image/png"));
    currentHistoryIndex = drawHistory.length - 1;
    updateUndoRedoButtons();
  }

  /** History'deki index'teki snapshot'ı canvas'a çizer */
  function restoreDrawState(canvas, ctx, index) {
    if (!canvas || !ctx || index < 0 || index >= drawHistory.length) return;
    var dataUrl = drawHistory[index];
    if (!dataUrl || typeof dataUrl !== "string") return;
    var img = new Image();
    img.onload = function () {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, canvas.width, canvas.height);
      currentHistoryIndex = index;
      updateUndoRedoButtons();
    };
    img.onerror = function () {
      updateUndoRedoButtons();
    };
    img.src = dataUrl;
  }

  /** Bir adım geri al */
  function undo(canvas, ctx) {
    if (currentHistoryIndex > 0) restoreDrawState(canvas, ctx, currentHistoryIndex - 1);
  }

  /** Bir adım ileri al */
  function redo(canvas, ctx) {
    if (currentHistoryIndex >= 0 && currentHistoryIndex < drawHistory.length - 1) {
      restoreDrawState(canvas, ctx, currentHistoryIndex + 1);
    }
  }

  /** Mevcut history index'ini döndürür (birleşik undo/redo timeline için) */
  function getCurrentIndex() {
    return currentHistoryIndex;
  }

  /** History'yi temizler (kırpma sonrası çağrılır) */
  function reset() {
    drawHistory = [];
    currentHistoryIndex = -1;
    updateUndoRedoButtons();
  }

  /** İlk boş canvas state'ini history'ye ekler */
  function initState(canvas, ctx) {
    if (!canvas || !ctx || canvas.width <= 0 || canvas.height <= 0) return;
    if (drawHistory.length === 0) {
      drawHistory = [canvas.toDataURL("image/png")];
      currentHistoryIndex = 0;
      updateUndoRedoButtons();
    }
  }

  window.PreviewDrawUndoRedo = {
    pushDrawState: pushDrawState,
    restoreDrawState: restoreDrawState,
    updateUndoRedoButtons: updateUndoRedoButtons,
    undo: undo,
    redo: redo,
    reset: reset,
    initState: initState,
    getCurrentIndex: getCurrentIndex
  };
})();
