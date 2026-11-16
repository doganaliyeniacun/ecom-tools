/**
 * Trendyol Genel Marka Avcısı - Gelişmiş DOM & Veri Ayıklayıcı
 * Çok Satanlar (/cok-satanlar), Kategori ve Arama sayfalarıyla tam uyumlu.
 */

const Extractor = {
  // Tanımlı genel/markasız marka kelimeleri
  defaultGenericKeywords: [
    'genel markalar',
    'genel marka',
    'genel-markalar',
    'genel-marka',
    'generic',
    'markasız',
    'markasiz',
    'no name',
    'no-name',
    'noname',
    'diğer',
    'diger',
    'unbranded',
    'yok'
  ],

  /**
   * Türkçe metni küçük harfe ve normalize edilmiş forma çevirir.
   */
  normalizeText(str) {
    if (!str) return '';
    return String(str)
      .replace(/İ/g, 'i')
      .replace(/I/g, 'ı')
      .toLocaleLowerCase('tr-TR')
      .trim();
  },

  /**
   * Trendyol URL'sinden marka slug'ı, ürün başlığı slug'ı ve ürün ID'sini ayıklar.
   * Örn: https://www.trendyol.com/genel-markalar/kablosuz-kulaklik-p-123456?boutiqueId=...
   */
  parseTrendyolUrl(url) {
    if (!url) return { id: '', brandSlug: '', titleSlug: '', formattedTitle: '', formattedBrand: '' };

    let pathname = '';
    try {
      const parsed = new URL(url, 'https://www.trendyol.com');
      pathname = parsed.pathname.replace(/^\/+|\/+$/g, '');
    } catch {
      pathname = url.split('?')[0].replace(/^https?:\/\/[^\/]+\/?/, '').replace(/^\/+|\/+$/g, '');
    }

    const segments = pathname.split('/');
    const brandSlug = segments.length > 0 ? segments[0] : '';
    const productSlug = segments.length > 1 ? segments[1] : '';

    // ID Yakalama (-p-123456)
    const idMatch = url.match(/-p-(\d+)/i);
    const id = idMatch ? idMatch[1] : '';

    // Slug'dan temiz başlık üretimi
    const rawTitleSlug = productSlug.replace(/-p-\d+.*$/, '');
    const formattedTitle = rawTitleSlug
      ? rawTitleSlug
          .split('-')
          .filter(Boolean)
          .map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR'))
          .join(' ')
      : '';

    const formattedBrand = brandSlug
      ? brandSlug
          .split('-')
          .filter(Boolean)
          .map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR'))
          .join(' ')
      : '';

    return { id, brandSlug, titleSlug: rawTitleSlug, formattedTitle, formattedBrand };
  },

  /**
   * Markanın "Genel Marka" olup olmadığını denetler.
   */
  isGenericBrand(brandName, brandSlug = '', customKeywords = null) {
    const normBrand = this.normalizeText(brandName);
    const normSlug = this.normalizeText(brandSlug).replace(/\s+/g, '-');

    const keywords = (customKeywords && customKeywords.length > 0)
      ? customKeywords.map(k => this.normalizeText(k))
      : this.defaultGenericKeywords;

    // 1. Marka veya slug açıkça genel marka listesinde var mı?
    const matchBrand = normBrand && keywords.some(kw => normBrand === kw || normBrand.includes(kw));
    const matchSlug = normSlug && keywords.some(kw => normSlug === kw || normSlug.includes(kw));

    if (matchBrand || matchSlug) {
      return true;
    }

    // 2. Eğer hem marka hem slug tamamen boşsa genel kabul edilebilir
    if (!normBrand && !normSlug) {
      return true;
    }

    // Bilinen belirgin bir marka ise (örn: logomagnetica, samsung) genel DEĞİLDİR
    return false;
  },

  /**
   * Kart içinden gerçek ürün görselini ayıklar.
   * Madalya, rozet, kargo damgası gibi ikonları atlar!
   */
  extractProductImage(card) {
    const imgs = Array.from(card.querySelectorAll('img'));
    if (imgs.length === 0) return '';

    // Filtrelenecek desenler (Rozet, madalya, damga, ikon)
    const badgePatterns = [
      'badge',
      'medal',
      'madalya',
      'rank',
      'stamp',
      'icon',
      'rating',
      'star',
      'seller-store',
      'campaign',
      'cargo',
      'fast-delivery',
      'kargo'
    ];

    const isBadge = (img) => {
      const src = (img.src || '').toLowerCase();
      const dataSrc = (img.getAttribute('data-src') || '').toLowerCase();
      const cls = (img.className || '').toLowerCase();
      const alt = (img.getAttribute('alt') || '').toLowerCase();
      const parentCls = (img.parentElement?.className || '').toLowerCase();

      return badgePatterns.some(pat => 
        src.includes(pat) || dataSrc.includes(pat) || cls.includes(pat) || alt.includes(pat) || parentCls.includes(pat)
      );
    };

    // 1. Öncelik: Rozet olmayan ve cdn.dsmcdn.com içeren veya p-card-img olan görsel
    const validImgs = imgs.filter(img => !isBadge(img));

    // Uygun görseli bul
    let targetImg = validImgs.find(img => {
      const s = (img.getAttribute('data-src') || img.src || '');
      return s.includes('/mnresize/') || s.includes('/product/media/') || s.includes('cdn.dsmcdn.com/ty');
    }) || validImgs.find(img => {
      return img.classList.contains('p-card-img') || img.closest('[class*="image"]');
    }) || validImgs[0];

    if (!targetImg && imgs.length > 0) {
      targetImg = imgs[imgs.length - 1]; // Rozet genelde ilk sıradadır, sonuncuyu dene
    }

    if (!targetImg) return '';

    // Lazy load attribute'larını sırayla dene
    let url = targetImg.getAttribute('data-src') ||
              targetImg.getAttribute('data-original') ||
              targetImg.dataset?.src ||
              targetImg.src || '';

    // srcset kontrolü
    if (!url || url.startsWith('data:')) {
      const srcset = targetImg.getAttribute('srcset') || targetImg.getAttribute('data-srcset');
      if (srcset) {
        const parts = srcset.split(',');
        const first = parts[0].trim().split(' ')[0];
        if (first && !first.startsWith('data:')) {
          url = first;
        }
      }
    }

    // Göreli veya // ile başlayan URL düzeltme
    if (url.startsWith('//')) {
      url = 'https:' + url;
    }

    return url;
  },

  /**
   * Kart içinden ürün başlığını ayıklar.
   */
  extractTitle(card, urlMeta, productImg) {
    // 1. DOM Seçicileri
    const titleSelectors = [
      '.prdct-desc-cntnr-name',
      '.product-desc-sub-text',
      'span[class*="cntnr-name"]',
      '[class*="product-name"]',
      '[class*="product-desc"]',
      'span[class*="description"]',
      'div[class*="description"]',
      '[data-testid*="name"]',
      '[data-testid*="title"]',
      'h3',
      'h4'
    ];

    for (const sel of titleSelectors) {
      const el = card.querySelector(sel);
      if (el) {
        const text = (el.getAttribute('title') || el.textContent || '').trim();
        if (text && text.length > 3) {
          return text;
        }
      }
    }

    // 2. Ürün görselinin `alt` attribute'u (Trendyol'da ürün adı her zaman görselin alt'ında bulunur)
    if (productImg) {
      const alt = (productImg.getAttribute('alt') || '').trim();
      if (alt && alt.length > 5 && !alt.toLowerCase().includes('rozet') && !alt.toLowerCase().includes('badge')) {
        return alt;
      }
    }

    // 3. Link'in `title` attribute'u
    const linkEl = card.tagName === 'A' ? card : card.querySelector('a');
    if (linkEl) {
      const linkTitle = (linkEl.getAttribute('title') || '').trim();
      if (linkTitle && linkTitle.length > 5) {
        return linkTitle;
      }
    }

    // 4. URL Slug'dan temiz başlık (En güvenilir yedek)
    if (urlMeta && urlMeta.formattedTitle) {
      return urlMeta.formattedTitle;
    }

    return 'Genel Markalı Ürün';
  },

  /**
   * Kart içinden marka adını ayıklar.
   */
  extractBrand(card, urlMeta) {
    // 1. DOM Seçicileri
    const brandSelectors = [
      '.prdct-desc-cntnr-ttl',
      '.brand-name',
      'span.prdct-desc-cntnr-ttl-wpr span',
      '[class*="brand"]',
      'span[class*="ttl"]',
      'b'
    ];

    for (const sel of brandSelectors) {
      const el = card.querySelector(sel);
      if (el) {
        const text = (el.getAttribute('title') || el.textContent || '').trim();
        if (text && text.length >= 2 && text.length < 50) {
          return text;
        }
      }
    }

    // 2. URL Meta
    if (urlMeta && urlMeta.formattedBrand) {
      return urlMeta.formattedBrand;
    }

    return 'Genel Markalar';
  },

  /**
   * Kart içinden satış fiyatını ayıklar.
   */
  extractPrice(card) {
    // 1. DOM Fiyat Seçicileri
    const priceSelectors = [
      '.prc-box-dscntd',
      '.prc-box-sllng',
      '.prc-cntnr',
      '.product-price',
      '[class*="sale-price"]',
      '[class*="discounted-price"]',
      '[class*="selling-price"]',
      '[class*="prc-box"]',
      '[class*="price"]'
    ];

    for (const sel of priceSelectors) {
      const el = card.querySelector(sel);
      if (el) {
        const text = el.textContent.replace(/\s+/g, ' ').trim();
        if (/\d/.test(text) && (text.includes('TL') || text.includes('₺'))) {
          return text;
        }
      }
    }

    // 2. Yedek: Tüm kart metninde Regex ile Fiyat Arama (Örn: 149,90 TL veya 1.250 TL)
    const cardText = card.textContent || '';
    const priceMatch = cardText.match(/\b\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?\s*(?:TL|₺)/i);
    if (priceMatch) {
      return priceMatch[0].trim();
    }

    return '';
  },

  /**
   * Sayfadaki tüm ürün kartlarını bulur ve ayıklar.
   */
  extractProducts(options = {}) {
    const onlyGeneric = options.onlyGeneric !== undefined ? options.onlyGeneric : true;
    const customKeywords = options.customKeywords || this.defaultGenericKeywords;

    // Sayfadaki tüm ürün linklerini topla (Trendyol'da tüm ürünler -p- ID'si içerir)
    const productLinks = document.querySelectorAll('a[href*="-p-"]');
    if (!productLinks || productLinks.length === 0) {
      return [];
    }

    const processedIds = new Set();
    const products = [];

    productLinks.forEach(link => {
      let href = link.getAttribute('href') || '';
      if (!href) return;
      if (!href.startsWith('http')) {
        href = 'https://www.trendyol.com' + (href.startsWith('/') ? href : '/' + href);
      }

      // URL Analizi
      const urlMeta = this.parseTrendyolUrl(href);
      const id = urlMeta.id || href;

      // Zaten işlendiyse tekrar alma
      if (processedIds.has(id)) return;
      processedIds.add(id);

      // Kart kapsayıcısını bul
      const card = link.closest(
        'div.p-card-wrppr, div[class*="p-card-wrppr"], div.product-card, div[data-id], div.product-down, article'
      ) || link.parentElement?.closest('div') || link;

      // 1. Marka Adı & Genel Marka Kontrolü
      const brand = this.extractBrand(card, urlMeta);
      const isGeneric = this.isGenericBrand(brand, urlMeta.brandSlug, customKeywords);

      // Sadece genel marka isteniyorsa ve bu genel marka değilse ele
      if (onlyGeneric && !isGeneric) {
        return;
      }

      // 2. Gerçek Ürün Görseli (Rozetleri/Madalyaları atlar)
      const imageUrl = this.extractProductImage(card);

      // 3. Ürün Başlığı
      const productImgEl = card.querySelector('img:not([class*="badge"]):not([class*="medal"])');
      const title = this.extractTitle(card, urlMeta, productImgEl);

      // 4. Fiyat
      const price = this.extractPrice(card);

      // 5. Değerlendirme & Yorum
      const ratingEl = card.querySelector('.rating-score, span.rating-score, [class*="rating-score"]');
      const rating = ratingEl ? ratingEl.textContent.trim() : '';

      const reviewEl = card.querySelector('.total-review-count, span.total-review-count, [class*="review-count"]');
      const reviewCount = reviewEl ? reviewEl.textContent.replace(/[()]/g, '').trim() : '';

      products.push({
        id,
        brand: brand || 'Genel Markalar',
        title: title || 'Genel Markalı Ürün',
        price: price || '-',
        rating,
        reviewCount,
        url: href,
        imageUrl,
        isGeneric,
        scrapedAt: new Date().toLocaleString('tr-TR')
      });
    });

    return products;
  }
};

if (typeof window !== 'undefined') {
  window.TrendyolExtractor = Extractor;
}
