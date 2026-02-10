/**
 * fullpage.js – Tam sayfa ekran görüntüsü için content script.
 *
 * Background tam sayfa yakalarken bu script enjekte edilir. Sayfa parça parça kaydırılıp
 * her viewport captureVisibleTab ile alınır; parçalar burada (Firefox) veya offscreen (Chrome) toplanır.
 *
 * DESTEKLENEN MESAJLAR (runtime.onMessage):
 * - getDimensions: Scrollbar gizlenir; scrollHeight, innerHeight, innerWidth döner. Parça sayısı hesaplanır.
 * - scroll { y }: window.scrollTo(0, y) ile sayfa kaydırılır; 150ms sonra sendResponse.
 * - beforeCapture { isFirst }: İlk parçada fixed/sticky öğeler gösterilir (kullanıcı görsün), sonrakilerde gizlenir (tekrarlanmasın).
 * - restoreScrollbar: Fixed/sticky işaretleri ve scrollbar stilini kaldırır.
 * - addPart { dataUrl }: (Firefox) Yeni parça dataUrl'i fullPageParts dizisine eklenir; Chrome'da offscreen'e gider.
 * - stitch { width, partHeight, totalHeight, format, quality, roundedCorners }: Parçaları tek canvas'ta birleştirir, dataUrl döner.
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const STYLE_ID = "b-capture-hide-scrollbar";
  const FIXED_STYLE_ID = "b-capture-hide-fixed";
  /** Firefox'ta tam sayfa parçaları burada toplanır; Chrome'da offscreen document kullanılır. */
  let fullPageParts = [];

  /** Sayfada kaydırma çubuğunu gizleyen bir <style> ekler (tekrarlanmaması için id ile kontrol). */
  function hideScrollbar() {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent =
      "html,body{scrollbar-width:none;-ms-overflow-style:none;}" +
      "html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0;}";
    (document.head || document.documentElement).appendChild(el);
  }

  /** Eklenen scrollbar gizleme stilini kaldırır. */
  function showScrollbar() {
    const el = document.getElementById(STYLE_ID);
    if (el) el.remove();
  }

  /** position:fixed ve position:sticky tüm öğeleri TreeWalker ile bulur, data-b-capture-fixed-hidden ile işaretleyip CSS ile visibility:hidden yapar; böylece parçalarda tekrar eden header/footer görünmez. */
  function hideFixedSticky() {
    if (document.getElementById(FIXED_STYLE_ID)) return;
    const root = document.body || document.documentElement;
    if (!root) return;
    const style = document.createElement("style");
    style.id = FIXED_STYLE_ID;
    style.textContent = "[data-b-capture-fixed-hidden]{visibility:hidden !important;}";
    (document.head || document.documentElement).appendChild(style);
    try {
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT,
        null,
        false
      );
      const list = [];
      while (walker.nextNode()) {
        const el = walker.currentNode;
        if (el.id === FIXED_STYLE_ID || el.id === STYLE_ID) continue;
        const pos = window.getComputedStyle(el).position;
        if (pos === "fixed" || pos === "sticky") list.push(el);
      }
      list.forEach(function (el) {
        el.setAttribute("data-b-capture-fixed-hidden", "");
      });
    } catch (e) {}
  }

  /** data-b-capture-fixed-hidden attribute'unu ve FIXED_STYLE_ID stilini kaldırarak fixed/sticky öğeleri tekrar görünür yapar. */
  function showFixedSticky() {
    document.querySelectorAll("[data-b-capture-fixed-hidden]").forEach(function (el) {
      el.removeAttribute("data-b-capture-fixed-hidden");
    });
    const el = document.getElementById(FIXED_STYLE_ID);
    if (el) el.remove();
  }

  api.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
    if (message.action === "addPart" && message.dataUrl) {
      fullPageParts.push(message.dataUrl);
      sendResponse({ ok: true });
      return false;
    }
    if (message.action === "stitch") {
      const { width, partHeight, totalHeight, format, quality, roundedCorners } = message;
      const ROUND_RADIUS = 12;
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
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = totalHeight;
      const ctx = canvas.getContext("2d");
      let drawn = 0;
      function drawNext() {
        if (drawn >= fullPageParts.length) {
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
          fullPageParts = [];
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
          fullPageParts = [];
          sendResponse({ error: "Parça çizilemedi" });
        };
        img.src = fullPageParts[drawn];
      }
      drawNext();
      return true;
    }
    if (message.action === "getDimensions") {
      hideScrollbar();
      const scrollHeight = Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight
      );
      const innerHeight = window.innerHeight;
      const innerWidth = window.innerWidth;
      sendResponse({ scrollHeight, innerHeight, innerWidth });
      return false;
    }
    if (message.action === "beforeCapture") {
      if (message.isFirst) {
        showFixedSticky();
      } else {
        hideFixedSticky();
      }
      sendResponse({ ok: true });
      return false;
    }
    if (message.action === "restoreScrollbar") {
      showFixedSticky();
      showScrollbar();
      sendResponse({ ok: true });
      return false;
    }
    if (message.action === "scroll") {
      window.scrollTo(0, message.y);
      requestAnimationFrame(function () {
        setTimeout(function () {
          sendResponse({ ok: true });
        }, 150);
      });
      return true;
    }
    return false;
  });
})();
