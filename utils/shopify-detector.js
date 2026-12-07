/**
 * Meta Ad Spy & Filter — Shopify Detector & Media Downloader
 *
 * Hedef domainlere CORS kısıtlaması olmadan fetch atarak Shopify altyapısını
 * tespit eder, sonuçları Map tabanlı önbellekte tutar ve medya indirmelerini yönetir.
 */

const ShopifyDetector = (() => {
  const FETCH_TIMEOUT_MS = 8500;
  const MAX_CACHE_ENTRIES = 1500;

  /** @type {Map<string, { isShopify: boolean, checkedAt: number }>} */
  const domainCache = new Map();

  /** @type {Map<string, Promise<boolean>>} */
  const inFlightChecks = new Map();

  const SHOPIFY_HTML_SIGNATURES = [
    'cdn.shopify.com',
    'Shopify.theme',
    'Shopify.shop',
    'myshopify.com',
    'window.Shopify',
    'shopifysvc.com',
    'shopify-section',
    'shopify-payment-button',
    'data-shopify',
  ];

  /**
   * Domain adını normalize ederek önbellek anahtarı üretir.
   * @param {string} rawDomain
   * @returns {string}
   */
  function normalizeDomain(rawDomain) {
    return String(rawDomain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
  }

  /**
   * Önbellek boyutunu sınırlı tutmak için en eski kaydı temizler.
   */
  function enforceCacheLimit() {
    if (domainCache.size < MAX_CACHE_ENTRIES) {
      return;
    }
    const oldestKey = domainCache.keys().next().value;
    if (oldestKey) {
      domainCache.delete(oldestKey);
    }
  }

  /**
   * Verilen URL'ye zaman aşımı korumalı fetch isteği atar ve Shopify imzalarını arar.
   * @param {string} targetUrl
   * @returns {Promise<boolean>}
   */
  async function probeUrlForShopify(targetUrl) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: controller.signal,
      });

      // Shopify mağazaları yanıt başlıklarında x-shopid veya x-shopify-stage döndürür.
      if (
        response.headers.get('x-shopid') ||
        response.headers.get('x-shopify-stage') ||
        (response.headers.get('x-powered-by') || '').toLowerCase().includes('shopify')
      ) {
        return true;
      }

      if (response.url && response.url.toLowerCase().includes('myshopify.com')) {
        return true;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        return false;
      }

      const html = await response.text();
      const htmlLower = html.toLowerCase();

      return SHOPIFY_HTML_SIGNATURES.some((sig) => {
        return html.includes(sig) || htmlLower.includes(sig.toLowerCase());
      });
    } catch {
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Bir domainin Shopify kullanıp kullanmadığını önbellek ve eşzamanlı istek
   * tekilleştirmesi (deduplication) ile kontrol eder.
   * @param {string} rawDomain
   * @returns {Promise<boolean>}
   */
  async function checkShopifyDomain(rawDomain) {
    const domain = normalizeDomain(rawDomain);
    if (!domain) {
      return false;
    }

    if (domain.endsWith('.myshopify.com') || domain === 'myshopify.com') {
      domainCache.set(domain, { isShopify: true, checkedAt: Date.now() });
      return true;
    }

    const cached = domainCache.get(domain);
    if (cached) {
      return cached.isShopify;
    }

    const existingPromise = inFlightChecks.get(domain);
    if (existingPromise) {
      return existingPromise;
    }

    const checkPromise = (async () => {
      let isShopify = await probeUrlForShopify(`https://${domain}`);

      // HTTPS başarısız olursa www ön eki olacak şekilde yedek deneme
      if (!isShopify && !domain.startsWith('www.')) {
        isShopify = await probeUrlForShopify(`https://www.${domain}`);
      }

      enforceCacheLimit();
      domainCache.set(domain, {
        isShopify,
        checkedAt: Date.now(),
      });
      inFlightChecks.delete(domain);
      return isShopify;
    })();

    inFlightChecks.set(domain, checkPromise);
    return checkPromise;
  }

  /**
   * Medya URL'lerini Chrome Downloads API üzerinden klasörlü şekilde indirir.
   * @param {Array<{ url: string, filename: string }>} items
   * @returns {Promise<{ started: number, failed: number }>}
   */
  async function downloadMediaItems(items) {
    let started = 0;
    let failed = 0;

    for (const item of items) {
      if (!item || !item.url) {
        continue;
      }
      try {
        await chrome.downloads.download({
          url: item.url,
          filename: item.filename,
          conflictAction: 'uniquify',
          saveAs: false,
        });
        started += 1;
      } catch {
        failed += 1;
      }
    }

    return { started, failed };
  }

  return {
    normalizeDomain,
    checkShopifyDomain,
    downloadMediaItems,
  };
})();

if (typeof self !== 'undefined') {
  self.ShopifyDetector = ShopifyDetector;
}
if (typeof globalThis !== 'undefined') {
  globalThis.ShopifyDetector = ShopifyDetector;
}
