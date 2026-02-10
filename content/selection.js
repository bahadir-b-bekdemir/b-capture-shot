/**
 * selection.js – Seçili alan ekran görüntüsü content script'i.
 *
 * "startSelection" mesajı gelince sayfa üzerine tam ekran overlay açılır. Kullanıcı:
 * - Sürükleyerek dikdörtgen seçer; köşe tutmaçları (nw, n, ne, e, se, s, sw, w) ile yeniden boyutlandırır veya taşır.
 * - "Görüntü Al" → selectionDone (bounds, viewportWidth, viewportHeight, copyToClipboard: false) background'a gider; background captureVisibleTab + crop yapıp önizleme açar.
 * - "Kopyala" → aynı şekilde selectionDone (copyToClipboard: true); background kırpıp copyImageToClipboard mesajı ile bu script panoya yazar.
 * Ayrıca cropImage mesajı: Firefox'ta viewport görüntüsü kırpma burada yapılır (Chrome'da offscreen'de).
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;

  /** Overlay ve buton metinleri; startSelection mesajındaki msg.strings ile dil override edilebilir. */
  const strings = {
    hint: "Sürükleyerek alan seçin • İptal: Esc",
    btnCapture: "Görüntü Al",
    btnCopy: "Kopyala",
    btnCancel: "İptal"
  };

  function t(key) {
    return strings[key] !== undefined ? strings[key] : key;
  }

  let overlay = null;
  let selectionRect = { x: 0, y: 0, w: 0, h: 0 };
  let dragStart = null;
  let activeHandle = null;
  let resizeStart = null;
  let moveStart = null;
  const MIN_SIZE = 24;        // Seçim dikdörtgeni minimum genişlik/yükseklik (px)
  const ACTION_BAR_H = 44;    // Görüntü Al / Kopyala / İptal butonlarının bulunduğu çubuğun yüksekliği

  function getCoords(e) {
    return { x: e.clientX, y: e.clientY };
  }

  /** Yeniden boyutlandırma tutamacı (nw, n, ne, e, se, s, sw, w) oluşturur */
  function createHandle(id, cursor) {
    const h = document.createElement("div");
    h.className = "b-capture-handle";
    h.dataset.handle = id;
    h.style.cssText = [
      "position:absolute",
      "width:10px",
      "height:10px",
      "background:#fff",
      "border:1px solid rgba(0,0,0,0.3)",
      "border-radius:1px",
      "cursor:" + cursor,
      "pointer-events:auto",
      "box-sizing:border-box"
    ].join(";");
    return h;
  }

  /** Seçim overlay'ini oluşturur (backdrop, kutu, tutamaçlar, Görüntü Al/Kopyala/İptal) */
  function showOverlay() {
    if (overlay) return;
    const wrap = document.createElement("div");
    wrap.id = "b-capture-selection-overlay";
    wrap.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:2147483647",
      "cursor:crosshair",
      "user-select:none",
      "-webkit-user-select:none",
      "pointer-events:auto"
    ].join(";");

    const backdrop = document.createElement("div");
    backdrop.id = "b-capture-backdrop";
    backdrop.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.4);pointer-events:auto";
    wrap.appendChild(backdrop);

    const hint = document.createElement("div");
    hint.style.cssText = [
      "position:fixed",
      "bottom:24px",
      "left:50%",
      "transform:translateX(-50%)",
      "padding:10px 18px",
      "font-family:system-ui,sans-serif",
      "font-size:14px",
      "color:#fff",
      "background:rgba(0,0,0,0.75)",
      "border-radius:8px",
      "pointer-events:none",
      "box-shadow:0 4px 12px rgba(0,0,0,0.3)"
    ].join(";");
    hint.id = "b-capture-hint";
    hint.textContent = t("hint");

    const box = document.createElement("div");
    box.id = "b-capture-selection-box";
    box.style.cssText = [
      "position:fixed",
      "border:2px dashed #fff",
      "background:transparent",
      "pointer-events:none",
      "box-sizing:border-box",
      "display:none",
      "box-shadow:0 0 0 9999px rgba(0,0,0,0.35)"
    ].join(";");

    const controls = document.createElement("div");
    controls.id = "b-capture-selection-controls";
    controls.style.cssText = "position:fixed;display:none;pointer-events:none;box-sizing:border-box";
    const moveArea = document.createElement("div");
    moveArea.id = "b-capture-move-area";
    moveArea.style.cssText = "position:absolute;inset:0;cursor:move;pointer-events:auto;z-index:0";
    const dimLabel = document.createElement("div");
    dimLabel.id = "b-capture-dimension";
    dimLabel.style.cssText = "position:absolute;left:50%;bottom:6px;transform:translateX(-50%);padding:6px 12px;background:rgba(0,0,0,0.7);color:#fff;font:13px/1.2 system-ui,sans-serif;border-radius:6px;pointer-events:none;white-space:nowrap;z-index:2";
    dimLabel.textContent = "0×0";
    controls.appendChild(moveArea);
    controls.appendChild(dimLabel);

    const handlePositions = [
      { id: "nw", cursor: "nwse-resize", left: "0", top: "0", transform: "translate(-50%,-50%)" },
      { id: "n", cursor: "ns-resize", left: "50%", top: "0", transform: "translate(-50%,-50%)" },
      { id: "ne", cursor: "nesw-resize", left: "100%", top: "0", transform: "translate(-50%,-50%)" },
      { id: "e", cursor: "ew-resize", left: "100%", top: "50%", transform: "translate(-50%,-50%)" },
      { id: "se", cursor: "nwse-resize", left: "100%", top: "100%", transform: "translate(-50%,-50%)" },
      { id: "s", cursor: "ns-resize", left: "50%", top: "100%", transform: "translate(-50%,-50%)" },
      { id: "sw", cursor: "nesw-resize", left: "0", top: "100%", transform: "translate(-50%,-50%)" },
      { id: "w", cursor: "ew-resize", left: "0", top: "50%", transform: "translate(-50%,-50%)" }
    ];
    handlePositions.forEach(function (p) {
      const h = createHandle(p.id, p.cursor);
      h.style.left = p.left;
      h.style.top = p.top;
      h.style.transform = p.transform;
      h.style.zIndex = "3";
      controls.appendChild(h);
    });

    const actionBar = document.createElement("div");
    actionBar.id = "b-capture-action-bar";
    actionBar.style.cssText = [
      "position:fixed",
      "display:none",
      "flex-direction:row",
      "align-items:center",
      "gap:8px",
      "padding:6px 10px",
      "background:rgba(0,0,0,0.75)",
      "border-radius:8px",
      "box-shadow:0 2px 12px rgba(0,0,0,0.4)",
      "pointer-events:auto"
    ].join(";");
    var iconBase = api.runtime.getURL("images/icons/");
    function makeActionBtn(text, iconName, bgColor) {
      var btn = document.createElement("button");
      btn.style.cssText = "padding:8px 16px;cursor:pointer;background:" + (bgColor || "#475569") + ";color:#fff;border:none;border-radius:6px;font-size:13px;font-weight:500;display:inline-flex;align-items:center;gap:6px";
      var img = document.createElement("img");
      img.src = iconBase + (iconName || "copy.svg");
      img.alt = "";
      img.style.cssText = "width:14px;height:14px;flex-shrink:0";
      btn.appendChild(img);
      btn.appendChild(document.createTextNode(text));
      return btn;
    }
    const btnCapture = makeActionBtn(t("btnCapture"), "tam-sayfa.svg", "#22c55e");
    btnCapture.id = "b-capture-btn-capture";
    const btnCopy = makeActionBtn(t("btnCopy"), "copy.svg");
    btnCopy.id = "b-capture-btn-copy";
    const btnCancel = makeActionBtn(t("btnCancel"), "silgi.svg", "#64748b");
    btnCancel.id = "b-capture-btn-cancel";
    actionBar.appendChild(btnCapture);
    actionBar.appendChild(btnCopy);
    actionBar.appendChild(btnCancel);

    wrap.appendChild(hint);
    wrap.appendChild(box);
    wrap.appendChild(controls);
    wrap.appendChild(actionBar);
    document.body.appendChild(wrap);
    overlay = wrap;

    function updateDimensionLabel() {
      dimLabel.textContent = Math.round(selectionRect.w) + " × " + Math.round(selectionRect.h);
    }

    function updateBox() {
      if (selectionRect.w > 0 && selectionRect.h > 0) {
        backdrop.style.display = "none";
        box.style.left = selectionRect.x + "px";
        box.style.top = selectionRect.y + "px";
        box.style.width = selectionRect.w + "px";
        box.style.height = selectionRect.h + "px";
        box.style.display = "block";
        box.style.boxShadow = "0 0 0 9999px rgba(0,0,0,0.35)";

        controls.style.display = "block";
        controls.style.left = selectionRect.x + "px";
        controls.style.top = selectionRect.y + "px";
        controls.style.width = selectionRect.w + "px";
        controls.style.height = selectionRect.h + "px";
        controls.style.pointerEvents = "auto";
        updateDimensionLabel();

        actionBar.style.display = "flex";
        var barW = 220;
        var barLeft = selectionRect.x + selectionRect.w / 2 - barW / 2;
        if (barLeft < 8) barLeft = 8;
        if (barLeft + barW > window.innerWidth - 8) barLeft = window.innerWidth - barW - 8;
        var barTop = selectionRect.y + selectionRect.h + 8;
        if (barTop + ACTION_BAR_H > window.innerHeight - 8) barTop = selectionRect.y - ACTION_BAR_H - 8;
        if (barTop < 8) barTop = 8;
        actionBar.style.left = barLeft + "px";
        actionBar.style.top = barTop + "px";
      } else {
        backdrop.style.display = "block";
        box.style.display = "none";
        controls.style.display = "none";
        actionBar.style.display = "none";
      }
    }

    function clampRect(r) {
      if (r.w < MIN_SIZE) r.w = MIN_SIZE;
      if (r.h < MIN_SIZE) r.h = MIN_SIZE;
      if (r.x + r.w > window.innerWidth) r.w = window.innerWidth - r.x;
      if (r.y + r.h > window.innerHeight) r.h = window.innerHeight - r.y;
      if (r.x < 0) { r.w += r.x; r.x = 0; }
      if (r.y < 0) { r.h += r.y; r.y = 0; }
      if (r.w < MIN_SIZE) r.w = MIN_SIZE;
      if (r.h < MIN_SIZE) r.h = MIN_SIZE;
    }

    function hideUIForCapture() {
      box.style.border = "none";
      box.style.boxShadow = "none";
      controls.style.display = "none";
      actionBar.style.display = "none";
    }

    /** Seçimi background'a gönderir (optCopy true ise panoya kopyala isteği) */
    function sendCapture(optCopy) {
      hideUIForCapture();
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          api.runtime.sendMessage({
            action: "selectionDone",
            bounds: {
              x: selectionRect.x,
              y: selectionRect.y,
              width: selectionRect.w,
              height: selectionRect.h
            },
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            copyToClipboard: !!optCopy
          });
        });
      });
    }

    function onMouseDown(e) {
      if (e.button !== 0) return;
      if (e.target.closest("#b-capture-action-bar")) return;
      if (e.target.closest(".b-capture-handle")) {
        activeHandle = e.target.dataset.handle;
        resizeStart = { x: selectionRect.x, y: selectionRect.y, w: selectionRect.w, h: selectionRect.h, mouse: getCoords(e) };
        wrap.addEventListener("mousemove", onResizeMove);
        wrap.addEventListener("mouseup", onResizeUp);
        return;
      }
      if (selectionRect.w > 0 && e.target.id === "b-capture-move-area") {
        moveStart = { x: selectionRect.x, y: selectionRect.y, mouse: getCoords(e) };
        wrap.addEventListener("mousemove", onMoveMove);
        wrap.addEventListener("mouseup", onMoveUp);
        return;
      }
      dragStart = getCoords(e);
      selectionRect = { x: dragStart.x, y: dragStart.y, w: 0, h: 0 };
      updateBox();
      wrap.addEventListener("mousemove", onMouseMove);
      wrap.addEventListener("mouseup", onMouseUp);
    }

    function onMoveMove(e) {
      if (!moveStart) return;
      var cur = getCoords(e);
      var dx = cur.x - moveStart.mouse.x;
      var dy = cur.y - moveStart.mouse.y;
      selectionRect.x = Math.max(0, Math.min(window.innerWidth - selectionRect.w, moveStart.x + dx));
      selectionRect.y = Math.max(0, Math.min(window.innerHeight - selectionRect.h, moveStart.y + dy));
      updateBox();
    }

    function onMoveUp() {
      moveStart = null;
      wrap.removeEventListener("mousemove", onMoveMove);
      wrap.removeEventListener("mouseup", onMoveUp);
    }

    function onResizeMove(e) {
      if (!activeHandle || !resizeStart) return;
      const cur = getCoords(e);
      const dx = cur.x - resizeStart.mouse.x;
      const dy = cur.y - resizeStart.mouse.y;
      let r = { x: selectionRect.x, y: selectionRect.y, w: selectionRect.w, h: selectionRect.h };
      const h = activeHandle;
      if (h.indexOf("e") !== -1) r.w = resizeStart.w + dx;
      if (h.indexOf("w") !== -1) { r.x = resizeStart.x + dx; r.w = resizeStart.w - dx; }
      if (h.indexOf("s") !== -1) r.h = resizeStart.h + dy;
      if (h.indexOf("n") !== -1) { r.y = resizeStart.y + dy; r.h = resizeStart.h - dy; }
      if (r.w < MIN_SIZE) { r.x = r.x + r.w - MIN_SIZE; r.w = MIN_SIZE; }
      if (r.h < MIN_SIZE) { r.y = r.y + r.h - MIN_SIZE; r.h = MIN_SIZE; }
      selectionRect = r;
      clampRect(selectionRect);
      updateBox();
    }

    function onResizeUp() {
      activeHandle = null;
      resizeStart = null;
      wrap.removeEventListener("mousemove", onResizeMove);
      wrap.removeEventListener("mouseup", onResizeUp);
    }

    function onMouseMove(e) {
      if (!dragStart) return;
      const cur = getCoords(e);
      const x1 = Math.min(dragStart.x, cur.x);
      const y1 = Math.min(dragStart.y, cur.y);
      const x2 = Math.max(dragStart.x, cur.x);
      const y2 = Math.max(dragStart.y, cur.y);
      selectionRect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      updateBox();
    }

    function onMouseUp() {
      dragStart = null;
      wrap.removeEventListener("mousemove", onMouseMove);
      wrap.removeEventListener("mouseup", onMouseUp);
    }

    function confirm(optCopy) {
      if (selectionRect.w <= 0 || selectionRect.h <= 0) return;
      sendCapture(!!optCopy);
      setTimeout(function () {
        if (wrap.parentNode) wrap.remove();
        overlay = null;
      }, 400);
    }

    function cancel() {
      if (overlay) overlay.remove();
      overlay = null;
    }

    wrap.addEventListener("mousedown", onMouseDown);
    btnCapture.addEventListener("click", function (e) {
      e.stopPropagation();
      confirm(false);
    });
    btnCopy.addEventListener("click", function (e) {
      e.stopPropagation();
      confirm(true);
    });
    btnCancel.addEventListener("click", function (e) {
      e.stopPropagation();
      cancel();
    });

    document.addEventListener("keydown", function esc(e) {
      if (e.key === "Escape") {
        document.removeEventListener("keydown", esc);
        cancel();
      }
    });
  }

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

  /** Viewport boyutundaki görüntüyü (dataUrl) seçilen piksel dikdörtgenine göre kırpar; viewportW/viewportH ile ölçek hesaplanır. Firefox'ta kırpma burada yapılır (SW'da canvas yok). İsteğe göre köşe yuvarlama uygulanır. */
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

  /** startSelection: Overlay aç; msg.strings varsa buton/hint metinlerini güncelle. copyImageToClipboard: dataUrl'i Blob'a çevirip Clipboard API ile panoya yaz. cropImage: Görüntüyü bounds ve viewport'a göre kırp (Firefox); sendResponse({ dataUrl }) veya { error }. */
  api.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg.action === "startSelection") {
      if (msg.strings && typeof msg.strings === "object") {
        if (msg.strings.hint !== undefined) strings.hint = msg.strings.hint;
        if (msg.strings.btnCapture !== undefined) strings.btnCapture = msg.strings.btnCapture;
        if (msg.strings.btnCopy !== undefined) strings.btnCopy = msg.strings.btnCopy;
        if (msg.strings.btnCancel !== undefined) strings.btnCancel = msg.strings.btnCancel;
      }
      showOverlay();
      return false;
    }
    if (msg.action === "copyImageToClipboard" && msg.dataUrl) {
      fetch(msg.dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
        return navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      }).catch(function () {});
      return false;
    }
    if (msg.action === "cropImage" && msg.dataUrl && msg.bounds && msg.viewportWidth && msg.viewportHeight) {
      cropImageToRect(
        msg.dataUrl,
        msg.bounds.x, msg.bounds.y, msg.bounds.width, msg.bounds.height,
        msg.viewportWidth, msg.viewportHeight,
        !!msg.roundedCorners
      ).then(function (dataUrl) {
        sendResponse({ dataUrl: dataUrl });
      }).catch(function (err) {
        sendResponse({ error: err && err.message ? err.message : "Kırpma hatası" });
      });
      return true;
    }
    return false;
  });
})();
