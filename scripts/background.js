/**
 * background.js – B Capture Shot eklentisinin arka plan (Service Worker) script'i.
 *
 * GENEL GÖREVLER:
 * - Klavye kısayollarını dinler: Ctrl+Shift+V (görünen alan), Ctrl+Shift+F (tam sayfa).
 * - Popup'tan gelen mesajları işler: "capture" (görünen), "captureFullPage", "captureSelection".
 * - Görünen alan / tam sayfa / seçili alan yakalama akışını koordine eder.
 * - Yakalanan görüntüyü storage.local'a yazar, önizleme sekmesi açar veya doğrudan indirir.
 * - Chrome MV3'te canvas işlemleri (parça birleştirme, kırpma, köşe yuvarlama) offscreen
 *   document'ta yapılır; Firefox'ta content script veya normal background kullanılır.
 *
 * ORTAM NOTU:
 * - importScripts yalnızca Service Worker ortamında (Chrome MV3) tanımlıdır.
 * - Firefox background.scripts ile çalışırken importScripts yoktur; dil dosyaları
 *   popup/content tarafında yüklenir, background sadece B_CAPTURE_STRINGS'e erişir.
 */
if (typeof importScripts === "function") {
  importScripts("../languages/tr.js", "../languages/en.js", "../languages/es.js", "../languages/fr.js", "../languages/ar.js", "../languages/pt.js");
}

(function () {
  /** Chrome'da chrome, Firefox'ta browser API'si kullanılır (çapraz tarayıcı uyumluluk). */
  const api = typeof browser !== "undefined" ? browser : chrome;
  /** Dil dosyalarından yüklenen metinler (importScripts ile doldurulur; Firefox'ta boş kalabilir). */
  const B_CAPTURE_STRINGS = typeof self !== "undefined" && self.B_CAPTURE_STRINGS ? self.B_CAPTURE_STRINGS : {};

  /**
   * Belirtilen sekme içine bir content script dosyası enjekte eder.
   * Chrome MV3: chrome.scripting.executeScript kullanır.
   * Firefox MV2: chrome.tabs.executeScript kullanır.
   * @param {number} tabId - Hedef sekme kimliği
   * @param {string} filePath - Eklenti köküne göre script yolu (örn. "content/visible.js")
   * @param {function(Error|null)} callback - err null ise enjeksiyon başarılı
   */
  function executeScriptInTab(tabId, filePath, callback) {
    if (api.scripting && api.scripting.executeScript) {
      api.scripting.executeScript({ target: { tabId }, files: [filePath] })
        .then(function () { callback(null); })
        .catch(function (err) { callback(err || new Error("Script enjekte edilemedi")); });
      return;
    }
    if (api.tabs && api.tabs.executeScript) {
      api.tabs.executeScript(tabId, { file: filePath }, function () {
        callback(api.runtime.lastError ? new Error(api.runtime.lastError.message) : null);
      });
      return;
    }
    callback(new Error("executeScript kullanılamıyor"));
  }

  /** chrome.storage.local'da kullanılan ayar anahtarları (popup ve background arasında ortak). */
  const STORAGE_KEYS = {
    format: "bCaptureFormat",           // "png" | "jpeg"
    quality: "bCaptureQuality",         // 1–100 (JPEG kalitesi)
    openPreview: "bCaptureOpenPreview", // Önizleme sekmesi açılsın mı
    fullPageDelay: "bCaptureFullPageDelay", // Tam sayfa parçaları arası bekleme (ms)
    roundedCorners: "bCaptureRoundedCorners"  // Ekran görüntüsü köşeleri yuvarlansın mı
  };

  /**
   * captureVisibleTab API'sine verilecek format ve kalite nesnesini üretir.
   * @param {string} [format] - "png" veya "jpeg"
   * @param {number} [quality] - JPEG için 0–100 (varsayılan 92)
   * @returns {{ format: string, quality?: number }}
   */
  function getOptions(format, quality) {
    const options = { format: format || "png" };
    if (options.format === "jpeg") {
      options.quality = Math.min(100, Math.max(0, quality || 92));
    }
    return options;
  }

  /**
   * İndirilecek dosya için tarih-saat tabanlı benzersiz isim üretir.
   * @returns {string} Örn: "ekran-goruntusu_2025-02-10_14-30-00"
   */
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

  /**
   * data:image/... formatındaki Base64 data URL'ini Blob'a çevirir.
   * chrome.downloads.download URL olarak blob: veya data: kabul eder; büyük görüntülerde
   * data URL uzun olduğu için Blob + createObjectURL tercih edilir.
   * @param {string} dataUrl - data:image/png;base64,... veya data:image/jpeg;base64,...
   * @returns {Blob}
   */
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

  /**
   * Yakalanan veya işlenmiş görüntüyü storage'a yazar ve önizleme sayfasını yeni sekmede açar.
   * Önizleme sayfası (preview/preview.html) storage'dan previewImage, previewCropMode,
   * previewRoundedCorners değerlerini okuyarak görüntüyü gösterir.
   * @param {string} dataUrl - Gösterilecek görüntünün data URL'i
   * @param {boolean} cropMode - true ise önizleme kırpma modunda açılır
   * @param {boolean} roundedCorners - Köşe yuvarlama görsel olarak uygulansın mı
   * @returns {Promise<chrome.tabs.Tab>}
   */
  function openPreviewTab(dataUrl, cropMode, roundedCorners) {
    return api.storage.local.set({
      previewImage: dataUrl,
      previewCropMode: !!cropMode,
      previewRoundedCorners: !!roundedCorners
    }).then(function () {
      return api.runtime.getURL("preview/preview.html");
    }).then(function (url) {
      return api.tabs.create({ url: url });
    });
  }

  /**
   * Görünen (viewport) alanın ekran görüntüsünü alır.
   * Akış: visible.js enjekte edilir → prepareVisibleCapture ile scrollbar gizlenir →
   * captureVisibleTab çağrılır → cleanupVisibleCapture ile scrollbar geri açılır.
   * İsteğe göre köşe yuvarlama Chrome'da offscreen document'ta uygulanır.
   * @param {number} tabId - Hedef sekme
   * @param {string} format - "png" | "jpeg"
   * @param {number} quality - JPEG kalitesi 0–100
   * @param {boolean} cropMode - Önizlemede kırpma modu açılsın mı
   * @param {boolean} [openPreview=true] - true: önizleme sekmesi aç, false: doğrudan indir
   * @param {boolean} roundedCorners - Köşe yuvarlama uygulansın mı
   * @returns {Promise<void>}
   */
  function captureVisible(tabId, format, quality, cropMode, openPreview, roundedCorners) {
    const options = getOptions(format, quality);
    const ext = options.format === "jpeg" ? "jpg" : "png";
    const filename = suggestFilename() + "." + ext;
    if (openPreview === undefined) openPreview = true;
    return new Promise(function (resolve, reject) {
      executeScriptInTab(tabId, "content/visible.js", function (err) {
        if (err) {
          reject(new Error(err.message || "Görüntü alınamadı."));
          return;
        }
        api.tabs.sendMessage(tabId, { action: "prepareVisibleCapture" }, function () {
          if (api.runtime.lastError) {
            reject(new Error(api.runtime.lastError.message || "Sayfa hazırlanamadı."));
            return;
          }
          api.tabs.captureVisibleTab(null, options)
            .then(function (dataUrl) {
              api.tabs.sendMessage(tabId, { action: "cleanupVisibleCapture" }).catch(function () {});
              if (roundedCorners && hasOffscreen && chrome.offscreen) {
                return ensureOffscreenDocument({ justification: "Apply rounded corners to screenshot." }).then(function () {
                  return api.runtime.sendMessage({ type: "applyRoundedCorners", dataUrl: dataUrl });
                }).then(function (r) {
                  if (r && r.dataUrl) dataUrl = r.dataUrl;
                  if (chrome.offscreen.closeDocument) chrome.offscreen.closeDocument();
                  if (openPreview) return openPreviewTab(dataUrl, !!cropMode, false);
                  const blob = dataUrlToBlob(dataUrl);
                  const blobUrl = URL.createObjectURL(blob);
                  return api.downloads.download({ url: blobUrl, filename: filename, saveAs: true })
                    .then(function () { URL.revokeObjectURL(blobUrl); });
                });
              }
              if (openPreview) return openPreviewTab(dataUrl, !!cropMode, !!roundedCorners);
              const blob = dataUrlToBlob(dataUrl);
              const blobUrl = URL.createObjectURL(blob);
              return api.downloads.download({ url: blobUrl, filename: filename, saveAs: true })
                .then(function () { URL.revokeObjectURL(blobUrl); });
            })
            .then(resolve)
            .catch(reject);
        });
      });
    });
  }

  /**
   * Seçili alan yakalama modunu başlatır.
   * selection.js sekme içine enjekte edilir; "startSelection" mesajı ile overlay açılır.
   * Kullanıcı sürükleyerek alan seçer, "Görüntü Al" veya "Kopyala" deyince selectionDone
   * mesajı background'a gider; background captureVisibleTab + crop yapar.
   * @param {number} tabId - Hedef sekme
   * @param {string} format - Kayıt formatı (seçim sonrası kırpma PNG yapılır, kayıt formatı ayrı)
   * @param {number} quality - JPEG kalitesi
   */
  function captureSelectionArea(tabId, format, quality) {
    executeScriptInTab(tabId, "content/selection.js", function (err) {
      if (err) {
        console.error("B Capture Shot:", err.message);
        return;
      }
      api.storage.local.get(["bCaptureLanguage"], function (data) {
        const lang = (data && data.bCaptureLanguage) || "tr";
        const strings = B_CAPTURE_STRINGS[lang] || B_CAPTURE_STRINGS.tr || {};
        const msg = {
          action: "startSelection",
          strings: {
            hint: strings.hint,
            btnCapture: strings.btnCapture,
            btnCopy: strings.btnCopy,
            btnCancel: strings.btnCancel
          }
        };
        api.tabs.sendMessage(tabId, msg);
      });
    });
  }

  /**
   * Chrome MV3'te Offscreen Documents API kullanılıyor mu?
   * Service Worker'da DOM/canvas olmadığı için tam sayfa birleştirme (stitch),
   * seçim kırpma (crop) ve köşe yuvarlama işlemleri offscreen document'ta yapılır.
   */
  const hasOffscreen = typeof chrome !== "undefined" && chrome.offscreen;

  /**
   * Offscreen document'ı oluşturur ve hazır olduğunu bildirene kadar bekler.
   * Offscreen sayfası yüklendikten sonra api.runtime.sendMessage({ type: "offscreenReady" }) gönderir.
   * Mesaj göndermeden önce bu fonksiyonun resolve etmesi gerekir; aksi halde "Receiving end
   * does not exist" hatası oluşabilir.
   * @param {{ reasons?: string[], justification?: string }} [opts] - createDocument sebepleri ve gerekçe
   * @returns {Promise<void>}
   */
  function ensureOffscreenDocument(opts) {
    if (!chrome.offscreen) return Promise.reject(new Error("Offscreen API yok"));
    var options = opts || {};
    return chrome.offscreen.createDocument({
      url: chrome.runtime.getURL("scripts/offscreen/offscreen.html"),
      reasons: options.reasons || ["BLOBS"],
      justification: options.justification || "Offscreen canvas operations."
    }).catch(function () { /* zaten açıksa devam et */ }).then(function () {
      return new Promise(function (resolve) {
        var timeout = setTimeout(function () {
          api.runtime.onMessage.removeListener(listener);
          resolve();
        }, 3000);
        function listener(msg) {
          if (msg && msg.type === "offscreenReady") {
            clearTimeout(timeout);
            api.runtime.onMessage.removeListener(listener);
            resolve();
          }
        }
        api.runtime.onMessage.addListener(listener);
      });
    });
  }

  /**
   * Tam sayfa (scroll ile tüm içerik) ekran görüntüsü alır.
   * Sayfa parça parça kaydırılıp her viewport captureVisibleTab ile alınır; parçalar
   * tek bir görüntüde birleştirilir (stitch).
   * - Chrome MV3: Parçalar offscreen document'a gönderilir, stitch orada yapılır (SW'da canvas yok).
   * - Firefox: Parçalar content script (fullpage.js) içinde toplanır, stitch orada yapılır.
   * @param {number} tabId - Hedef sekme
   * @param {string} format - "png" | "jpeg"
   * @param {number} quality - JPEG kalitesi
   * @param {number} delayMs - Parçalar arası bekleme (ms); 100–500 arası önerilir
   * @param {boolean} roundedCorners - Birleşik görüntüye köşe yuvarlama uygulansın mı
   * @returns {Promise<void>}
   */
  function captureFullPage(tabId, format, quality, delayMs, roundedCorners) {
    const delay = Math.min(500, Math.max(100, parseInt(delayMs, 10) || 200));
    if (hasOffscreen && chrome.offscreen) {
      return captureFullPageWithOffscreen(tabId, format, quality, delay, roundedCorners);
    }
    return captureFullPageLegacy(tabId, format, quality, delay, roundedCorners);
  }

  /**
   * Tam sayfa yakalama – Chrome MV3 yolu.
   * Döngü Service Worker'da (setTimeout ile) çalışır; her parça captureVisibleTab ile alınır,
   * "addPart" mesajı ile offscreen document'a gönderilir. Tüm parçalar toplanınca "stitch"
   * mesajı gönderilir; offscreen doc parçaları birleştirip dataUrl döner, önizleme açılır.
   */
  function captureFullPageWithOffscreen(tabId, format, quality, delayMs, roundedCorners) {
    return new Promise(function (resolve, reject) {
      ensureOffscreenDocument({ justification: "Stitching full-page screenshot parts into a single image." }).then(function () {
        executeScriptInTab(tabId, "content/fullpage.js", function (err) {
          if (err) {
            chrome.offscreen.closeDocument();
            reject(new Error("Bu sayfada tam sayfa görüntü alınamıyor. Görünen kısmı deneyin."));
            return;
          }
          api.tabs.sendMessage(tabId, { action: "getDimensions" }, function (dim) {
            if (api.runtime.lastError || !dim) {
              chrome.offscreen.closeDocument();
              reject(new Error("Sayfa boyutları alınamadı. Sayfayı yenileyip tekrar deneyin."));
              return;
            }
            const { scrollHeight, innerHeight, innerWidth } = dim;
            const totalParts = Math.ceil(scrollHeight / innerHeight);
            let index = 0;
            const opts = getOptions(format, quality);

            function restoreScrollbar() {
              api.tabs.sendMessage(tabId, { action: "restoreScrollbar" }).catch(function () {});
            }

            function captureNext() {
              if (index >= totalParts) {
                api.runtime.sendMessage({
                  type: "stitch",
                  width: innerWidth,
                  partHeight: innerHeight,
                  totalHeight: scrollHeight,
                  format: format || "png",
                  quality: quality || 92,
                  roundedCorners: !!roundedCorners
                }).then(function (response) {
                  if (response && response.dataUrl) {
                    return openPreviewTab(response.dataUrl, false);
                  }
                }).then(function () {
                  restoreScrollbar();
                  chrome.offscreen.closeDocument();
                  resolve();
                }).catch(function (err) {
                  restoreScrollbar();
                  chrome.offscreen.closeDocument();
                  reject(err);
                });
                return;
              }
              api.tabs.sendMessage(tabId, { action: "scroll", y: index * innerHeight }, function () {
                api.tabs.sendMessage(tabId, { action: "beforeCapture", isFirst: index === 0 }, function () {
                  setTimeout(function () {
                    api.tabs.captureVisibleTab(null, opts)
                      .then(function (dataUrl) {
                        return api.runtime.sendMessage({ type: "addPart", dataUrl: dataUrl });
                      })
                      .then(function () {
                        index++;
                        captureNext();
                      })
                      .catch(function (err) {
                        restoreScrollbar();
                        chrome.offscreen.closeDocument();
                        reject(err);
                      });
                  }, delayMs);
                });
              });
            }

            captureNext();
          });
        });
      }).catch(function (err) {
        reject(err);
      });
    });
  }

  /**
   * Tam sayfa yakalama – Firefox (ve Chrome'da offscreen yoksa) yolu.
   * Parçalar content script (fullpage.js) içindeki fullPageParts dizisine "addPart" ile eklenir;
   * Tüm parçalar alındığında "stitch" mesajı content script'e gönderilir, orada canvas ile
   * birleştirme yapılır ve dataUrl yanıt olarak döner.
   */
  function captureFullPageLegacy(tabId, format, quality, delayMs, roundedCorners) {
    return new Promise(function (resolve, reject) {
      function run() {
        api.tabs.sendMessage(tabId, { action: "getDimensions" }, function (dim) {
          if (api.runtime.lastError || !dim) {
            reject(new Error("Sayfa boyutları alınamadı. Sayfayı yenileyip tekrar deneyin."));
            return;
          }
          const { scrollHeight, innerHeight, innerWidth } = dim;
          const totalParts = Math.ceil(scrollHeight / innerHeight);
          let index = 0;
          const opts = getOptions(format, quality);

          function restoreScrollbar() {
            api.tabs.sendMessage(tabId, { action: "restoreScrollbar" }).catch(function () {});
          }

          function captureNext() {
            if (index >= totalParts) {
              api.tabs.sendMessage(tabId, {
                action: "stitch",
                width: innerWidth,
                partHeight: innerHeight,
                totalHeight: scrollHeight,
                format: format || "png",
                quality: quality || 92,
                roundedCorners: !!roundedCorners
              }).then(function (response) {
                if (response && response.dataUrl) {
                  return openPreviewTab(response.dataUrl, false);
                }
              }).then(function () {
                restoreScrollbar();
                resolve();
              }).catch(function (err) {
                restoreScrollbar();
                reject(err);
              });
              return;
            }
            api.tabs.sendMessage(tabId, { action: "scroll", y: index * innerHeight }, function () {
              api.tabs.sendMessage(tabId, { action: "beforeCapture", isFirst: index === 0 }, function () {
                setTimeout(function () {
                  api.tabs.captureVisibleTab(null, opts)
                    .then(function (dataUrl) {
                      return api.tabs.sendMessage(tabId, { action: "addPart", dataUrl: dataUrl });
                    })
                    .then(function () {
                      index++;
                      captureNext();
                    })
                    .catch(function (err) { restoreScrollbar(); reject(err); });
                }, delayMs);
              });
            });
          }

          captureNext();
        });
      }
      executeScriptInTab(tabId, "content/fullpage.js", function (err) {
        if (err) {
          reject(new Error("Bu sayfada tam sayfa görüntü alınamıyor. Görünen kısmı deneyin."));
          return;
        }
        run();
      });
    });
  }

  // ----- Klavye kısayolları (manifest.json "commands" ile tanımlı) -----
  // capture-visible: Ctrl+Shift+V → görünen alan | capture-full: Ctrl+Shift+F → tam sayfa
  if (api.commands && api.commands.onCommand) {
    api.commands.onCommand.addListener(function (command) {
      api.storage.local.get([STORAGE_KEYS.format, STORAGE_KEYS.quality, STORAGE_KEYS.openPreview, STORAGE_KEYS.fullPageDelay, STORAGE_KEYS.roundedCorners], function (data) {
        const format = data[STORAGE_KEYS.format] || "png";
        const quality = Math.min(100, Math.max(1, parseInt(data[STORAGE_KEYS.quality], 10) || 92));
        const openPreview = data[STORAGE_KEYS.openPreview] !== false;
        const fullPageDelay = data[STORAGE_KEYS.fullPageDelay];
        const roundedCorners = !!data[STORAGE_KEYS.roundedCorners];
        api.tabs.query({ active: true, currentWindow: true }, function (tabs) {
          if (!tabs[0]) return;
          const tabId = tabs[0].id;
          if (command === "capture-visible") {
            captureVisible(tabId, format, quality, false, openPreview, roundedCorners).catch(function (err) {
              console.error("B Capture Shot:", err);
            });
          } else if (command === "capture-full") {
            captureFullPage(tabId, format, quality, fullPageDelay, roundedCorners).catch(function (err) {
              console.error("B Capture Shot:", err);
            });
          }
        });
      });
    });
  }

  // ----- runtime.onMessage: Popup ve content script'lerden gelen istekler -----
  api.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    // Bu type'lar offscreen document ile konuşmak için; background yanıt vermemeli (return false).
    if (message.type && ["addPart", "stitch", "applyRoundedCorners", "crop", "offscreenReady"].indexOf(message.type) !== -1) {
      return false;
    }
    // Popup "Görünen kısmı al" butonu: görünen alanı yakala, önizleme aç veya doğrudan indir
    if (message.action === "capture") {
      api.storage.local.get([STORAGE_KEYS.roundedCorners], function (storageData) {
        const roundedCorners = !!storageData[STORAGE_KEYS.roundedCorners];
        const options = getOptions(message.format, message.quality);
        const ext = options.format === "jpeg" ? "jpg" : "png";
        const filename = suggestFilename() + "." + ext;

        function doVisibleCapture(tabId) {
          executeScriptInTab(tabId, "content/visible.js", function (err) {
            if (err) {
              sendResponse({ error: err.message || "Ekran görüntüsü alınamadı." });
              return;
            }
            api.tabs.sendMessage(tabId, { action: "prepareVisibleCapture" }, function () {
              if (api.runtime.lastError) {
                sendResponse({ error: api.runtime.lastError.message || "Sayfa hazırlanamadı." });
                return;
              }
              api.tabs.captureVisibleTab(null, options)
                .then(function (dataUrl) {
                  api.tabs.sendMessage(tabId, { action: "cleanupVisibleCapture" }).catch(function () {});
                  function finish(u) {
                    if (message.openPreview) {
                      return openPreviewTab(u, message.cropMode, roundedCorners && !(hasOffscreen && chrome.offscreen)).then(function () {
                        sendResponse({ preview: true });
                      });
                    }
                    const blob = dataUrlToBlob(u);
                    const blobUrl = URL.createObjectURL(blob);
                    return api.downloads.download({
                      url: blobUrl,
                      filename: filename,
                      saveAs: true
                    }).then(function (downloadId) {
                      URL.revokeObjectURL(blobUrl);
                      sendResponse({ filename: filename, downloadId: downloadId });
                    });
                  }
                  if (roundedCorners && hasOffscreen && chrome.offscreen) {
                    return ensureOffscreenDocument({ justification: "Apply rounded corners to screenshot." }).then(function () {
                      return api.runtime.sendMessage({ type: "applyRoundedCorners", dataUrl: dataUrl });
                    }).then(function (r) {
                      if (chrome.offscreen.closeDocument) chrome.offscreen.closeDocument();
                      const u = (r && r.dataUrl) ? r.dataUrl : dataUrl;
                      return finish(u);
                    });
                  }
                  return finish(dataUrl);
                })
                .catch(function (err) {
                  api.tabs.sendMessage(tabId, { action: "cleanupVisibleCapture" }).catch(function () {});
                  console.error("B Capture Shot:", err);
                  sendResponse({ error: err.message || "Ekran görüntüsü alınamadı." });
                });
            });
          });
        }

        const tabId = sender.tab ? sender.tab.id : null;
        if (tabId) {
          doVisibleCapture(tabId);
        } else {
          api.tabs.query({ active: true, currentWindow: true }, function (tabs) {
            if (!tabs[0]) {
              sendResponse({ error: "Sekme bulunamadı." });
              return;
            }
            doVisibleCapture(tabs[0].id);
          });
        }
      });
      return true;
    }

    // Popup "Tam sayfa" butonu: tam sayfa yakalama başlat, bitince önizleme aç.
    // Tam sayfa işlemi uzun sürdüğü için popup kapanabilir; sendResponse gecikirse
    // "Receiving end does not exist" hatası oluşur. Bu yüzden hemen { started: true }
    // dönüp asıl işi arka planda yürütüyoruz; önizleme captureFullPage içinde openPreviewTab ile açılır.
    if (message.action === "captureFullPage") {
      const tabId = message.tabId || (sender.tab && sender.tab.id);
      if (!tabId) {
        sendResponse({ error: "Sekme bulunamadı." });
        return true;
      }
      api.storage.local.get([STORAGE_KEYS.roundedCorners], function (data) {
        const roundedCorners = !!data[STORAGE_KEYS.roundedCorners];
        sendResponse({ started: true });
        captureFullPage(tabId, message.format || "png", message.quality || 92, message.fullPageDelay, roundedCorners)
          .then(function () { /* önizleme captureFullPage içinde openPreviewTab ile açılıyor */ })
          .catch(function (err) {
            console.error("B Capture Shot tam sayfa:", err);
          });
      });
      return true;
    }

    // Popup "Seçili alan" butonu: seçim overlay'ini aç; kullanıcı sürükleyerek alan seçecek,
    // "Görüntü Al" veya "Kopyala" deyince selection.js "selectionDone" gönderecek.
    if (message.action === "captureSelection") {
      api.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        if (!tabs[0]) {
          sendResponse({ error: "Sekme bulunamadı." });
          return;
        }
        captureSelectionArea(tabs[0].id, message.format || "png", message.quality || 92);
        sendResponse({ preview: true });
      });
      return true;
    }

    // selection.js: Kullanıcı alan seçip "Görüntü Al" veya "Kopyala" dedi.
    // viewport ekran görüntüsü alınır, seçilen dikdörtgen kırpılır; Chrome'da kırpma offscreen
    // document'ta, Firefox'ta content script'te (cropImage) yapılır. copyToClipboard true ise panoya yazılır.
    if (message.action === "selectionDone") {
      const tabId = sender.tab && sender.tab.id;
      if (!tabId || !message.bounds || !message.viewportWidth || !message.viewportHeight) return false;
      const vw = message.viewportWidth;
      const vh = message.viewportHeight;
      const opts = getOptions("png", 92);
      const windowId = sender.tab.windowId;

      api.storage.local.get([STORAGE_KEYS.roundedCorners], function (data) {
        const roundedCorners = !!data[STORAGE_KEYS.roundedCorners];

        function doCrop(dataUrl) {
          if (hasOffscreen && chrome.offscreen) {
            return ensureOffscreenDocument({ justification: "Cropping selection area to image." }).then(function () {
              return api.runtime.sendMessage({
                type: "crop",
                dataUrl: dataUrl,
                x: message.bounds.x,
                y: message.bounds.y,
                width: message.bounds.width,
                height: message.bounds.height,
                viewportWidth: vw,
                viewportHeight: vh,
                roundedCorners: roundedCorners
              });
            }).then(function (r) {
              if (chrome.offscreen.closeDocument) chrome.offscreen.closeDocument();
              if (r && r.error) throw new Error(r.error);
              return r && r.dataUrl ? r.dataUrl : null;
            }).catch(function (err) {
              if (chrome.offscreen.closeDocument) chrome.offscreen.closeDocument();
              throw err;
            });
          }
          return api.tabs.sendMessage(tabId, {
            action: "cropImage",
            dataUrl: dataUrl,
            bounds: message.bounds,
            viewportWidth: vw,
            viewportHeight: vh,
            roundedCorners: roundedCorners
          }).then(function (r) {
            return r && r.dataUrl ? r.dataUrl : null;
          });
        }

        api.tabs.captureVisibleTab(windowId, opts)
          .then(function (dataUrl) { return doCrop(dataUrl); })
          .then(function (croppedDataUrl) {
            if (!croppedDataUrl) return;
            if (message.copyToClipboard) {
              return api.tabs.sendMessage(tabId, { action: "copyImageToClipboard", dataUrl: croppedDataUrl }).catch(function () {});
            }
            return openPreviewTab(croppedDataUrl, false, false);
          })
          .catch(function (err) {
            console.error("B Capture Shot:", err);
          });
      });
      return false;
    }

    // Önizleme sayfası "Resim olarak Kaydet" dediğinde görüntüyü storage'dan alıp indirir.
    // Büyük data URL'ler sendMessage ile taşınmak yerine bCaptureDownloadTemp ile storage'a
    // yazılıp burada okunur; böylece mesaj boyutu sınırı aşılmaz.
    if (message.action === "downloadImageFromPreview") {
      const filename = message.filename;
      if (!filename) {
        sendResponse({ error: "Geçersiz dosya adı." });
        return true;
      }
      api.storage.local.get(["bCaptureDownloadTemp"], function (data) {
        const dataUrl = data && data.bCaptureDownloadTemp;
        api.storage.local.remove("bCaptureDownloadTemp");
        if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
          sendResponse({ error: "İndirme verisi bulunamadı veya geçersiz." });
          return;
        }
        try {
          const blob = dataUrlToBlob(dataUrl);
          const blobUrl = URL.createObjectURL(blob);
          api.downloads.download({
            url: blobUrl,
            filename: filename,
            saveAs: true
          }).then(function () {
            URL.revokeObjectURL(blobUrl);
            sendResponse({ ok: true });
          }).catch(function (err) {
            URL.revokeObjectURL(blobUrl);
            sendResponse({ error: err && err.message ? err.message : "İndirme başarısız." });
          });
        } catch (err) {
          sendResponse({ error: (err && err.message) || "İndirme hazırlanamadı." });
        }
      });
      return true;
    }

    sendResponse({ error: "Bilinmeyen işlem" });
    return true; // sendResponse asenkron kullanılabilir
  });
})();
