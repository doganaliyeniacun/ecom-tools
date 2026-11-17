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
 */

const SellerParser = {
  /**
   * Sözleşme metninden belirli bir bölümü ayıklar.
   * @param {string} text - Tam sözleşme metni
   * @param {string} startPattern - Bölüm başlığı regex kalıbı
   * @param {Array<string>} endPatterns - Bölümü sonlandıran başlık regex kalıpları
   * @returns {string}
   */
  extractSection(text, startPattern, endPatterns) {
    if (!text) return '';
    const endCombined = endPatterns.join('|');
    const regex = new RegExp(startPattern + '([\\s\\S]*?)(?=' + endCombined + '|$)', 'i');
    const match = text.match(regex);
    return match ? match[1] : '';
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
   * Ham sözleşme metnini analiz edip Satıcı, Alıcı ve Aracı Hizmet Sağlayıcı bilgilerini döner.
   * @param {string} contractText 
   * @returns {Object}
   */
  parse(contractText) {
    if (!contractText || typeof contractText !== 'string') {
      return {
        success: false,
        error: 'Sözleşme metni boş veya geçersiz.',
        seller: null
      };
    }

    // 1. "SATICI BİLGİLERİ" bölümünü izole et
    const saticiSection = this.extractSection(
      contractText,
      'SATICI\\s+BİLGİLERİ',
      [
        'ELEKTRONİK\\s+TİCARET',
        'FATURA\\s+BİLGİLERİ',
        'ALICI\\s+BİLGİLERİ',
        '6\\.\\s+ÜRÜN',
        '7\\.\\s+GENEL\\s+HÜKÜMLER'
      ]
    ) || contractText;

    const seller = this.parseKeyValueLines(saticiSection);

    // Eğer izole bölümden bir şey çıkmadıysa tüm metin üzerinde regex araması yap (Fallback)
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

    const hasAnyField = Boolean(seller.title || seller.mersis || seller.taxNo || seller.address);

    return {
      success: hasAnyField,
      seller,
      rawSection: saticiSection.trim(),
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
