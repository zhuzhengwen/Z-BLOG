/**
 * 照片墙逻辑
 * - 图片来自两处：所有文章正文里的图 + 后台相册上传的图
 * - 年份 + 月份双层筛选 + 关键词搜索
 * - 方形九宫格展示，骨架加载，增强版灯箱
 */

const api = new GitHubAPI(CONFIG);
let allPhotos     = [];   // { src, title, date, fullDate, issueUrl, issueNum, year, month }
let filtered      = [];
let selectedYear  = null;
let selectedMonth = null;
let lbIndex       = 0;

// ── 通用图片压缩代理 ────────────────────────────────────────
/**
 * 缩略图地址。
 *
 * 三种情况不走 wsrv.nl 代理：
 *   1. 本站上传的图（以 / 开头的相对路径）—— 代理拿到的是一个裸路径，
 *      根本不知道要去哪个域名取，一定 404。
 *   2. data: URI —— 已经是内联数据。
 *   3. 自建后端模式（CONFIG.apiBase 非空）且图来自 github.com —— 新版
 *      user-attachments 是鉴权 URL，wsrv.nl 无登录态拿不到原图。
 *
 * 剩下的（第三方可公开访问的图片）才代理压缩。
 */
function compressImg(url, width, quality) {
  width   = width   || 400;
  quality = quality || 82;
  if (!url || url.startsWith('data:')) return url;
  // 本站上传（/uploads/…）—— 直接用原路径
  if (url.charAt(0) === '/') return url;
  try {
    var host = new URL(url).hostname;
    // 旧版 user-images 支持原生缩放
    if (host === 'user-images.githubusercontent.com') {
      return url + (url.includes('?') ? '&' : '?') + 'width=' + width;
    }
    // 自建后端时 github.com 附件是鉴权的，代理不行，直连
    if (CONFIG.apiBase && host.endsWith('github.com')) return url;
  } catch (e) {}
  return 'https://wsrv.nl/?url=' + encodeURIComponent(url) + '&w=' + width + '&q=' + quality + '&output=webp';
}
function thumbUrl(src) { return compressImg(src, 400); }

// ── 启动 ───────────────────────────────────────────────────
async function init() {
  setSiteRuntime();
  loadBeian();
  await loadAllPhotos();
  bindFilter();
  bindKeyboard();
}

/**
 * 页脚的备案号。
 *
 * 不 await：照片墙的主要内容是图，备案号晚半秒出现没人察觉，
 * 但让它挡在图片加载前面就白等一个来回。接口不可达（GitHub Pages
 * 那种纯静态部署）时退回 config.js 里的静态配置。
 */
function loadBeian() {
  const fallback = () => window.ZBeian.render('footerBeian', CONFIG.beian);

  if (!CONFIG.apiBase) return fallback();

  fetch(CONFIG.apiBase.replace(/\/$/, '') + '/api/site/config')
    .then(res => (res.ok ? res.json() : null))
    .then(data => window.ZBeian.render('footerBeian', (data && data.beian) || CONFIG.beian))
    .catch(fallback);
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
      const batch = await api.getIssues({ page, perPage: 100 });
      issues = issues.concat(batch);
      if (batch.length < 100) break;
      page++;
    }

    issues.forEach(issue => {
      const d = new Date(issue.created_at);
      extractImages(issue.body || '').forEach(src => {
        allPhotos.push({
          src,
          title:    issue.title,
          date:     formatDate(issue.created_at),
          fullDate: formatFullDate(issue.created_at),
          issueUrl: issue.html_url,
          issueNum: issue.number,
          year:     d.getFullYear(),
          month:    d.getMonth() + 1,
          ts:       d.getTime(),
        });
      });
    });

    // 后台相册里直接上传的照片，与文章里提取的合并
    (await loadAlbumPhotos()).forEach(p => allPhotos.push(p));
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
      <img class="pw-img" src="${thumbUrl(p.src)}" alt="${escapeHtml(p.title)}"
        loading="lazy"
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
  document.getElementById('lbMeta').innerHTML =
    `${p.fullDate} · <a href="${p.issueUrl}" target="_blank" rel="noopener" style="color:rgba(255,255,255,.7)">在 GitHub 查看</a>`;
  document.getElementById('lbCounter').textContent = `${lbIndex + 1} / ${filtered.length}`;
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
