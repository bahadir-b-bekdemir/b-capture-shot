/**
 * zoom.js – Önizleme sayfasında zoom ve pan (kaydırma) kontrolü.
 *
 * preview-zoom-pan elemanına CSS transform: translate(panX, panY) scale(zoom) uygulanır; scroll kullanılmaz.
 * Zoom aralığı MIN_ZOOM–MAX_ZOOM (0.25–2); clampPan ile boş alan görünmeyecek şekilde pan sınırlanır.
 * Zoom toolbar footer üstünde; footer-zoom tıklanınca açılır/kapanır. Tekerlek ile zoom, sürükleyerek pan.
 */
(function () {
  "use strict";

  var MIN_ZOOM = 0.25;
  var MAX_ZOOM = 2;
  var STEP = 0.25;
  var currentZoom = 1;
  var panX = 0;
  var panY = 0;

  var zoomPanEl = document.getElementById("preview-zoom-pan");
  var viewportEl = document.getElementById("preview-viewport");
  var footerEl = document.querySelector("footer.main-footer");

  if (!zoomPanEl || !footerEl || !viewportEl) return;

  function getViewportSize() {
    return { w: viewportEl.clientWidth, h: viewportEl.clientHeight };
  }

  /** panX, panY'yi zoom'a göre geçerli aralığa sınırla (boş alan görünmesin). */
  function clampPan() {
    var v = getViewportSize();
    if (v.w < 1 || v.h < 1) return;
    var maxPanX = Math.max(0, v.w * (currentZoom - 1) / 2);
    var maxPanY = Math.max(0, v.h * (currentZoom - 1) / 2);
    panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    panY = Math.max(-maxPanY, Math.min(maxPanY, panY));
  }

  function applyTransform() {
    zoomPanEl.style.transformOrigin = "center center";
    zoomPanEl.style.transform = "translate(" + panX + "px, " + panY + "px) scale(" + currentZoom + ")";
  }

  /** Zoom uygula; merkeze göre, pan sınırlarını güncelle. */
  function applyZoom(level) {
    currentZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, level));
    clampPan();
    viewportEl.style.overflow = currentZoom > 1 ? "hidden" : "hidden";
    applyTransform();
    updateLabel();
  }

  function updateLabel() {
    var valueEl = document.getElementById("zoom-value");
    if (valueEl) valueEl.textContent = Math.round(currentZoom * 100) + "%";
    var sliderEl = document.getElementById("zoom-slider");
    if (sliderEl) sliderEl.value = currentZoom;
  }

  function zoomIn() {
    applyZoom(currentZoom + STEP);
  }

  function zoomOut() {
    applyZoom(currentZoom - STEP);
  }

  function zoomReset() {
    panX = 0;
    panY = 0;
    applyZoom(1);
  }

  /* Stil: footer üstünde, ortada */
  var style = document.createElement("style");
  style.textContent =
    ".zoom-toolbar.hidden { display: none !important; }" +
    ".zoom-toolbar {" +
    "position: fixed;" +
    "bottom: var(--footer-height, 61px);" +
    "left: 0;" +
    "right: 0;" +
    "height: 44px;" +
    "display: flex;" +
    "align-items: center;" +
    "justify-content: center;" +
    "gap: 10px;" +
    "z-index: 99;" +
    "background: transparent;" +
    "}" +
    "body.light-mode .zoom-toolbar {" +
    "background: transparent;" +
    "}" +
    ".zoom-toolbar .zoom-btn {" +
    "width: 52px; height: 26px;" +
    "padding: 6px 10px;" +
    "border: none; border-radius: 6px;" +
    "background: rgba(255,255,255,0.1); color: #e2e8f0;" +
    "font-size: 14px; line-height: 1; cursor: pointer;" +
    "display: flex; align-items: center; justify-content: center;" +
    "transition: background 0.15s;" +
    "}" +
    ".zoom-toolbar .zoom-btn:hover { background: rgba(255,255,255,0.18); }" +
    ".zoom-toolbar .zoom-btn:disabled { opacity: 0.4; cursor: not-allowed; }" +
    "body.light-mode .zoom-toolbar .zoom-btn { background: rgba(0,0,0,0.06); color: #1e293b; }" +
    "body.light-mode .zoom-toolbar .zoom-btn:hover { background: rgba(0,0,0,0.12); }" +
    ".zoom-toolbar .zoom-value { min-width: 48px; text-align: center; font-size: 13px; font-weight: 500; color: #94a3b8; }" +
    "body.light-mode .zoom-toolbar .zoom-value { color: #64748b; }" +
    ".zoom-toolbar .zoom-slider { width: 100px; height: 6px; accent-color: #0ea5e9; cursor: pointer; }" +
    ".zoom-toolbar .zoom-reset { padding: 6px 10px; font-size: 12px; border-radius: 6px; border: none; background: rgba(255,255,255,0.1); color: #94a3b8; cursor: pointer; }" +
    ".zoom-toolbar .zoom-reset:hover { background: rgba(255,255,255,0.18); color: #e2e8f0; }" +
    "body.light-mode .zoom-toolbar .zoom-reset { background: rgba(0,0,0,0.06); color: #64748b; }" +
    "body.light-mode .zoom-toolbar .zoom-reset:hover { background: rgba(0,0,0,0.12); color: #1e293b; }";
  document.head.appendChild(style);

  var toolbar = document.createElement("div");
  toolbar.className = "zoom-toolbar hidden";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Görsel zoom");

  var btnOut = document.createElement("button");
  btnOut.type = "button";
  btnOut.className = "zoom-btn";
  btnOut.setAttribute("aria-label", "Uzaklaştır");
  btnOut.textContent = "−";
  btnOut.addEventListener("click", zoomOut);

  var valueSpan = document.createElement("span");
  valueSpan.id = "zoom-value";
  valueSpan.className = "zoom-value";
  valueSpan.textContent = "100%";

  var slider = document.createElement("input");
  slider.type = "range";
  slider.id = "zoom-slider";
  slider.className = "zoom-slider";
  slider.min = MIN_ZOOM;
  slider.max = MAX_ZOOM;
  slider.step = 0.05;
  slider.value = 1;
  slider.setAttribute("aria-label", "Zoom düzeyi");
  slider.addEventListener("input", function () {
    applyZoom(parseFloat(slider.value, 10));
  });

  var btnIn = document.createElement("button");
  btnIn.type = "button";
  btnIn.className = "zoom-btn";
  btnIn.setAttribute("aria-label", "Yakınlaştır");
  btnIn.textContent = "+";
  btnIn.addEventListener("click", zoomIn);

  var btnReset = document.createElement("button");
  btnReset.type = "button";
  btnReset.className = "zoom-reset";
  btnReset.textContent = "Sığdır";
  btnReset.setAttribute("aria-label", "Sığdır");
  btnReset.addEventListener("click", zoomReset);

  toolbar.appendChild(btnOut);
  toolbar.appendChild(valueSpan);
  toolbar.appendChild(slider);
  toolbar.appendChild(btnIn);
  toolbar.appendChild(btnReset);
  footerEl.parentNode.insertBefore(toolbar, footerEl);

  var zoomModeActive = false;
  var footerZoomBtn = document.getElementById("footer-zoom");
  if (footerZoomBtn) {
    footerZoomBtn.addEventListener("click", function () {
      zoomModeActive = !zoomModeActive;
      toolbar.classList.toggle("hidden", !zoomModeActive);
      footerZoomBtn.classList.toggle("active", zoomModeActive);
      viewportEl.classList.toggle("zoom-mode", zoomModeActive);
    });
  }

  /* Mouse tekerleği: merkeze zoom (sadece zoom modu açıkken) */
  var WHEEL_ZOOM_FACTOR = 0.003;
  function onWheel(e) {
    if (!zoomModeActive || !viewportEl) return;
    var delta = e.deltaY;
    if (delta === 0) return;
    var step = Math.min(0.15, Math.abs(delta) * WHEEL_ZOOM_FACTOR) || 0.05;
    var next = currentZoom + (delta > 0 ? -step : step);
    next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    if (next !== currentZoom) {
      e.preventDefault();
      applyZoom(next);
    }
  }
  viewportEl.addEventListener("wheel", onWheel, { passive: false });

  /* Pan: translate ile; movementX/Y kullan (sadece zoom modu açıkken) */
  var panning = false;
  function startPan(e) {
    if (!zoomModeActive || currentZoom <= 1) return;
    if (!viewportEl.contains(e.target)) return;
    var middle = e.button === 1;
    var left = e.button === 0;
    if (!middle && !left) return;
    e.preventDefault();
    e.stopPropagation();
    panning = true;
    movePan._lastX = e.clientX;
    movePan._lastY = e.clientY;
    viewportEl.classList.add("panning");
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
  }

  function movePan(e) {
    if (!panning) return;
    var dx = e.movementX != null ? e.movementX : (movePan._lastX != null ? e.clientX - movePan._lastX : 0);
    var dy = e.movementY != null ? e.movementY : (movePan._lastY != null ? e.clientY - movePan._lastY : 0);
    movePan._lastX = e.clientX;
    movePan._lastY = e.clientY;
    panX += dx;
    panY += dy;
    clampPan();
    applyTransform();
  }

  function endPan() {
    if (!panning) return;
    panning = false;
    movePan._lastX = null;
    movePan._lastY = null;
    viewportEl.classList.remove("panning");
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  }

  viewportEl.addEventListener("mousedown", startPan);
  document.addEventListener("mousemove", movePan);
  document.addEventListener("mouseup", endPan);
  document.addEventListener("mouseleave", endPan);

  viewportEl.style.touchAction = "none";

  var origApplyZoom = applyZoom;
  applyZoom = function (level) {
    origApplyZoom(level);
    viewportEl.classList.toggle("can-pan", currentZoom > 1);
  };
  viewportEl.classList.toggle("can-pan", currentZoom > 1);

  var panStyle = document.createElement("style");
  panStyle.textContent =
    ".preview-viewport.can-pan { cursor: grab; }" +
    ".preview-viewport.can-pan.panning { cursor: grabbing; }";
  document.head.appendChild(panStyle);

  function updateButtonStates() {
    btnOut.disabled = currentZoom <= MIN_ZOOM;
    btnIn.disabled = currentZoom >= MAX_ZOOM;
  }
  var origUpdateLabel = updateLabel;
  updateLabel = function () {
    origUpdateLabel();
    updateButtonStates();
  };

  updateLabel();

  window.PreviewZoom = {
    getZoom: function () { return currentZoom; },
    setZoom: applyZoom,
    zoomIn: zoomIn,
    zoomOut: zoomOut,
    reset: zoomReset
  };
})();
