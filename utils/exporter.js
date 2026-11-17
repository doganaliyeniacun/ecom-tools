/**
 * Trendyol Genel Marka Avcısı - Exporter Utilities
 * Excel (CSV), JSON ve Pano (Clipboard) aktarım fonksiyonları.
 */

const Exporter = {
  /**
   * Ürün listesini Excel uyumlu CSV (UTF-8 BOM + Noktalı virgül ayırıcı) olarak indirir.
   * @param {Array<Object>} items
   * @param {string} filename
   */
  downloadCSV(items, filename = 'trendyol_genel_markalar.csv') {
    if (!items || items.length === 0) {
      alert('İndirilecek ürün bulunamadı.');
      return;
    }

    const headers = [
      'Ürün ID',
      'Marka',
      'Ürün Adı',
      'Fiyat (TL)',
      'Orijinal Fiyat',
      'İndirim Oranı',
      'Değerlendirme Puanı',
      'Yorum Sayısı',
      'Satıcı Unvanı',
      'Satıcı Mersis No',
      'Satıcı Vergi No',
      'Satıcı Adresi',
      'Satıcı Telefon',
      'Ürün Linki',
      'Görsel URL',
      'Tespit Zamanı'
    ];

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = items.map(item => {
      const s = item.seller || {};
      return [
        escapeCsv(item.id || ''),
        escapeCsv(item.brand || 'Genel Marka'),
        escapeCsv(item.title || ''),
        escapeCsv(item.price || ''),
        escapeCsv(item.originalPrice || ''),
        escapeCsv(item.discount || ''),
        escapeCsv(item.rating || ''),
        escapeCsv(item.reviewCount || ''),
        escapeCsv(s.title || item.sellerTitle || ''),
        escapeCsv(s.mersis || item.sellerMersis || ''),
        escapeCsv(s.taxNo || item.sellerTaxNo || ''),
        escapeCsv(s.address || item.sellerAddress || ''),
        escapeCsv(s.phone || item.sellerPhone || ''),
        escapeCsv(item.url || ''),
        escapeCsv(item.imageUrl || ''),
        escapeCsv(item.scrapedAt || new Date().toLocaleString('tr-TR'))
      ];
    });

    // UTF-8 BOM (\uFEFF) sayesinde Excel Türkçe karakterleri (ş, ğ, ç, ö, ü, ı) bozulmadan açar
    const csvContent = '\uFEFF' + [
      headers.join(';'),
      ...rows.map(r => r.join(';'))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Ürün listesini JSON dosyası olarak indirir.
   * @param {Array<Object>} items
   * @param {string} filename
   */
  downloadJSON(items, filename = 'trendyol_genel_markalar.json') {
    if (!items || items.length === 0) {
      alert('İndirilecek ürün bulunamadı.');
      return;
    }

    const jsonString = JSON.stringify(items, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Verileri doğrudan panoya kopyalar (Excel / Google E-Tablolar'a direkt yapıştırma uyumlu TSV formatı).
   * @param {Array<Object>} items
   * @returns {Promise<boolean>}
   */
  async copyToClipboard(items) {
    if (!items || items.length === 0) {
      return false;
    }

    const headers = ['Marka', 'Ürün Adı', 'Fiyat', 'Değerlendirme', 'Yorum', 'Link'];
    const rows = items.map(item => [
      item.brand || 'Genel Marka',
      item.title || '',
      item.price || '',
      item.rating || '',
      item.reviewCount || '',
      item.url || ''
    ]);

    const tsvContent = [
      headers.join('\t'),
      ...rows.map(r => r.join('\t'))
    ].join('\n');

    try {
      await navigator.clipboard.writeText(tsvContent);
      return true;
    } catch (err) {
      console.error('Panoya kopyalama hatası:', err);
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = tsvContent;
      document.body.appendChild(textarea);
      textarea.select();
      const success = document.execCommand('copy');
      document.body.removeChild(textarea);
      return success;
    }
  }
};

// Global erişim
if (typeof window !== 'undefined') {
  window.TrendyolExporter = Exporter;
}

