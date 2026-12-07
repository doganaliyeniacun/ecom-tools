/**
 * Meta Ad Spy & Filter — Content Script (Manifest V3)
 *
 * Meta Reklam Kütüphanesi (facebook.com/ads/library) arayüzüne kontrol çubuğu
 * enjekte eder, reklam kartlarını yapısal DOM hiyerarşisi ile analiz eder,
 * Shopify mağazalarını işaretler ve AND mantığıyla filtreleme uygular.
 */

(() => {
  'use strict';

  if (window.__MASF_LOADED__) {
    return;
  }
  window.__MASF_LOADED__ = true;

  const STORAGE_KEYS = {
    MY_FILTER_KEYWORDS: 'masfMyFilterKeywords',
    TAB_STATE: 'masfTabFilterState',
  };

  const DURATION_OPTIONS = [
    { id: '3w', label: '3 Weeks Active', days: 21 },
    { id: '2w', label: '2 Weeks Active', days: 14 },
    { id: '1w', label: '1 Week Active', days: 7 },
    { id: '3d', label: '3 Days Active', days: 3 },
  ];

  const MONTH_MAP = {
    // Türkçe aylar (kısa ve tam)
    oca: 0, ocak: 0,
    sub: 1, şub: 1, subat: 1, şubat: 1,
    mar: 2, mart: 2,
    nis: 3, nisan: 3,
    may: 4, mayis: 4, mayıs: 4,
    haz: 5, haziran: 5,
    tem: 6, temmuz: 6,
    agu: 7, ağu: 7, agustos: 7, ağustos: 7,
    eyl: 8, eylul: 8, eylül: 8,
    eki: 9, ekim: 9,
    kas: 10, kasim: 10, kasım: 10,
    ara: 11, aralik: 11, aralık: 11,
    // İngilizce aylar (kısa ve tam)
    jan: 0, january: 0,
    feb: 1, february: 1,
    march: 2,
    apr: 3, april: 3,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  };

  const LIBRARY_ID_REGEX = /(?:Kütüphane Kodu|Library ID)\s*:\s*([0-9]+)/i;
  const LIBRARY_ID_MARKER_REGEX = /(?:Kütüphane Kodu|Library ID)\s*:/i;
  const LIBRARY_ID_GLOBAL_REGEX = /(?:Kütüphane Kodu|Library ID)\s*:/gi;

  const state = {
    onlyShopify: false,
    myFilterEnabled: false,
    myFilterKeywords: [],
    activeDurationDays: null,
    isSettingsOpen: false,
    isDownloadMenuOpen: false,
  };

  /** @type {WeakMap<HTMLElement, { card: HTMLElement, libraryId: string, advertiser: string, startDateText: string, daysActive: number | null, targetUrl: string, domain: string, isShopify: boolean | null, shopifyChecked: boolean }>} */
  const cardDataMap = new WeakMap();

  /** @type {Set<HTMLElement>} */
  const trackedCards = new Set();

  let scanTimer = null;
  let lastUrl = location.href;
  let autoLoadActive = false;
  let autoLoadTimer = null;

  /**
   * Sekme içi filtre durumunu sessionStorage'a kaydeder (sayfa yenilemelerinde korunur).
   */
  function saveTabState() {
    try {
      sessionStorage.setItem(
        STORAGE_KEYS.TAB_STATE,
        JSON.stringify({
          onlyShopify: state.onlyShopify,
          myFilterEnabled: state.myFilterEnabled,
          activeDurationDays: state.activeDurationDays,
        })
      );
    } catch {
      // sessionStorage kısıtlı ortamlarda sessizce yoksayılır
    }
  }

  /**
   * Tarih nesnesini YYYY-MM-DD biçimine çevirir.
   * @param {Date} dateObj
   * @returns {string}
   */
  function formatLocalYyyyMmDd(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * Seçilen süre filtresine göre Meta Ad Library URL'sindeki start_date[max] parametresini günceller.
   * @param {number | null} days
   * @returns {{ targetUrl: string, needsNavigation: boolean }}
   */
  function buildDurationFilteredUrl(days) {
    const url = new URL(location.href);
    const currentMax = url.searchParams.get('start_date[max]') || '';

    if (days === null) {
      if (!url.searchParams.has('start_date[max]')) {
        return { targetUrl: location.href, needsNavigation: false };
      }
      url.searchParams.delete('start_date[max]');
      const cleanUrl = url.toString().replace(/start_date%5B(min|max)%5D/gi, 'start_date[$1]');
      return { targetUrl: cleanUrl, needsNavigation: true };
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    const cutoffStr = formatLocalYyyyMmDd(cutoffDate);

    if (currentMax === cutoffStr) {
      return { targetUrl: location.href, needsNavigation: false };
    }

    url.searchParams.set('start_date[max]', cutoffStr);
    const currentMin = url.searchParams.get('start_date[min]') || '';
    if (currentMin && currentMin > cutoffStr) {
      url.searchParams.set('start_date[min]', '');
    } else if (!url.searchParams.has('start_date[min]')) {
      url.searchParams.set('start_date[min]', '');
    }

    const cleanUrl = url.toString().replace(/start_date%5B(min|max)%5D/gi, 'start_date[$1]');
    return { targetUrl: cleanUrl, needsNavigation: true };
  }

  /**
   * Metni Türkçe karakter duyarsız karşılaştırmalar için normalize eder.
   * @param {string} text
   * @returns {string}
   */
  function normalizeText(text) {
    return String(text || '')
      .trim()
      .toLocaleLowerCase('tr-TR')
      .replace(/\s+/g, ' ');
  }

  /**
   * Sayfadaki "Filtreler" ve "Sırala" butonlarını sınıf isimlerinden bağımsız olarak bulur.
   * @returns {{ filtersBtn: HTMLElement | null, sortBtn: HTMLElement | null }}
   */
  function findToolbarButtons() {
    const candidates = document.querySelectorAll('[role="button"], button');
    let filtersBtn = null;
    let sortBtn = null;

    const filterRegex = /^(filtreler|filters)(\s*\(?\d+\)?)?$/i;
    const sortRegex = /^(sırala|sort(\s+by)?|sıralama ölçütü)(\s*:.*)?$/i;

    for (const el of candidates) {
      if (el.closest('#masf-control-bar')) {
        continue;
      }
      const text = normalizeText(el.textContent);
      const aria = normalizeText(el.getAttribute('aria-label'));

      if (
        !filtersBtn &&
        text.length <= 24 &&
        (filterRegex.test(text) || filterRegex.test(aria))
      ) {
        filtersBtn = el;
      } else if (
        !sortBtn &&
        text.length <= 40 &&
        (sortRegex.test(text) || sortRegex.test(aria))
      ) {
        sortBtn = el;
      }

      if (filtersBtn && sortBtn) {
        break;
      }
    }

    return { filtersBtn, sortBtn };
  }

  /**
   * İki DOM düğümünün en yakın ortak atasını bulur.
   * @param {HTMLElement} nodeA
   * @param {HTMLElement} nodeB
   * @returns {HTMLElement | null}
   */
  function findLowestCommonAncestor(nodeA, nodeB) {
    if (!nodeA || !nodeB) {
      return null;
    }
    const ancestors = new Set();
    let curr = nodeA;
    while (curr) {
      ancestors.add(curr);
      curr = curr.parentElement;
    }
    curr = nodeB;
    while (curr) {
      if (ancestors.has(curr)) {
        return curr;
      }
      curr = curr.parentElement;
    }
    return null;
  }

  /**
   * Kontrol çubuğunu "Filtreler" ve "Sırala" butonlarının hemen soluna yerleştirir.
   */
  function ensureControlBarMounted() {
    const { filtersBtn, sortBtn } = findToolbarButtons();
    const anchorBtn = filtersBtn || sortBtn;
    if (!anchorBtn) {
      return;
    }

    let bar = document.getElementById('masf-control-bar');
    if (!bar) {
      bar = buildControlBar();
    }

    // "Filtreler" ve "Sırala" butonlarını tutan ortak satır kapsayıcısını bul
    let rowContainer =
      filtersBtn && sortBtn
        ? findLowestCommonAncestor(filtersBtn, sortBtn)
        : anchorBtn.parentElement;

    if (!rowContainer) {
      return;
    }

    // rowContainer'ın doğrudan çocuklarından hangisi Filtreler butonunu sarıyor tespit et
    let targetChild = anchorBtn;
    while (targetChild.parentElement && targetChild.parentElement !== rowContainer) {
      targetChild = targetChild.parentElement;
    }

    // Eğer satır dikey veya çok dar bir kapsayıcıysa bir üst yatay flex satırına çık
    const rowStyle = window.getComputedStyle(rowContainer);
    if (
      rowStyle.display === 'block' &&
      rowContainer.parentElement &&
      window.getComputedStyle(rowContainer.parentElement).display.includes('flex')
    ) {
      targetChild = rowContainer;
      rowContainer = rowContainer.parentElement;
    }

    if (bar.parentElement === rowContainer && bar.nextElementSibling === targetChild) {
      return;
    }

    // Satırın taşmadan sığabilmesi için esnek sarma izni ver
    if (rowStyle.display.includes('flex') && rowStyle.flexWrap === 'nowrap') {
      rowContainer.style.flexWrap = 'wrap';
      rowContainer.style.gap = rowContainer.style.gap || '8px';
    }

    rowContainer.insertBefore(bar, targetChild);
  }

  /**
   * Kontrol çubuğu DOM ağacını oluşturur ve olay dinleyicilerini bağlar.
   * @returns {HTMLElement}
   */
  function buildControlBar() {
    const bar = document.createElement('div');
    bar.id = 'masf-control-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Ad Spy & Filter Controls');

    // 1. Download All (X) butonu ve dışa aktarma menüsü
    const downloadWrapper = document.createElement('div');
    downloadWrapper.className = 'masf-dropdown-wrap';

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.id = 'masf-download-btn';
    downloadBtn.className = 'masf-btn masf-btn-primary';
    downloadBtn.innerHTML = `
      <svg class="masf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
        <polyline points="7 10 12 15 17 10"></polyline>
        <line x1="12" y1="15" x2="12" y2="3"></line>
      </svg>
      <span>Download All (<span id="masf-visible-count">0</span>)</span>
    `;

    const downloadMenu = document.createElement('div');
    downloadMenu.id = 'masf-download-menu';
    downloadMenu.className = 'masf-popover masf-hidden';
    downloadMenu.innerHTML = `
      <button type="button" class="masf-menu-item" data-action="media">Görsel / Video İndir</button>
      <button type="button" class="masf-menu-item" data-action="csv">CSV Dışa Aktar</button>
      <button type="button" class="masf-menu-item" data-action="json">JSON Dışa Aktar</button>
    `;

    downloadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.isDownloadMenuOpen = !state.isDownloadMenuOpen;
      state.isSettingsOpen = false;
      syncPopovers();
    });

    downloadMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) {
        return;
      }
      const action = btn.getAttribute('data-action');
      state.isDownloadMenuOpen = false;
      syncPopovers();
      handleExportAction(action);
    });

    downloadWrapper.append(downloadBtn, downloadMenu);
    bar.appendChild(downloadWrapper);

    // 2. Only Shopify checkbox'lı filtre butonu
    const shopifyLabel = document.createElement('label');
    shopifyLabel.className = 'masf-check-pill';
    shopifyLabel.innerHTML = `
      <input type="checkbox" id="masf-only-shopify" />
      <span>Only Shopify</span>
    `;
    const shopifyCheckbox = shopifyLabel.querySelector('#masf-only-shopify');
    shopifyCheckbox.checked = state.onlyShopify;
    shopifyLabel.classList.toggle('is-active', state.onlyShopify);
    shopifyCheckbox.addEventListener('change', () => {
      state.onlyShopify = shopifyCheckbox.checked;
      shopifyLabel.classList.toggle('is-active', state.onlyShopify);
      saveTabState();
      applyFilters();
    });
    bar.appendChild(shopifyLabel);

    // 3. My Filter checkbox + ayar ikonu ve mini kelime paneli
    const myFilterGroup = document.createElement('div');
    myFilterGroup.className = 'masf-myfilter-group';

    const myFilterLabel = document.createElement('label');
    myFilterLabel.className = 'masf-check-pill masf-myfilter-pill';
    myFilterLabel.innerHTML = `
      <input type="checkbox" id="masf-my-filter" />
      <span>My Filter</span>
      <span id="masf-keyword-badge" class="masf-mini-badge masf-hidden">0</span>
    `;

    const myFilterCheckbox = myFilterLabel.querySelector('#masf-my-filter');
    myFilterCheckbox.checked = state.myFilterEnabled;
    myFilterLabel.classList.toggle('is-active', state.myFilterEnabled);
    myFilterCheckbox.addEventListener('change', () => {
      state.myFilterEnabled = myFilterCheckbox.checked;
      myFilterLabel.classList.toggle('is-active', state.myFilterEnabled);
      saveTabState();
      applyFilters();
    });

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.id = 'masf-settings-btn';
    settingsBtn.className = 'masf-icon-btn';
    settingsBtn.title = 'Hedef URL kelimelerini düzenle';
    settingsBtn.setAttribute('aria-label', 'My Filter Ayarları');
    settingsBtn.innerHTML = `
      <svg class="masf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    `;

    const settingsPopover = document.createElement('div');
    settingsPopover.id = 'masf-settings-popover';
    settingsPopover.className = 'masf-popover masf-settings-popover masf-hidden';
    settingsPopover.innerHTML = `
      <div class="masf-popover-title">Hedef URL Anahtar Kelimeleri</div>
      <div class="masf-popover-desc">Virgülle ayırın (ör. utm, products, indirim)</div>
      <input type="text" id="masf-keywords-input" class="masf-input" placeholder="utm, products, indirim" />
      <div class="masf-popover-actions">
        <button type="button" id="masf-keywords-clear" class="masf-btn masf-btn-ghost">Temizle</button>
        <button type="button" id="masf-keywords-save" class="masf-btn masf-btn-primary">Kaydet</button>
      </div>
    `;

    settingsPopover.addEventListener('click', (e) => e.stopPropagation());

    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.isSettingsOpen = !state.isSettingsOpen;
      state.isDownloadMenuOpen = false;
      syncPopovers();
      if (state.isSettingsOpen) {
        const input = settingsPopover.querySelector('#masf-keywords-input');
        input.value = state.myFilterKeywords.join(', ');
        input.focus();
      }
    });

    const saveBtn = settingsPopover.querySelector('#masf-keywords-save');
    const clearBtn = settingsPopover.querySelector('#masf-keywords-clear');
    const keywordsInput = settingsPopover.querySelector('#masf-keywords-input');

    const saveKeywordsFromInput = () => {
      const parsed = keywordsInput.value
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      state.myFilterKeywords = [...new Set(parsed)];
      chrome.storage.local.set({ [STORAGE_KEYS.MY_FILTER_KEYWORDS]: state.myFilterKeywords });
      updateKeywordBadge();
      state.isSettingsOpen = false;
      syncPopovers();
      applyFilters();
    };

    saveBtn.addEventListener('click', saveKeywordsFromInput);
    keywordsInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveKeywordsFromInput();
      } else if (e.key === 'Escape') {
        state.isSettingsOpen = false;
        syncPopovers();
      }
    });

    clearBtn.addEventListener('click', () => {
      keywordsInput.value = '';
      state.myFilterKeywords = [];
      chrome.storage.local.set({ [STORAGE_KEYS.MY_FILTER_KEYWORDS]: [] });
      updateKeywordBadge();
      applyFilters();
    });

    myFilterGroup.append(myFilterLabel, settingsBtn, settingsPopover);
    bar.appendChild(myFilterGroup);

    // 4. Hızlı süre filtre butonları
    const durationGroup = document.createElement('div');
    durationGroup.className = 'masf-duration-group';

    for (const opt of DURATION_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'masf-btn masf-duration-btn';
      btn.dataset.days = String(opt.days);
      btn.textContent = opt.label;
      btn.classList.toggle('is-active', state.activeDurationDays === opt.days);
      btn.addEventListener('click', () => {
        const nextDays = state.activeDurationDays === opt.days ? null : opt.days;
        state.activeDurationDays = nextDays;
        saveTabState();
        syncDurationButtons();

        const { targetUrl, needsNavigation } = buildDurationFilteredUrl(nextDays);
        if (needsNavigation) {
          btn.textContent = `${opt.label}…`;
          window.location.assign(targetUrl);
          return;
        }
        applyFilters();
      });
      durationGroup.appendChild(btn);
    }

    bar.appendChild(durationGroup);

    // 5. Eşleşen reklam kalmadığında bilgilendirme ve eski reklamları yükleme satırı
    const statusRow = document.createElement('div');
    statusRow.id = 'masf-status-row';
    statusRow.className = 'masf-status-row masf-hidden';

    const statusText = document.createElement('span');
    statusText.id = 'masf-status-text';
    statusText.className = 'masf-status-text';

    const loadOlderBtn = document.createElement('button');
    loadOlderBtn.type = 'button';
    loadOlderBtn.id = 'masf-load-older-btn';
    loadOlderBtn.className = 'masf-btn masf-btn-primary masf-btn-sm masf-hidden';
    loadOlderBtn.textContent = 'Daha Eski Reklamları Yükle';
    loadOlderBtn.addEventListener('click', () => {
      if (autoLoadActive) {
        stopAutoLoadOlderAds();
      } else {
        startAutoLoadOlderAds();
      }
    });

    statusRow.append(statusText, loadOlderBtn);
    bar.appendChild(statusRow);

    // Dış tıklamalarda açık popover menüleri kapat
    document.addEventListener('click', () => {
      if (state.isDownloadMenuOpen || state.isSettingsOpen) {
        state.isDownloadMenuOpen = false;
        state.isSettingsOpen = false;
        syncPopovers();
      }
    });

    updateKeywordBadge();
    return bar;
  }

  /**
   * Açılır menü ve ayar panelinin görünürlüğünü senkronize eder.
   */
  function syncPopovers() {
    const dlMenu = document.getElementById('masf-download-menu');
    const settingsPop = document.getElementById('masf-settings-popover');
    if (dlMenu) {
      dlMenu.classList.toggle('masf-hidden', !state.isDownloadMenuOpen);
    }
    if (settingsPop) {
      settingsPop.classList.toggle('masf-hidden', !state.isSettingsOpen);
    }
  }

  /**
   * Süre filtre butonlarının aktif stilini günceller.
   */
  function syncDurationButtons() {
    const buttons = document.querySelectorAll('.masf-duration-btn');
    for (const btn of buttons) {
      const days = Number(btn.dataset.days);
      btn.classList.toggle('is-active', state.activeDurationDays === days);
    }
  }

  /**
   * My Filter yanındaki kayıtlı kelime sayacı rozetini günceller.
   */
  function updateKeywordBadge() {
    const badge = document.getElementById('masf-keyword-badge');
    if (!badge) {
      return;
    }
    const count = state.myFilterKeywords.length;
    badge.textContent = String(count);
    badge.classList.toggle('masf-hidden', count === 0);
  }

  /**
   * Bir metin düğümünden yukarı çıkarak tekil reklam kartının kök kapsayıcısını bulur.
   * Dinamik CSS sınıfları yerine yalnızca kart metin işaretçileri ve yapısal sınırlar kullanılır.
   * @param {Node} startNode
   * @returns {HTMLElement | null}
   */
  function findCardRootFromMarker(startNode) {
    let curr = startNode.parentElement;
    let lastValidCard = null;
    let lastValidWidth = 0;

    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (
        curr.tagName === 'MAIN' ||
        curr.getAttribute('role') === 'main' ||
        curr.querySelector('#masf-control-bar')
      ) {
        break;
      }

      const text = curr.textContent || '';
      const matches = text.match(LIBRARY_ID_GLOBAL_REGEX);
      const markerCount = matches ? matches.length : 0;

      // Birden fazla reklam kartı içeren ızgara/satır kapsayıcısına ulaşıldı; önceki eleman karttır.
      if (markerCount > 1) {
        break;
      }

      const rect = curr.getBoundingClientRect();
      // Tek kartlık sonuç sayfasında tam genişlikli satır kapsayıcısına taşmayı engelle
      if (
        window.innerWidth > 760 &&
        rect.width > 640 &&
        lastValidCard &&
        lastValidWidth > 180 &&
        lastValidWidth <= 640
      ) {
        break;
      }

      lastValidCard = curr;
      lastValidWidth = rect.width;
      curr = curr.parentElement;
    }

    return lastValidCard;
  }

  /**
   * Kart içindeki metin düğümlerini boşlukla birleştirerek React'in bitişik span'ları
   * yapıştırmasını önler ve temiz metin üretir.
   * @param {HTMLElement} card
   * @returns {string}
   */
  function extractCardTextWithSpaces(card) {
    const parts = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) {
          return NodeFilter.FILTER_REJECT;
        }
        const tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node = walker.nextNode();
    while (node) {
      const cleaned = (node.nodeValue || '')
        .replace(/[\u00A0\u200B\u200E\u200F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned) {
        parts.push(cleaned);
      }
      node = walker.nextNode();
    }
    return parts.join(' ');
  }

  /**
   * Ay adını Türkçe ve İngilizce harita üzerinden 0-11 indeksine çevirir.
   * @param {string} rawMonth
   * @returns {number | null}
   */
  function resolveMonthIndex(rawMonth) {
    const clean = String(rawMonth || '').replace(/\.+$/, '');
    const candidates = [
      clean.toLocaleLowerCase('tr-TR'),
      clean.toLowerCase(),
    ];
    for (const key of candidates) {
      if (Object.prototype.hasOwnProperty.call(MONTH_MAP, key)) {
        return MONTH_MAP[key];
      }
    }
    return null;
  }

  /**
   * Tekil tarih parçasını UTC gün başlangıcına (ms) dönüştürür.
   * @param {string} dateFragment
   * @returns {number | null}
   */
  function parseDateFragmentToUtcMs(dateFragment) {
    const cleaned = String(dateFragment || '')
      .replace(/,/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) {
      return null;
    }

    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    // 1. ISO format: 2026-11-17
    const isoMatch = cleaned.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})\b/);
    if (isoMatch) {
      const year = Number(isoMatch[1]);
      const month = Number(isoMatch[2]) - 1;
      const day = Number(isoMatch[3]);
      if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        return Date.UTC(year, month, day);
      }
    }

    // 2. Sayısal format: 17.11.2026 veya 17/11/2026
    const numericMatch = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
    if (numericMatch) {
      const day = Number(numericMatch[1]);
      const month = Number(numericMatch[2]) - 1;
      let year = Number(numericMatch[3]);
      if (year < 100) {
        year += 2000;
      }
      if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        return Date.UTC(year, month, day);
      }
    }

    // 3. Gün Ay Yıl: "17 Kas 2026", "17 Kas. 2026", "17 Kasım 2026", "17 Nov 2026"
    const dayMonthYear = cleaned.match(
      /^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü.]+)\s+(\d{4})\b/
    );
    if (dayMonthYear) {
      const day = Number(dayMonthYear[1]);
      const month = resolveMonthIndex(dayMonthYear[2]);
      const year = Number(dayMonthYear[3]);
      if (month !== null && day >= 1 && day <= 31) {
        return Date.UTC(year, month, day);
      }
    }

    // 4. Ay Gün Yıl: "Nov 17 2026", "November 17 2026"
    const monthDayYear = cleaned.match(
      /^([A-Za-zÇĞİÖŞÜçğıöşü.]+)\s+(\d{1,2})\s+(\d{4})\b/
    );
    if (monthDayYear) {
      const month = resolveMonthIndex(monthDayYear[1]);
      const day = Number(monthDayYear[2]);
      const year = Number(monthDayYear[3]);
      if (month !== null && day >= 1 && day <= 31) {
        return Date.UTC(year, month, day);
      }
    }

    // 5. Yıl olmadan Gün Ay ("17 Kas") veya Ay Gün ("Nov 17")
    const dayMonthOnly = cleaned.match(/^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü.]+)\b/);
    if (dayMonthOnly) {
      const day = Number(dayMonthOnly[1]);
      const month = resolveMonthIndex(dayMonthOnly[2]);
      if (month !== null && day >= 1 && day <= 31) {
        let candidate = Date.UTC(now.getFullYear(), month, day);
        if (candidate > todayUtc + 86400000) {
          candidate = Date.UTC(now.getFullYear() - 1, month, day);
        }
        return candidate;
      }
    }

    const monthDayOnly = cleaned.match(/^([A-Za-zÇĞİÖŞÜçğıöşü.]+)\s+(\d{1,2})\b/);
    if (monthDayOnly) {
      const month = resolveMonthIndex(monthDayOnly[1]);
      const day = Number(monthDayOnly[2]);
      if (month !== null && day >= 1 && day <= 31) {
        let candidate = Date.UTC(now.getFullYear(), month, day);
        if (candidate > todayUtc + 86400000) {
          candidate = Date.UTC(now.getFullYear() - 1, month, day);
        }
        return candidate;
      }
    }

    return null;
  }

  /**
   * Kart metninden yayın başlangıç tarihini (TR/EN) ayıklayıp aktif gün sayısını hesaplar.
   * @param {string} cardText
   * @returns {{ startDateText: string, daysActive: number | null }}
   */
  function parseAdStartDate(cardText) {
    const dateToken =
      '(?:\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}|\\d{1,2}\\s+[A-Za-zÇĞİÖŞÜçğıöşü.]+(?:\\s+\\d{4})?|[A-Za-zÇĞİÖŞÜçğıöşü.]+\\s+\\d{1,2}(?:,?\\s+\\d{4})?)';

    const labelPatterns = [
      new RegExp(
        `(?:Yayınlandığı tarih|Yayınlanmaya başladığı tarih|Yayınlanma tarihi|Yayın başlangıç tarihi|Başlangıç tarihi)\\s*:?\\s*(${dateToken})`,
        'i'
      ),
      new RegExp(
        `(${dateToken})\\s+tarihinde\\s+(?:yayınlanmaya\\s+başladı|yayınlandı)`,
        'i'
      ),
      new RegExp(
        `(${dateToken})\\s+tarihinden\\s+beri`,
        'i'
      ),
      new RegExp(
        `Started running on\\s+(${dateToken})`,
        'i'
      ),
    ];

    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    for (const pattern of labelPatterns) {
      const match = cardText.match(pattern);
      if (match && match[1]) {
        const rawDateStr = match[1].trim();
        const utcMs = parseDateFragmentToUtcMs(rawDateStr);
        if (utcMs !== null) {
          const daysActive = Math.max(0, Math.round((todayUtc - utcMs) / 86400000));
          return { startDateText: rawDateStr, daysActive };
        }
      }
    }

    // Yedek tarama: Meta farklı bir ifade kullanırsa kart üst bilgi alanındaki ilk geçerli tarihi bul
    const headerSlice = cardText.slice(0, 420);
    const fallbackRegex = new RegExp(
      `\\b(\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}|\\d{1,2}\\s+[A-Za-zÇĞİÖŞÜçğıöşü.]{3,}\\s+\\d{4}|[A-Za-z]{3,}\\s+\\d{1,2},?\\s+\\d{4})\\b`,
      'g'
    );
    let fallbackMatch = fallbackRegex.exec(headerSlice);
    while (fallbackMatch) {
      const candidateStr = fallbackMatch[1].trim();
      const utcMs = parseDateFragmentToUtcMs(candidateStr);
      if (utcMs !== null) {
        const daysActive = Math.max(0, Math.round((todayUtc - utcMs) / 86400000));
        return { startDateText: candidateStr, daysActive };
      }
      fallbackMatch = fallbackRegex.exec(headerSlice);
    }

    return { startDateText: '', daysActive: null };
  }

  /**
   * l.facebook.com/l.php?u=... yönlendirme bağlantılarından gerçek hedef URL'yi çözer.
   * @param {string} rawHref
   * @returns {string}
   */
  function decodeFacebookRedirectUrl(rawHref) {
    try {
      const parsed = new URL(rawHref, location.origin);
      const isFbRedirect =
        (parsed.hostname.endsWith('facebook.com') || parsed.hostname.endsWith('fb.com')) &&
        parsed.pathname === '/l.php';

      if (isFbRedirect) {
        let uParam = parsed.searchParams.get('u') || '';
        if (uParam.startsWith('http%3A') || uParam.startsWith('https%3A')) {
          uParam = decodeURIComponent(uParam);
        }
        return uParam;
      }
      return parsed.href;
    } catch {
      return '';
    }
  }

  /**
   * Reklam kartı içindeki CTA linkini ve gerçek hedef domaini tespit eder.
   * Sosyal/mesajlaşma linkleri yerine doğrudan mağaza URL'sini önceliklendirir.
   * @param {HTMLElement} card
   * @returns {{ targetUrl: string, domain: string }}
   */
  function extractCtaDestination(card) {
    const anchors = card.querySelectorAll('a[href]');
    const internalHosts = ['facebook.com', 'fb.com', 'fb.me', 'meta.com'];
    const socialHosts = [
      'instagram.com',
      'wa.me',
      'api.whatsapp.com',
      'whatsapp.com',
      't.me',
      'youtube.com',
      'youtu.be',
      'tiktok.com',
      'twitter.com',
      'x.com',
    ];

    const isHostInList = (host, list) =>
      list.some((item) => host === item || host.endsWith(`.${item}`));

    let fallbackSocial = null;

    for (const anchor of anchors) {
      const rawCandidates = [
        anchor.getAttribute('href') || '',
        anchor.getAttribute('data-lynx-uri') || '',
      ];

      for (const rawHref of rawCandidates) {
        if (!rawHref || rawHref.startsWith('#')) {
          continue;
        }

        let resolvedUrl = '';
        if (rawHref.includes('l.facebook.com/l.php') || rawHref.includes('lm.facebook.com/l.php')) {
          resolvedUrl = decodeFacebookRedirectUrl(rawHref);
        } else {
          try {
            resolvedUrl = new URL(rawHref, location.origin).href;
          } catch {
            resolvedUrl = '';
          }
        }

        if (!resolvedUrl || !/^https?:\/\//i.test(resolvedUrl)) {
          continue;
        }

        try {
          const urlObj = new URL(resolvedUrl);
          const host = urlObj.hostname.toLowerCase();
          if (isHostInList(host, internalHosts)) {
            continue;
          }
          if (!isHostInList(host, socialHosts)) {
            return { targetUrl: resolvedUrl, domain: host };
          }
          if (!fallbackSocial) {
            fallbackSocial = { targetUrl: resolvedUrl, domain: host };
          }
        } catch {
          // Geçersiz URL atlanır
        }
      }
    }

    if (fallbackSocial) {
      return fallbackSocial;
    }

    // Yedek: CTA linki a[href] olarak yoksa kart alt bilgisindeki domain metnini tara
    const text = extractCardTextWithSpaces(card);
    const domainMatches = text.match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)\b/gi) || [];
    for (const candidate of domainMatches) {
      const host = candidate.toLowerCase();
      if (
        isHostInList(host, internalHosts) ||
        isHostInList(host, socialHosts) ||
        /\.(jpg|jpeg|png|gif|webp|mp4)$/i.test(host) ||
        /^\d+\.\d+\.\d+/.test(host)
      ) {
        continue;
      }
      if (/\.(com|net|org|co|io|shop|store|com\.tr|gen\.tr|biz|info)$/i.test(host)) {
        return { targetUrl: `https://${host}`, domain: host };
      }
    }

    return { targetUrl: '', domain: '' };
  }

  /**
   * Kart içindeki marka/sayfa adını ve rozet eklenecek başlık düğümünü bulur.
   * @param {HTMLElement} card
   * @returns {{ advertiser: string, brandElement: HTMLElement | null }}
   */
  function findBrandElement(card) {
    const anchors = card.querySelectorAll('a[href]');
    const ignoredTexts = new Set([
      'reklam detaylarını gör',
      'reklam özetini gör',
      'see ad details',
      'see summary details',
      'sponsorlu',
      'sponsored',
    ]);

    for (const anchor of anchors) {
      const href = anchor.getAttribute('href') || '';
      const isAdvertiserLibraryLink = href.includes('view_all_page_id=');
      if (
        href.includes('/l.php') ||
        (href.includes('/ads/library') && !isAdvertiserLibraryLink) ||
        href.startsWith('#')
      ) {
        continue;
      }

      const text = (anchor.textContent || '').trim();
      const lower = normalizeText(text);
      if (!text || text.length > 90 || ignoredTexts.has(lower)) {
        continue;
      }

      return { advertiser: text, brandElement: anchor };
    }

    return { advertiser: 'Bilinmeyen Marka', brandElement: null };
  }

  /**
   * Kart başlığındaki marka adının yanına aktif gün sayısı rozeti ekler.
   * @param {HTMLElement} card
   * @param {HTMLElement | null} brandElement
   * @param {string} startDateText
   * @param {number | null} daysActive
   */
  function attachDaysBadge(card, brandElement, startDateText, daysActive) {
    if (daysActive === null) {
      return;
    }
    let badge = card.querySelector('.masf-days-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'masf-days-badge';
      if (brandElement && brandElement.parentElement) {
        brandElement.insertAdjacentElement('afterend', badge);
      } else {
        card.prepend(badge);
      }
    }
    badge.textContent = `${daysActive}g`;
    badge.title = startDateText
      ? `Yayın başlangıcı: ${startDateText} (${daysActive} gün aktif)`
      : `${daysActive} gün aktif`;
  }

  /**
   * Shopify tespit edildiğinde marka adının yanına yeşil Shopify rozeti ekler.
   * @param {HTMLElement} card
   * @param {HTMLElement | null} brandElement
   */
  function attachShopifyBadge(card, brandElement) {
    if (card.querySelector('.masf-shopify-badge')) {
      return;
    }

    const badge = document.createElement('span');
    badge.className = 'masf-shopify-badge';
    badge.title = 'Shopify Altyapısı Tespit Edildi';
    badge.innerHTML = `
      <svg class="masf-shopify-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M15.34 3.41c-.18-.08-.38.03-.45.21-.05.13-.26.64-.26.64s-.5-.17-.86-.23c-.11-.52-.43-1.28-1.15-1.66-.07-.04-.15-.05-.22-.04-.19.01-.39.06-.58.14-.72.3-1.26 1.07-1.56 1.98-.46.14-.91.28-.91.28-.28.09-.3.1-.34.39C8.92 5.47 7.5 16.43 7.5 16.43l9.28 1.74 2.02-13.99s-3.28-.69-3.46-.77zM12.2 3.19c.28.14.48.49.6.87-.43.13-.91.28-1.39.43.19-.64.5-1.16.79-1.3z"/>
      </svg>
      <span>Shopify</span>
    `;

    const daysBadge = card.querySelector('.masf-days-badge');
    if (daysBadge) {
      daysBadge.insertAdjacentElement('afterend', badge);
    } else if (brandElement && brandElement.parentElement) {
      brandElement.insertAdjacentElement('afterend', badge);
    } else {
      card.prepend(badge);
    }
  }

  /**
   * Reklam kartını analiz eder, metadata çıkarır ve background.js üzerinden Shopify kontrolü başlatır.
   * @param {HTMLElement} card
   */
  function processAdCard(card) {
    const spacedText = extractCardTextWithSpaces(card);
    const idMatch = spacedText.match(LIBRARY_ID_REGEX);
    const libraryId = idMatch ? idMatch[1] : '';

    const { startDateText, daysActive } = parseAdStartDate(spacedText);
    const { targetUrl, domain } = extractCtaDestination(card);
    const { advertiser, brandElement } = findBrandElement(card);

    const existing = cardDataMap.get(card);
    if (existing) {
      if (existing.daysActive === null && daysActive !== null) {
        existing.startDateText = startDateText;
        existing.daysActive = daysActive;
        card.dataset.masfStartDate = startDateText;
        card.dataset.masfDays = String(daysActive);
      }
      if (existing.daysActive !== null && !card.querySelector('.masf-days-badge')) {
        attachDaysBadge(card, brandElement, existing.startDateText, existing.daysActive);
      }
      if (existing.isShopify === true && !card.querySelector('.masf-shopify-badge')) {
        attachShopifyBadge(card, brandElement);
      }
      if (!existing.libraryId && libraryId) {
        existing.libraryId = libraryId;
      }
      if (!existing.domain && domain) {
        existing.targetUrl = targetUrl;
        existing.domain = domain;
        checkCardShopifyStatus(card, existing, brandElement);
      }
      return;
    }

    const cardState = {
      card,
      libraryId,
      advertiser,
      startDateText,
      daysActive,
      targetUrl,
      domain,
      isShopify: domain ? null : false,
      shopifyChecked: !domain,
    };

    card.dataset.masfStartDate = startDateText;
    card.dataset.masfDays = daysActive !== null ? String(daysActive) : '';
    attachDaysBadge(card, brandElement, startDateText, daysActive);

    cardDataMap.set(card, cardState);
    trackedCards.add(card);

    if (domain) {
      checkCardShopifyStatus(card, cardState, brandElement);
    }
  }

  /**
   * Kart domainini background.js'e göndererek Shopify kontrolü yapar.
   * @param {HTMLElement} card
   * @param {object} cardState
   * @param {HTMLElement | null} brandElement
   */
  function checkCardShopifyStatus(card, cardState, brandElement) {
    chrome.runtime.sendMessage(
      { type: 'CHECK_SHOPIFY', domain: cardState.domain },
      (response) => {
        if (chrome.runtime.lastError) {
          cardState.isShopify = false;
          cardState.shopifyChecked = true;
          return;
        }
        const isShopify = Boolean(response && response.isShopify);
        cardState.isShopify = isShopify;
        cardState.shopifyChecked = true;
        card.dataset.masfShopify = String(isShopify);

        if (isShopify) {
          attachShopifyBadge(card, brandElement);
        }
        if (state.onlyShopify) {
          applyFilters();
        }
      }
    );
  }

  /**
   * Sayfadaki tüm reklam kartlarını tarar ve yenilerini işler.
   */
  function scanForAdCards() {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) {
            return NodeFilter.FILTER_REJECT;
          }
          const tag = parent.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest('#masf-control-bar')) {
            return NodeFilter.FILTER_REJECT;
          }
          if (LIBRARY_ID_MARKER_REGEX.test(node.nodeValue || '')) {
            return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_SKIP;
        },
      }
    );

    const markerNodes = [];
    let currentNode = walker.nextNode();
    while (currentNode) {
      markerNodes.push(currentNode);
      currentNode = walker.nextNode();
    }

    for (const marker of markerNodes) {
      const cardRoot = findCardRootFromMarker(marker);
      if (cardRoot) {
        const existing = cardDataMap.get(cardRoot);
        const missingShopifyBadge =
          existing && existing.isShopify === true && !cardRoot.querySelector('.masf-shopify-badge');
        if (!existing || existing.daysActive === null || !existing.domain || missingShopifyBadge) {
          processAdCard(cardRoot);
        }
      }
    }

    applyFilters();
  }

  /**
   * Tüm aktif filtreleri (Only Shopify, My Filter, Süre) AND mantığıyla uygular.
   */
  function applyFilters() {
    let visibleCount = 0;

    for (const card of trackedCards) {
      if (!document.body.contains(card)) {
        trackedCards.delete(card);
        continue;
      }

      const data = cardDataMap.get(card);
      if (!data) {
        continue;
      }

      let visible = true;

      // 1. Only Shopify filtresi
      if (state.onlyShopify && data.isShopify !== true) {
        visible = false;
      }

      // 2. My Filter (hedef URL kelime filtresi)
      if (visible && state.myFilterEnabled && state.myFilterKeywords.length > 0) {
        const urlLower = (data.targetUrl || '').toLowerCase();
        const matchesKeyword = state.myFilterKeywords.some((kw) => urlLower.includes(kw));
        if (!urlLower || !matchesKeyword) {
          visible = false;
        }
      }

      // 3. Aktiflik süresi filtresi
      if (visible && state.activeDurationDays !== null) {
        if (data.daysActive === null || data.daysActive < state.activeDurationDays) {
          visible = false;
        }
      }

      if (visible) {
        card.style.removeProperty('display');
        visibleCount += 1;
      } else {
        card.style.setProperty('display', 'none', 'important');
      }
    }

    const countEl = document.getElementById('masf-visible-count');
    if (countEl) {
      countEl.textContent = String(visibleCount);
    }

    updateStatusRow(visibleCount);
  }

  /**
   * Sayfadaki "Daha fazlasını gör" / "See more" butonunu bulur.
   * @returns {HTMLElement | null}
   */
  function findSeeMoreButton() {
    const candidates = document.querySelectorAll('[role="button"], button, a');
    for (const el of candidates) {
      if (el.closest('#masf-control-bar')) {
        continue;
      }
      const text = normalizeText(el.textContent);
      if (
        text === 'daha fazlasını gör' ||
        text === 'see more' ||
        text === 'see more results'
      ) {
        return el;
      }
    }
    return null;
  }

  /**
   * Eşleşen reklam sayısı 0 olduğunda kullanıcıya nedenini ve varsa eski reklamları
   * yükleme butonunu gösterir.
   * @param {number} visibleCount
   */
  function updateStatusRow(visibleCount) {
    const row = document.getElementById('masf-status-row');
    const textEl = document.getElementById('masf-status-text');
    const loadBtn = document.getElementById('masf-load-older-btn');
    if (!row || !textEl || !loadBtn) {
      return;
    }

    if (visibleCount > 0) {
      if (autoLoadActive) {
        stopAutoLoadOlderAds();
      }
      row.classList.add('masf-hidden');
      return;
    }

    if (trackedCards.size === 0) {
      row.classList.add('masf-hidden');
      return;
    }

    let maxDays = null;
    let shopifyCount = 0;
    for (const card of trackedCards) {
      const data = cardDataMap.get(card);
      if (!data) {
        continue;
      }
      if (data.isShopify === true) {
        shopifyCount += 1;
      }
      if (data.daysActive !== null && (maxDays === null || data.daysActive > maxDays)) {
        maxDays = data.daysActive;
      }
    }

    const seeMoreBtn = findSeeMoreButton();
    const maxDaysLabel = maxDays !== null ? `${maxDays}g` : '?';
    textEl.textContent =
      state.activeDurationDays !== null && maxDays !== null && maxDays < state.activeDurationDays
        ? `Yüklü ${trackedCards.size} reklamın en eskisi ${maxDaysLabel} aktif (>${state.activeDurationDays}g yok).`
        : `Yüklü ${trackedCards.size} reklamdan 0 eşleşme (Shopify: ${shopifyCount}, En eski: ${maxDaysLabel}).`;

    if (seeMoreBtn) {
      loadBtn.classList.remove('masf-hidden');
      loadBtn.textContent = autoLoadActive ? 'Yükleniyor… (Durdur)' : 'Daha Eski Reklamları Yükle';
    } else {
      loadBtn.classList.add('masf-hidden');
    }

    row.classList.remove('masf-hidden');
  }

  /**
   * "Daha fazlasını gör" butonunu otomatik tetikleyerek daha eski tarihli grupları yükler.
   */
  function startAutoLoadOlderAds() {
    if (autoLoadActive) {
      return;
    }
    autoLoadActive = true;
    let attempts = 0;
    const maxAttempts = 8;

    const step = () => {
      if (!autoLoadActive) {
        return;
      }
      const countEl = document.getElementById('masf-visible-count');
      const currentVisible = countEl ? Number(countEl.textContent || '0') : 0;
      if (currentVisible > 0 || attempts >= maxAttempts) {
        stopAutoLoadOlderAds();
        return;
      }

      const seeMoreBtn = findSeeMoreButton();
      if (!seeMoreBtn) {
        stopAutoLoadOlderAds();
        return;
      }

      attempts += 1;
      seeMoreBtn.click();
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      updateStatusRow(0);
      autoLoadTimer = setTimeout(step, 1400);
    };

    step();
  }

  /**
   * Otomatik eski reklam yükleme döngüsünü durdurur.
   */
  function stopAutoLoadOlderAds() {
    autoLoadActive = false;
    if (autoLoadTimer) {
      clearTimeout(autoLoadTimer);
      autoLoadTimer = null;
    }
    const countEl = document.getElementById('masf-visible-count');
    const currentVisible = countEl ? Number(countEl.textContent || '0') : 0;
    updateStatusRow(currentVisible);
  }

  /**
   * Görünür reklamlardan medya URL'lerini ve dışa aktarım verilerini toplar.
   * @returns {Array<object>}
   */
  function collectVisibleAdsData() {
    const results = [];

    for (const card of trackedCards) {
      if (!document.body.contains(card) || card.style.display === 'none') {
        continue;
      }
      const data = cardDataMap.get(card);
      if (!data) {
        continue;
      }

      const mediaUrls = [];
      const seenUrls = new Set();

      // Video öğeleri
      for (const video of card.querySelectorAll('video')) {
        const src = video.currentSrc || video.src;
        if (src && !src.startsWith('blob:') && !seenUrls.has(src)) {
          seenUrls.add(src);
          mediaUrls.push({ type: 'video', url: src, ext: 'mp4' });
        }
      }

      // Kreatif görseller (küçük ikonlar hariç)
      for (const img of card.querySelectorAll('img')) {
        const src = img.src || '';
        const rect = img.getBoundingClientRect();
        const isCreativeSize =
          (rect.width >= 90 && rect.height >= 90) ||
          (img.naturalWidth >= 150 && img.naturalHeight >= 150);

        if (src && !src.startsWith('data:') && isCreativeSize && !seenUrls.has(src)) {
          seenUrls.add(src);
          mediaUrls.push({ type: 'image', url: src, ext: 'jpg' });
        }
      }

      results.push({
        libraryId: data.libraryId,
        advertiser: data.advertiser,
        startDate: data.startDateText,
        daysActive: data.daysActive,
        isShopify: Boolean(data.isShopify),
        domain: data.domain,
        targetUrl: data.targetUrl,
        mediaUrls: mediaUrls.map((m) => m.url),
        _mediaItems: mediaUrls,
      });
    }

    return results;
  }

  /**
   * Blob dosyası oluşturup tarayıcıdan indirir.
   * @param {string} content
   * @param {string} filename
   * @param {string} mimeType
   */
  function triggerTextFileDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * Download All (X) menüsünden seçilen dışa aktarma işlemini yürütür.
   * @param {string} action
   */
  function handleExportAction(action) {
    const ads = collectVisibleAdsData();
    if (ads.length === 0) {
      return;
    }

    const dateStamp = new Date().toISOString().slice(0, 10);

    if (action === 'json') {
      const cleanAds = ads.map(({ _mediaItems, ...rest }) => rest);
      triggerTextFileDownload(
        JSON.stringify(cleanAds, null, 2),
        `meta-ads-export-${dateStamp}.json`,
        'application/json;charset=utf-8'
      );
      return;
    }

    if (action === 'csv') {
      const headers = [
        'Library ID',
        'Advertiser',
        'Start Date',
        'Days Active',
        'Is Shopify',
        'Domain',
        'Target URL',
        'Media URLs',
      ];
      const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const rows = ads.map((ad) =>
        [
          ad.libraryId,
          ad.advertiser,
          ad.startDate,
          ad.daysActive ?? '',
          ad.isShopify,
          ad.domain,
          ad.targetUrl,
          ad.mediaUrls.join(' | '),
        ]
          .map(escapeCsv)
          .join(',')
      );

      // Excel'de Türkçe karakterlerin düzgün açılması için UTF-8 BOM eklenir
      const csvContent = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
      triggerTextFileDownload(
        csvContent,
        `meta-ads-export-${dateStamp}.csv`,
        'text/csv;charset=utf-8'
      );
      return;
    }

    if (action === 'media') {
      const items = [];
      for (const ad of ads) {
        const safeId = ad.libraryId || 'ad';
        ad._mediaItems.forEach((media, idx) => {
          items.push({
            url: media.url,
            filename: `meta-ads-media/${safeId}_${idx + 1}.${media.ext}`,
          });
        });
      }
      if (items.length > 0) {
        chrome.runtime.sendMessage({ type: 'DOWNLOAD_MEDIA', items });
      }
    }
  }

  /**
   * DOM mutasyonlarını debounced şekilde dinleyerek sonsuz kaydırma (Infinite Scroll)
   * ile gelen yeni kartları ve yeniden çizilen araç çubuğunu yakalar.
   */
  function scheduleScan() {
    if (scanTimer) {
      clearTimeout(scanTimer);
    }
    scanTimer = setTimeout(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
      }
      ensureControlBarMounted();
      scanForAdCards();
    }, 180);
  }

  /**
   * Sekme içi kayıtlı filtre durumunu geri yükler.
   */
  function restoreTabState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.TAB_STATE);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw);
      if (typeof parsed.onlyShopify === 'boolean') {
        state.onlyShopify = parsed.onlyShopify;
      }
      if (typeof parsed.myFilterEnabled === 'boolean') {
        state.myFilterEnabled = parsed.myFilterEnabled;
      }
      const urlHasMaxDate = new URL(location.href).searchParams.has('start_date[max]');
      if (typeof parsed.activeDurationDays === 'number' && urlHasMaxDate) {
        state.activeDurationDays = parsed.activeDurationDays;
      }
    } catch {
      // Geçersiz JSON varsa varsayılan durumla devam et
    }
  }

  /**
   * Eklentiyi başlatır, kayıtlı ayarları yükler ve MutationObserver kurar.
   */
  function init() {
    restoreTabState();
    chrome.storage.local.get([STORAGE_KEYS.MY_FILTER_KEYWORDS], (result) => {
      const saved = result[STORAGE_KEYS.MY_FILTER_KEYWORDS];
      if (Array.isArray(saved)) {
        state.myFilterKeywords = saved;
        updateKeywordBadge();
      }
      ensureControlBarMounted();
      scanForAdCards();
    });

    const observer = new MutationObserver((mutations) => {
      const hasRelevantAddition = mutations.some(
        (m) =>
          m.addedNodes.length > 0 &&
          !(m.target instanceof HTMLElement && m.target.closest('#masf-control-bar'))
      );
      if (hasRelevantAddition) {
        scheduleScan();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // Popup üzerinden güncellenen My Filter kelimelerini anlık senkronize et
    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local' || !changes[STORAGE_KEYS.MY_FILTER_KEYWORDS]) {
          return;
        }
        const nextKeywords = changes[STORAGE_KEYS.MY_FILTER_KEYWORDS].newValue;
        state.myFilterKeywords = Array.isArray(nextKeywords) ? nextKeywords : [];
        updateKeywordBadge();
        const input = document.getElementById('masf-keywords-input');
        if (input && document.activeElement !== input) {
          input.value = state.myFilterKeywords.join(', ');
        }
        applyFilters();
      });
    }

    // Popup ile iletişim: canlı istatistik ve kontrol çubuğu odaklama
    if (chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (!message || !message.action) {
          return false;
        }
        if (message.action === 'MASF_GET_STATUS') {
          let shopifyCount = 0;
          let visibleCount = 0;
          for (const card of trackedCards) {
            if (!document.body.contains(card)) {
              continue;
            }
            const data = cardDataMap.get(card);
            if (data && data.isShopify === true) {
              shopifyCount += 1;
            }
            if (card.style.display !== 'none') {
              visibleCount += 1;
            }
          }
          sendResponse({
            ok: true,
            totalCards: trackedCards.size,
            visibleCount,
            shopifyCount,
            onlyShopify: state.onlyShopify,
            myFilterEnabled: state.myFilterEnabled,
            activeDurationDays: state.activeDurationDays,
          });
          return true;
        }
        if (message.action === 'MASF_OPEN_SETTINGS') {
          ensureControlBarMounted();
          const bar = document.getElementById('masf-control-bar');
          if (bar) {
            bar.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          state.isSettingsOpen = true;
          state.isDownloadMenuOpen = false;
          syncPopovers();
          const input = document.getElementById('masf-keywords-input');
          if (input) {
            input.value = state.myFilterKeywords.join(', ');
            input.focus();
          }
          sendResponse({ ok: true });
          return true;
        }
        return false;
      });
    }
  }

  init();
})();
