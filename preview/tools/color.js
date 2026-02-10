/**
 * color.js – Footer’daki çizim rengi: swatch butonu + footer üstünde ortalanmış temel renk paleti.
 * Kalem ve ok api.drawColor kullanır; silgi her zaman beyaz (renk kullanmaz).
 */
(function () {
  "use strict";
  var PreviewDraw = window.PreviewDraw;

  var swatch = document.getElementById("footer-draw-color");
  var paletteEl = document.getElementById("footer-color-palette");
  if (!swatch || !paletteEl || !PreviewDraw) return;

  var basicColors = [
    "#000000", "#ffffff", "#9ca3af", "#ef4444", "#f97316", "#eab308",
    "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#78716c"
  ];

  function hexToFull(hex) {
    if (!hex || typeof hex !== "string") return "#ee1111";
    hex = hex.replace(/^#/, "");
    if (hex.length === 3) {
      return "#" + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return hex.length >= 6 ? "#" + hex.slice(0, 6) : "#ee1111";
  }

  function setColor(hex) {
    var full = hexToFull(hex);
    if (PreviewDraw.setDrawColor) PreviewDraw.setDrawColor(full);
    swatch.style.backgroundColor = full;
    swatch.setAttribute("aria-expanded", "false");
    paletteEl.classList.add("hidden");
    paletteEl.setAttribute("aria-hidden", "true");
  }

  function openPalette() {
    var footer = document.querySelector(".main-footer");
    if (footer) {
      var rect = footer.getBoundingClientRect();
      paletteEl.style.bottom = (window.innerHeight - rect.top + 10) + "px";
    } else {
      paletteEl.style.bottom = "70px";
    }
    paletteEl.style.left = "50%";
    paletteEl.style.transform = "translateX(-50%)";
    paletteEl.classList.remove("hidden");
    paletteEl.setAttribute("aria-hidden", "false");
    swatch.setAttribute("aria-expanded", "true");
  }

  function closePalette() {
    swatch.setAttribute("aria-expanded", "false");
    paletteEl.classList.add("hidden");
    paletteEl.setAttribute("aria-hidden", "true");
  }

  basicColors.forEach(function (hex) {
    var cell = document.createElement("button");
    cell.type = "button";
    cell.className = "footer-color-cell";
    cell.style.backgroundColor = hex;
    cell.title = hex;
    cell.setAttribute("aria-label", hex);
    if (hex.toLowerCase() === "#ffffff") cell.classList.add("footer-color-cell-light");
    cell.addEventListener("click", function () {
      setColor(hex);
    });
    paletteEl.appendChild(cell);
  });

  var current = hexToFull(PreviewDraw.getDrawColor ? PreviewDraw.getDrawColor() : "#ee1111");
  if (PreviewDraw.setDrawColor) PreviewDraw.setDrawColor(current);
  swatch.style.backgroundColor = current;

  swatch.addEventListener("click", function (e) {
    e.stopPropagation();
    if (paletteEl.classList.contains("hidden")) openPalette();
    else closePalette();
  });

  document.addEventListener("click", function () {
    if (!paletteEl.classList.contains("hidden")) closePalette();
  });

  paletteEl.addEventListener("click", function (e) {
    e.stopPropagation();
  });
})();
