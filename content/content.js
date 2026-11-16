/**
 * Trendyol Genel Marka Avcısı - Content Script
 * Sayfa üzerinde yüzen modern dashboard arayüzünü oluşturur,
 * otomatik kaydırma motorunu yönetir ve ürünleri toplar.
 */

(function () {
  // Birden fazla yüklenmeyi önle
  if (window.__TY_HUNTER_LOADED__) return;
  window.__TY_HUNTER_LOADED__ = true;

  // Durum değişkenleri
  const state = {
    isScanning: false,
    isPaused: false,
    scrollSpeed: 800, // ms
    totalInspected: 0,
    collectedProducts: new Map(), // id -> Product
    onlyGeneric: true,
    customKeywords: [
      'genel markalar',
      'genel marka',
      'generic',
      'markasız',
      'markasiz',
      'no name',
      'noname',
      'diğer',
      'diger',
      'unbranded',
      'yok'
    ],
    scrollIntervalId: null,
    sameBottomCount: 0,
    lastScrollY: 0
  };

  /**
   * Floating UI DOM Elementini oluşturur
   */
  function createUI() {
    if (document.getElementById('ty-hunter-root')) return;

    const root = document.createElement('div');
    root.id = 'ty-hunter-root';

    root.innerHTML = `
      <!-- Minimized Badge -->
      <div id="ty-hunter-minimized-badge" style="display: none;">
        <span class="pulse-dot"></span>
        <span>Marka Avcısı</span>
        <span id="ty-mini-count" style="background: rgba(0,0,0,0.25); padding: 2px 6px; border-radius: 9999px; font-size: 11px;">0</span>
      </div>

      <!-- Main Panel -->
      <div id="ty-hunter-panel">
        <!-- Header -->
        <div class="ty-header" id="ty-header-drag">
          <div class="ty-header-title">
            <div class="ty-header-icon">🏷️</div>
            <div class="ty-header-text">
              <h3>Genel Marka Avcısı</h3>
              <p>Trendyol Otomatik Kazıyıcı</p>
            </div>
          </div>
          <div class="ty-header-actions">
            <button class="ty-header-btn" id="ty-btn-minimize" title="Küçült">−</button>
            <button class="ty-header-btn" id="ty-btn-close" title="Kapat">✕</button>
          </div>
        </div>

        <!-- Stats -->
        <div class="ty-stats-grid">
          <div class="ty-stat-card">
            <div class="ty-stat-label">Toplam Taranan</div>
            <div class="ty-stat-value" id="ty-stat-total">0</div>
          </div>
          <div class="ty-stat-card">
            <div class="ty-stat-label">Genel Marka</div>
            <div class="ty-stat-value highlight" id="ty-stat-found">0</div>
          </div>
          <div class="ty-stat-card">
            <div class="ty-stat-label">Durum</div>
            <div class="ty-stat-value status-tag" id="ty-stat-status">Hazır</div>
          </div>
        </div>

        <!-- Controls -->
        <div class="ty-controls">
          <div class="ty-btn-group">
            <button class="ty-btn ty-btn-primary" id="ty-btn-toggle">
              <span>▶</span> <span id="ty-btn-toggle-text">Taramayı Başlat</span>
            </button>
            <button class="ty-btn ty-btn-secondary" id="ty-btn-pause" style="display: none;">
              <span>⏸</span> Duraklat
            </button>
            <button class="ty-btn ty-btn-danger" id="ty-btn-reset">
              <span>⏹</span> Sıfırla
            </button>
          </div>

          <div class="ty-settings-row">
            <span>Kaydırma Hızı:</span>
            <select class="ty-speed-select" id="ty-select-speed">
              <option value="1500">Yavaş (1.5s)</option>
              <option value="800" selected>Normal (0.8s)</option>
              <option value="400">Hızlı (0.4s)</option>
              <option value="200">Turbo (0.2s)</option>
            </select>
          </div>
        </div>

        <!-- Filter Options -->
        <div class="ty-filter-bar">
          <label class="ty-checkbox-label">
            <input type="checkbox" id="ty-check-generic-only" checked />
            <span>Yalnızca Genel / Markasız Ürünleri Topla</span>
          </label>
          <div class="ty-filter-tags">
            Filtreler: <b>Genel Markalar, Generic, Markasız, Diğer, Boş</b>
          </div>
        </div>

        <!-- Products List Preview -->
        <div class="ty-list-container" id="ty-product-list">
          <div class="ty-empty-state" id="ty-empty-state">
            <span style="font-size: 24px;">🎯</span>
            <span>Taramayı başlattığınızda tespit edilen genel markalı ürünler burada listelenecek.</span>
          </div>
        </div>

        <!-- Footer / Export -->
        <div class="ty-footer">
          <button class="ty-btn ty-btn-view-page" id="ty-btn-open-results" title="Ürünleri görselleriyle birlikte alt alta yeni sayfada aç">
            🖼️ Sonuçları Ayrı Sayfada Aç (Görsellerle)
          </button>
          <div class="ty-footer-export-row">
            <button class="ty-btn ty-btn-primary" id="ty-btn-export-csv" title="Excel ile uyumlu CSV indir">
              📊 Excel (CSV)
            </button>
            <button class="ty-btn ty-btn-secondary" id="ty-btn-export-json" title="JSON formatında indir">
              📑 JSON
            </button>
            <button class="ty-btn ty-btn-secondary" id="ty-btn-copy-clip" title="Doğrudan kopyala (Excel'e yapıştırılabilir)">
              📋 Kopyala
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(root);
    setupEvents();
  }

  /**
   * UI Olay dinleyicilerini bağlar
   */
  function setupEvents() {
    const btnToggle = document.getElementById('ty-btn-toggle');
    const btnToggleText = document.getElementById('ty-btn-toggle-text');
    const btnPause = document.getElementById('ty-btn-pause');
    const btnReset = document.getElementById('ty-btn-reset');
    const btnMinimize = document.getElementById('ty-btn-minimize');
    const btnClose = document.getElementById('ty-btn-close');
    const badge = document.getElementById('ty-hunter-minimized-badge');
    const panel = document.getElementById('ty-hunter-panel');
    const selectSpeed = document.getElementById('ty-select-speed');
    const checkGenericOnly = document.getElementById('ty-check-generic-only');

    const btnExportCSV = document.getElementById('ty-btn-export-csv');
    const btnExportJSON = document.getElementById('ty-btn-export-json');
    const btnCopyClip = document.getElementById('ty-btn-copy-clip');
    const btnOpenResults = document.getElementById('ty-btn-open-results');

    // Ayrı sayfada sonuçları açma
    btnOpenResults.addEventListener('click', () => {
      openResultsPage();
    });

    // Başlat / Durdur
    btnToggle.addEventListener('click', () => {
      if (!state.isScanning) {
        startScanning();
      } else {
        stopScanning();
      }
    });

    // Duraklat / Devam Et
    btnPause.addEventListener('click', () => {
      if (state.isPaused) {
        resumeScanning();
      } else {
        pauseScanning();
      }
    });

    // Sıfırla
    btnReset.addEventListener('click', () => {
      resetData();
    });

    // Hız değişimi
    selectSpeed.addEventListener('change', (e) => {
      state.scrollSpeed = parseInt(e.target.value, 10);
      if (state.isScanning && !state.isPaused) {
        // Yeni hız ile zamanlayıcıyı güncelle
        clearInterval(state.scrollIntervalId);
        state.scrollIntervalId = setInterval(scanStep, state.scrollSpeed);
      }
    });

    // Filtre değişimi
    checkGenericOnly.addEventListener('change', (e) => {
      state.onlyGeneric = e.target.checked;
    });

    // Küçültme / Büyütme
    btnMinimize.addEventListener('click', () => {
      panel.style.display = 'none';
      badge.style.display = 'flex';
    });

    badge.addEventListener('click', () => {
      badge.style.display = 'none';
      panel.style.display = 'flex';
    });

    // Kapatma
    btnClose.addEventListener('click', () => {
      stopScanning();
      const root = document.getElementById('ty-hunter-root');
      if (root) root.remove();
      window.__TY_HUNTER_LOADED__ = false;
    });

    // Dışa Aktarma Butonları
    btnExportCSV.addEventListener('click', () => {
      const items = Array.from(state.collectedProducts.values());
      const categoryName = getCategoryName();
      const filename = `trendyol_${categoryName}_genel_markalar.csv`;
      window.TrendyolExporter.downloadCSV(items, filename);
    });

    btnExportJSON.addEventListener('click', () => {
      const items = Array.from(state.collectedProducts.values());
      const categoryName = getCategoryName();
      const filename = `trendyol_${categoryName}_genel_markalar.json`;
      window.TrendyolExporter.downloadJSON(items, filename);
    });

    btnCopyClip.addEventListener('click', async () => {
      const items = Array.from(state.collectedProducts.values());
      const success = await window.TrendyolExporter.copyToClipboard(items);
      if (success) {
        const oldText = btnCopyClip.textContent;
        btnCopyClip.textContent = '✓ Kopyalandı!';
        setTimeout(() => {
          btnCopyClip.textContent = oldText;
        }, 1800);
      } else {
        alert('Kopyalanacak ürün yok ya da izin verilmedi.');
      }
    });
  }

  /**
   * Mevcut sayfadan kategori başlığını temizleyip dosya adına uygun hale getirir.
   */
  function getCategoryName() {
    try {
      const h1 = document.querySelector('h1');
      if (h1 && h1.textContent) {
        return h1.textContent.trim().toLowerCase().replace(/[^a-z0-9ğüşıöç]+/g, '_');
      }
      const title = document.title || 'urunler';
      return title.split('-')[0].trim().toLowerCase().replace(/[^a-z0-9ğüşıöç]+/g, '_');
    } catch {
      return 'genel_liste';
    }
  }

  /**
   * Taramayı başlatır
   */
  function startScanning() {
    state.isScanning = true;
    state.isPaused = false;
    state.sameBottomCount = 0;

    updateStatusUI('Taranıyor...', 'active');

    const btnToggle = document.getElementById('ty-btn-toggle');
    const btnToggleText = document.getElementById('ty-btn-toggle-text');
    const btnPause = document.getElementById('ty-btn-pause');

    btnToggle.classList.remove('ty-btn-primary');
    btnToggle.classList.add('ty-btn-danger');
    btnToggleText.textContent = 'Taramayı Durdur';
    btnPause.style.display = 'inline-flex';
    btnPause.innerHTML = '<span>⏸</span> Duraklat';

    // İlk adım hemen çalışsın
    scanStep();
    state.scrollIntervalId = setInterval(scanStep, state.scrollSpeed);
  }

  /**
   * Taramayı duraklatır
   */
  function pauseScanning() {
    state.isPaused = true;
    clearInterval(state.scrollIntervalId);

    updateStatusUI('Duraklatıldı', 'paused');

    const btnPause = document.getElementById('ty-btn-pause');
    btnPause.innerHTML = '<span>▶</span> Devam Et';
  }

  /**
   * Taramaya devam eder
   */
  function resumeScanning() {
    state.isPaused = false;
    updateStatusUI('Taranıyor...', 'active');

    const btnPause = document.getElementById('ty-btn-pause');
    btnPause.innerHTML = '<span>⏸</span> Duraklat';

    scanStep();
    state.scrollIntervalId = setInterval(scanStep, state.scrollSpeed);
  }

  /**
   * Taramayı tamamen durdurur
   */
  function stopScanning() {
    state.isScanning = false;
    state.isPaused = false;
    clearInterval(state.scrollIntervalId);

    updateStatusUI('Tamamlandı', '');

    const btnToggle = document.getElementById('ty-btn-toggle');
    const btnToggleText = document.getElementById('ty-btn-toggle-text');
    const btnPause = document.getElementById('ty-btn-pause');
    const btnOpenResults = document.getElementById('ty-btn-open-results');

    if (btnToggle) {
      btnToggle.classList.remove('ty-btn-danger');
      btnToggle.classList.add('ty-btn-primary');
      btnToggleText.textContent = 'Taramayı Başlat';
    }
    if (btnPause) {
      btnPause.style.display = 'none';
    }

    if (btnOpenResults && state.collectedProducts.size > 0) {
      btnOpenResults.classList.add('highlight-pulse');
      btnOpenResults.innerHTML = `🖼️ Sonuçları Ayrı Sayfada Aç (${state.collectedProducts.size} Ürün) ↗`;
    }
  }

  /**
   * Toplanan ürünleri görselleriyle birlikte ayrı bir sekmede listeler
   */
  function openResultsPage() {
    const items = Array.from(state.collectedProducts.values());
    if (items.length === 0) {
      alert('Henüz taranmış ürün bulunmuyor. Lütfen önce "Taramayı Başlat" ile tarama yapın.');
      return;
    }

    const title = getCategoryReadableTitle();
    const meta = {
      title,
      scrapedAt: new Date().toLocaleString('tr-TR'),
      count: items.length
    };

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ lastScrapedProducts: items, lastScrapedMeta: meta }, () => {
        const url = chrome.runtime.getURL('results/results.html');
        window.open(url, '_blank');
      });
    } else {
      try {
        localStorage.setItem('ty_hunter_results', JSON.stringify({ items, meta }));
      } catch (err) {
        console.warn('LocalStorage kotası aşıldı, doğrudan pencere açılıyor:', err);
      }
      openStandaloneResultsWindow(items, meta);
    }
  }

  function getCategoryReadableTitle() {
    try {
      const h1 = document.querySelector('h1');
      if (h1 && h1.textContent) return h1.textContent.trim();
      return document.title.split('-')[0].trim() || 'Trendyol Ürünleri';
    } catch {
      return 'Trendyol Ürünleri';
    }
  }

  function openStandaloneResultsWindow(items, meta) {
    const newWin = window.open('', '_blank');
    if (!newWin) {
      alert('Açılır pencere (popup) engellendi. Lütfen tarayıcı izinlerinden pop-up izni verin.');
      return;
    }

    const cardsHtml = items.map(item => `
      <div style="display:flex;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;gap:20px;align-items:center;margin-bottom:14px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
        <img src="${item.imageUrl || ''}" style="width:120px;height:160px;object-fit:cover;border-radius:8px;background:#f8fafc;flex-shrink:0;" onerror="this.style.display='none'" />
        <div style="flex:1;min-width:0;">
          <span style="font-size:11px;font-weight:700;color:#f27a1a;background:#fff7ed;padding:2px 8px;border-radius:4px;text-transform:uppercase;">${item.brand || 'GENEL MARKA'}</span>
          <h3 style="font-size:15px;margin:8px 0;font-weight:600;color:#0f172a;"><a href="${item.url}" target="_blank" style="color:inherit;text-decoration:none;">${item.title}</a></h3>
          <div style="font-size:12px;color:#64748b;">${item.rating ? '★ ' + item.rating : ''} ${item.reviewCount ? '(' + item.reviewCount + ' değerlendirme)' : ''}</div>
        </div>
        <div style="width:200px;text-align:right;border-left:1px solid #f1f5f9;padding-left:16px;">
          <div style="font-size:20px;font-weight:800;color:#0f172a;margin-bottom:10px;">${item.price || '-'}</div>
          <a href="${item.url}" target="_blank" style="display:inline-block;padding:8px 16px;background:#f27a1a;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;font-size:13px;">Trendyol'da Aç ↗</a>
        </div>
      </div>
    `).join('');

    newWin.document.write(`
      <!DOCTYPE html>
      <html lang="tr">
      <head>
        <meta charset="UTF-8">
        <title>${meta.title} - Genel Markalı Ürünler</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; margin: 0; padding: 24px; color: #0f172a; }
          .container { max-width: 1100px; margin: 0 auto; }
          header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <header>
            <div>
              <h1 style="margin:0;font-size:22px;">🏷️ ${meta.title}</h1>
              <p style="margin:4px 0 0;font-size:13px;color:#64748b;">Toplam ${items.length} ürün listelendi • ${meta.scrapedAt}</p>
            </div>
            <button onclick="window.print()" style="padding:8px 16px;background:#fff;border:1px solid #cbd5e1;border-radius:8px;font-weight:600;cursor:pointer;">🖨️ Yazdır / PDF</button>
          </header>
          <div>${cardsHtml}</div>
        </div>
      </body>
      </html>
    `);
    newWin.document.close();
  }

  /**
   * Verileri sıfırlar
   */
  function resetData() {
    stopScanning();
    state.totalInspected = 0;
    state.collectedProducts.clear();

    document.getElementById('ty-stat-total').textContent = '0';
    document.getElementById('ty-stat-found').textContent = '0';
    document.getElementById('ty-mini-count').textContent = '0';

    const list = document.getElementById('ty-product-list');
    list.innerHTML = `
      <div class="ty-empty-state" id="ty-empty-state">
        <span style="font-size: 24px;">🎯</span>
        <span>Taramayı başlattığınızda tespit edilen genel markalı ürünler burada listelenecek.</span>
      </div>
    `;

    updateStatusUI('Hazır', '');
  }

  /**
   * Durum metnini günceller
   */
  function updateStatusUI(text, className) {
    const el = document.getElementById('ty-stat-status');
    if (!el) return;
    el.textContent = text;
    el.className = 'ty-stat-value status-tag ' + className;
  }

  /**
   * Her döngüde çalışan kazıma ve aşağı kaydırma adımı
   */
  function scanStep() {
    if (!state.isScanning || state.isPaused) return;

    // 1. Mevcut DOM'daki tüm ürünleri ayıkla
    const foundOnScreen = window.TrendyolExtractor.extractProducts({
      onlyGeneric: state.onlyGeneric,
      customKeywords: state.customKeywords
    });

    // Toplam incelenen ürün sayısını sayfadaki toplam kartlardan güncelle
    const allCards = document.querySelectorAll(
      'div.p-card-wrppr, div[class*="p-card-wrppr"], div.product-card, div[data-id], a[href*="-p-"]'
    );
    state.totalInspected = Math.max(state.totalInspected, allCards.length);
    document.getElementById('ty-stat-total').textContent = state.totalInspected;

    let newFoundCount = 0;

    // 2. Yeni genel markalı ürünleri listeye ekle
    foundOnScreen.forEach((prod) => {
      if (!state.collectedProducts.has(prod.id)) {
        state.collectedProducts.set(prod.id, prod);
        addProductToUI(prod);
        newFoundCount++;
      }
    });

    const totalFound = state.collectedProducts.size;
    document.getElementById('ty-stat-found').textContent = totalFound;
    document.getElementById('ty-mini-count').textContent = totalFound;

    // 3. Sayfayı aşağı kaydır
    const scrollDelta = window.innerHeight * 0.75;
    window.scrollBy({
      top: scrollDelta,
      behavior: 'smooth'
    });

    // 4. Sayfa sonu kontrolü
    const currentScroll = window.scrollY + window.innerHeight;
    const maxScroll = document.documentElement.scrollHeight;

    // Eğer sayfa sonuna geldiysek ve 4 döngü boyunca yeni içerik yüklenmediyse
    if (Math.abs(currentScroll - maxScroll) < 120) {
      state.sameBottomCount++;
      if (state.sameBottomCount >= 4) {
        stopScanning();
        updateStatusUI('Sayfa Sonu', '');
      }
    } else {
      state.sameBottomCount = 0;
    }
  }

  /**
   * Arayüzdeki listeye tek bir ürün kartı ekler
   */
  function addProductToUI(prod) {
    const emptyState = document.getElementById('ty-empty-state');
    if (emptyState) {
      emptyState.remove();
    }

    const list = document.getElementById('ty-product-list');
    const item = document.createElement('div');
    item.className = 'ty-product-item';

    const fallbackImg = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="44" height="58" fill="%23e2e8f0"><rect width="100%" height="100%"/></svg>';

    item.innerHTML = `
      <img class="ty-product-img" src="${prod.imageUrl || fallbackImg}" alt="" onerror="this.src='${fallbackImg}'" />
      <div class="ty-product-info">
        <div class="ty-product-brand">${prod.brand || 'GENEL MARKA'}</div>
        <div class="ty-product-title" title="${escapeHtml(prod.title)}">${escapeHtml(prod.title)}</div>
        <div class="ty-product-meta">
          <span class="ty-product-price">${escapeHtml(prod.price || '-')}</span>
          <a class="ty-product-link" href="${prod.url}" target="_blank" rel="noopener">Ürüne Git ↗</a>
        </div>
      </div>
    `;

    // Yeni ürünleri en üste ekle
    list.insertBefore(item, list.firstChild);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Mesaj dinleyici (Popup veya background script'ten gelebilecek komutlar)
  chrome.runtime?.onMessage?.addListener((request, sender, sendResponse) => {
    if (request.action === 'PING') {
      sendResponse({ status: 'OK' });
    } else if (request.action === 'OPEN_PANEL') {
      const panel = document.getElementById('ty-hunter-panel');
      const badge = document.getElementById('ty-hunter-minimized-badge');
      if (panel) panel.style.display = 'flex';
      if (badge) badge.style.display = 'none';
      sendResponse({ status: 'OPENED' });
    } else if (request.action === 'START_SCAN') {
      startScanning();
      sendResponse({ status: 'STARTED' });
    }
  });

  // Sayfa yüklendiğinde paneli başlat
  createUI();
})();

