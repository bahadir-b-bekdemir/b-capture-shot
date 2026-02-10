/**
 * watermark.js – Filigran (watermark) paneli ve görsel üzerine metin uygulama.
 *
 * preview-watermark checkbox açılınca: metin kutusu, boyut/açı/opaklık slider'ları, tek/çoklu mod, sürüklenebilir önizleme handle'ı gösterilir.
 * applyWatermark(dataUrl, text, options): options = { size, posX, posY, angle, opacity, multiple, previewOverlayWidth, previewOverlayHeight }. posX/posY yüzde (0–100). Çoklu modda metin sayfaya ızgara şeklinde çizilir.
 * window.PreviewWatermark: isEnabled, getText, getSize, getPosition, setPosition, getAngle, setAngle, getOpacity, setOpacity, isMultipleMode, applyWatermark, clearUI, closePanel, updatePreviewVisibility, redrawMultiplePreview, applyLabels.
 */
(function () {
  "use strict";

  var checkbox = document.getElementById("preview-watermark");
  var inputBox = document.getElementById("watermark-input-box");
  var textInput = document.getElementById("watermark-text");
  var sizeSlider = document.getElementById("watermark-size");
  var sizeValueEl = document.getElementById("watermark-size-value");
  var angleSlider = document.getElementById("watermark-angle");
  var angleValueEl = document.getElementById("watermark-angle-value");
  var opacitySlider = document.getElementById("watermark-opacity");
  var opacityValueEl = document.getElementById("watermark-opacity-value");
  var modeSingle = document.getElementById("watermark-mode-single");
  var modeMultiple = document.getElementById("watermark-mode-multiple");
  var overlay = document.getElementById("watermark-preview-overlay");
  var handle = document.getElementById("watermark-preview-handle");
  var previewCanvas = document.getElementById("watermark-preview-canvas");

  if (!checkbox || !inputBox || !textInput) return;

  function isMultipleMode() {
    return modeMultiple && modeMultiple.checked;
  }

  var hintEl = document.getElementById("watermark-hint");

  function t(key) {
    return (typeof window.PreviewT === "function" && window.PreviewT(key)) || key;
  }

  function applyModeToInput() {
    if (isMultipleMode()) {
      textInput.maxLength = 50;
      textInput.placeholder = t("watermarkPlaceholderMultiple");
      if (hintEl) hintEl.textContent = t("watermarkHintMultiple");
    } else {
      textInput.maxLength = 20;
      textInput.placeholder = t("watermarkPlaceholderSingle");
      if (hintEl) hintEl.textContent = t("watermarkHintSingle");
    }
    var max = isMultipleMode() ? 50 : 20;
    if (textInput.value.length > max) textInput.value = textInput.value.slice(0, max);
    updatePreviewVisibility();
  }

  function applyLabels() {
    applyModeToInput();
    var labels = inputBox ? inputBox.querySelectorAll(".watermark-size-label") : [];
    if (labels[0]) labels[0].textContent = t("watermarkSizeLabel");
    if (labels[1]) labels[1].textContent = t("watermarkAngleLabel");
    if (labels[2]) labels[2].textContent = t("watermarkOpacityLabel");
    if (modeSingle && modeSingle.nextElementSibling) modeSingle.nextElementSibling.textContent = t("watermarkSingleWord");
    if (modeMultiple && modeMultiple.nextElementSibling) modeMultiple.nextElementSibling.textContent = t("watermarkMultiple");
    var saveBtn = document.getElementById("watermark-save-btn");
    var clearBtn = document.getElementById("watermark-clear-btn");
    if (saveBtn) saveBtn.textContent = t("watermarkSave");
    if (clearBtn) clearBtn.textContent = t("watermarkClear");
    if (handle) handle.setAttribute("title", t("watermarkHandleTitle"));
  }

  var posX = 50;
  var posY = 50;
  var angleDeg = -45;
  var isDragging = false;
  var dragStartX = 0;
  var dragStartY = 0;
  var dragStartPosX = 50;
  var dragStartPosY = 50;

  function setBoxVisible(visible) {
    if (visible) {
      inputBox.classList.remove("hidden");
      inputBox.setAttribute("aria-hidden", "false");
      textInput.focus();
    } else {
      inputBox.classList.add("hidden");
      inputBox.setAttribute("aria-hidden", "true");
    }
  }

  function clearUI() {
    if (textInput) textInput.value = "";
    if (checkbox) checkbox.checked = false;
    setBoxVisible(false);
    hidePreview();
  }

  /** Watermark panelini kapatır (Kaydet sonrası kutu kapansın, checkbox işaretli kalsın) */
  function closePanel() {
    setBoxVisible(false);
    if (overlay) overlay.classList.remove("watermark-preview-multiple");
    hidePreview();
  }

  checkbox.addEventListener("change", function () {
    setBoxVisible(checkbox.checked);
    updatePreviewVisibility();
  });

  textInput.addEventListener("input", function () {
    var max = isMultipleMode() ? 50 : 20;
    var val = this.value;
    if (!isMultipleMode()) val = val.replace(/\s+/g, " ").trim();
    if (val.length > max) val = val.slice(0, max);
    if (val !== this.value) this.value = val;
    updatePreviewVisibility();
    if (handle && getText()) handle.textContent = getText();
    if (isMultipleMode()) drawMultiplePreview();
  });

  if (modeSingle) modeSingle.addEventListener("change", function () { if (this.checked) applyModeToInput(); });
  if (modeMultiple) modeMultiple.addEventListener("change", function () { if (this.checked) applyModeToInput(); });

  if (sizeSlider) {
    sizeSlider.addEventListener("input", function () {
      var v = parseInt(this.value, 10);
      if (sizeValueEl) sizeValueEl.textContent = v;
      updatePreviewHandleStyle();
      if (isMultipleMode()) drawMultiplePreview();
    });
    if (sizeValueEl) sizeValueEl.textContent = sizeSlider.value;
  }

  if (angleSlider) {
    angleSlider.addEventListener("input", function () {
      angleDeg = parseInt(this.value, 10);
      if (angleValueEl) angleValueEl.textContent = angleDeg + "°";
      updatePreviewHandleStyle();
      if (isMultipleMode()) drawMultiplePreview();
    });
    if (angleValueEl) angleValueEl.textContent = (angleSlider.value || "-45") + "°";
  }

  if (opacitySlider) {
    opacitySlider.addEventListener("input", function () {
      var v = parseInt(this.value, 10);
      if (opacityValueEl) opacityValueEl.textContent = v + "%";
      updatePreviewHandleStyle();
      if (isMultipleMode()) drawMultiplePreview();
    });
    if (opacityValueEl) opacityValueEl.textContent = (opacitySlider.value || "50") + "%";
  }

  function getSize() {
    if (!sizeSlider) return 24;
    return Math.max(10, Math.min(72, parseInt(sizeSlider.value, 10) || 24));
  }

  function getText() {
    if (!textInput) return "";
    var max = isMultipleMode() ? 50 : 20;
    return (textInput.value || "").trim().slice(0, max);
  }

  function getPosition() {
    return { posX: posX, posY: posY };
  }

  function getAngle() {
    return angleDeg;
  }

  function setAngle(deg) {
    angleDeg = Math.max(-180, Math.min(180, parseInt(deg, 10) || 0));
    if (angleSlider) angleSlider.value = angleDeg;
    if (angleValueEl) angleValueEl.textContent = angleDeg + "°";
    updatePreviewHandleStyle();
  }

  function getOpacity() {
    if (!opacitySlider) return 0.5;
    return Math.max(0.1, Math.min(1, (parseInt(opacitySlider.value, 10) || 50) / 100));
  }

  function setOpacity(percent) {
    var p = Math.max(10, Math.min(100, parseInt(percent, 10) || 50));
    if (opacitySlider) opacitySlider.value = p;
    if (opacityValueEl) opacityValueEl.textContent = p + "%";
    updatePreviewHandleStyle();
  }

  function setPosition(xPercent, yPercent) {
    posX = Math.max(5, Math.min(95, xPercent));
    posY = Math.max(5, Math.min(95, yPercent));
    updatePreviewHandleStyle();
  }

  function showPreview() {
    if (!overlay) return;
    overlay.classList.remove("hidden");
    overlay.setAttribute("aria-hidden", "false");
  }

  function hidePreview() {
    if (!overlay) return;
    overlay.classList.add("hidden");
    overlay.setAttribute("aria-hidden", "true");
  }

  function drawMultiplePreview() {
    if (!overlay || !previewCanvas) return;
    var img = document.getElementById("preview-img");
    if (!img || !img.complete || !img.naturalWidth || !getText()) return;
    var rect = overlay.getBoundingClientRect();
    var cw = Math.max(1, Math.round(rect.width));
    var ch = Math.max(1, Math.round(rect.height));
    previewCanvas.width = cw;
    previewCanvas.height = ch;
    var ctx = previewCanvas.getContext("2d");
    var scale = cw / img.naturalWidth;
    var size = getSize();
    var fontSize = Math.max(4, Math.min(120, size * scale));
    var angle = getAngle();
    var angleRad = (angle * Math.PI) / 180;
    var opacity = getOpacity();
    var text = getText();
    ctx.font = "600 " + Math.round(fontSize) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 255, 255, " + opacity + ")";
    var m = ctx.measureText(text);
    var tw = m.width;
    var th = fontSize * 1.4;
    var stepX = Math.max(tw * 1.35, th * 1.35);
    var stepY = stepX;
    var startX = -stepX * 2;
    var startY = -stepY * 2;
    var x = startX;
    var y = startY;
    while (y < ch + stepY * 2) {
      x = startX;
      while (x < cw + stepX * 2) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angleRad);
        ctx.fillText(text, 0, 0);
        ctx.restore();
        x += stepX;
      }
      y += stepY;
    }
  }

  function updatePreviewVisibility() {
    if (checkbox.checked && getText()) {
      showPreview();
      if (isMultipleMode()) {
        if (overlay) overlay.classList.add("watermark-preview-multiple");
        drawMultiplePreview();
      } else {
        if (overlay) overlay.classList.remove("watermark-preview-multiple");
        if (handle) {
          handle.textContent = getText();
          updatePreviewHandleStyle();
        }
      }
    } else {
      if (overlay) overlay.classList.remove("watermark-preview-multiple");
      hidePreview();
    }
  }

  function updatePreviewHandleStyle() {
    if (!handle) return;
    handle.style.left = posX + "%";
    handle.style.top = posY + "%";
    handle.style.fontSize = getSize() + "px";
    handle.style.transform = "translate(-50%, -50%) rotate(" + angleDeg + "deg)";
    handle.style.opacity = getOpacity();
  }

  if (handle && overlay) {
    handle.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartPosX = posX;
      dragStartPosY = posY;
    });
  }

  document.addEventListener("mousemove", function (e) {
    if (!isDragging || !overlay || !handle) return;
    var r = overlay.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    var x = dragStartPosX + (e.clientX - dragStartX) / r.width * 100;
    var y = dragStartPosY + (e.clientY - dragStartY) / r.height * 100;
    setPosition(x, y);
  });

  document.addEventListener("mouseup", function () {
    isDragging = false;
  });

  document.addEventListener("mouseleave", function () {
    isDragging = false;
  });

  function isEnabled() {
    return checkbox && checkbox.checked;
  }

  /**
   * dataUrl üzerine metni çizer. options: { size, posX, posY, angle, opacity, multiple, previewOverlayWidth, previewOverlayHeight }.
   * previewOverlayWidth/Height verilirse boyut önizleme/görsel oranına göre ölçeklenir (kayıtta ayarladığınız boyut korunur).
   */
  function applyWatermark(dataUrl, text, options) {
    if (!dataUrl || !text) return Promise.resolve(dataUrl);
    var opts = options || {};
    var size = opts.size != null ? opts.size : getSize();
    var px = opts.posX != null ? opts.posX : posX;
    var py = opts.posY != null ? opts.posY : posY;
    var angle = opts.angle != null ? opts.angle : angleDeg;
    var opacity = opts.opacity != null ? opts.opacity : getOpacity();
    var multiple = !!opts.multiple;
    if (typeof opacity === "number" && opacity > 1) opacity = opacity / 100;
    else if (typeof opacity === "string") opacity = parseFloat(opacity, 10);
    opacity = Math.max(0, Math.min(1, Number(opacity) || 0.5));
    var angleRad = (angle * Math.PI) / 180;
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var w = img.width;
        var h = img.height;
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        var fontSize = size;
        var ow = opts.previewOverlayWidth;
        var oh = opts.previewOverlayHeight;
        if (ow > 0 && oh > 0) {
          var scale = Math.max(w / ow, h / oh);
          fontSize = size * scale;
        }
        fontSize = Math.max(8, Math.min(Math.min(w, h) * 0.25, Math.round(fontSize)));
        ctx.font = "600 " + Math.round(fontSize) + "px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(255, 255, 255, " + opacity + ")";

        if (multiple) {
          var m = ctx.measureText(text);
          var tw = m.width;
          var th = fontSize * 1.4;
          var stepX = Math.max(tw * 1.35, th * 1.35);
          var stepY = stepX;
          var startX = -stepX * 2;
          var startY = -stepY * 2;
          var x = startX;
          var y = startY;
          while (y < h + stepY * 2) {
            x = startX;
            while (x < w + stepX * 2) {
              ctx.save();
              ctx.translate(x, y);
              ctx.rotate(angleRad);
              ctx.fillText(text, 0, 0);
              ctx.restore();
              x += stepX;
            }
            y += stepY;
          }
        } else {
          var cx = (w * px) / 100;
          var cy = (h * py) / 100;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angleRad);
          ctx.fillText(text, 0, 0);
          ctx.restore();
        }
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = function () { reject(new Error("Görüntü yüklenemedi")); };
      img.src = dataUrl;
    });
  }

  window.addEventListener("resize", function () {
    if (isMultipleMode() && overlay && !overlay.classList.contains("hidden")) {
      requestAnimationFrame(function () { drawMultiplePreview(); });
    }
  });

  window.PreviewWatermark = {
    isEnabled: isEnabled,
    getText: getText,
    getSize: getSize,
    getPosition: getPosition,
    setPosition: setPosition,
    getAngle: getAngle,
    setAngle: setAngle,
    getOpacity: getOpacity,
    setOpacity: setOpacity,
    isMultipleMode: isMultipleMode,
    applyWatermark: applyWatermark,
    clearUI: clearUI,
    closePanel: closePanel,
    updatePreviewVisibility: updatePreviewVisibility,
    redrawMultiplePreview: drawMultiplePreview,
    applyLabels: applyLabels
  };
  window.PreviewWatermarkApplyLabels = applyLabels;
})();
