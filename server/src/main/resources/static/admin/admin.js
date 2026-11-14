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

// 用户页自己的分页/筛选状态，和文章列表的 state 分开 —— 两边各翻各的页
const userState = {
  page: 1,
  total: 0,
  query: '',
  status: '',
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

/**
 * 当前登录者是不是站长。
 *
 * 后台分两档：
 *   站长（owner）  看得到全部 —— 应用、用户、站点设置，以及所有人的内容
 *   注册用户(reader) 只有「我的文章 / 我的相册」，走 /api/me/**
 *
 * 这一个布尔量决定菜单树长什么样、内容请求打到哪个前缀。它只管界面，
 * 真正的防线在服务端：/api/admin/** 要 ROLE_ADMIN，/api/me/** 里
 * 每个方法都把当前登录者传进 Service，越权在那里挡。
 */
let isOwner = false;

/** 统一的请求封装：自动带 CSRF，401 时打回门户 */
async function api(path, options = {}) {
  return request('/api/admin' + path, options);
}

/**
 * 内容请求（文章、相册、上传）：站长走全站视角，注册用户走自己的空间。
 *
 * 两条路径的形状是对齐的（同样的 DTO、同样的参数），所以调用点只写一次；
 * 差别只有前缀，以及服务端在 /api/me 那边会把结果限制在自己名下。
 */
async function contentApi(path, options = {}) {
  return request((isOwner ? '/api/admin' : '/api/me') + path, options);
}

async function request(url, options = {}) {
  const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options);

  if (opts.method && opts.method !== 'GET') {
    const token = readCookie('XSRF-TOKEN');
    if (token) opts.headers['X-XSRF-TOKEN'] = token;
  }
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, opts);

  if (res.status === 401) {
    bounceToPortal();
    throw new Error('未登录');
  }
  // 403 = 登录了但没权限。注册用户手输 /api/admin/... 会撞上这个，
  // 打回门户比留在一个空白页面上强
  if (res.status === 403) {
    throw new Error('没有权限做这件事');
  }
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (body && body.message) msg = body.message;
    } catch (e) { /* 响应体不是 JSON，用默认文案 */ }
    const error = new Error(msg);
    error.status = res.status;
    throw error;
  }

  return res.status === 204 ? null : res.json();
}

// ── 视图切换 ──────────────────────────────────────────────

/**
 * 没登录就回门户。
 *
 * 后台【没有】自己的登录页：账号是全站的，门户顶栏那个头像下拉就是唯一的
 * 登录入口。后台再摆一份表单等于同一件事有两处实现，改一处漏一处；
 * 而且站长从门户点「后台管理」进来时本来就已经登过了，那份表单只有在
 * 会话过期时才会露面 —— 为这一种情况维护一整屏 UI 不划算。
 *
 * 带上 next：在博客登录后返回当前后台页面。
 */
function bounceToPortal() {
  if (bounceToPortal._done) return;   // 一次刷新里可能有好几个请求同时 401
  bounceToPortal._done = true;
  location.replace('/blog.html?next=' + encodeURIComponent(location.pathname + location.hash));
}

const VIEWS = ['list', 'edit', 'photos', 'users', 'portalauth', 'beian', 'account'];
const EDITOR_TAB = 'post-editor';
const ABOUT_TAB = 'blog-about';

const VIEW_LOADERS = {
  list: loadPosts,
  photos: loadPhotos,
  users: loadUsers,
  portalauth: loadPortalAuth,
  beian: loadBeian,
  account: loadAccount,
};

const SITE_ENTRIES = [
  { view: 'users', icon: 'users', title: '用户' },
  { view: 'portalauth', icon: 'user', title: '登录与注册' },
  { view: 'beian', icon: 'check', title: '备案信息' },
];

function postsLeaf() {
  return isOwner ? 'blog-posts' : 'my-posts';
}

/**
 * 树上当前高亮的叶子。
 *
 * 用独立的 key 而不是视图名：同一个视图会挂在树的多个位置 ——
 * 「相册」既是博客的功能页也是相册应用的功能页 —— 按视图名高亮
 * 会把两处一起点亮，看不出你到底是从哪条路径进来的。
 */
let activeLeaf = null;

function showView(name) {
  if (name !== 'edit' && !$('edit-view').hidden) saveEditorDraft();
  $('empty-view').hidden = Boolean(name);
  VIEWS.forEach((v) => { $(v + '-view').hidden = v !== name; });

  const load = VIEW_LOADERS[name];
  if (load) load();
}

/**
 * 菜单索引：leafKey → { title, view, appId, crumbs }。
 *
 * 面包屑和标签页都要知道「这一项叫什么、在树的哪个位置」，而这些信息
 * 渲染导航时统一记录页面标题和位置。
 * 与其让那两处各自再推导一遍，不如渲染时顺手记下来。
 */
let leafIndex = {};

function highlightLeaf() {
  const selectedLeaf = activeLeaf === EDITOR_TAB ? postsLeaf() : activeLeaf;
  // 左侧菜单树和手机面板里同一个 leaf 的按钮一起点亮
  document.querySelectorAll('#sidenav-menu [data-leaf], #nav-panel [data-leaf]').forEach((el) => {
    const selected = el.dataset.leaf === selectedLeaf;
    el.classList.toggle('is-active', selected);
    if (selected) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  // 分组入口跟着高亮：收起时也看得出当前在哪个应用/站点里
  document.querySelectorAll('#sidenav-menu .snav-node, #nav-panel .np-group').forEach((g) => {
    g.classList.toggle('has-active', !!g.querySelector('[data-leaf].is-active'));
  });
}

/** 菜单和标签页共用的导航入口 */
function navTo(leafKey, view) {
  if (activeLeaf !== leafKey) editorLoadVersion++;
  activeLeaf = leafKey;
  highlightLeaf();
  openTab(leafKey);
  renderCrumb();
  showView(view);
  // 手机端导航后收起菜单面板
  if (isMobile()) closeNavPanel();
}

// ── 面包屑 ────────────────────────────────────────────────

function renderCrumb() {
  const el = $('crumb');
  if (!el) return;

  const entry = leafIndex[activeLeaf];
  const parts = entry?.crumbs || [];

  el.innerHTML = parts.map((p, i) =>
    `<span class="crumb__item${i === parts.length - 1 ? ' is-current' : ''}">${escapeHtml(p)}</span>`
  ).join('<span class="crumb__sep" aria-hidden="true">/</span>');
}

// ── 多标签页 ──────────────────────────────────────────────
//
// 打开过的页面留在顶部，文章管理是默认页。

let openTabs = [];
const tabContext = $('tab-context');
const closeTabButton = $('tab-context-close');

function openTab(leafKey) {
  if (!leafKey) return;
  if (!openTabs.includes(leafKey)) openTabs.push(leafKey);
  renderTabs();
}

function closeTab(leafKey, nextLeaf = null) {
  const i = openTabs.indexOf(leafKey);
  if (i < 0) return;
  if (leafKey === EDITOR_TAB || leafKey === ABOUT_TAB) {
    if (saving) { toast('文章正在保存'); return; }
    if (activeLeaf === leafKey) saveEditorDraft();
    if (leafKey === ABOUT_TAB && editorKind === 'about') editorKind = null;
    editorLoadVersion++;
  }
  openTabs.splice(i, 1);

  // 关的是当前页时落到左边那个 —— 关标签的人多半想回到刚才来的地方
  if (activeLeaf === leafKey) {
    const fallback = nextLeaf || openTabs[Math.max(0, i - 1)];
    if (fallback) goToLeaf(fallback);
    else {
      activeLeaf = null;
      highlightLeaf();
      renderCrumb();
      renderTabs();
      showView(null);
    }
  } else {
    renderTabs();
  }
}

/** 按 leafKey 跳转，参数从菜单索引里查 —— 标签页和面包屑都走这条 */
function goToLeaf(leafKey) {
  const entry = leafIndex[leafKey];
  if (!entry) return;
  if (leafKey === ABOUT_TAB && editorKind !== 'about') return openEditor(null, 'about');
  if (leafKey === EDITOR_TAB && editorKind !== 'post') return openEditor(state.editing);
  navTo(leafKey, entry.view);
}

function renderTabs() {
  const bar = $('tabbar');
  if (!bar) return;
  tabContext.hidden = true;
  bar.hidden = openTabs.length === 0;

  bar.innerHTML = openTabs.map((key) => {
    const entry = leafIndex[key];
    if (!entry) return '';
    const active = key === activeLeaf;
    return `<div class="tabbar__tab${active ? ' is-active' : ''}" data-tab="${escapeHtml(key)}">
      <button class="tabbar__label" type="button"${active ? ' aria-current="page"' : ''}>${escapeHtml(entry.title)}</button>
      <button class="tabbar__close" type="button" data-close="${escapeHtml(key)}" aria-label="关闭 ${escapeHtml(entry.title)}">×</button>
    </div>`;
  }).join('');

  // 切过去的标签可能在可视区外，滚过去
  const activeEl = bar.querySelector('.tabbar__tab.is-active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

$('tabbar').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) {
    closeTab(close.dataset.close);
    focusActiveTab();
    return;
  }
  const tab = e.target.closest('[data-tab]');
  if (tab) goToLeaf(tab.dataset.tab);
});

$('tabbar').addEventListener('contextmenu', (event) => {
  const tab = event.target.closest('[data-tab]');
  if (!tab) return;
  event.preventDefault();
  tabContext.dataset.tab = tab.dataset.tab;
  tabContext.hidden = false;
  const bounds = tab.getBoundingClientRect();
  tabContext.style.left = Math.max(4, Math.min(event.clientX || bounds.left, innerWidth - tabContext.offsetWidth - 4)) + 'px';
  tabContext.style.top = Math.max(4, Math.min(event.clientY || bounds.bottom, innerHeight - tabContext.offsetHeight - 4)) + 'px';
  closeTabButton.focus({ preventScroll: true });
});

closeTabButton.addEventListener('click', () => {
  tabContext.hidden = true;
  closeTab(tabContext.dataset.tab);
  focusActiveTab();
});

function focusActiveTab() {
  const tab = $('tabbar').querySelector('[aria-current="page"]');
  (tab || (isMobile() ? $('nav-toggle') : $('sidenav-menu').querySelector('button')))?.focus();
}

document.addEventListener('pointerdown', (event) => {
  if (!tabContext.contains(event.target)) tabContext.hidden = true;
});
tabContext.addEventListener('focusout', () => { tabContext.hidden = true; });
tabContext.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  tabContext.hidden = true;
  focusActiveTab();
});
window.addEventListener('resize', () => { tabContext.hidden = true; });

// ── 手机端菜单面板 ───────────────────────────────────────
//
// 桌面横向菜单放不下时（窄屏），汉堡按钮点开一个竖排面板 #nav-panel，
// 里面是整棵菜单树。桌面下这个面板和汉堡都隐藏，靠顶栏横条导航。

/** 手机端判定：和 CSS @media (max-width: 768px) 保持一致 */
function isMobile() { return window.innerWidth <= 768; }

function openNavPanel() {
  $('nav-panel').classList.add('is-open');
  $('nav-backdrop').hidden = false;
  const t = $('nav-toggle');
  if (t) t.setAttribute('aria-expanded', 'true');
}

function closeNavPanel() {
  $('nav-panel').classList.remove('is-open');
  $('nav-backdrop').hidden = true;
  const t = $('nav-toggle');
  if (t) t.setAttribute('aria-expanded', 'false');
}

$('nav-toggle').addEventListener('click', () => {
  if ($('nav-panel').classList.contains('is-open')) closeNavPanel();
  else openNavPanel();
});

// 点遮罩层关闭面板
$('nav-backdrop').addEventListener('click', closeNavPanel);

function showApp() {
  $('app-view').hidden = false;
  renderNav();
  goToLeaf(postsLeaf());
  const key = location.hash.slice(1).trim();
  if (key) gotoHashView(key);
  if (isOwner && activeLeaf !== 'site-users') loadUsers();
}

function gotoHashView(key) {
  if (key === 'posts' || key === 'new-post' || /^app-\d+-list$/.test(key)) {
    if (activeLeaf !== postsLeaf()) goToLeaf(postsLeaf());
    if (key === 'new-post') openEditor(null);
    return;
  }
  if (key === 'photos' || key === 'blog-photos' || /^app-\d+-photos$/.test(key)) {
    key = isOwner ? 'album-photos' : 'my-photos';
  }
  if (key === 'about') key = 'blog-about';
  if (key === 'profile') key = 'account';
  const hit = ['site-' + key, 'my-' + key, key].find(candidate => leafIndex[candidate]);
  if (hit) goToLeaf(hit);
}

// ── 左侧菜单树 + 手机端竖排面板 ───────────────────────────
//
// 同一份数据渲染两处：
//   #sidenav-menu 桌面左侧竖栏 —— 分组标题常驻、子项直接铺开，可逐组折叠
//   #nav-panel    手机竖排面板 —— 汉堡点开，整棵树平铺（分组标题 + 子项）
// 两处按钮都使用 data-leaf，
// 点击与高亮共用 onNavActivate + highlightLeaf。面包屑/标签页要用的 leafIndex
// 在 navModel 里一并建好。

/**
 * 当前用户的菜单模型：返回顶层条目数组（leaf 或 menu），顺便把每个能落地的
 * leaf（有 view 的）记进 leafIndex。站长看应用/站点两组，注册用户看自己三项。
 */
function navModel() {
  const items = [];

  const account = leafEntry('my-account', '我的资料', { view: 'account', icon: 'user', crumbs: ['账号', '我的资料'] });
  if (!isOwner) {
    return [
      leafEntry('my-posts', '文章管理', { view: 'list', icon: 'note' }),
      leafEntry('my-photos', '图片管理', { view: 'photos', icon: 'image' }),
      account,
    ];
  }

  items.push({ kind: 'menu', key: 'blog', title: '博客', icon: 'note', children: [
    leafEntry('blog-posts', '文章', { view: 'list', tabTitle: '博客·文章', crumbs: ['博客', '文章'] }),
    leafEntry(ABOUT_TAB, '关于我', { view: 'edit', crumbs: ['博客', '关于我'] }),
    leafEntry('album-photos', '相册管理', { view: 'photos', crumbs: ['博客', '相册管理'] }),
  ] });
  const siteChildren = SITE_ENTRIES.map(entry => leafEntry('site-' + entry.view, entry.title, {
    view: entry.view, icon: entry.icon, badge: entry.view === 'users', crumbs: ['站点', entry.title],
  }));
  items.push({ kind: 'menu', key: 'site', title: '站点', icon: 'settings', badge: true, children: siteChildren });
  return items;
}

/** 建一个 leaf 条目，并把能落地的（有 view 的）记进 leafIndex */
function leafEntry(key, title, opts) {
  const o = opts || {};
  if (o.view) {
    leafIndex[key] = {
      title: o.tabTitle || title,
      view: o.view,
      crumbs: o.crumbs || [title],
    };
  }
  return Object.assign({ kind: 'leaf', key: key, title: title }, o);
}

function renderNav() {
  leafIndex = { [EDITOR_TAB]: { title: '编辑文章', view: 'edit', crumbs: ['博客', '编辑文章'] } };
  const model = navModel();
  renderSidenav(model);
  renderNavPanel(model);
  highlightLeaf();
  renderTabs();
  renderCrumb();
}

// ── 桌面左侧菜单树 ───────────────────────────────────────
//
// 菜单以前是顶栏一条横的，应用和「站点」都藏在下拉里：站点那一组有九项，
// 每次改个设置都得先点开下拉再找；应用多几个，横条还会把顶栏挤满。
// 现在竖排铺在左边一整列 —— 分组标题常驻，子项直接看得见，一眼能看全
// 「这个后台有些什么」。窄屏放不下这一列，仍旧走顶栏汉堡的下拉面板。

/** 哪些分组是收起的：key → true。只在本次会话里记着，刷新回到默认展开 */
const navCollapsed = {};

function renderSidenav(model) {
  const nav = $('sidenav-menu');
  if (!nav) return;
  nav.innerHTML = model.map((it) => it.kind === 'menu' ? snavNodeHtml(it) : snavLeafHtml(it)).join('');
}

function snavLeafHtml(leaf) {
  return `<button class="snav-leaf" type="button"${leafAttrs(leaf)}>` +
           `<span class="snav-leaf__body"><span class="snav-leaf__text">${escapeHtml(leaf.title)}</span></span>` +
           leafBadge(leaf) +
         `</button>`;
}

function snavNodeHtml(group) {
  const badge = group.badge ? '<span class="tab__badge js-pending-badge" hidden></span>' : '';
  const collapsed = navCollapsed[group.key] ? ' is-collapsed' : '';
  return `<div class="snav-node${collapsed}" data-group="${escapeHtml(group.key)}">` +
           `<button class="snav-node__head" type="button" data-toggle-group="${escapeHtml(group.key)}" aria-expanded="${!collapsed}">` +
             `<span class="snav-node__body"><span class="snav-node__title">${escapeHtml(group.title)}</span></span>` +
             badge +
             `<span class="snav-node__chevron" aria-hidden="true"></span>` +
           `</button>` +
           `<div class="snav-node__children">${group.children.map(snavLeafHtml).join('')}</div>` +
         `</div>`;
}

// ── 手机竖排面板 ─────────────────────────────────────────

function renderNavPanel(model) {
  const nav = $('nav-panel');
  if (!nav) return;
  nav.innerHTML = model.map((it) => {
    if (it.kind !== 'menu') return panelLeafHtml(it);
    const chip = `<span class="nav-ic">${window.ZIcons.render(it.icon, 16)}</span>`;
    const badge = it.badge ? '<span class="tab__badge js-pending-badge" hidden></span>' : '';
    return `<div class="np-group" data-group="${escapeHtml(it.key)}">` +
             `<div class="np-glabel">${chip}<span>${escapeHtml(it.title)}</span>${badge}</div>` +
             it.children.map((c) => panelLeafHtml(c)).join('') +
           `</div>`;
  }).join('');
}

function panelLeafHtml(leaf) {
  return `<button class="np-leaf"${leafAttrs(leaf)}>` +
         `${leafIcon(leaf)}<span class="np-text">${escapeHtml(leaf.title)}</span>${leafBadge(leaf)}</button>`;
}

// ── 共用小工具 ───────────────────────────────────────────

function leafAttrs(leaf) {
  return ` data-leaf="${escapeHtml(leaf.key)}"`;
}
function leafIcon(leaf) {
  return leaf.icon
    ? `<span class="nav-ic">${window.ZIcons.render(leaf.icon, 16)}</span>`
    : '<span class="nav-ic nav-ic--dot" aria-hidden="true"></span>';
}
function leafBadge(leaf) {
  return leaf.badge ? '<span class="tab__badge js-pending-badge" hidden></span>' : '';
}

// ── 点击与分组折叠（左侧菜单树和手机面板共用一套）─────────

function onNavActivate(e) {
  // 分组标题：折叠/展开它自己那一段，不跳转。
  // 折叠状态只记在内存里 —— 菜单每次 renderNav 都重建，记着才不会一刷新就全展开。
  const head = e.target.closest('[data-toggle-group]');
  if (head) {
    const key = head.dataset.toggleGroup;
    const node = head.closest('.snav-node');
    const nowCollapsed = !node.classList.contains('is-collapsed');
    node.classList.toggle('is-collapsed', nowCollapsed);
    head.setAttribute('aria-expanded', String(!nowCollapsed));
    navCollapsed[key] = nowCollapsed;
    return;
  }

  const leaf = e.target.closest('[data-leaf]');
  if (!leaf) return;

  goToLeaf(leaf.dataset.leaf);
}

$('sidenav-menu').addEventListener('click', onNavActivate);
$('nav-panel').addEventListener('click', onNavActivate);

// ── 顶栏用户菜单 ──────────────────────────────────────────

/**
 * 顶栏右上角的头像 + 昵称。
 *
 * me 来自 /me，带 login / name / avatarUrl。没头像就用昵称首字母
 * 拼一个色块，别留一个空的灰圈。
 */
function renderUser(me) {
  if (!me) return;
  editorLogin = me.login;
  const name = me.name?.trim() || me.login || '管理后台';
  $('usermenu-name').textContent = name;
  document.title = name;

  // 角色徽标：站长用主色软底，注册用户用中性灰
  const role = $('usermenu-role');
  if (role) {
    role.textContent = me.owner ? '站长' : '会员';
    role.classList.toggle('usermenu__role--owner', !!me.owner);
  }

  $('profile-link').onclick = event => {
    event.preventDefault();
    toggleUserMenu(false);
    gotoHashView('account');
  };

  // 置顶影响的是全站列表，不是自己的空间 —— 服务端只认站长传的这个字段，
  // 那就别给注册用户看一个按下去没反应的开关
  const pinned = $('pinned-item');
  if (pinned) pinned.hidden = !me.owner;

  const avatar = $('usermenu-avatar');
  if (me.avatarUrl) {
    avatar.innerHTML = `<img src="${escapeHtml(me.avatarUrl)}" alt="">`;
    avatar.classList.remove('usermenu__avatar--letter');
  } else {
    // 取首个字符。中文名取第一个字，英文名取首字母大写
    avatar.textContent = (name.trim()[0] || '?').toUpperCase();
    avatar.classList.add('usermenu__avatar--letter');
  }
}

function toggleUserMenu(open) {
  const pop = $('usermenu-pop');
  const next = open == null ? pop.hidden : open;
  pop.hidden = !next;
  $('usermenu-trigger').setAttribute('aria-expanded', String(next));
}

$('usermenu-trigger').addEventListener('click', (e) => {
  e.stopPropagation();   // 别让这次点击立刻被下面的「点外面关闭」收走
  toggleUserMenu();
});

// 点菜单外面、或按 Esc，关掉下拉
document.addEventListener('click', (e) => {
  if (!e.target.closest('#usermenu')) toggleUserMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleUserMenu(false);
});

$('logout-btn').addEventListener('click', async () => {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-XSRF-TOKEN': readCookie('XSRF-TOKEN') },
    });
  } catch (e) { /* 就算失败也离开后台 */ }

  // 退出后返回博客。
  location.href = '/';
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
      <td><span class="sk" style="width:60px"></span></td>
      <td><span class="sk" style="width:50px"></span></td>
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

    const data = await contentApi('/posts?' + params.toString());
    state.total = data.total;

    if (!data.items.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty">${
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
    tbody.innerHTML = `<tr><td colspan="9" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function rowHtml(p) {
  const labels = p.labels.slice(0, 3)
    .map((l) => `<span class="tag">${escapeHtml(l)}</span>`).join('');

  // 所属菜单：AdminPostDto 里已带 menuTitles，直接展示；没归到任何菜单显示「—」
  const menus = (p.menuTitles || []).slice(0, 3)
    .map((m) => `<span class="tag tag--menu">${escapeHtml(m)}</span>`).join('');

  return `
  <tr data-number="${p.number}" data-title="${escapeHtml(p.title)}">
    <td class="col-num">${p.number}</td>
    <td class="cell-title">
      <button type="button" class="post-title-button" data-act="edit">
        ${p.pinned ? '<span class="pin">置顶</span>' : ''}${escapeHtml(p.title)}
      </button>
    </td>
    <td class="col-labels">${labels || '<span class="tag">无</span>'}</td>
    <td class="col-labels">${menus || '<span class="muted">—</span>'}</td>
    <td class="col-author cell-author" title="${escapeHtml(p.authorLogin || '')}">${escapeHtml(p.authorName || '—')}</td>
    <td class="col-state">
      <span class="badge badge--${p.state === 'open' ? 'open' : 'draft'}">
        ${p.state === 'open' ? '已发布' : '草稿'}
      </span>
    </td>
    <td class="col-meta">${p.views}</td>
    <td class="col-date">${formatDate(p.createdAt)}</td>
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
      await contentApi('/posts/' + number, { method: 'DELETE' });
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
$('back-btn').addEventListener('click', () => closeTab(editorKind === 'about' ? ABOUT_TAB : EDITOR_TAB, postsLeaf()));

// ── 编辑器 ────────────────────────────────────────────────

// 本地草稿：编辑中的内容随手落到 localStorage，防止误关页面丢稿。
// 保存成功后清除；打开编辑器时若有残留草稿且与服务器内容不同则恢复。

function draftKey(number) {
  if (editorKind === 'about') return 'zblog:draft:about:' + editorLogin;
  return 'zblog:draft:' + (number == null ? 'new' : number);
}

function snapshotEditor() {
  if (editorKind === 'about') {
    return { title: $('post-title').value, body: $('post-body').value, updatedAt: aboutRevision };
  }
  return {
    title: $('post-title').value,
    body: $('post-body').value,
    labels: $('post-labels').value,
    pinned: $('post-pinned').checked,
    syncPhotos: $('post-sync-photos').checked,
    // 存成排好序的字符串，比对时不必逐项比数组
    menus: selectedMenuIds().sort((a, b) => a - b).join(','),
  };
}

let draftTimer = null;
function queueDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveEditorDraft, 600);
}

function saveEditorDraft() {
  if (draftTimer === null) return;
  clearTimeout(draftTimer);
  draftTimer = null;
  const snap = snapshotEditor();
  if (editorKind === 'post' && !snap.title && !snap.body && !snap.labels) return;
  try {
    localStorage.setItem(draftKey(state.editing), JSON.stringify(snap));
  } catch (e) { /* 存储满或隐私模式。 */ }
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
  if (editorKind === 'about') {
    if (draft.title === cur.title && draft.body === cur.body) {
      clearDraft(null);
      return false;
    }
    $('post-title').value = draft.title;
    $('post-body').value = draft.body;
    if (draft.updatedAt !== aboutRevision) {
      const newest = cur;
      aboutRevision = draft.updatedAt;
      showAboutConflict(newest);
    }
    return true;
  }
  const same = draft.title === cur.title && draft.body === cur.body &&
               draft.labels === cur.labels && !!draft.pinned === cur.pinned &&
               (draft.syncPhotos === undefined || !!draft.syncPhotos === cur.syncPhotos) &&
               (draft.menus || '') === cur.menus;
  if (same) {
    clearDraft(state.editing);   // 草稿已同步到服务器，没必要留着
    return false;
  }

  $('post-title').value = draft.title || '';
  $('post-body').value = draft.body || '';
  $('post-labels').value = draft.labels || '';
  $('post-pinned').checked = !!draft.pinned;
  if (draft.syncPhotos !== undefined) $('post-sync-photos').checked = !!draft.syncPhotos;
  // menus 是旧版草稿里没有的字段，undefined 时保持服务器上的归属不动
  if (draft.menus !== undefined) {
    checkMenuPicks(String(draft.menus).split(',').filter(Boolean).map(Number));
  }
  return true;
}

let editorLoadVersion = 0;
let editorKind = 'post';
let editorLogin = '';
let aboutRevision = null;
let latestAbout = null;

async function openEditor(number, kind = 'post') {
  if (saving) { toast('文章正在保存'); return; }
  const version = ++editorLoadVersion;
  const from = activeLeaf;
  const about = kind === 'about';
  const menuRequest = about ? null : request('/api/site/menus').catch(() => null);
  let post;
  try {
    post = about ? await api('/pages/about', { cache: 'no-store' }) : number == null ? null : await contentApi('/posts/' + number);
  } catch (e) {
    if (version === editorLoadVersion && from === activeLeaf) toast(e.message, true);
    return;
  }
  const menus = await menuRequest;
  if (version !== editorLoadVersion || from !== activeLeaf || saving) return;

  saveEditorDraft();
  editorKind = kind;
  clearAboutConflict();
  if (about) aboutRevision = post.updatedAt;
  else state.editing = number;
  $('post-options').hidden = about;
  $('post-columns').hidden = about;
  $('about-preview-link').hidden = !about;
  $('post-title').maxLength = about ? 128 : 200;
  $('post-title').placeholder = about ? '页面标题' : '文章标题';
  $('post-title').setAttribute('aria-label', $('post-title').placeholder);
  $('post-title').value = post?.title || '';
  $('post-body').value = post?.body || '';
  $('post-labels').value = post?.labels?.join(', ') || '';
  $('post-pinned').checked = Boolean(post?.pinned);
  $('post-sync-photos').checked = Boolean(!about && post && post.syncPhotos !== false);
  $('upload-status').textContent = '';
  $('edit-badge').textContent = about ? '关于我' : post ? `#${post.number}` : '新建文章';

  // 必须排在恢复草稿之前：草稿比对要读菜单的当前勾选状态
  if (!about) renderMenuPicks(menus, post?.menus || []);

  if (restoreDraftIfAny()) toast('已恢复未保存的本地草稿');

  renderPreview();
  if (about) {
    goToLeaf(ABOUT_TAB);
    $('post-body').focus();
    return;
  }
  const title = post ? '编辑文章' : '新建文章';
  leafIndex[EDITOR_TAB] = { title, view: 'edit', crumbs: ['博客', title] };
  goToLeaf(EDITOR_TAB);
  $('post-title').focus();
}

// ── 编辑器里的菜单归属 ────────────────────────────────────

let otherMenuIds = [];

function renderMenuPicks(apiMenus, selected) {
  const wrap = $('menu-picks');
  otherMenuIds = [...selected];
  if (!apiMenus) {
    wrap.innerHTML = '<p class="field-hint">栏目加载失败，已有栏目归属会保留。</p>';
    return;
  }
  const columns = blogColumnMenus(apiMenus).filter(column => column.id != null);
  const ids = new Set(columns.map(column => column.id));
  otherMenuIds = selected.filter(id => !ids.has(id));
  wrap.innerHTML = columns.map(column => `
    <label class="menu-pick" data-id="${column.id}">
      <input type="checkbox">
      <span class="menu-pick__mark" aria-hidden="true"></span>
      <span>${column.title}</span>
    </label>`).join('');
  if (!columns.length) wrap.textContent = '栏目暂不可用，已有栏目归属会保留。';
  checkMenuPicks(selected);
}

function selectedMenuIds() {
  const checked = [...$('menu-picks').querySelectorAll('input:checked')]
    .map(input => Number(input.closest('.menu-pick').dataset.id));
  return [...otherMenuIds, ...checked];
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

let saving = false;

async function save(publish) {
  if (saving) return;   // Ctrl+S 连按 / 双击不重复提交

  const title = $('post-title').value.trim();
  if (!title) {
    toast('标题不能为空', true);
    $('post-title').focus();
    return;
  }
  if (editorKind === 'about') {
    await saveAbout(publish);
    return;
  }

  const payload = {
    title,
    body: $('post-body').value,
    state: publish ? 'open' : 'closed',
    pinned: $('post-pinned').checked,
    syncPhotos: $('post-sync-photos').checked,
    labels: [...new Set($('post-labels').value.split(/[,，]/).map(label => label.trim()).filter(Boolean))],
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
    const saved = await contentApi(isNew ? '/posts' : '/posts/' + state.editing, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    clearTimeout(draftTimer);
    draftTimer = null;
    if (isNew) clearDraft(null);
    clearDraft(saved.number);
    state.editing = saved.number;
    toast(publish ? '已发布' : '已存为草稿');
    saving = false;
    const listWasVisible = activeLeaf === postsLeaf();
    closeTab(EDITOR_TAB, postsLeaf());
    if (listWasVisible) loadPosts();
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

/**
 * 消毒 Markdown 渲染结果，和前台 render.js 的 sanitizeHtml 是同一件事。
 *
 * 「预览的是我自己刚敲的东西」只对注册用户成立 —— 站长的
 * /api/admin/posts/{number} 取得到所有人的文章，他点开别人那篇时，
 * 预览框和前台面对的是同一段不可信正文。
 *
 * DOMPurify 没加载出来就转义，不裸奔。
 */
function sanitizeHtml(html) {
  if (typeof DOMPurify !== 'undefined') return DOMPurify.sanitize(html);
  return escapeHtml(html);
}

// 配置 marked：GFM + 换行 + 代码高亮
if (typeof marked !== 'undefined') {
  marked.setOptions({
    gfm: true,
    breaks: true,
    highlight: function (code, lang) {
      if (typeof hljs !== 'undefined' && lang && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return typeof hljs !== 'undefined' ? hljs.highlightAuto(code).value : code;
    },
  });
}

function renderPreview() {
  const md = $('post-body').value;
  const box = $('preview');
  if (typeof marked === 'undefined') {
    box.textContent = md;
  } else {
    box.innerHTML = sanitizeHtml(marked.parse(md || ''));
  }
  const chars = md.replace(/\s/g, '').length;
  $('word-count').textContent = chars ? `${chars} 字` : '';
}

$('post-body').addEventListener('input', () => { renderPreview(); queueDraftSave(); });
$('post-title').addEventListener('input', queueDraftSave);
$('post-labels').addEventListener('input', queueDraftSave);
$('post-pinned').addEventListener('change', queueDraftSave);
$('post-sync-photos').addEventListener('change', queueDraftSave);

// ── 编辑器工具条 ──────────────────────────────────────────

// 需要独立行的块级模板：确保插入前后各留一个空行，Markdown 才认它是块
const BLOCK_TPL = {
  table: '\n| 表头 1 | 表头 2 | 表头 3 |\n| --- | --- | --- |\n| 单元格 | 单元格 | 单元格 |\n| 单元格 | 单元格 | 单元格 |\n',
  code:  '\n```\n代码\n```\n',
  hr:    '\n---\n',
};

/** 在光标处插入文本，插入后把光标放到末尾（selectEnd 为 true 时选中新文本） */
function insertAtCursor(text, selectInserted) {
  const ta = $('post-body');
  const { selectionStart: s, selectionEnd: en, value } = ta;
  ta.value = value.slice(0, s) + text + value.slice(en);
  const start = selectInserted ? s : s + text.length;
  const end   = s + text.length;
  ta.focus();
  ta.setSelectionRange(start, end);
  renderPreview();
  queueDraftSave();
}

/** 弹一个最小的链接对话框：默认把选中文本当锚文本，问一次 URL 即可 */
function insertLink() {
  const ta = $('post-body');
  const { selectionStart: s, selectionEnd: en, value } = ta;
  const selected = value.slice(s, en);
  const url = prompt('链接地址（https://…）', 'https://');
  if (!url || url === 'https://') return;
  const text = selected || prompt('显示文字', url) || url;
  const md = `[${text}](${url})`;
  ta.value = value.slice(0, s) + md + value.slice(en);
  const cursor = s + md.length;
  ta.focus();
  ta.setSelectionRange(cursor, cursor);
  renderPreview();
  queueDraftSave();
}

document.querySelector('.editor-toolbar').addEventListener('click', (e) => {
  const tool = e.target.closest('.tool');
  if (!tool || tool.id === 'upload-btn') return;

  if (tool.id === 'link-btn') { insertLink(); return; }

  if (tool.dataset.tpl) {
    const tpl = BLOCK_TPL[tool.dataset.tpl];
    if (tpl) insertAtCursor(tpl, false);
    return;
  }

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

// ── 图片格式转换 ─────────────────────────────────────────
//
// HEIC/HEIF（iPhone 默认格式）和 TIFF 在浏览器里的兼容性参差不齐，
// 后端 Java 8 的 ImageIO 也不一定能解码。在前端先转成 JPEG 最稳妥：
//   - 能成功转就以 JPEG 上传，体积更小、缩略图一定能生成
//   - 转不了就直接上传原文件，后端降级存原图

/** 需要前端尝试转换的扩展名 */
const CONVERT_EXTS = new Set(['heic', 'heif', 'tiff', 'tif', 'avif', 'bmp']);

function fileExt(name) {
  const m = (name || '').match(/\.([^.]+)$/);
  return m ? m[1].toLowerCase() : '';
}

/**
 * 尝试把浏览器不太常见的图片格式转成 JPEG。
 * 利用 createImageBitmap + canvas，不依赖任何第三方库。
 * 转换失败（老浏览器、不支持的格式）返回原 File 不报错。
 */
async function ensureUploadable(file) {
  if (!CONVERT_EXTS.has(fileExt(file.name))) return file;

  try {
    // createImageBitmap 比 new Image() 可靠：不需要 object URL，
    // 且 Safari 15+ / Chrome 都支持直接传 Blob
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width  = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return file;

    // 保留原始文件名，只把扩展名换成 .jpg
    const newName = file.name.replace(/\.[^.]+$/, '.jpg');
    return new File([blob], newName, { type: 'image/jpeg' });
  } catch (e) {
    // 浏览器不支持这个格式，交给后端处理
    return file;
  }
}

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
  const version = editorLoadVersion;
  status.textContent = '转换中…';

  try {
    file = await ensureUploadable(file);
    status.textContent = '上传中…';

    const form = new FormData();
    form.append('file', file);
    // 是否同步到相册：跟随文章头部「图片同步到相册」开关，一处控制
    const albumSw = $('post-sync-photos');
    form.append('addToAlbum', albumSw ? albumSw.checked : true);

    const data = await contentApi('/upload', { method: 'POST', body: form });
    if (version !== editorLoadVersion) {
      status.textContent = '';
      return;
    }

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

// Ctrl/Cmd + S 保存 · Ctrl/Cmd + K 插入链接（都只在编辑器可见时生效）
document.addEventListener('keydown', (e) => {
  if ($('edit-view').hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    save(true);
  } else if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    insertLink();
  }
});

// ── 启动：先问问自己登没登 ────────────────────────────────

(async function boot() {
  try {
    // 问公开的那个「我是谁」，不问 /api/admin/me —— 后者要 ROLE_ADMIN，
    // 注册用户在这一步就会 403，然后被当成没登录弹回门户，
    // 而他其实登录得好好的
    // 未登录时它返回 200 + login:null（不是 401），账号本体在 user 里
    const body = await request('/api/auth/me');
    const me = body && body.user;
    if (!me) {
      bounceToPortal();
      return;
    }

    isOwner = !!me.owner;
    renderUser(me);
    showApp();
  } catch (e) {
    bounceToPortal();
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

  // 图标选择器：点一个格子把它的名字写进隐藏 input，底下的文本框也同步；
  // 反过来在文本框里填 emoji/地址，选中态跟着清掉
  $('modal-body').querySelectorAll('[data-icon-for]').forEach((box) => {
    const hidden = $('f-' + box.dataset.iconFor);
    const custom = box.querySelector('.icon-pick__custom');
    const cells = box.querySelectorAll('.icon-pick__cell');
    const sync = (v) => cells.forEach((c) => c.classList.toggle('is-on', c.dataset.icon === v));
    cells.forEach((cell) => cell.addEventListener('click', () => {
      hidden.value = cell.dataset.icon;
      custom.value = cell.dataset.icon;
      sync(cell.dataset.icon);
    }));
    custom.addEventListener('input', () => {
      hidden.value = custom.value.trim();
      sync(hidden.value);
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

  } else if (f.type === 'icons') {
    // 可视化图标选择器：点图标就行，不必看英文名。值仍存进一个隐藏 input，
    // 底下留一个文本框，想用 emoji 或图片地址也填得进去。
    const cells = window.ZIcons.names().map((n) =>
      `<button type="button" class="icon-pick__cell${n === val ? ' is-on' : ''}" data-icon="${escapeHtml(n)}" title="${escapeHtml(n)}">${window.ZIcons.render(n, 20)}</button>`
    ).join('');
    control = `<input type="hidden" id="${id}" value="${escapeHtml(val)}">
      <div class="icon-pick" data-icon-for="${f.key}">
        <div class="icon-pick__grid">${cells}</div>
        <input class="meta-input icon-pick__custom" type="text" value="${escapeHtml(val)}" placeholder="或填一个 emoji / 图片地址">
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

// ── 相册 ──────────────────────────────────────────────────

let photoList = [];
let albumNames = [];

async function loadPhotos() {
  const grid = $('photo-grid');
  grid.innerHTML = `<div class="empty">加载中…</div>`;

  try {
    const album = $('album-filter').value;
    const data = await contentApi('/photos' + (album ? '?album=' + encodeURIComponent(album) : ''));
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
  // 没标题的文章配图拿文章名顶上：正文里只有 UUID 地址，取不到文件名。
  // 这时下面那行就只留作者，不然同一个文章名在卡片上写两遍。
  const usesArticleTitle = !p.title && !!p.articleTitle;
  return `
  <div class="photo-card" data-id="${p.id}">
    <img class="photo-card__img" src="${escapeHtml(p.thumbUrl || p.url)}" alt="${escapeHtml(p.title)}" loading="lazy">
    <div class="photo-card__body">
      <div class="photo-card__title truncate" title="${escapeHtml(p.title || p.articleTitle || '')}">${escapeHtml(p.title || p.articleTitle || '未命名')}</div>
      <div class="photo-card__meta">
        <span class="truncate">${escapeHtml(p.album || '未分组')}</span>
        <span>·</span>
        <span>${escapeHtml(when)}</span>
      </div>
      ${p.articleNumber
        ? `<div class="photo-card__owner truncate" title="来自文章《${escapeHtml(p.articleTitle || '')}》 · ${escapeHtml(p.articleAuthorName || '')}">📄 ${usesArticleTitle ? '' : escapeHtml(p.articleTitle || '文章') + ' · '}${escapeHtml(p.articleAuthorName || '')}</div>`
        : `<div class="photo-card__owner truncate" title="${escapeHtml(p.ownerLogin || '')}">✍ ${escapeHtml(p.ownerName || '—')}</div>`}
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
    await contentApi('/photos/' + photo.id, { method: 'PUT', body: JSON.stringify(readModal(fields)) });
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
  for (let file of images) {
    btn.textContent = `处理中 ${done + 1}/${images.length}…`;
    try {
      // HEIC/TIFF 等格式先转 JPEG
      file = await ensureUploadable(file);
      btn.textContent = `上传中 ${done + 1}/${images.length}…`;

      const form = new FormData();
      form.append('file', file);
      // 文件名去掉扩展名当默认标题，总比一片"未命名"强
      form.append('title', file.name.replace(/\.[^.]+$/, ''));
      if (album) form.append('album', album);

      await contentApi('/photos/upload', { method: 'POST', body: form });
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
      await contentApi('/photos/' + id, { method: 'DELETE' });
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

async function saveAbout(publish) {
  if (!publish) {
    queueDraftSave();
    saveEditorDraft();
    toast('已存为本地草稿');
    return;
  }
  if (!$('about-conflict').hidden) return;

  const buttons = [$('save-btn'), $('save-draft-btn')];
  const payload = snapshotEditor();
  saving = true;
  buttons.forEach(button => { button.disabled = true; });
  buttons[0].textContent = '发布中…';
  try {
    const saved = await api('/pages/about', {
      method: 'PUT',
      body: JSON.stringify({ ...payload, title: payload.title.trim() }),
    });
    aboutRevision = saved.updatedAt;
    const current = snapshotEditor();
    if (current.title === payload.title && current.body === payload.body) {
      $('post-title').value = saved.title;
      clearTimeout(draftTimer);
      draftTimer = null;
      clearDraft(null);
    } else {
      queueDraftSave();
      saveEditorDraft();
    }
    toast(saved.body.trim() ? '已发布' : '已清空正文');
  } catch (error) {
    if (error.status === 409) {
      queueDraftSave();
      saveEditorDraft();
      showAboutConflict();
      if (activeLeaf === ABOUT_TAB) $('about-conflict-load').focus();
    } else {
      toast(error.message, true);
    }
  } finally {
    saving = false;
    $('save-btn').disabled = !$('about-conflict').hidden;
    $('save-draft-btn').disabled = false;
    buttons[0].textContent = '发布';
  }
}

function showAboutConflict(latest = null) {
  latestAbout = latest;
  $('about-conflict').hidden = false;
  $('about-conflict-message').textContent = '该页面已在另一处更新。请查看最新版，再决定是否继续发布当前草稿。';
  $('about-conflict-load').hidden = Boolean(latest);
  $('about-conflict-latest').hidden = !latest;
  $('save-btn').disabled = true;
  if (latest) {
    $('about-conflict-title').textContent = latest.title;
    $('about-conflict-body').textContent = latest.body || '暂无正文';
  }
}

function clearAboutConflict() {
  latestAbout = null;
  $('about-conflict').hidden = true;
  $('save-btn').disabled = false;
}

$('about-conflict-load').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const version = editorLoadVersion;
  button.disabled = true;
  try {
    const latest = await api('/pages/about', { cache: 'no-store' });
    if (version !== editorLoadVersion) return;
    showAboutConflict(latest);
    $('about-conflict-body').focus();
  } catch (error) {
    if (version === editorLoadVersion) $('about-conflict-message').textContent = '无法读取最新版本，请重试。' + error.message;
  } finally {
    button.disabled = false;
  }
});

$('about-conflict-continue').addEventListener('click', () => {
  if (!latestAbout) return;
  aboutRevision = latestAbout.updatedAt;
  queueDraftSave();
  saveEditorDraft();
  clearAboutConflict();
  $('post-body').focus();
});

async function loadAccount() {
  try {
    const me = await request('/api/me/profile') || {};

    $('account-login').value = me.login || '';
    $('account-name').value = me.name || '';
    $('account-avatar').value = me.avatarUrl || '';
    $('account-old-pass').value = '';
    $('account-new-pass').value = '';
    updateAccountAvatarPreview();
  } catch (e) {
    toast(e.message, true);
  }
}

function updateAccountAvatarPreview() {
  const url = $('account-avatar').value.trim();
  const img = $('account-avatar-preview');
  img.hidden = !url;
  if (url) img.src = url;
}

$('account-avatar').addEventListener('input', updateAccountAvatarPreview);
$('account-avatar-preview').addEventListener('error', () => { $('account-avatar-preview').hidden = true; });

$('account-avatar-btn').addEventListener('click', () => $('account-avatar-input').click());

$('account-avatar-input').addEventListener('change', async (e) => {
  let file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  const status = $('account-avatar-status');
  status.textContent = '处理中…';
  try {
    file = await ensureUploadable(file);
    const form = new FormData();
    form.append('file', file);
    // contentApi：站长走 /api/admin/upload，注册用户走 /api/me/upload
    const data = await contentApi('/upload', { method: 'POST', body: form });
    $('account-avatar').value = data.url;
    updateAccountAvatarPreview();
    status.textContent = '已上传，别忘了保存';
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
});

$('account-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const next = $('account-new-pass').value;
  if (next && !$('account-old-pass').value) {
    toast('改密码要先填当前密码', true);
    $('account-old-pass').focus();
    return;
  }

  const btn = $('account-save-btn');
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    const saved = await request('/api/me/profile', {
      method: 'PUT',
      body: JSON.stringify({
        name: $('account-name').value.trim(),
        avatarUrl: $('account-avatar').value.trim(),
      }),
    });

    if (next) {
      await request('/api/auth/me/password', {
        method: 'POST',
        body: JSON.stringify({
          oldPassword: $('account-old-pass').value,
          newPassword: next,
        }),
      });
    }

    // 顶栏那个头像和昵称立刻跟着变，不必刷新页面才看得到
    renderUser(saved);
    toast(next ? '已保存，密码也改好了' : '已保存');
    $('account-old-pass').value = '';
    $('account-new-pass').value = '';
    $('account-avatar-status').textContent = '';
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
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
    const params = new URLSearchParams({ page: userState.page, per_page: PER_PAGE });
    if (userState.query) params.set('q', userState.query);
    if (userState.status) params.set('status', userState.status);

    const data = await api('/users?' + params.toString());
    const items = data.items || [];
    userState.total = data.total || 0;

    tbody.innerHTML = items.length
      ? items.map(userRowHtml).join('')
      : `<tr><td colspan="6" class="empty">${
          userState.query || userState.status ? '没有匹配的用户' : '还没有注册用户。'
        }</td></tr>`;

    const totalPages = Math.max(1, Math.ceil(userState.total / PER_PAGE));
    $('user-page-info').textContent = `第 ${userState.page} / ${totalPages} 页 · 共 ${userState.total} 个`;
    $('user-prev-page').disabled = userState.page <= 1;
    $('user-next-page').disabled = userState.page >= totalPages;

    updatePendingBadge(data.pending || 0);
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

/** 同步桌面和手机菜单的待审用户数量。 */
function updatePendingBadge(count) {
  document.querySelectorAll('.js-pending-badge').forEach((badge) => {
    badge.textContent = count;
    badge.hidden = !count;
  });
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

// 用户页的查询与分页：输入防抖，和文章搜索同一套手感
let userSearchTimer = null;
$('user-search-input').addEventListener('input', (e) => {
  clearTimeout(userSearchTimer);
  userSearchTimer = setTimeout(() => {
    userState.query = e.target.value.trim();
    userState.page = 1;
    loadUsers();
  }, 300);
});

$('user-status-filter').addEventListener('change', () => {
  userState.status = $('user-status-filter').value;
  userState.page = 1;
  loadUsers();
});

$('user-prev-page').addEventListener('click', () => { userState.page--; loadUsers(); });
$('user-next-page').addEventListener('click', () => { userState.page++; loadUsers(); });

/**
 * 站长手动新建账号。
 *
 * 和门户的自助注册同一套后端校验（用户名格式、密码长度、撞车），区别只在
 * 默认状态：这里默认「正常（立即可用）」—— 站长亲手建的号不必再走一遍自审。
 * 要建成待审的，把状态切成「待审核」。
 */
function openCreateUserDialog() {
  const fields = [
    { key: 'login', label: '用户名', placeholder: '3~32 位，小写字母/数字/_/-',
      hint: '同时是空间地址 /u/用户名，建后不能改。' },
    { key: 'name', label: '昵称', placeholder: '留空就用用户名' },
    { key: 'password', label: '初始密码', type: 'password', placeholder: '至少 6 位',
      hint: '告诉本人后，可让他登录后自行修改。' },
    { key: 'status', label: '初始状态', type: 'select', value: 'active', options: [
        { value: 'active', label: '正常（立即可用）' },
        { value: 'pending', label: '待审核' },
      ] },
  ];

  openModal('新建用户', fields, async () => {
    const body = readModal(fields);
    // 必须 throw 不能 return：弹窗的提交处是「await modalSubmit() 然后 closeModal()」，
    // 正常返回会照样把窗关掉，用户刚填的内容全丢。抛出去才会被 catch 住、弹窗保留。
    if (!body.login || !body.password) throw new Error('用户名和密码都要填');
    await api('/users', { method: 'POST', body: JSON.stringify(body) });
    closeModal();
    toast('用户已创建');
    // 新账号 createdAt 最新，回第一页就能看见
    userState.page = 1;
    loadUsers();
  });
}

$('new-user-btn').addEventListener('click', openCreateUserDialog);

// ══════════════════════════════════════════════════════════
//  登录与注册（站点级）
// ══════════════════════════════════════════════════════════
//
// 这两项 V9 之前挂在「我的」那个应用的 config 上。账号是全站的 ——
// 换个应用不会换一批用户 —— 放在应用底下会让人以为停用那个应用
// 就等于关掉了注册，所以搬到 settings 表，在这里管。

async function loadPortalAuth() {
  try {
    const data = await api('/portal-auth');
    $('auth-allow-register').checked = data.allowRegister !== false;
    $('auth-notice').value = data.notice || '';
  } catch (e) {
    toast(e.message, true);
  }
}

$('portalauth-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    await api('/portal-auth', {
      method: 'PUT',
      body: JSON.stringify({
        allowRegister: $('auth-allow-register').checked,
        notice: $('auth-notice').value,
      }),
    });
    toast('已保存');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ══════════════════════════════════════════════════════════
//  备案信息（站点级）
// ══════════════════════════════════════════════════════════
//
// 备案号是【这个部署】的属性 —— 换个服务器、换个主体就要改，
// 所以放在 settings 表里由站长自己填，而不是写死在 config.js。
// 前台三个页面的页脚共用 js/beian.js 渲染。

async function loadBeian() {
  try {
    const data = await api('/beian');
    $('beian-icp').value = data.icp || '';
    $('beian-police').value = data.police || '';
    $('beian-police-code').value = data.policeCode || '';
  } catch (e) {
    toast(e.message, true);
  }
}

$('beian-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    // 后端会把编号里的非数字剔掉，保存后回填一次，让站长看见实际存下来的值
    const saved = await api('/beian', {
      method: 'PUT',
      body: JSON.stringify({
        icp: $('beian-icp').value,
        police: $('beian-police').value,
        policeCode: $('beian-police-code').value,
      }),
    });
    $('beian-police-code').value = saved.policeCode || '';
    toast('已保存');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});
