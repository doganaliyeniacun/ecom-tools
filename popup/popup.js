/**
 * Trendyol Genel Marka Avcısı - Popup Controller
 */

document.addEventListener('DOMContentLoaded', async () => {
  const statusIndicator = document.getElementById('status-indicator');
  const statusTitle = document.getElementById('status-title');
  const statusDesc = document.getElementById('status-desc');
  const btnOpenPanel = document.getElementById('btn-open-panel');
  const btnViewResults = document.getElementById('btn-view-results');
  const btnGoBestseller = document.getElementById('btn-go-bestseller');

  // Kaydedilmiş ürün varsa "Sonuçları Ayrı Sayfada Aç" butonunu göster
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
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

  // Varsayılan hedef bağlantı
  const defaultTargetUrl = 'https://www.trendyol.com/cok-satanlar?categoryId=144835&type=bestSeller&webGenderId=1';

  // Aktif sekmeyi kontrol et
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isTrendyol = activeTab && activeTab.url && activeTab.url.includes('trendyol.com');

  if (isTrendyol) {
    statusIndicator.className = 'status-indicator ready';
    statusTitle.textContent = 'Trendyol Açık';
    statusDesc.textContent = 'Sayfa üzerinde Genel Marka Avcısı paneli etkin.';
    btnOpenPanel.textContent = '🚀 Paneli Aç / Göster';
  } else {
    statusIndicator.className = 'status-indicator warning';
    statusTitle.textContent = 'Trendyol Açık Değil';
    statusDesc.textContent = 'Uygulamayı kullanmak için Trendyol sayfasına gidin.';
    btnOpenPanel.textContent = '🌐 Hedef Kategoriyi Aç';
  }

  btnOpenPanel.addEventListener('click', async () => {
    if (isTrendyol) {
      // Content script'e paneli açma mesajı gönder
      try {
        await chrome.tabs.sendMessage(activeTab.id, { action: 'OPEN_PANEL' });
        window.close(); // Popup'ı kapat
      } catch {
        // Eğer content script henüz yüklenmemişse sayfayı yenile veya scripti inject et
        chrome.tabs.reload(activeTab.id);
        window.close();
      }
    } else {
      chrome.tabs.create({ url: defaultTargetUrl });
      window.close();
    }
  });

  btnGoBestseller.addEventListener('click', () => {
    chrome.tabs.create({ url: defaultTargetUrl });
    window.close();
  });
});

