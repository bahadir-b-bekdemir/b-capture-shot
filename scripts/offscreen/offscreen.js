/**
 * offscreen.js – Chrome Manifest V3 Offscreen Document script'i.
 *
 * Service Worker'da DOM ve canvas olmadığı için ağır görüntü işlemleri bu sayfada yapılır.
 * Background ensureOffscreenDocument() ile bu sayfayı açar; sayfa yüklenince "offscreenReady" mesajı gönderir.
 *
 * DESTEKLENEN MESAJ TÜRLERİ (runtime.onMessage):
 * - addPart { dataUrl }: Tam sayfa parçası eklenir (parts dizisine push).
 * - stitch { width, partHeight, totalHeight, format, quality, roundedCorners }: Tüm parçaları tek
 *   canvas'ta üst üste çizer, isteğe göre köşe yuvarlama uygular, dataUrl döner; parts temizlenir.
 * - crop { dataUrl, x, y, width, height, viewportWidth, viewportHeight, roundedCorners }: Viewport
 *   görüntüsünden seçili dikdörtgeni kırpar, dataUrl döner.
 * - applyRoundedCorners { dataUrl }: Görüntüye yuvarlak köşe clip uygulayıp yeni dataUrl döner.
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;
  /** Tam sayfa yakalamada toplanan parça data URL'leri (addPart ile doldurulur, stitch'te tüketilir). */
  const parts = [];
  const ROUND_RADIUS = 12;

  /** Canvas 2D context'e yuvarlatılmış dikdörtgen clip path uygular; sonra drawImage/toDataURL bu alanı kullanır. */
  function applyRoundRectClip(ctx, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(w, 0, w, h, r);
    ctx.arcTo(w, h, 0, h, r);
    ctx.arcTo(0, h, 0, 0, r);
    ctx.arcTo(0, 0, w, 0, r);
    ctx.closePath();
    ctx.clip();
  }

  /** dataUrl'i Image'a yükleyip canvas'ta clip + drawImage ile köşe yuvarlama uygular, PNG dataUrl döner. */
  function applyRoundedCornersToDataUrl(dataUrl) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const w = img.width;
        const h = img.height;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        applyRoundRectClip(ctx, w, h, ROUND_RADIUS);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = function () { reject(new Error("Görüntü yüklenemedi")); };
      img.src = dataUrl;
    });
  }

  /** Viewport boyutundaki görüntüyü (dataUrl) piksel dikdörtgeni (x,y,w,h) ile kırpar; viewportW/H ile ölçek hesaplanır. İsteğe göre çıktıya rounded corners uygulanır. */
  function cropImageToRect(dataUrl, x, y, w, h, viewportW, viewportH, roundedCorners) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const scaleX = img.width / viewportW;
        const scaleY = img.height / viewportH;
        const sx = Math.max(0, Math.round(x * scaleX));
        const sy = Math.max(0, Math.round(y * scaleY));
        const sw = Math.min(img.width - sx, Math.round(w * scaleX));
        const sh = Math.min(img.height - sy, Math.round(h * scaleY));
        if (sw <= 0 || sh <= 0) {
          reject(new Error("Geçersiz seçim alanı"));
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext("2d");
        if (roundedCorners) {
          applyRoundRectClip(ctx, sw, sh, ROUND_RADIUS);
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = function () { reject(new Error("Görüntü yüklenemedi")); };
      img.src = dataUrl;
    });
  }

  api.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg.type === "addPart") {
      parts.push(msg.dataUrl);
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === "applyRoundedCorners") {
      applyRoundedCornersToDataUrl(msg.dataUrl).then(function (dataUrl) {
        sendResponse({ dataUrl: dataUrl });
      }).catch(function (err) {
        sendResponse({ error: err && err.message ? err.message : "Köşe yuvarlama hatası" });
      });
      return true;
    }
    if (msg.type === "crop") {
      cropImageToRect(
        msg.dataUrl,
        msg.x, msg.y, msg.width, msg.height,
        msg.viewportWidth, msg.viewportHeight,
        !!msg.roundedCorners
      ).then(function (dataUrl) {
        sendResponse({ dataUrl: dataUrl });
      }).catch(function (err) {
        sendResponse({ error: err && err.message ? err.message : "Kırpma hatası" });
      });
      return true;
    }
    if (msg.type === "stitch") {
      const { width, partHeight, totalHeight, format, quality, roundedCorners } = msg;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = totalHeight;
      const ctx = canvas.getContext("2d");
      let drawn = 0;

      function drawNext() {
        if (drawn >= parts.length) {
          let dataUrl;
          if (roundedCorners) {
            const c2 = document.createElement("canvas");
            c2.width = width;
            c2.height = totalHeight;
            const ctx2 = c2.getContext("2d");
            applyRoundRectClip(ctx2, width, totalHeight, ROUND_RADIUS);
            ctx2.drawImage(canvas, 0, 0);
            const mime = format === "jpeg" ? "image/jpeg" : "image/png";
            const opts = format === "jpeg" ? Math.min(1, (quality || 92) / 100) : undefined;
            dataUrl = c2.toDataURL(mime, opts);
          } else {
            const mime = format === "jpeg" ? "image/jpeg" : "image/png";
            const opts = format === "jpeg" ? Math.min(1, (quality || 92) / 100) : undefined;
            dataUrl = canvas.toDataURL(mime, opts);
          }
          parts.length = 0;
          sendResponse({ dataUrl: dataUrl });
          return;
        }
        const img = new Image();
        img.onload = function () {
          ctx.drawImage(img, 0, drawn * partHeight, width, partHeight);
          drawn++;
          drawNext();
        };
        img.onerror = function () {
          parts.length = 0;
          sendResponse({ error: "Parça çizilemedi" });
        };
        img.src = parts[drawn];
      }

      drawNext();
      return true; /* async sendResponse */
    }
    return false;
  });

  /** Sayfa yüklendiğinde background'a hazır olduğumuzu bildirir; ensureOffscreenDocument bu mesajı bekler, böylece "Receiving end does not exist" hatası önlenir. */
  api.runtime.sendMessage({ type: "offscreenReady" }).catch(function () {});
})();
