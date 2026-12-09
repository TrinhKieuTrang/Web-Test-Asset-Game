const CAT_ORDER = [
  'BG', 'Windows & Doors', 'Furniture', 'Books & Stationery', 'Plants & Nature',
  'Textiles & Rugs', 'Lighting', 'Wall Art & Decor', 'Food & Kitchen',
  'Electronics & Music', 'Toys & Characters', 'Fashion & Bath', 'Other Props'
];

let LEVELS = [];
const levelDetailCache = new Map();
let currentIdx = 0;
let currentDetail = null;
let currentCat = 'all';
let currentSort = 'order';
let searchQuery = '';
let toastTimer = null;
let loadSeq = 0;
let levelCards = [];

const levelList = document.getElementById('levelList');
const levelListCount = document.getElementById('levelListCount');
const levelSearch = document.getElementById('levelSearch');
const headerCurrentLv = document.getElementById('headerCurrentLv');
const btnPrevLv = document.getElementById('btnPrevLv');
const btnNextLv = document.getElementById('btnNextLv');
const stageTitle = document.getElementById('stageTitle');
const stageMeta = document.getElementById('stageMeta');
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

btnDlZip.addEventListener('click', async () => {
  if (!currentDetail) return;
  const lv = currentDetail;
  const assets = lv.assets;
  const origText = btnDlZip.textContent;
  btnDlZip.disabled = true;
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
        btnDlZip.textContent = `Đang nén ${done}/${assets.length}...`;
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, assets.length) }, worker);
    await Promise.all(workers);

    const blob = buildZipBlob(files);
    const url = URL.createObjectURL(blob);
    const zipName = `Level${lv.lv}_id${lv.id}_Assets.zip`;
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
    btnDlZip.textContent = origText;
    btnDlZip.disabled = false;
  }
});

function initLevelSidebar() {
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

  levelListCount.textContent = `${LEVELS.length} phòng`;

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

  CAT_ORDER.forEach(grp => {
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
  card.innerHTML = `
    <div class="asset-thumb">
      <img src="${asset.url}" alt="${asset.name}" loading="lazy" decoding="async">
      <span class="dl-badge">⬇ PNG</span>
    </div>
    <div class="asset-info">
      <div class="asset-name">${asset.name}</div>
      <div class="asset-dim"><span>${asset.w}×${asset.h}</span>${tagHtml}</div>
    </div>
  `;
  card.addEventListener('click', () => downloadFileUrl(asset.url, asset.filename));
  return card;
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
    CAT_ORDER.forEach(grp => {
      const list = sortAssets(filtered.filter(a => a.grp === grp));
      if (!list.length) return;
      const h = document.createElement('div');
      h.className = 'asset-group-title';
      h.innerHTML = `<span>${grp}</span><span>${list.length}</span>`;
      assetScroll.appendChild(h);
      const g = document.createElement('div');
      g.className = 'asset-grid';
      list.forEach(a => g.appendChild(createAssetCard(a)));
      assetScroll.appendChild(g);
    });
  } else {
    const g = document.createElement('div');
    g.className = 'asset-grid';
    sortAssets(filtered).forEach(a => g.appendChild(createAssetCard(a)));
    assetScroll.appendChild(g);
  }
}

async function fetchLevelDetail(lvSummary) {
  if (levelDetailCache.has(lvSummary.lv)) {
    return levelDetailCache.get(lvSummary.lv);
  }
  const res = await fetch(lvSummary.dataFile);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  levelDetailCache.set(lvSummary.lv, data);
  return data;
}

async function selectLevel(idx, updateHash = true) {
  const seq = ++loadSeq;
  currentIdx = idx;
  currentCat = 'all';
  const lv = LEVELS[idx];
  if (!lv) return;

  if (updateHash) {
    history.replaceState(null, '', `#lv=${lv.lv}`);
  }

  headerCurrentLv.textContent = `Level ${lv.lv} — ${lv.title}`;
  btnPrevLv.disabled = idx === 0;
  btnNextLv.disabled = idx === LEVELS.length - 1;
  levelCards.forEach((c, i) => c.classList.toggle('active', i === idx));
  if (levelCards[idx]) {
    levelCards[idx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  stageTitle.textContent = `Level ${lv.lv} — ${lv.title}`;
  stageMeta.textContent = `Scene gốc: Level${lv.id}.unity • Kích thước render: ${lv.w}×${lv.h} px • ${lv.assetCount} asset PNG gốc`;
  imgEmpty.src = lv.empty;
  imgFull.src = lv.full;
  assetScroll.scrollTop = 0;

  if (!levelDetailCache.has(lv.lv)) {
    assetScroll.innerHTML = '<div class="asset-loading">Đang tải danh sách asset...</div>';
  }

  try {
    const detail = await fetchLevelDetail(lv);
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

document.getElementById('btnDlEmpty').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (lv) downloadFileUrl(lv.empty, `Level${lv.lv}_id${lv.id}_Truoc_PhongTrong.webp`);
});
document.getElementById('btnDlFull').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (lv) downloadFileUrl(lv.full, `Level${lv.lv}_id${lv.id}_Sau_HoanChinh.webp`);
});

document.getElementById('wrapEmpty').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (!lv) return;
  lightboxImg.src = lv.empty;
  lightboxCaption.textContent = `Level ${lv.lv} (${lv.title}) — Trước (Phòng trống)`;
  lightbox.classList.add('open');
});
document.getElementById('wrapFull').addEventListener('click', () => {
  const lv = LEVELS[currentIdx];
  if (!lv) return;
  lightboxImg.src = lv.full;
  lightboxCaption.textContent = `Level ${lv.lv} (${lv.title}) — Sau (Hoàn chỉnh)`;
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

async function bootstrap() {
  try {
    const res = await fetch('data/levels.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    LEVELS = await res.json();
    initLevelSidebar();

    let startIdx = 0;
    const m = location.hash.match(/lv=(\d+)/);
    if (m) {
      const targetLv = Number(m[1]);
      const found = LEVELS.findIndex(x => x.lv === targetLv);
      if (found >= 0) startIdx = found;
    }
    await selectLevel(startIdx, false);
  } catch (err) {
    stageTitle.textContent = 'Không tải được dữ liệu';
    assetScroll.innerHTML = '<div class="asset-loading">Lỗi tải data/levels.json. Hãy mở trang qua HTTP / GitHub Pages.</div>';
    console.error(err);
  }
}

bootstrap();
