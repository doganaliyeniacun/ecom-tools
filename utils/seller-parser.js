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
 * gibi yasal zorunlu bilgilerini yüksek doğrulukla ayıklar.
 * Birden fazla satıcı içeren sepet sözleşmelerinde hedef ürüne/satıcıya göre akıllı eşleştirme yapar.
 */

const SellerParser = {
  /**
   * Sözleşme metnindeki tüm "SATICI BİLGİLERİ" bloklarını tespit eder.
   * Sepette birden fazla farklı satıcıya ait ürün olduğunda her satıcıyı ayrı ayrı ayıklar.
   * @param {string} text - Tam sözleşme metni
   * @returns {Array<Object>}
   */
  parseAllSellers(text) {
    if (!text) return [];

    const regex = /SATICI\s+BİLGİLERİ([\s\S]*?)(?=(?:SATICI\s+BİLGİLERİ|ELEKTRONİK\s+TİCARET|FATURA\s+BİLGİLERİ|6\.\s+ÜRÜN|7\.\s+GENEL|$))/gi;
    const matches = [...text.matchAll(regex)];

    if (matches.length === 0) {
      // Tek bir bölüm varsa veya başlık farklıysa
      const single = this.parseKeyValueLines(text);
      return (single.title || single.taxNo || single.mersis) ? [single] : [];
    }

    return matches.map(m => this.parseKeyValueLines(m[1]));
  },

  /**
   * Metin içerisindeki iki nokta veya tab ile ayrılmış anahtar-değer satırlarını ayrıştırır.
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
        const parts = line.split(':');
        key = parts[0].trim().toLocaleLowerCase('tr-TR');
        val = parts.slice(1).join(':').replace(/\s+/g, ' ').trim();
      } else if (line.includes('\t')) {
        const parts = line.split('\t').map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          key = parts[0].toLocaleLowerCase('tr-TR');
          val = parts.slice(1).join(' ').replace(/\s+/g, ' ').trim();
        }
      }

      if (!key || !val) continue;

      // Eşleştirmeler (Satıcı Bilgileri Odaklı)
      if (!result.title && (key.includes('unvan') || key.includes('adı ve soyadı') || key.includes('ticaret unvanı') || key.includes('satıcı'))) {
        result.title = val;
      } else if (!result.address && key.includes('adres')) {
        result.address = val;
      } else if (!result.mersis && key.includes('mersis')) {
        result.mersis = val;
      } else if (!result.taxNo && (key.includes('vergi') || key.includes('vkn'))) {
        result.taxNo = val;
      } else if (!result.phone && (key.includes('telefon') || key.includes('tel'))) {
        result.phone = val;
      } else if (!result.fax && (key.includes('faks') || key.includes('fax'))) {
        result.fax = val;
      }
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
      // İpucu yoksa en son eklenen satıcıyı al (genellikle sepete en son eklenen ürün sözleşmenin sonunda veya son bloktadır)
      return sellers[sellers.length - 1];
    }

    const norm = (s) => (s || '').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9]/gi, '');
    const targetOfficial = norm(targetHint.officialName);
    const targetName = norm(targetHint.name);
    const targetTax = (targetHint.taxNumber || '').trim();

    // 1. Vergi Numarası ile kesin eşleştirme
    if (targetTax) {
      const byTax = sellers.find(s => s.taxNo && s.taxNo.trim() === targetTax);
      if (byTax) return byTax;
    }

    // 2. Resmi Şirket Unvanı (officialName) ile eşleştirme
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

    // 4. Varsayılan: Sepete en son eklenen ürün sözleşmenin son satıcısıdır
    return sellers[sellers.length - 1];
  },

  /**
   * Ham sözleşme metnini analiz edip Satıcı bilgilerini döner.
   * @param {string} contractText 
   * @param {Object} [targetHint] - İsteğe bağlı hedef satıcı ipucu { officialName, name, taxNumber }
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

    // Fallback: Doğrudan Regex taraması
    if (!seller.title) {
      const titleMatch = contractText.match(/Satıcının\s+Ticaret\s+Unvanı[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (titleMatch) seller.title = titleMatch[1].trim();
    }
    if (!seller.address) {
      const addrMatch = contractText.match(/Satıcının\s+Adresi[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (addrMatch) seller.address = addrMatch[1].trim();
    }
    if (!seller.mersis) {
      const mersisMatch = contractText.match(/Satıcının\s+Mersis\s+Numarası[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (mersisMatch) seller.mersis = mersisMatch[1].trim();
    }
    if (!seller.taxNo) {
      const taxMatch = contractText.match(/Satıcının\s+Vergi\s+Kimlik\s+Numarası[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (taxMatch) seller.taxNo = taxMatch[1].trim();
    }
    if (!seller.phone) {
      const phoneMatch = contractText.match(/Satıcının\s+Telefonu[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (phoneMatch) seller.phone = phoneMatch[1].trim();
    }
    if (!seller.fax) {
      const faxMatch = contractText.match(/Satıcının\s+Faks\s+Numarası[^\n\r:\t]*[:\t]+([^\n\r]+)/i);
      if (faxMatch) seller.fax = faxMatch[1].trim();
    }

    // Eğer targetHint'te olup sözleşmede çıkmayan alanlar varsa birleştir (Örn: Vergi No veya Unvan)
    if (targetHint) {
      if (!seller.title && targetHint.officialName) seller.title = targetHint.officialName;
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
