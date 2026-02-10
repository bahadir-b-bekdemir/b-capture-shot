/**
 * visible.js – Görünen alan (viewport) ekran görüntüsü için content script.
 *
 * AKIŞ:
 * 1. Background bu script'i hedef sekmeye enjekte eder.
 * 2. "prepareVisibleCapture" mesajı gelir → scrollbar gizlenir, sendResponse({ ok: true }).
 * 3. Background captureVisibleTab(null, options) ile görüntüyü alır.
 * 4. "cleanupVisibleCapture" mesajı gelir → scrollbar tekrar gösterilir.
 * Amaç: Ekran görüntüsünde kaydırma çubuğunun görünmemesi.
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const STYLE_ID = "b-capture-hide-scrollbar";

  /** Scrollbar'ı gizleyen CSS: scrollbar-width:none, -webkit-scrollbar display:none (standart + WebKit). */
  function getScrollbarHideStyle() {
    return (
      "html,body{" +
      "scrollbar-width:none;-ms-overflow-style:none;" +
      "}" +
      "html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0;}"
    );
  }

  /** Sayfaya bir <style> ekleyerek html/body scrollbar'ını gizler */
  function hideScrollbar() {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = getScrollbarHideStyle();
    (document.head || document.documentElement).appendChild(el);
  }

  /** Eklenen style'ı kaldırarak scrollbar'ı tekrar gösterir */
  function showScrollbar() {
    const el = document.getElementById(STYLE_ID);
    if (el) el.remove();
  }

  /** Background'dan gelen hazırlık ve temizlik mesajlarını dinler */
  api.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg.action === "prepareVisibleCapture") {
      hideScrollbar();
      sendResponse({ ok: true });
      return false;
    }
    if (msg.action === "cleanupVisibleCapture") {
      showScrollbar();
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();
