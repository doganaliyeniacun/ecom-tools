/**
 * Trendyol Genel Marka Avcısı - Background Service Worker (Manifest V3)
 * Arka planda sepeti temizler, ürünün kendi resmi satıcısını tespit edip
 * sepete ekler ve ödeme sayfasındaki sözleşmeden o satıcının yasal MERSİS/Adres/VKN verilerini çeker.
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

  if (message.action === 'RELOAD_EXTENSION') {
    chrome.runtime.reload();
    sendResponse({ success: true });
    return true;
  }
});

/**
 * Ürünü arka planda (kullanıcı görmeden) açar:
 * 1. Önce sepet sayfasını açıp varsa eski ürünleri temizler (eski satıcıların karışmasını kesin olarak önler).
 * 2. Hedef ürünü açıp sepete ekler ve mağaza ipucunu yakalar.
 * 3. Ödeme sayfasına gidip yalnızca bu ürüne ait Mesafeli Satış Sözleşmesi metnini ve satıcı detaylarını ayıklar.
 * @param {Object} data - { productUrl, productId, productTitle }
 * @returns {Promise<Object>}
 */
async function handleFetchSellerInfo(data) {
  const { productUrl, productTitle } = data;
  if (!productUrl) {
    throw new Error('Ürün bağlantısı bulunamadı.');
  }

  let tabId = null;

  try {
    // 1. Arka planda sepet sayfasını aç ve gerçekten yüklenene kadar bekle
    const tab = await createTabAndWait('https://www.trendyol.com/sepetim', 25000);
    tabId = tab.id;

    // 2. Sepetteki tüm eski ürünleri temizle (farklı satıcıların karışmasını engeller)
    await executeScriptWithTimeout(tabId, async () => {
      // Çerez uyarısını kapat (varsa)
      const cookieBtn = document.querySelector('#onetrust-accept-btn-handler, [id*="cookie-accept"], .cookie-policy-close');
      if (cookieBtn) {
        try { cookieBtn.click(); } catch (_) {}
      }

      // Sepetteki tüm eski ürünleri tek tek kaldır
      for (let attempt = 0; attempt < 12; attempt++) {
        const isEmpty = document.querySelector('.pb-empty-basket, [class*="empty-basket" i], [class*="emptyBasket" i]') ||
                        (document.body && /sepetinizde ürün bulunmamaktadır/i.test(document.body.innerText)) ||
                        (document.body && /sepetinde ürün bulunmamaktadır/i.test(document.body.innerText));

        if (isEmpty) {
          break;
        }

        const removeButtons = Array.from(document.querySelectorAll(
          'button.checkout-saving-remove-button, .pb-basket-item button[class*="trash" i], .pb-basket-item .i-trash, [class*="basket-item"] button[class*="remove" i], [class*="basketItem"] button[class*="delete" i], button[aria-label*="sil" i]'
        ));

        let targetBtn = removeButtons[0];
        if (!targetBtn) {
          const trashIcon = document.querySelector('.pb-basket-item .i-trash, [class*="trash" i]');
          if (trashIcon) {
            targetBtn = trashIcon.closest('button') || trashIcon;
          }
        }

        if (!targetBtn || document.querySelectorAll('.pb-basket-item').length === 0) {
          break;
        }

        targetBtn.click();
        await new Promise(r => setTimeout(r, 350));

        // Onay modalı butonunu bul ("Sepetten Sil" / "Sil" / "Evet")
        const confirmButtons = Array.from(document.querySelectorAll(
          'div[class*="modal" i] button, div[role="dialog"] button, .ty-modal button, button[class*="confirm" i], button[class*="btn" i]'
        ));
        const confirmBtn = confirmButtons.find(b => {
          const text = (b.textContent || '').trim().toLocaleLowerCase('tr-TR');
          return text === 'sepetten sil' || text === 'sil' || text.includes('sepetten sil') || text === 'evet';
        });

        if (confirmBtn && confirmBtn !== targetBtn) {
          confirmBtn.click();
          await new Promise(r => setTimeout(r, 500));
        }

        await new Promise(r => setTimeout(r, 400));
      }
    });

    // 3. Hedef ürün sayfasına git ve sayfanın yüklenmesini bekle
    await navigateTabAndWait(tabId, productUrl, 25000);

    // 4. Ürünü sepete ekle ve mağaza ipucunu al
    const addBasketResult = await executeScriptWithTimeout(tabId, async () => {
      // Çerez bildirimini kapat
      const cookieBtn = document.querySelector('#onetrust-accept-btn-handler, [id*="cookie-accept"], .cookie-policy-close');
      if (cookieBtn) {
        try { cookieBtn.click(); } catch (_) {}
      }

      // Satıcı mağaza adını yakala
      let merchantHint = '';
      try {
        const link = document.querySelector('a[href*="/magaza/profil/"], a.merchant-text, .seller-container a');
        if (link) merchantHint = link.textContent.trim();
      } catch (_) {}

      // Varsa beden/numara seçimi yap (ilk uygun seçeneği seç)
      const sizeItems = Array.from(document.querySelectorAll(
        '.sp-itm:not(.so), .variant-picker-item:not(.out-of-stock), [data-testid="size-variant-picker"] button:not([disabled]), .variants-wrapper button:not([disabled])'
      ));
      const selected = document.querySelector('.sp-itm.selected, .variant-picker-item.selected, [aria-selected="true"]');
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
        return { success: false, error: 'Sepete Ekle butonu sayfada bulunamadı (Ürün tükenmiş olabilir).' };
      }

      // React synthetic ve DOM click
      const clickEvt = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
      addBtn.dispatchEvent(clickEvt);
      addBtn.click();

      await new Promise(r => setTimeout(r, 1800));
      return { success: true, merchantHint };
    });

    if (!addBasketResult || !addBasketResult.success) {
      throw new Error(addBasketResult?.error || 'Ürün sepete eklenemedi.');
    }

    // 5. Ödeme sayfasına git: https://www.trendyol.com/sepetim/odeme
    await navigateTabAndWait(tabId, 'https://www.trendyol.com/sepetim/odeme', 25000);

    // 6. Sekme yönlendirmesini kontrol et (Giriş yapılmamışsa /giris sayfasına atar)
    const currentTab = await chrome.tabs.get(tabId);
    if (currentTab.url && (currentTab.url.includes('/giris') || currentTab.url.includes('/login') || currentTab.url.includes('auth.trendyol.com'))) {
      return {
        success: false,
        notLoggedIn: true,
        error: 'Trendyol hesabınıza giriş yapılmamış. Mesafeli Satış Sözleşmesi ve satıcı verileri için lütfen önce Trendyol hesabınıza giriş yapın.'
      };
    }

    // 7. Ödeme sayfasında mesafeli satış sözleşmesini bul ve aç
    const contractResult = await executeScriptWithTimeout(tabId, async () => {
      const hasContractData = (str) => {
        if (!str || str.length < 50) return false;
        const s = str.toLocaleLowerCase('tr-TR');
        return s.includes('satıcı bilgileri') || s.includes('satici bilgileri') || (s.includes('mesafeli') && s.includes('sözleşme'));
      };

      // 1. Doğrudan sayfada sözleşme metni açık mı kontrol et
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

        // Modalın DOM'a düşmesini bekle (maksimum 5 saniye)
        for (let i = 0; i < 25; i++) {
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

      // 4. Fallback: Sayfadaki script tagleri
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

    // 8. SellerParser ile bilgileri ayrıştır (hedef mağaza ve ürün bilgisiyle akıllı eşleştirme)
    const parser = self.SellerParser || globalThis.SellerParser;
    if (!parser) {
      throw new Error('SellerParser kütüphanesi yüklenemedi.');
    }

    const targetHint = {
      name: addBasketResult.merchantHint || '',
      title: productTitle || ''
    };

    const parsed = parser.parse(contractResult.text, targetHint);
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
    // İşlem bittiğinde arka planda açılan geçici sekmeyi kapat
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
 * Sekme oluşturur ve ilk yükleme tamamlanana kadar bekler.
 */
function createTabAndWait(url, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    let timeoutId = null;

    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(onUpdate);
      if (timeoutId) clearTimeout(timeoutId);
    };

    const onUpdate = (tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && tab && tab.url && tab.url.includes('trendyol.com')) {
        cleanup();
        setTimeout(() => resolve(tab), 1200);
      }
    };

    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(`Zaman aşımı: Sekme açılamadı (${url})`));
    }, timeoutMs);

    chrome.tabs.create({ url, active: false }, (tab) => {
      if (chrome.runtime.lastError) {
        cleanup();
        reject(chrome.runtime.lastError);
        return;
      }
      chrome.tabs.onUpdated.addListener(onUpdate);
    });
  });
}

/**
 * Mevcut sekmede URL günceller ve sayfa GERÇEKTEN yüklenene kadar bekler.
 */
function navigateTabAndWait(tabId, targetUrl, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    let timeoutId = null;

    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(listener);
      if (timeoutId) clearTimeout(timeoutId);
    };

    const listener = (updatedTabId, changeInfo, tab) => {
      if (updatedTabId === tabId) {
        if (changeInfo.status === 'complete') {
          const url = (tab && tab.url) || '';
          if (url.includes('trendyol.com')) {
            cleanup();
            setTimeout(() => resolve(tab), 1200);
          }
        }
      }
    };

    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(`Zaman aşımı: Sayfa yüklenemedi (${targetUrl})`));
    }, timeoutMs);

    chrome.tabs.onUpdated.addListener(listener);

    chrome.tabs.update(tabId, { url: targetUrl }, () => {
      if (chrome.runtime.lastError) {
        cleanup();
        reject(chrome.runtime.lastError);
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
