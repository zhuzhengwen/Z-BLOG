/**
 * 门户首页 —— GitHub 个人主页版式。
 *
 * 页面分三块，各自一个渲染函数，互不知道对方存在：
 *   左栏  renderProfile      我是谁（来自后台「个人信息」）
 *   右栏  renderApps         我有哪些应用（来自 apps 表）
 *   下方  renderContributions + renderRecent   我做了什么
 *
 * 顶栏头像那个下拉是唯一的账号入口：未登录时里面是「登录 / 注册」，
 * 登录后是「后台管理 / 退出登录」。后台没有自己的登录页 —— 它信任
 * 这里建立的会话，没登录就被打回门户（见 admin.js#api 的 401 分支）。
 *
 * 图标点了去哪、某个模块能配什么，这里一概不知道 —— 全问 js/modules.js。
 * 加一个新模块类型不需要动这个文件。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    apps: [],
    categories: [],   // 应用分类，门户卡片区按它分组展示
    me: null,        // 未登录时是 null
    profile: null,
    auth: null,       // 站点级的登录/注册设置，来自 /api/site/config 的 auth 段
    appearance: null, // 背景图等外观设置，同上
    beian: null,        // 页脚的备案号，来自 /api/site/config 的 beian 段
    menus: [],          // 博客栏目，侧栏那排胶囊用
    stats: null,        // 文章/照片/标签的条数，侧栏、页签、卡片都要
    space: '',          // 当前这一屏是谁的空间（登录名）；空 = 全站
    contrib: null,      // 当前这一屏的贡献数据
    contribYear: null,  // 看的是哪一年；null = 默认的「最近一年」滚动窗口
    /** 弹窗当前在哪一屏：login / register */
    meView: 'login',
  };

  // ── 基础工具 ────────────────────────────────────────────

  function toast(msg, isError) {
    const el = $('toast');
    el.textContent = msg;
    el.style.background = isError ? 'var(--pink)' : '';
    el.classList.add('toast--show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('toast--show'), 2600);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readCookie(name) {
    const hit = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
  }

  /**
   * 带 CSRF 的请求。
   *
   * 后端用的是 CookieCsrfTokenRepository.withHttpOnlyFalse，令牌放在
   * XSRF-TOKEN cookie 里，写操作必须回传到 X-XSRF-TOKEN 头。
   * 少了这一步所有 POST 都会 403，而且报错信息里看不出原因。
   */
  async function request(url, options) {
    const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (opts.method && opts.method !== 'GET') {
      const token = readCookie('XSRF-TOKEN');
      if (token) opts.headers['X-XSRF-TOKEN'] = token;
    }

    const res = await fetch(url, opts);
    let body = null;
    try { body = await res.json(); } catch (e) { /* 204 或非 JSON，正常 */ }

    if (!res.ok) {
      const err = new Error((body && body.message) || '请求失败（' + res.status + '）');
      err.status = res.status;
      throw err;
    }
    return body;
  }

  function json(payload) {
    return {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    };
  }

  /** 顶栏和菜单里那几个 icons.js 没有的图标，就地内联 */
  const SVG = {
    search: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M10.68 11.74a6 6 0 0 1-7.922-8.982 6 6 0 0 1 8.982 7.922l3.04 3.04a.749.749 0 1 1-1.06 1.06zM11.5 7a4.5 4.5 0 1 0-9 0 4.5 4.5 0 0 0 9 0"/></svg>',
    sun: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/></svg>',
    moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
    signOut: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4.5h3.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 8.5 6.5 12 10 15.5M6.5 12H16"/></svg>',
    signIn: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4.5H5.5A1.5 1.5 0 0 0 4 6v12a1.5 1.5 0 0 0 1.5 1.5H9"/><path d="m14 8.5 3.5 3.5-3.5 3.5M17.5 12H8"/></svg>',
    location: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  };

  function icon(name, size) {
    return window.ZIcons.render(name, size || 16);
  }

  // ── 顶栏：头像下拉 ──────────────────────────────────────

  function renderUser() {
    const face = $('userFace');
    const me = state.me;

    if (me && me.avatarUrl) {
      face.innerHTML = '<img src="' + escapeHtml(me.avatarUrl) + '" alt="">';
    } else if (me) {
      // 没头像就用昵称首字母，别留一个空的灰圈
      face.textContent = (me.name || me.login || '?').trim().charAt(0).toUpperCase();
    } else {
      face.innerHTML = icon('user', 18);
    }

    // 登录后把用户名放在头像右边，未登录不占位
    const nameEl = $('userName');
    nameEl.hidden = !me;
    nameEl.textContent = me ? (me.name || me.login) : '';

    const owner = !!(me && me.owner);
    $('adminEntry').hidden = !owner;
    $('manageApps').hidden = !owner;

    // 「编辑个人资料」出现在【看自己的主页】时，不分站长和注册用户 ——
    // 每个人都能改自己的头像和昵称。两者去的页面不同：站长那一页改的是
    // 站长资料（前台到处在读），注册用户那一页改的是自己的账号。
    const mine = !!(me && state.space && me.login === state.space);
    const editBtn = $('editProfileBtn');
    editBtn.hidden = !mine;
    editBtn.href = owner ? '/admin#profile' : '/admin#account';

    renderUserMenu();
  }

  /**
   * 下拉里放什么，只看两件事：登没登录、是不是站长。
   *
   * 「后台管理」只给站长 —— 普通用户点进去一律 403，与其给一个注定
   * 失败的入口，不如不给。
   */
  function renderUserMenu() {
    const menu = $('userMenu');
    const me = state.me;

    if (!me) {
      const allowRegister = authConfig().allowRegister !== false;
      menu.innerHTML =
        '<div class="gh-menu__head">还没有登录<b>登录后可管理自己的内容</b></div>' +
        '<div class="gh-menu__sep"></div>' +
        menuItem('button', 'login', SVG.signIn, '登录') +
        (allowRegister ? menuItem('button', 'register', icon('plus'), '注册账号') : '');
      return;
    }

    // 后台对两种人开放，但里面看到的东西不一样：站长管全站，
    // 注册用户只有「我的文章 / 我的相册」。所以入口的名字也不同 ——
    // 对一个只能管自己内容的人说「后台管理」是在许诺他没有的权限。
    // 用户名已经显示在头像右边，这里不再重复「已登录为 xxx」
    menu.innerHTML =
      (me.owner
        ? menuItem('link', '/admin', icon('settings'), '后台管理') +
          menuItem('link', '/admin#profile', icon('user'), '编辑个人资料')
        : menuItem('link', '/admin', icon('pen'), '写文章 / 管理内容') +
          menuItem('link', '/admin#account', icon('user'), '编辑个人资料')) +
      '<div class="gh-menu__sep"></div>' +
      menuItem('button', 'logout', SVG.signOut, '退出登录');
  }

  /** kind='link' 时 target 是地址，='button' 时是 data-action */
  function menuItem(kind, target, iconHtml, label) {
    const body = iconHtml + '<span>' + escapeHtml(label) + '</span>';
    return kind === 'link'
      ? '<a class="gh-menu__item" role="menuitem" href="' + escapeHtml(target) + '">' + body + '</a>'
      : '<button class="gh-menu__item" role="menuitem" type="button" data-action="' +
        escapeHtml(target) + '">' + body + '</button>';
  }

  function toggleMenu(open) {
    const menu = $('userMenu');
    const next = open === undefined ? menu.hidden : open;
    menu.hidden = !next;
    $('userBtn').setAttribute('aria-expanded', String(next));
  }

  // ── 左栏：个人资料 ──────────────────────────────────────

  function renderProfile() {
    const p = state.profile || {};
    const name = p.name || p.login || 'Z-BLOG';

    $('profileAvatar').innerHTML = p.avatarUrl
      ? '<img src="' + escapeHtml(p.avatarUrl) + '" alt="' + escapeHtml(name) + '">'
      : icon('user', 96);

    $('profileName').textContent = name;
    $('profileLogin').textContent = p.login || '';

    // 顶栏品牌名跟着站长资料走
    const brand = $('brandName');
    if (brand) brand.textContent = name;

    const bio = $('profileBio');
    bio.textContent = p.bio || '';
    bio.hidden = !p.bio;

    renderProfileStats(p);
    renderProfileMeta(p);
    renderHobbies(p);
    renderPhotos(p);

    $('footerTitle').textContent = name;
    document.title = name;
  }

  /**
   * 关注者那一行。
   *
   * 对应 GitHub 的 followers / following：数字重、单位轻。为零的项直接不显示 ——
   * 一个大写的「0 关注者」比不写更难看。
   */
  function renderProfileStats(p) {
    const stats = [];
    const counts = state.stats || {};

    if (p.followers) {
      stats.push('<span>' + icon('users', 16) + '<b>' + p.followers + '</b> 关注者</span>');
    }
    if (counts.posts) {
      stats.push('<span>' + icon('note', 16) + '<b>' + counts.posts + '</b> 篇文章</span>');
    }
    if (counts.labels) {
      stats.push('<span>' + icon('bookmark', 16) + '<b>' + counts.labels + '</b> 个标签</span>');
    }

    $('profileStats').innerHTML = stats.join('');
  }

  /** 所在地、学校、工作、网站、加入时间、当地时间 —— GitHub 侧栏那几行 */
  function renderProfileMeta(p) {
    const meta = [];

    if (p.location) {
      meta.push(metaRow(SVG.location, escapeHtml(p.location)));
    }
    if (p.school) {
      meta.push(metaRow(icon('book', 16), escapeHtml(p.school)));
    }
    // 公司和职位合一行「公司 · 职位」—— 和博客「关于我」页的拼法一致
    const job = [p.company, p.jobTitle].filter(Boolean).map(escapeHtml).join(' · ');
    if (job) {
      meta.push(metaRow(icon('box', 16), job));
    }
    if (p.blog) {
      const href = /^https?:\/\//.test(p.blog) ? p.blog : 'https://' + p.blog;
      meta.push(metaRow(icon('link', 16), '<a href="' + escapeHtml(href) +
        '" target="_blank" rel="noopener noreferrer">' + escapeHtml(p.blog) + '</a>'));
    }
    if (p.htmlUrl) {
      meta.push(metaRow(icon('globe', 16), '<a href="' + escapeHtml(p.htmlUrl) +
        '" target="_blank" rel="noopener noreferrer">' + escapeHtml(p.htmlUrl) + '</a>'));
    }
    if (p.createdAt) {
      const d = new Date(p.createdAt);
      if (!isNaN(d)) {
        meta.push(metaRow(icon('calendar', 16),
          d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月加入'));
      }
    }

    // 当地时间。GitHub 也显示它 —— 一个人在哪个时区，比他填的城市名
    // 更能说明「现在给他发消息合不合适」。用访客自己的时钟，不请求任何东西。
    meta.push('<li>' + icon('clock', 16) + '<span id="localTime"></span></li>');

    $('profileMeta').innerHTML = meta.join('');
    tickClock();
  }

  function metaRow(iconHtml, inner) {
    return '<li>' + iconHtml + '<span>' + inner + '</span></li>';
  }

  /**
   * 爱好标签。逗号分隔的字符串拆成 chips —— 和博客「关于我」页
   * （render.js）同一条解析规则：中英文逗号都认。没填时整块不出现。
   */
  function renderHobbies(p) {
    const box = $('profileHobbies');
    if (!box) return;

    const list = (p.hobbies || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    box.innerHTML = list.map((h) =>
      '<span class="pv2-hobbies__tag">' + escapeHtml(h) + '</span>').join('');
    box.hidden = !list.length;
  }

  /**
   * 个人照片。App/后台「个人信息」里传的那批（最多 12 张），
   * 铺成三列小方格，点开看原图 —— 首页没有灯箱，交给浏览器新标签页。
   * 与「关于我」页的照片墙同一份数据，没传就整块不出现。
   */
  function renderPhotos(p) {
    const box = $('profilePhotos');
    if (!box) return;

    const photos = Array.isArray(p.photos) ? p.photos : [];
    box.innerHTML = photos.map((u) =>
      '<a class="pv2-photos__item" href="' + escapeHtml(u) + '" target="_blank" rel="noopener noreferrer">' +
      '<img src="' + escapeHtml(u) + '" loading="lazy" alt="个人照片"></a>').join('');
    box.hidden = !photos.length;
  }

  function tickClock() {
    const el = $('localTime');
    if (!el) return;

    const now = new Date();
    const p = (n) => String(n).padStart(2, '0');

    // 时区偏移的符号是反的：getTimezoneOffset 返回的是「本地比 UTC 少多少分钟」。
    // 写成 +08:00 而不是 +8 —— 印度那种 +05:30 的半小时时区，只写小时是错的
    const mins = -now.getTimezoneOffset();
    const sign = mins < 0 ? '-' : '+';
    const abs = Math.abs(mins);

    el.textContent = p(now.getHours()) + ':' + p(now.getMinutes()) +
      '（UTC ' + sign + p(Math.floor(abs / 60)) + ':' + p(abs % 60) + '）';

    clearTimeout(tickClock._t);
    tickClock._t = setTimeout(tickClock, 30000);
  }

  /**
   * 这个应用里有多少东西。
   *
   * 页签和卡片上那个数字，对应 GitHub 页签上的「Repositories 4」。
   *
   * 【只有博客】给数字。相册故意不给：它显示的是「文章正文里的图 +
   * 后台上传的图」，而后端能便宜数出来的只有上传的那一批 ——
   * 标着「1 张」点进去看到 9 张，比不标更糟。要标就得把所有文章正文
   * 拉下来数一遍图片，那是一次几百 KB 的请求，为一个角标不值得。
   */
  function countOf(app) {
    const counts = state.stats || {};
    return app.module === 'blog' ? (counts.posts || 0) : 0;
  }

  /**
   * 给博客/相册的链接带上 ?u=空间主人。
   *
   * 门户当前显示谁的空间（登录后就是你自己），点进去的应用就该显示谁的内容 ——
   * 不带这个参数的话，注册用户点「博客」看到的是全站文章，也就是站长的那些。
   * 自定义页面和外链不带：页面是站点级的，外链更不该被塞参数。
   */
  function withSpace(href, app) {
    if (!href || !state.space) return href;
    if (app.module !== 'blog' && app.module !== 'photos') return href;

    const sep = href.indexOf('?') >= 0 ? '&' : '?';
    return href + sep + 'u=' + encodeURIComponent(state.space);
  }

  /** 页签只放单色图标，图片和 emoji 在 16px 上糊成一团，退回模块默认图标 */
  function iconName(app, type) {
    const raw = app.icon || (type ? type.icon : 'grid');
    return window.ZIcons.has(raw) ? raw : (type ? type.icon : 'grid');
  }

  // ── 顶栏应用导航 ────────────────────────────────────────

  /**
   * 顶栏那排应用 pill（#portalNav），放不放由 modules.js 的 inTabs 说了算。
   * 目前所有模块都是 inTabs: false —— 应用卡片区已给了每个应用入口，
   * 导航这排整体留空；将来想让哪类应用上榜，去 modules.js 把它的
   * inTabs 翻成 true 就行。
   */
  function renderNav() {
    const top = $('portalNav');
    if (!top) return;

    const navApps = state.apps.filter((app) => {
      const type = window.ZModules.get(app.module);
      return !!(type && type.inTabs);
    });

    if (!navApps.length) {
      top.innerHTML = '';
      return;
    }

    top.innerHTML = navApps.map((app) => {
      const type = window.ZModules.get(app.module);
      const conf = window.ZModules.configWithDefaults(app);
      const href = window.ZModules.entryOf(app);
      const newTab = app.module === 'link' && conf.newTab !== false;
      const target = newTab ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a class="pv2-nav__item" href="' + escapeHtml(href || '#') + '"' + target + '>' +
        icon(iconName(app, type), 16) + '<span>' + escapeHtml(app.title) + '</span>' +
      '</a>';
    }).join('');
  }

  // ── 左栏：站点信息卡 ────────────────────────────────────

  /**
   * 站点信息：运行时间 + 文章/标签/应用数 + 建站日期。
   *
   * 「建站」取站长资料的 createdAt（这个号建立的那天就是站开起来的那天）；
   * 拿不到就退回 '2026-03-26'，和博客页脚那段运行时间用的是同一个兜底。
   * 运行时间每秒跳一次，交给 startRuntime。
   */
  function renderSiteInfo() {
    const list = $('siteInfoList');
    if (!list) return;

    const counts = state.stats || {};
    const rows = [];

    if (counts.posts) rows.push(infoRow(icon('note', 16), '文章', counts.posts + ' 篇'));
    if (counts.labels) rows.push(infoRow(icon('bookmark', 16), '标签', counts.labels + ' 个'));
    rows.push(infoRow(icon('grid', 16), '应用', state.apps.length + ' 个'));

    const d = siteStart();
    if (d) {
      rows.push(infoRow(icon('calendar', 16), '建站',
        d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'));
    }

    list.innerHTML = rows.join('');
    startRuntime();
  }

  function infoRow(iconHtml, label, val) {
    return '<li class="pv2-info__row">' + iconHtml +
      '<span class="pv2-info__k">' + escapeHtml(label) + '</span>' +
      '<span class="pv2-info__v">' + escapeHtml(val) + '</span></li>';
  }

  /** 建站时间：站长注册日；无则退回和博客一致的 '2026-03-26'。无效返回 null */
  function siteStart() {
    const raw = (state.profile && state.profile.createdAt) || '2026-03-26';
    const d = new Date(raw);
    return isNaN(d) ? null : d;
  }

  /** 运行时间，每秒一跳。写在 #siteRuntime 上 */
  function startRuntime() {
    const el = $('siteRuntime');
    if (!el) return;

    const start = siteStart();
    if (!start) { el.textContent = ''; return; }

    const tick = () => {
      const s = Math.max(0, Math.floor((Date.now() - start.getTime()) / 1000));
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      el.textContent = d + ' 天 ' + h + ' 时 ' + m + ' 分 ' + sec + ' 秒';
      startRuntime._t = setTimeout(tick, 1000);
    };

    clearTimeout(startRuntime._t);
    tick();
  }

  // ── 右栏：应用卡片 ──────────────────────────────────────

  /**
   * 应用按类型分组、从上往下排。
   *
   * 类型的顺序由后台「站点 → 应用类型」定；组内仍按应用自己的排序。
   * 默认的「应用」类型装着博客和相册，排最前；没归类的应用垫在最后
   * （不带标题）—— 删类型后应用回到队尾，不至于凭空消失。
   * 空的类型整组不出现，和收藏链接墙「有才显示」同一个取舍。
   */
  function renderApps() {
    const grid = $('appGrid');
    const empty = $('portalEmpty');

    // 勾了「只在博客链接展示」的网址不在图标网格里露面（它们摆在下面那块墙里）
    const gridApps = state.apps.filter((app) => window.ZModules.onGrid(app));

    if (!gridApps.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      $('appCount').textContent = '';
      return;
    }

    empty.hidden = true;

    const groups = [];
    const byId = {};
    state.categories.forEach((c) => {
      const g = { title: c.title, apps: [] };
      byId[c.id] = g;
      groups.push(g);
    });
    const rest = { title: '', apps: [] };
    gridApps.forEach((app) => {
      const g = byId[app.categoryId];
      if (g) g.apps.push(app); else rest.apps.push(app);
    });
    if (rest.apps.length) groups.push(rest);

    grid.innerHTML = groups
      .filter((g) => g.apps.length)
      .map((g) => g.title
        ? '<section class="repo-group">' +
            '<h3 class="repo-group__title">' + escapeHtml(g.title) + '</h3>' +
            '<div class="repo-grid">' + g.apps.map(cardHtml).join('') + '</div>' +
          '</section>'
        : '<div class="repo-grid">' + g.apps.map(cardHtml).join('') + '</div>')
      .join('');

    $('appCount').textContent = gridApps.length + ' 个';
  }

  /**
   * 图标按三档解析，顺序不能反：
   *   以 / 或 http 开头   → 当图片地址
   *   命中 icons.js 的名字 → 渲染那个单色 SVG（默认与推荐）
   *   其它                → 原样输出，也就是 emoji（V8 之前的老数据）
   */
  function iconHtml(app, type) {
    const raw = app.icon || (type ? type.icon : '');

    if (/^(https?:)?\/\//.test(raw) || raw.charAt(0) === '/') {
      return '<span class="repo-card__icon"><img src="' + escapeHtml(raw) + '" alt=""></span>';
    }
    if (!raw || window.ZIcons.has(raw)) {
      return '<span class="repo-card__icon">' + icon(raw || (type && type.icon), 16) + '</span>';
    }
    return '<span class="repo-card__icon repo-card__icon--emoji">' + escapeHtml(raw) + '</span>';
  }

  function cardHtml(app) {
    const href = withSpace(window.ZModules.entryOf(app), app);
    const type = window.ZModules.get(app.module);
    const conf = window.ZModules.configWithDefaults(app);
    const color = '#' + escapeHtml(app.color || '64748b');

    // 外链在新标签页开，站内的就地跳 —— 站外网站接管整个标签页会让人回不来
    const newTab = app.module === 'link' && conf.newTab !== false;
    const target = newTab ? ' target="_blank" rel="noopener noreferrer"' : '';

    // GitHub 每张卡片右上角都有一个可见性胶囊，公开的写「Public」——
    // 三张卡片全都标着「公开」看着啰嗦，但缺了它右上角就是空的，
    // 而这一排胶囊正是那个版式的骨架
    const visibility = { user: '登录可见', owner: '仅站长' }[app.visibility] || '公开';

    const n = countOf(app);
    const unit = app.module === 'photos' ? '张' : '篇';

    const body =
      '<div class="repo-card__top">' +
        iconHtml(app, type) +
        '<span class="repo-card__name">' + escapeHtml(app.title) + '</span>' +
        '<span class="repo-card__badge">' + visibility + '</span>' +
      '</div>' +
      '<p class="repo-card__desc">' +
        escapeHtml(app.description || (type ? type.summary : '')) +
      '</p>' +
      '<div class="repo-card__foot">' +
        '<span class="repo-card__dot">' + escapeHtml(type ? type.label : app.module) + '</span>' +
        (n ? '<span class="repo-card__stat">' + icon('chart', 12) + n + ' ' + unit + '</span>' : '') +
      '</div>';

    // 能跳转的用 <a>（可以中键新开、可以复制地址），不能跳的用 <div>
    return href
      ? '<a class="repo-card" style="--app-color:' + color + '" href="' + escapeHtml(href) + '"' +
        target + '>' + body + '</a>'
      : '<div class="repo-card" style="--app-color:' + color + '">' + body + '</div>';
  }

  // ── 热力贡献图 ──────────────────────────────────────────

  // 只标三行，和 GitHub 一样 —— 七行全标的话字比格子还密
  const WEEKDAYS = ['', '周一', '', '周三', '', '周五', ''];
  const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月',
                  '7月', '8月', '9月', '10月', '11月', '12月'];

  /** year 传空 = 默认视图（截至今天的最近 53 周） */
  async function loadContributions(year) {
    try {
      const u = state.space ? '&u=' + encodeURIComponent(state.space) : '';
      const url = year
        ? '/api/site/contributions?from=' + year + '-01-01&to=' + year + '-12-31' + u
        : '/api/site/contributions?' + u.slice(1);
      state.contrib = await request(url);
      state.contribYear = year || null;
    } catch (e) {
      state.contrib = null;
    }
    renderContributions();
    // 侧栏那行统计里有「N 次贡献」，数据回来了要跟着更新
    renderProfile();
  }

  /**
   * 整张图是【一个】网格，不是三个拼起来的。
   *
   * 之前月份行、星期列、格子区各是一个网格，靠「都用 11px + 3px 间距」
   * 对齐 —— 只要有一处的字号或间距变了，三层就会各错开一点点。
   * 现在共用一套轨道，每个元素自己写死落在第几行第几列，对不齐是不可能的：
   *
   *     列 1        = 星期标签
   *     列 2..N+1   = 第 1..N 周
   *     行 1        = 月份标签（横跨它自己那几周，字才有地方写）
   *     行 2..8     = 周日..周六
   */
  function renderContributions() {
    const graph = $('contribGraph');
    const data = state.contrib;

    if (!data) {
      graph.innerHTML = '<p class="activity__empty">贡献数据暂时读不到</p>';
      $('contribYears').innerHTML = '';
      return;
    }

    const counts = {};
    let max = 0;
    (data.days || []).forEach((d) => {
      counts[d.date] = d;
      if (d.count > max) max = d.count;
    });

    // 起点回退到所在周的周日、终点推到所在周的周六，这样首尾两列都是整周
    const start = parseYmd(data.from);
    start.setDate(start.getDate() - start.getDay());
    const end = parseYmd(data.to);
    end.setDate(end.getDate() + (6 - end.getDay()));

    const today = parseYmd(data.today);
    const windowStart = parseYmd(data.from);
    const windowEnd = parseYmd(data.to);

    // 整周的总列数：start 落在周日、end 落在周六，中间跨的就是整周。
    const DAY_MS = 86400000;
    const weeks = Math.round(((end - start) / DAY_MS + 1) / 7);

    const cells = [];
    const monthStart = [];   // [{ month, label, col }]，col 是 0 基的周列

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      // 窗口之外（补整周补出来的）和还没到的日子都不画格子。
      // 不画而不是画一个透明格：显式定位的网格不需要占位元素，
      // 少掉的那一百多个 span 也就不必存在了。
      if (d < windowStart || d > windowEnd || d > today) continue;

      // 列和星期都由「距首个周日的天数」纯算术算出，而不是逐日累加计数。
      // 累加法一旦碰上跳日/重复日（时区或夏令时边界）就会和 getDay() 错位，
      // 个别格子被算到相邻列、甚至挤进最左那条星期标签列 —— 就是「最下面几排
      // 小格子从左边吐出来」。offset 法的列号恒为 col+2 ≥ 2，标签列永远只留给
      // 星期标签，结构上不可能再吐出来。
      const offset = Math.round((d - start) / DAY_MS);
      const col = Math.floor(offset / 7);   // 0 基周列
      const weekday = offset % 7;           // 0=周日 … 6=周六

      const key = ymd(d);
      const hit = counts[key];
      const n = hit ? hit.count : 0;

      cells.push('<span class="contrib__cell" style="grid-column:' + (col + 2) +
        ';grid-row:' + (weekday + 2) + '" data-level="' + level(n, max) +
        '" data-date="' + key + '" data-count="' + n + '"></span>');

      // 每月第一个【画出来的】日子给这个月开一个标签
      if (!monthStart.length || monthStart[monthStart.length - 1].month !== d.getMonth()) {
        monthStart.push({ month: d.getMonth(), label: MONTHS[d.getMonth()], col: col });
      }
    }

    // 标签横跨自己那几周，到下个月为止。头一个月如果只剩一两周就不标了 ——
    // 半个月的宽度写不下「12月」，只会和后面那个挤在一起
    const months = monthStart.map((m, i) => {
      const next = monthStart[i + 1];
      const span = (next ? next.col : weeks) - m.col;
      if (span < 3) return '';
      return '<span class="contrib__month" style="grid-column:' + (m.col + 2) +
        '/span ' + span + '">' + m.label + '</span>';
    });

    // setProperty 传数字在个别浏览器会被当成非法值忽略，--weeks 便退回 CSS 里
    // 写死的兜底 53，一到 54 周的年份就会少一列、末尾的格子被挤出去。传字符串稳妥。
    graph.style.setProperty('--weeks', String(weeks));
    graph.innerHTML =
      months.join('') +
      WEEKDAYS.map((w, i) => (w
        ? '<span class="contrib__wd" style="grid-row:' + (i + 2) + '">' + w + '</span>'
        : '')).join('') +
      cells.join('');

    const year = state.contribYear;
    $('contribTitle').textContent = data.total + ' 次贡献' +
      (year ? '（' + year + ' 年）' : '（最近一年）');

    // 「最近一年」和各个年份并排，当前那个高亮 —— 和 GitHub 的年份栏一样
    $('contribYears').innerHTML =
      '<button class="contrib__year' + (year ? '' : ' contrib__year--active') +
      '" type="button" data-year="">最近一年</button>' +
      (data.years || []).map((y) =>
        '<button class="contrib__year' + (y === year ? ' contrib__year--active' : '') +
        '" type="button" data-year="' + y + '">' + y + '</button>').join('');
  }

  /** 'YYYY-MM-DD' → 本地时区的当天零点。直接 new Date(str) 会按 UTC 解析，差一天 */
  function parseYmd(s) {
    const parts = String(s || '').split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  /** 0 是空格子；有内容的按当年最大值分四档，这样冷清的年份也看得出起伏 */
  function level(count, max) {
    if (!count) return 0;
    return Math.min(4, Math.ceil((count / Math.max(1, max)) * 4));
  }

  function ymd(d) {
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function bindContribTips() {
    const graph = $('contribGraph');
    const tip = $('contribTip');

    graph.addEventListener('mousemove', (e) => {
      const cell = e.target.closest('.contrib__cell[data-date]');
      if (!cell) { tip.hidden = true; return; }

      const n = Number(cell.dataset.count);
      const [y, m, d] = cell.dataset.date.split('-');
      tip.textContent = (n ? n + ' 次贡献' : '没有贡献') +
        ' · ' + y + ' 年 ' + Number(m) + ' 月 ' + Number(d) + ' 日';

      tip.hidden = false;
      // 贴在格子上方居中；夹在视口里，最左最右那一列不会被截掉
      const box = cell.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half + 6,
        Math.min(window.innerWidth - half - 6, box.left + box.width / 2)) - half + 'px';
      tip.style.top = (box.top - tip.offsetHeight - 8) + 'px';
    });

    graph.addEventListener('mouseleave', () => { tip.hidden = true; });

    $('contribYears').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-year]');
      if (btn) loadContributions(btn.dataset.year ? Number(btn.dataset.year) : null);
    });
  }

  // ── 最近发布 ────────────────────────────────────────────

  /** u 是空间的主人；不传就是全站（见 BlogService#inSpace） */
  async function renderRecent() {
    const list = $('recentList');
    const login = (state.profile && state.profile.login) || '';

    let posts = [];
    try {
      const data = await request('/api/posts?perPage=6&page=1' +
        (login ? '&u=' + encodeURIComponent(login) : ''));
      posts = (data && data.items) || [];
    } catch (e) {
      posts = [];
    }

    if (!posts.length) {
      list.innerHTML = '<li class="activity__empty">还没有发布过文章</li>';
      return;
    }

    list.innerHTML = posts.map((p) =>
      '<li class="activity__item">' +
        '<a class="activity__link" href="blog.html#/post/' + encodeURIComponent(p.number) + '">' +
          '<span class="activity__icon">' + icon('note', 16) + '</span>' +
          '<span class="activity__title">' + escapeHtml(p.title) + '</span>' +
          '<span class="activity__date">' + escapeHtml(shortDate(p.createdAt)) + '</span>' +
        '</a>' +
      '</li>').join('');
  }

  function shortDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }

  // ── 收藏链接 ────────────────────────────────────────────

  /**
   * 收藏链接墙 = 显示位置选了「收藏链接墙」的那些网址应用（见 modules.js）。
   *
   * 不是「打了 link 标签的文章」了 —— 链接现在就是应用管理里的一条条记录，
   * 一眼看得出从哪来、怎么加。挑条目（blogLinks）和画卡片（linkCardsHtml）
   * 都在 modules.js 里，博客的收藏链接页读的是同两个函数，两处不会长歪。
   * 没有链接时整块（标题 + 网格）都不出现。
   */
  function renderLinks() {
    const head = $('linksHead');
    const grid = $('portalLinks');

    const items = window.ZModules.blogLinks(state.apps);

    if (!items.length) {
      head.hidden = true;
      grid.hidden = true;
      grid.innerHTML = '';
      return;
    }

    head.hidden = false;
    grid.hidden = false;
    $('linksCount').textContent = items.length + ' 个';
    grid.innerHTML = window.ZModules.linkCardsHtml(items);
  }

  // ── 登录 / 注册弹窗 ─────────────────────────────────────

  function openSheet(view) {
    state.meView = view || 'login';
    $('sheetBackdrop').hidden = false;
    $('meSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    renderSheet();

    // 重放入场动画。卡片是常驻 DOM 的，动画写死在 CSS 里只会在页面首次渲染
    // （那时它还是 display:none）跑一次，之后每次打开都是硬闪出来；
    // 摘掉类、强制一次回流、再加回去，动画才会重新触发。
    const card = $('meSheet').querySelector('.modal-card');
    card.classList.remove('modal-card--in');
    void card.offsetWidth;
    card.classList.add('modal-card--in');
  }

  function closeSheet() {
    $('sheetBackdrop').hidden = true;
    $('meSheet').hidden = true;
    document.body.style.overflow = '';
  }

  /**
   * 登录与注册的站点设置。
   *
   * 拿不到就按开放注册处理，和后端 PortalSettings 的兜底保持一致。
   */
  function authConfig() {
    return state.auth || { allowRegister: true, notice: '' };
  }

  function renderSheet() {
    const body = $('sheetBody');
    const title = $('sheetTitle');

    if (state.meView === 'register') {
      title.textContent = '注册';
      body.innerHTML = registerHtml();
      bindRegister();
      return;
    }

    title.textContent = '登录';
    body.innerHTML = loginHtml();
    bindLogin();
  }

  /** 表单顶部的欢迎条：一个渐变图章 + 主副标题，把冷冰冰的表单暖一下 */
  function welcome(iconName, title, sub) {
    return '<div class="pform__welcome">' +
      '<span class="pform__welcome-badge">' + icon(iconName, 20) + '</span>' +
      '<span class="pform__welcome-text"><b>' + escapeHtml(title) + '</b>' +
      escapeHtml(sub) + '</span>' +
      '</div>';
  }

  function loginHtml() {
    const allowRegister = authConfig().allowRegister !== false;
    const site = (state.profile && (state.profile.name || state.profile.login)) || 'Z-BLOG';
    return '' +
      welcome('user', '欢迎回来', '登录 ' + site) +
      '<form class="pform" id="loginForm">' +
        iconField('用户名', 'user',
          '<input class="pform__input" id="loginUser" autocomplete="username" placeholder="用户名" required>') +
        passwordField('密码', 'loginPass', 'current-password', '密码') +
        '<p class="pform__error" id="loginError" hidden></p>' +
        '<button class="pform__btn" type="submit" id="loginSubmit">登 录</button>' +
      '</form>' +
      (allowRegister
        ? '<p class="pform__switch">还没有账号？<button type="button" id="toRegister">注册一个</button></p>'
        : '<p class="pform__hint" style="text-align:center;margin-top:14px">当前不开放注册，账号请联系站长开通。</p>');
  }

  function registerHtml() {
    const conf = authConfig();
    const notice = conf.notice
      ? escapeHtml(conf.notice)
      : '注册后需要站长审核通过才能登录。';

    return '' +
      welcome('star', '创建账号', notice) +
      '<form class="pform" id="registerForm">' +
        iconField('用户名', 'user',
          '<input class="pform__input" id="regUser" autocomplete="username" placeholder="3~32 位，字母数字_-" required>',
          '<span id="regUserHint" class="pform__hint">用小写字母、数字、下划线或连字符，注册后不能改。</span>') +
        iconField('昵称', 'heart',
          '<input class="pform__input" id="regName" autocomplete="nickname" placeholder="留空就用用户名">') +
        passwordField('密码', 'regPass', 'new-password', '至少 6 位',
          '<span id="regPassHint" class="pform__hint">至少 6 位。</span>') +
        '<p class="pform__error" id="regError" hidden></p>' +
        '<button class="pform__btn" type="submit" id="regSubmit" disabled>注 册</button>' +
      '</form>' +
      '<p class="pform__switch">已经有账号了？<button type="button" id="toLogin">去登录</button></p>';
  }

  /** 带前置图标的输入行。control 是 <input> 那段 HTML，hint 可选（已含标签） */
  function iconField(label, iconName, control, hint) {
    return '<div class="pform__field">' +
      '<label class="pform__label">' + escapeHtml(label) + '</label>' +
      '<div class="pform__control">' +
        '<span class="pform__ico">' + icon(iconName, 16) + '</span>' +
        control +
      '</div>' +
      (hint || '') +
      '</div>';
  }

  /** 密码行：前置锁图标 + 右侧显隐切换（眼睛） */
  function passwordField(label, id, autocomplete, placeholder, hint) {
    return '<div class="pform__field">' +
      '<label class="pform__label">' + escapeHtml(label) + '</label>' +
      '<div class="pform__control">' +
        '<span class="pform__ico">' + icon('lock', 16) + '</span>' +
        '<input class="pform__input pform__input--pw" id="' + id + '" type="password"' +
          ' autocomplete="' + autocomplete + '" placeholder="' + escapeHtml(placeholder) + '" required>' +
        '<button type="button" class="pform__eye" data-eye="' + id + '" aria-label="显示密码" tabindex="-1">' +
          icon('eye', 16) + '</button>' +
      '</div>' +
      (hint || '') +
      '</div>';
  }

  /**
   * 密码显隐切换。绑在 sheetBody 上做事件委托 —— 表单每次切换都重渲染，
   * 委托一次就覆盖之后所有重渲染，不必每次 bind 都重新挂。
   */
  function bindPasswordToggles() {
    const body = $('sheetBody');
    if (body._eyeBound) return;
    body._eyeBound = true;

    body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-eye]');
      if (!btn) return;
      const input = $(btn.dataset.eye);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
      btn.innerHTML = icon(show ? 'eye-off' : 'eye', 16);
    });
  }

  function bindLogin() {
    bindPasswordToggles();
    const toRegister = $('toRegister');
    if (toRegister) toRegister.addEventListener('click', () => { state.meView = 'register'; renderSheet(); });

    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('loginError');
      const btn = $('loginSubmit');
      err.hidden = true;
      btn.disabled = true;
      btn.textContent = '登录中…';

      try {
        // 登录走 Spring Security 的 formLogin，必须是表单编码而不是 JSON
        const form = new URLSearchParams();
        form.set('username', $('loginUser').value.trim());
        form.set('password', $('loginPass').value);

        await request('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        });

        await refresh();
        closeSheet();

        // 从后台被打回来的（/?next=/admin），登完直接送回去
        const next = nextTarget();
        if (next) { location.href = next; return; }

        toast('登录成功');
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '登 录';
      }
    });
  }

  function bindRegister() {
    bindPasswordToggles();
    $('toLogin').addEventListener('click', () => { state.meView = 'login'; renderSheet(); });

    // 实时校验：用户名格式、密码长度。两项都过了才点亮「注册」按钮 ——
    // 与其让人填完提交再被后端打回，不如边填边告诉他哪儿不对。
    // 规则和后端 AccountService 保持一致（3~32 位、小写字母数字下划线连字符）。
    const LOGIN_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;
    const user = $('regUser'), pass = $('regPass'), submit = $('regSubmit');

    function setHint(el, text, ok) {
      if (!el) return;
      el.textContent = text;
      el.classList.toggle('pform__hint--ok', ok === true);
      el.classList.toggle('pform__hint--err', ok === false);
    }

    function validate() {
      const u = user.value.trim();
      const p = pass.value;

      let uOk = null;
      if (u.length) {
        uOk = LOGIN_RE.test(u);
        setHint($('regUserHint'),
          uOk ? '用户名可用' : '3~32 位，小写字母开头，只能用字母、数字、下划线、连字符',
          uOk);
      } else {
        setHint($('regUserHint'), '用小写字母、数字、下划线或连字符，注册后不能改。', null);
      }

      let pOk = null;
      if (p.length) {
        pOk = p.length >= 6;
        setHint($('regPassHint'), pOk ? '密码长度可以' : '还差 ' + (6 - p.length) + ' 位', pOk);
      } else {
        setHint($('regPassHint'), '至少 6 位。', null);
      }

      submit.disabled = !(uOk && pOk);
    }

    user.addEventListener('input', validate);
    pass.addEventListener('input', validate);

    $('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('regError');
      const btn = $('regSubmit');
      err.hidden = true;
      btn.disabled = true;
      btn.textContent = '提交中…';

      try {
        const body = await request('/api/auth/register', Object.assign(
          { method: 'POST' },
          json({
            login: $('regUser').value.trim(),
            name: $('regName').value.trim(),
            password: $('regPass').value,
          })));

        // 注册完还登不进去（要等审核），所以停在登录页并把后端那句话原样显示
        state.meView = 'login';
        renderSheet();
        toast((body && body.message) || '注册成功，等待审核');
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '注 册';
      }
    });
  }

  /**
   * ?next= 指定的回跳目标。
   *
   * 只认【站内绝对路径】：以单个 / 开头、第二个字符不是 / 或 \。
   * 放宽到任意 URL 就等于送出一个开放重定向 —— 别人发一条
   * /?next=https://钓鱼站 的链接，用户在自己信任的域名上登完就被送走了。
   */
  function nextTarget() {
    const raw = new URLSearchParams(location.search).get('next') || '';
    return /^\/[^/\\]/.test(raw) ? raw : '';
  }

  async function logout() {
    try {
      await request('/api/admin/logout', { method: 'POST' });
    } catch (ex) {
      // 退出失败通常是 session 本来就没了，按已退出处理即可
    }
    await refresh();
    toast('已退出登录');
  }

  // ── 深浅色 ──────────────────────────────────────────────

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function renderThemeBtn() {
    // 按钮画的是「点了会变成什么」，不是当前状态
    $('themeBtn').innerHTML = currentTheme() === 'dark' ? SVG.sun : SVG.moon;
  }

  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    // 和 blog.html 共用这个键，切一次到处生效
    try { localStorage.setItem('zblog-theme', next); } catch (e) { /* 隐私模式 */ }
    renderThemeBtn();
  }

  // ── 启动 ────────────────────────────────────────────────

  /**
   * 拉一次站点配置。
   *
   * 应用列表是【服务端】按登录状态过滤过的，所以登录/退出之后必须重拉，
   * 不能在前端拿一份全量自己藏 —— 藏起来的东西 devtools 里看得见。
   */
  async function refresh() {
    try {
      // ?u= 允许看别人的主页；不带就交给服务端定（登录了是自己，没登录是站长）
      const asked = new URLSearchParams(location.search).get('u');
      const config = await request('/api/site/config' +
        (asked ? '?u=' + encodeURIComponent(asked) : ''));
      state.apps = config.apps || [];
      state.categories = config.categories || [];
      state.me = config.me || null;
      state.profile = config.profile || null;
      state.auth = config.auth || null;
      state.appearance = config.appearance || null;
      state.beian = config.beian || null;
      state.menus = config.menus || [];
      state.stats = config.stats || null;
      state.space = config.space || '';
    } catch (e) {
      state.apps = [];
      state.me = null;
      toast('没能读到站点配置', true);
    }

    renderProfile();
    renderApps();
    renderNav();
    renderSiteInfo();
    renderUser();
    renderBackground();
    renderBeian();

    // 贡献图和最近文章跟着空间走，换了账号必须重新拉 ——
    // 以前只在 init 时加载一次，退出站长再登录普通用户时
    // 这两块还显示的是站长的数据。
    loadContributions(state.contribYear);
    renderRecent();
    renderLinks();
  }

  /** 页脚的备案号。渲染交给 js/beian.js，三个前台页面共用同一份 */
  function renderBeian() {
    window.ZBeian.render('footerBeian', state.beian);
  }

  /**
   * 站长自选的背景图。
   *
   * 没设图就什么都不做 —— 那一层保持空白，浏览器不会为它发任何请求。
   *
   * 压暗强度写成 CSS 变量而不是直接设 opacity：CSS 里那层遮罩是伪元素，
   * JS 够不着，用变量正好跨过这一层。
   */
  function renderBackground() {
    const layer = $('portalBg');
    const look = state.appearance || {};

    if (look.bgImage) {
      // url() 里的引号和反斜杠要转义，否则一个带引号的文件名就能把样式截断
      const safe = String(look.bgImage).replace(/["\\]/g, '\\$&');
      layer.style.backgroundImage = 'url("' + safe + '")';
    } else {
      layer.style.backgroundImage = '';
    }

    const dim = Number(look.bgDim);
    document.documentElement.style.setProperty(
      '--portal-bg-dim', (isFinite(dim) ? Math.max(0, Math.min(100, dim)) : 55) / 100);
  }

  // ── 系统日志（GitHub 提交记录） ────────────────────────
  const GITHUB_REPO = 'zhuzhengwen/Z-BLOG';
  const COMMITS_PER_PAGE = 20;
  let changelogPage = 1;
  let changelogLoading = false;

  function openChangelog() {
    $('changelogBackdrop').hidden = false;
    $('changelogModal').hidden = false;
    document.body.style.overflow = 'hidden';
    const card = $('changelogModal').querySelector('.modal-card');
    card.classList.remove('modal-card--in');
    void card.offsetWidth;
    card.classList.add('modal-card--in');
    // 首次打开才加载
    if (!$('changelogBody').querySelector('.changelog-list')) {
      changelogPage = 1;
      $('changelogBody').innerHTML = '<p class="changelog-loading">加载中…</p>';
      fetchCommits(true);
    }
  }
  window.__openChangelog = openChangelog;

  function closeChangelog() {
    $('changelogBackdrop').hidden = true;
    $('changelogModal').hidden = true;
    if (!$('meSheet') || $('meSheet').hidden) document.body.style.overflow = '';
  }

  function fetchCommits(fresh) {
    if (changelogLoading) return;
    changelogLoading = true;
    var url = 'https://api.github.com/repos/' + GITHUB_REPO + '/commits?per_page=' +
      COMMITS_PER_PAGE + '&page=' + changelogPage;
    fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('GitHub API ' + r.status);
        return r.json();
      })
      .then(function (commits) {
        renderCommits(commits, fresh);
        changelogPage++;
      })
      .catch(function (err) {
        if (fresh) {
          $('changelogBody').innerHTML =
            '<p class="changelog-error">加载失败：' + err.message + '</p>';
        }
      })
      .finally(function () { changelogLoading = false; });
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0') +
      ' ' + hh + ':' + mm;
  }

  function renderCommits(commits, fresh) {
    var body = $('changelogBody');
    var ul = body.querySelector('.changelog-list');
    if (fresh || !ul) {
      body.innerHTML = '';
      ul = document.createElement('ul');
      ul.className = 'changelog-list';
      body.appendChild(ul);
    }
    // 移除旧的"加载更多"按钮
    var oldBtn = body.querySelector('.changelog-more');
    if (oldBtn) oldBtn.remove();

    commits.forEach(function (c) {
      var li = document.createElement('li');
      li.className = 'changelog-item';

      var avatarUrl = c.author ? c.author.avatar_url : '';
      var authorName = c.commit.author.name || '';
      var msg = c.commit.message.split('\n')[0]; // 只取第一行
      var sha7 = c.sha.substring(0, 7);
      var commitUrl = 'https://github.com/' + GITHUB_REPO + '/commit/' + c.sha;
      var dateStr = fmtDate(c.commit.author.date);

      li.innerHTML =
        (avatarUrl
          ? '<img class="changelog-item__avatar" src="' + avatarUrl + '&s=64" alt="" loading="lazy">'
          : '<div class="changelog-item__avatar"></div>') +
        '<div class="changelog-item__main">' +
          '<div class="changelog-item__msg">' + escHtml(msg) + '</div>' +
          '<div class="changelog-item__meta">' +
            '<span>' + escHtml(authorName) + '</span>' +
            '<a class="changelog-item__hash" href="' + commitUrl + '" target="_blank" rel="noopener">' + sha7 + '</a>' +
            '<span>' + dateStr + '</span>' +
          '</div>' +
        '</div>';
      ul.appendChild(li);
    });

    // 如果返回了满页，说明可能还有更多
    if (commits.length >= COMMITS_PER_PAGE) {
      var btn = document.createElement('button');
      btn.className = 'changelog-more';
      btn.textContent = '加载更多';
      btn.addEventListener('click', function () {
        btn.textContent = '加载中…';
        btn.disabled = true;
        fetchCommits(false);
      });
      body.appendChild(btn);
    }
  }

  /** 转义 HTML 特殊字符 */
  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function init() {
    $('footerYear').textContent = new Date().getFullYear();
    $('searchForm').querySelector('.gh-search__ico').innerHTML = SVG.search;
    renderThemeBtn();

    $('themeBtn').addEventListener('click', toggleTheme);

    // 头像下拉
    $('userBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
    $('userMenu').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;                       // 链接项照常跳转
      toggleMenu(false);
      if (btn.dataset.action === 'logout') logout();
      else openSheet(btn.dataset.action);     // login / register
    });
    document.addEventListener('click', () => toggleMenu(false));

    // 弹窗
    $('sheetClose').addEventListener('click', closeSheet);
    // 点空白关闭。判断 e.target 是不是外层本身 —— 遮罩被这一层盖住了，
    // 绑在遮罩上永远不会触发；而不加这个判断的话，点卡片内部也会冒泡上来关掉弹窗。
    $('meSheet').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeSheet();
    });

    // 系统日志弹窗
    $('changelogClose').addEventListener('click', closeChangelog);
    $('changelogModal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeChangelog();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeSheet(); closeChangelog(); toggleMenu(false); }
      // GitHub 的 / 快捷键：不在输入框里时按一下就聚焦搜索
      if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        e.preventDefault();
        $('searchInput').focus();
      }
    });

    // 搜索交给博客那套 hash 路由，门户自己不做搜索页
    $('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('searchInput').value.trim();
      if (q) location.href = 'blog.html#/search?q=' + encodeURIComponent(q);
    });

    bindContribTips();

    // refresh 内部会调 loadContributions 和 renderRecent，
    // 三块数据同时发出去，不会串行等待
    refresh().then(() => {
      // 被后台打回来的（会话过期），直接把登录框摆在他面前
      if (!state.me && nextTarget()) openSheet('login');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
