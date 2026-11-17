/**
 * Trendyol Genel Marka Avcısı - Background Service Worker (Manifest V3)
 * Arka planda ürünün satıcı bilgilerini mesafeli satış sözleşmesinden çeker.
 */

try {
  importScripts('utils/seller-parser.js');
} catch (e) {
  console.warn('seller-parser importScripts uyarısı:', e);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'FETCH_SELLER_INFO') {
    handleFetchSellerInfo(message)
      .then(result => sendResponse(result))
      .catch(err => {
        console.error('FETCH_SELLER_INFO Hatası:', err);
        sendResponse({
          success: false,
          error: err.message || 'Bilinmeyen bir hata oluştu.'
        });
      });
    return true; // Asenkron yanıt için kanalı açık tut
  }

  if (message.action === 'OPEN_CHECKOUT') {
    chrome.tabs.create({ url: 'https://www.trendyol.com/sepetim/odeme', active: true });
    sendResponse({ success: true });
    return true;
  }

  if (message.action === 'OPEN_LOGIN') {
    chrome.tabs.create({ url: 'https://www.trendyol.com/giris', active: true });
    sendResponse({ success: true });
    return true;
  }
});

/**
 * Ürünü arka planda (kullanıcı görmeden) sepete ekler, ödeme sayfasına gider ve
 * mesafeli satış sözleşmesinden satıcı bilgilerini ayıklar.
 * @param {Object} data - { productUrl, productId, productTitle }
 * @returns {Promise<Object>}
 */
async function handleFetchSellerInfo(data) {
  const { productUrl } = data;
  if (!productUrl) {
    throw new Error('Ürün bağlantısı bulunamadı.');
  }

  let tabId = null;

  try {
    // 1. Arka planda pasif (active: false) bir sekme aç
    const tab = await chrome.tabs.create({
      url: productUrl,
      active: false
    });
    tabId = tab.id;

    // 2. Ürün sayfasının yüklenmesini bekle
    await waitForTabComplete(tabId, 25000);

    // 3. Ürün sayfasında "Sepete Ekle" tıkla
    const addBasketResult = await executeScriptWithTimeout(tabId, async () => {
      // Çerez veya bildirim kutusu varsa kapat
      const cookieBtn = document.querySelector('#onetrust-accept-btn-handler, [id*="cookie-accept"], .cookie-policy-close');
      if (cookieBtn) {
        try { cookieBtn.click(); } catch (_) {}
      }

      // Varsa beden/numara seçimi yap (ilk uygun seçeneği seç)
      const sizeItems = Array.from(document.querySelectorAll('.sp-itm:not(.so), .variant-picker-item:not(.out-of-stock), [data-testid="size-variant-picker"] button:not([disabled])'));
      const selected = document.querySelector('.sp-itm.selected, .variant-picker-item.selected');
      if (sizeItems.length > 0 && !selected) {
        sizeItems[0].click();
        await new Promise(r => setTimeout(r, 400));
      }

      // "Sepete Ekle" butonunu bul
      const buttons = Array.from(document.querySelectorAll('button, div[role="button"], a[role="button"]'));
      const addBtn = buttons.find(b => {
        const text = (b.textContent || '').trim().toLocaleLowerCase('tr-TR');
        const className = (b.className || '').toString().toLocaleLowerCase('tr-TR');
        return (text.includes('sepete ekle') || className.includes('add-to-basket')) && !b.disabled;
      });

      if (!addBtn) {
        return { success: false, error: 'Sepete Ekle butonu sayfada bulunamadı (Ürün tükenmiş veya yüklenememiş olabilir).' };
      }

      addBtn.click();
      await new Promise(r => setTimeout(r, 1800));
      return { success: true };
    });

    if (!addBasketResult || !addBasketResult.success) {
      throw new Error(addBasketResult?.error || 'Ürün sepete eklenemedi.');
    }

    // 4. Ödeme sayfasına git: https://www.trendyol.com/sepetim/odeme
    await chrome.tabs.update(tabId, { url: 'https://www.trendyol.com/sepetim/odeme' });
    await waitForTabComplete(tabId, 25000);

    // 5. Sekme yönlendirmesini kontrol et (Giriş yapılmamışsa /giris sayfasına atar)
    const currentTab = await chrome.tabs.get(tabId);
    if (currentTab.url && (currentTab.url.includes('/giris') || currentTab.url.includes('/login') || currentTab.url.includes('auth.trendyol.com'))) {
      return {
        success: false,
        notLoggedIn: true,
        error: 'Trendyol hesabınıza giriş yapılmamış. Sözleşme ve satıcı bilgilerine erişebilmek için lütfen Trendyol hesabınıza giriş yapın.'
      };
    }

    // 6. Ödeme sayfasında mesafeli satış sözleşmesini bul ve aç
    const contractResult = await executeScriptWithTimeout(tabId, async () => {
      const hasContractData = (txt) => {
        if (!txt) return false;
        const lower = txt.toLocaleLowerCase('tr-TR');
        return lower.includes('satıcı bilgileri') || (lower.includes('ticaret unvanı') && lower.includes('mersis'));
      };

      // 1. Zaten DOM'da mevcut mu?
      if (hasContractData(document.body.innerText)) {
        return { success: true, text: document.body.innerText };
      }

      // 2. "Mesafeli Satış Sözleşmesi" veya "Ön Bilgilendirme" tetikleyicisini bul
      const allClickable = Array.from(document.querySelectorAll('a, button, span, p, label'));
      const contractLinks = allClickable.filter(el => {
        const t = (el.textContent || '').toLocaleLowerCase('tr-TR');
        return (t.includes('mesafeli') && (t.includes('sözleşme') || t.includes('sozlesme'))) ||
               t.includes('ön bilgilendirme') ||
               t.includes('on bilgilendirme');
      });

      if (contractLinks.length > 0) {
        const targetLink = contractLinks.find(el => el.tagName === 'A' || el.tagName === 'BUTTON') || contractLinks[0];
        targetLink.click();

        // Modalın DOM'a düşmesini bekle (maksimum 4 saniye)
        for (let i = 0; i < 20; i++) {
          await new Promise(r => setTimeout(r, 200));

          const modals = document.querySelectorAll('div[class*="modal" i], div[class*="dialog" i], div[class*="popup" i], div[role="dialog"]');
          for (const modal of modals) {
            if (hasContractData(modal.innerText)) {
              return { success: true, text: modal.innerText };
            }
          }

          if (hasContractData(document.body.innerText)) {
            return { success: true, text: document.body.innerText };
          }
        }
      }

      // 3. Fallback: Iframe kontrolü
      const iframes = document.querySelectorAll('iframe');
      for (const f of iframes) {
        try {
          const doc = f.contentDocument || f.contentWindow.document;
          if (doc && hasContractData(doc.body.innerText)) {
            return { success: true, text: doc.body.innerText };
          }
        } catch (e) {
          // Cross-origin
        }
      }

      // 4. Fallback: Sayfadaki JSON veya script tagleri
      for (const s of document.querySelectorAll('script')) {
        if (hasContractData(s.textContent)) {
          return { success: true, text: s.textContent };
        }
      }

      return {
        success: false,
        error: 'Ödeme sayfasında Mesafeli Satış Sözleşmesi bağlantısı veya metni bulunamadı.'
      };
    });

    if (!contractResult || !contractResult.success) {
      throw new Error(contractResult?.error || 'Sözleşme metnine ulaşılamadı.');
    }

    // 7. SellerParser ile bilgileri ayrıştır
    const parser = self.SellerParser || globalThis.SellerParser;
    if (!parser) {
      throw new Error('SellerParser kütüphanesi yüklenemedi.');
    }

    const parsed = parser.parse(contractResult.text);
    if (!parsed.success) {
      throw new Error('Sözleşme bulundu ancak satıcı bilgileri ayrıştırılamadı.');
    }

    return {
      success: true,
      seller: parsed.seller,
      rawSection: parsed.rawSection,
      rawContract: contractResult.text
    };

  } finally {
    // İşlem bittiğinde arka planda açılan geçici sekmeyi kesinlikle kapat
    if (tabId !== null) {
      try {
        await chrome.tabs.remove(tabId);
      } catch (e) {
        // Sekme zaten kapatılmış olabilir
      }
    }
  }
}

/**
 * Belirtilen sekmenin yüklenmesini bekler.
 */
function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    let timeoutId = null;

    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(listener);
      if (timeoutId) clearTimeout(timeoutId);
    };

    const listener = (updatedTabId, changeInfo, tab) => {
      if (updatedTabId === tabId) {
        const url = (tab && tab.url) || '';
        if (changeInfo.status === 'complete' && url.includes('trendyol.com')) {
          cleanup();
          setTimeout(resolve, 800);
        }
      }
    };

    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error('Sayfa yüklenirken zaman aşımı oluştu.'));
    }, timeoutMs);

    chrome.tabs.onUpdated.addListener(listener);

    // Sekmenin şu anki durumunu kontrol et
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        cleanup();
        reject(chrome.runtime.lastError);
      } else if (tab && tab.status === 'complete' && tab.url && tab.url.includes('trendyol.com')) {
        cleanup();
        setTimeout(resolve, 800);
      }
    });
  });
}

/**
 * Sekme içinde executeScript çalıştırır ve sonucu döner.
 */
async function executeScriptWithTimeout(tabId, func) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func
  });
  if (results && results.length > 0) {
    return results[0].result;
  }
  return null;
}
