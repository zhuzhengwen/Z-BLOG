/**
 * 照片墙逻辑
 * - 图片来自两处：所有文章正文里的图 + 后台相册上传的图
 * - 年份 + 月份双层筛选 + 关键词搜索
 * - 方形九宫格展示，骨架加载，增强版灯箱
 */

const api = new ZApi(CONFIG);
let allPhotos     = [];   // { src, title, date, fullDate, postNumber, year, month }
let filtered      = [];
let selectedYear  = null;
let selectedMonth = null;
let lbIndex       = 0;

// ── 通用图片压缩代理 ────────────────────────────────────────
/**
 * 缩略图地址。
 *
 * 后台上传的照片带有 thumb 字段（服务端生成的 400px 缩略图），优先用它。
 * 没有 thumb（文章正文提取的图、老数据）时的处理：
 *   - 本站上传（以 / 开头）：尝试 _thumb.jpg 约定路径
 *   - 第三方外链：走 wsrv.nl 代理压缩
 *   - data: URI：直接返回
 */
function compressImg(url, width, quality) {
  width   = width   || 400;
  quality = quality || 82;
  if (!url || url.startsWith('data:')) return url;
  // 本站上传（/uploads/…）—— 拼约定的 _thumb.jpg 路径
  if (url.charAt(0) === '/') {
    var dot = url.lastIndexOf('.');
    return dot > 0 ? url.substring(0, dot) + '_thumb.jpg' : url;
  }
  return 'https://wsrv.nl/?url=' + encodeURIComponent(url) + '&w=' + width + '&q=' + quality + '&output=webp';
}
/** 优先用照片对象的 thumb 字段，没有则降级推算 */
function thumbUrl(photo) {
  if (typeof photo === 'object' && photo.thumb) return photo.thumb;
  // 兼容直接传 src 字符串的旧调用
  var src = typeof photo === 'string' ? photo : (photo && photo.src);
  return compressImg(src, 400);
}

// ── 启动 ───────────────────────────────────────────────────
async function init() {
  setSiteRuntime();
  await loadSiteConfig();
  await loadAllPhotos();
  bindFilter();
  bindKeyboard();
}

/**
 * 加载站点配置：备案号 + 空间同步。
 *
 * URL 没有 ?u= 时 CONFIG.space 是空字符串，此时用服务端判定的空间
 * （站长 → 站长 login，注册用户 → 他的 login），这样照片只展示
 * 当前空间主人的，不会把所有人的混在一起。
 */
async function loadSiteConfig() {
  const fallback = () => window.ZBeian.render('footerBeian', CONFIG.beian);

  if (!CONFIG.apiBase) return fallback();

  try {
    const query = CONFIG.space ? '?u=' + encodeURIComponent(CONFIG.space) : '';
    const res = await fetch(CONFIG.apiBase.replace(/\/$/, '') + '/api/site/config' + query);
    if (!res.ok) return fallback();
    const data = await res.json();

    // 空间同步
    CONFIG.space = api.space = data.space || CONFIG.space;
    document.title = data.profile?.name?.trim() || data.profile?.login || '相册';

    window.ZBeian.render('footerBeian', (data && data.beian) || CONFIG.beian);
  } catch (e) {
    fallback();
  }
}

// ── 加载所有图片 ────────────────────────────────────────────
async function loadAllPhotos() {
  const wall = document.getElementById('photoWall');
  try {
    // 【所有】文章里的图，不再只看带 image 标签的那些。
    //
    // 相册就是「博客的另一种展示」：一张图配在哪篇文章里不影响它是不是照片，
    // 而要求站长为了让图进相册就给文章打上 image 标签，等于让展示需求
    // 反过来绑架内容分类。后台上传的照片在下面合并进来，两个来源凑齐一面墙。
    let page = 1, issues = [];
    while (true) {
      const batch = await api.getPosts({ page, perPage: 100 });
      issues = issues.concat(batch);
      if (batch.length < 100) break;
      page++;
    }

    issues.filter(issue => issue.syncPhotos !== false).forEach(issue => {
      const d = new Date(issue.createdAt);
      extractImages(issue.body || '').forEach(src => {
        allPhotos.push({
          src,
          title:    issue.title,
          author:   (issue.author && issue.author.name) || '',
          date:     formatDate(issue.createdAt),
          fullDate: formatFullDate(issue.createdAt),
          postNumber: issue.number,
          year:     d.getFullYear(),
          month:    d.getMonth() + 1,
          ts:       d.getTime(),
        });
      });
    });

    // 后台相册里直接上传的照片，与文章里提取的合并；两边都有的那张图
    // 只留一条（细节见 api.js 的 mergePhotoSources）
    allPhotos = mergePhotoSources(allPhotos, await loadAlbumPhotos());
    allPhotos.sort((a, b) => b.ts - a.ts);

    if (!allPhotos.length) {
      wall.innerHTML = renderEmpty('暂无图片。可以在后台相册上传，或在文章正文里插图');
      document.getElementById('photoCount').textContent = '共 0 张图片';
      return;
    }

    filtered = [...allPhotos];
    buildFilterBar();
    updateCount();
    renderWall();
  } catch (e) {
    wall.innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
  }
}

// ── 构建年份/月份筛选条 ─────────────────────────────────────
function buildFilterBar() {
  const bar = document.getElementById('albumBar');
  if (!bar) return;

  // 年份（降序）
  const years = [...new Set(allPhotos.map(p => p.year))].sort((a, b) => b - a);

  // 当前年下的月份
  const months = selectedYear
    ? [...new Set(allPhotos.filter(p => p.year === selectedYear).map(p => p.month))].sort((a, b) => a - b)
    : [];

  const yearChips = `
    <button class="album-chip ${!selectedYear ? 'album-chip--active' : ''}" onclick="selectYear(null)">
      全部年份
    </button>
    ${years.map(y => `
      <button class="album-chip ${selectedYear === y ? 'album-chip--active' : ''}" onclick="selectYear(${y})">
        ${y} 年
      </button>`).join('')}
  `;

  const monthRow = months.length > 1 ? `
    <div class="month-bar">
      <button class="album-chip album-chip--sm ${!selectedMonth ? 'album-chip--active' : ''}"
        onclick="selectMonth(null)">全部月份</button>
      ${months.map(m => `
        <button class="album-chip album-chip--sm ${selectedMonth === m ? 'album-chip--active' : ''}"
          onclick="selectMonth(${m})">${m} 月</button>`).join('')}
    </div>` : '';

  bar.innerHTML = `<div class="year-bar">${yearChips}</div>${monthRow}`;
}

function selectYear(y) {
  selectedYear  = y;
  selectedMonth = null;
  buildFilterBar();
  applyFilter();
}

function selectMonth(m) {
  selectedMonth = m;
  buildFilterBar();
  applyFilter();
}

// ── 筛选（年 + 月 + 关键词）──────────────────────────────
function applyFilter() {
  const el = document.getElementById('filterInput') || document.getElementById('searchInput');
  const q  = el ? el.value.trim().toLowerCase() : '';

  filtered = allPhotos.filter(p => {
    if (selectedYear  && p.year  !== selectedYear)  return false;
    if (selectedMonth && p.month !== selectedMonth) return false;
    if (q && !p.title.toLowerCase().includes(q))   return false;
    return true;
  });
  updateCount();
  renderWall();
}

function updateCount() {
  const el = document.getElementById('photoCount');
  if (!el) return;
  const total = allPhotos.length;
  const cur   = filtered.length;
  el.textContent = cur < total
    ? `${cur} / ${total} 张图片`
    : `共 ${total} 张图片`;
}

// ── 渲染九宫格 ─────────────────────────────────────────────
function renderWall() {
  const wall = document.getElementById('photoWall');
  if (!filtered.length) {
    wall.innerHTML = renderEmpty('没有找到匹配的图片');
    return;
  }
  wall.innerHTML = filtered.map((p, i) => `
    <div class="pw-cell" onclick="openLb(${i})" title="${escapeHtml(p.title)}">
      <div class="pw-skeleton"></div>
      <img class="pw-img" src="${thumbUrl(p)}" alt="${escapeHtml(p.title)}"
        loading="lazy" decoding="async"
        onload="this.classList.add('loaded')"
        onerror="this.parentElement.style.display='none'">
      <div class="pw-title-bar"><span class="pw-title">${escapeHtml(p.title)}</span></div>
      <div class="pw-date-bar"><span class="pw-date">${p.date}</span></div>
    </div>`).join('');
}

// ── 关键词绑定 ─────────────────────────────────────────────
function bindFilter() {
  [document.getElementById('filterInput'), document.getElementById('searchInput')]
    .forEach(el => { if (el) el.addEventListener('input', applyFilter); });
}

// ── 灯箱 ───────────────────────────────────────────────────
function openLb(index) {
  lbIndex = index; showLb();
  document.getElementById('photoLightbox').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function showLb() {
  const p = filtered[lbIndex]; if (!p) return;
  document.getElementById('lbImg').src = p.src;
  document.getElementById('lbTitle').textContent = p.title;
  // 来自文章的图能点回原文并标出作者；后台上传的照片不属于任何文章，只显示日期
  const by = p.author ? ` · ${escapeHtml(p.author)}` : '';
  document.getElementById('lbMeta').innerHTML = p.postNumber
    ? `${p.fullDate}${by} · <a href="blog.html#/post/${p.postNumber}" style="color:rgba(255,255,255,.7)">查看原文</a>`
    : p.fullDate;
  document.getElementById('lbCounter').textContent = `${lbIndex + 1} / ${filtered.length}`;
  preloadNeighbors();
}

/**
 * 预载左右相邻的两张原图。
 *
 * 灯箱看的是原图（p.src），翻页时才现下载会有一下卡顿；提前把上一张、
 * 下一张塞进浏览器缓存，按方向键就是秒开。只预载相邻两张，不会为了
 * 一次浏览把整墙原图都拉下来。
 */
function preloadNeighbors() {
  const n = filtered.length;
  if (n < 2) return;
  [(lbIndex + 1) % n, (lbIndex - 1 + n) % n].forEach((i) => {
    const p = filtered[i];
    if (p && p.src) { const im = new Image(); im.src = p.src; }
  });
}
function closeLb() {
  document.getElementById('photoLightbox').classList.remove('open');
  document.body.style.overflow = '';
}
function lbPrev() { lbIndex = (lbIndex - 1 + filtered.length) % filtered.length; showLb(); }
function lbNext() { lbIndex = (lbIndex + 1) % filtered.length; showLb(); }

function bindKeyboard() {
  document.addEventListener('keydown', e => {
    const lb = document.getElementById('photoLightbox');
    if (!lb.classList.contains('open')) return;
    if (e.key === 'ArrowLeft')  lbPrev();
    if (e.key === 'ArrowRight') lbNext();
    if (e.key === 'Escape')     closeLb();
  });
  document.getElementById('photoLightbox').addEventListener('click', e => {
    if (e.target === e.currentTarget || e.target.classList.contains('photo-lightbox__img-wrap')) closeLb();
  });
}

// ── 运行时间 ───────────────────────────────────────────────
function setSiteRuntime() {
  const el = document.getElementById('siteRuntime');
  if (!el) return;
  const start = new Date(CONFIG.siteStartDate || '2026-03-26');
  const tick = () => {
    const s = Math.floor((Date.now() - start) / 1000);
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600),
          m = Math.floor((s % 3600) / 60), sec = s % 60;
    el.textContent = `运行 ${d} 天 ${h} 时 ${m} 分 ${sec} 秒`;
  };
  tick(); setInterval(tick, 1000);
}

document.addEventListener('DOMContentLoaded', init);
