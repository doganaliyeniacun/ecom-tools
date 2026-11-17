/**
 * Trendyol Mesafeli Satış Sözleşmesi ve Satıcı Bilgileri Ayrıştırıcı (Parser)
 * 
 * Mesafeli Satış Sözleşmesi metninden satıcının:
 * - Ticaret Unvanı / Adı Soyadı
 * - Açık Adresi
 * - Mersis Numarası
 * - Vergi Kimlik Numarası
 * - Telefon Numarası
 * - Faks Numarası
 * bilgilerini Türkçe büyük/küçük harf ve karakter uyumsuzluklarından etkilenmeden yüksek doğrulukla ayıklar.
 */

const SellerParser = {
  /**
   * Türkçe karakterleri ASCII denklerine normalize eder.
   * Büyük İ / I / ı / i farklarını tamamen ortadan kaldırır.
   * @param {string} str 
   * @returns {string}
   */
  normalizeText(str) {
    if (!str) return '';
    return String(str)
      .replace(/İ/g, 'i')
      .replace(/I/g, 'i')
      .replace(/ı/g, 'i')
      .replace(/ş/g, 's')
      .replace(/Ş/g, 's')
      .replace(/ç/g, 'c')
      .replace(/Ç/g, 'c')
      .replace(/ğ/g, 'g')
      .replace(/Ğ/g, 'g')
      .replace(/ö/g, 'o')
      .replace(/Ö/g, 'o')
      .replace(/ü/g, 'u')
      .replace(/Ü/g, 'u')
      .toLowerCase()
      .trim();
  },

  /**
   * Sözleşme metnindeki tüm "SATICI BİLGİLERİ" bloklarını tespit eder.
   * Türkçe karakter duyarlı regex ile hem büyük hem küçük harf varyasyonlarını yakalar.
   * @param {string} text - Tam sözleşme metni
   * @returns {Array<Object>}
   */
  parseAllSellers(text) {
    if (!text || typeof text !== 'string') return [];

    // Türkçe-güvenli regex: Satıcı Bilgileri / SATICI BİLGİLERİ / Satici Bilgisi
    const sellerRegex = /SAT[Iİıi]C[Iİıi]\s+B[Iİıi]LG[Iİıi](?:LER[Iİıi]|S[Iİıi])([\s\S]*?)(?=(?:SAT[Iİıi]C[Iİıi]\s+B[Iİıi]LG[Iİıi](?:LER[Iİıi]|S[Iİıi])|ELEKTRON[Iİıi]K\s+T[Iİıi]CARET|FATURA\s+B[Iİıi]LG[Iİıi]LER[Iİıi]|AL[Iİıi]C[Iİıi]\s+B[Iİıi]LG[Iİıi]LER[Iİıi]|6\.\s+ÜRÜN|7\.\s+GENEL|$))/gi;
    const matches = [...text.matchAll(sellerRegex)];

    if (matches.length === 0) {
      // Tek bir bölüm varsa veya başlık farklı formatlanmışsa
      const single = this.parseKeyValueLines(text);
      return (single.title || single.taxNo || single.mersis || single.address) ? [single] : [];
    }

    return matches.map(m => this.parseKeyValueLines(m[1]));
  },

  /**
   * Metin içerisindeki iki nokta, tab veya sütun boşluğuyla ayrılmış satırları ayrıştırır.
   * @param {string} sectionText 
   * @returns {Object}
   */
  parseKeyValueLines(sectionText) {
    const result = {
      title: '',
      address: '',
      mersis: '',
      taxNo: '',
      phone: '',
      fax: ''
    };

    if (!sectionText) return result;

    const lines = sectionText.split(/\r?\n/);
    for (let rawLine of lines) {
      let line = rawLine.trim();
      if (!line) continue;

      let key = '';
      let val = '';

      if (line.includes(':')) {
        const idx = line.indexOf(':');
        key = line.slice(0, idx).trim();
        val = line.slice(idx + 1).replace(/\s+/g, ' ').trim();
      } else if (line.includes('\t')) {
        const parts = line.split('\t').map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          key = parts[0];
          val = parts.slice(1).join(' ').replace(/\s+/g, ' ').trim();
        }
      } else {
        // Tablo formatı: 2 veya daha fazla boşlukla ayrılmış anahtar-değer
        const spaceMatch = line.match(/^([^\s]+(?:\s+[^\s]+){0,4})\s{2,}(.+)$/);
        if (spaceMatch) {
          key = spaceMatch[1].trim();
          val = spaceMatch[2].replace(/\s+/g, ' ').trim();
        }
      }

      if (!key || !val) continue;

      const nKey = this.normalizeText(key);

      // Eşleştirmeler (Normalize edilmiş Türkçe anahtarlar ile)
      if (!result.title && (nKey.includes('unvan') || nKey.includes('adi ve soyadi') || nKey.includes('ticaret unvani') || nKey.includes('satici'))) {
        result.title = val;
      } else if (!result.address && nKey.includes('adres')) {
        result.address = val;
      } else if (!result.mersis && nKey.includes('mersis')) {
        result.mersis = val;
      } else if (!result.taxNo && (nKey.includes('vergi') || nKey.includes('vkn'))) {
        result.taxNo = val;
      } else if (!result.phone && (nKey.includes('telefon') || nKey.includes('tel') || nKey.includes('gsm'))) {
        result.phone = val;
      } else if (!result.fax && (nKey.includes('faks') || nKey.includes('fax'))) {
        result.fax = val;
      }
    }

    // Doğrudan regex aramasıyla eksik kalan kritik alanları tamamla (Fallback)
    if (!result.title) {
      const m = sectionText.match(/(?:Sat[ıiİI]c[ıiİI]n[ıiİI]n\s+)?T[ıiİI]caret\s+Unvan[ıiİI][^\n\r:\t]*[:\t]+\s*([^\n\r]+)/i);
      if (m) result.title = m[1].replace(/\s+/g, ' ').trim();
    }
    if (!result.address) {
      const m = sectionText.match(/(?:Sat[ıiİI]c[ıiİI]n[ıiİI]n\s+)?Adres[ıiİI][^\n\r:\t]*[:\t]+\s*([^\n\r]+)/i);
      if (m) result.address = m[1].replace(/\s+/g, ' ').trim();
    }
    if (!result.mersis) {
      const m = sectionText.match(/Mers[ıiİI]s(?:\s+Numaras[ıiİI])?[^\n\r:\t]*[:\t]+\s*([0-9]{10,20})/i);
      if (m) result.mersis = m[1].trim();
    }
    if (!result.taxNo) {
      const m = sectionText.match(/Verg[ıiİI](?:\s+K[ıiİI]ml[ıiİI]k)?(?:\s+Numaras[ıiİI])?[^\n\r:\t]*[:\t]+\s*([0-9]{10,11})/i);
      if (m) result.taxNo = m[1].trim();
    }
    if (!result.phone) {
      const m = sectionText.match(/Telefon[^\n\r:\t]*[:\t]+\s*([0-9\s()+-]{7,20})/i);
      if (m) result.phone = m[1].trim();
    }
    if (!result.fax) {
      const m = sectionText.match(/Faks[^\n\r:\t]*[:\t]+\s*([0-9\s()+-]{7,20})/i);
      if (m) result.fax = m[1].trim();
    }

    return result;
  },

  /**
   * Ayrıştırılan satıcılar arasından hedef ürün/satıcı ipucuna en uygun olanını bulur.
   * @param {Array<Object>} sellers 
   * @param {Object} targetHint - { officialName, name, taxNumber, title }
   * @returns {Object|null}
   */
  findBestMatchingSeller(sellers, targetHint) {
    if (!sellers || sellers.length === 0) return null;
    if (sellers.length === 1) return sellers[0];

    if (!targetHint) {
      return sellers[sellers.length - 1];
    }

    const norm = (s) => this.normalizeText(s).replace(/[^a-z0-9]/gi, '');
    const targetOfficial = norm(targetHint.officialName);
    const targetName = norm(targetHint.name);
    const targetTax = (targetHint.taxNumber || '').trim();

    // 1. Vergi Numarası ile kesin eşleştirme
    if (targetTax) {
      const byTax = sellers.find(s => s.taxNo && s.taxNo.trim() === targetTax);
      if (byTax) return byTax;
    }

    // 2. Resmi Şirket Unvanı ile eşleştirme
    if (targetOfficial) {
      const byOfficial = sellers.find(s => {
        const sTitle = norm(s.title);
        return sTitle && (sTitle.includes(targetOfficial) || targetOfficial.includes(sTitle));
      });
      if (byOfficial) return byOfficial;
    }

    // 3. Mağaza Adı (name) ile eşleştirme
    if (targetName) {
      const byName = sellers.find(s => {
        const sTitle = norm(s.title);
        return sTitle && (sTitle.includes(targetName) || targetName.includes(sTitle));
      });
      if (byName) return byName;
    }

    // 4. Varsayılan: Sepetteki son eklenen satıcı
    return sellers[sellers.length - 1];
  },

  /**
   * Ham sözleşme metnini analiz edip Satıcı bilgilerini döner.
   * @param {string} contractText 
   * @param {Object} [targetHint] - İsteğe bağlı hedef satıcı ipucu { officialName, name, taxNumber, title }
   * @returns {Object}
   */
  parse(contractText, targetHint = null) {
    if (!contractText || typeof contractText !== 'string') {
      return {
        success: false,
        error: 'Sözleşme metni boş veya geçersiz.',
        seller: null
      };
    }

    // 1. Sözleşmedeki tüm satıcı bloklarını ayıkla
    const allSellers = this.parseAllSellers(contractText);

    // 2. Hedef satıcıyı seç
    let seller = this.findBestMatchingSeller(allSellers, targetHint);

    if (!seller) {
      seller = this.parseKeyValueLines(contractText);
    }

    // 3. Fallback: Genel metin üzerinde Regex araması
    if (!seller.title) {
      const m = contractText.match(/(?:Sat[ıiİI]c[ıiİI]n[ıiİI]n\s+)?T[ıiİI]caret\s+Unvan[ıiİI][^\n\r:\t]*[:\t]+\s*([^\n\r]+)/i);
      if (m) seller.title = m[1].replace(/\s+/g, ' ').trim();
    }
    if (!seller.address) {
      const m = contractText.match(/(?:Sat[ıiİI]c[ıiİI]n[ıiİI]n\s+)?Adres[ıiİI][^\n\r:\t]*[:\t]+\s*([^\n\r]+)/i);
      if (m) seller.address = m[1].replace(/\s+/g, ' ').trim();
    }
    if (!seller.mersis) {
      const m = contractText.match(/Mers[ıiİI]s(?:\s+Numaras[ıiİI])?[^\n\r:\t]*[:\t]+\s*([0-9]{10,20})/i);
      if (m) seller.mersis = m[1].trim();
    }
    if (!seller.taxNo) {
      const m = contractText.match(/Verg[ıiİI](?:\s+K[ıiİI]ml[ıiİI]k)?(?:\s+Numaras[ıiİI])?[^\n\r:\t]*[:\t]+\s*([0-9]{10,11})/i);
      if (m) seller.taxNo = m[1].trim();
    }
    if (!seller.phone) {
      const m = contractText.match(/Telefon[^\n\r:\t]*[:\t]+\s*([0-9\s()+-]{7,20})/i);
      if (m) seller.phone = m[1].trim();
    }
    if (!seller.fax) {
      const m = contractText.match(/Faks[^\n\r:\t]*[:\t]+\s*([0-9\s()+-]{7,20})/i);
      if (m) seller.fax = m[1].trim();
    }

    // Eğer targetHint'te olup sözleşmede çıkmayan alanlar varsa tamamla
    if (targetHint) {
      if (!seller.title && targetHint.officialName) seller.title = targetHint.officialName;
      if (!seller.title && targetHint.name) seller.title = targetHint.name;
      if (!seller.taxNo && targetHint.taxNumber) seller.taxNo = targetHint.taxNumber;
      if (!seller.address && targetHint.cityName) seller.address = targetHint.cityName;
    }

    const hasAnyField = Boolean(seller.title || seller.mersis || seller.taxNo || seller.address);

    return {
      success: hasAnyField,
      seller,
      totalSellersInContract: allSellers.length,
      rawContract: contractText
    };
  }
};

if (typeof globalThis !== 'undefined') {
  globalThis.SellerParser = SellerParser;
}
if (typeof self !== 'undefined') {
  self.SellerParser = SellerParser;
}
if (typeof window !== 'undefined') {
  window.SellerParser = SellerParser;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SellerParser;
}
