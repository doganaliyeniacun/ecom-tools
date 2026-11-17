# 🏷️ Trendyol Genel Marka Avcısı (Scraper & Exporter)

Trendyol üzerinde Çok Satanlar (`/cok-satanlar`) ve tüm kategori sayfalarındaki **markası olmayan / "Genel Markalar" / "Generic" / "Markasız"** ürünleri otomatik olarak aşağı kaydırarak tespit eden, listeleyen ve **Excel (CSV)**, **JSON** veya **Pano'ya Kopyalama** formatlarında dışa aktaran araçtır.

---

## 🚀 Özellikler

- 🛡️ **Cloudflare & Bot Korumasına Takılmaz:** Doğrudan kendi tarayıcınız içinden çalıştığı için oturumunuz, çerezleriniz ve gerçek IP adresinizle doğal olarak çalışır.
- 📜 **Akıllı Otomatik Kaydırma (Auto-Scroll):** Sayfa sonuna kadar belirlediğiniz hızda (Yavaş, Normal, Hızlı, Turbo) otomatik kaydırır ve lazy-load ile yüklenen tüm ürünleri yakalar.
- 🎯 **Akıllı Genel Marka Filtresi:** "Genel Markalar", "Generic", "Markasız", "Diğer", "No Name" veya markası boş olan tüm ürünleri otomatik tespit eder.
- 📊 **Excel Uyumlu CSV Dışa Aktarma:** `UTF-8 BOM` ve `;` ayırıcısı ile kaydedilir. Excel'de çift tıkladığınızda tüm Türkçe karakterler (`ş, ğ, ç, ö, ü, ı`) bozulmadan sütunlara ayrılmış olarak açılır.
- 📋 **Tek Tıkla Pano'ya Kopyalama (Clipboard):** Verileri tek tıkla kopyalayıp Google E-Tablolar (Sheets) veya Excel'e doğrudan yapıştırabilirsiniz.
- 🖼️ **Ayrı Sayfada Görsellerle Alt Alta Görüntüleme:** Tarama bittiğinde tek tıkla açılan bağımsız sonuç sayfasında tüm ürünleri büyük görselleri, puanları, fiyatları ve doğrudan satın alma/inceleme bağlantıları ile alt alta inceleyebilirsiniz. Ayrıca bu sayfada canlı arama ve fiyata göre artan/azalan sıralama yapabilirsiniz.
- 🏢 **Arka Planda Mesafeli Satış Sözleşmesinden Satıcı Bilgisi Çekme:** Sonuç sayfasındaki *"Satıcı Bilgilerini Gör"* butonu sayesinde ürün kullanıcıya hissettirilmeden arka planda sepete eklenir, `https://www.trendyol.com/sepetim/odeme` adresindeki Mesafeli Satış Sözleşmesi taranır ve satıcının resmi Ticaret Unvanı, MERSİS No, Vergi Kimlik No, Adres ve Telefon bilgileri ayıklanıp sunulur.
- 📑 **JSON Formatı Desteği:** Veriyi yazılımsal olarak işlemek isteyenler için tam detaylı JSON çıktısı verir.
- 🪟 **Modern Yüzen Dashboard (Floating UI):** Sayfa üzerinde draggable, küçültülebilir ve gerçek zamanlı sayaçlara sahip modern panel.

---

## 🛠️ Kurulum Seçenekleri

### Yöntem 1: Chrome Eklentisi Olarak Kurulum (Önerilen - Kalıcı)

1. Google Chrome (veya Brave / Edge) tarayıcınızı açın.
2. Adres çubuğuna `chrome://extensions` yazıp Enter'a basın.
3. Sağ üst köşedeki **"Geliştirici modu" (Developer mode)** anahtarını açın.
4. Sol üstte beliren **"Paketlenmemiş öge yükle" (Load unpacked)** butonuna tıklayın.
5. Klasör seçici penceresinde bu proje dizinini seçin:
   ```
   /Users/doganaliyeniacun/trendyol-tools
   ```
6. Eklenti anında kurulacaktır! Artık Trendyol'da herhangi bir kategoriye girdiğinizde sağ altta araç paneli otomatik açılır.

---

### Yöntem 2: Eklenti Kurmadan Anında Çalıştırma (Konsol / Bookmarklet)

Hiçbir eklenti kurmadan sadece 5 saniyede denemek isterseniz:

1. Trendyol'da hedef sayfanızı açın:
   👉 `https://www.trendyol.com/cok-satanlar?categoryId=144835&type=bestSeller&webGenderId=1`
2. Klavyeden `F12` (Mac'te `Cmd + Option + I`) tuşlarına basarak **İncele (DevTools)** penceresini açın.
3. Üstteki **Console** sekmesine tıklayın.
4. [`standalone-hunter.js`](standalone-hunter.js) dosyasının tüm içeriğini kopyalayıp konsola yapıştırın ve **Enter**'a basın.
5. Sayfanın sağ alt köşesinde araç paneli anında belirecektir!

---

## 📋 Çıktı Veri Formatı

Excel veya JSON çıktısında her ürün için şu bilgiler toplanır:

| Kolon Adı | Açıklama | Örnek |
| :--- | :--- | :--- |
| **Ürün ID** | Trendyol benzersiz ürün numarası | `874391204` |
| **Marka** | Tespit edilen marka | `Genel Markalar` |
| **Ürün Adı** | Ürünün tam başlığı | `Kablosuz Bluetooth Kulaklık 5.3` |
| **Fiyat** | Güncel satış fiyatı | `149,90 TL` |
| **Orijinal Fiyat** | İndirimsiz liste fiyatı (varsa) | `299,00 TL` |
| **Değerlendirme** | Kullanıcı puanı | `4.6` |
| **Yorum Sayısı** | Toplam değerlendirme adedi | `(1240)` |
| **Satıcı Unvanı** | Mesafeli Sözleşmeden çekilen resmi firma adı | `ESETTE GIDA İNŞAAT KOZMETİK...` |
| **Satıcı MERSİS** | Satıcının MERSİS numarası | `0379076062400001` |
| **Satıcı VKN** | Satıcının Vergi Kimlik Numarası | `3790760624` |
| **Satıcı Adresi** | Satıcının resmi tebligat adresi | `ALANLI MAH. 3393 SK. No:25 A...` |
| **Satıcı Telefon** | Satıcının iletişim telefonu / faksı | `5424428442` |
| **Ürün Linki** | Doğrudan ürün sayfasına giden bağlantı | `https://www.trendyol.com/...-p-874391204` |
| **Görsel URL** | Ürün fotoğrafının CDN linki | `https://cdn.dsmcdn.com/mnresize/...` |
| **Tespit Zamanı**| Kazıma zaman damgası | `16.11.2026 14:10:00` |

---

## 📁 Proje Yapısı

```
trendyol-tools/
├── manifest.json            # Chrome Manifest V3 yapılandırması
├── standalone-hunter.js     # Tek dosya konsol / bookmarklet sürümü
├── README.md                # Kullanım ve kurulum kılavuzu
├── icons/                   # Eklenti simgeleri (16x16, 48x48, 128x128)
├── popup/                   # Eklenti menü arayüzü (HTML, CSS, JS)
├── content/
│   ├── content.js           # Sayfa içi scroll motoru ve olay yönetimi
│   ├── extractor.js         # DOM seçicileri ve marka filtreleme mantığı
│   └── overlay.css          # Sayfa üzerinde yüzen modern panel stilleri
└── utils/
    └── exporter.js          # Excel (CSV BOM), JSON ve Pano dışa aktarıcı
```

