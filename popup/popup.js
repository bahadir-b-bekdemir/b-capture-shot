/**
 * popup.js – B Capture Shot eklenti popup penceresinin tüm mantığı.
 *
 * SORUMLULUKLAR:
 * - Tema (karanlık/aydınlık) ve dil: storage'dan yükleme, değişince kaydetme; data-i18n ile arayüz metinleri.
 * - Ayarlar paneli: open-settings ile aç/kapa; format (PNG/JPEG), JPEG kalitesi, tam sayfa gecikmesi, tema, dil.
 * - Yakalama butonları: "Tam sayfa", "Görünen", "Seçili" tıklanınca background'a capture / captureFullPage /
 *   captureSelection mesajı gönderme; yanıta göre status çubuğunda mesaj veya window.close().
 * - Dil seçici: bayrak + dropdown; B_CAPTURE_STRINGS (script ile yüklenen) ile çeviriler.
 *
 * NOT: Popup, chrome:// veya DevTools açıkken bazen açılmayabilir; normal bir web sayfasındayken
 *      tekrar deneyin. default_popup kullanıldığı için tarayıcı pencereyi doğrudan açar (Service Worker
 *      tetiklenmesini beklemez), gecikme azalır.
 */
(function () {
  const api = typeof browser !== "undefined" ? browser : chrome;

  function runPopup() {

  /** chrome.storage.local anahtarları; background.js ile aynı isimler kullanılır. */
  const STORAGE_KEYS = {
    darkMode: "bCaptureDarkMode",
    format: "bCaptureFormat",
    quality: "bCaptureQuality",
    fullPageDelay: "bCaptureFullPageDelay",
    language: "bCaptureLanguage",
  };

  /** Seçili dil koduna göre çeviri nesnesi döner (tr, en, es, fr, ar, pt; popup.html'de script ile yüklenir). */
  function getStrings(langCode) {
    const all = typeof window !== "undefined" && window.B_CAPTURE_STRINGS ? window.B_CAPTURE_STRINGS : {};
    return all[langCode] || all.tr || {};
  }

  var strings = getStrings("tr");

  /** Çeviri anahtarına göre metin döndürür; yoksa anahtarın kendisini döner. */
  function t(key) {
    return strings[key] !== undefined ? strings[key] : key;
  }

  /** Tüm [data-i18n="key"] elemanlarının textContent'ini seçili dildeki strings[key] ile günceller; tema/dil select etiketlerini de. */
  function applyLanguage(langCode) {
    if (langCode) {
      strings = getStrings(langCode);
    }
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      const key = el.getAttribute("data-i18n");
      if (strings[key] !== undefined) el.textContent = strings[key];
    });
    var themeSelect = document.getElementById("setting-theme");
    if (themeSelect) {
      var optDark = themeSelect.querySelector('option[value="dark"]');
      var optLight = themeSelect.querySelector('option[value="light"]');
      if (optDark) optDark.textContent = t("themeDark");
      if (optLight) optLight.textContent = t("themeLight");
    }
    document.documentElement.lang = langCode === "ar" ? "ar" : (langCode || "tr");
  }

  /** body üzerinde dark-mode class'ını ekler (tema "dark") veya kaldırır (tema "light"); CSS ile stiller uygulanır. */
  function applyTheme(theme) {
    document.body.classList.toggle("dark-mode", theme === "dark");
  }

  const captureFullBtn = document.getElementById("capture-full");
  const captureVisibleBtn = document.getElementById("capture-visible");
  const captureSelectionBtn = document.getElementById("capture-selection");
  const openSettingsBtn = document.getElementById("open-settings");
  const statusEl = document.getElementById("status");

  /** Eleman varsa belirtilen olaya listener ekler; eleman yoksa veya addListener yoksa sessizce atlar. */
  function on(el, ev, fn) {
    if (el && typeof el.addEventListener === "function") {
      try { el.addEventListener(ev, fn); } catch (e) {}
    }
  }

  /** #status elemanına mesaj yazar; isError true ise .error sınıfı eklenerek hata rengi gösterilir. */
  function showStatus(msg, isError) {
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.classList.toggle("error", !!isError);
    }
  }

  /** Yakalama işlemi sürerken butonu disabled yapar (busy true) veya tekrar etkinleştirir (busy false). */
  function setBusy(btn, busy) {
    if (btn) btn.disabled = busy;
  }

  function sendMessage(msg) {
    return api.runtime.sendMessage(msg);
  }

  const settingsPanel = document.getElementById("settings-panel");
  const settingsWrap = document.querySelector(".settings-wrap");
  const settingTheme = document.getElementById("setting-theme");
  const settingFormat = document.getElementById("setting-format");
  const settingDelay = document.getElementById("setting-delay");
  const settingJpegQuality = document.getElementById("setting-jpeg-quality");
  const settingJpegQualityValue = document.getElementById("setting-jpeg-quality-value");
  const settingJpegQualityWrap = document.getElementById("setting-jpeg-quality-wrap");
  const settingLanguage = document.getElementById("setting-language");
  const settingLanguageTrigger = document.getElementById("setting-language-trigger");
  const settingLanguageDropdown = document.getElementById("setting-language-dropdown");
  const settingLanguageFlag = document.getElementById("setting-language-flag");
  const settingLanguageLabel = document.getElementById("setting-language-label");

  /** Desteklenen diller: value (storage’da kullanılır), flag (SVG dosya adı), label (dropdown’da görünen ad). */
  const LANGUAGES = [
    { value: "tr", flag: "tr.svg", label: "Türkçe" },
    { value: "en", flag: "um.svg", label: "English" },
    { value: "es", flag: "es.svg", label: "Español" },
    { value: "fr", flag: "fr.svg", label: "Français" },
    { value: "ar", flag: "sa.svg", label: "العربية" },
    { value: "pt", flag: "pt.svg", label: "Português" },
  ];
  const FLAGS_BASE = "images/flags/";

  function getLanguageByValue(value) {
    return LANGUAGES.find(function (l) { return l.value === value; }) || LANGUAGES[0];
  }

  function updateLanguageTriggerDisplay(value) {
    var lang = getLanguageByValue(value);
    if (settingLanguageFlag) settingLanguageFlag.src = "../" + FLAGS_BASE + lang.flag;
    if (settingLanguageLabel) settingLanguageLabel.textContent = lang.label;
    if (settingLanguageTrigger) settingLanguageTrigger.setAttribute("aria-label", (t("languageLabel") || "Dil") + " – " + lang.label);
    if (settingLanguageDropdown) {
      settingLanguageDropdown.querySelectorAll(".language-option").forEach(function (opt) {
        opt.setAttribute("aria-selected", opt.getAttribute("data-lang") === value ? "true" : "false");
      });
    }
  }

  function buildLanguageDropdown() {
    if (!settingLanguageDropdown) return;
    settingLanguageDropdown.innerHTML = "";
    LANGUAGES.forEach(function (item) {
      var opt = document.createElement("button");
      opt.type = "button";
      opt.className = "language-option";
      opt.setAttribute("role", "option");
      opt.setAttribute("data-lang", item.value);
      var img = document.createElement("img");
      img.src = "../" + FLAGS_BASE + item.flag;
      img.alt = "";
      img.width = 16;
      img.height = 11;
      opt.appendChild(img);
      opt.appendChild(document.createTextNode(item.label));
      settingLanguageDropdown.appendChild(opt);
    });
  }

  function openLanguageDropdown(open) {
    if (!settingLanguageDropdown || !settingLanguageTrigger) return;
    settingLanguageDropdown.classList.toggle("hidden", !open);
    settingLanguageTrigger.setAttribute("aria-expanded", open ? "true" : "false");
  }

  buildLanguageDropdown();
  if (settingLanguageTrigger && settingLanguageDropdown) {
    on(settingLanguageTrigger, "click", function () {
      var isOpen = !settingLanguageDropdown.classList.contains("hidden");
      openLanguageDropdown(!isOpen);
    });
    settingLanguageDropdown.querySelectorAll(".language-option").forEach(function (opt) {
      on(opt, "click", function () {
        var val = opt.getAttribute("data-lang");
        if (settingLanguage) settingLanguage.value = val;
        updateLanguageTriggerDisplay(val);
        openLanguageDropdown(false);
        settingLanguage.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
    document.addEventListener("click", function (e) {
      if (settingLanguageDropdown.classList.contains("hidden")) return;
      if (!settingLanguageTrigger.contains(e.target) && !settingLanguageDropdown.contains(e.target)) {
        openLanguageDropdown(false);
      }
    });
  }

  /** Format "jpeg" seçiliyse JPEG kalite satırını gösterir, değilse gizler (erişilebilirlik aria-hidden ile). */
  function toggleJpegQualityRow() {
    if (!settingJpegQualityWrap || !settingFormat) return;
    const isJpeg = settingFormat.value === "jpeg";
    settingJpegQualityWrap.classList.toggle("jpeg-quality-hidden", !isJpeg);
    settingJpegQualityWrap.setAttribute("aria-hidden", isJpeg ? "false" : "true");
  }

  /** Ayarlar panelini açar (isOpen) veya kapatır; açılırsa loadSettingsIntoForm ile form doldurulur. */
  function toggleSettingsPanel() {
    if (!settingsPanel || !openSettingsBtn) return;
    const wasHidden = settingsPanel.classList.contains("hidden");
    const isOpen = wasHidden;
    settingsPanel.classList.toggle("hidden", !isOpen);
    if (settingsWrap) settingsWrap.classList.toggle("is-open", isOpen);
    openSettingsBtn.setAttribute("aria-expanded", isOpen);
    if (isOpen) {
      loadSettingsIntoForm();
    }
  }

  /** Storage'dan tema, format, kalite, gecikme, dil değerlerini okuyup ayarlar formundaki input/select'lere yazar. */
  function loadSettingsIntoForm() {
    api.storage.local.get([
      STORAGE_KEYS.darkMode,
      STORAGE_KEYS.format,
      STORAGE_KEYS.quality,
      STORAGE_KEYS.fullPageDelay,
      STORAGE_KEYS.language
    ], function (data) {
      if (!data) data = {};
      const theme = data[STORAGE_KEYS.darkMode];
      const themeVal = (theme === "light" || theme === false) ? "light" : "dark";
      if (settingTheme) settingTheme.value = themeVal;
      if (settingFormat) settingFormat.value = data[STORAGE_KEYS.format] || "png";
      const q = Math.min(100, Math.max(1, parseInt(data[STORAGE_KEYS.quality], 10) || 92));
      if (settingJpegQuality) settingJpegQuality.value = q;
      if (settingJpegQualityValue) settingJpegQualityValue.textContent = q;
      if (settingDelay) settingDelay.value = Math.min(500, Math.max(100, parseInt(data[STORAGE_KEYS.fullPageDelay], 10) || 200));
      const lang = data[STORAGE_KEYS.language] || "tr";
      if (settingLanguage) settingLanguage.value = lang;
      strings = getStrings(lang);
      applyLanguage(lang);
      updateLanguageTriggerDisplay(lang);
      toggleJpegQualityRow();
    });
  }

  /** Ayarlar panelindeki tüm alanları okuyup storage'a yazar (tema, format, kalite, gecikme, dil). */
  function saveAllSettingsFromForm() {
    if (settingTheme) saveSetting(STORAGE_KEYS.darkMode, settingTheme.value === "dark");
    if (settingFormat) saveSetting(STORAGE_KEYS.format, settingFormat.value);
    const q = settingJpegQuality ? Math.min(100, Math.max(1, parseInt(settingJpegQuality.value, 10) || 92)) : 92;
    saveSetting(STORAGE_KEYS.quality, q);
    if (settingDelay) saveSetting(STORAGE_KEYS.fullPageDelay, Math.min(500, Math.max(100, parseInt(settingDelay.value, 10) || 200)));
    if (settingLanguage) {
      const lang = settingLanguage.value || "tr";
      saveSetting(STORAGE_KEYS.language, lang);
      strings = getStrings(lang);
      applyLanguage(lang);
    }
  }

  /** Tek bir storage anahtarını günceller (key-value çifti local storage'a yazılır). */
  function saveSetting(key, value) {
    const o = {};
    o[key] = value;
    api.storage.local.set(o);
  }

  on(settingTheme, "change", function () {
    const val = settingTheme.value;
    saveSetting(STORAGE_KEYS.darkMode, val === "dark");
    applyTheme(val);
  });

  on(settingFormat, "change", function () {
    saveSetting(STORAGE_KEYS.format, settingFormat.value);
    toggleJpegQualityRow();
  });

  if (settingJpegQuality && settingJpegQualityValue) {
    on(settingJpegQuality, "input", function () {
      const v = Math.min(100, Math.max(1, parseInt(settingJpegQuality.value, 10) || 92));
      settingJpegQualityValue.textContent = v;
      saveSetting(STORAGE_KEYS.quality, v);
    });
  }

  const settingsSaveBtn = document.getElementById("settings-save");
  const settingsSaveCloseBtn = document.getElementById("settings-save-close");
  on(settingsSaveBtn, "click", function () {
    saveAllSettingsFromForm();
    showStatus(t("settingsSave") + " ✓", false);
  });
  on(settingsSaveCloseBtn, "click", function () {
    saveAllSettingsFromForm();
    toggleSettingsPanel();
    showStatus(t("settingsSaveClose") + " ✓", false);
  });

  on(settingDelay, "change", function () {
    const num = Math.min(500, Math.max(100, parseInt(settingDelay.value, 10) || 200));
    settingDelay.value = num;
    saveSetting(STORAGE_KEYS.fullPageDelay, num);
  });

  on(settingLanguage, "change", function () {
    const lang = settingLanguage.value || "tr";
    saveSetting(STORAGE_KEYS.language, lang);
    strings = getStrings(lang);
    applyLanguage(lang);
    updateLanguageTriggerDisplay(lang);
  });

  /**
   * Yakalama işlemini başlatır: action türüne göre background'a capture / captureFullPage / captureSelection mesajı gönderir.
   * Format, quality, fullPageDelay storage'dan okunur. clickedBtn işlem sırasında setBusy ile devre dışı bırakılır.
   * @param {string} action - "capture" | "captureFullPage" | "captureSelection"
   * @param {number|null} tabId - captureFullPage için aktif sekme id'si; diğerlerinde null (background aktif sekmeyi alır)
   * @param {HTMLButtonElement} [clickedBtn] - Tıklanan buton (setBusy için)
   */
  function doCapture(action, tabId, clickedBtn) {
    var busyBtn = clickedBtn || (action === "captureFullPage" ? captureFullBtn : action === "captureSelection" ? captureSelectionBtn : captureVisibleBtn);
    const openPreview = true;
    showStatus("");

    if (action === "captureFullPage") {
      setBusy(busyBtn, true);
      api.storage.local.get([STORAGE_KEYS.format, STORAGE_KEYS.quality, STORAGE_KEYS.fullPageDelay], function (data) {
        const format = (data && data[STORAGE_KEYS.format]) || "png";
        const quality = Math.min(100, Math.max(1, parseInt(data && data[STORAGE_KEYS.quality], 10) || 92));
        const delay = Math.min(500, Math.max(100, parseInt(data && data[STORAGE_KEYS.fullPageDelay], 10) || 200));
        sendMessage({ action: "captureFullPage", tabId: tabId, format, quality, fullPageDelay: delay })
        .then(function (response) {
          setBusy(busyBtn, false);
          if (response && response.error) {
            showStatus(response.error, true);
            return;
          }
          if (response && (response.preview || response.started)) {
            showStatus(response.started ? t("statusFullPageStarted") : t("statusPreview"));
            window.close();
          }
        })
        .catch(function (err) {
          setBusy(busyBtn, false);
          var msg = err && err.message;
          if (msg && msg.indexOf("Receiving end does not exist") !== -1) {
            showStatus(t("statusFullPageStarted"));
            window.close();
            return;
          }
          showStatus(t("statusErrorPrefix") + (msg || t("statusCaptureFail")), true);
        });
      });
      return;
    }

    if (action === "captureSelection") {
      setBusy(busyBtn, true);
      api.storage.local.get([STORAGE_KEYS.format, STORAGE_KEYS.quality], function (data) {
        const format = (data && data[STORAGE_KEYS.format]) || "png";
        const quality = Math.min(100, Math.max(1, parseInt(data && data[STORAGE_KEYS.quality], 10) || 92));
        sendMessage({ action: "captureSelection", format, quality })
        .then(function (response) {
          setBusy(busyBtn, false);
          if (response && response.error) {
            showStatus(response.error, true);
            return;
          }
          if (response && response.preview) {
            showStatus(t("statusSelectArea"));
            window.close();
          }
        })
        .catch(function (err) {
          setBusy(busyBtn, false);
          showStatus(t("statusErrorPrefix") + (err.message || t("statusCaptureFail")), true);
        });
      });
      return;
    }

    setBusy(busyBtn, true);
    api.storage.local.get([STORAGE_KEYS.format, STORAGE_KEYS.quality], function (data) {
      const format = (data && data[STORAGE_KEYS.format]) || "png";
      const quality = Math.min(100, Math.max(1, parseInt(data && data[STORAGE_KEYS.quality], 10) || 92));
      sendMessage({
        action: "capture",
        format,
        quality,
        openPreview: openPreview
      })
      .then(function (response) {
        setBusy(busyBtn, false);
        if (response && response.error) {
          showStatus(response.error, true);
          return;
        }
        if (response && response.preview) {
          showStatus(t("statusPreview"));
          window.close();
        }
      })
      .catch(function (err) {
        setBusy(busyBtn, false);
        showStatus(t("statusErrorPrefix") + (err.message || t("statusCaptureFail")), true);
      });
    });
  }

  /** Menü butonuna tıklandığında ilgili aksiyonu çalıştırır (Tam sayfa / Görünen / Seçili / Ayarlar). Buton id'sine göre doCapture veya toggleSettingsPanel çağrılır. */
  function handleMenuClick(btn) {
    if (!btn || !btn.id) return;
    if (btn.id === "capture-full") {
      api.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        if (!tabs[0]) {
          showStatus(t("statusNoTab"), true);
          return;
        }
        doCapture("captureFullPage", tabs[0].id, btn);
      });
      return;
    }
    if (btn.id === "capture-visible") {
      doCapture("capture", null, btn);
      return;
    }
    if (btn.id === "capture-selection") {
      doCapture("captureSelection", null, btn);
      return;
    }
    if (btn.id === "open-settings") {
      toggleSettingsPanel();
    }
  }

  [captureFullBtn, captureVisibleBtn, captureSelectionBtn, openSettingsBtn].forEach(function (btn) {
    if (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        handleMenuClick(btn);
      });
    }
  });

  /** Açılışta tema ve dil dahil kayıtlı ayarları storage'dan yükler; applyLanguage, applyTheme, updateLanguageTriggerDisplay ve loadSettingsIntoForm çağrılır. Kısa gecikmeyle (setTimeout 20ms) çalıştırılarak önce DOM çizilir, popup geç açılması azaltılır. */
  function loadSavedSettings() {
    try {
      api.storage.local.get([STORAGE_KEYS.darkMode, STORAGE_KEYS.language], function (data) {
        try {
          if (!data) data = {};
          let theme = data[STORAGE_KEYS.darkMode];
          if (theme === true || theme === false) theme = theme ? "dark" : "light";
          if (theme !== "dark" && theme !== "light") theme = "dark";
          const lang = data[STORAGE_KEYS.language] || "tr";
          strings = getStrings(lang);
          applyLanguage(lang);
          applyTheme(theme);
          if (settingLanguage) settingLanguage.value = lang;
          updateLanguageTriggerDisplay(lang);
          loadSettingsIntoForm();
        } catch (e) {
          if (typeof console !== "undefined" && console.error) console.error("B Capture Shot popup loadSavedSettings:", e);
        }
      });
    } catch (e) {
      if (typeof console !== "undefined" && console.error) console.error("B Capture Shot popup storage.get:", e);
    }
  }

  // İlk çizimden hemen sonra ayarları yükle (popup’ın geç açılmasını azaltmak için kısa gecikme)
  setTimeout(loadSavedSettings, 20);
  }

  /** DOM hazır olduğunda runPopup'ı çalıştırır; popup’ta butonlar ve ayarlar DOM’da mevcut olmalı. */
  function init() {
    try {
      runPopup();
    } catch (err) {
      if (typeof console !== "undefined" && console.error) console.error("B Capture Shot popup init:", err);
      var status = document.getElementById("status");
      if (status) status.textContent = "Hata: " + (err && err.message ? err.message : "Başlatılamadı.");
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
