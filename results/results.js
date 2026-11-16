/**
 * Trendyol Sonuç Listesi (Ayrı Sayfa) - JavaScript Mantığı
 */

let allProducts = [];
let filteredProducts = [];
let categoryInfo = { title: 'Genel Markalı Ürünler', scrapedAt: '' };

document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupUI();
  renderProducts();
});

/**
 * Ürün verilerini chrome.storage.local veya localStorage / URL parametrelerinden yükler
 */
async function loadData() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      const data = await chrome.storage.local.get(['lastScrapedProducts', 'lastScrapedMeta']);
      if (data.lastScrapedProducts && data.lastScrapedProducts.length > 0) {
        allProducts = data.lastScrapedProducts;
        categoryInfo = data.lastScrapedMeta || categoryInfo;
      }
    } catch (e) {
      console.warn('Storage okunamadı, localStorage deneniyor:', e);
    }
  }

  // Fallback: localStorage
  if (allProducts.length === 0) {
    const local = localStorage.getItem('ty_hunter_results');
    if (local) {
      try {
        const parsed = JSON.parse(local);
        allProducts = parsed.items || [];
        categoryInfo = parsed.meta || categoryInfo;
      } catch (err) {
        console.error('JSON parse hatası:', err);
      }
    }
  }

  filteredProducts = [...allProducts];

  // Başlık ve meta güncelle
  const titleEl = document.getElementById('page-title');
  const metaEl = document.getElementById('page-meta');
  if (titleEl && categoryInfo.title) {
    titleEl.textContent = `${categoryInfo.title} - Genel Markalı Ürünler`;
  }
  if (metaEl) {
    metaEl.textContent = `Toplam ${allProducts.length} adet genel markalı ürün listelendi • Tarama Tarihi: ${categoryInfo.scrapedAt || new Date().toLocaleString('tr-TR')}`;
  }
}

/**
 * Arayüz etkileşimlerini (arama, sıralama, butonlar) bağlar
 */
function setupUI() {
  const searchInput = document.getElementById('search-input');
  const sortSelect = document.getElementById('sort-select');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnExportJson = document.getElementById('btn-export-json');
  const btnPrint = document.getElementById('btn-print');

  // Canlı Arama
  searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLocaleLowerCase('tr-TR').trim();
    if (!query) {
      filteredProducts = [...allProducts];
    } else {
      filteredProducts = allProducts.filter(p => {
        const title = (p.title || '').toLocaleLowerCase('tr-TR');
        const brand = (p.brand || '').toLocaleLowerCase('tr-TR');
        const price = (p.price || '').toLocaleLowerCase('tr-TR');
        return title.includes(query) || brand.includes(query) || price.includes(query);
      });
    }
    applySort();
    renderProducts();
  });

  // Sıralama
  sortSelect.addEventListener('change', () => {
    applySort();
    renderProducts();
  });

  // Dışa Aktarma Butonları
  btnExportCsv.addEventListener('click', () => {
    if (window.TrendyolExporter) {
      const cleanName = (categoryInfo.title || 'urunler').replace(/[^a-z0-9ğüşıöç]+/gi, '_');
      window.TrendyolExporter.downloadCSV(filteredProducts, `trendyol_${cleanName}_liste.csv`);
    }
  });

  btnExportJson.addEventListener('click', () => {
    if (window.TrendyolExporter) {
      const cleanName = (categoryInfo.title || 'urunler').replace(/[^a-z0-9ğüşıöç]+/gi, '_');
      window.TrendyolExporter.downloadJSON(filteredProducts, `trendyol_${cleanName}_liste.json`);
    }
  });

  btnPrint.addEventListener('click', () => {
    window.print();
  });
}

/**
 * Fiyat metnini sayıya çevirir (Örn: "149,90 TL" -> 149.9)
 */
function parsePrice(priceStr) {
  if (!priceStr) return 0;
  const cleaned = priceStr
    .replace(/[^\d,.]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  return parseFloat(cleaned) || 0;
}

/**
 * Sıralamayı uygular
 */
function applySort() {
  const mode = document.getElementById('sort-select').value;

  if (mode === 'price-asc') {
    filteredProducts.sort((a, b) => parsePrice(a.price) - parsePrice(b.price));
  } else if (mode === 'price-desc') {
    filteredProducts.sort((a, b) => parsePrice(b.price) - parsePrice(a.price));
  } else if (mode === 'rating-desc') {
    filteredProducts.sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0));
  } else if (mode === 'reviews-desc') {
    filteredProducts.sort((a, b) => {
      const rA = parseInt(String(a.reviewCount || '').replace(/\D/g, ''), 10) || 0;
      const rB = parseInt(String(b.reviewCount || '').replace(/\D/g, ''), 10) || 0;
      return rB - rA;
    });
  } else {
    // Varsayılan: orijinal sıra
  }
}

/**
 * Ürünleri alt alta DOM'a basar
 */
function renderProducts() {
  const container = document.getElementById('product-list');
  const emptyState = document.getElementById('empty-state');
  const chipTotal = document.getElementById('chip-total');
  const chipAvgPrice = document.getElementById('chip-avg-price');

  chipTotal.innerHTML = `Toplam: <b>${filteredProducts.length}</b> Ürün`;

  // Ortalama Fiyat Hesabı
  if (filteredProducts.length > 0) {
    const validPrices = filteredProducts.map(p => parsePrice(p.price)).filter(p => p > 0);
    if (validPrices.length > 0) {
      const sum = validPrices.reduce((a, b) => a + b, 0);
      const avg = (sum / validPrices.length).toFixed(2);
      chipAvgPrice.innerHTML = `Ort. Fiyat: <b>${avg} TL</b>`;
    } else {
      chipAvgPrice.innerHTML = `Ort. Fiyat: <b>-</b>`;
    }
  }

  if (filteredProducts.length === 0) {
    container.innerHTML = '';
    emptyState.style.display = 'block';
    return;
  }

  emptyState.style.display = 'none';

  const fallbackImg = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22130%22%20height%3D%22170%22%20viewBox%3D%220%200%20130%20170%22%3E%3Crect%20width%3D%22100%25%22%20height%3D%22100%25%22%20fill%3D%22%23f1f5f9%22%2F%3E%3Ctext%20x%3D%2250%25%22%20y%3D%2250%25%22%20dominant-baseline%3D%22middle%22%20text-anchor%3D%22middle%22%20fill%3D%22%2394a3b8%22%20font-size%3D%2213%22%20font-family%3D%22sans-serif%22%3EG%C3%B6rsel%20Yok%3C%2Ftext%3E%3C%2Fsvg%3E';

  const html = filteredProducts.map(item => `
    <div class="product-card-row">
      <!-- Görsel -->
      <div class="card-img-wrap">
        <img class="card-img" src="${item.imageUrl || fallbackImg}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImg}';" />
      </div>

      <!-- Detaylar -->
      <div class="card-content">
        <span class="card-brand-badge">${escapeHtml(item.brand || 'GENEL MARKA')}</span>
        <a class="card-title" href="${item.url}" target="_blank" rel="noopener" title="${escapeHtml(item.title)}">
          ${escapeHtml(item.title)}
        </a>
        <div class="card-meta-row">
          ${item.rating ? `<span class="card-rating">★ ${escapeHtml(item.rating)}</span>` : ''}
          ${item.reviewCount ? `<span class="card-reviews">(${escapeHtml(item.reviewCount)} değerlendirme)</span>` : ''}
          ${item.id ? `<span class="card-id-tag">ID: ${escapeHtml(item.id)}</span>` : ''}
        </div>
      </div>

      <!-- Fiyat ve Eylemler -->
      <div class="card-action-col">
        <div class="card-price-box">
          <div class="card-price">${escapeHtml(item.price || '-')}</div>
          ${item.originalPrice ? `<div class="card-orig-price">${escapeHtml(item.originalPrice)}</div>` : ''}
        </div>
        <a class="card-btn-open" href="${item.url}" target="_blank" rel="noopener">
          Trendyol'da İncele ↗
        </a>
        <button class="card-btn-copy" onclick="copyLink('${escapeHtml(item.url)}', this)">
          🔗 Linki Kopyala
        </button>
      </div>
    </div>
  `).join('');

  container.innerHTML = html;
}

/**
 * Tek bir ürünün linkini panoya kopyalar
 */
window.copyLink = async function(url, btnElement) {
  try {
    await navigator.clipboard.writeText(url);
    const oldText = btnElement.textContent;
    btnElement.textContent = '✓ Kopyalandı!';
    setTimeout(() => {
      btnElement.textContent = oldText;
    }, 1500);
  } catch (err) {
    console.error('Kopyalanamadı:', err);
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

