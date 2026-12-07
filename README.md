# 🏷️🕵️ E-Ticaret & Reklam Avcısı (Trendyol Genel Marka Avcısı + Meta Ad Spy)

Bu Chrome eklentisi, **Trendyol Genel Marka Avcısı** ile **Meta Ad Spy & Filter** araçlarını tek bir Manifest V3 eklentisi altında birleştirir.

---

## 🚀 Modüller ve Özellikler

### 1. 🏷️ Trendyol Genel Marka Avcısı (`*.trendyol.com`)
- 📜 **Akıllı Otomatik Kaydırma (Auto-Scroll):** Çok Satanlar (`/cok-satanlar`) ve tüm kategori sayfalarında belirlenen hızda (Yavaş, Normal, Hızlı, Turbo) aşağı kaydırarak lazy-load ile yüklenen ürünleri yakalar.
- 🎯 **Genel Marka Filtresi:** "Genel Markalar", "Generic", "Markasız", "Diğer", "No Name" veya markası boş ürünleri otomatik tespit eder.
- 🖼️ **Ayrı Sayfada Görsellerle Listeleme:** `results/results.html` üzerinden ürünleri görselleri, puanları, fiyatları, canlı arama ve sıralama seçenekleriyle inceler.
- 🏢 **Satıcı Bilgisi Çekme:** Arka planda Mesafeli Satış Sözleşmesinden satıcının resmi Ticaret Unvanı, MERSİS No, Vergi Kimlik No, Adres ve Telefon bilgilerini ayrıştırır.
- 📊 **Dışa Aktarma:** Excel uyumlu CSV (`UTF-8 BOM` + `;`), JSON ve Pano'ya kopyalama (TSV).

### 2. 🕵️ Meta Ad Spy & Filter (`facebook.com/ads/library`)
- 🛍️ **Shopify Altyapı Tespiti (`Only Shopify`):** Reklam kartlarının hedef domainlerine arka planda CORS kısıtlaması olmadan istek atar; Shopify yanıt başlıklarını (`x-shopid`, `x-shopify-stage`) ve HTML imzalarını tespit edip kartlara yeşil `Shopify` rozeti ekler.
- 🔍 **Hedef URL Kelime Filtresi (`My Filter`):** Reklamların çözümlenmiş hedef URL'lerinde özel anahtar kelimeler (ör. `utm, products, indirim`) arar. Kelimeler hem sayfa içi ayar menüsünden hem de eklenti popup'ından düzenlenebilir.
- ⏱️ **Aktiflik Süresi Filtresi:** `3 Weeks Active`, `2 Weeks Active`, `1 Week Active` ve `3 Days Active` hızlı filtreleri ve Türkçe/İngilizce yayın başlangıç tarihi rozetleri (`Xg`) sunar.
- 📥 **Toplu Dışa Aktarma (`Download All`):** Filtrelenmiş görünür reklamların kreatif görsel/videolarını `chrome.downloads` ile klasörlü indirir veya CSV / JSON olarak dışa aktarır.

---

## 🛠️ Kurulum

1. Google Chrome (veya Brave / Edge) adres çubuğuna `chrome://extensions` yazın.
2. Sağ üst köşedeki **"Geliştirici modu" (Developer mode)** anahtarını açın.
3. **"Paketlenmemiş öge yükle" (Load unpacked)** butonuna tıklayın ve proje klasörünü seçin:
   ```
   /Users/doganaliyeniacun/trendyol-tools
   ```
4. Araç çubuğundaki eklenti simgesine tıklayarak aktif sekmeye göre **Trendyol Avcısı** veya **Meta Ad Spy** kontrol paneline erişebilirsiniz.

> Not: Eklenti kurmadan yalnızca Trendyol'da konsol üzerinden kullanmak için [`standalone-hunter.js`](standalone-hunter.js) dosyasını kullanmaya devam edebilirsiniz.

---

## 📁 Proje Yapısı

```
trendyol-tools/
├── manifest.json             # Birleşik Chrome Manifest V3 yapılandırması
├── background.js             # Birleşik Service Worker (Trendyol satıcı çekme + Shopify/medya indirme)
├── standalone-hunter.js      # Trendyol tek dosya konsol / bookmarklet sürümü
├── README.md                 # Kullanım ve kurulum kılavuzu
├── icons/                    # Eklenti simgeleri (16x16, 48x48, 128x128)
├── popup/                    # Çift sekmeli birleşik eklenti popup arayüzü
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── content/                  # Trendyol sayfa içi tarayıcı ve yüzen panel
│   ├── content.js
│   ├── extractor.js
│   └── overlay.css
├── meta-spy/                 # Meta Ad Library kontrol çubuğu ve kart analiz motoru
│   ├── content.js
│   └── styles.css
├── results/                  # Trendyol ayrı sonuç sayfası
│   ├── results.html
│   ├── results.css
│   └── results.js
└── utils/
    ├── exporter.js           # Excel (CSV BOM), JSON ve Pano dışa aktarıcı
    ├── seller-parser.js      # Trendyol Mesafeli Satış Sözleşmesi ayrıştırıcı
    └── shopify-detector.js   # Meta Spy Shopify kontrol ve medya indirme yardımcısı
```
