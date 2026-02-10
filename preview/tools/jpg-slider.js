/**
 * jpg-slider.js – Kaydetme formatı "JPEG" seçildiğinde görünen kalite slider'ı.
 *
 * save-format-jpeg seçiliyse save-format-jpeg-quality-wrap gösterilir; slider değişince window.setPreviewJpegQuality(0–1) ve storage bCaptureQuality (1–100) güncellenir.
 * preview.js getPreviewJpegQuality/setPreviewJpegQuality ile senkron; refreshJpegQualitySlider ve toggleJpegQualityVisibility global olarak sunulur (storage/format değişince UI güncellemesi).
 */
(function () {
  "use strict";
  const api = typeof browser !== "undefined" ? browser : chrome;
  const STORAGE_KEY_QUALITY = "bCaptureQuality";

  function getWrap() {
    return document.getElementById("save-format-jpeg-quality-wrap");
  }
  function getJpegRadio() {
    return document.getElementById("save-format-jpeg");
  }
  function getPngRadio() {
    return document.getElementById("save-format-png");
  }
  function getSlider() {
    return document.getElementById("save-format-jpeg-quality");
  }
  function getValueEl() {
    return document.getElementById("save-format-jpeg-quality-value");
  }

  /** JPG seçiliyse kalite satırını gösterir, değilse gizler */
  function toggleJpegQualityVisibility() {
    var wrap = getWrap();
    var jpegRadio = getJpegRadio();
    var isJpeg = jpegRadio && jpegRadio.checked;
    if (wrap) {
      if (isJpeg) {
        wrap.classList.remove("jpeg-quality-hidden");
        wrap.setAttribute("aria-hidden", "false");
      } else {
        wrap.classList.add("jpeg-quality-hidden");
        wrap.setAttribute("aria-hidden", "true");
      }
    }
  }

  /** Slider ve değer metnini preview.js'teki jpegQuality (0–1) ile günceller */
  function updateJpegQualityUI() {
    var getQuality = window.getPreviewJpegQuality;
    if (typeof getQuality !== "function") return;
    var q = getQuality();
    var v = Math.round(Math.min(100, Math.max(0, (q || 0.92) * 100)));
    var slider = getSlider();
    var valueEl = getValueEl();
    if (slider) slider.value = v;
    if (valueEl) valueEl.textContent = v;
  }

  function init() {
    var saveFormatPng = getPngRadio();
    var saveFormatJpeg = getJpegRadio();
    var slider = getSlider();
    var valueEl = getValueEl();

    if (saveFormatPng && saveFormatJpeg) {
      saveFormatPng.addEventListener("change", toggleJpegQualityVisibility);
      saveFormatJpeg.addEventListener("change", toggleJpegQualityVisibility);
    }
    if (slider && valueEl) {
      slider.addEventListener("input", function () {
        var v = Math.min(100, Math.max(1, parseInt(slider.value, 10) || 92));
        var setQuality = window.setPreviewJpegQuality;
        if (typeof setQuality === "function") setQuality(v / 100);
        valueEl.textContent = v;
        api.storage.local.set({ [STORAGE_KEY_QUALITY]: v });
      });
    }

    updateJpegQualityUI();
    toggleJpegQualityVisibility();
  }

  window.refreshJpegQualitySlider = updateJpegQualityUI;
  window.toggleJpegQualityVisibility = toggleJpegQualityVisibility;
  init();
})();
