/**
 * Trendyol Sonuç Listesi (Ayrı Sayfa) - JavaScript Mantığı
 * Mesafeli Satış Sözleşmesi ve Satıcı Bilgileri Entegrasyonu ile.
 * CSP Uyumlu: Tüm olaylar addEventListener ve event delegation ile yönetilir.
 */

let allProducts = [];
let filteredProducts = [];
let categoryInfo = { title: 'Genel Markalı Ürünler', scrapedAt: '' };
let currentActiveItem = null;

document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupUI();
  setupModalEvents();
  renderProducts();
});

/**
 * Ürün verilerini chrome.storage.local veya localStorage / URL parametrelerinden yükler
 */
async function loadData() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      const data = await chrome.storage.local.get(['lastScrapedProducts', 'lastScrapedMeta', 'seller_cache']);
      if (data.lastScrapedProducts && data.lastScrapedProducts.length > 0) {
        allProducts = data.lastScrapedProducts;
        categoryInfo = data.lastScrapedMeta || categoryInfo;

        // Varsa önbellekteki satıcı bilgilerini ürünlerle birleştir
        const sellerCache = data.seller_cache || {};
        allProducts.forEach(p => {
          if (!p.seller && sellerCache[p.id]) {
            p.seller = sellerCache[p.id].seller;
            p.rawContract = sellerCache[p.id].rawContract;
          }
        });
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
  const productContainer = document.getElementById('product-list');

  // Canlı Arama
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const query = e.target.value.toLocaleLowerCase('tr-TR').trim();
      if (!query) {
        filteredProducts = [...allProducts];
      } else {
        filteredProducts = allProducts.filter(p => {
          const title = (p.title || '').toLocaleLowerCase('tr-TR');
          const brand = (p.brand || '').toLocaleLowerCase('tr-TR');
          const price = (p.price || '').toLocaleLowerCase('tr-TR');
          const sellerTitle = (p.seller?.title || '').toLocaleLowerCase('tr-TR');
          const sellerMersis = (p.seller?.mersis || '').toLocaleLowerCase('tr-TR');
          return title.includes(query) || brand.includes(query) || price.includes(query) || sellerTitle.includes(query) || sellerMersis.includes(query);
        });
      }
      applySort();
      renderProducts();
    });
  }

  // Sıralama
  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      applySort();
      renderProducts();
    });
  }

  // Dışa Aktarma Butonları
  if (btnExportCsv) {
    btnExportCsv.addEventListener('click', () => {
      if (window.TrendyolExporter) {
        const cleanName = (categoryInfo.title || 'urunler').replace(/[^a-z0-9ğüşıöç]+/gi, '_');
        window.TrendyolExporter.downloadCSV(filteredProducts, `trendyol_${cleanName}_liste.csv`);
      }
    });
  }

  if (btnExportJson) {
    btnExportJson.addEventListener('click', () => {
      if (window.TrendyolExporter) {
        const cleanName = (categoryInfo.title || 'urunler').replace(/[^a-z0-9ğüşıöç]+/gi, '_');
        window.TrendyolExporter.downloadJSON(filteredProducts, `trendyol_${cleanName}_liste.json`);
      }
    });
  }

  if (btnPrint) {
    btnPrint.addEventListener('click', () => {
      window.print();
    });
  }

  // CSP Uyumlu Delegated Tıklama Dinleyicisi
  if (productContainer) {
    productContainer.addEventListener('click', (e) => {
      // 1. "Satıcı Bilgilerini Gör" Butonu
      const sellerBtn = e.target.closest('.card-btn-seller');
      if (sellerBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = sellerBtn.dataset.id;
        const url = sellerBtn.dataset.url;
        openSellerModal(id, url);
        return;
      }

      // 2. "Linki Kopyala" Butonu
      const copyBtn = e.target.closest('.card-btn-copy');
      if (copyBtn) {
        e.preventDefault();
        e.stopPropagation();
        const url = copyBtn.dataset.url;
        copyLink(url, copyBtn);
        return;
      }
    });
  }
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
  const sortSelect = document.getElementById('sort-select');
  if (!sortSelect) return;
  const mode = sortSelect.value;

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
  }
}

/**
 * Ürünleri alt alta DOM'a basar (Inline onclick kullanılmaz!)
 */
function renderProducts() {
  const container = document.getElementById('product-list');
  const emptyState = document.getElementById('empty-state');
  const chipTotal = document.getElementById('chip-total');
  const chipAvgPrice = document.getElementById('chip-avg-price');

  if (chipTotal) chipTotal.innerHTML = `Toplam: <b>${filteredProducts.length}</b> Ürün`;

  // Ortalama Fiyat Hesabı
  if (chipAvgPrice && filteredProducts.length > 0) {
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
    if (container) container.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  const fallbackImg = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22130%22%20height%3D%22170%22%20viewBox%3D%220%200%20130%20170%22%3E%3Crect%20width%3D%22100%25%22%20height%3D%22100%25%22%20fill%3D%22%23f1f5f9%22%2F%3E%3Ctext%20x%3D%2250%25%22%20y%3D%2250%25%22%20dominant-baseline%3D%22middle%22%20text-anchor%3D%22middle%22%20fill%3D%22%2394a3b8%22%20font-size%3D%2213%22%20font-family%3D%22sans-serif%22%3EG%C3%B6rsel%20Yok%3C%2Ftext%3E%3C%2Fsvg%3E';

  const html = filteredProducts.map(item => `
    <div class="product-card-row" id="product-card-${escapeHtml(item.id || '')}">
      <!-- Görsel -->
      <div class="card-img-wrap">
        <img class="card-img" src="${item.imageUrl || fallbackImg}" alt="${escapeHtml(item.title || '')}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImg}';" />
      </div>

      <!-- Detaylar -->
      <div class="card-content">
        <div class="card-badge-row">
          <span class="card-brand-badge">${escapeHtml(item.brand || 'GENEL MARKA')}</span>
          ${item.seller?.title ? `
            <span class="card-seller-pill" title="Satıcı: ${escapeHtml(item.seller.title)}">
              🏢 ${escapeHtml(item.seller.title)}
            </span>
          ` : ''}
        </div>

        <a class="card-title" href="${item.url || '#'}" target="_blank" rel="noopener" title="${escapeHtml(item.title || '')}">
          ${escapeHtml(item.title || 'Başlıksız Ürün')}
        </a>

        <div class="card-meta-row">
          ${item.rating ? `<span class="card-rating">★ ${escapeHtml(item.rating)}</span>` : ''}
          ${item.reviewCount ? `<span class="card-reviews">(${escapeHtml(item.reviewCount)} değerlendirme)</span>` : ''}
          ${item.id ? `<span class="card-id-tag">ID: ${escapeHtml(item.id)}</span>` : ''}
        </div>

        ${item.seller?.mersis ? `
          <div class="card-seller-details-inline">
            <span><b>MERSİS:</b> ${escapeHtml(item.seller.mersis)}</span>
            ${item.seller.taxNo ? `<span>• <b>VKN:</b> ${escapeHtml(item.seller.taxNo)}</span>` : ''}
          </div>
        ` : ''}
      </div>

      <!-- Fiyat ve Eylemler -->
      <div class="card-action-col">
        <div class="card-price-box">
          <div class="card-price">${escapeHtml(item.price || '-')}</div>
          ${item.originalPrice ? `<div class="card-orig-price">${escapeHtml(item.originalPrice)}</div>` : ''}
        </div>

        <button class="card-btn-seller ${item.seller ? 'has-seller' : ''}" 
                data-id="${escapeHtml(item.id || '')}" 
                data-url="${escapeHtml(item.url || '')}">
          🏢 ${item.seller ? 'Satıcı Bilgilerini İncele' : 'Satıcı Bilgilerini Gör'}
        </button>

        <a class="card-btn-open" href="${item.url || '#'}" target="_blank" rel="noopener">
          Trendyol'da İncele ↗
        </a>

        <button class="card-btn-copy" data-url="${escapeHtml(item.url || '')}">
          🔗 Linki Kopyala
        </button>
      </div>
    </div>
  `).join('');

  if (container) container.innerHTML = html;
}

/**
 * Satıcı Bilgileri Modalı Açma ve Yönetimi
 */
window.openSellerModal = async function(productId, productUrl) {
  console.log('openSellerModal çalıştırıldı. ProductId:', productId, 'URL:', productUrl);

  // Ürünü bul
  let item = allProducts.find(p => productId && String(p.id) === String(productId));
  if (!item && productUrl) {
    item = allProducts.find(p => p.url === productUrl);
  }
  if (!item && productId) {
    item = allProducts.find(p => p.url && p.url.includes(`-p-${productId}`));
  }
  if (!item && productUrl) {
    item = { id: productId || '', url: productUrl, title: 'Trendyol Ürünü', price: '-' };
  }

  if (!item) {
    console.error('Ürün bulunamadı:', productId, productUrl);
    alert('Ürün bilgisi bulunamadı.');
    return;
  }

  currentActiveItem = item;

  const overlay = document.getElementById('seller-modal-overlay');
  const prodImg = document.getElementById('modal-prod-img');
  const prodTitle = document.getElementById('modal-prod-title');
  const prodPrice = document.getElementById('modal-prod-price');

  if (prodImg) prodImg.src = item.imageUrl || '';
  if (prodTitle) prodTitle.textContent = item.title || 'Trendyol Ürünü';
  if (prodPrice) prodPrice.textContent = item.price || '';

  if (overlay) {
    overlay.style.display = 'flex';
  } else {
    console.error('#seller-modal-overlay elementi DOM\'da bulunamadı!');
  }

  // Eğer ürünün satıcı bilgileri zaten varsa hemen göster
  if (item.seller && item.seller.title) {
    showModalState('success');
    renderSellerDetails(item.seller, item.rawContract);
    return;
  }

  // Henüz yoksa çekme akışını başlat
  startFetchSellerInfo(item);
};

/**
 * Modalı Kapatır
 */
window.closeSellerModal = function() {
  const overlay = document.getElementById('seller-modal-overlay');
  if (overlay) overlay.style.display = 'none';
  currentActiveItem = null;
};

/**
 * Modal durumlarını göster/gizle
 */
function showModalState(stateName) {
  const states = ['loading', 'login', 'error', 'paste', 'success'];
  states.forEach(s => {
    const el = document.getElementById(`modal-state-${s}`);
    if (el) el.style.display = (s === stateName) ? 'block' : 'none';
  });
}

/**
 * Arka planda satıcı bilgilerini çekme akışı
 */
async function startFetchSellerInfo(item) {
  showModalState('loading');
  updateLoadingStep(1, 'Ürün sepete ekleniyor...');

  // Eklenti ortamı kontrolü
  const isExtensionContext = typeof chrome !== 'undefined' && chrome.runtime && !!chrome.runtime.id;
  if (!isExtensionContext) {
    showModalState('error');
    const errMsgEl = document.getElementById('modal-error-msg');
    if (errMsgEl) {
      errMsgEl.innerHTML = 'Eklenti arka plan servisine ulaşılamadı.<br><small>Lütfen sonuç sayfasını eklenti üzerinden açtığınızdan emin olun veya sözleşme metnini doğrudan yapıştırın.</small>';
    }
    return;
  }

  try {
    const step2Timer = setTimeout(() => {
      updateLoadingStep(2, 'Ödeme sayfasına bağlanılıyor (/sepetim/odeme)...');
    }, 2500);

    const step3Timer = setTimeout(() => {
      updateLoadingStep(3, 'Mesafeli satış sözleşmesi taranıyor...');
    }, 6000);

    // Background service worker'a mesaj gönder
    const response = await new Promise((resolve) => {
      chrome.runtime.sendMessage({
        action: 'FETCH_SELLER_INFO',
        productUrl: item.url,
        productId: item.id,
        productTitle: item.title
      }, (res) => {
        clearTimeout(step2Timer);
        clearTimeout(step3Timer);
        if (chrome.runtime.lastError) {
          console.warn('Runtime message error:', chrome.runtime.lastError);
          resolve({ success: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(res || { success: false, error: 'Arka plan servisinden boş yanıt alındı.' });
        }
      });
    });

    if (response.notLoggedIn) {
      showModalState('login');
      return;
    }

    if (response.success && response.seller) {
      // Başarılı: Ürüne ve önbelleğe kaydet
      item.seller = response.seller;
      item.rawContract = response.rawContract || '';
      saveSellerCache(item.id, item.seller, item.rawContract);

      // Kartı ve listeyi güncelle
      renderProducts();

      // Detayları modalda göster
      showModalState('success');
      renderSellerDetails(item.seller, item.rawContract);
    } else {
      // Hata durumu
      const errMsgEl = document.getElementById('modal-error-msg');
      if (errMsgEl) {
        errMsgEl.textContent = response.error || 'Satıcı bilgileri sözleşmeden çekilemedi.';
      }
      showModalState('error');
    }

  } catch (err) {
    console.error('Satıcı bilgisi çekilirken hata:', err);
    const errMsgEl = document.getElementById('modal-error-msg');
    if (errMsgEl) {
      errMsgEl.textContent = err.message || 'Beklenmeyen bir hata oluştu.';
    }
    showModalState('error');
  }
}

/**
 * Yükleme adımlarını günceller
 */
function updateLoadingStep(stepNumber, descText) {
  const descEl = document.getElementById('loading-step-desc');
  if (descEl) descEl.textContent = descText;

  [1, 2, 3].forEach(num => {
    const stepEl = document.getElementById(`step-${num}`);
    if (stepEl) {
      if (num < stepNumber) {
        stepEl.className = 'step-item completed';
      } else if (num === stepNumber) {
        stepEl.className = 'step-item active';
      } else {
        stepEl.className = 'step-item';
      }
    }
  });
}

/**
 * Satıcı verilerini modal kartlarına basar
 */
function renderSellerDetails(seller, rawContract) {
  const elTitle = document.getElementById('seller-val-title');
  const elMersis = document.getElementById('seller-val-mersis');
  const elTax = document.getElementById('seller-val-tax');
  const elPhone = document.getElementById('seller-val-phone');
  const elAddress = document.getElementById('seller-val-address');
  const elRaw = document.getElementById('seller-val-raw-contract');

  if (elTitle) elTitle.textContent = seller.title || 'Belirtilmemiş';
  if (elMersis) elMersis.textContent = seller.mersis || 'Belirtilmemiş';
  if (elTax) elTax.textContent = seller.taxNo || 'Belirtilmemiş';

  let phoneStr = seller.phone || '';
  if (seller.fax && seller.fax !== seller.phone) {
    phoneStr += (phoneStr ? ' | Faks: ' : 'Faks: ') + seller.fax;
  }
  if (elPhone) elPhone.textContent = phoneStr || 'Belirtilmemiş';

  if (elAddress) elAddress.textContent = seller.address || 'Belirtilmemiş';
  if (elRaw) elRaw.textContent = rawContract || seller.rawSection || 'Sözleşme metni mevcut değil.';
}

/**
 * Önbelleğe kaydeder
 */
async function saveSellerCache(productId, seller, rawContract) {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      const data = await chrome.storage.local.get(['seller_cache']);
      const cache = data.seller_cache || {};
      cache[productId] = { seller, rawContract, savedAt: Date.now() };
      await chrome.storage.local.set({ seller_cache: cache });
    } catch (e) {
      console.warn('Cache yazılamadı:', e);
    }
  }
}

/**
 * Modal Etkinliklerini Bağlar (CSP Uyumlu)
 */
function setupModalEvents() {
  const overlay = document.getElementById('seller-modal-overlay');
  const modalEl = document.getElementById('seller-modal');
  const closeBtn = document.getElementById('modal-close-btn');
  const closeBottomBtn = document.getElementById('btn-close-modal-bottom');
  const cancelFetchBtn = document.getElementById('btn-cancel-fetch');
  const retryBtn = document.getElementById('btn-retry-fetch');
  const loginBtn = document.getElementById('btn-modal-login');
  const goCheckoutBtn = document.getElementById('btn-go-checkout');
  const copyAllBtn = document.getElementById('btn-copy-all-seller');

  // Manuel Yapıştırma Görünümü
  const openPasteViewBtn = document.getElementById('btn-open-paste-view');
  const openPasteViewErrBtn = document.getElementById('btn-open-paste-view-from-err');
  const cancelPasteBtn = document.getElementById('btn-cancel-paste');
  const parsePastedBtn = document.getElementById('btn-parse-pasted');
  const pasteTextarea = document.getElementById('paste-textarea');

  if (closeBtn) closeBtn.addEventListener('click', closeSellerModal);
  if (closeBottomBtn) closeBottomBtn.addEventListener('click', closeSellerModal);
  if (cancelFetchBtn) cancelFetchBtn.addEventListener('click', closeSellerModal);

  // Overlay dışına tıklayınca kapat
  if (overlay) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeSellerModal();
    });
  }

  // Modal içi kopya butonları delegasyonu
  if (modalEl) {
    modalEl.addEventListener('click', (e) => {
      const copyFieldBtn = e.target.closest('.btn-copy-field');
      if (copyFieldBtn) {
        e.preventDefault();
        const targetId = copyFieldBtn.dataset.target;
        if (targetId) copyFieldValue(targetId, copyFieldBtn);
      }
    });
  }

  // Tekrar Dene
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      if (currentActiveItem) startFetchSellerInfo(currentActiveItem);
    });
  }

  // Trendyol Giriş Yap Butonu
  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'OPEN_LOGIN' });
      } else {
        window.open('https://www.trendyol.com/giris', '_blank');
      }
    });
  }

  // Ödeme Sayfasına Git Butonu
  if (goCheckoutBtn) {
    goCheckoutBtn.addEventListener('click', () => {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'OPEN_CHECKOUT' });
      } else {
        window.open('https://www.trendyol.com/sepetim/odeme', '_blank');
      }
    });
  }

  // Manuel Yapıştırma Ekranını Aç
  const showPasteScreen = () => {
    showModalState('paste');
    if (pasteTextarea) {
      pasteTextarea.value = '';
      pasteTextarea.focus();
    }
  };

  if (openPasteViewBtn) openPasteViewBtn.addEventListener('click', showPasteScreen);
  if (openPasteViewErrBtn) openPasteViewErrBtn.addEventListener('click', showPasteScreen);
  if (cancelPasteBtn) {
    cancelPasteBtn.addEventListener('click', () => {
      if (currentActiveItem?.seller) showModalState('success');
      else closeSellerModal();
    });
  }

  // Yapıştırılan Metni Çözümle
  if (parsePastedBtn) {
    parsePastedBtn.addEventListener('click', () => {
      const text = pasteTextarea ? pasteTextarea.value.trim() : '';
      if (!text) {
        alert('Lütfen sözleşme metnini yapıştırın.');
        return;
      }

      const parser = window.SellerParser || self.SellerParser;
      if (parser) {
        const parsed = parser.parse(text);
        if (parsed.success && parsed.seller) {
          if (currentActiveItem) {
            currentActiveItem.seller = parsed.seller;
            currentActiveItem.rawContract = text;
            saveSellerCache(currentActiveItem.id, parsed.seller, text);
            renderProducts();
          }
          showModalState('success');
          renderSellerDetails(parsed.seller, text);
        } else {
          alert('Metin içerisinde satıcı bilgileri (Ticaret Unvanı / MERSİS / Adres) tespit edilemedi.');
        }
      }
    });
  }

  // Tüm Bilgileri Kopyala
  if (copyAllBtn) {
    copyAllBtn.addEventListener('click', async () => {
      if (!currentActiveItem?.seller) return;
      const s = currentActiveItem.seller;
      const copyText = `SATICI BİLGİLERİ\n` +
        `Ticaret Unvanı: ${s.title || '-'}\n` +
        `MERSİS Numarası: ${s.mersis || '-'}\n` +
        `Vergi Kimlik Numarası: ${s.taxNo || '-'}\n` +
        `Telefon: ${s.phone || '-'}\n` +
        `Faks: ${s.fax || '-'}\n` +
        `Adres: ${s.address || '-'}`;

      try {
        await navigator.clipboard.writeText(copyText);
        const oldText = copyAllBtn.textContent;
        copyAllBtn.textContent = '✓ Tüm Bilgiler Kopyalandı!';
        setTimeout(() => {
          copyAllBtn.textContent = oldText;
        }, 1800);
      } catch (e) {
        console.error('Kopyalama hatası:', e);
      }
    });
  }
}

/**
 * Tek bir alanın değerini panoya kopyalar
 */
window.copyFieldValue = async function(elementId, btnElement) {
  const el = document.getElementById(elementId);
  if (!el) return;

  const textToCopy = el.textContent.trim();
  if (!textToCopy || textToCopy === 'Belirtilmemiş' || textToCopy === '-') return;

  try {
    await navigator.clipboard.writeText(textToCopy);
    const oldHtml = btnElement.innerHTML;
    btnElement.innerHTML = '✓';
    btnElement.style.color = '#16a34a';
    setTimeout(() => {
      btnElement.innerHTML = oldHtml;
      btnElement.style.color = '';
    }, 1500);
  } catch (err) {
    console.error('Alan kopyalanamadı:', err);
  }
};

/**
 * Tek bir ürünün linkini panoya kopyalar
 */
window.copyLink = async function(url, btnElement) {
  if (!url) return;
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
