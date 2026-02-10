# B Capture Shot

Tarayıcı eklentisi ile ekran görüntüsü alın: **tam sayfa**, **görünen alan** veya **seçili bölge**. Önizleme, kırpma, çizim ve kaydetme tek yerden.

**Yazar:** Bahadır B. Bekdemir  
**Tarih:** 10.02.2026  
**Sürüm:** 1.0.0

---

## Projeden görüntüler

| Popup (eklenti penceresi) | Önizleme sayfası |
|---------------------------|------------------|
| ![Popup](images/project-images/popup.png) | ![Önizleme](images/project-images/preview.png) |

---

## Özellikler

- **Tam sayfa** – Sayfayı kaydırarak tüm içeriği tek görselde birleştirir
- **Görünen alan** – Pencereye sığan kısmın ekran görüntüsü
- **Seçili alan** – Sayfada sürükleyerek seçtiğiniz bölgeyi yakalar
- **Önizleme** – Yakalanan görüntüyü önizleme sekmesinde açar
- **Kırpma** – Önizlemede sürükleyerek alan seçip kırpma
- **Çizim araçları** – Kalem, silgi, ok, mozaik; geri al / yinele
- **Filigran** – Tek kelime veya çoklu metin filigranı
- **Köşe yuvarlama** – Ekran görüntüsü köşelerini yuvarlatma
- **Ayarlar** – PNG/JPEG, JPEG kalitesi, tam sayfa gecikmesi, tema (karanlık/aydınlık), dil
- **Çoklu dil** – Türkçe, English, Español, Français, العربية, Português
- **Klavye kısayolları** – Görünen alan: `Ctrl+Shift+V`, Tam sayfa: `Ctrl+Shift+F`

---

## Kurulum

### Chrome

1. Bu depoyu indirin veya `git clone` ile alın.
2. Tarayıcıda `chrome://extensions` adresine gidin.
3. **Geliştirici modu**nu açın.
4. **Paketlenmemiş öğe yükle** ile proje klasörünü (`b-capture-shot`) seçin.

### Firefox

1. Bu depoyu indirin veya `git clone` ile alın.
2. Adres çubuğuna `about:debugging` yazın, **Bu Firefox** sekmesine geçin.
3. **Geçici eklenti yükle** ile proje içindeki `manifest.json` dosyasını seçin.

> **Not:** Firefox’ta geçici eklenti tarayıcı her kapandığında kalkar; kalıcı kullanım için [AMO](https://addons.mozilla.org) üzerinden yayınlanması gerekir.

---

## Proje yapısı

```
b-capture-shot/
├── manifest.json          # Eklenti bildirimi (MV3, Chrome + Firefox)
├── popup/                 # Eklenti popup (butonlar, ayarlar)
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── preview/               # Önizleme sayfası (kırpma, çizim, kaydet)
│   ├── preview.html
│   ├── preview.css
│   ├── preview.js
│   └── tools/             # Kalem, silgi, ok, mozaik, zoom, filigran vb.
├── content/               # Sekme içi scriptler
│   ├── fullpage.js        # Tam sayfa kaydırma / birleştirme
│   ├── visible.js        # Görünen alan hazırlık
│   └── selection.js      # Seçim overlay’i
├── scripts/
│   ├── background.js      # Service Worker (yakalama, önizleme, indirme)
│   └── offscreen/         # Chrome offscreen document (canvas işlemleri)
├── languages/             # tr, en, es, fr, ar, pt
└── images/                # Logo, ikonlar, bayraklar
```

---

## Gereksinimler

- **Chrome:** Manifest V3 destekleyen sürüm (örn. 88+)
- **Firefox:** 121.0+ (manifest’te `browser_specific_settings.gecko.strict_min_version`)

---

## Lisans

Bu proje MIT lisansı altında lisanslanmıştır. Ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.

---

## English (short)

**B Capture Shot** is a browser extension for taking screenshots: full page, visible area, or selection. It opens a preview tab where you can crop, draw (pencil, eraser, arrow, mosaic), add watermark, round corners, and save as PNG/JPEG. Supports Turkish, English, Spanish, French, Arabic, and Portuguese.  
**Author:** Bahadır B. Bekdemir · **Date:** 10.02.2026 · **Version:** 1.0.0
