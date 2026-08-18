/**
 * Z-BLOG 后台
 *
 * 认证走 session cookie（HttpOnly，JS 读不到），所有写操作都要带
 * CSRF token —— Spring Security 把它放在 XSRF-TOKEN cookie 里，
 * 我们读出来塞进 X-XSRF-TOKEN 请求头。
 */

const PER_PAGE = 20;

const state = {
  page: 1,
  total: 0,
  query: '',
  editing: null,   // null = 新建，否则是文章 number
};

// ── 工具 ──────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

function readCookie(name) {
  const hit = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

let toastTimer = null;
function toast(msg, isError) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('is-error', !!isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 统一的请求封装：自动带 CSRF，401 时回到登录页 */
async function api(path, options = {}) {
  const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options);

  if (opts.method && opts.method !== 'GET') {
    const token = readCookie('XSRF-TOKEN');
    if (token) opts.headers['X-XSRF-TOKEN'] = token;
  }
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
  }

  const res = await fetch('/api/admin' + path, opts);

  if (res.status === 401) {
    showLogin();
    throw new Error('未登录');
  }
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (body && body.message) msg = body.message;
    } catch (e) { /* 响应体不是 JSON，用默认文案 */ }
    throw new Error(msg);
  }

  return res.status === 204 ? null : res.json();
}

// ── 视图切换 ──────────────────────────────────────────────

function showLogin() {
  $('login-view').hidden = false;
  $('app-view').hidden = true;
}

/**
 * 后台的两层导航。
 *
 * 第一层是首页：一个应用一个图标，外加不属于任何应用的「站点」条目。
 * 第二层是某个应用内部：顶栏换成返回键 + 应用名 + 【这个应用自己的】功能页签。
 *
 * 以前是把「页面/文章/菜单/标签/相册」全平铺在顶栏上 —— 那其实是博客
 * 一个应用的内部结构，站长一旦多建几个应用，顶栏就变成一锅粥，
 * 而且完全看不出哪一栏属于哪个应用。
 *
 * 每个应用有哪些功能页由 js/modules.js 的 adminTabs 说了算，
 * 和门户共用同一份定义，这里不写死任何模块名。
 */
const VIEWS = ['home', 'apps', 'blank', 'pages', 'list', 'edit',
               'menus', 'labels', 'photos', 'users', 'profile'];

/** 每个视图进来要做什么。集中在一处，省得每个入口各写一遍加载调用 */
const VIEW_LOADERS = {
  list: loadPosts,
  pages: loadPages,
  menus: loadMenus,
  labels: loadLabels,
  photos: loadPhotos,
  users: loadUsers,
  profile: loadProfile,
  apps: loadApps,
};

/**
 * 不属于任何单个应用的东西。
 *
 * 用户是全站的：一个账号不隶属于某个应用，把它塞进「我的」那个应用底下
 * 只会让人以为换个应用就是另一批用户。
 */
const SITE_ENTRIES = [
  { view: 'users',   icon: 'users',    title: '用户',     hint: '注册账号的审核与停用' },
  // 页面是站点级的内容库，不是某个应用的内部结构：一个「自定义页面」应用
  // 只是【指向】其中一个 slug，同一个页面可以被好几个应用指过来，
  // 而 home 那一页还会接管前台首页。挂在应用底下就等于没有任何 page 类型
  // 应用时它就打不开了。
  { view: 'pages',   icon: 'page',     title: '页面',     hint: '用区块搭页面，供「自定义页面」应用引用' },
  { view: 'profile', icon: 'settings', title: '站点信息', hint: '站长资料，前台各处都在读它' },
];

/** 当前进到了哪个应用；null 表示在首页 */
let currentApp = null;

function showView(name) {
  VIEWS.forEach((v) => { $(v + '-view').hidden = v !== name; });

  // 编辑器属于「文章」那一栏，高亮不跟着切走
  const active = name === 'edit' ? 'list' : name;
  document.querySelectorAll('#main-tabs .tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.view === active);
  });

  const load = VIEW_LOADERS[name];
  if (load) load();
}

function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  showHome();
}

// ── 第一层：首页 ──────────────────────────────────────────

function showHome() {
  currentApp = null;
  renderTopbar();
  showView('home');
  renderHomeGrids();
  // 顺手把待审数量取回来，图标上那个小红点不进「用户」也能看见
  loadUsers();
}

async function renderHomeGrids() {
  $('home-site').innerHTML = SITE_ENTRIES.map(siteTileHtml).join('');

  const grid = $('home-apps');
  grid.innerHTML = '<p class="section-hint">加载中…</p>';
  try {
    appsCache = await api('/apps');
    grid.innerHTML = appsCache.length
      ? appsCache.map(homeTileHtml).join('')
      : '<p class="section-hint">还没有应用。点右上角新建一个。</p>';
  } catch (e) {
    grid.innerHTML = `<p class="section-hint">${escapeHtml(e.message)}</p>`;
  }
}

function homeTileHtml(a) {
  const type = window.ZModules.get(a.module);
  const typeName = type ? type.label : a.module;
  // 停用的应用在门户上看不见，后台得标出来，否则站长会以为线上就长这样
  const off = a.enabled ? '' : ' home-tile--off';

  return `<button class="home-tile${off}" data-app-id="${a.id}" type="button">
    ${appChipHtml(a, type, 22)}
    <span class="home-tile__text">
      <span class="home-tile__title">${escapeHtml(a.title)}</span>
      <span class="home-tile__hint">${escapeHtml(a.enabled ? typeName : typeName + ' · 已停用')}</span>
    </span>
  </button>`;
}

function siteTileHtml(entry) {
  const badge = entry.view === 'users'
    ? '<span class="tab__badge home-tile__badge" id="pending-badge" hidden></span>'
    : '';

  return `<button class="home-tile" data-site-view="${entry.view}" type="button">
    <span class="app-chip">${window.ZIcons.render(entry.icon, 22)}</span>
    <span class="home-tile__text">
      <span class="home-tile__title">${escapeHtml(entry.title)}${badge}</span>
      <span class="home-tile__hint">${escapeHtml(entry.hint)}</span>
    </span>
  </button>`;
}

$('home-apps').addEventListener('click', (e) => {
  const tile = e.target.closest('[data-app-id]');
  if (!tile) return;
  const app = appsCache.find((a) => a.id === Number(tile.dataset.appId));
  if (app) enterApp(app);
});

$('home-site').addEventListener('click', (e) => {
  const tile = e.target.closest('[data-site-view]');
  if (!tile) return;
  enterSite(tile.dataset.siteView);
});

$('manage-apps-btn').addEventListener('click', () => {
  currentApp = null;
  renderTopbar('应用图标');
  showView('apps');
});

$('back-home-btn').addEventListener('click', showHome);

// ── 第二层：进入某个应用 / 站点条目 ───────────────────────

function enterApp(app) {
  currentApp = app;
  const type = window.ZModules.get(app.module);
  const tabs = (type && type.adminTabs) || [];

  renderTopbar(app.title, tabs);

  if (tabs.length) {
    showView(tabs[0].view);
  } else {
    // 外链、我的这类没有内容要管的应用，直接落在说明页上，只提供配置入口
    $('blank-title').textContent = `「${app.title}」没有内容需要管理`;
    $('blank-hint').textContent = type
      ? `它是「${type.label}」类型，行为全部由配置决定。`
      : '它的行为全部由配置决定。';
    showView('blank');
  }
}

function enterSite(view) {
  currentApp = null;
  const entry = SITE_ENTRIES.find((s) => s.view === view);
  renderTopbar(entry ? entry.title : '');
  showView(view);
}

/**
 * 顶栏。
 *
 * title 为空表示在首页：不显示返回键，标题是站点名，没有页签。
 * 传了 title 就是进了二层，左边出返回键，右边排这个应用自己的页签。
 */
function renderTopbar(title, tabs) {
  $('back-home-btn').hidden = !title;
  $('topbar-brand').textContent = title || 'Z-BLOG 后台';

  const nav = $('main-tabs');
  nav.innerHTML = (tabs || []).map((t, i) =>
    `<button class="tab${i === 0 ? ' is-active' : ''}" data-view="${t.view}">${escapeHtml(t.title)}</button>`
  ).join('');

  // 配置按钮只在进了某个应用时出现 —— 站点条目没有 config 这回事
  if (currentApp) {
    nav.insertAdjacentHTML('beforeend',
      '<button class="tab tab--config" id="app-config-tab" type="button">⚙ 配置</button>');
  }
}

$('main-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;

  // 配置是个弹窗，不是一个视图，所以不参与页签高亮
  if (tab.id === 'app-config-tab') {
    if (currentApp) openAppConfigDialog(currentApp);
    return;
  }
  if (tab.dataset.view) showView(tab.dataset.view);
});

$('blank-config-btn').addEventListener('click', () => {
  if (currentApp) openAppConfigDialog(currentApp);
});

function showList() {
  showView('list');
}

function showEditor() {
  showView('edit');
}

// ── 登录 ──────────────────────────────────────────────────

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  err.hidden = true;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = '登录中…';
  const resetBtn = () => { submitBtn.disabled = false; submitBtn.textContent = '登录'; };

  // 先摸一次接口，确保拿到 XSRF-TOKEN cookie
  try { await fetch('/api/admin/csrf', { credentials: 'same-origin' }); } catch (e2) { /* 忽略 */ }

  // Spring Security 的 formLogin 收表单编码，不是 JSON
  const form = new URLSearchParams();
  form.set('username', $('login-user').value);
  form.set('password', $('login-pass').value);

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-XSRF-TOKEN': readCookie('XSRF-TOKEN'),
      },
      body: form.toString(),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      err.textContent = body.message || '登录失败';
      err.hidden = false;
      return;
    }

    const me = await res.json();
    $('current-user').textContent = me.login || '';
    $('login-pass').value = '';
    showApp();
  } catch (e3) {
    err.textContent = '网络错误：' + e3.message;
    err.hidden = false;
  } finally {
    resetBtn();
  }
});

$('logout-btn').addEventListener('click', async () => {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-XSRF-TOKEN': readCookie('XSRF-TOKEN') },
    });
  } catch (e) { /* 就算失败也回登录页 */ }
  showLogin();
});

// ── 列表 ──────────────────────────────────────────────────

/** 加载骨架屏：宽度错落的灰条，比一句"加载中"更接近最终形态 */
function skeletonRows(n = 6) {
  const widths = [28, 72, 55, 44, 30, 62];
  let html = '';
  for (let i = 0; i < n; i++) {
    const w = widths[i % widths.length];
    html += `<tr>
      <td><span class="sk" style="width:26px"></span></td>
      <td><span class="sk" style="width:${w}%"></span></td>
      <td><span class="sk" style="width:80px"></span></td>
      <td><span class="sk" style="width:48px"></span></td>
      <td><span class="sk" style="width:24px"></span></td>
      <td><span class="sk" style="width:70px"></span></td>
      <td></td>
    </tr>`;
  }
  return html;
}

async function loadPosts() {
  const tbody = $('post-rows');
  tbody.innerHTML = skeletonRows();

  try {
    const params = new URLSearchParams({ page: state.page, per_page: PER_PAGE });
    if (state.query) params.set('q', state.query);

    const data = await api('/posts?' + params.toString());
    state.total = data.total;

    if (!data.items.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty">${
        state.query ? '没有匹配的文章' : '还没有文章，点右上角新建一篇'
      }</td></tr>`;
    } else {
      tbody.innerHTML = data.items.map(rowHtml).join('');
    }

    const totalPages = Math.max(1, Math.ceil(state.total / PER_PAGE));
    $('page-info').textContent = `第 ${state.page} / ${totalPages} 页 · 共 ${state.total} 篇`;
    $('prev-page').disabled = state.page <= 1;
    $('next-page').disabled = state.page >= totalPages;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function rowHtml(p) {
  const labels = p.labels.slice(0, 3)
    .map((l) => `<span class="tag">${escapeHtml(l)}</span>`).join('');

  return `
  <tr data-number="${p.number}" data-title="${escapeHtml(p.title)}">
    <td>${p.number}</td>
    <td class="cell-title" data-act="edit" title="${escapeHtml(p.title)}">
      ${p.pinned ? '<span class="pin">置顶</span>' : ''}${escapeHtml(p.title)}
    </td>
    <td>${labels || '<span class="tag">无</span>'}</td>
    <td>
      <span class="badge badge--${p.state === 'open' ? 'open' : 'draft'}">
        ${p.state === 'open' ? '已发布' : '草稿'}
      </span>
    </td>
    <td>${p.views}</td>
    <td>${formatDate(p.createdAt)}</td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

$('post-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const row = e.target.closest('tr');
  const number = Number(row.dataset.number);

  if (btn.dataset.act === 'edit') {
    openEditor(number);
  } else if (btn.dataset.act === 'delete') {
    const title = row.dataset.title || row.querySelector('.cell-title').textContent.trim();
    if (!confirm(`确定删除《${title}》？\n\n此操作不可撤销，评论也会一并删除。`)) return;
    try {
      await api('/posts/' + number, { method: 'DELETE' });
      toast('已删除');
      loadPosts();
    } catch (err) {
      toast(err.message, true);
    }
  }
});

let searchTimer = null;
$('search-input').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = e.target.value.trim();
    state.page = 1;
    loadPosts();
  }, 300);
});

$('prev-page').addEventListener('click', () => { state.page--; loadPosts(); });
$('next-page').addEventListener('click', () => { state.page++; loadPosts(); });
$('new-btn').addEventListener('click', () => openEditor(null));
$('back-btn').addEventListener('click', showList);

// ── 编辑器 ────────────────────────────────────────────────

// 本地草稿：编辑中的内容随手落到 localStorage，防止误关页面丢稿。
// 保存成功后清除；打开编辑器时若有残留草稿且与服务器内容不同则恢复。

function draftKey(number) {
  return 'zblog:draft:' + (number == null ? 'new' : number);
}

function snapshotEditor() {
  return {
    title: $('post-title').value,
    body: $('post-body').value,
    labels: $('post-labels').value,
    pinned: $('post-pinned').checked,
    // 存成排好序的字符串，比对时不必逐项比数组
    menus: selectedMenuIds().sort((a, b) => a - b).join(','),
  };
}

let draftTimer = null;
function queueDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if ($('edit-view').hidden) return;
    const snap = snapshotEditor();
    if (!snap.title && !snap.body && !snap.labels) return;   // 空编辑器不留垃圾
    try {
      localStorage.setItem(draftKey(state.editing), JSON.stringify(snap));
    } catch (e) { /* 存储满/隐私模式，忽略 */ }
  }, 600);
}

function clearDraft(number) {
  try { localStorage.removeItem(draftKey(number)); } catch (e) { /* 忽略 */ }
}

/** 有草稿且和当前内容不一致时恢复，返回是否恢复了 */
function restoreDraftIfAny() {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey(state.editing))); } catch (e) { /* 忽略 */ }
  if (!draft) return false;

  const cur = snapshotEditor();
  const same = draft.title === cur.title && draft.body === cur.body &&
               draft.labels === cur.labels && !!draft.pinned === cur.pinned &&
               (draft.menus || '') === cur.menus;
  if (same) {
    clearDraft(state.editing);   // 草稿已同步到服务器，没必要留着
    return false;
  }

  $('post-title').value = draft.title || '';
  $('post-body').value = draft.body || '';
  $('post-labels').value = draft.labels || '';
  $('post-pinned').checked = !!draft.pinned;
  // menus 是旧版草稿里没有的字段，undefined 时保持服务器上的归属不动
  if (draft.menus !== undefined) {
    checkMenuPicks(String(draft.menus).split(',').filter(Boolean).map(Number));
  }
  return true;
}

async function openEditor(number) {
  state.editing = number;

  $('post-title').value = '';
  $('post-body').value = '';
  $('post-labels').value = '';
  $('post-pinned').checked = false;
  $('upload-status').textContent = '';

  let menuIds = [];

  if (number == null) {
    $('edit-badge').textContent = '新建文章';
  } else {
    $('edit-badge').textContent = '加载中…';
    try {
      const p = await api('/posts/' + number);
      $('post-title').value = p.title;
      $('post-body').value = p.body;
      $('post-labels').value = p.labels.join(', ');
      $('post-pinned').checked = p.pinned;
      menuIds = p.menus || [];
      $('edit-badge').innerHTML =
        `#${p.number} · <span class="badge badge--${p.source === 'local' ? 'local' : 'github'}">` +
        `${p.source === 'local' ? '本地' : '来自 GitHub'}</span>`;
    } catch (e) {
      toast(e.message, true);
      return;
    }
  }

  // 必须排在恢复草稿之前：草稿比对要读菜单的当前勾选状态
  await loadMenuPicks(menuIds);

  if (restoreDraftIfAny()) toast('已恢复未保存的本地草稿');

  renderPreview();
  loadLabelChips();
  showEditor();
  $('post-title').focus();
}

// ── 编辑器里的菜单归属 ────────────────────────────────────

/** 渲染菜单勾选项；selected 是要勾上的菜单 id */
async function loadMenuPicks(selected) {
  const wrap = $('menu-picks');
  let list = [];

  try {
    list = await api('/menus');
  } catch (e) {
    // 菜单拉不到不该挡住写文章，留空就是了
    wrap.innerHTML = '';
    return;
  }

  const chosen = new Set(selected || []);
  wrap.innerHTML = list.map((m) => `
    <label class="menu-pick${chosen.has(m.id) ? ' is-on' : ''}" data-id="${m.id}">
      <input type="checkbox"${chosen.has(m.id) ? ' checked' : ''}>
      <span class="menu-pick__mark" style="background:#${escapeHtml(m.color)}">${chosen.has(m.id) ? '✓' : ''}</span>
      <span>${m.icon ? escapeHtml(m.icon) + ' ' : ''}${escapeHtml(m.title)}</span>
    </label>`).join('');
}

function selectedMenuIds() {
  const wrap = $('menu-picks');
  if (!wrap) return [];
  return Array.prototype.slice.call(wrap.querySelectorAll('input:checked'))
    .map((el) => Number(el.closest('.menu-pick').dataset.id));
}

/** 按 id 重新设置勾选状态，恢复草稿时用 */
function checkMenuPicks(ids) {
  const chosen = new Set(ids || []);
  $('menu-picks').querySelectorAll('.menu-pick').forEach((pick) => {
    const on = chosen.has(Number(pick.dataset.id));
    pick.querySelector('input').checked = on;
    pick.classList.toggle('is-on', on);
    pick.querySelector('.menu-pick__mark').textContent = on ? '✓' : '';
  });
}

$('menu-picks').addEventListener('change', (e) => {
  const pick = e.target.closest('.menu-pick');
  if (!pick) return;

  const on = e.target.checked;
  pick.classList.toggle('is-on', on);
  pick.querySelector('.menu-pick__mark').textContent = on ? '✓' : '';
  queueDraftSave();
});

async function loadLabelChips() {
  try {
    const names = await api('/labels');
    $('label-chips').innerHTML = names
      .map((n) => `<span class="chip" data-name="${escapeHtml(n)}">+ ${escapeHtml(n)}</span>`)
      .join('');
  } catch (e) {
    $('label-chips').innerHTML = '';
  }
}

$('label-chips').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;

  const input = $('post-labels');
  const current = input.value.split(',').map((s) => s.trim()).filter(Boolean);
  const name = chip.dataset.name;

  if (current.includes(name)) return;
  current.push(name);
  input.value = current.join(', ');
  queueDraftSave();
});

let saving = false;

async function save(publish) {
  if (saving) return;   // Ctrl+S 连按 / 双击不重复提交

  const title = $('post-title').value.trim();
  if (!title) {
    toast('标题不能为空', true);
    $('post-title').focus();
    return;
  }

  const payload = {
    title,
    body: $('post-body').value,
    state: publish ? 'open' : 'closed',
    pinned: $('post-pinned').checked,
    labels: $('post-labels').value.split(',').map((s) => s.trim()).filter(Boolean),
    menus: selectedMenuIds(),
  };

  const isNew = state.editing == null;
  const saveBtn = $('save-btn');
  const draftBtn = $('save-draft-btn');
  const activeBtn = publish ? saveBtn : draftBtn;
  const originalText = activeBtn.textContent;

  saving = true;
  saveBtn.disabled = draftBtn.disabled = true;
  activeBtn.textContent = publish ? '发布中…' : '保存中…';

  try {
    const saved = await api(isNew ? '/posts' : '/posts/' + state.editing, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    clearTimeout(draftTimer);
    if (isNew) clearDraft(null);
    clearDraft(saved.number);
    state.editing = saved.number;
    toast(publish ? '已发布' : '已存为草稿');
    showList();
  } catch (e) {
    toast(e.message, true);
  } finally {
    saving = false;
    saveBtn.disabled = draftBtn.disabled = false;
    activeBtn.textContent = originalText;
  }
}

$('save-btn').addEventListener('click', () => save(true));
$('save-draft-btn').addEventListener('click', () => save(false));

// ── Markdown 预览 ─────────────────────────────────────────

function renderPreview() {
  const md = $('post-body').value;
  const box = $('preview');
  if (typeof marked === 'undefined') {
    box.textContent = md;
  } else {
    box.innerHTML = marked.parse(md || '');
  }
  const chars = md.replace(/\s/g, '').length;
  $('word-count').textContent = chars ? `${chars} 字` : '';
}

$('post-body').addEventListener('input', () => { renderPreview(); queueDraftSave(); });
$('post-title').addEventListener('input', queueDraftSave);
$('post-labels').addEventListener('input', queueDraftSave);
$('post-pinned').addEventListener('change', queueDraftSave);

// ── 编辑器工具条 ──────────────────────────────────────────

document.querySelector('.editor-toolbar').addEventListener('click', (e) => {
  const tool = e.target.closest('.tool');
  if (!tool || tool.id === 'upload-btn') return;

  const ta = $('post-body');
  const { selectionStart: s, selectionEnd: en, value } = ta;
  const selected = value.slice(s, en);

  let next, cursor;
  if (tool.dataset.wrap) {
    const w = tool.dataset.wrap;
    next = value.slice(0, s) + w + selected + w + value.slice(en);
    cursor = s + w.length + selected.length + (selected ? w.length : 0);
  } else if (tool.dataset.prefix) {
    // 前缀类作用于整行
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    next = value.slice(0, lineStart) + tool.dataset.prefix + value.slice(lineStart);
    cursor = s + tool.dataset.prefix.length;
  } else {
    return;
  }

  ta.value = next;
  ta.focus();
  ta.setSelectionRange(cursor, cursor);
  renderPreview();
  queueDraftSave();
});

// ── 图片上传 ──────────────────────────────────────────────

$('upload-btn').addEventListener('click', () => $('upload-input').click());

$('upload-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await uploadImage(file);
  e.target.value = '';   // 允许连续上传同一个文件
});

// 直接把图片粘进编辑器
$('post-body').addEventListener('paste', async (e) => {
  const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  await uploadImage(item.getAsFile());
});

async function uploadImage(file) {
  const status = $('upload-status');
  status.textContent = '上传中…';

  try {
    const form = new FormData();
    form.append('file', file);

    const data = await api('/upload', { method: 'POST', body: form });

    const ta = $('post-body');
    const pos = ta.selectionStart;
    ta.value = ta.value.slice(0, pos) + data.markdown + ta.value.slice(ta.selectionEnd);
    ta.focus();
    ta.setSelectionRange(pos + data.markdown.length, pos + data.markdown.length);

    renderPreview();
    queueDraftSave();
    status.textContent = '已插入';
    setTimeout(() => { status.textContent = ''; }, 2000);
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
}

// Ctrl/Cmd + S 保存
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('edit-view').hidden) {
    e.preventDefault();
    save(true);
  }
});

// ── 启动：先问问自己登没登 ────────────────────────────────

(async function boot() {
  try {
    const me = await api('/me');
    $('current-user').textContent = me.login || '';
    showApp();
  } catch (e) {
    showLogin();   // api() 在 401 时已经切过视图了，这里兜底
  }
})();

/* ══════════════════════════════════════════════════════════
   站点管理：菜单 / 标签 / 相册 / 个人信息
   ══════════════════════════════════════════════════════════ */

// ── 通用弹窗 ──────────────────────────────────────────────
//
// 三个模块的编辑表单结构一模一样（几个字段 + 保存），各写一份 HTML
// 只会重复三遍。这里用字段描述生成表单，调用方只关心数据。

let modalSubmit = null;

/**
 * fields: [{ key, label, type, value, placeholder, hint, options, list, half }]
 * type 支持 text / number / date / color / select / switch，默认 text。
 * 相邻两个 half 字段会并排放一行。
 */
function openModal(title, fields, onSubmit) {
  $('modal-title').textContent = title;

  const html = [];
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].half && fields[i + 1] && fields[i + 1].half) {
      html.push('<div class="modal__row">' + fieldHtml(fields[i]) + fieldHtml(fields[i + 1]) + '</div>');
      i++;
    } else {
      html.push(fieldHtml(fields[i]));
    }
  }
  $('modal-body').innerHTML = html.join('');

  // 色块和十六进制输入互相同步，改哪边都行
  $('modal-body').querySelectorAll('[data-color-for]').forEach((picker) => {
    const text = $('f-' + picker.dataset.colorFor);
    picker.addEventListener('input', () => { text.value = picker.value.replace('#', ''); });
    text.addEventListener('input', () => {
      const v = text.value.trim().replace('#', '');
      if (/^[0-9a-fA-F]{6}$/.test(v)) picker.value = '#' + v;
    });
  });

  modalSubmit = onSubmit;
  $('modal').hidden = false;

  const first = $('modal-body').querySelector('input:not([type=color]), select, textarea');
  if (first) first.focus();
}

function fieldHtml(f) {
  const id = 'f-' + f.key;
  const val = f.value == null ? '' : String(f.value);
  const hint = f.hint ? `<p class="field-hint">${escapeHtml(f.hint)}</p>` : '';
  let control;

  if (f.type === 'select') {
    const opts = (f.options || [])
      .map((o) => `<option value="${escapeHtml(o.value)}"${o.value === val ? ' selected' : ''}>${escapeHtml(o.label)}</option>`)
      .join('');
    control = `<select class="meta-input" id="${id}">${opts}</select>`;

  } else if (f.type === 'switch') {
    return `<div class="meta-item"><div class="switch-row">
      <label class="switch"><input type="checkbox" id="${id}"${val === 'true' ? ' checked' : ''}><span></span></label>
      <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    </div>${hint}</div>`;

  } else if (f.type === 'textarea') {
    control = `<textarea class="meta-input meta-input--area" id="${id}"
                 placeholder="${escapeHtml(f.placeholder || '')}" rows="3">${escapeHtml(val)}</textarea>`;

  } else if (f.type === 'color') {
    const hex = /^[0-9a-fA-F]{6}$/.test(val) ? val : '64748b';
    control = `<div class="color-pick">
      <input type="color" value="#${hex}" data-color-for="${f.key}" aria-label="选择颜色">
      <input class="meta-input" type="text" id="${id}" value="${escapeHtml(hex)}" placeholder="64748b" maxlength="7">
    </div>`;

  } else {
    const listAttr = f.list ? ` list="dl-${f.key}"` : '';
    const dl = f.list
      ? `<datalist id="dl-${f.key}">${f.list.map((o) => `<option value="${escapeHtml(o)}"></option>`).join('')}</datalist>`
      : '';
    control = `<input class="meta-input" type="${f.type || 'text'}" id="${id}" value="${escapeHtml(val)}"
                 placeholder="${escapeHtml(f.placeholder || '')}"${listAttr}>${dl}`;
  }

  return `<div class="meta-item">
    <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    ${control}${hint}
  </div>`;
}

function readModal(fields) {
  const out = {};
  fields.forEach((f) => {
    const el = $('f-' + f.key);
    if (!el) return;
    out[f.key] = f.type === 'switch' ? el.checked
               : f.type === 'number' ? (el.value === '' ? null : Number(el.value))
               : el.value.trim();
  });
  return out;
}

function closeModal() {
  $('modal').hidden = true;
  $('modal-body').innerHTML = '';
  modalSubmit = null;
}

$('modal').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) closeModal();
});

$('modal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!modalSubmit) return;

  const btn = $('modal-save');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    await modalSubmit();
    closeModal();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('modal').hidden) closeModal();
});

// ── 菜单 ──────────────────────────────────────────────────

let menuList = [];

async function loadMenus() {
  const tbody = $('menu-rows');
  tbody.innerHTML = `<tr><td colspan="7"><span class="sk" style="width:40%"></span></td></tr>`;

  try {
    menuList = await api('/menus');
    tbody.innerHTML = menuList.length
      ? menuList.map(menuRowHtml).join('')
      : `<tr><td colspan="7" class="empty">还没有菜单，点右上角新建一个</td></tr>`;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function menuRowHtml(m, i) {
  return `
  <tr data-id="${m.id}">
    <td class="col-sort">
      <button class="sort-btn" data-act="up" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="sort-btn" data-act="down" title="下移" ${i === menuList.length - 1 ? 'disabled' : ''}>↓</button>
    </td>
    <td class="cell-title" data-act="edit">
      ${m.icon ? escapeHtml(m.icon) + ' ' : ''}<span class="dot" style="background:#${escapeHtml(m.color)}"></span>${escapeHtml(m.title)}
    </td>
    <td><span class="badge ${m.kind === 'link' ? 'badge--github' : 'badge--local'}">${m.kind === 'link' ? '链接' : '标签'}</span></td>
    <td><span class="mono-sm truncate" title="${escapeHtml(m.target)}">${escapeHtml(m.target)}</span></td>
    <td><span class="truncate" title="${escapeHtml(m.description)}">${escapeHtml(m.description || '—')}</span></td>
    <td><span class="badge badge--${m.visible ? 'open' : 'draft'}">${m.visible ? '显示' : '隐藏'}</span></td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

function menuFields(m) {
  return [
    { key: 'title', label: '名称', value: m.title, placeholder: '导航上显示的文字' },
    { key: 'icon',  label: '图标', value: m.icon, placeholder: '一个 emoji 即可', half: true },
    { key: 'color', label: '颜色', type: 'color', value: m.color, half: true },
    {
      key: 'kind', label: '类型', type: 'select', value: m.kind,
      options: [{ value: 'label', label: '标签 —— 筛出该标签下的文章' },
                { value: 'link',  label: '链接 —— 跳到指定地址' }],
    },
    { key: 'target', label: '目标', value: m.target,
      placeholder: 'article 或 /photos.html',
      hint: '类型选「标签」填标签名，选「链接」填地址。' },
    { key: 'description', label: '说明', value: m.description, placeholder: '选填，鼠标悬停时显示' },
    { key: 'visible', label: '在导航中显示', type: 'switch', value: m.visible },
  ];
}

function openMenuModal(menu) {
  const isNew = !menu;
  const m = menu || { title: '', icon: '', color: '64748b', kind: 'label', target: '', description: '', visible: true };
  const fields = menuFields(m);

  openModal(isNew ? '新建菜单' : '编辑菜单', fields, async () => {
    const payload = readModal(fields);
    await api(isNew ? '/menus' : '/menus/' + m.id, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    toast(isNew ? '已创建' : '已保存');
    loadMenus();
  });
}

$('new-menu-btn').addEventListener('click', () => openMenuModal(null));

$('menu-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const index = menuList.findIndex((m) => m.id === id);
  const menu = menuList[index];
  const act = btn.dataset.act;

  if (act === 'edit') {
    openMenuModal(menu);

  } else if (act === 'delete') {
    if (!confirm(`确定删除菜单「${menu.title}」？`)) return;
    try {
      await api('/menus/' + id, { method: 'DELETE' });
      toast('已删除');
      loadMenus();
    } catch (err) { toast(err.message, true); }

  } else if (act === 'up' || act === 'down') {
    // 本地换位后把整串 id 发回去，服务端按数组顺序重排
    const to = act === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= menuList.length) return;

    const order = menuList.map((m) => m.id);
    const swap = order[index];
    order[index] = order[to];
    order[to] = swap;

    try {
      menuList = await api('/menus/order', { method: 'PUT', body: JSON.stringify(order) });
      $('menu-rows').innerHTML = menuList.map(menuRowHtml).join('');
    } catch (err) { toast(err.message, true); }
  }
});

// ── 标签 ──────────────────────────────────────────────────

let labelList = [];

async function loadLabels() {
  const tbody = $('label-rows');
  tbody.innerHTML = `<tr><td colspan="5"><span class="sk" style="width:40%"></span></td></tr>`;

  try {
    labelList = await api('/labels/detail');
    tbody.innerHTML = labelList.length
      ? labelList.map(labelRowHtml).join('')
      : `<tr><td colspan="5" class="empty">还没有标签，写文章时填上就会自动创建</td></tr>`;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function labelRowHtml(l) {
  return `
  <tr data-id="${l.id}">
    <td class="cell-title" data-act="edit">
      <span class="dot" style="background:#${escapeHtml(l.color)}"></span>${escapeHtml(l.name)}
    </td>
    <td><span class="mono-sm">#${escapeHtml(l.color)}</span></td>
    <td><span class="truncate" title="${escapeHtml(l.description)}">${escapeHtml(l.description || '—')}</span></td>
    <td>${l.posts}</td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

function openLabelModal(label) {
  const isNew = !label;
  const l = label || { name: '', color: '64748b', description: '' };
  const fields = [
    { key: 'name', label: '标签名', value: l.name, placeholder: 'article',
      hint: isNew ? '' : '改名是原地修改，已用这个标签的文章会自动跟着变。' },
    { key: 'color', label: '颜色', type: 'color', value: l.color },
    { key: 'description', label: '描述', value: l.description, placeholder: '选填' },
  ];

  openModal(isNew ? '新建标签' : '编辑标签', fields, async () => {
    const payload = readModal(fields);
    await api(isNew ? '/labels' : '/labels/' + l.id, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    toast(isNew ? '已创建' : '已保存');
    loadLabels();
  });
}

$('new-label-btn').addEventListener('click', () => openLabelModal(null));

$('label-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const label = labelList.find((l) => l.id === id);

  if (btn.dataset.act === 'edit') {
    openLabelModal(label);
    return;
  }

  const warn = label.posts > 0
    ? `确定删除标签「${label.name}」？\n\n还有 ${label.posts} 篇文章在用它，删除后这些文章会失去该标签（文章本身不受影响）。`
    : `确定删除标签「${label.name}」？`;
  if (!confirm(warn)) return;

  try {
    // 有文章在用时后端要求 force，前面已经确认过了
    await api('/labels/' + id + (label.posts > 0 ? '?force=true' : ''), { method: 'DELETE' });
    toast('已删除');
    loadLabels();
  } catch (err) { toast(err.message, true); }
});

// ── 相册 ──────────────────────────────────────────────────

let photoList = [];
let albumNames = [];

async function loadPhotos() {
  const grid = $('photo-grid');
  grid.innerHTML = `<div class="empty">加载中…</div>`;

  try {
    const album = $('album-filter').value;
    const data = await api('/photos' + (album ? '?album=' + encodeURIComponent(album) : ''));
    photoList = data.items || [];
    albumNames = data.albums || [];

    renderAlbumFilter(album);
    grid.innerHTML = photoList.length
      ? photoList.map(photoCardHtml).join('')
      : `<div class="empty">${album ? '这个相册还是空的' : '还没有照片，点右上角上传'}</div>`;
  } catch (e) {
    grid.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

function renderAlbumFilter(selected) {
  $('album-filter').innerHTML =
    `<option value="">全部相册</option>` +
    albumNames.map((a) => `<option value="${escapeHtml(a)}"${a === selected ? ' selected' : ''}>${escapeHtml(a)}</option>`).join('');
}

function photoCardHtml(p) {
  const when = (p.takenAt || p.createdAt || '').slice(0, 10);
  return `
  <div class="photo-card" data-id="${p.id}">
    <img class="photo-card__img" src="${escapeHtml(p.url)}" alt="${escapeHtml(p.title)}" loading="lazy">
    <div class="photo-card__body">
      <div class="photo-card__title truncate" title="${escapeHtml(p.title)}">${escapeHtml(p.title || '未命名')}</div>
      <div class="photo-card__meta">
        <span class="truncate">${escapeHtml(p.album || '未分组')}</span>
        <span>·</span>
        <span>${escapeHtml(when)}</span>
      </div>
      <div class="photo-card__act">
        <button class="btn--link" data-act="edit">编辑</button>
        <button class="btn--link" data-act="copy">复制地址</button>
        <button class="btn--link is-danger" data-act="delete">删除</button>
      </div>
    </div>
  </div>`;
}

function openPhotoModal(photo) {
  const fields = [
    { key: 'title', label: '标题', value: photo.title, placeholder: '选填' },
    { key: 'album', label: '相册', value: photo.album, placeholder: '未分组', list: albumNames,
      hint: '填一个新名字就会创建新相册。' },
    { key: 'takenAt', label: '拍摄日期', type: 'date', value: (photo.takenAt || '').slice(0, 10), half: true },
    { key: 'sortOrder', label: '排序值', type: 'number', value: photo.sortOrder, half: true,
      hint: '越小越靠前。' },
    { key: 'description', label: '描述', value: photo.description, placeholder: '选填' },
    { key: 'url', label: '图片地址', value: photo.url },
  ];

  openModal('编辑照片', fields, async () => {
    await api('/photos/' + photo.id, { method: 'PUT', body: JSON.stringify(readModal(fields)) });
    toast('已保存');
    loadPhotos();
  });
}

$('album-filter').addEventListener('change', loadPhotos);
$('upload-photo-btn').addEventListener('click', () => $('photo-input').click());

$('photo-input').addEventListener('change', async (e) => {
  await uploadPhotos(Array.from(e.target.files));
  e.target.value = '';
});

/** 逐张串行上传：并发几十张会把连接和后端一起打满，收益也不大 */
async function uploadPhotos(files) {
  const images = files.filter((f) => f.type.startsWith('image/'));
  if (!images.length) return;

  const album = $('album-filter').value;
  const btn = $('upload-photo-btn');
  const original = btn.textContent;
  btn.disabled = true;

  let done = 0;
  for (const file of images) {
    btn.textContent = `上传中 ${done + 1}/${images.length}…`;
    try {
      const form = new FormData();
      form.append('file', file);
      // 文件名去掉扩展名当默认标题，总比一片"未命名"强
      form.append('title', file.name.replace(/\.[^.]+$/, ''));
      if (album) form.append('album', album);

      await api('/photos/upload', { method: 'POST', body: form });
      done++;
    } catch (err) {
      toast(`${file.name}：${err.message}`, true);
    }
  }

  btn.disabled = false;
  btn.textContent = original;
  if (done) toast(`已上传 ${done} 张`);
  loadPhotos();
}

$('photo-grid').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('.photo-card').dataset.id);
  const photo = photoList.find((p) => p.id === id);

  if (btn.dataset.act === 'edit') {
    openPhotoModal(photo);

  } else if (btn.dataset.act === 'copy') {
    const url = new URL(photo.url, location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      toast('地址已复制');
    } catch (err) {
      // 非 https 或用户拒绝了剪贴板权限，退回到让人手动复制
      prompt('复制这个地址：', url);
    }

  } else if (btn.dataset.act === 'delete') {
    if (!confirm('确定从相册移除这张照片？\n\n文件本身还留在服务器上，已插进文章的图片不会裂。')) return;
    try {
      await api('/photos/' + id, { method: 'DELETE' });
      toast('已删除');
      loadPhotos();
    } catch (err) { toast(err.message, true); }
  }
});

// 拖拽上传
const dropzone = $('photo-dropzone');
['dragenter', 'dragover'].forEach((ev) => dropzone.addEventListener(ev, (e) => {
  e.preventDefault();
  dropzone.classList.add('is-over');
}));
['dragleave', 'drop'].forEach((ev) => dropzone.addEventListener(ev, (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-over');
}));
dropzone.addEventListener('drop', (e) => uploadPhotos(Array.from(e.dataTransfer.files)));

// ── 个人信息 ──────────────────────────────────────────────

const PROFILE_FIELDS = {
  'profile-name':      'name',
  'profile-avatar':    'avatarUrl',
  'profile-bio':       'bio',
  'profile-location':  'location',
  'profile-blog':      'blog',
  'profile-html':      'htmlUrl',
  'profile-followers': 'followers',
  'profile-repos':     'publicRepos',
};

async function loadProfile() {
  try {
    const p = await api('/profile');
    $('profile-login').value = p.login || '';
    Object.keys(PROFILE_FIELDS).forEach((id) => {
      const key = PROFILE_FIELDS[id];
      $(id).value = p[key] == null ? '' : p[key];
    });
    $('profile-current-pass').value = '';
    $('profile-new-pass').value = '';
    updateAvatarPreview();
  } catch (e) {
    toast(e.message, true);
  }
}

function updateAvatarPreview() {
  const url = $('profile-avatar').value.trim();
  const img = $('avatar-preview');
  img.hidden = !url;
  if (url) img.src = url;
}

$('profile-avatar').addEventListener('input', updateAvatarPreview);
$('avatar-preview').addEventListener('error', () => { $('avatar-preview').hidden = true; });

$('avatar-upload-btn').addEventListener('click', () => $('avatar-input').click());

$('avatar-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  const status = $('avatar-status');
  status.textContent = '上传中…';
  try {
    const form = new FormData();
    form.append('file', file);
    const data = await api('/upload', { method: 'POST', body: form });
    $('profile-avatar').value = data.url;
    updateAvatarPreview();
    status.textContent = '已上传，别忘了保存';
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
});

$('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = {};
  Object.keys(PROFILE_FIELDS).forEach((id) => {
    const el = $(id);
    payload[PROFILE_FIELDS[id]] = el.type === 'number' ? Number(el.value || 0) : el.value.trim();
  });

  const next = $('profile-new-pass').value;
  if (next) {
    if (!$('profile-current-pass').value) {
      toast('改密码要先填当前密码', true);
      $('profile-current-pass').focus();
      return;
    }
    payload.currentPassword = $('profile-current-pass').value;
    payload.newPassword = next;
  }

  const btn = $('profile-save-btn');
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    await api('/profile', { method: 'PUT', body: JSON.stringify(payload) });
    toast(next ? '已保存，密码也改好了' : '已保存');
    $('profile-current-pass').value = '';
    $('profile-new-pass').value = '';
    $('avatar-status').textContent = '';
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
  }
});

/* ══════════════════════════════════════════════════════════
   页面搭建器
   ──────────────────────────────────────────────────────────
   左边区块库、中间画布、右边属性面板。

   区块有哪些类型、各自什么字段，全部读 js/blocks.js 里的 BLOCK_TYPES ——
   那也是前台渲染用的同一份定义，所以属性面板里能配的，前台一定认得。
   ══════════════════════════════════════════════════════════ */

const builder = {
  list: [],        // 全部页面（列表用）
  page: null,      // 当前编辑的页面
  layout: [],      // 当前页面的区块数组
  selected: null,  // 选中的区块 id
  dirty: false,
  menus: [],       // menu 型字段的下拉数据
  albums: [],      // album 型字段的下拉数据
};

// ── 加载 ──────────────────────────────────────────────────

async function loadPages() {
  try {
    builder.list = await api('/pages');
  } catch (e) {
    toast(e.message, true);
    return;
  }

  renderBlockLib();
  renderPageSelect();

  // 优先停在首页上，那是最常改的一张
  const home = builder.list.find((p) => p.slug === 'home');
  const target = builder.page
    ? builder.list.find((p) => p.id === builder.page.id) || home || builder.list[0]
    : home || builder.list[0];

  if (target) openPage(target.id);
  else renderCanvas();

  // 数据源下拉要用，拉一次缓存住
  loadBuilderSources();
}

async function loadBuilderSources() {
  try { builder.menus = await api('/menus'); } catch (e) { builder.menus = []; }
  try {
    const data = await api('/photos');
    builder.albums = data.albums || [];
  } catch (e) { builder.albums = []; }
}

async function openPage(id) {
  if (builder.dirty && !confirm('当前页面有未保存的改动，切走就丢了。确定继续？')) {
    renderPageSelect();   // 把下拉拨回原来那一项
    return;
  }

  try {
    const page = await api('/pages/' + id);
    builder.page = page;
    builder.layout = parseLayout(page.layout);
    builder.selected = null;
    builder.dirty = false;

    $('page-published').checked = page.published;
    renderPageSelect();
    renderCanvas();
    renderProps();
    setMode('structure');
  } catch (e) {
    toast(e.message, true);
  }
}

function renderPageSelect() {
  $('page-select').innerHTML = builder.list.map((p) =>
    `<option value="${p.id}"${builder.page && p.id === builder.page.id ? ' selected' : ''}>` +
    `${escapeHtml(p.title)}${p.published ? '' : '（草稿）'}</option>`).join('');
}

// ── 区块库 ────────────────────────────────────────────────

function renderBlockLib() {
  const byGroup = {};
  Object.keys(BLOCK_TYPES).forEach((type) => {
    const def = BLOCK_TYPES[type];
    (byGroup[def.group] = byGroup[def.group] || []).push({ type, def });
  });

  $('block-lib').innerHTML = BLOCK_GROUPS
    .filter((g) => byGroup[g])
    .map((g) => `<div class="lib__group">${escapeHtml(g)}</div>` + byGroup[g].map(({ type, def }) => `
      <button class="lib-item" draggable="true" data-type="${escapeHtml(type)}" title="${escapeHtml(def.desc)}">
        <span class="lib-item__icon">${def.icon}</span>
        <span>
          <span class="lib-item__name">${escapeHtml(def.name)}</span>
          <span class="lib-item__desc">${escapeHtml(def.desc)}</span>
        </span>
      </button>`).join(''))
    .join('');
}

$('block-lib').addEventListener('click', (e) => {
  const item = e.target.closest('.lib-item');
  if (item) addBlock(item.dataset.type, builder.layout.length);
});

$('block-lib').addEventListener('dragstart', (e) => {
  const item = e.target.closest('.lib-item');
  if (!item) return;
  // 从库里拖 = 新建；从画布上拖 = 移动。用不同的 key 区分
  e.dataTransfer.setData('text/block-type', item.dataset.type);
  e.dataTransfer.effectAllowed = 'copy';
});

function addBlock(type, at) {
  if (!BLOCK_TYPES[type] || !builder.page) return;

  const block = {
    // 时间戳加随机后缀，够一个页面内不重复了
    id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    type,
    visible: true,
    props: blockDefaults(type),
  };

  builder.layout.splice(Math.max(0, Math.min(at, builder.layout.length)), 0, block);
  builder.selected = block.id;
  markDirty();
  renderCanvas();
  renderProps();
}

// ── 画布 ──────────────────────────────────────────────────

function renderCanvas() {
  const canvas = $('canvas-structure');

  if (!builder.page) {
    canvas.innerHTML = `<div class="canvas-empty">
      <span class="canvas-empty__big">🗂</span>
      还没有页面
      <div class="canvas-empty__hint">点上面的 ＋ 建一个</div>
    </div>`;
    return;
  }

  if (!builder.layout.length) {
    canvas.innerHTML = `<div class="canvas-empty">
      <span class="canvas-empty__big">🧩</span>
      这个页面还是空的
      <div class="canvas-empty__hint">从左边点一个区块加进来，或者直接拖过来</div>
    </div>
    <div class="canvas-drop" data-drop="0"></div>`;
    return;
  }

  canvas.innerHTML = builder.layout.map(blockCardHtml).join('') +
    `<div class="canvas-drop" data-drop="${builder.layout.length}"></div>`;
}

function blockCardHtml(block, i) {
  const def = BLOCK_TYPES[block.type];
  const name = def ? def.name : '未知区块';
  const icon = def ? def.icon : '❓';

  return `
  <div class="bcard${block.id === builder.selected ? ' is-active' : ''}${block.visible === false ? ' is-hidden' : ''}"
       data-id="${escapeHtml(block.id)}" data-index="${i}" draggable="true">
    <span class="bcard__grip" title="拖动排序">⋮⋮</span>
    <span class="bcard__icon">${icon}</span>
    <span class="bcard__body">
      <span class="bcard__name">${escapeHtml(name)}</span>
      <span class="bcard__sum">${escapeHtml(blockSummary(block))}</span>
    </span>
    <span class="bcard__acts">
      <button class="bcard__act" data-act="toggle" title="${block.visible === false ? '显示' : '隐藏'}">${block.visible === false ? '🚫' : '👁'}</button>
      <button class="bcard__act" data-act="copy" title="复制一份">⧉</button>
      <button class="bcard__act is-danger" data-act="remove" title="删除">✕</button>
    </span>
  </div>`;
}

$('canvas-structure').addEventListener('click', (e) => {
  const card = e.target.closest('.bcard');
  if (!card) return;

  const id = card.dataset.id;
  const at = builder.layout.findIndex((b) => b.id === id);
  const act = e.target.closest('[data-act]');

  if (!act) {
    builder.selected = id;
    renderCanvas();
    renderProps();
    return;
  }

  if (act.dataset.act === 'toggle') {
    builder.layout[at].visible = builder.layout[at].visible === false;
  } else if (act.dataset.act === 'copy') {
    const copy = JSON.parse(JSON.stringify(builder.layout[at]));
    copy.id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    builder.layout.splice(at + 1, 0, copy);
    builder.selected = copy.id;
  } else if (act.dataset.act === 'remove') {
    builder.layout.splice(at, 1);
    if (builder.selected === id) builder.selected = null;
  }

  markDirty();
  renderCanvas();
  renderProps();
});

// 拖拽：库里拖进来是新建，画布内拖是换位置
let dragFrom = null;

$('canvas-structure').addEventListener('dragstart', (e) => {
  const card = e.target.closest('.bcard');
  if (!card) return;
  dragFrom = Number(card.dataset.index);
  card.classList.add('is-dragging');
  e.dataTransfer.effectAllowed = 'move';
  // Firefox 不设点数据就不触发 drop
  e.dataTransfer.setData('text/plain', card.dataset.id);
});

$('canvas-structure').addEventListener('dragend', () => {
  dragFrom = null;
  $('canvas-structure').querySelectorAll('.is-dragging, .is-over')
    .forEach((el) => el.classList.remove('is-dragging', 'is-over'));
});

$('canvas-structure').addEventListener('dragover', (e) => {
  const target = e.target.closest('.bcard, .canvas-drop');
  if (!target) return;
  e.preventDefault();

  $('canvas-structure').querySelectorAll('.is-over').forEach((el) => el.classList.remove('is-over'));
  target.classList.add('is-over');
});

$('canvas-structure').addEventListener('drop', (e) => {
  const target = e.target.closest('.bcard, .canvas-drop');
  if (!target) return;
  e.preventDefault();
  target.classList.remove('is-over');

  const at = target.classList.contains('canvas-drop')
    ? Number(target.dataset.drop)
    : Number(target.dataset.index);

  const newType = e.dataTransfer.getData('text/block-type');
  if (newType) {
    addBlock(newType, at);
    return;
  }

  if (dragFrom == null || dragFrom === at) return;

  const [moved] = builder.layout.splice(dragFrom, 1);
  // 往后拖时，抽走自己会让目标位置前移一格
  builder.layout.splice(dragFrom < at ? at - 1 : at, 0, moved);
  dragFrom = null;

  markDirty();
  renderCanvas();
});

// ── 属性面板 ──────────────────────────────────────────────

function selectedBlock() {
  return builder.layout.find((b) => b.id === builder.selected) || null;
}

function renderProps() {
  const panel = $('prop-panel');
  const block = selectedBlock();

  $('prop-back').hidden = !block;

  if (!builder.page) {
    $('prop-title').textContent = '页面设置';
    panel.innerHTML = `<p class="props__empty">先建一个页面吧。</p>`;
    return;
  }

  if (!block) {
    $('prop-title').textContent = '页面设置';
    panel.innerHTML = pagePropsHtml();
    return;
  }

  const def = BLOCK_TYPES[block.type];
  if (!def) {
    $('prop-title').textContent = '未知区块';
    panel.innerHTML = `<p class="props__empty">认不出「${escapeHtml(block.type)}」这个区块，
      多半是从更新的版本降级回来的。删掉它，或者升回去再编辑。</p>`;
    return;
  }

  $('prop-title').textContent = def.name;
  const props = Object.assign(blockDefaults(block.type), block.props || {});

  panel.innerHTML = `<div class="props__section">${escapeHtml(def.desc)}</div>` +
    def.fields
      // showIf 让「数据源选了菜单才显示菜单下拉」这种联动成为可能
      .filter((f) => !f.showIf || f.showIf(props))
      .map((f) => propFieldHtml(f, props[f.key]))
      .join('');
}

function pagePropsHtml() {
  const p = builder.page;
  const isHome = p.slug === 'home';

  return `
    <div class="props__section">这个页面本身</div>
    <div class="meta-item">
      <label class="meta-label" for="pg-title">标题</label>
      <input class="meta-input" type="text" id="pg-title" value="${escapeHtml(p.title)}">
    </div>
    <div class="meta-item">
      <label class="meta-label" for="pg-slug">地址</label>
      <input class="meta-input" type="text" id="pg-slug" value="${escapeHtml(p.slug)}"${isHome ? ' disabled' : ''}>
      <p class="field-hint">${isHome
        ? '首页的地址固定，发布后接管站点首页。'
        : '前台访问 #/p/' + escapeHtml(p.slug) + '，只能用小写字母、数字和连字符。'}</p>
    </div>
    <div class="meta-item">
      <label class="meta-label" for="pg-desc">备注</label>
      <input class="meta-input" type="text" id="pg-desc" value="${escapeHtml(p.description)}">
      <p class="field-hint">只给自己看，前台不显示。</p>
    </div>
    <div class="props__section">操作</div>
    <p class="props__empty">
      想让菜单指向这个页面：去「菜单」那一栏新建一项，类型选「页面」，目标填
      <code>${escapeHtml(p.slug)}</code>。
    </p>
    ${isHome ? '' : `<button class="btn btn--ghost btn--block" id="pg-delete">删除这个页面</button>`}`;
}

function propFieldHtml(f, value) {
  const id = 'pf-' + f.key;
  const val = value == null ? '' : String(value);
  const hint = f.hint ? `<p class="field-hint">${escapeHtml(f.hint)}</p>` : '';
  let control;

  if (f.type === 'select' || f.type === 'menu' || f.type === 'album') {
    let options = f.options || [];
    if (f.type === 'menu') {
      options = [{ value: '', label: '（选一个菜单）' }]
        .concat(builder.menus.map((m) => ({ value: String(m.id), label: m.title })));
    } else if (f.type === 'album') {
      options = [{ value: '', label: '全部相册' }]
        .concat(builder.albums.map((a) => ({ value: a, label: a })));
    }
    control = `<select class="meta-input" id="${id}" data-key="${escapeHtml(f.key)}">` +
      options.map((o) => `<option value="${escapeHtml(o.value)}"${String(o.value) === val ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('') +
      `</select>`;

  } else if (f.type === 'switch') {
    return `<div class="meta-item"><div class="switch-row">
      <label class="switch"><input type="checkbox" id="${id}" data-key="${escapeHtml(f.key)}"${value ? ' checked' : ''}><span></span></label>
      <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    </div>${hint}</div>`;

  } else if (f.type === 'textarea') {
    control = `<textarea class="meta-input" id="${id}" data-key="${escapeHtml(f.key)}"
      rows="${f.rows || 6}" style="resize:vertical;line-height:1.6">${escapeHtml(val)}</textarea>`;

  } else if (f.type === 'image') {
    control = `<div class="img-field">
        <input class="meta-input" type="text" id="${id}" data-key="${escapeHtml(f.key)}" value="${escapeHtml(val)}" placeholder="/uploads/… 或 https://">
        <button class="btn btn--ghost" type="button" data-upload-for="${escapeHtml(f.key)}">上传</button>
      </div>
      ${val ? `<img class="img-preview" src="${escapeHtml(val)}" alt="">` : ''}`;

  } else {
    control = `<input class="meta-input" type="${f.type === 'number' ? 'number' : 'text'}" id="${id}"
      data-key="${escapeHtml(f.key)}" value="${escapeHtml(val)}"
      ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}>`;
  }

  return `<div class="meta-item">
    <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    ${control}${hint}
  </div>`;
}

/** 属性面板里任何一个输入变化都走这里 */
$('prop-panel').addEventListener('input', (e) => {
  const el = e.target;

  // 页面自身的三个字段
  if (el.id === 'pg-title' || el.id === 'pg-slug' || el.id === 'pg-desc') {
    const key = { 'pg-title': 'title', 'pg-slug': 'slug', 'pg-desc': 'description' }[el.id];
    builder.page[key] = el.value;
    if (key === 'title') renderPageSelect();
    markDirty();
    return;
  }

  const key = el.dataset.key;
  const block = selectedBlock();
  if (!key || !block) return;

  block.props = block.props || {};
  block.props[key] = el.type === 'checkbox' ? el.checked
                   : el.type === 'number' ? (el.value === '' ? null : Number(el.value))
                   : el.value;

  markDirty();
  refreshCard(block);

  // 选择类字段可能带联动（showIf），整块重画一次面板
  if (el.tagName === 'SELECT' || el.type === 'checkbox') renderProps();
});

$('prop-panel').addEventListener('change', (e) => {
  if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') {
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  }
});

$('prop-panel').addEventListener('click', async (e) => {
  if (e.target.id === 'pg-delete') {
    if (!confirm(`确定删除页面「${builder.page.title}」？此操作不可撤销。`)) return;
    try {
      await api('/pages/' + builder.page.id, { method: 'DELETE' });
      toast('已删除');
      builder.page = null;
      builder.dirty = false;
      loadPages();
    } catch (err) { toast(err.message, true); }
    return;
  }

  const upload = e.target.closest('[data-upload-for]');
  if (upload) pickImageFor(upload.dataset.uploadFor);
});

/** 图片字段的「上传」：借用现成的 /upload 接口，回填地址 */
function pickImageFor(key) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;

    const block = selectedBlock();
    if (!block) return;

    toast('上传中…');
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await api('/upload', { method: 'POST', body: form });

      block.props[key] = data.url;
      markDirty();
      refreshCard(block);
      renderProps();
      toast('已插入');
    } catch (err) {
      toast(err.message, true);
    }
  });

  input.click();
}

$('prop-back').addEventListener('click', () => {
  builder.selected = null;
  renderCanvas();
  renderProps();
});

/** 只更新那一张卡片的摘要，不整块重绘 —— 输入时重绘会打断打字 */
function refreshCard(block) {
  const card = $('canvas-structure').querySelector(`.bcard[data-id="${block.id}"]`);
  if (!card) return;
  card.querySelector('.bcard__sum').textContent = blockSummary(block);
}

// ── 保存 / 预览 ───────────────────────────────────────────

function markDirty() {
  builder.dirty = true;
  $('page-save-btn').textContent = '保存 •';
}

function markClean() {
  builder.dirty = false;
  $('page-save-btn').textContent = '保存';
}

async function savePage() {
  if (!builder.page) return;

  const btn = $('page-save-btn');
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    const saved = await api('/pages/' + builder.page.id, {
      method: 'PUT',
      body: JSON.stringify({
        slug: builder.page.slug,
        title: builder.page.title,
        description: builder.page.description,
        layout: JSON.stringify(builder.layout),
        published: $('page-published').checked,
      }),
    });

    builder.page = saved;
    builder.list = await api('/pages');
    renderPageSelect();
    markClean();
    toast(saved.published ? '已保存并发布' : '已保存（草稿状态，前台还看不到）');

    if (currentMode() === 'preview') refreshPreview();
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false;
    if (builder.dirty) markDirty();
  }
}

$('page-save-btn').addEventListener('click', savePage);
$('page-published').addEventListener('change', markDirty);
$('page-select').addEventListener('change', (e) => openPage(Number(e.target.value)));

$('new-page-btn').addEventListener('click', () => {
  const fields = [
    { key: 'title', label: '页面标题', value: '', placeholder: '关于我' },
    { key: 'slug', label: '地址', value: '', placeholder: 'about-me',
      hint: '前台访问 #/p/地址，只能用小写字母、数字和连字符。' },
  ];

  openModal('新建页面', fields, async () => {
    const payload = readModal(fields);
    payload.layout = '[]';
    payload.published = false;

    const created = await api('/pages', { method: 'POST', body: JSON.stringify(payload) });
    builder.list = await api('/pages');
    builder.dirty = false;
    toast('已创建，往里加区块吧');
    openPage(created.id);
  });
});

// ── 预览 ──────────────────────────────────────────────────

function currentMode() {
  const on = $('canvas-modes').querySelector('.seg__btn.is-on');
  return on ? on.dataset.mode : 'structure';
}

function setMode(mode) {
  $('canvas-modes').querySelectorAll('.seg__btn')
    .forEach((b) => b.classList.toggle('is-on', b.dataset.mode === mode));

  $('canvas-structure').hidden = mode !== 'structure';
  $('canvas-preview').hidden = mode !== 'preview';

  if (mode === 'preview') refreshPreview();
}

/**
 * 预览直接加载真实前台，不做第二套渲染 —— 所见即最终效果。
 * 代价是只能看到【已保存】的版本，所以有未保存改动时先提醒一句。
 */
function refreshPreview() {
  if (!builder.page) return;

  if (builder.dirty) toast('预览的是已保存的版本，改动记得先保存');

  const path = builder.page.slug === 'home' ? '/#/' : '/#/p/' + builder.page.slug;
  // 加个时间戳绕开 iframe 缓存，否则保存后刷不出新内容
  $('canvas-preview').src = path + (path.includes('?') ? '&' : '?') + 't=' + Date.now();
}

$('canvas-modes').addEventListener('click', (e) => {
  const btn = e.target.closest('.seg__btn');
  if (btn) setMode(btn.dataset.mode);
});

$('page-open-btn').addEventListener('click', () => {
  if (!builder.page) return;
  const path = builder.page.slug === 'home' ? '/#/' : '/#/p/' + builder.page.slug;
  window.open(path, '_blank', 'noopener');
});

// Ctrl/Cmd + S 在搭建器里也要能存
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('pages-view').hidden) {
    e.preventDefault();
    savePage();
  }
});

// 有未保存改动时关页面提醒一句
window.addEventListener('beforeunload', (e) => {
  if (!builder.dirty || $('pages-view').hidden) return;
  e.preventDefault();
  e.returnValue = '';
});

// ══════════════════════════════════════════════════════════
//  应用（门户图标）
// ══════════════════════════════════════════════════════════
//
// 「每个菜单有相应的管理页，每个菜单的配置是分开的」落到实现上就是这一节：
// 一行 apps 记录 = 门户上一个图标；它的 module 指向 js/modules.js 里的一个
// 类型定义，类型说了它能配什么字段。这里照着那份定义渲染表单，
// 不为每个模块手写一遍 HTML —— 新增模块类型时这个文件一行都不用改。

let appsCache = [];

async function loadApps() {
  const tbody = $('app-rows');
  tbody.innerHTML = skeletonRows(4);

  try {
    appsCache = await api('/apps');
    tbody.innerHTML = appsCache.length
      ? appsCache.map(appRowHtml).join('')
      : '<tr><td colspan="8" class="empty">还没有应用。点右上角新建一个。</td></tr>';
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function appRowHtml(a) {
  const type = window.ZModules.get(a.module);
  const typeName = type ? type.label : a.module;
  const visibility = { public: '所有人', user: '登录后', owner: '仅站长' }[a.visibility] || a.visibility;

  return `<tr data-id="${a.id}">
    <td class="cell-sort">${a.sortOrder}</td>
    <td>${appChipHtml(a, type)}</td>
    <td class="cell-title">${escapeHtml(a.title)}<br><span class="cell-sub">${escapeHtml(a.appKey)}</span></td>
    <td>${escapeHtml(typeName)}</td>
    <td>${escapeHtml(visibility)}</td>
    <td class="cell-desc">${escapeHtml(a.description || '')}</td>
    <td>${a.enabled ? '是' : '否'}</td>
    <td class="cell-act">
      <button class="btn btn--sm" data-act="config">配置</button>
      <button class="btn btn--sm" data-act="edit">编辑</button>
      <button class="btn btn--sm btn--danger" data-act="del">删除</button>
    </td>
  </tr>`;
}

/**
 * 列表里那个图标缩略。
 *
 * 解析顺序和门户的 portal.js#iconHtml 一致：图片地址 → 图标名 → emoji。
 * 两边必须一致，否则后台看到的和门户上真实渲染的不是一回事。
 */
function appChipHtml(a, type, size) {
  const icon = a.icon || (type ? type.icon : '');
  const style = ` style="--app-color:#${escapeHtml(a.color)}"`;
  const s = size || 17;

  if (/^(https?:)?\/\//.test(icon) || icon.charAt(0) === '/') {
    return `<span class="app-chip app-chip--image"${style}><img src="${escapeHtml(icon)}" alt=""></span>`;
  }
  if (!icon || window.ZIcons.has(icon)) {
    return `<span class="app-chip"${style}>${window.ZIcons.render(icon || (type && type.icon), s)}</span>`;
  }
  return `<span class="app-chip app-chip--emoji"${style}>${escapeHtml(icon)}</span>`;
}

/** 新建/编辑图标本身：名字、类型、图标、颜色、可见性。配置在另一个弹窗里改 */
function openAppDialog(app) {
  const creating = !app;
  const fields = [
    { key: 'title', label: '名称', value: app ? app.title : '', placeholder: '博客' },
    { key: 'module', label: '类型', type: 'select', value: app ? app.module : 'link',
      options: window.ZModules.options().map((o) => ({ value: o.value, label: o.label + ' — ' + o.summary })),
      hint: creating ? '建好之后类型还能改，但配置项会跟着换一套。' : '' },
    { key: 'icon', label: '图标', value: app ? app.icon : '', half: true,
      placeholder: 'note', list: window.ZIcons.names(),
      hint: '从下拉里挑一个单色图标（推荐）。也接受一个 emoji，或上传图片后填它的地址。' },
    { key: 'color', label: '底色', type: 'color', value: app ? app.color : '2563eb', half: true },
    { key: 'description', label: '说明', value: app ? app.description : '',
      hint: '鼠标停在图标上时显示' },
    { key: 'visibility', label: '谁可见', type: 'select', value: app ? app.visibility : 'public',
      options: [
        { value: 'public', label: '所有人' },
        { value: 'user', label: '登录后才显示' },
        { value: 'owner', label: '只有我看得到' },
      ] },
    { key: 'enabled', label: '在门户上显示', type: 'switch', value: app ? String(app.enabled) : 'true' },
  ];

  // appKey 是路由键，建后不能改 —— 改了别人存的书签就断了
  if (creating) {
    fields.unshift({ key: 'appKey', label: '标识', value: '', placeholder: 'blog',
      hint: '小写字母、数字、连字符。用于地址，建好之后不能改。' });
  }

  openModal(creating ? '新建应用' : '编辑应用', fields, async () => {
    const body = readModal(fields);
    if (creating) {
      await api('/apps', { method: 'POST', body: JSON.stringify(body) });
    } else {
      await api('/apps/' + app.id, { method: 'PUT', body: JSON.stringify(body) });
    }
    closeModal();
    toast(creating ? '应用已创建' : '已保存');
    loadApps();
  });
}

/**
 * 某个应用自己的配置面板。
 *
 * 表单字段完全来自 js/modules.js 里该模块的 fields 声明，
 * 提交时只 PUT config 这一个字段，不会碰到图标、排序这些同表但不同事的东西。
 */
function openAppConfigDialog(app) {
  const type = window.ZModules.get(app.module);
  if (!type) {
    toast('不认识的模块类型：' + app.module, true);
    return;
  }

  const current = window.ZModules.configWithDefaults(app);
  const fields = type.fields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type === 'boolean' ? 'switch'
        : f.type === 'number' ? 'number'
        : f.type === 'textarea' ? 'textarea'
        : f.type === 'select' ? 'select'
        : 'text',
    options: f.options,
    value: f.type === 'boolean' ? String(current[f.key] !== false) : current[f.key],
    hint: f.hint,
  }));

  if (!fields.length) {
    toast('这个模块没有可配置的项');
    return;
  }

  openModal(app.title + ' · 配置', fields, async () => {
    // 表单里没出现过的键原样带回去，别让一次保存把它们抹掉
    const merged = Object.assign({}, window.ZModules.config(app), readModal(fields));
    await api('/apps/' + app.id + '/config', {
      method: 'PUT',
      body: JSON.stringify({ config: JSON.stringify(merged) }),
    });
    closeModal();
    toast('配置已保存');
    loadApps();
  });
}

$('new-app-btn').addEventListener('click', () => openAppDialog(null));

$('app-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const app = appsCache.find((a) => a.id === id);
  if (!app) return;

  if (btn.dataset.act === 'edit')   return openAppDialog(app);
  if (btn.dataset.act === 'config') return openAppConfigDialog(app);

  if (!confirm(`确定删除应用「${app.title}」？门户上的这个图标会消失，应用里的内容不受影响。`)) return;
  try {
    await api('/apps/' + id, { method: 'DELETE' });
    toast('已删除');
    loadApps();
  } catch (err) {
    toast(err.message, true);
  }
});

// ══════════════════════════════════════════════════════════
//  用户审核
// ══════════════════════════════════════════════════════════
//
// 门户开放注册，注册进来的账号落成 pending，在这里批准之后才能登录。
// 批准的用户只能管自己空间里的内容（/api/me/**），碰不到站点配置。

async function loadUsers() {
  const tbody = $('user-rows');
  tbody.innerHTML = skeletonRows(4);

  try {
    const data = await api('/users');
    const items = data.items || [];

    tbody.innerHTML = items.length
      ? items.map(userRowHtml).join('')
      : '<tr><td colspan="6" class="empty">还没有注册用户。</td></tr>';

    updatePendingBadge(data.pending || 0);
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

/** 待审数量挂在顶栏标签上，站长不进这一页也能看见有人在等 */
function updatePendingBadge(count) {
  const badge = $('pending-badge');
  if (!badge) return;
  badge.textContent = count;
  badge.hidden = !count;
}

function userRowHtml(u) {
  const role = u.role === 'owner' ? '站长' : '用户';
  const status = { active: '正常', pending: '待审核', rejected: '已停用' }[u.status] || u.status;
  const statusClass = { active: 'ok', pending: 'warn', rejected: 'muted' }[u.status] || '';

  // 站长那一行不给按钮：把自己驳回就再也进不来了，没有撤销路径
  const actions = u.role === 'owner'
    ? '<span class="cell-sub">站长账号</span>'
    : (u.status === 'pending'
        ? '<button class="btn btn--sm btn--primary" data-act="approve">批准</button>' +
          '<button class="btn btn--sm btn--danger" data-act="reject">驳回</button>'
        : (u.status === 'active'
            ? '<button class="btn btn--sm btn--danger" data-act="reject">停用</button>'
            : '<button class="btn btn--sm" data-act="approve">恢复</button>'));

  return `<tr data-id="${u.id}">
    <td class="cell-title">${escapeHtml(u.login)}</td>
    <td>${escapeHtml(u.name || '')}</td>
    <td>${role}</td>
    <td><span class="pill pill--${statusClass}">${status}</span></td>
    <td>${u.createdAt ? formatDate(u.createdAt) : ''}</td>
    <td class="cell-act">${actions}</td>
  </tr>`;
}

$('user-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const act = btn.dataset.act;

  if (act === 'reject' && !confirm('确定拒绝/停用这个账号？他将无法登录。')) return;

  try {
    await api(`/users/${id}/${act}`, { method: 'POST' });
    toast(act === 'approve' ? '已批准' : '已停用');
    loadUsers();
  } catch (err) {
    toast(err.message, true);
  }
});

// 「管理图标」那张表里也放一个新建按钮：站长正在排序时想加一个，
// 不该被逼着先退回首页
$('new-app-btn-table').addEventListener('click', () => openAppDialog(null));
