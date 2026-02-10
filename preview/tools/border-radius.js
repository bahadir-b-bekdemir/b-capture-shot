/**
 * border-radius.js – Önizleme sayfasında köşe yuvarlama (rounded corners) mantığı.
 *
 * window.PreviewRoundedCorners: applyRoundedCorners(dataUrl, radius), applyRoundedCornersVisual(wrapEl, checked), DEFAULT_RADIUS.
 * applyRoundedCorners: Görüntüyü canvas'ta clip path (yuvarlak dikdörtgen) ile kesip PNG dataUrl döner.
 * applyRoundedCornersVisual: .preview-wrap'e "rounded-corners" CSS sınıfı ekleyerek görsel önizlemede köşeleri yuvarlatır.
 */
(function () {
  "use strict";

  const DEFAULT_RADIUS = 12;

  /**
   * dataUrl görüntüsünü canvas'a çizip yuvarlak köşe clip uygulayarak yeni PNG dataUrl döndürür.
   * @param {string} dataUrl - data:image/... URL
   * @param {number} [radius] - Köşe yarıçapı (px); varsayılan DEFAULT_RADIUS
   * @returns {Promise<string>}
   */
  function applyRoundedCorners(dataUrl, radius) {
    const rpx = radius != null ? radius : DEFAULT_RADIUS;
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const w = img.width;
        const h = img.height;
        const r = Math.min(rpx, w / 2, h / 2);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.arcTo(w, 0, w, h, r);
        ctx.arcTo(w, h, 0, h, r);
        ctx.arcTo(0, h, 0, 0, r);
        ctx.arcTo(0, 0, w, 0, r);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = function () { reject(new Error("Görüntü yüklenemedi")); };
      img.src = dataUrl;
    });
  }

  /**
   * "Köşeleri yuvarla" seçiliyse önizleme kutusuna border-radius sınıfı ekler.
   * @param {HTMLElement|null} wrapEl - .preview-wrap elementi
   * @param {boolean} checked - Checkbox değeri
   */
  function applyRoundedCornersVisual(wrapEl, checked) {
    if (wrapEl) wrapEl.classList.toggle("rounded-corners", !!checked);
  }

  window.PreviewRoundedCorners = {
    applyRoundedCorners: applyRoundedCorners,
    applyRoundedCornersVisual: applyRoundedCornersVisual,
    DEFAULT_RADIUS: DEFAULT_RADIUS
  };
})();
