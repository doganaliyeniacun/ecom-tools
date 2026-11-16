/**
 * Trendyol Genel Marka Avcısı - Tek Dosya (Konsol / Bookmarklet / Tampermonkey) Sürümü
 * 
 * Bu kodu doğrudan Trendyol sayfasındayken Chrome DevTools (F12) Console sekmesine
 * yapıştırıp Enter'a basarak eklenti yüklemeden ANINDA da çalıştırabilirsiniz!
 */

(function () {
  if (window.__TY_HUNTER_LOADED__) {
    const existing = document.getElementById('ty-hunter-panel');
    if (existing) existing.style.display = 'flex';
    return;
  }
  window.__TY_HUNTER_LOADED__ = true;

  // 1. Exporter Modülü
  const Exporter = {
    downloadCSV(items, filename = 'trendyol_genel_markalar.csv') {
      if (!items || items.length === 0) return alert('İndirilecek ürün bulunamadı.');
      const headers = ['Ürün ID', 'Marka', 'Ürün Adı', 'Fiyat', 'Değerlendirme', 'Yorum', 'Link', 'Görsel'];
      const escapeCsv = (v) => `"${String(v || '').replace(/"/g, '""')}"`;
      const rows = items.map(i => [
        escapeCsv(i.id),
        escapeCsv(i.brand || 'Genel Marka'),
        escapeCsv(i.title),
        escapeCsv(i.price),
        escapeCsv(i.rating),
        escapeCsv(i.reviewCount),
        escapeCsv(i.url),
        escapeCsv(i.imageUrl)
      ]);
      const csv = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    },

    downloadJSON(items, filename = 'trendyol_genel_markalar.json') {
      if (!items || items.length === 0) return alert('İndirilecek ürün bulunamadı.');
      const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    },

    async copyToClipboard(items) {
      if (!items || items.length === 0) return false;
      const headers = ['Marka', 'Ürün Adı', 'Fiyat', 'Link'];
      const rows = items.map(i => [i.brand || 'Genel Marka', i.title || '', i.price || '', i.url || '']);
      const text = [headers.join('\t'), ...rows.map(r => r.join('\t'))].join('\n');
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    }
  };

  // 2. Gelişmiş Extractor Modülü
  const defaultKeywords = [
    'genel markalar', 'genel marka', 'genel-markalar', 'genel-marka',
    'generic', 'markasız', 'markasiz', 'no name', 'no-name', 'noname',
    'diğer', 'diger', 'unbranded', 'yok'
  ];

  function normalize(s) {
    return String(s || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr-TR').trim();
  }

  function parseUrl(url) {
    if (!url) return { id: '', brandSlug: '', formattedTitle: '', formattedBrand: '' };
    const pathname = url.split('?')[0].replace(/^https?:\/\/[^\/]+\/?/, '').replace(/^\/+|\/+$/g, '');
    const parts = pathname.split('/');
    const brandSlug = parts[0] || '';
    const productSlug = parts[1] || '';
    const idMatch = url.match(/-p-(\d+)/i);
    const id = idMatch ? idMatch[1] : '';

    const rawTitle = productSlug.replace(/-p-\d+.*$/, '');
    const formattedTitle = rawTitle
      ? rawTitle.split('-').filter(Boolean).map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR')).join(' ')
      : '';
    const formattedBrand = brandSlug
      ? brandSlug.split('-').filter(Boolean).map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR')).join(' ')
      : '';

    return { id, brandSlug, formattedTitle, formattedBrand };
  }

  function isGeneric(brand, brandSlug = '') {
    const normB = normalize(brand);
    const normS = normalize(brandSlug).replace(/\s+/g, '-');
    if (defaultKeywords.some(kw => (normB && (normB === kw || normB.includes(kw))) || (normS && (normS === kw || normS.includes(kw))))) {
      return true;
    }
    if (!normB && !normS) return true;
    return false;
  }

  function extractImage(card) {
    const imgs = Array.from(card.querySelectorAll('img'));
    if (imgs.length === 0) return '';
    const badPatterns = ['badge', 'medal', 'rank', 'stamp', 'icon', 'rating', 'star', 'seller-store', 'campaign', 'cargo'];
    const valid = imgs.filter(img => {
      const s = ((img.src || '') + ' ' + (img.getAttribute('data-src') || '') + ' ' + (img.className || '')).toLowerCase();
      return !badPatterns.some(p => s.includes(p));
    });
    const target = valid.find(i => (i.getAttribute('data-src') || i.src || '').includes('/mnresize/')) || valid[0] || imgs[imgs.length - 1];
    if (!target) return '';
    let url = target.getAttribute('data-src') || target.getAttribute('data-original') || target.dataset?.src || target.src || '';
    if (url.startsWith('//')) url = 'https:' + url;
    return url;
  }

  function extractTitle(card, urlMeta, productImg) {
    const sel = card.querySelector('.prdct-desc-cntnr-name, .product-desc-sub-text, span[class*="cntnr-name"], [class*="product-name"], [class*="description"], h3, h4');
    if (sel && sel.textContent.trim().length > 3) return sel.textContent.trim();
    if (productImg && productImg.getAttribute('alt') && productImg.getAttribute('alt').length > 5) return productImg.getAttribute('alt').trim();
    if (urlMeta && urlMeta.formattedTitle) return urlMeta.formattedTitle;
    return 'Genel Markalı Ürün';
  }

  function extractPrice(card) {
    const sel = card.querySelector('.prc-box-dscntd, .prc-box-sllng, .prc-cntnr, .product-price, [class*="sale-price"], [class*="price"]');
    if (sel && /\d/.test(sel.textContent)) return sel.textContent.replace(/\s+/g, ' ').trim();
    const match = (card.textContent || '').match(/\b\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?\s*(?:TL|₺)/i);
    return match ? match[0].trim() : '-';
  }

  function extractProducts() {
    const links = document.querySelectorAll('a[href*="-p-"]');
    const products = [];
    const seen = new Set();

    links.forEach(link => {
      let href = link.getAttribute('href') || '';
      if (!href) return;
      if (!href.startsWith('http')) href = 'https://www.trendyol.com' + (href.startsWith('/') ? href : '/' + href);

      const urlMeta = parseUrl(href);
      const id = urlMeta.id || href;
      if (seen.has(id)) return;
      seen.add(id);

      const card = link.closest('div.p-card-wrppr, div[class*="p-card-wrppr"], div.product-card, div[data-id], div.product-down, article') || link.parentElement || link;

      const brandEl = card.querySelector('.prdct-desc-cntnr-ttl, .brand-name, span.prdct-desc-cntnr-ttl-wpr span, b');
      const brand = brandEl ? brandEl.textContent.trim() : (urlMeta.formattedBrand || 'Genel Markalar');

      if (!isGeneric(brand, urlMeta.brandSlug)) return;

      const imageUrl = extractImage(card);
      const productImgEl = card.querySelector('img:not([class*="badge"]):not([class*="medal"])');
      const title = extractTitle(card, urlMeta, productImgEl);
      const price = extractPrice(card);

      const ratingEl = card.querySelector('.rating-score, span.rating-score');
      const rating = ratingEl ? ratingEl.textContent.trim() : '';
      const reviewEl = card.querySelector('.total-review-count');
      const reviewCount = reviewEl ? reviewEl.textContent.replace(/[()]/g, '').trim() : '';

      products.push({ id, brand, title, price, rating, reviewCount, url: href, imageUrl });
    });
    return products;
  }

  // 3. UI Enjeksiyonu
  const style = document.createElement('style');
  style.textContent = `
    #ty-hunter-root { position: fixed; bottom: 24px; right: 24px; z-index: 2147483647; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
    #ty-hunter-panel { width: 460px; max-width: 95vw; background: #fff; border-radius: 20px; box-shadow: 0 25px 60px -10px rgba(15,23,42,0.35), 0 0 0 1px rgba(226,232,240,0.9); overflow: hidden; display: flex; flex-direction: column; }
    .ty-header { background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); color: #fff; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; user-select: none; }
    .ty-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding: 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
    .ty-stat-box { text-align: center; background: #fff; padding: 12px; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.03); }
    .ty-stat-num { font-size: 19px; font-weight: 800; color: #f27a1a; }
    .ty-stat-lbl { font-size: 11.5px; color: #64748b; font-weight: 600; margin-top: 2px; }
    .ty-ctrls { padding: 12px; display: flex; gap: 10px; border-bottom: 1px solid #f1f5f9; }
    .ty-btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 12px; min-height: 46px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer; border: none; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); user-select: none; }
    .ty-btn:active { transform: translateY(1px) scale(0.98); }
    .ty-btn-pri { background: linear-gradient(135deg, #f27a1a 0%, #ea580c 100%); color: #fff; box-shadow: 0 4px 14px rgba(242,122,26,0.35); }
    .ty-btn-pri:hover { background: linear-gradient(135deg, #e06909 0%, #c2410c 100%); box-shadow: 0 6px 18px rgba(242,122,26,0.45); transform: translateY(-1.5px); }
    .ty-btn-sec { background: #fff; color: #1e293b; border: 1.5px solid #cbd5e1; }
    .ty-btn-sec:hover { background: #f8fafc; border-color: #94a3b8; }
    .ty-btn-dan { background: #fee2e2; color: #dc2626; border: 1.5px solid #fca5a5; }
    .ty-btn-dan:hover { background: #fecaca; color: #b91c1c; }
    .ty-list { max-height: 240px; overflow-y: auto; padding: 12px; background: #fff; }
    .ty-item { display: flex; gap: 14px; padding: 12px; border: 1px solid #f1f5f9; border-radius: 12px; margin-bottom: 10px; font-size: 12px; align-items: center; background: #fff; transition: all 0.18s ease; }
    .ty-item:hover { background: #f8fafc; border-color: #cbd5e1; transform: translateY(-1px); }
    .ty-item img { width: 44px; height: 60px; object-fit: cover; border-radius: 8px; flex-shrink: 0; border: 1px solid #f1f5f9; }
    .ty-item-info { flex: 1; min-width: 0; }
    .ty-item-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; font-size: 12.5px; color: #1e293b; margin: 2px 0 4px 0; }
    .ty-item-btn { display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: #fff7ed; color: #f27a1a; border: 1px solid #ffedd5; border-radius: 8px; font-weight: 700; text-decoration: none; font-size: 12px; }
    .ty-item-btn:hover { background: #ffedd5; color: #c2410c; }
    .ty-export { padding: 12px; background: #fafafa; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 10px; }
    .ty-export-row { display: flex; gap: 8px; }
    .ty-export-row .ty-btn { padding: 12px; min-height: 44px; font-size: 13px; border-radius: 10px; }
    .ty-btn-view { background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%); color: #fff; padding: 12px; min-height: 48px; border-radius: 12px; font-size: 14px; font-weight: 700; box-shadow: 0 4px 14px rgba(14,165,233,0.35); }
    .ty-btn-view:hover { background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); box-shadow: 0 6px 18px rgba(14,165,233,0.45); transform: translateY(-1.5px); }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'ty-hunter-root';
  root.innerHTML = `
    <div id="ty-hunter-panel">
      <div class="ty-header">
        <div style="font-weight:800;font-size:15px;display:flex;align-items:center;gap:10px;">
          <span style="background:linear-gradient(135deg,#f27a1a,#ea580c);width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:14px;">🏷️</span>
          <span>Genel Marka Avcısı</span>
        </div>
        <button id="ty-close" style="background:rgba(255,255,255,0.15);border:none;color:#fff;cursor:pointer;width:32px;height:32px;border-radius:8px;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;transition:background 0.2s;" title="Kapat">✕</button>
      </div>
      <div class="ty-stats">
        <div class="ty-stat-box"><div class="ty-stat-num" id="s-total">0</div><div class="ty-stat-lbl">Taranan</div></div>
        <div class="ty-stat-box"><div class="ty-stat-num" id="s-found">0</div><div class="ty-stat-lbl">Genel Marka</div></div>
        <div class="ty-stat-box"><div class="ty-stat-num" id="s-status" style="color:#15803d;font-size:14px;padding-top:4px;">Hazır</div><div class="ty-stat-lbl">Durum</div></div>
      </div>
      <div class="ty-ctrls">
        <button class="ty-btn ty-btn-pri" id="b-start">▶ Taramayı Başlat</button>
        <button class="ty-btn ty-btn-dan" id="b-reset">⏹ Sıfırla</button>
      </div>
      <div class="ty-list" id="ty-list"><div style="text-align:center;color:#94a3b8;padding:35px 0;font-size:13px;">Taramayı başlattığınızda ürünler burada listelenecek.</div></div>
      <div class="ty-export">
        <button class="ty-btn ty-btn-view" id="b-view-page">🖼️ Sonuçları Ayrı Sayfada Aç (Görsellerle)</button>
        <div class="ty-export-row">
          <button class="ty-btn ty-btn-pri" id="b-csv">📊 Excel (CSV)</button>
          <button class="ty-btn ty-btn-sec" id="b-json">📑 JSON</button>
          <button class="ty-btn ty-btn-sec" id="b-copy">📋 Kopyala</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  // 4. Durum Yönetimi & Kaydırma Motoru
  const collected = new Map();
  let scanning = false;
  let intervalId = null;

  function step() {
    if (!scanning) return;
    const items = extractProducts();
    const allCards = document.querySelectorAll('a[href*="-p-"]');
    document.getElementById('s-total').textContent = allCards.length;

    items.forEach(p => {
      if (!collected.has(p.id)) {
        collected.set(p.id, p);
        const list = document.getElementById('ty-list');
        if (collected.size === 1) list.innerHTML = '';
        const div = document.createElement('div');
        div.className = 'ty-item';
        div.innerHTML = `
          <img src="${p.imageUrl || ''}" onerror="this.style.display='none'" />
          <div class="ty-item-info">
            <div style="color:#f27a1a;font-weight:700;">${p.brand}</div>
            <div class="ty-item-title" title="${p.title}">${p.title}</div>
            <div style="font-weight:800;display:flex;align-items:center;justify-content:space-between;margin-top:4px;"><span>${p.price}</span> <a class="ty-item-btn" href="${p.url}" target="_blank">Git ↗</a></div>
          </div>
        `;
        list.insertBefore(div, list.firstChild);
      }
    });

    document.getElementById('s-found').textContent = collected.size;
    const bView = document.getElementById('b-view-page');
    if (collected.size > 0) {
      bView.textContent = `🖼️ Sonuçları Ayrı Sayfada Aç (${collected.size} Ürün) ↗`;
    }

    window.scrollBy({ top: window.innerHeight * 0.75, behavior: 'smooth' });

    if (Math.abs((window.scrollY + window.innerHeight) - document.documentElement.scrollHeight) < 100) {
      document.getElementById('s-status').textContent = 'Sonuna Gelindi';
    }
  }

  document.getElementById('b-start').onclick = () => {
    if (!scanning) {
      scanning = true;
      document.getElementById('b-start').textContent = '⏸ Durdur';
      document.getElementById('s-status').textContent = 'Taranıyor...';
      step();
      intervalId = setInterval(step, 800);
    } else {
      scanning = false;
      clearInterval(intervalId);
      document.getElementById('b-start').textContent = '▶ Taramayı Başlat';
      document.getElementById('s-status').textContent = 'Durduruldu';
    }
  };

  document.getElementById('b-reset').onclick = () => {
    scanning = false;
    clearInterval(intervalId);
    collected.clear();
    document.getElementById('s-total').textContent = '0';
    document.getElementById('s-found').textContent = '0';
    document.getElementById('s-status').textContent = 'Hazır';
    document.getElementById('b-start').textContent = '▶ Taramayı Başlat';
    document.getElementById('ty-list').innerHTML = '<div style="text-align:center;color:#94a3b8;padding:30px 0;font-size:12px;">Ürünler taranmaya başladığında burada görünecek.</div>';
  };

  document.getElementById('ty-close').onclick = () => {
    scanning = false;
    clearInterval(intervalId);
    root.remove();
    style.remove();
    window.__TY_HUNTER_LOADED__ = false;
  };

  document.getElementById('b-csv').onclick = () => Exporter.downloadCSV(Array.from(collected.values()));
  document.getElementById('b-json').onclick = () => Exporter.downloadJSON(Array.from(collected.values()));
  document.getElementById('b-copy').onclick = async () => {
    const ok = await Exporter.copyToClipboard(Array.from(collected.values()));
    if (ok) alert('Pano’ya kopyalandı! Excel veya Google E-Tablolar’a yapıştırabilirsiniz.');
  };

  document.getElementById('b-view-page').onclick = () => {
    const items = Array.from(collected.values());
    if (items.length === 0) return alert('Henüz toplanmış ürün yok. Lütfen önce taramayı başlatın.');

    const newWin = window.open('', '_blank');
    if (!newWin) return alert('Pop-up engellendi. Lütfen tarayıcınızdan izin verin.');

    const title = (document.querySelector('h1')?.textContent || document.title || 'Trendyol Ürünleri').trim();
    const rowsHtml = items.map(p => `
      <div style="display:flex;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;gap:20px;align-items:center;margin-bottom:14px;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
        <img src="${p.imageUrl || ''}" style="width:120px;height:160px;object-fit:cover;border-radius:8px;background:#f8fafc;flex-shrink:0;" onerror="this.style.opacity='0.3'" />
        <div style="flex:1;min-width:0;">
          <span style="font-size:11px;font-weight:700;color:#f27a1a;background:#fff7ed;padding:3px 8px;border-radius:4px;text-transform:uppercase;">${p.brand || 'GENEL MARKA'}</span>
          <h3 style="font-size:16px;margin:8px 0;font-weight:600;"><a href="${p.url}" target="_blank" style="color:#0f172a;text-decoration:none;">${p.title}</a></h3>
          <div style="font-size:13px;color:#64748b;">${p.rating ? '★ ' + p.rating : ''} ${p.reviewCount ? '(' + p.reviewCount + ' değerlendirme)' : ''}</div>
        </div>
        <div style="width:200px;text-align:right;border-left:1px solid #f1f5f9;padding-left:20px;">
          <div style="font-size:20px;font-weight:800;color:#0f172a;margin-bottom:12px;">${p.price || '-'}</div>
          <a href="${p.url}" target="_blank" style="display:inline-block;padding:9px 18px;background:#f27a1a;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;font-size:13px;">Trendyol'da Aç ↗</a>
        </div>
      </div>
    `).join('');

    newWin.document.write(`
      <!DOCTYPE html>
      <html lang="tr">
      <head>
        <meta charset="UTF-8">
        <meta name="referrer" content="no-referrer">
        <title>${title} - Genel Markalı Ürünler</title>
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
              <h1 style="margin:0;font-size:22px;">🏷️ ${title}</h1>
              <p style="margin:4px 0 0;font-size:13px;color:#64748b;">Toplam ${items.length} adet genel markalı ürün listelendi</p>
            </div>
            <button onclick="window.print()" style="padding:9px 16px;background:#fff;border:1px solid #cbd5e1;border-radius:8px;font-weight:600;cursor:pointer;">🖨️ Yazdır / PDF</button>
          </header>
          <div>${rowsHtml}</div>
        </div>
      </body>
      </html>
    `);
    newWin.document.close();
  };
})();
