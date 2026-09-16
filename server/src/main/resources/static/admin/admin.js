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
    throw new Error(msg);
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
 * 带上 next：回门户登完之后自动送回来，不必自己再找一次入口。
 */
function bounceToPortal() {
  if (bounceToPortal._done) return;   // 一次刷新里可能有好几个请求同时 401
  bounceToPortal._done = true;
  location.replace('/?next=' + encodeURIComponent(location.pathname + location.hash));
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
const VIEWS = ['home', 'apps', 'appcats', 'blank', 'pages', 'list', 'edit',
               'menus', 'labels', 'photos', 'music', 'users', 'appearance', 'portalauth', 'beian', 'profile',
               'status', 'account'];

/** 每个视图进来要做什么。集中在一处，省得每个入口各写一遍加载调用 */
const VIEW_LOADERS = {
  list: loadPosts,
  pages: loadPages,
  menus: loadMenus,
  labels: loadLabels,
  photos: loadPhotos,
  music: loadMusic,
  users: loadUsers,
  profile: loadProfile,
  apps: loadApps,
  appcats: loadAppCats,
  portalauth: loadPortalAuth,
  appearance: loadAppearance,
  beian: loadBeian,
  status: loadStatus,
  account: loadAccount,
};

/**
 * 不属于任何单个应用的东西。
 *
 * 用户是全站的：一个账号不隶属于某个应用，把它塞进「我的」那个应用底下
 * 只会让人以为换个应用就是另一批用户。
 */
const SITE_ENTRIES = [
  { view: 'users',   icon: 'users',    title: '用户',     hint: '注册账号的审核与停用' },
  // 音乐是站点级的：站长管自己的歌单，另有一个队列审核所有注册用户的投稿。
  { view: 'music',   icon: 'music',    title: '音乐',     hint: '上传、排序歌单，审核用户投稿；控制是否打开即自动播放' },
  // 页面是站点级的内容库：home 那一页接管前台首页，「关于我」挂在博客导航上，
  // 其余页面各有 slug。门户上想放一个指向某页的图标，就建一条 url 填
  // /blog.html#/p/{slug} 的「网址」应用 —— 页面本身不归任何应用所有。
  { view: 'pages',   icon: 'page',     title: '页面',     hint: '用区块搭页面；想在门户放入口就建一条指向它的「网址」' },
  // 应用类型也是站点级的：一个类型不属于任何单个应用，反过来每个应用挑一个归属
  { view: 'appcats', icon: 'folder',   title: '应用类型', hint: '门户首页应用的分组与组间排序' },
  { view: 'appearance', icon: 'image', title: '门户外观', hint: '首页背景图与压暗强度' },
  { view: 'portalauth', icon: 'user', title: '登录与注册', hint: '开不开放注册、注册页提示语' },
  { view: 'beian',   icon: 'check',    title: '备案信息', hint: 'ICP 与公安备案号，显示在前台页脚' },
  { view: 'profile', icon: 'settings', title: '站点信息', hint: '站长资料，前台各处都在读它' },
  // 运行状态放站点级：它说的是这台机器和这个进程，不隶属于任何一个应用
  { view: 'status',  icon: 'cpu',      title: '运行状态', hint: 'CPU、内存、磁盘、数据库与服务运行时长' },
];

/** 当前进到了哪个应用；null 表示在站点条目或总览里 */
let currentApp = null;

/**
 * 树上当前高亮的叶子。
 *
 * 用独立的 key 而不是视图名：同一个视图会挂在树的多个位置 ——
 * 「相册」既是博客的功能页也是相册应用的功能页 —— 按视图名高亮
 * 会把两处一起点亮，看不出你到底是从哪条路径进来的。
 */
let activeLeaf = 'home';

function showView(name) {
  VIEWS.forEach((v) => { $(v + '-view').hidden = v !== name; });

  const load = VIEW_LOADERS[name];
  if (load) load();
}

/**
 * 菜单索引：leafKey → { title, view, appId, crumbs }。
 *
 * 面包屑和标签页都要知道「这一项叫什么、在树的哪个位置」，而这些信息
 * 只有渲染菜单时才凑得齐（应用名来自 appsCache，页名来自 modules.js）。
 * 与其让那两处各自再推导一遍，不如渲染时顺手记下来。
 */
let leafIndex = {};

function highlightLeaf() {
  // 顶栏横条和手机面板里同一个 leaf 的按钮一起点亮
  document.querySelectorAll('#topnav [data-leaf], #nav-panel [data-leaf]').forEach((el) => {
    el.classList.toggle('is-active', el.dataset.leaf === activeLeaf);
  });
  // 下拉入口跟着高亮：收起时也看得出当前在哪个应用/站点里
  document.querySelectorAll('#topnav .topnav__group, #nav-panel .np-group').forEach((g) => {
    g.classList.toggle('has-active', !!g.querySelector('[data-leaf].is-active'));
  });
}

/** 所有导航都从这里走：菜单、总览磁贴、标签页，统一一个入口 */
function navTo(leafKey, view, app) {
  currentApp = app || null;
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
  const parts = (entry && entry.crumbs) || ['总览'];

  el.innerHTML = parts.map((p, i) =>
    `<span class="crumb__item${i === parts.length - 1 ? ' is-current' : ''}">${escapeHtml(p)}</span>`
  ).join('<span class="crumb__sep" aria-hidden="true">›</span>');
}

// ── 多标签页 ──────────────────────────────────────────────
//
// JeecgBoot 那套后台最有用的一个习惯：打开过的页面留在顶部，
// 切回去不用再去菜单里找。总览是首页，永远开着且关不掉。

let openTabs = ['home'];

function openTab(leafKey) {
  if (!leafKey) return;
  if (!openTabs.includes(leafKey)) openTabs.push(leafKey);
  renderTabs();
}

function closeTab(leafKey) {
  // 总览是首页，关掉就没有落脚点了
  if (leafKey === 'home') return;

  const i = openTabs.indexOf(leafKey);
  if (i < 0) return;
  openTabs.splice(i, 1);

  // 关的是当前页时落到左边那个 —— 关标签的人多半想回到刚才来的地方
  if (activeLeaf === leafKey) {
    const fallback = openTabs[Math.max(0, i - 1)] || 'home';
    goToLeaf(fallback);
  } else {
    renderTabs();
  }
}

/** 按 leafKey 跳转，参数从菜单索引里查 —— 标签页和面包屑都走这条 */
function goToLeaf(leafKey) {
  const entry = leafIndex[leafKey];
  if (!entry) return showHome();
  if (leafKey === 'home') return showHome();

  const app = entry.appId != null
    ? appsCache.find((a) => a.id === entry.appId)
    : null;
  navTo(leafKey, entry.view, app);
}

function renderTabs() {
  const bar = $('tabbar');
  if (!bar) return;

  bar.innerHTML = openTabs.map((key) => {
    const entry = leafIndex[key];
    if (!entry) return '';
    const active = key === activeLeaf ? ' is-active' : '';
    const close = key === 'home'
      ? ''
      : `<span class="tabbar__close" data-close="${escapeHtml(key)}" role="button" aria-label="关闭">×</span>`;
    return `<button class="tabbar__tab${active}" type="button" data-tab="${escapeHtml(key)}">` +
           `<span>${escapeHtml(entry.title)}</span>${close}</button>`;
  }).join('');

  // 切过去的标签可能在可视区外，滚过去
  const activeEl = bar.querySelector('.tabbar__tab.is-active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

$('tabbar').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) {
    // 关闭按钮在标签内部，不拦住冒泡就会先关再切回来
    e.stopPropagation();
    closeTab(close.dataset.close);
    return;
  }
  const tab = e.target.closest('[data-tab]');
  if (tab) goToLeaf(tab.dataset.tab);
});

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

  if (!isOwner) {
    // 注册用户没有「总览」可看 —— 那一页是应用和站点设置的入口。
    // 直接落在他唯一关心的地方：自己的文章。
    renderNav();
    navTo('my-posts', 'list');
    // 门户上「个人资料」指的是 /admin#account，带 # 进来就落到那一页
    landOnHash();
    return;
  }
  showHome();
}

// ── 总览 ──────────────────────────────────────────────────

function showHome() {
  navTo('home', 'home');
  renderHomeGrids();
  // 顺手把待审数量取回来，「用户」旁边那个小红点不点进去也能看见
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
  // 应用列表就是菜单树的数据源，列表变了树跟着重建
  renderNav();
  landOnHash();
}

/**
 * 带 # 进来时直接落到那一页。
 *
 * 门户上「编辑个人资料」指的是 /admin#profile —— 从那儿点进来的人
 * 想看的是那一栏，不是总览。只在【第一次】菜单树建好时生效：
 * 之后每次重建菜单都再跳一次的话，站长手动切走的页面会被弹回来。
 */
function landOnHash() {
  if (landOnHash._done) return;
  const key = (location.hash || '').replace(/^#/, '').trim();
  if (!key) return;
  landOnHash._done = true;
  gotoHashView(key);
}

/**
 * 落到 # 指定的视图（视图名，不带分组前缀）。
 *
 * 菜单里的 key 带着分组前缀：站长的站点条目是 site-*，
 * 注册用户的是 my-*，应用页是 app-{id}-{view}。挨个试过去。
 * 返回找没找到 —— 找不到（树还没建、名字拼错）时不挪窝。
 */
function gotoHashView(key) {
  const candidates = ['site-' + key, 'my-' + key, key];
  const hit = candidates.find((k) => leafIndex[k]);
  if (hit) goToLeaf(hit);
  return !!hit;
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
  // 待审徽标同时出现在总览磁贴和菜单树两处，所以用类不用 id —— id 会重复
  const badge = entry.view === 'users'
    ? '<span class="tab__badge home-tile__badge js-pending-badge" hidden></span>'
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
  const view = tile.dataset.siteView;
  navTo('site-' + view, view);
});

$('manage-apps-btn').addEventListener('click', () => navTo('site-apps', 'apps'));

// ── 顶栏横向菜单 + 手机端竖排面板 ─────────────────────────
//
// 同一份数据渲染两处：
//   #topnav    桌面横向条 —— 应用和「站点」是带下拉的入口，点开选一项即跳转
//   #nav-panel 手机竖排面板 —— 汉堡点开，整棵树平铺（分组标题 + 子项）
// 两处按钮都带同样的 data-leaf / data-view / data-app-id / data-action，
// 点击与高亮共用 onNavActivate + highlightLeaf。面包屑/标签页要用的 leafIndex
// 在 navModel 里一并建好。

/**
 * 当前用户的菜单模型：返回顶层条目数组（leaf 或 menu），顺便把每个能落地的
 * leaf（有 view 的）记进 leafIndex。站长看应用/站点两组，注册用户看自己三项。
 */
function navModel() {
  const items = [];

  if (!isOwner) {
    // 公共管理：注册用户管自己的内容，走 /api/me/**（越权在服务端 Service 挡）。
    // 和 App 侧边栏的「公共管理」一致：文章 / 标签 / 图片 / 音乐 + 我的资料。
    items.push(leafEntry('my-posts',  '文章管理', { view: 'list',    icon: 'note',  crumbs: ['公共管理', '文章管理'] }));
    items.push(leafEntry('my-labels', '标签管理', { view: 'labels',  icon: 'tag',   crumbs: ['公共管理', '标签管理'] }));
    items.push(leafEntry('my-photos', '图片管理', { view: 'photos',  icon: 'image', crumbs: ['公共管理', '图片管理'] }));
    items.push(leafEntry('my-music',  '音乐管理', { view: 'music',   icon: 'music', crumbs: ['公共管理', '音乐管理'] }));
    items.push(leafEntry('my-account','我的资料', { view: 'account', icon: 'user',  crumbs: ['账号', '我的资料'] }));
    return items;
  }

  items.push(leafEntry('home', '总览', { view: 'home', icon: 'home', crumbs: ['总览'] }));

  appsCache.forEach((app) => {
    const type = window.ZModules.get(app.module);
    const tabs = (type && type.adminTabs) || [];
    const children = tabs.map((t) => leafEntry(`app-${app.id}-${t.view}`, t.title, {
      view: t.view,
      appId: app.id,
      pageSlug: t.slug,
      tabTitle: t.title === app.title ? app.title : `${app.title}·${t.title}`,
      crumbs: ['应用', app.title, t.title],
    }));
    children.push(leafEntry(`app-${app.id}-config`, '配置', { appId: app.id, action: 'config', icon: 'settings' }));
    items.push({ kind: 'menu', key: `app-${app.id}`, title: app.title, app: app, type: type, children: children });
  });

  items.push(leafEntry('new-app', '新建应用', { action: 'new-app', icon: 'plus' }));

  const siteChildren = [
    leafEntry('site-apps', '应用图标', { view: 'apps', icon: 'grid', crumbs: ['站点', '应用图标'] }),
  ].concat(SITE_ENTRIES.map((s) => leafEntry('site-' + s.view, s.title, {
    view: s.view, icon: s.icon, badge: s.view === 'users', crumbs: ['站点', s.title],
  })));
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
      appId: o.appId,
      pageSlug: o.pageSlug,
      crumbs: o.crumbs || [title],
    };
  }
  return Object.assign({ kind: 'leaf', key: key, title: title }, o);
}

function renderNav() {
  leafIndex = {};
  const model = navModel();
  renderTopnav(model);
  renderNavPanel(model);
  highlightLeaf();
  renderTabs();
  renderCrumb();
}

// ── 桌面横向条 ───────────────────────────────────────────

function renderTopnav(model) {
  const nav = $('topnav');
  if (!nav) return;
  nav.innerHTML = model.map((it) => it.kind === 'menu' ? topGroupHtml(it) : topLeafHtml(it)).join('');
}

function topLeafHtml(leaf) {
  return `<button class="topnav__item"${leafAttrs(leaf)} title="${escapeHtml(leaf.title)}">` +
         `${leafIcon(leaf)}<span class="topnav__label">${escapeHtml(leaf.title)}</span>${leafBadge(leaf)}</button>`;
}

function topGroupHtml(group) {
  const chip = group.app
    ? appChipHtml(group.app, group.type, 16)
    : `<span class="topnav__ic">${window.ZIcons.render(group.icon || 'grid', 16)}</span>`;
  const badge = group.badge ? '<span class="tab__badge js-pending-badge" hidden></span>' : '';
  const off = group.app && !group.app.enabled ? ' <span class="topnav__off">停用</span>' : '';
  const menu = group.children.map((c) => menuItemHtml(c)).join('');
  return `<div class="topnav__group" data-group="${escapeHtml(group.key)}">` +
           `<button class="topnav__item topnav__item--toggle" type="button" title="${escapeHtml(group.title)}">` +
             `${chip}<span class="topnav__label">${escapeHtml(group.title)}${off}</span>${badge}` +
             `<span class="topnav__caret" aria-hidden="true"></span>` +
           `</button>` +
           `<div class="topnav__menu">${menu}</div>` +
         `</div>`;
}

/** 下拉里的一项 */
function menuItemHtml(leaf) {
  return `<button class="topnav__mitem"${leafAttrs(leaf)} title="${escapeHtml(leaf.title)}">` +
         `${leafIcon(leaf)}<span class="topnav__mtext">${escapeHtml(leaf.title)}</span>${leafBadge(leaf)}</button>`;
}

// ── 手机竖排面板 ─────────────────────────────────────────

function renderNavPanel(model) {
  const nav = $('nav-panel');
  if (!nav) return;
  nav.innerHTML = model.map((it) => {
    if (it.kind !== 'menu') return panelLeafHtml(it);
    const chip = it.app
      ? appChipHtml(it.app, it.type, 16)
      : `<span class="topnav__ic">${window.ZIcons.render(it.icon || 'grid', 16)}</span>`;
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
  return ` data-leaf="${escapeHtml(leaf.key)}"` +
         (leaf.view ? ` data-view="${escapeHtml(leaf.view)}"` : '') +
         (leaf.appId != null ? ` data-app-id="${leaf.appId}"` : '') +
         (leaf.action ? ` data-action="${escapeHtml(leaf.action)}"` : '');
}
function leafIcon(leaf) {
  return leaf.icon
    ? `<span class="nav-ic">${window.ZIcons.render(leaf.icon, 16)}</span>`
    : '<span class="nav-ic nav-ic--dot" aria-hidden="true"></span>';
}
function leafBadge(leaf) {
  return leaf.badge ? '<span class="tab__badge js-pending-badge" hidden></span>' : '';
}

// ── 点击与下拉开合（顶栏和手机面板共用一套）───────────────

function closeAllMenus() {
  document.querySelectorAll('#topnav .topnav__group.is-open').forEach((g) => g.classList.remove('is-open'));
}

function onNavActivate(e) {
  // 桌面下拉入口：开/关它自己的菜单
  const toggle = e.target.closest('.topnav__item--toggle');
  if (toggle) {
    const group = toggle.closest('.topnav__group');
    const wasOpen = group.classList.contains('is-open');
    closeAllMenus();
    if (!wasOpen) group.classList.add('is-open');
    return;
  }

  const leaf = e.target.closest('[data-leaf]');
  if (!leaf) return;

  const app = leaf.dataset.appId
    ? appsCache.find((a) => a.id === Number(leaf.dataset.appId))
    : null;

  closeAllMenus();
  if (isMobile()) closeNavPanel();

  // 配置和新建是弹窗不是视图，开完弹窗高亮留在原地
  if (leaf.dataset.action === 'config') { if (app) openAppConfigDialog(app); return; }
  if (leaf.dataset.action === 'new-app') { openAppDialog(null); return; }

  navTo(leaf.dataset.leaf, leaf.dataset.view, app);
}

$('topnav').addEventListener('click', onNavActivate);
$('nav-panel').addEventListener('click', onNavActivate);
// 点顶栏以外的地方，收起打开着的下拉
document.addEventListener('click', (e) => {
  if (!e.target.closest('#topnav')) closeAllMenus();
});

/** 从总览磁贴进入某个应用：跳到它的第一个功能页 */
function enterApp(app) {
  const type = window.ZModules.get(app.module);
  const tabs = (type && type.adminTabs) || [];

  if (tabs.length) {
    navTo(`app-${app.id}-${tabs[0].view}`, tabs[0].view, app);
    return;
  }

  // 外链这类没有内容要管的应用，落在说明页上，只提供配置入口
  $('blank-title').textContent = `「${app.title}」没有内容需要管理`;
  $('blank-hint').textContent = type
    ? `它是「${type.label}」类型，行为全部由配置决定。`
    : '它的行为全部由配置决定。';
  navTo(`app-${app.id}-blank`, 'blank', app);
}

$('blank-config-btn').addEventListener('click', () => {
  if (currentApp) openAppConfigDialog(currentApp);
});

function showList() {
  showView('list');
}

function showEditor() {
  showView('edit');
}

// ── 顶栏用户菜单 ──────────────────────────────────────────

/**
 * 顶栏右上角的头像 + 昵称。
 *
 * me 来自 /me，带 login / name / avatarUrl。没头像就用昵称首字母
 * 拼一个色块，别留一个空的灰圈。
 */
function renderUser(me) {
  if (!me) return;
  const name = me.name || me.login || '';
  $('usermenu-name').textContent = name;

  // 角色徽标：站长用主色软底，注册用户用中性灰
  const role = $('usermenu-role');
  if (role) {
    role.textContent = me.owner ? '站长' : '会员';
    role.classList.toggle('usermenu__role--owner', !!me.owner);
  }

  // 「个人资料」按角色分流：站长进站点配置页，注册用户进自己的资料页
  const profile = $('profile-link');
  if (profile) {
    profile.href = me.owner ? '/admin#profile' : '/admin#account';
    // href 只对「从别页带 # 进来」有用；人已经站在 /admin 里再点它，
    // 同页 hash 跳转不会刷新页面，而后台的视图切换又不认 hash ——
    // 不拦下这个点击就是点了没动静。直接把人领到那一页。
    profile.addEventListener('click', (e) => {
      e.preventDefault();
      toggleUserMenu(false);
      gotoHashView(me.owner ? 'profile' : 'account');
    });
  }

  // 置顶影响的是全站列表，不是自己的空间 —— 服务端只认站长传的这个字段，
  // 那就别给注册用户看一个按下去没反应的开关
  const pinned = $('pinned-item');
  if (pinned) pinned.hidden = !me.owner;

  // 同理，注册用户填的新标签服务端会忽略（标签是全站共用的词表）。
  // 静默忽略最难查，所以把话写在输入框上
  const labels = $('post-labels');
  if (labels && !me.owner) {
    labels.placeholder = '从下面已有的标签里挑';
    labels.title = '新标签由站长在「标签」页统一创建，这里填没有的名字会被忽略';
  }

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

  // 回门户，不是留在后台的登录页。
  // 退出之后站长的下一步基本都是「看看前台现在长什么样」，而不是马上再登一次；
  // 停在登录页等于逼他再点一下地址栏。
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
    <td>${p.number}</td>
    <td class="cell-title" data-act="edit" title="${escapeHtml(p.title)}">
      ${p.pinned ? '<span class="pin">置顶</span>' : ''}${escapeHtml(p.title)}
    </td>
    <td>${labels || '<span class="tag">无</span>'}</td>
    <td>${menus || '<span class="muted">—</span>'}</td>
    <td class="col-author cell-author" title="${escapeHtml(p.authorLogin || '')}">${escapeHtml(p.authorName || '—')}</td>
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
    syncPhotos: $('post-sync-photos').checked,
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

async function openEditor(number) {
  state.editing = number;

  $('post-title').value = '';
  $('post-body').value = '';
  $('post-labels').value = '';
  $('post-pinned').checked = false;
  $('post-sync-photos').checked = false;  // 默认不同步到相册：配图默认不进相册墙
  $('upload-status').textContent = '';

  let menuIds = [];

  if (number == null) {
    $('edit-badge').textContent = '新建文章';
  } else {
    $('edit-badge').textContent = '加载中…';
    try {
      const p = await contentApi('/posts/' + number);
      $('post-title').value = p.title;
      $('post-body').value = p.body;
      $('post-labels').value = p.labels.join(', ');
      $('post-pinned').checked = p.pinned;
      $('post-sync-photos').checked = p.syncPhotos !== false;
      menuIds = p.menus || [];
      // 只显示编号。原来这里还有个「本地 / 来自 GitHub」的来源徽章，
      // 内容不再有第二个来源之后，它恒等于「本地」，没有任何信息量。
      $('edit-badge').textContent = `#${p.number}`;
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
    // 注册用户没有 /api/admin 的权限，改读公开的只读接口 —— 挑菜单
    // 只需要看得到有哪些，不需要能改
    list = isOwner ? await api('/menus') : await request('/api/site/menus');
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
    // 同上：公开接口给的是对象列表，后台那个给的是名字数组，统一成名字
    const names = isOwner
      ? await api('/labels')
      : (await request('/api/labels')).map((l) => l.name);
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
    syncPhotos: $('post-sync-photos').checked,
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
    const saved = await contentApi(isNew ? '/posts' : '/posts/' + state.editing, {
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
    <td><span class="badge ${m.kind === 'link' ? 'badge--draft' : 'badge--open'}">${m.kind === 'link' ? '链接' : '标签'}</span></td>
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
    labelList = await contentApi('/labels/detail');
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
    await contentApi(isNew ? '/labels' : '/labels/' + l.id, {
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
    await contentApi('/labels/' + id + (label.posts > 0 ? '?force=true' : ''), { method: 'DELETE' });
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
  return `
  <div class="photo-card" data-id="${p.id}">
    <img class="photo-card__img" src="${escapeHtml(p.thumbUrl || p.url)}" alt="${escapeHtml(p.title)}" loading="lazy">
    <div class="photo-card__body">
      <div class="photo-card__title truncate" title="${escapeHtml(p.title)}">${escapeHtml(p.title || '未命名')}</div>
      <div class="photo-card__meta">
        <span class="truncate">${escapeHtml(p.album || '未分组')}</span>
        <span>·</span>
        <span>${escapeHtml(when)}</span>
      </div>
      ${p.articleNumber
        ? `<div class="photo-card__owner truncate" title="来自文章《${escapeHtml(p.articleTitle || '')}》 · ${escapeHtml(p.articleAuthorName || '')}">📄 ${escapeHtml(p.articleTitle || '文章')} · ${escapeHtml(p.articleAuthorName || '')}</div>`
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

// ── 音乐 ──────────────────────────────────────────────────
//
// 站长管自己空间的歌单（列表里看不到别人的投稿），外加一个审核队列处理
// 全站注册用户的投稿。用的是 contentApi，将来若把这个视图开放给注册用户，
// 同一套界面就落到 /api/me/music、只管自己那一份。

let musicList = [];
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|wav|flac|opus|weba)$/i;

async function loadMusic() {
  const list = $('music-list');
  list.innerHTML = `<div class="empty">加载中…</div>`;

  try {
    const data = await contentApi('/music');
    musicList = data.items || [];
    $('music-autoplay').checked = data.autoplay !== false;
    renderMusicList();
  } catch (e) {
    list.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }

  // 审核队列只有站长有；注册用户视角（将来）没有这一块
  const head = $('music-review-head');
  if (isOwner) {
    if (head) head.hidden = false;
    loadMusicPending();
  } else {
    if (head) head.hidden = true;
    $('music-pending').innerHTML = '';
  }
}

function renderMusicList() {
  const list = $('music-list');
  list.innerHTML = musicList.length
    ? musicList.map((t, i) => musicRowHtml(t, i)).join('')
    : `<div class="empty">还没有歌曲，点右上角上传或加外链</div>`;
}

function musicCoverHtml(t) {
  return t.cover
    ? `<img class="music-row__cover" src="${escapeHtml(t.cover)}" alt="" loading="lazy">`
    : `<span class="music-row__cover music-row__cover--note">${window.ZIcons.render('music', 18)}</span>`;
}

function musicRowHtml(t, i) {
  const last = i === musicList.length - 1;
  const status = t.status && t.status !== 'approved'
    ? `<span class="music-badge music-badge--${escapeHtml(t.status)}">${t.status === 'pending' ? '待审核' : '已驳回'}</span>`
    : '';
  return `
  <div class="music-row" data-id="${t.id}">
    <div class="music-row__ord">
      <button class="music-ord-btn" data-act="up"   ${i === 0 ? 'disabled' : ''} title="上移" aria-label="上移">▲</button>
      <span class="music-row__num">${i + 1}</span>
      <button class="music-ord-btn" data-act="down" ${last ? 'disabled' : ''} title="下移" aria-label="下移">▼</button>
    </div>
    ${musicCoverHtml(t)}
    <div class="music-row__info">
      <div class="music-row__title truncate" title="${escapeHtml(t.title)}">${escapeHtml(t.title || '未命名')} ${status}</div>
      <div class="music-row__artist truncate">${escapeHtml(t.artist || '未知歌手')}${isOwner && t.owner ? ' · @' + escapeHtml(t.owner) : ''}</div>
    </div>
    <audio class="music-row__audio" src="${escapeHtml(t.url)}" controls preload="none"></audio>
    <div class="music-row__act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </div>
  </div>`;
}

$('music-upload-btn').addEventListener('click', () => $('music-input').click());
$('music-input').addEventListener('change', async (e) => {
  await uploadMusic(Array.from(e.target.files));
  e.target.value = '';
});

$('music-link-btn').addEventListener('click', () => openMusicLinkModal());

function openMusicLinkModal() {
  const fields = [
    { key: 'url', label: '音频地址', placeholder: 'https://…/song.mp3', value: '' },
    { key: 'title', label: '歌名', placeholder: '选填', value: '', half: true },
    { key: 'artist', label: '歌手', placeholder: '选填', value: '', half: true },
    { key: 'cover', label: '封面图地址', placeholder: '选填', value: '' },
  ];
  openModal('加一首外链音乐', fields, async () => {
    const body = readModal(fields);
    if (!body.url) throw new Error('音频地址不能为空');
    await contentApi('/music', { method: 'POST', body: JSON.stringify(body) });
    toast('已添加');
    loadMusic();
  });
}

/** 逐首串行上传，和相册同理：并发只会把连接打满 */
async function uploadMusic(files) {
  const audios = files.filter((f) => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT.test(f.name));
  if (!audios.length) { toast('只支持音频文件', true); return; }

  const btn = $('music-upload-btn');
  const original = btn.textContent;
  btn.disabled = true;

  let done = 0;
  for (const file of audios) {
    btn.textContent = `上传中 ${done + 1}/${audios.length}…`;
    try {
      const form = new FormData();
      form.append('file', file);
      // 文件名去扩展名当默认歌名，好过一片"未命名"
      form.append('title', file.name.replace(/\.[^.]+$/, ''));
      await contentApi('/music/upload', { method: 'POST', body: form });
      done++;
    } catch (err) {
      toast(`${file.name}：${err.message}`, true);
    }
  }

  btn.disabled = false;
  btn.textContent = original;
  if (done) toast(`已上传 ${done} 首`);
  loadMusic();
}

$('music-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('.music-row').dataset.id);
  const index = musicList.findIndex((t) => t.id === id);
  const track = musicList[index];
  const act = btn.dataset.act;

  if (act === 'edit') {
    openMusicEditModal(track);

  } else if (act === 'delete') {
    if (!confirm(`确定删除「${track.title || '这首歌'}」？\n\n只从歌单移除，文件本身留在服务器上。`)) return;
    try {
      await contentApi('/music/' + id, { method: 'DELETE' });
      toast('已删除');
      loadMusic();
    } catch (err) { toast(err.message, true); }

  } else if (act === 'up' || act === 'down') {
    const to = act === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= musicList.length) return;

    const order = musicList.map((t) => t.id);
    const swap = order[index]; order[index] = order[to]; order[to] = swap;
    // 本地先换位，界面立刻响应；服务端按 id 顺序落库
    const moved = musicList[index]; musicList[index] = musicList[to]; musicList[to] = moved;
    renderMusicList();

    try {
      await contentApi('/music/reorder', { method: 'POST', body: JSON.stringify(order) });
    } catch (err) { toast(err.message, true); loadMusic(); }
  }
});

function openMusicEditModal(track) {
  const fields = [
    { key: 'title', label: '歌名', value: track.title, placeholder: '选填', half: true },
    { key: 'artist', label: '歌手', value: track.artist, placeholder: '选填', half: true },
    { key: 'cover', label: '封面图地址', value: track.cover, placeholder: '选填' },
    { key: 'url', label: '音频地址', value: track.url },
  ];
  openModal('编辑歌曲', fields, async () => {
    await contentApi('/music/' + track.id, { method: 'PUT', body: JSON.stringify(readModal(fields)) });
    toast('已保存');
    loadMusic();
  });
}

$('music-autoplay').addEventListener('change', async (e) => {
  try {
    await contentApi('/music/autoplay', { method: 'PUT', body: JSON.stringify({ autoplay: e.target.checked }) });
    toast(e.target.checked ? '打开页面将自动播放' : '已关闭自动播放');
  } catch (err) {
    toast(err.message, true);
    e.target.checked = !e.target.checked;  // 失败回滚
  }
});

// 拖拽上传
const musicDrop = $('music-dropzone');
['dragenter', 'dragover'].forEach((ev) => musicDrop.addEventListener(ev, (e) => {
  e.preventDefault();
  musicDrop.classList.add('is-over');
}));
['dragleave', 'drop'].forEach((ev) => musicDrop.addEventListener(ev, (e) => {
  e.preventDefault();
  musicDrop.classList.remove('is-over');
}));
musicDrop.addEventListener('drop', (e) => uploadMusic(Array.from(e.dataTransfer.files)));

// ── 音乐投稿审核（仅站长）────────────────────────────────

async function loadMusicPending() {
  const box = $('music-pending');
  box.innerHTML = `<div class="empty">加载中…</div>`;
  try {
    const items = await api('/music/pending');
    const badge = $('music-pending-count');
    if (badge) { badge.hidden = !items.length; badge.textContent = items.length; }
    box.innerHTML = items.length
      ? items.map(musicPendingHtml).join('')
      : `<div class="empty">没有待审核的投稿</div>`;
  } catch (e) {
    box.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

function musicPendingHtml(t) {
  return `
  <div class="music-row music-row--pending" data-id="${t.id}">
    ${musicCoverHtml(t)}
    <div class="music-row__info">
      <div class="music-row__title truncate" title="${escapeHtml(t.title)}">${escapeHtml(t.title || '未命名')}</div>
      <div class="music-row__artist truncate">
        ${escapeHtml(t.artist || '未知歌手')} · 投稿人 <b>@${escapeHtml(t.owner || '未知')}</b>
      </div>
    </div>
    <audio class="music-row__audio" src="${escapeHtml(t.url)}" controls preload="none"></audio>
    <div class="music-row__act">
      <button class="btn btn--primary btn--sm" data-act="approve">通过</button>
      <button class="btn--link is-danger" data-act="reject">驳回</button>
    </div>
  </div>`;
}

$('music-pending').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const id = Number(e.target.closest('.music-row').dataset.id);
  const act = btn.dataset.act;

  try {
    if (act === 'approve') {
      await api('/music/' + id + '/approve', { method: 'POST' });
      toast('已通过，已进入该用户的歌单');
    } else if (act === 'reject') {
      if (!confirm('驳回这条投稿？')) return;
      await api('/music/' + id + '/reject', { method: 'POST' });
      toast('已驳回');
    }
    loadMusicPending();
  } catch (err) { toast(err.message, true); }
});

// ── 个人信息 ──────────────────────────────────────────────

const PROFILE_FIELDS = {
  'profile-name':      'name',
  'profile-avatar':    'avatarUrl',
  'profile-bio':       'bio',
  'profile-location':  'location',
  'profile-blog':      'blog',
  'profile-html':      'htmlUrl',
  // 和注册用户的「我的资料」一致的几项：博客「关于我」的资料卡就靠它们渲染
  'profile-school':    'school',
  'profile-company':   'company',
  'profile-job':       'jobTitle',
  'profile-hobbies':   'hobbies',
  'profile-followers': 'followers',
  'profile-repos':     'publicRepos',
};

/** 站长「个人信息」里当前这几张个人照片的地址，保存时随表单一起提交 */
let profilePhotos = [];

async function loadProfile() {
  try {
    const p = await api('/profile');
    $('profile-login').value = p.login || '';
    Object.keys(PROFILE_FIELDS).forEach((id) => {
      const key = PROFILE_FIELDS[id];
      $(id).value = p[key] == null ? '' : p[key];
    });
    profilePhotos = Array.isArray(p.photos) ? p.photos.slice() : [];
    $('profile-current-pass').value = '';
    $('profile-new-pass').value = '';
    updateAvatarPreview();
    renderProfilePhotos();
  } catch (e) {
    toast(e.message, true);
  }
}

function renderProfilePhotos() {
  const box = $('profile-photos');
  if (!box) return;
  const tiles = profilePhotos.map((u, i) =>
    '<div class="me-photos__cell"><img src="' + escapeHtml(u) + '" alt="">' +
    '<button type="button" class="me-photos__del" data-i="' + i + '" aria-label="删除">×</button></div>'
  ).join('');
  const add = profilePhotos.length < 12
    ? '<button type="button" class="me-photos__add" id="profile-photos-add">＋ 添加</button>'
    : '';
  box.innerHTML = tiles + add;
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
  let file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  const status = $('avatar-status');
  status.textContent = '处理中…';
  try {
    file = await ensureUploadable(file);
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

// 个人照片：点「＋ 添加」选图上传，点某张右上角的 × 删除
$('profile-photos').addEventListener('click', (e) => {
  const del = e.target.closest('.me-photos__del');
  if (del) { profilePhotos.splice(Number(del.dataset.i), 1); renderProfilePhotos(); return; }
  if (e.target.closest('#profile-photos-add')) $('profile-photos-input').click();
});

$('profile-photos-input').addEventListener('change', async (e) => {
  const files = [].slice.call(e.target.files);
  e.target.value = '';
  if (!files.length) return;

  for (const raw of files) {
    if (profilePhotos.length >= 12) { toast('最多 12 张', true); break; }
    try {
      const file = await ensureUploadable(raw);
      const form = new FormData();
      form.append('file', file);
      const data = await api('/upload', { method: 'POST', body: form });
      if (data && data.url) { profilePhotos.push(data.url); renderProfilePhotos(); }
    } catch (err) {
      toast(err.message, true);
    }
  }
});

$('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = { photos: profilePhotos };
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
   我的资料（每个登录用户都能改自己的）
   ══════════════════════════════════════════════════════════
   和上面那个「个人信息」的区别只有一个字：那边改的是【站长】那一行，
   走 /api/admin/profile，只有站长调得通；这边改的是【自己】，
   走 /api/auth/me，任何登录用户都能用。

   站长两页都能进，但他没必要用这一页 —— 对他来说「站长资料」就是
   「我的资料」，是同一行数据。所以菜单里只给注册用户放这一条。 */

/** 「我的资料」里当前这几张个人照片的地址，保存时随表单一起提交 */
let accountPhotos = [];

async function loadAccount() {
  try {
    // 走 /api/me/profile 而不是 /api/auth/me：前者返回 school/company/jobTitle/
    // hobbies/photos 这些丰富字段（博客「关于我」就靠它们渲染），后者只有基础三项。
    const me = await request('/api/me/profile') || {};

    $('account-login').value = me.login || '';
    $('account-name').value = me.name || '';
    $('account-bio').value = me.bio || '';
    $('account-avatar').value = me.avatarUrl || '';
    $('account-school').value = me.school || '';
    $('account-company').value = me.company || '';
    $('account-job').value = me.jobTitle || '';
    $('account-hobbies').value = me.hobbies || '';
    accountPhotos = Array.isArray(me.photos) ? me.photos.slice() : [];
    $('account-old-pass').value = '';
    $('account-new-pass').value = '';
    updateAccountAvatarPreview();
    renderAccountPhotos();
  } catch (e) {
    toast(e.message, true);
  }
}

function renderAccountPhotos() {
  const box = $('account-photos');
  if (!box) return;
  const tiles = accountPhotos.map((u, i) =>
    '<div class="me-photos__cell"><img src="' + escapeHtml(u) + '" alt="">' +
    '<button type="button" class="me-photos__del" data-i="' + i + '" aria-label="删除">×</button></div>'
  ).join('');
  const add = accountPhotos.length < 12
    ? '<button type="button" class="me-photos__add" id="account-photos-add">＋ 添加</button>'
    : '';
  box.innerHTML = tiles + add;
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

// 个人照片：点「＋ 添加」选图上传，点某张右上角的 × 删除
$('account-photos').addEventListener('click', (e) => {
  const del = e.target.closest('.me-photos__del');
  if (del) { accountPhotos.splice(Number(del.dataset.i), 1); renderAccountPhotos(); return; }
  if (e.target.closest('#account-photos-add')) $('account-photos-input').click();
});

$('account-photos-input').addEventListener('change', async (e) => {
  const files = [].slice.call(e.target.files);
  e.target.value = '';
  if (!files.length) return;

  for (const raw of files) {
    if (accountPhotos.length >= 12) { toast('最多 12 张', true); break; }
    try {
      const file = await ensureUploadable(raw);
      const form = new FormData();
      form.append('file', file);
      const data = await contentApi('/upload', { method: 'POST', body: form });
      if (data && data.url) { accountPhotos.push(data.url); renderAccountPhotos(); }
    } catch (err) {
      toast(err.message, true);
    }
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
    // 资料和密码是两个接口：密码要单独校验原密码，混在一起的话
    // 「改简介」这种小事也得把密码带上。资料走 /api/me/profile（吃丰富字段）。
    const saved = await request('/api/me/profile', {
      method: 'PUT',
      body: JSON.stringify({
        name: $('account-name').value.trim(),
        bio: $('account-bio').value.trim(),
        avatarUrl: $('account-avatar').value.trim(),
        school: $('account-school').value.trim(),
        company: $('account-company').value.trim(),
        jobTitle: $('account-job').value.trim(),
        hobbies: $('account-hobbies').value.trim(),
        photos: accountPhotos,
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

  // 入口指名了要哪一页就开哪一页（博客的「关于我」就是这么进来的），
  // 没指名才按老规矩停在首页上 —— 那是最常改的一张
  const wanted = (leafIndex[activeLeaf] || {}).pageSlug;
  const asked = wanted ? builder.list.find((p) => p.slug === wanted) : null;
  const home = builder.list.find((p) => p.slug === 'home');
  const target = asked || (builder.page
    ? builder.list.find((p) => p.id === builder.page.id) || home || builder.list[0]
    : home || builder.list[0]);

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
    let file = input.files[0];
    if (!file) return;

    const block = selectedBlock();
    if (!block) return;

    toast('处理中…');
    try {
      file = await ensureUploadable(file);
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

// ── 应用类型 ──────────────────────────────────────────────
//
// 门户首页的应用按类型分组展示（从上往下），仿照菜单/标签做成站点可
// 管理的一张表：默认的「应用」类型装着博客和相册，站长再自建好友链接、
// 导航链接这些类型。应用的编辑弹窗里那个「类型」下拉也从这里取选项。

let appCatsCache = [];

/** 应用表单要显示分类下拉，先保证选项拉到了手；已拉过就不再重复请求 */
async function ensureAppCats() {
  if (!appCatsCache.length) {
    const data = await api('/app-categories');
    appCatsCache = data.items || [];
  }
  return appCatsCache;
}

async function loadAppCats() {
  const tbody = $('appcat-rows');
  tbody.innerHTML = skeletonRows(3);

  try {
    // 这个接口顺带返回每个分类下的应用数，和未分类的应用数
    const data = await api('/app-categories');
    appCatsCache = data.items || [];
    renderAppCatRows();
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function renderAppCatRows() {
  const tbody = $('appcat-rows');
  tbody.innerHTML = appCatsCache.length
    ? appCatsCache.map(appCatRowHtml).join('')
    : '<tr><td colspan="4" class="empty">还没有类型。先建一个，再在应用里选它。</td></tr>';
}

function appCatRowHtml(c, i) {
  return `
  <tr data-id="${c.id}">
    <td class="col-sort">
      <button class="sort-btn" data-act="up" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="sort-btn" data-act="down" title="下移" ${i === appCatsCache.length - 1 ? 'disabled' : ''}>↓</button>
    </td>
    <td class="cell-title" data-act="edit">${escapeHtml(c.title)}</td>
    <td><span class="badge badge--open">${c.appCount} 个</span></td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

function openAppCatModal(cat) {
  const isNew = !cat;
  const c = cat || { title: '' };
  const fields = [
    { key: 'title', label: '名称', value: c.title, placeholder: '应用 / 好友链接 / 导航链接…',
      hint: '门户上显示在这组应用上方的一行小标题。' },
  ];

  openModal(isNew ? '新建应用类型' : '编辑应用类型', fields, async () => {
    await api(isNew ? '/app-categories' : '/app-categories/' + c.id, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(readModal(fields)),
    });
    toast(isNew ? '已创建' : '已保存');
    appCatsCache = [];
    loadAppCats();
  });
}

$('new-appcat-btn').addEventListener('click', () => openAppCatModal(null));

$('appcat-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const index = appCatsCache.findIndex((c) => c.id === id);
  const cat = appCatsCache[index];
  const act = btn.dataset.act;

  if (act === 'edit') {
    openAppCatModal(cat);

  } else if (act === 'delete') {
    if (!confirm(`确定删除类型「${cat.title}」？归在这一组的应用不会删，门户上垫到最后。`)) return;
    try {
      await api('/app-categories/' + id, { method: 'DELETE' });
      toast('已删除');
      appCatsCache = [];
      loadAppCats();
      // 应用回到队尾，应用列表那一列也得跟着换字
      loadApps();
    } catch (err) { toast(err.message, true); }

  } else if (act === 'up' || act === 'down') {
    const to = act === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= appCatsCache.length) return;

    const order = appCatsCache.map((c) => c.id);
    const swap = order[index];
    order[index] = order[to];
    order[to] = swap;

    try {
      // reorder 返回的是不含 appCount 的 DTO 列表，重拉一次补全
      await api('/app-categories/order', { method: 'PUT', body: JSON.stringify(order) });
      loadAppCats();
    } catch (err) { toast(err.message, true); }
  }
});

async function loadApps() {
  const tbody = $('app-rows');
  tbody.innerHTML = skeletonRows(4);

  try {
    // 分类下拉的选项也从这里来；失败不拦着应用列表本身
    await ensureAppCats();
    appsCache = await api('/apps');
    tbody.innerHTML = appsCache.length
      ? appsCache.map(appRowHtml).join('')
      : '<tr><td colspan="9" class="empty">还没有应用。点右上角新建一个。</td></tr>';
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
  // 这里也会改 appsCache（新建/删除应用后重新拉取），树要跟着变
  renderNav();
}

/** 类型名；没归类的（删类型后残留）显示「未分类」，后台列表用它 */
function appCatName(categoryId) {
  if (categoryId == null) return '未分类';
  const hit = appCatsCache.find((c) => c.id === categoryId);
  return hit ? hit.title : '未分类';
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
    <td>${escapeHtml(appCatName(a.categoryId))}</td>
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

/** 新建/编辑图标本身：名字、模块、类型、图标、颜色、可见性。配置在另一个弹窗里改 */
async function openAppDialog(app) {
  const creating = !app;

  // 分类下拉的选项要现拉（这个弹窗可能从总览磁贴进，那时还没加载过分类）
  try { await ensureAppCats(); } catch (e) { /* 拉不到分类就只显示「未分类」 */ }

  const savedCfg = app ? window.ZModules.configWithDefaults(app) : {};

  /**
   * 按当前模块拼出整套字段。模块自己的配置项（外链的「网址」等）就插在
   * 「模块」下拉后面 —— 选了外链，网址栏当场出现，不必建完再去点「配置」。
   * carry 是切换模块时带过来的、用户已填的值，别让它们被重置。
   */
  function build(module, carry) {
    const cv = carry || {};
    const pick = (k, dflt) => (k in cv ? cv[k] : dflt);

    const f = [];
    if (creating) {
      f.push({ key: 'appKey', label: '标识（网址里的一段，不是网址本身）', value: pick('appKey', ''),
        placeholder: 'github', hint: '小写字母、数字、连字符，用来拼后台地址；建好之后不能改。' });
    }
    f.push({ key: 'title', label: '名称', value: pick('title', app ? app.title : ''), placeholder: '我的 GitHub' });
    f.push({ key: 'module', label: '模块', type: 'select', value: module,
      options: window.ZModules.options().map((o) => ({ value: o.value, label: o.label + ' — ' + o.summary })),
      hint: '决定点了图标去哪。选「网址」下面就能填地址。' });

    // 模块自己的配置字段（网址的 url / 新标签页 / 在博客链接展示）
    const type = window.ZModules.get(module);
    (type ? type.fields : []).forEach((mf) => {
      const stored = savedCfg[mf.key] !== undefined ? savedCfg[mf.key] : mf.def;
      f.push({
        key: mf.key, label: mf.label,
        type: mf.type === 'boolean' ? 'switch' : mf.type === 'number' ? 'number'
            : mf.type === 'textarea' ? 'textarea' : mf.type === 'select' ? 'select'
            : mf.type === 'url' ? 'url' : 'text',
        options: mf.options,
        value: (mf.key in cv) ? cv[mf.key]
             : (mf.type === 'boolean' ? String(stored !== false) : (stored != null ? stored : '')),
        placeholder: mf.type === 'url' ? 'https://…' : '',
        hint: mf.hint,
      });
    });

    f.push({ key: 'categoryId', label: '类型', type: 'select',
      value: pick('categoryId', app && app.categoryId != null ? String(app.categoryId)
        : (appCatsCache.length ? String(appCatsCache[0].id) : '')),
      options: appCatsCache.map((c) => ({ value: String(c.id), label: c.title })),
      hint: '门户首页按类型分组；类型在「站点 → 应用类型」里建。' });
    f.push({ key: 'icon', label: '图标', type: 'icons', value: pick('icon', app ? app.icon : ''),
      hint: '点一个图标就行。也可以填一个 emoji，或上传图片后填它的地址。' });
    f.push({ key: 'color', label: '底色', type: 'color', value: pick('color', app ? app.color : '2563eb'), half: true });
    f.push({ key: 'visibility', label: '谁可见', type: 'select', half: true,
      value: pick('visibility', app ? app.visibility : 'public'),
      options: [
        { value: 'public', label: '所有人' },
        { value: 'user', label: '登录后才显示' },
        { value: 'owner', label: '只有我看得到' },
      ] });
    f.push({ key: 'description', label: '说明', value: pick('description', app ? app.description : ''),
      hint: '鼠标停在图标上时显示' });
    f.push({ key: 'enabled', label: '在门户上显示', type: 'switch',
      value: pick('enabled', app ? String(app.enabled) : 'true') });
    return f;
  }

  // 跨模块切换时累积用户已填的值：切到没有该字段的模块（如从外链切到博客，
  // 博客没有网址栏）时，值仍留在这里，切回来还在，不会被抹掉。
  const values = {};
  let fields = build(app ? app.module : 'link', values);

  const submit = async () => {
    const body = readModal(fields);
    // 模块自己的字段拆出去拼成 config JSON，其余才是应用本身的列
    const type = window.ZModules.get(body.module);
    const config = {};
    (type ? type.fields : []).forEach((mf) => {
      if (mf.key in body) { config[mf.key] = body[mf.key]; delete body[mf.key]; }
    });
    body.config = JSON.stringify(config);
    // 下拉的值是字符串：空串表示未分类，要转成 null 才是后端认的「没有分类」
    body.categoryId = body.categoryId ? Number(body.categoryId) : null;

    if (creating) await api('/apps', { method: 'POST', body: JSON.stringify(body) });
    else await api('/apps/' + app.id, { method: 'PUT', body: JSON.stringify(body) });
    closeModal();
    toast(creating ? '应用已创建' : '已保存');
    loadApps();
  };

  function render() {
    openModal(creating ? '新建应用' : '编辑应用', fields, submit);
    // 切模块 → 带着已填的值重建（配置项跟着换一套）
    const sel = $('f-module');
    if (sel) sel.addEventListener('change', () => {
      Object.assign(values, readModal(fields));   // 记下当前已填的
      values.module = sel.value;
      fields = build(sel.value, values);
      render();
    });
  }
  render();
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
    delete merged.showInBlog; delete merged.placement;   // 已被 showOnWall 取代，别把旧字段写回去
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

/**
 * 待审数量的小红点。
 *
 * 同时出现在菜单树的「用户」叶子和总览磁贴上，所以按类批量更新 ——
 * 两处要是用同一个 id，getElementById 只会摸到先渲染的那一个，
 * 另一处永远不亮。
 */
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

// 「管理图标」那张表里也放一个新建按钮：站长正在排序时想加一个，
// 不该被逼着先退回首页
$('new-app-btn-table').addEventListener('click', () => openAppDialog(null));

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

// ══════════════════════════════════════════════════════════
//  门户外观
// ══════════════════════════════════════════════════════════
//
// 只有背景图和压暗强度两项。门户的默认背景是纯 CSS 的渐变加点阵 ——
// 不设图时一个字节的图片都不会下载，设了图那几层仍然叠在图上面，
// 所以换不换图观感是连续的，不会像换了个皮肤。

async function loadAppearance() {
  try {
    const data = await api('/portal-appearance');
    $('bg-image').value = data.bgImage || '';
    $('bg-dim').value = data.bgDim == null ? 55 : data.bgDim;
    updateBgPreview();
  } catch (e) {
    toast(e.message, true);
  }
}

/**
 * 预览。
 *
 * 用和门户同一套画法：图在下、一层按强度调透明度的底色压在上面。
 * 不这么做的话站长在后台看到的是原图、到前台又是压过的，得来回切着调。
 */
function updateBgPreview() {
  const url = $('bg-image').value.trim();
  const dim = Number($('bg-dim').value);
  const box = $('bg-preview');

  $('bg-dim-value').textContent = dim + '%';

  if (!url) {
    box.style.backgroundImage = '';
    box.style.setProperty('--bg-dim', '0');
    box.classList.add('bg-preview--empty');
    return;
  }

  box.classList.remove('bg-preview--empty');
  // url() 里的引号和反斜杠要转义，否则一个带引号的文件名就能把样式截断
  box.style.backgroundImage = 'url("' + url.replace(/["\\]/g, '\\$&') + '")';
  box.style.setProperty('--bg-dim', String(dim / 100));
}

$('bg-image').addEventListener('input', updateBgPreview);
$('bg-dim').addEventListener('input', updateBgPreview);

$('bg-upload-btn').addEventListener('click', () => $('bg-input').click());

$('bg-clear-btn').addEventListener('click', () => {
  $('bg-image').value = '';
  updateBgPreview();
  $('bg-status').textContent = '已清空，别忘了保存';
});

$('bg-input').addEventListener('change', async (e) => {
  let file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  const status = $('bg-status');
  status.textContent = '处理中…';
  try {
    file = await ensureUploadable(file);
    const form = new FormData();
    form.append('file', file);
    const data = await api('/upload', { method: 'POST', body: form });
    $('bg-image').value = data.url;
    updateBgPreview();
    status.textContent = '已上传，别忘了保存';
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
});

$('appearance-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    await api('/portal-appearance', {
      method: 'PUT',
      body: JSON.stringify({
        bgImage: $('bg-image').value.trim(),
        bgDim: Number($('bg-dim').value),
      }),
    });
    $('bg-status').textContent = '';
    toast('已保存');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ── 运行状态 ──────────────────────────────────────────────
//
// 数据来自 /api/admin/status，是「进程内此刻」的快照：主机、JVM、数据库、磁盘。
// 刻意不做历史曲线——要历史就得存时序数据，那是 Uptime Kuma 的活，这一页
// 只回答「现在怎么样」。同理它也报不了宕机：服务挂了这一页根本打不开。
//
// 进这一页开始轮询，离开就停：后台常年开着标签，没人看还每 5 秒打一次接口
// 是白费的。

const STATUS_POLL_MS = 5000;
let statusTimer = null;

/** 字节 → 人能读的单位。null/undefined 一律显示 —，不要显示 "0 B" 骗人 */
function fmtBytes(n) {
  if (n === null || n === undefined) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Number(n), i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i];
}

/** 秒 → "3 天 4 小时"。运行时长看的是量级，不需要精确到秒 */
function fmtDuration(sec) {
  if (sec === null || sec === undefined) return '—';
  const s = Number(sec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return d + ' 天 ' + h + ' 小时';
  if (h > 0) return h + ' 小时 ' + m + ' 分';
  return m + ' 分';
}

function fmtPercent(v) {
  return (v === null || v === undefined) ? '—' : Number(v).toFixed(1) + '%';
}

/** 超过阈值就变色：绿 → 黄 → 红。没有数据时不着色 */
function levelOf(percent, warn, bad) {
  if (percent === null || percent === undefined) return '';
  if (percent >= bad) return ' is-bad';
  if (percent >= warn) return ' is-warn';
  return ' is-ok';
}

function kpiHtml(label, value, sub, level) {
  return `<div class="status-kpi${level || ''}">
    <span class="status-kpi__label">${escapeHtml(label)}</span>
    <span class="status-kpi__value">${escapeHtml(value)}</span>
    <span class="status-kpi__sub">${escapeHtml(sub || '')}</span>
  </div>`;
}

function rowsHtml(pairs) {
  return pairs.map(([k, v]) =>
    `<div class="status-row"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`
  ).join('');
}

function barHtml(d) {
  const pct = d.usedPercent;
  const level = levelOf(pct, 75, 90);
  return `<div class="status-disk">
    <div class="status-disk__head">
      <span class="status-disk__label">${escapeHtml(d.label)}</span>
      <span class="status-disk__num">${fmtBytes(d.totalBytes - d.freeBytes)} / ${fmtBytes(d.totalBytes)}（${fmtPercent(pct)}）</span>
    </div>
    <div class="status-bar"><span class="status-bar__fill${level}" style="width:${Math.max(0, Math.min(100, pct || 0))}%"></span></div>
    <p class="status-disk__path">${escapeHtml(d.path)}　剩余 ${fmtBytes(d.freeBytes)}</p>
  </div>`;
}

function renderStatus(s) {
  const host = s.host || {}, jvm = s.jvm || {}, db = s.db || {}, disks = s.disk || [];

  // 内存用掉多少：接口给的是「还能用多少」，换算成百分比更好判断
  let memPct = null;
  if (host.memTotalBytes && host.memAvailableBytes !== null && host.memAvailableBytes !== undefined) {
    memPct = 100 * (host.memTotalBytes - host.memAvailableBytes) / host.memTotalBytes;
  }
  const rootDisk = disks.length ? disks[0] : null;

  $('status-kpis').innerHTML = [
    kpiHtml('CPU 占用', fmtPercent(host.cpuBusyPercent),
            host.cpus ? host.cpus + ' 核 · 负载 ' + (host.load1 === null || host.load1 === undefined ? '—' : host.load1) : '',
            levelOf(host.cpuBusyPercent, 70, 90)),
    kpiHtml('内存', fmtPercent(memPct),
            host.memTotalBytes ? fmtBytes(host.memTotalBytes - (host.memAvailableBytes || 0)) + ' / ' + fmtBytes(host.memTotalBytes) : '',
            levelOf(memPct, 80, 92)),
    kpiHtml('系统盘', rootDisk ? fmtPercent(rootDisk.usedPercent) : '—',
            rootDisk ? '剩余 ' + fmtBytes(rootDisk.freeBytes) : '',
            rootDisk ? levelOf(rootDisk.usedPercent, 75, 90) : ''),
    kpiHtml('数据库', db.up ? '正常' : '不可用',
            db.up ? '响应 ' + db.latencyMs + ' ms' : String(db.error || ''),
            db.up ? levelOf(db.latencyMs, 200, 1000) : ' is-bad'),
  ].join('');

  $('status-host').innerHTML = rowsHtml([
    ['系统', host.os || '—'],
    ['架构', host.arch || '—'],
    ['CPU 核数', host.cpus || '—'],
    ['1 分钟负载', host.load1 === null || host.load1 === undefined ? '—（非 Linux 拿不到）' : host.load1],
    ['内存', host.memTotalBytes ? fmtBytes(host.memTotalBytes - (host.memAvailableBytes || 0)) + ' / ' + fmtBytes(host.memTotalBytes) : '—'],
    ['Swap', host.swap && host.swap.totalBytes ? fmtBytes(host.swap.totalBytes - (host.swap.freeBytes || 0)) + ' / ' + fmtBytes(host.swap.totalBytes) : '未启用'],
    ['开机至今', fmtDuration(host.uptimeSeconds)],
  ]);

  $('status-app').innerHTML = rowsHtml([
    ['版本', jvm.appVersion || '—'],
    ['Java', jvm.javaVersion || '—'],
    ['已运行', fmtDuration(jvm.uptimeSeconds)],
    ['启动于', jvm.startedAt ? new Date(jvm.startedAt).toLocaleString('zh-CN') : '—'],
    ['堆内存', fmtBytes(jvm.heapUsedBytes) + (jvm.heapMaxBytes ? ' / ' + fmtBytes(jvm.heapMaxBytes) : ' / 未限制')],
    ['堆外内存', fmtBytes(jvm.nonHeapUsedBytes)],
    ['线程', (jvm.threads || '—') + '（峰值 ' + (jvm.threadsPeak || '—') + '）'],
  ]);

  const counts = db.counts || {};
  $('status-db').innerHTML = rowsHtml([
    ['连接', db.up ? '正常' : '不可用'],
    ['响应时间', db.up ? db.latencyMs + ' ms' : '—'],
    ['版本', db.product || '—'],
    ['文章', counts.posts === null || counts.posts === undefined ? '—' : counts.posts],
    ['用户', counts.users === null || counts.users === undefined ? '—' : counts.users],
    ['照片', counts.photos === null || counts.photos === undefined ? '—' : counts.photos],
    ['评论', counts.comments === null || counts.comments === undefined ? '—' : counts.comments],
  ]);

  $('status-disk').innerHTML = disks.length ? disks.map(barHtml).join('')
    : '<p class="section-hint">拿不到磁盘信息。</p>';
}

async function refreshStatus() {
  const err = $('status-error');
  try {
    const s = await api('/status');
    err.hidden = true;
    renderStatus(s);
  } catch (e) {
    // 接口挂了也别把上一屏清空：留着旧数据 + 一行提示，比一片空白有用
    err.hidden = false;
    err.textContent = '取运行状态失败：' + (e && e.message ? e.message : e);
  }
}

function loadStatus() {
  refreshStatus();
  stopStatusPolling();
  statusTimer = setInterval(() => {
    // 切到别的视图就停：后台标签常年开着，没人看还打接口是白费
    if ($('status-view').hidden) { stopStatusPolling(); return; }
    refreshStatus();
  }, STATUS_POLL_MS);
}

function stopStatusPolling() {
  if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
}

$('status-refresh').addEventListener('click', refreshStatus);
