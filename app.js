const GAMES = {
  dreamy: {
    key: 'dreamy',
    name: 'Dreamy Room',
    shortName: 'Dreamy',
    indexUrl: 'data/levels.json',
    labelEmpty: 'Trước — Phòng trống',
    pillEmpty: 'Room Base',
    labelFull: 'Sau — Hoàn chỉnh',
    pillFull: 'Full Level Data',
    defaultCatOrder: [
      'BG', 'Windows & Doors', 'Furniture', 'Books & Stationery', 'Plants & Nature',
      'Textiles & Rugs', 'Lighting', 'Wall Art & Decor', 'Food & Kitchen',
      'Electronics & Music', 'Toys & Characters', 'Fashion & Bath', 'Other Props'
    ]
  },
  tidy: {
    key: 'tidy',
    name: 'Tidy Room',
    shortName: 'Tidy',
    indexUrl: 'data/tidy/levels.json?v=20261209-3',
    labelEmpty: 'Trước — Phòng trống (Sạch)',
    pillEmpty: 'Room BG',
    labelFull: 'Sau — Đầy đủ đồ (In-Game)',
    pillFull: 'Full Level Data',
    defaultCatOrder: ['BG']
  },
  tidycash: {
    key: 'tidycash',
    name: 'Tidy Room Cash!',
    shortName: 'TidyCash',
    indexUrl: 'data/tidycash/levels.json?v=20261211-1',
    labelEmpty: 'Trước — Phòng trống (Sạch)',
    pillEmpty: 'Room BG',
    labelFull: 'Sau — Đầy đủ đồ (In-Game)',
    pillFull: 'Full Level Data',
    defaultCatOrder: ['BG']
  }
};

let currentGameKey = 'dreamy';
const gameLevelsCache = new Map();
const levelDetailCache = new Map();

let LEVELS = [];
let currentIdx = 0;
let currentDetail = null;
let currentCat = 'all';
let currentSort = 'order';
let searchQuery = '';
let toastTimer = null;
let loadSeq = 0;
let levelCards = [];

const pageTitle = document.getElementById('pageTitle');
const gameTabs = Array.from(document.querySelectorAll('.game-tab'));
const levelList = document.getElementById('levelList');
const levelListCount = document.getElementById('levelListCount');
const levelSearch = document.getElementById('levelSearch');
const headerCurrentLv = document.getElementById('headerCurrentLv');
const btnPrevLv = document.getElementById('btnPrevLv');
const btnNextLv = document.getElementById('btnNextLv');
const stageTitle = document.getElementById('stageTitle');
const stageMeta = document.getElementById('stageMeta');
const labelEmpty = document.getElementById('labelEmpty');
const pillEmpty = document.getElementById('pillEmpty');
const labelFull = document.getElementById('labelFull');
const pillFull = document.getElementById('pillFull');
const imgEmpty = document.getElementById('imgEmpty');
const imgFull = document.getElementById('imgFull');
const assetCount = document.getElementById('assetCount');
const assetScroll = document.getElementById('assetScroll');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const catSelect = document.getElementById('catSelect');
const btnDlZip = document.getElementById('btnDlZip');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxCaption = document.getElementById('lightboxCaption');
const toast = document.getElementById('toast');

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

function safeFileSlug(s) {
  return String(s || 'cat').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '') || 'cat';
}

async function downloadFileUrl(url, filename) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    showToast('Đã tải xuống: ' + filename);
  } catch (err) {
    showToast('Lỗi tải file: ' + filename);
    console.error(err);
  }
}

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function buildZipBlob(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  const dosDate = ((((now.getFullYear() - 1980) & 0x7F) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.bytes;
    const crc = crc32(data);
    const len = data.length;

    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, len, true);
    lv.setUint32(22, len, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(lh, 30).set(nameBytes);
    localParts.push(new Uint8Array(lh), data);

    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, len, true);
    cv.setUint32(24, len, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);
    centralParts.push(new Uint8Array(ch));

    offset += 30 + nameBytes.length + len;
  }

  let cdSize = 0;
  for (const p of centralParts) cdSize += p.length;

  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
}

async function downloadAssetsAsZip(assets, zipName, triggerBtn) {
  if (!assets || !assets.length) return;
  const origText = triggerBtn ? triggerBtn.textContent : '';
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const files = new Array(assets.length);
    let done = 0;
    const concurrency = 8;
    let cursor = 0;

    async function worker() {
      while (cursor < assets.length) {
        const i = cursor++;
        const a = assets[i];
        const res = await fetch(a.url);
        if (!res.ok) throw new Error(`HTTP ${res.status} (${a.url})`);
        const buf = await res.arrayBuffer();
        files[i] = { name: a.filename, bytes: new Uint8Array(buf) };
        done++;
        if (triggerBtn) triggerBtn.textContent = `${done}/${assets.length}...`;
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, assets.length) }, worker);
    await Promise.all(workers);

    const blob = buildZipBlob(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = zipName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`Đã tạo ZIP (${files.length} asset): ${zipName}`);
  } catch (err) {
    showToast('Lỗi khi tạo file ZIP, thử lại sau.');
    console.error(err);
  } finally {
    if (triggerBtn) {
      triggerBtn.textContent = origText;
      triggerBtn.disabled = false;
    }
  }
}

btnDlZip.addEventListener('click', () => {
  if (!currentDetail) return;
  const g = GAMES[currentGameKey];
  const lv = currentDetail;
  const zipName = `${g.shortName}_Level${lv.lv}_${safeFileSlug(lv.id)}_Assets.zip`;
  downloadAssetsAsZip(lv.assets, zipName, btnDlZip);
});

function getCategoryOrder() {
  if (currentDetail && Array.isArray(currentDetail.catOrder) && currentDetail.catOrder.length) {
    const set = new Set(currentDetail.catOrder);
    const extra = [];
    currentDetail.assets.forEach(a => {
      if (!set.has(a.grp)) {
        set.add(a.grp);
        extra.push(a.grp);
      }
    });
    return [...currentDetail.catOrder, ...extra];
  }
  const base = GAMES[currentGameKey].defaultCatOrder;
  const set = new Set(base);
  const extra = [];
  if (currentDetail) {
    currentDetail.assets.forEach(a => {
      if (!set.has(a.grp)) {
        set.add(a.grp);
        extra.push(a.grp);
      }
    });
  }
  return [...base, ...extra];
}

function renderLevelSidebar() {
  levelList.innerHTML = '';
  levelCards = [];
  LEVELS.forEach((lv, idx) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'level-card';
    card.dataset.idx = idx;
    card.dataset.search = `level ${lv.lv} lv${lv.lv} id${lv.id} ${lv.id} ${lv.title}`.toLowerCase();
    card.innerHTML = `
      <div class="level-thumb"><img src="${lv.thumb}" alt="Level ${lv.lv}" loading="lazy" decoding="async"></div>
      <div class="level-card-info">
        <div class="level-card-top">
          <span class="lv-badge">Level ${lv.lv}</span>
          <span class="lv-assets">${lv.assetCount} asset</span>
        </div>
        <div class="lv-title" title="${lv.title}">${lv.title}</div>
      </div>
    `;
    card.addEventListener('click', () => selectLevel(idx));
    levelList.appendChild(card);
    levelCards.push(card);
  });

  levelSearch.value = '';
  levelListCount.textContent = `${LEVELS.length} phòng`;
}

function sortAssets(list) {
  const arr = [...list];
  if (currentSort === 'name') {
    arr.sort((a, b) => a.name.localeCompare(b.name));
  } else if (currentSort === 'size') {
    arr.sort((a, b) => (b.w * b.h) - (a.w * a.h));
  } else {
    arr.sort((a, b) => (a.ord - b.ord) || a.name.localeCompare(b.name));
  }
  return arr;
}

function renderCatSelect() {
  if (!currentDetail) return;
  const counts = {};
  currentDetail.assets.forEach(a => { counts[a.grp] = (counts[a.grp] || 0) + 1; });
  catSelect.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = `All Categories (${currentDetail.assets.length})`;
  catSelect.appendChild(allOpt);

  getCategoryOrder().forEach(grp => {
    if (!counts[grp]) return;
    const opt = document.createElement('option');
    opt.value = grp;
    opt.textContent = `${grp} (${counts[grp]})`;
    catSelect.appendChild(opt);
  });
  catSelect.value = currentCat;
}

function createAssetCard(asset) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'asset-card';
  card.title = `Ấn để tải ${asset.filename} (${asset.w}×${asset.h} px)`;
  const tagCls = asset.grp === 'BG' ? 'tag-room' : 'tag-item';
  const tagHtml = `<span class="${tagCls}">${asset.grp}</span>`;
  const extLabel = asset.ext || 'PNG';
  card.innerHTML = `
    <div class="asset-thumb">
      <img src="${asset.url}" alt="${asset.name}" loading="lazy" decoding="async">
      <span class="dl-badge">⬇ ${extLabel}</span>
    </div>
    <div class="asset-info">
      <div class="asset-name">${asset.name}</div>
      <div class="asset-dim"><span>${asset.w}×${asset.h}</span>${tagHtml}</div>
    </div>
  `;
  card.addEventListener('click', () => downloadFileUrl(asset.url, asset.filename));
  return card;
}

function createCategoryHeader(grp, list) {
  const h = document.createElement('div');
  h.className = 'asset-group-title';

  const left = document.createElement('span');
  left.className = 'asset-group-name';
  left.textContent = grp;

  const right = document.createElement('div');
  right.className = 'asset-group-actions';

  const cnt = document.createElement('span');
  cnt.className = 'asset-group-count';
  cnt.textContent = `${list.length}`;

  const zipBtn = document.createElement('button');
  zipBtn.type = 'button';
  zipBtn.className = 'btn-cat-zip';
  zipBtn.title = `Tải ${list.length} asset của danh mục ${grp} thành file ZIP`;
  zipBtn.textContent = '⬇ ZIP';
  zipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const g = GAMES[currentGameKey];
    const lv = currentDetail;
    const zipName = `${g.shortName}_Level${lv.lv}_${safeFileSlug(grp)}_Assets.zip`;
    downloadAssetsAsZip(list, zipName, zipBtn);
  });

  right.appendChild(cnt);
  right.appendChild(zipBtn);
  h.appendChild(left);
  h.appendChild(right);
  return h;
}

function renderAssets() {
  if (!currentDetail) return;
  const q = searchQuery.trim().toLowerCase();
  const filtered = currentDetail.assets.filter(a => {
    if (currentCat !== 'all' && a.grp !== currentCat) return false;
    if (q && !a.name.toLowerCase().includes(q) && !a.grp.toLowerCase().includes(q)) return false;
    return true;
  });

  assetCount.textContent = `${filtered.length} / ${currentDetail.assets.length} asset`;
  assetScroll.innerHTML = '';

  if (filtered.length === 0) {
    assetScroll.innerHTML = '<div style="text-align:center;color:var(--muted);padding:32px 12px;font-size:13px;">Không tìm thấy asset phù hợp.</div>';
    return;
  }

  if (currentCat === 'all') {
    getCategoryOrder().forEach(grp => {
      const list = sortAssets(filtered.filter(a => a.grp === grp));
      if (!list.length) return;
      assetScroll.appendChild(createCategoryHeader(grp, list));
      const g = document.createElement('div');
      g.className = 'asset-grid';
      list.forEach(a => g.appendChild(createAssetCard(a)));
      assetScroll.appendChild(g);
    });
  } else {
    const list = sortAssets(filtered);
    assetScroll.appendChild(createCategoryHeader(currentCat, list));
    const g = document.createElement('div');
    g.className = 'asset-grid';
    list.forEach(a => g.appendChild(createAssetCard(a)));
    assetScroll.appendChild(g);
  }
}

async function fetchLevelDetail(gameKey, lvSummary) {
  const cacheKey = `${gameKey}:${lvSummary.lv}`;
  if (levelDetailCache.has(cacheKey)) {
    return levelDetailCache.get(cacheKey);
  }
  const res = await fetch(lvSummary.dataFile);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  levelDetailCache.set(cacheKey, data);
  return data;
}

async function selectLevel(idx, updateHash = true) {
  const seq = ++loadSeq;
  currentIdx = idx;
  currentCat = 'all';
  const lv = LEVELS[idx];
  const g = GAMES[currentGameKey];
  if (!lv) return;

  if (updateHash) {
    history.replaceState(null, '', `#game=${currentGameKey}&lv=${lv.lv}`);
  }

  headerCurrentLv.textContent = `Level ${lv.lv} — ${lv.title}`;
  btnPrevLv.disabled = idx === 0;
  btnNextLv.disabled = idx === LEVELS.length - 1;
  levelCards.forEach((c, i) => c.classList.toggle('active', i === idx));
  if (levelCards[idx]) {
    levelCards[idx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  stageTitle.textContent = `Level ${lv.lv} — ${lv.title}`;
  if (currentGameKey === 'tidy' || currentGameKey === 'tidycash') {
    stageMeta.textContent = `${g.name} • BG: ${lv.id} • Kích thước: ${lv.w}×${lv.h} px • ${lv.assetCount} asset`;
  } else {
    stageMeta.textContent = `Scene gốc: Level${lv.id}.unity • Kích thước render: ${lv.w}×${lv.h} px • ${lv.assetCount} asset PNG gốc`;
  }
  imgEmpty.src = lv.empty;
  imgFull.src = lv.full;
  assetScroll.scrollTop = 0;

  const cacheKey = `${currentGameKey}:${lv.lv}`;
  if (!levelDetailCache.has(cacheKey)) {
    assetScroll.innerHTML = '<div class="asset-loading">Đang tải danh sách asset...</div>';
  }

  try {
    const detail = await fetchLevelDetail(currentGameKey, lv);
    if (seq !== loadSeq) return;
    currentDetail = detail;
    renderCatSelect();
    renderAssets();
  } catch (err) {
    if (seq !== loadSeq) return;
    assetScroll.innerHTML = '<div class="asset-loading">Không thể tải dữ liệu level này.</div>';
    console.error(err);
  }
}

async function switchGame(gameKey, targetLvNum = null, updateHash = true) {
  if (!GAMES[gameKey]) gameKey = 'dreamy';
  currentGameKey = gameKey;
  const g = GAMES[gameKey];

  gameTabs.forEach(btn => {
    const active = btn.dataset.game === gameKey;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  labelEmpty.textContent = g.labelEmpty;
  pillEmpty.textContent = g.pillEmpty;
  labelFull.textContent = g.labelFull;
  pillFull.textContent = g.pillFull;
  searchQuery = '';
  searchInput.value = '';
  currentCat = 'all';
  currentDetail = null;

  assetScroll.innerHTML = '<div class="asset-loading">Đang tải danh sách phòng...</div>';

  try {
    if (!gameLevelsCache.has(gameKey)) {
      const res = await fetch(g.indexUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = await res.json();
      gameLevelsCache.set(gameKey, list);
    }
    LEVELS = gameLevelsCache.get(gameKey);
    pageTitle.textContent = `${g.name} — ${LEVELS.length} Levels Art & Asset Viewer`;
    document.title = `${g.name} — ${LEVELS.length} Levels Art & Asset Viewer`;
    renderLevelSidebar();

    let startIdx = 0;
    if (targetLvNum != null) {
      const found = LEVELS.findIndex(x => x.lv === targetLvNum);
      if (found >= 0) startIdx = found;
    }
    await selectLevel(startIdx, updateHash);
  } catch (err) {
    stageTitle.textContent = 'Không tải được dữ liệu';
    assetScroll.innerHTML = `<div class="asset-loading">Lỗi tải ${g.indexUrl}. Hãy mở trang qua HTTP / GitHub Pages.</div>`;
    console.error(err);
  }
}

gameTabs.forEach(btn => {
  btn.addEventListener('click', () => {
    const nextGame = btn.dataset.game;
    if (nextGame !== currentGameKey) {
      switchGame(nextGame, null, true);
    }
  });
});

levelSearch.addEventListener('input', e => {
  const q = e.target.value.trim().toLowerCase();
  let shown = 0;
  levelCards.forEach(c => {
    const match = !q || c.dataset.search.includes(q);
    c.style.display = match ? '' : 'none';
    if (match) shown++;
  });
  levelListCount.textContent = `${shown} / ${LEVELS.length} phòng`;
});

btnPrevLv.addEventListener('click', () => {
  if (currentIdx > 0) selectLevel(currentIdx - 1);
});
btnNextLv.addEventListener('click', () => {
  if (currentIdx < LEVELS.length - 1) selectLevel(currentIdx + 1);
});

document.getElementById('btnDlEmpty').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  const g = GAMES[currentGameKey];
  if (lv) downloadFileUrl(lv.empty, `${g.shortName}_Level${lv.lv}_${safeFileSlug(lv.id)}_Truoc.webp`);
});
document.getElementById('btnDlFull').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  const g = GAMES[currentGameKey];
  if (lv) downloadFileUrl(lv.full, `${g.shortName}_Level${lv.lv}_${safeFileSlug(lv.id)}_Sau.webp`);
});

document.getElementById('wrapEmpty').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (!lv) return;
  lightboxImg.src = lv.empty;
  lightboxCaption.textContent = `Level ${lv.lv} (${lv.title}) — ${GAMES[currentGameKey].labelEmpty}`;
  lightbox.classList.add('open');
});
document.getElementById('wrapFull').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (!lv) return;
  lightboxImg.src = lv.full;
  lightboxCaption.textContent = `Level ${lv.lv} (${lv.title}) — ${GAMES[currentGameKey].labelFull}`;
  lightbox.classList.add('open');
});
lightbox.addEventListener('click', () => lightbox.classList.remove('open'));

searchInput.addEventListener('input', e => {
  searchQuery = e.target.value;
  renderAssets();
});
sortSelect.addEventListener('change', e => {
  currentSort = e.target.value;
  renderAssets();
});
catSelect.addEventListener('change', e => {
  currentCat = e.target.value;
  assetScroll.scrollTop = 0;
  renderAssets();
});

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') lightbox.classList.remove('open');
  if (document.activeElement === searchInput || document.activeElement === levelSearch) return;
  if (e.key === 'ArrowRight' && currentIdx < LEVELS.length - 1) selectLevel(currentIdx + 1);
  if (e.key === 'ArrowLeft' && currentIdx > 0) selectLevel(currentIdx - 1);
});

function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  const params = new URLSearchParams(raw);
  const game = params.get('game');
  const lv = params.get('lv');
  return {
    game: (game && GAMES[game]) ? game : 'dreamy',
    lv: lv ? Number(lv) : null
  };
}

const initParams = parseHash();
switchGame(initParams.game, initParams.lv, false);
