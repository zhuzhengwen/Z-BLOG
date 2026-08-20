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
    auth: null,       // 站点级的登录/注册设置，来自 /api/site/config 的 auth 段
    appearance: null, // 背景图等外观设置，同上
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

    // 每块砖都是一个真正的链接，点了就去那个功能 —— 不再有「点了不跳转、
    // 就地弹面板」的特例，那是「我的」还在网格里时的遗留。
    grid.innerHTML = state.apps.map(tileHtml).join('');

    const count = $('appCount');
    if (count) count.textContent = state.apps.length + ' 个';

    // 入场动画的错峰延迟。写成内联变量而不是 :nth-child 规则：
    // 应用数量是动态的，CSS 里得为每个序号写一条，加到第 12 个就忘了。
    // 上限 8 档 —— 再往后延迟长到像卡住了。
    grid.querySelectorAll('.app-tile').forEach((tile, i) => {
      tile.style.setProperty('--tile-delay', Math.min(i, 8) * 45 + 'ms');
    });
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
        window.ZIcons.render(icon || (type && type.icon), 30) + '</span>';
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

  /**
   * 登录与注册的站点设置。
   *
   * 这两项过去挂在「我的」那个应用的 config 上；「我的」不再是应用之后，
   * 它们成了站点级设置，由 /api/site/config 的 auth 段带下来。
   * 拿不到就按开放注册处理，和后端 PortalSettings 的兜底保持一致。
   */
  function authConfig() {
    return state.auth || { allowRegister: true, notice: '' };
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

  /** 表单顶部的欢迎条：一个渐变图章 + 主副标题，把冷冰冰的表单暖一下 */
  function welcome(icon, title, sub) {
    return '<div class="pform__welcome">' +
      '<span class="pform__welcome-badge">' + window.ZIcons.render(icon, 20) + '</span>' +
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
  function iconField(label, icon, control, hint) {
    return '<div class="pform__field">' +
      '<label class="pform__label">' + escapeHtml(label) + '</label>' +
      '<div class="pform__control">' +
        '<span class="pform__ico">' + window.ZIcons.render(icon, 16) + '</span>' +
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
        '<span class="pform__ico">' + window.ZIcons.render('lock', 16) + '</span>' +
        '<input class="pform__input pform__input--pw" id="' + id + '" type="password"' +
          ' autocomplete="' + autocomplete + '" placeholder="' + escapeHtml(placeholder) + '" required>' +
        '<button type="button" class="pform__eye" data-eye="' + id + '" aria-label="显示密码" tabindex="-1">' +
          window.ZIcons.render('eye', 16) + '</button>' +
      '</div>' +
      (hint || '') +
      '</div>';
  }

  /**
   * 「我的」里只有一个入口：进入站点后台。
   *
   * 这里刻意不再列「我的博客 / 我的相册」——那些是应用，门户首页的图标网格
   * 已经是它们的入口，在这儿再摆一份只会让人以为是两个不同的地方。
   * 「我的」回答的是「我是谁、我能去哪儿管东西」。
   */
  function profileHtml() {
    const me = state.me;
    const avatar = me.avatarUrl
      ? '<img class="me-card__avatar" src="' + escapeHtml(me.avatarUrl) + '" alt="">'
      : '<div class="me-card__avatar">' + window.ZIcons.render('user', 24) + '</div>';

    // 后台是站长专属的。普通用户点进来只看到自己是谁 —— 与其给一个点了
    // 就 403 的入口，不如明说这里没有他能管的东西。
    const entries = me.owner
      ? '<div class="me-links">' +
          link('/admin', 'settings', '进入站点后台', '管理应用、内容与用户') +
        '</div>'
      : '<p class="pform__hint">你的账号没有站点管理权限。</p>';

    return '' +
      '<div class="me-card">' + avatar +
        '<div><div class="me-card__name">' + escapeHtml(me.name || me.login) + '</div>' +
        '<div class="me-card__login">@' + escapeHtml(me.login) + '</div></div>' +
      '</div>' +
      entries +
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

  // ── 抽屉里的动作 ────────────────────────────────────────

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
      btn.innerHTML = window.ZIcons.render(show ? 'eye-off' : 'eye', 16);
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
      state.auth = config.auth || null;
      state.appearance = config.appearance || null;
    } catch (e) {
      state.apps = [];
      state.me = null;
      toast('没能读到站点配置', true);
    }

    renderApps();
    renderAccount();
    renderSiteInfo();
    renderBackground();
  }

  /**
   * 站长自选的背景图。
   *
   * 没设图就什么都不做 —— 那一层保持空白，浏览器不会为它发任何请求，
   * 页面上剩下的就是纯 CSS 的网格渐变和点阵，那本身就是完整的设计。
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
