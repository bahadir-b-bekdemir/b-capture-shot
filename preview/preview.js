/**
 * preview.js – Önizleme sayfasının (preview/preview.html) ana mantığı.
 *
 * GÖRÜNTÜ YÜKLEME:
 * - storage.local'dan previewImage, previewCropMode, previewRoundedCorners okunur; previewRoundedCorners
 *   veya ayarlardaki "Köşeleri yuvarla" ile köşe yuvarlama uygulanıp img gösterilir.
 *
 * AYARLAR SENKRONU:
 * - Tema, dil, format, kalite, roundedCorners storage'dan okunur; storage.onChanged ile diğer sekme/popup
 *   değişiklikleri anında yansıtılır. data-i18n ile çeviriler uygulanır.
 *
 * KIRPMA:
 * - crop-overlay ile sürükleyerek dikdörtgen seçilir; cropImageToSelection ile img ve currentDataUrl
 *   güncellenir, çizim state sıfırlanır, crop modundan çıkılır.
 *
 * ÇİZİM:
 * - draw-overlay içinde canvas; PreviewDrawTools (pencil, eraser, arrow, mosaic) onDrawMove/onDrawEnd ile
 *   çizim; PreviewDrawUndoRedo ile geri al/ileri al. Birleşik timeline: draw + watermark adımları.
 *
 * KAYDET / KOPYALA / YAZDIR:
 * - getMergedDataUrl(img + draw canvas) ile PNG veya JPEG data URL; isteğe göre watermark ve köşe
 *   yuvarlama uygulanıp indirme veya panoya kopyalama. Yazdır: window.print().
 *
 * GLOBAL API (window.PreviewDraw):
 * - setDrawTool, getCurrentTool, undo, redo, restoreDrawState, updateUndoRedoButtons,
 *   setPencilSize, getPencilSize, setDrawColor, getDrawColor.
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;

  const STORAGE_KEYS = { darkMode: "bCaptureDarkMode", roundedCorners: "bCaptureRoundedCorners", quality: "bCaptureQuality", format: "bCaptureFormat", language: "bCaptureLanguage" };

  function getStrings(langCode) {
    const all = typeof window !== "undefined" && window.B_CAPTURE_STRINGS ? window.B_CAPTURE_STRINGS : {};
    return all[langCode] || all.tr || {};
  }

  var strings = getStrings("tr");

  function t(key) {
    return strings[key] !== undefined ? strings[key] : key;
  }

  window.PreviewT = t;

  function applyLanguage(langCode) {
    if (langCode) {
      strings = getStrings(langCode);
    }
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      const key = el.getAttribute("data-i18n");
      if (!key || strings[key] === undefined) return;
      el.textContent = strings[key];
    });
    document.documentElement.lang = langCode === "ar" ? "ar" : (langCode || "tr");
    document.documentElement.dir = langCode === "ar" ? "rtl" : "ltr";
    var undoBtn = document.getElementById("footer-undo");
    var redoBtn = document.getElementById("footer-redo");
    if (undoBtn) { undoBtn.title = t("undo"); undoBtn.setAttribute("aria-label", t("undo")); }
    if (redoBtn) { redoBtn.title = t("redo"); redoBtn.setAttribute("aria-label", t("redo")); }
    var drawColorBtn = document.getElementById("footer-draw-color");
    var colorPalette = document.getElementById("footer-color-palette");
    if (drawColorBtn) { drawColorBtn.title = t("drawColorTitle"); drawColorBtn.setAttribute("aria-label", t("drawColorTitle")); }
    if (colorPalette) colorPalette.setAttribute("aria-label", t("colorPaletteTitle"));
    var pencilBtn = document.getElementById("footer-pencil");
    var eraserBtn = document.getElementById("footer-silgi");
    var arrowBtn = document.getElementById("footer-ok");
    var mosaicBtn = document.getElementById("footer-mosaic");
    var zoomBtn = document.getElementById("footer-zoom");
    var sizeSlider = document.getElementById("footer-size-slider");
    if (pencilBtn) { pencilBtn.title = t("pencilTitle"); pencilBtn.setAttribute("aria-label", t("pencilTitle")); }
    if (eraserBtn) { eraserBtn.title = t("eraserTitle"); eraserBtn.setAttribute("aria-label", t("eraserTitle")); }
    if (arrowBtn) { arrowBtn.title = t("arrowTitle"); arrowBtn.setAttribute("aria-label", t("arrowTitle")); }
    if (mosaicBtn) { mosaicBtn.title = t("mosaicTitle"); mosaicBtn.setAttribute("aria-label", t("mosaicTitle")); }
    if (zoomBtn) { zoomBtn.title = t("zoomTitle"); zoomBtn.setAttribute("aria-label", t("zoomTitle")); }
    if (sizeSlider) sizeSlider.setAttribute("aria-label", t("pencilSizeAriaLabel"));
    var zoomToolbar = document.querySelector(".zoom-toolbar");
    if (zoomToolbar) {
      zoomToolbar.setAttribute("aria-label", t("zoomToolbarAriaLabel"));
      var zoomReset = zoomToolbar.querySelector(".zoom-reset");
      if (zoomReset) { zoomReset.textContent = t("zoomFit"); zoomReset.setAttribute("aria-label", t("zoomFit")); }
      var zoomBtns = zoomToolbar.querySelectorAll(".zoom-btn");
      if (zoomBtns[0]) zoomBtns[0].setAttribute("aria-label", t("zoomOutTitle"));
      if (zoomBtns[1]) zoomBtns[1].setAttribute("aria-label", t("zoomInTitle"));
      var zoomSlider = document.getElementById("zoom-slider");
      if (zoomSlider) zoomSlider.setAttribute("aria-label", t("zoomLevelAriaLabel"));
    }
    var previewArea = document.querySelector(".preview-area");
    if (previewArea) previewArea.setAttribute("aria-label", t("previewAriaLabel"));
    var contextMenu = document.getElementById("preview-context-menu");
    if (contextMenu) contextMenu.setAttribute("aria-label", t("contextMenuAriaLabel"));
    var jpegQualityWrap = document.getElementById("save-format-jpeg-quality-wrap");
    if (jpegQualityWrap) jpegQualityWrap.setAttribute("aria-label", t("jpegQualityAriaLabel"));
    var saveFormatJpegQuality = document.getElementById("save-format-jpeg-quality");
    if (saveFormatJpegQuality) saveFormatJpegQuality.setAttribute("aria-label", t("jpegQualityAriaLabel"));
    if (typeof window.PreviewWatermarkApplyLabels === "function") window.PreviewWatermarkApplyLabels();
  }

  function applyTheme(theme) {
    document.body.classList.toggle("dark-mode", theme === "dark");
    document.body.classList.toggle("light-mode", theme === "light");
  }

  const previewWrap = document.getElementById("preview-wrap");
  /** "Köşeleri yuvarla" seçiliyse önizleme kutusuna border-radius sınıfı ekler */
  function applyRoundedCornersVisual(checked) {
    if (previewWrap) previewWrap.classList.toggle("rounded-corners", !!checked);
    if (window.PreviewRoundedCorners && previewWrap) window.PreviewRoundedCorners.applyRoundedCornersVisual(previewWrap, !!checked);
  }
  const previewImg = document.getElementById("preview-img");
  const placeholder = document.getElementById("preview-placeholder");
  const cropOverlay = document.getElementById("crop-overlay");
  const cropSelection = document.getElementById("crop-selection");
  const cropHint = document.getElementById("crop-hint");
  const cropActions = document.getElementById("crop-actions");
  const cropApplyBtn = document.getElementById("crop-apply");
  const cropCancelBtn = document.getElementById("crop-cancel");
  const mainActions = document.getElementById("main-actions");
  const saveImageBtn = document.getElementById("save-image");
  const copyBtn = document.getElementById("copy-clipboard");
  const copyBtnText = document.getElementById("copy-clipboard-text");
  const printBtn = document.getElementById("print");
  const drawOverlay = document.getElementById("draw-overlay");
  const watermarkPreviewOverlay = document.getElementById("watermark-preview-overlay");
  const pencilCursorEl = document.getElementById("pencil-cursor");

  let currentDataUrl = "";
  let baseImageNoWatermark = "";
  let imageHasWatermark = false;
  let cropMode = false;
  /** Birleşik undo/redo: draw ve watermark adımları aynı timeline'da. */
  let actionTimeline = [];
  let currentTimelineIndex = -1;
  let selection = { x: 0, y: 0, w: 0, h: 0 };
  let dragStart = null;
  /** JPEG kalitesi 0–1 (storage’da 1–100; bCaptureQuality) */
  let jpegQuality = 0.92;

  let drawCanvas = null;
  let drawCtx = null;
  let arrowPreviewCanvas = null;
  let arrowPreviewCtx = null;
  let currentTool = null;
  let drawState = { isDrawing: false, startX: 0, startY: 0, lastX: 0, lastY: 0 };
  let drawColor = "#e11";

  /** Yeni bir undo adımı ekler; ileri tarafı (redo) keser. */
  function pushToTimeline(entry) {
    if (currentTimelineIndex < actionTimeline.length - 1) {
      actionTimeline = actionTimeline.slice(0, currentTimelineIndex + 1);
    }
    actionTimeline.push(entry);
    currentTimelineIndex = actionTimeline.length - 1;
    updateUnifiedUndoRedoButtons();
  }

  function updateUnifiedUndoRedoButtons() {
    var undoBtn = document.getElementById("footer-undo");
    var redoBtn = document.getElementById("footer-redo");
    var canUndo = currentTimelineIndex >= 0;
    var canRedo = currentTimelineIndex < actionTimeline.length - 1;
    if (undoBtn) undoBtn.disabled = !canUndo;
    if (redoBtn) redoBtn.disabled = !canRedo;
  }

  /** Çizim araçlarına (PreviewDrawTools) geçirilen ortak API: drawCtx, drawCanvas, arrowPreviewCtx/Canvas, pencilSize, drawState, pushDrawState, previewImg, drawColor. */
  function getDrawApi() {
    var size = window.PreviewDrawSize;
    return {
      drawCtx: drawCtx,
      drawCanvas: drawCanvas,
      arrowPreviewCtx: arrowPreviewCtx,
      arrowPreviewCanvas: arrowPreviewCanvas,
      pencilSize: size ? size.getPencilSize() : 2,
      drawState: drawState,
      pushDrawState: function () {
        if (window.PreviewDrawUndoRedo && drawCanvas && drawCtx) {
          window.PreviewDrawUndoRedo.pushDrawState(drawCanvas, drawCtx);
        }
      },
      previewImg: previewImg,
      drawColor: drawColor
    };
  }

  api.storage.local.get([STORAGE_KEYS.darkMode, STORAGE_KEYS.roundedCorners, STORAGE_KEYS.quality, STORAGE_KEYS.format, STORAGE_KEYS.language], function (data) {
    let theme = data[STORAGE_KEYS.darkMode];
    if (theme === true) theme = "dark";
    if (theme === false) theme = "light";
    if (theme !== "dark" && theme !== "light") theme = "dark";
    const roundedCornersEl = document.getElementById("preview-rounded-corners");
    if (roundedCornersEl) roundedCornersEl.checked = !!data[STORAGE_KEYS.roundedCorners];
    applyRoundedCornersVisual(!!data[STORAGE_KEYS.roundedCorners]);
    const q = parseInt(data[STORAGE_KEYS.quality], 10);
    if (!isNaN(q)) jpegQuality = Math.min(1, Math.max(0, q / 100));
    const format = (data && data[STORAGE_KEYS.format]) || "png";
    const saveFormatPng = document.getElementById("save-format-png");
    const saveFormatJpeg = document.getElementById("save-format-jpeg");
    if (saveFormatPng) saveFormatPng.checked = (format !== "jpeg");
    if (saveFormatJpeg) saveFormatJpeg.checked = (format === "jpeg");
    const lang = data[STORAGE_KEYS.language] || "tr";
    strings = getStrings(lang);
    applyLanguage(lang);
    applyTheme(theme);
    if (typeof window.refreshJpegQualitySlider === "function") window.refreshJpegQualitySlider();
    if (typeof window.toggleJpegQualityVisibility === "function") window.toggleJpegQualityVisibility();
  });

  window.getPreviewJpegQuality = function () { return jpegQuality; };
  window.setPreviewJpegQuality = function (v) {
    if (typeof v === "number" && v >= 0 && v <= 1) jpegQuality = v;
  };

  const previewRoundedCornersEl = document.getElementById("preview-rounded-corners");
  if (previewRoundedCornersEl) {
    previewRoundedCornersEl.addEventListener("change", function () {
      const checked = previewRoundedCornersEl.checked;
      api.storage.local.set({ [STORAGE_KEYS.roundedCorners]: checked });
      applyRoundedCornersVisual(checked);
    });
  }

  const saveFormatPngEl = document.getElementById("save-format-png");
  const saveFormatJpegEl = document.getElementById("save-format-jpeg");
  if (saveFormatPngEl) saveFormatPngEl.addEventListener("change", function () { api.storage.local.set({ [STORAGE_KEYS.format]: "png" }); });
  if (saveFormatJpegEl) saveFormatJpegEl.addEventListener("change", function () { api.storage.local.set({ [STORAGE_KEYS.format]: "jpeg" }); });

  api.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName !== "local") return;
    if (changes[STORAGE_KEYS.language]) {
      const lang = changes[STORAGE_KEYS.language].newValue || "tr";
      strings = getStrings(lang);
      applyLanguage(lang);
    }
    if (changes[STORAGE_KEYS.darkMode]) {
      let theme = changes[STORAGE_KEYS.darkMode].newValue;
      if (theme === true || theme === false) theme = theme ? "dark" : "light";
      if (theme === "dark" || theme === "light") applyTheme(theme);
    }
    if (changes[STORAGE_KEYS.roundedCorners]) {
      const checked = !!changes[STORAGE_KEYS.roundedCorners].newValue;
      const el = document.getElementById("preview-rounded-corners");
      if (el) el.checked = checked;
      applyRoundedCornersVisual(checked);
    }
    if (changes[STORAGE_KEYS.quality]) {
      const q = parseInt(changes[STORAGE_KEYS.quality].newValue, 10);
      if (!isNaN(q)) {
        jpegQuality = Math.min(1, Math.max(0, q / 100));
        if (typeof window.refreshJpegQualitySlider === "function") window.refreshJpegQualitySlider();
      }
    }
    if (changes[STORAGE_KEYS.format]) {
      const format = changes[STORAGE_KEYS.format].newValue;
      const saveFormatPng = document.getElementById("save-format-png");
      const saveFormatJpeg = document.getElementById("save-format-jpeg");
      if (saveFormatPng) saveFormatPng.checked = (format !== "jpeg");
      if (saveFormatJpeg) saveFormatJpeg.checked = (format === "jpeg");
      if (typeof window.toggleJpegQualityVisibility === "function") window.toggleJpegQualityVisibility();
    }
  });

  function suggestFilename() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const h = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    const s = String(now.getSeconds()).padStart(2, "0");
    return `ekran-goruntusu_${y}-${m}-${d}_${h}-${min}-${s}`;
  }

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(",");
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const binary = atob(parts[1]);
    const array = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      array[i] = binary.charCodeAt(i);
    }
    return new Blob([array], { type: mime });
  }

  /** Herhangi bir görsel dataUrl'ini JPEG dataUrl'e çevirir (kayıt formatı JPEG iken köşe yuvarla uygulandıktan sonra) */
  function dataUrlToJpeg(dataUrl, quality) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", quality != null ? quality : 0.92));
      };
      img.onerror = function () { reject(new Error("Görüntü yüklenemedi")); };
      img.src = dataUrl;
    });
  }

  function setButtonsEnabled(enabled) {
    saveImageBtn.disabled = !enabled;
    if (copyBtn) copyBtn.disabled = !enabled;
    if (printBtn) printBtn.disabled = !enabled;
  }

  /** Çizim overlay ve canvas'ını img boyutuna hizalayıp boyutlandırır; canvas yeniden boyutlanırsa içeriği ölçekleyerek korur. Watermark önizleme overlay'ini de aynı konuma hizalar. */
  function positionDrawOverlay() {
    if (!drawOverlay || !previewImg.src || !previewImg.complete) return;
    const rect = previewImg.getBoundingClientRect();
    const wrapRect = previewWrap.getBoundingClientRect();
    const leftPx = (rect.left - wrapRect.left) + "px";
    const topPx = (rect.top - wrapRect.top) + "px";
    const wPx = rect.width + "px";
    const hPx = rect.height + "px";
    drawOverlay.style.left = leftPx;
    drawOverlay.style.top = topPx;
    drawOverlay.style.width = wPx;
    drawOverlay.style.height = hPx;
    if (watermarkPreviewOverlay) {
      watermarkPreviewOverlay.style.left = leftPx;
      watermarkPreviewOverlay.style.top = topPx;
      watermarkPreviewOverlay.style.width = wPx;
      watermarkPreviewOverlay.style.height = hPx;
      if (window.PreviewWatermark && window.PreviewWatermark.redrawMultiplePreview) window.PreviewWatermark.redrawMultiplePreview();
    }
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (drawCanvas) {
      if (drawCanvas.width !== w || drawCanvas.height !== h) {
        if (drawCanvas.width > 0 && drawCanvas.height > 0) {
          const tmp = document.createElement("canvas");
          tmp.width = drawCanvas.width;
          tmp.height = drawCanvas.height;
          tmp.getContext("2d").drawImage(drawCanvas, 0, 0);
          drawCanvas.width = w;
          drawCanvas.height = h;
          if (drawCtx) drawCtx.drawImage(tmp, 0, 0, tmp.width, tmp.height, 0, 0, w, h);
        } else {
          drawCanvas.width = w;
          drawCanvas.height = h;
        }
      }
    }
    if (arrowPreviewCanvas && (arrowPreviewCanvas.width !== w || arrowPreviewCanvas.height !== h)) {
      arrowPreviewCanvas.width = w;
      arrowPreviewCanvas.height = h;
    }
  }

  /** Çizim canvas'ı ve ok önizleme canvas'ını oluşturur, olay dinleyicilerini (mousedown, mousemove, mouseup, mouseleave) bağlar */
  function setupDrawCanvas() {
    if (drawCanvas) return;
    drawCanvas = document.createElement("canvas");
    drawOverlay.appendChild(drawCanvas);
    drawCtx = drawCanvas.getContext("2d");
    arrowPreviewCanvas = document.createElement("canvas");
    arrowPreviewCanvas.className = "arrow-preview-canvas";
    drawOverlay.appendChild(arrowPreviewCanvas);
    arrowPreviewCtx = arrowPreviewCanvas.getContext("2d");
    positionDrawOverlay();
    if (window.PreviewDrawUndoRedo) {
      window.PreviewDrawUndoRedo.initState(drawCanvas, drawCtx);
    }

    function getDrawCoords(e) {
      const r = drawCanvas.getBoundingClientRect();
      const scaleX = drawCanvas.width / r.width;
      const scaleY = drawCanvas.height / r.height;
      return {
        x: (e.clientX - r.left) * scaleX,
        y: (e.clientY - r.top) * scaleY
      };
    }

    function onDrawStart(e) {
      if (e.button !== 0 || !currentTool) return;
      const { x, y } = getDrawCoords(e);
      drawState.isDrawing = true;
      drawState.startX = x;
      drawState.startY = y;
      drawState.lastX = x;
      drawState.lastY = y;
    }

    function onDrawMove(e) {
      var coords = getDrawCoords(e);
      if ((currentTool === "pencil" || currentTool === "eraser") && pencilCursorEl) {
        var r = drawCanvas.getBoundingClientRect();
        var scale = r.width / drawCanvas.width;
        var size = window.PreviewDrawSize;
        var psize = size ? size.getPencilSize() : 2;
        var d = Math.max(4, Math.round(2 * psize * scale));
        pencilCursorEl.style.left = e.clientX + "px";
        pencilCursorEl.style.top = e.clientY + "px";
        pencilCursorEl.style.width = d + "px";
        pencilCursorEl.style.height = d + "px";
        pencilCursorEl.style.marginLeft = (-d / 2) + "px";
        pencilCursorEl.style.marginTop = (-d / 2) + "px";
        pencilCursorEl.classList.toggle("eraser-cursor", currentTool === "eraser");
        if (currentTool === "pencil" && drawColor) {
          var hex = drawColor.replace(/^#/, "");
          var R = hex.length === 3 ? parseInt(hex[0] + hex[0], 16) : parseInt(hex.slice(0, 2), 16);
          var G = hex.length === 3 ? parseInt(hex[1] + hex[1], 16) : parseInt(hex.slice(2, 4), 16);
          var B = hex.length === 3 ? parseInt(hex[2] + hex[2], 16) : parseInt(hex.slice(4, 6), 16);
          pencilCursorEl.style.borderColor = "rgba(" + R + "," + G + "," + B + ",0.9)";
          pencilCursorEl.style.background = "rgba(" + R + "," + G + "," + B + ",0.4)";
        }
        pencilCursorEl.classList.remove("hidden");
      }
      var tool = window.PreviewDrawTools && window.PreviewDrawTools[currentTool];
      if (drawState.isDrawing && tool && tool.onDrawMove) {
        tool.onDrawMove(getDrawApi(), coords);
      }
      if (drawState.isDrawing) {
        drawState.lastX = coords.x;
        drawState.lastY = coords.y;
      }
    }

    function onDrawEnd(e) {
      if (e.button !== 0 || !drawState.isDrawing) return;
      var coords = getDrawCoords(e);
      var tool = window.PreviewDrawTools && window.PreviewDrawTools[currentTool];
      if (tool && tool.onDrawEnd) {
        tool.onDrawEnd(getDrawApi(), coords);
      }
      if (arrowPreviewCanvas && arrowPreviewCtx) {
        arrowPreviewCtx.clearRect(0, 0, arrowPreviewCanvas.width, arrowPreviewCanvas.height);
      }
      drawState.isDrawing = false;
      if (currentTool === "pencil" || currentTool === "arrow" || currentTool === "eraser" || currentTool === "mosaic") {
        if (window.PreviewDrawUndoRedo && drawCanvas && drawCtx) {
          window.PreviewDrawUndoRedo.pushDrawState(drawCanvas, drawCtx);
          pushToTimeline({ type: "draw", drawIndex: window.PreviewDrawUndoRedo.getCurrentIndex() });
        }
      }
    }

    function onDrawLeave(e) {
      onDrawEnd(e);
      if (pencilCursorEl) pencilCursorEl.classList.add("hidden");
      if (arrowPreviewCtx && arrowPreviewCanvas) arrowPreviewCtx.clearRect(0, 0, arrowPreviewCanvas.width, arrowPreviewCanvas.height);
    }

    drawCanvas.addEventListener("mousedown", onDrawStart);
    drawCanvas.addEventListener("mousemove", onDrawMove);
    drawCanvas.addEventListener("mouseup", onDrawEnd);
    drawCanvas.addEventListener("mouseleave", onDrawLeave);
  }

  /** Aktif çizim aracını ayarlar (pencil/eraser/arrow/mosaic veya null); footer'daki aracı ve boyut slider'ı günceller */
  function setDrawTool(tool) {
    if (cropMode) return;
    currentTool = currentTool === tool ? null : tool;
    if (pencilCursorEl) pencilCursorEl.classList.add("hidden");
    document.querySelectorAll("[data-tool]").forEach(function (btn) {
      btn.classList.remove("active");
    });
    if (currentTool) {
      document.querySelectorAll("[data-tool=\"" + currentTool + "\"]").forEach(function (btn) {
        btn.classList.add("active");
      });
    }
    if (drawOverlay) {
      drawOverlay.classList.toggle("active", !!currentTool);
      drawOverlay.classList.toggle("pencil-active", currentTool === "pencil" || currentTool === "eraser");
    }
    const sizeSliderWrap = document.getElementById("footer-size-slider-wrap");
    const sizeSlider = document.getElementById("footer-size-slider");
    const sizeValueEl = document.getElementById("footer-size-value");
    if (sizeSliderWrap && sizeSlider && sizeValueEl && window.PreviewDrawSize) {
      var showSize = currentTool === "pencil" || currentTool === "eraser" || currentTool === "arrow" || currentTool === "mosaic";
      sizeSliderWrap.classList.toggle("hidden", !showSize);
      sizeSliderWrap.setAttribute("aria-hidden", !showSize);
      if (showSize) {
        window.PreviewDrawSize.setPencilSize(window.PreviewDrawSize.getMin());
        var activeBtn = document.querySelector(".footer-icons [data-tool=\"" + currentTool + "\"]");
        var footerIcons = sizeSliderWrap.parentElement;
        if (activeBtn && footerIcons && activeBtn !== sizeSliderWrap) {
          footerIcons.insertBefore(sizeSliderWrap, activeBtn.nextSibling);
        }
      }
    }
    if (currentTool) {
      /* Listener'ları sonraki tick'te ekle; aynı tıklamanın canvas'ta mouseup tetiklemesini önler */
      setTimeout(function () {
        setupDrawCanvas();
        positionDrawOverlay();
      }, 0);
    }
  }

  /** Görüntü + çizim katmanını birleştirip PNG veya JPEG data URL döndürür (kaydet/kopyala için). quality 0–1, JPEG için (varsayılan jpegQuality). */
  function getMergedDataUrl(format, quality) {
    if (!previewImg.src || !previewImg.complete) return currentDataUrl;
    const w = previewImg.naturalWidth;
    const h = previewImg.naturalHeight;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(previewImg, 0, 0);
    if (drawCanvas && drawCanvas.width > 0 && drawCanvas.height > 0) {
      ctx.drawImage(drawCanvas, 0, 0, drawCanvas.width, drawCanvas.height, 0, 0, w, h);
    }
    if (format === "jpeg") return canvas.toDataURL("image/jpeg", quality != null ? quality : jpegQuality);
    return canvas.toDataURL("image/png");
  }

  /** Kırpma overlay'ini img ile aynı konum ve boyutta konumlandırır */
  function positionCropOverlay() {
    if (!previewImg.src) return;
    const rect = previewImg.getBoundingClientRect();
    const wrapRect = previewWrap.getBoundingClientRect();
    cropOverlay.style.left = (rect.left - wrapRect.left) + "px";
    cropOverlay.style.top = (rect.top - wrapRect.top) + "px";
    cropOverlay.style.width = rect.width + "px";
    cropOverlay.style.height = rect.height + "px";
  }

  function getOverlayCoords(clientX, clientY) {
    const rect = cropOverlay.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const xClamp = Math.max(0, Math.min(rect.width, x));
    const yClamp = Math.max(0, Math.min(rect.height, y));
    return { x: xClamp, y: yClamp };
  }

  function updateSelectionDisplay() {
    if (selection.w > 0 && selection.h > 0) {
      cropSelection.style.left = selection.x + "px";
      cropSelection.style.top = selection.y + "px";
      cropSelection.style.width = selection.w + "px";
      cropSelection.style.height = selection.h + "px";
      cropSelection.classList.remove("empty");
      cropHint.classList.add("hidden");
    } else {
      cropSelection.classList.add("empty");
      cropHint.classList.remove("hidden");
    }
    if (cropApplyBtn) cropApplyBtn.disabled = !(selection.w > 0 && selection.h > 0);
  }

  /** Seçilen dikdörtgeni img'den kırpar, currentDataUrl ve previewImg'i günceller, çizim state'ini sıfırlar */
  function cropImageToSelection() {
    if (selection.w <= 0 || selection.h <= 0) return;
    const img = previewImg;
    const scaleX = img.naturalWidth / cropOverlay.offsetWidth;
    const scaleY = img.naturalHeight / cropOverlay.offsetHeight;
    const sx = Math.round(selection.x * scaleX);
    const sy = Math.round(selection.y * scaleY);
    const sw = Math.round(selection.w * scaleX);
    const sh = Math.round(selection.h * scaleY);
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const croppedDataUrl = canvas.toDataURL("image/png");
    currentDataUrl = croppedDataUrl;
    baseImageNoWatermark = croppedDataUrl;
    imageHasWatermark = false;
    previewImg.src = croppedDataUrl;
    if (drawCtx) {
      drawCanvas.width = 0;
      drawCanvas.height = 0;
      if (window.PreviewDrawUndoRedo) window.PreviewDrawUndoRedo.reset();
      actionTimeline = [];
      currentTimelineIndex = -1;
      updateUnifiedUndoRedoButtons();
      positionDrawOverlay();
    }
    api.storage.local.set({ previewImage: croppedDataUrl, previewCropMode: false });
    exitCropMode();
  }

  function exitCropMode() {
    cropMode = false;
    cropOverlay.classList.add("hidden");
    cropActions.classList.add("hidden");
    mainActions.classList.remove("hidden");
    cropHint.classList.remove("hidden");
    selection = { x: 0, y: 0, w: 0, h: 0 };
    cropOverlay.removeEventListener("mousedown", onCropOverlayMouseDown);
    setButtonsEnabled(true);
  }

  function onCropOverlayMouseDown(e) {
    if (e.button !== 0) return;
    const { x, y } = getOverlayCoords(e.clientX, e.clientY);
    dragStart = { x, y };
    selection = { x, y, w: 0, h: 0 };
    updateSelectionDisplay();
    cropOverlay.addEventListener("mousemove", onCropOverlayMouseMove);
    cropOverlay.addEventListener("mouseup", onCropOverlayMouseUp);
    cropOverlay.addEventListener("mouseleave", onCropOverlayMouseUp);
  }

  function onCropOverlayMouseMove(e) {
    if (!dragStart) return;
    const { x, y } = getOverlayCoords(e.clientX, e.clientY);
    const x1 = Math.min(dragStart.x, x);
    const y1 = Math.min(dragStart.y, y);
    const x2 = Math.max(dragStart.x, x);
    const y2 = Math.max(dragStart.y, y);
    selection = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    updateSelectionDisplay();
  }

  function onCropOverlayMouseUp() {
    dragStart = null;
    cropOverlay.removeEventListener("mousemove", onCropOverlayMouseMove);
    cropOverlay.removeEventListener("mouseup", onCropOverlayMouseUp);
    cropOverlay.removeEventListener("mouseleave", onCropOverlayMouseUp);
  }

  /** Kırpma moduna geçer: çizim araçlarını kapatır, crop overlay ve aksiyonları gösterir */
  function enterCropMode() {
    cropMode = true;
    currentTool = null;
    if (drawOverlay) drawOverlay.classList.remove("active");
    document.querySelectorAll("[data-tool]").forEach(function (btn) { btn.classList.remove("active"); });
    mainActions.classList.add("hidden");
    cropActions.classList.remove("hidden");
    cropOverlay.classList.remove("hidden");
    setButtonsEnabled(false);
    cropApplyBtn.disabled = true;
    positionCropOverlay();
    cropOverlay.addEventListener("mousedown", onCropOverlayMouseDown);
  }

  cropApplyBtn.addEventListener("click", function () {
    if (cropMode) cropImageToSelection();
  });
  cropCancelBtn.addEventListener("click", function () {
    api.storage.local.set({ previewCropMode: false });
    exitCropMode();
  });

  cropSelection.classList.add("empty");

  function applyRoundedCorners(dataUrl) {
    return window.PreviewRoundedCorners ? window.PreviewRoundedCorners.applyRoundedCorners(dataUrl) : Promise.reject(new Error("PreviewRoundedCorners yok"));
  }

  // Önizlemede radius: sadece ayarlarda "Köşeleri yuvarla" seçiliyse ve bu görüntü
  // yakalanırken de seçiliydiyse (previewRoundedCorners) uygula. Checkbox işaretli değilse
  // önizlemede hiç radius kullanılmaz.
  api.storage.local.get(["previewImage", "previewCropMode", "previewRoundedCorners", STORAGE_KEYS.roundedCorners], function (data) {
    let dataUrl = data.previewImage || "";
    cropMode = !!data.previewCropMode;
    const settingEnabled = !!data[STORAGE_KEYS.roundedCorners];
    const wasCapturedWithRounding = !!data.previewRoundedCorners;
    const roundedCorners = settingEnabled && wasCapturedWithRounding;
    if (!dataUrl) {
      placeholder.textContent = t("placeholderError");
      setButtonsEnabled(false);
      return;
    }
    function showImage(url) {
      currentDataUrl = url;
      baseImageNoWatermark = url;
      imageHasWatermark = false;
      previewImg.src = url;
      previewImg.onload = function () {
        placeholder.style.display = "none";
        positionDrawOverlay();
        if (cropMode) {
          enterCropMode();
        } else {
          setButtonsEnabled(true);
        }
      };
      previewImg.onerror = function () {
        placeholder.textContent = t("placeholderError");
        setButtonsEnabled(false);
      };
    }
    if (roundedCorners) {
      applyRoundedCorners(dataUrl).then(function (roundedUrl) {
        api.storage.local.set({ previewImage: roundedUrl, previewRoundedCorners: false });
        showImage(roundedUrl);
      }).catch(function () {
        showImage(dataUrl);
      });
    } else {
      showImage(dataUrl);
    }
  });

  window.addEventListener("resize", function () {
    if (cropMode) positionCropOverlay();
    else positionDrawOverlay();
  });

  window.PreviewDraw = {
    setDrawTool: setDrawTool,
    getCurrentTool: function () { return currentTool; },
    undo: function () {
      if (currentTimelineIndex < 0) return;
      var entry = actionTimeline[currentTimelineIndex];
      if (entry.type === "watermark") {
        currentDataUrl = entry.imageBefore;
        previewImg.src = entry.imageBefore;
        imageHasWatermark = false;
        positionDrawOverlay();
        currentTimelineIndex--;
      } else if (entry.type === "draw" && window.PreviewDrawUndoRedo && drawCanvas && drawCtx) {
        window.PreviewDrawUndoRedo.restoreDrawState(drawCanvas, drawCtx, entry.drawIndex - 1);
        currentTimelineIndex--;
      }
      updateUnifiedUndoRedoButtons();
    },
    redo: function () {
      if (currentTimelineIndex >= actionTimeline.length - 1) return;
      currentTimelineIndex++;
      var entry = actionTimeline[currentTimelineIndex];
      if (entry.type === "draw" && window.PreviewDrawUndoRedo && drawCanvas && drawCtx) {
        window.PreviewDrawUndoRedo.restoreDrawState(drawCanvas, drawCtx, entry.drawIndex);
      } else if (entry.type === "watermark" && window.PreviewWatermark) {
        window.PreviewWatermark.applyWatermark(entry.imageBefore, entry.params.text, {
          size: entry.params.size,
          posX: entry.params.posX,
          posY: entry.params.posY,
          angle: entry.params.angle,
          opacity: entry.params.opacity,
          multiple: entry.params.multiple,
          previewOverlayWidth: entry.params.previewOverlayWidth,
          previewOverlayHeight: entry.params.previewOverlayHeight
        }).then(function (url) {
          currentDataUrl = url;
          previewImg.src = url;
          imageHasWatermark = true;
          positionDrawOverlay();
          updateUnifiedUndoRedoButtons();
        });
      }
      updateUnifiedUndoRedoButtons();
    },
    restoreDrawState: function (index) {
      if (window.PreviewDrawUndoRedo && drawCanvas && drawCtx) {
        window.PreviewDrawUndoRedo.restoreDrawState(drawCanvas, drawCtx, index);
      }
    },
    updateUndoRedoButtons: function () {
      updateUnifiedUndoRedoButtons();
    },
    setPencilSize: function (n) {
      if (window.PreviewDrawSize) window.PreviewDrawSize.setPencilSize(n);
    },
    getPencilSize: function () {
      return window.PreviewDrawSize ? window.PreviewDrawSize.getPencilSize() : 2;
    },
    setDrawColor: function (hex) {
      if (typeof hex === "string" && /^#[0-9A-Fa-f]{3,8}$/.test(hex)) drawColor = hex;
    },
    getDrawColor: function () {
      return drawColor;
    }
  };

  saveImageBtn.addEventListener("click", function () {
    if (!currentDataUrl) return;
    const formatRadio = document.querySelector('input[name="save-format"]:checked');
    const format = (formatRadio && formatRadio.value === "jpeg") ? "jpeg" : "png";
    const roundedCorners = previewRoundedCornersEl && previewRoundedCornersEl.checked;
    const watermarkOn = !imageHasWatermark && window.PreviewWatermark && window.PreviewWatermark.isEnabled() && window.PreviewWatermark.getText();
    let dataUrl = getMergedDataUrl(format);
    function doDownload(finalUrl) {
      if (!finalUrl || typeof finalUrl !== "string" || !finalUrl.startsWith("data:")) {
        console.error("Resim olarak kaydet: geçersiz data URL");
        return;
      }
      const ext = format === "jpeg" ? "jpg" : "png";
      const filename = suggestFilename() + "." + ext;
      try {
        const blob = dataUrlToBlob(finalUrl);
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 2000);
      } catch (err) {
        console.error("Resim olarak kaydet hatası:", err);
      }
    }
    function done(url) {
      if (format === "jpeg") {
        dataUrlToJpeg(url, jpegQuality).then(doDownload).catch(function () { doDownload(url); });
      } else {
        doDownload(url);
      }
    }
    if (watermarkOn) {
      var wmOpts = { size: window.PreviewWatermark.getSize(), posX: window.PreviewWatermark.getPosition().posX, posY: window.PreviewWatermark.getPosition().posY, angle: window.PreviewWatermark.getAngle(), opacity: window.PreviewWatermark.getOpacity(), multiple: window.PreviewWatermark.isMultipleMode() };
      var overlay = document.getElementById("watermark-preview-overlay");
      if (overlay) { var r = overlay.getBoundingClientRect(); wmOpts.previewOverlayWidth = r.width; wmOpts.previewOverlayHeight = r.height; }
      window.PreviewWatermark.applyWatermark(dataUrl, window.PreviewWatermark.getText(), wmOpts).then(function (url) {
        if (roundedCorners) applyRoundedCorners(url).then(done).catch(function () { done(url); });
        else done(url);
      }).catch(function () {
        if (roundedCorners) applyRoundedCorners(dataUrl).then(done).catch(function () { done(dataUrl); });
        else done(dataUrl);
      });
    } else if (roundedCorners) {
      applyRoundedCorners(dataUrl).then(done).catch(function () { done(dataUrl); });
    } else {
      done(dataUrl);
    }
  });

  copyBtn.addEventListener("click", function () {
    if (!currentDataUrl) return;
    const roundedCorners = previewRoundedCornersEl && previewRoundedCornersEl.checked;
    const watermarkOn = !imageHasWatermark && window.PreviewWatermark && window.PreviewWatermark.isEnabled() && window.PreviewWatermark.getText();
    let dataUrl = getMergedDataUrl();
    function doCopy(finalUrl) {
      fetch(finalUrl)
      .then(function (r) { return r.blob(); })
      .then(function (blob) {
        return navigator.clipboard.write([
          new ClipboardItem({ [blob.type]: blob })
        ]);
      })
      .then(function () {
        copyBtnText.textContent = t("copyDone");
        setTimeout(function () {
          copyBtnText.textContent = t("copyToClipboard");
        }, 2000);
      })
      .catch(function () {
        copyBtnText.textContent = t("copyFail");
        setTimeout(function () {
          copyBtnText.textContent = t("copyToClipboard");
        }, 2000);
      });
    }
    if (watermarkOn) {
      var wmOptsCopy = { size: window.PreviewWatermark.getSize(), posX: window.PreviewWatermark.getPosition().posX, posY: window.PreviewWatermark.getPosition().posY, angle: window.PreviewWatermark.getAngle(), opacity: window.PreviewWatermark.getOpacity(), multiple: window.PreviewWatermark.isMultipleMode() };
      var overlayCopy = document.getElementById("watermark-preview-overlay");
      if (overlayCopy) { var rCopy = overlayCopy.getBoundingClientRect(); wmOptsCopy.previewOverlayWidth = rCopy.width; wmOptsCopy.previewOverlayHeight = rCopy.height; }
      window.PreviewWatermark.applyWatermark(dataUrl, window.PreviewWatermark.getText(), wmOptsCopy).then(function (url) {
        if (roundedCorners) applyRoundedCorners(url).then(doCopy).catch(function () { doCopy(url); });
        else doCopy(url);
      }).catch(function () {
        if (roundedCorners) applyRoundedCorners(dataUrl).then(doCopy).catch(function () { doCopy(dataUrl); });
        else doCopy(dataUrl);
      });
    } else if (roundedCorners) {
      applyRoundedCorners(dataUrl).then(doCopy).catch(function () { doCopy(dataUrl); });
    } else {
      doCopy(dataUrl);
    }
  });

  var watermarkSaveBtn = document.getElementById("watermark-save-btn");
  var watermarkClearBtn = document.getElementById("watermark-clear-btn");
  if (watermarkSaveBtn) {
    watermarkSaveBtn.addEventListener("click", function () {
      var wm = window.PreviewWatermark;
      var text = wm && wm.getText();
      if (!text || !baseImageNoWatermark) return;
      var opts = wm ? { size: wm.getSize(), posX: wm.getPosition().posX, posY: wm.getPosition().posY, angle: wm.getAngle(), opacity: wm.getOpacity(), multiple: wm.isMultipleMode() } : {};
      var overlay = document.getElementById("watermark-preview-overlay");
      if (overlay) { var r = overlay.getBoundingClientRect(); opts.previewOverlayWidth = r.width; opts.previewOverlayHeight = r.height; }
      pushToTimeline({ type: "watermark", imageBefore: baseImageNoWatermark, params: { text: text, size: opts.size, posX: opts.posX, posY: opts.posY, angle: opts.angle, opacity: opts.opacity, multiple: opts.multiple, previewOverlayWidth: opts.previewOverlayWidth, previewOverlayHeight: opts.previewOverlayHeight } });
      (wm ? wm.applyWatermark(baseImageNoWatermark, text, opts) : Promise.resolve(baseImageNoWatermark)).then(function (watermarkedUrl) {
        currentDataUrl = watermarkedUrl;
        previewImg.src = watermarkedUrl;
        imageHasWatermark = true;
        if (wm && wm.closePanel) wm.closePanel();
        positionDrawOverlay();
        updateUnifiedUndoRedoButtons();
      }).catch(function () {});
    });
  }
  if (watermarkClearBtn) {
    watermarkClearBtn.addEventListener("click", function () {
      if (baseImageNoWatermark) {
        currentDataUrl = baseImageNoWatermark;
        previewImg.src = baseImageNoWatermark;
        imageHasWatermark = false;
        positionDrawOverlay();
      }
      if (window.PreviewWatermark && window.PreviewWatermark.clearUI) window.PreviewWatermark.clearUI();
    });
  }

  printBtn.addEventListener("click", function () {
    if (!currentDataUrl) return;
    window.print();
  });

  /* Resim üzerinde sağ tık: özel bağlam menüsü (extension sayfalarında varsayılan menü açılmayabiliyor) */
  const contextMenuEl = document.getElementById("preview-context-menu");
  if (contextMenuEl) {
    function showContextMenu(x, y) {
      contextMenuEl.classList.remove("hidden");
      const rect = contextMenuEl.getBoundingClientRect();
      const pad = 8;
      let left = x;
      let top = y;
      if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
      if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      contextMenuEl.style.left = left + "px";
      contextMenuEl.style.top = top + "px";
    }
    function hideContextMenu() {
      contextMenuEl.classList.add("hidden");
      document.removeEventListener("click", hideContextMenu);
      document.removeEventListener("contextmenu", hideContextMenu);
    }
    previewWrap.addEventListener("contextmenu", function (e) {
      if (!previewImg.src || !previewImg.complete) return;
      e.preventDefault();
      e.stopPropagation();
      showContextMenu(e.clientX, e.clientY);
      setTimeout(function () {
        document.addEventListener("click", hideContextMenu);
        document.addEventListener("contextmenu", hideContextMenu);
      }, 0);
    });
    contextMenuEl.querySelectorAll(".preview-context-item").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        hideContextMenu();
        const action = btn.getAttribute("data-action");
        if (action === "save" && saveImageBtn) saveImageBtn.click();
        if (action === "copy" && copyBtn) copyBtn.click();
        if (action === "print" && printBtn) printBtn.click();
      });
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && currentTool) setDrawTool(currentTool);
  });

  updateUnifiedUndoRedoButtons();
})();
