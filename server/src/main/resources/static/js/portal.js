/**
 * 门户首页。
 *
 * 职责就两件：把 /api/site/config 拿到的应用渲染成图标网格，
 * 以及「我的」那个抽屉里的登录/注册/个人中心。
 *
 * 图标点了去哪、某个模块能配什么，这里一概不知道 —— 全问 js/modules.js。
 * 加一个新模块类型不需要动这个文件。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    apps: [],
    me: null,        // 未登录时是 null
    profile: null,
    /** 「我的」抽屉当前在哪一屏：login / register / profile */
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

  // ── 亮/暗模式 ───────────────────────────────────────────

  // 键名和 blog.html 里那段防闪烁脚本保持一致，两个页面共用同一个偏好
  function toggleTheme() {
    const root = document.documentElement;
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    localStorage.setItem('zblog-theme', next);
  }

  // ── 图标网格 ────────────────────────────────────────────

  function renderApps() {
    const grid = $('appGrid');
    const empty = $('portalEmpty');

    if (!state.apps.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = state.apps.map(tileHtml).join('');

    grid.querySelectorAll('[data-app-key]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const app = state.apps.find((a) => a.appKey === el.dataset.appKey);
        if (!app) return;
        // inline 模块（「我的」）不跳转，就地开抽屉
        if (isInline(app)) {
          e.preventDefault();
          openMeSheet();
        }
      });
    });
  }

  /**
   * 顶栏的应用快捷入口。
   *
   * 和图标网格同一份 state.apps，所以站长在后台加一个应用，导航和网格一起变，
   * 不存在「网格里有、导航里没有」这种要单独维护的第二份菜单。
   *
   * 「我的」不进这里：它的入口是右上角那个账号按钮，出现两次只会让人犹豫点哪个。
   */
  function renderNav() {
    const nav = $('portalNav');
    const items = state.apps.filter((a) => !isInline(a));

    nav.innerHTML = items.map((app) => {
      const href = window.ZModules.entryOf(app);
      const type = window.ZModules.get(app.module);
      const conf = window.ZModules.configWithDefaults(app);
      const icon = app.icon || (type ? type.icon : '');

      // 导航里一律用单色图标；emoji 和自定义图片在这个尺寸下认不出来，
      // 认不出的就退回该模块的默认图标，至少形状是对的
      const glyph = window.ZIcons.render(
        window.ZIcons.has(icon) ? icon : (type && type.icon), 16);

      const newTab = app.module === 'link' && conf.newTab !== false;
      const target = newTab ? ' target="_blank" rel="noopener noreferrer"' : '';

      return '<a class="portal-nav__item" href="' + escapeHtml(href || '#') + '"' + target +
        ' style="--app-color:#' + escapeHtml(app.color || '64748b') + '">' +
        '<span class="portal-nav__icon">' + glyph + '</span>' +
        '<span>' + escapeHtml(app.title) + '</span></a>';
    }).join('');
  }

  function isInline(app) {
    const type = window.ZModules.get(app.module);
    return !!(type && type.inline);
  }

  /**
   * 图标砖的内容。
   *
   * icon 这一列按三档解析，顺序不能反：
   *   以 / 或 http 开头   → 当图片地址
   *   命中 icons.js 的名字 → 渲染那个单色 SVG（默认与推荐）
   *   其它                → 原样输出，也就是 emoji（V8 之前的老数据）
   *
   * 主色不刷在砖面上，而是交给 CSS 当 --app-color 用在描边和光晕上 ——
   * 单色图标的重点是那一根线，砖面再上满色会把线吃掉。
   */
  function iconHtml(app, type) {
    const icon = app.icon || (type ? type.icon : '');
    const color = '#' + escapeHtml(app.color || '64748b');
    const style = ' style="--app-color:' + color + '"';

    if (/^(https?:)?\/\//.test(icon) || icon.charAt(0) === '/') {
      return '<span class="app-tile__icon app-tile__icon--image"' + style + '>' +
        '<img src="' + escapeHtml(icon) + '" alt=""></span>';
    }
    if (!icon || window.ZIcons.has(icon)) {
      return '<span class="app-tile__icon"' + style + '>' +
        window.ZIcons.render(icon || (type && type.icon), 28) + '</span>';
    }
    return '<span class="app-tile__icon app-tile__icon--emoji"' + style + '>' +
      escapeHtml(icon) + '</span>';
  }

  function tileHtml(app) {
    const href = window.ZModules.entryOf(app);
    const type = window.ZModules.get(app.module);
    const conf = window.ZModules.configWithDefaults(app);

    const title = escapeHtml(app.description || (type ? type.summary : ''));

    // 外链在新标签页开，站内的就地跳 —— 站外网站接管整个标签页会让人回不来
    const newTab = app.module === 'link' && conf.newTab !== false;
    const target = newTab ? ' target="_blank" rel="noopener noreferrer"' : '';

    const body =
      iconHtml(app, type) +
      '<span class="app-tile__label">' + escapeHtml(app.title) + '</span>';

    // 能跳转的用 <a>（可以中键新开、可以复制地址），不能跳的用 <button>
    return href
      ? '<a class="app-tile" data-app-key="' + escapeHtml(app.appKey) + '"' +
        ' href="' + escapeHtml(href) + '"' + target + ' title="' + title + '">' + body + '</a>'
      : '<button class="app-tile" data-app-key="' + escapeHtml(app.appKey) + '"' +
        ' type="button" title="' + title + '">' + body + '</button>';
  }

  // ── 顶栏的登录状态 ──────────────────────────────────────

  function renderAccount() {
    const btn = $('accountBtn');
    const adminEntry = $('adminEntry');

    if (state.me) {
      // 有头像就用头像，没有就退回人形图标 —— 别留一个空的灰圈
      const avatar = state.me.avatarUrl
        ? '<img class="portal-account__avatar" src="' + escapeHtml(state.me.avatarUrl) + '" alt="">'
        : '<span class="portal-account__icon">' + window.ZIcons.render('user', 18) + '</span>';

      btn.innerHTML = '<span id="accountLabel">' +
        escapeHtml(state.me.name || state.me.login) + '</span>' + avatar;
      adminEntry.hidden = !state.me.owner;
    } else {
      btn.innerHTML = '<span id="accountLabel">登录</span>' +
        '<span class="portal-account__icon">' + window.ZIcons.render('user', 18) + '</span>';
      adminEntry.hidden = true;
    }
  }

  // ── 「我的」抽屉 ────────────────────────────────────────

  function openMeSheet(view) {
    state.meView = view || (state.me ? 'profile' : 'login');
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

  function closeMeSheet() {
    $('sheetBackdrop').hidden = true;
    $('meSheet').hidden = true;
    document.body.style.overflow = '';
  }

  /** 「我的」那个应用上配的东西，比如要不要开放注册 */
  function meConfig() {
    const app = state.apps.find((a) => a.module === 'me');
    return app ? window.ZModules.configWithDefaults(app) : { allowRegister: true, notice: '' };
  }

  function renderSheet() {
    const body = $('sheetBody');
    const title = $('sheetTitle');

    if (state.meView === 'profile' && state.me) {
      title.textContent = '我的';
      body.innerHTML = profileHtml();
      bindProfile();
      return;
    }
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

  function loginHtml() {
    const allowRegister = meConfig().allowRegister !== false;
    return '' +
      '<form class="pform" id="loginForm">' +
        field('用户名', '<input class="pform__input" id="loginUser" autocomplete="username" required>') +
        field('密码', '<input class="pform__input" id="loginPass" type="password" autocomplete="current-password" required>') +
        '<p class="pform__error" id="loginError" hidden></p>' +
        '<button class="pform__btn" type="submit" id="loginSubmit">登录</button>' +
      '</form>' +
      (allowRegister
        ? '<p class="pform__switch" style="margin-top:16px">还没有账号？<button type="button" id="toRegister">注册</button></p>'
        : '<p class="pform__hint" style="margin-top:16px">当前不开放注册，账号请联系站长开通。</p>');
  }

  function registerHtml() {
    const conf = meConfig();
    const notice = conf.notice
      ? '<p class="pform__hint">' + escapeHtml(conf.notice) + '</p>'
      : '<p class="pform__hint">注册后需要站长审核通过才能登录。</p>';

    return '' +
      '<form class="pform" id="registerForm">' +
        field('用户名', '<input class="pform__input" id="regUser" autocomplete="username" required>',
              '3~32 位，小写字母、数字、下划线或连字符。注册后不能改。') +
        field('昵称', '<input class="pform__input" id="regName" autocomplete="nickname">',
              '留空就用用户名。') +
        field('密码', '<input class="pform__input" id="regPass" type="password" autocomplete="new-password" required>',
              '至少 6 位。') +
        notice +
        '<p class="pform__error" id="regError" hidden></p>' +
        '<button class="pform__btn" type="submit" id="regSubmit">注册</button>' +
      '</form>' +
      '<p class="pform__switch" style="margin-top:16px">已经有账号了？<button type="button" id="toLogin">登录</button></p>';
  }

  function profileHtml() {
    const me = state.me;
    const avatar = me.avatarUrl
      ? '<img class="me-card__avatar" src="' + escapeHtml(me.avatarUrl) + '" alt="">'
      : '<div class="me-card__avatar">' + window.ZIcons.render('user', 24) + '</div>';

    // 站长多一个后台入口；普通用户只有自己空间里的内容
    const ownerLinks = me.owner
      ? link('/admin', 'settings', '站点后台', '管理应用、菜单、用户')
      : '';

    return '' +
      '<div class="me-card">' + avatar +
        '<div><div class="me-card__name">' + escapeHtml(me.name || me.login) + '</div>' +
        '<div class="me-card__login">@' + escapeHtml(me.login) + '</div></div>' +
      '</div>' +
      '<div class="me-links">' +
        link('blog.html?u=' + encodeURIComponent(me.login), 'note', '我的博客', '我自己空间里的文章') +
        link('photos.html?u=' + encodeURIComponent(me.login), 'image', '我的相册', '') +
        ownerLinks +
      '</div>' +
      '<div style="margin-top:16px">' +
        '<button class="pform__btn pform__btn--ghost" type="button" id="logoutBtn">退出登录</button>' +
      '</div>';
  }

  function link(href, icon, title, hint) {
    return '<a class="me-link" href="' + escapeHtml(href) + '">' +
      '<span class="me-link__icon">' + window.ZIcons.render(icon, 18) + '</span>' +
      '<span class="me-link__text">' + escapeHtml(title) +
      (hint ? '<span class="me-link__hint pform__hint">' + escapeHtml(hint) + '</span>' : '') +
      '</span><span class="me-link__arrow">›</span></a>';
  }

  function field(label, control, hint) {
    return '<div class="pform__field">' +
      '<label class="pform__label">' + escapeHtml(label) + '</label>' + control +
      (hint ? '<span class="pform__hint">' + escapeHtml(hint) + '</span>' : '') +
      '</div>';
  }

  // ── 抽屉里的动作 ────────────────────────────────────────

  function bindLogin() {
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
        state.meView = 'profile';
        renderSheet();
        toast('登录成功');
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '登录';
      }
    });
  }

  function bindRegister() {
    $('toLogin').addEventListener('click', () => { state.meView = 'login'; renderSheet(); });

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
        btn.textContent = '注册';
      }
    });
  }

  function bindProfile() {
    $('logoutBtn').addEventListener('click', async () => {
      try {
        await request('/api/admin/logout', { method: 'POST' });
      } catch (ex) {
        // 退出失败通常是 session 本来就没了，按已退出处理即可
      }
      await refresh();
      state.meView = 'login';
      renderSheet();
      toast('已退出登录');
    });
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
      const config = await request('/api/site/config');
      state.apps = config.apps || [];
      state.me = config.me || null;
      state.profile = config.profile || null;
    } catch (e) {
      state.apps = [];
      state.me = null;
      toast('没能读到站点配置', true);
    }

    renderApps();
    renderNav();
    renderAccount();
    renderSiteInfo();
  }

  function renderSiteInfo() {
    const name = (state.profile && (state.profile.name || state.profile.login)) || 'Z-BLOG';
    const bio = (state.profile && state.profile.bio) || '';

    $('portalTitle').textContent = name;
    $('heroTitle').textContent = name;
    $('footerTitle').textContent = name;
    document.title = name;
    if (bio) $('heroSubtitle').textContent = bio;
  }

  function init() {
    $('footerYear').textContent = new Date().getFullYear();

    $('themeToggle').addEventListener('click', toggleTheme);
    $('accountBtn').addEventListener('click', () => openMeSheet());
    $('sheetClose').addEventListener('click', closeMeSheet);

    // 点空白关闭。判断 e.target 是不是外层本身 —— 遮罩被这一层盖住了，
    // 绑在遮罩上永远不会触发；而不加这个判断的话，点卡片内部也会冒泡上来关掉弹窗。
    $('meSheet').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeMeSheet();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('meSheet').hidden) closeMeSheet();
    });

    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
