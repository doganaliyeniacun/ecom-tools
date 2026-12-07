/**
 * E-Ticaret & Reklam Avcısı - Birleşik Popup Controller
 * Aktif sekmeye göre Trendyol Avcısı veya Meta Ad Spy modülünü öne çıkarır.
 */

const META_KEYWORDS_KEY = 'masfMyFilterKeywords';
const TRENDYOL_BESTSELLER_URL =
  'https://www.trendyol.com/cok-satanlar?categoryId=144835&type=bestSeller&webGenderId=1';
const META_ADS_LIBRARY_URL =
  'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=TR&media_type=all';

document.addEventListener('DOMContentLoaded', async () => {
  // Sekme düğmeleri ve paneller
  const tabButtons = document.querySelectorAll('.module-tab');
  const panels = {
    trendyol: document.getElementById('panel-trendyol'),
    meta: document.getElementById('panel-meta'),
  };

  function switchTab(tabName) {
    tabButtons.forEach((btn) => {
      const isSelected = btn.dataset.tab === tabName;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
    Object.entries(panels).forEach(([key, panel]) => {
      if (panel) {
        panel.classList.toggle('is-active', key === tabName);
      }
    });
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Aktif sekmeyi sorgula
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeUrl = (activeTab && activeTab.url) || '';
  const isTrendyol = activeUrl.includes('trendyol.com');
  const isMetaAdLibrary =
    activeUrl.includes('facebook.com/ads/library') ||
    activeUrl.includes('web.facebook.com/ads/library');

  // Aktif sayfaya göre uygun modül sekmesini otomatik seç
  if (isMetaAdLibrary) {
    switchTab('meta');
  } else {
    switchTab('trendyol');
  }

  // --- 1. TRENDYOL MODÜLÜ ---
  const tyIndicator = document.getElementById('ty-status-indicator');
  const tyTitle = document.getElementById('ty-status-title');
  const tyDesc = document.getElementById('ty-status-desc');
  const btnOpenPanel = document.getElementById('btn-open-panel');
  const btnViewResults = document.getElementById('btn-view-results');
  const btnGoBestseller = document.getElementById('btn-go-bestseller');

  if (chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(['lastScrapedProducts'], (result) => {
      if (result.lastScrapedProducts && result.lastScrapedProducts.length > 0) {
        btnViewResults.style.display = 'inline-flex';
        btnViewResults.textContent = `🖼️ Sonuçları Ayrı Sayfada Aç (${result.lastScrapedProducts.length} Ürün)`;
      }
    });
  }

  btnViewResults.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('results/results.html') });
    window.close();
  });

  if (isTrendyol) {
    tyIndicator.className = 'status-indicator ready';
    tyTitle.textContent = 'Trendyol Açık';
    tyDesc.textContent = 'Sayfa üzerinde Genel Marka Avcısı paneli etkin.';
    btnOpenPanel.textContent = '🚀 Paneli Aç / Göster';
  } else {
    tyIndicator.className = 'status-indicator warning';
    tyTitle.textContent = 'Trendyol Açık Değil';
    tyDesc.textContent = 'Taramayı başlatmak için Trendyol sayfasına gidin.';
    btnOpenPanel.textContent = '🌐 Trendyol Hedef Kategoriyi Aç';
  }

  btnOpenPanel.addEventListener('click', async () => {
    if (isTrendyol) {
      try {
        await chrome.tabs.sendMessage(activeTab.id, { action: 'OPEN_PANEL' });
        window.close();
      } catch {
        chrome.tabs.reload(activeTab.id);
        window.close();
      }
    } else {
      chrome.tabs.create({ url: TRENDYOL_BESTSELLER_URL });
      window.close();
    }
  });

  btnGoBestseller.addEventListener('click', () => {
    chrome.tabs.create({ url: TRENDYOL_BESTSELLER_URL });
    window.close();
  });

  // --- 2. META AD SPY MODÜLÜ ---
  const metaIndicator = document.getElementById('meta-status-indicator');
  const metaTitle = document.getElementById('meta-status-title');
  const metaDesc = document.getElementById('meta-status-desc');
  const metaStatsBox = document.getElementById('meta-live-stats');
  const metaStatTotal = document.getElementById('meta-stat-total');
  const metaStatVisible = document.getElementById('meta-stat-visible');
  const metaStatShopify = document.getElementById('meta-stat-shopify');
  const btnOpenMeta = document.getElementById('btn-open-meta');
  const btnMetaFocusSettings = document.getElementById('btn-meta-focus-settings');
  const kwInput = document.getElementById('popup-meta-keywords');
  const kwCountBadge = document.getElementById('popup-meta-kw-count');
  const kwSaveBtn = document.getElementById('btn-meta-kw-save');
  const kwClearBtn = document.getElementById('btn-meta-kw-clear');
  const kwFeedback = document.getElementById('popup-meta-kw-feedback');

  function setKeywordFeedback(msg) {
    kwFeedback.textContent = msg;
    if (msg) {
      setTimeout(() => {
        if (kwFeedback.textContent === msg) {
          kwFeedback.textContent = '';
        }
      }, 2200);
    }
  }

  function renderKeywords(keywords) {
    const list = Array.isArray(keywords) ? keywords : [];
    kwInput.value = list.join(', ');
    kwCountBadge.textContent = String(list.length);
  }

  if (chrome.storage && chrome.storage.local) {
    chrome.storage.local.get([META_KEYWORDS_KEY], (result) => {
      renderKeywords(result[META_KEYWORDS_KEY]);
    });
  }

  function saveKeywords() {
    const parsed = kwInput.value
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const unique = [...new Set(parsed)];
    chrome.storage.local.set({ [META_KEYWORDS_KEY]: unique }, () => {
      renderKeywords(unique);
      setKeywordFeedback(`Kaydedildi (${unique.length} kelime).`);
    });
  }

  kwSaveBtn.addEventListener('click', saveKeywords);
  kwInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveKeywords();
    }
  });
  kwClearBtn.addEventListener('click', () => {
    chrome.storage.local.set({ [META_KEYWORDS_KEY]: [] }, () => {
      renderKeywords([]);
      setKeywordFeedback('Kelimeler temizlendi.');
    });
  });

  if (isMetaAdLibrary) {
    metaIndicator.className = 'status-indicator ready';
    metaTitle.textContent = 'Meta Reklam Kütüphanesi Açık';
    metaDesc.textContent = 'Filtre çubuğu sayfa üzerinde aktif çalışıyor.';
    btnOpenMeta.textContent = '🔄 Yeni Sekmede Ads Library Aç';
    btnMetaFocusSettings.style.display = 'inline-flex';

    try {
      const liveStatus = await chrome.tabs.sendMessage(activeTab.id, {
        action: 'MASF_GET_STATUS',
      });
      if (liveStatus && liveStatus.ok) {
        metaStatsBox.style.display = 'grid';
        metaStatTotal.textContent = String(liveStatus.totalCards ?? 0);
        metaStatVisible.textContent = String(liveStatus.visibleCount ?? 0);
        metaStatShopify.textContent = String(liveStatus.shopifyCount ?? 0);
      }
    } catch {
      // Content script henüz hazır değilse canlı istatistik gizli kalır
    }
  } else {
    metaIndicator.className = 'status-indicator warning';
    metaTitle.textContent = 'Meta Ad Library Açık Değil';
    metaDesc.textContent = 'Kullanmak için Facebook Reklam Kütüphanesini açın.';
    btnOpenMeta.textContent = '🕵️ Meta Reklam Kütüphanesini Aç';
  }

  btnOpenMeta.addEventListener('click', () => {
    chrome.tabs.create({ url: META_ADS_LIBRARY_URL });
    window.close();
  });

  btnMetaFocusSettings.addEventListener('click', async () => {
    try {
      await chrome.tabs.sendMessage(activeTab.id, { action: 'MASF_OPEN_SETTINGS' });
      window.close();
    } catch {
      chrome.tabs.reload(activeTab.id);
      window.close();
    }
  });
});
