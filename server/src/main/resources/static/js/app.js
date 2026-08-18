/**
 * Z-BLOG Desktop App
 * Hash 路由 SPA：#/  #/post/123  #/category/article  #/search?q=xxx
 */

function navHash(hash) {
  if (location.hash === hash) return;
  history.pushState(null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/**
 * 导航到任意目标。
 *
 * 后台自定义的菜单可以指向站外或别的页面（/photos.html），那些不是 hash 路由，
 * 交给浏览器正常跳转；# 开头的仍走 SPA。
 */
function navTo(target) {
  if (!target) return;
  if (target.charAt(0) === '#') navHash(target);
  else location.href = target;
}

class App {
  constructor() {
    this.api = new GitHubAPI(CONFIG);
    this.categories = CONFIG.categories;
    this.page = 1;
    this.currentCategory = null;
    this.lastIssuesCount = 0;
    this.repoTags = [];        // 仓库中的主题标签（非分类标签）
    this.activeTag = null;     // 当前激活的标签筛选
    this._init();
  }

  // ── 初始化 ─────────────────────────────────────────────
  async _init() {
    initMarked();
    this._initTheme();
    this._initColor();
    this._renderBeian();
    this._bindNav();
    this._bindSearch();
    this._bindMobileMenu();
    this._bindLightbox();
    this._bindLbSwipe();
    window.addEventListener('hashchange', () => this._route());
    document.addEventListener('click', e => this._onDocClick(e));
    await this._loadSiteConfig();
    await Promise.all([this._loadSidebar(), this._loadTags()]);
    this._route();
  }

  /**
   * 自建后端时，导航菜单和站长信息以后台配置为准。
   *
   * GitHub Pages 那套 apiBase 是空的，直接跳过，继续用 config.js 里写死的
   * categories —— 静态站没有后端可问，这也是唯一能用的来源。
   * 接口挂了同样静默回退，导航是骨架，不该因为它拉不到就整站白屏。
   */
  async _loadSiteConfig() {
    if (!CONFIG.apiBase) return;

    try {
      const base = CONFIG.apiBase.replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/config`);
      if (!res.ok) return;

      const data = await res.json();

      if (Array.isArray(data.menus) && data.menus.length) {
        this.categories = data.menus.map(m => ({
          // 'label' 之外的类型没有对应标签，用 title 占位当 data-cat 的键
          label: m.kind === 'label' ? m.target : m.title,
          name:  m.title,
          icon:  m.icon || '',
          color: '#' + m.color,
          desc:  m.description || '',
          href:  m.kind === 'link' ? m.target : null,
          pageSlug: m.kind === 'page' ? m.target : null,
          // 带上菜单 id，列表就能按「显式挂在该菜单 或 带该菜单的标签」来查
          menuId: m.id,
        }));
        CONFIG.categories = this.categories;
      }

      if (data.profile) {
        this.profile = data.profile;
        if (data.profile.name)      CONFIG.siteAuthor = data.profile.name;
        if (data.profile.avatarUrl) CONFIG.siteAvatar = data.profile.avatarUrl;
        if (data.profile.bio)       CONFIG.siteDesc   = data.profile.bio;
      }

      // 已发布的搭建页面；首页是否被接管、菜单能不能指向页面，都看这份索引
      this.pages = Array.isArray(data.pages) ? data.pages : [];
    } catch (e) {
      // 后端不可达，用本地配置顶上
    }
  }

  /** 菜单的跳转地址：外链型直接用后台填的，页面型走 #/p/，标签型仍是老路由 */
  _catHref(c) {
    if (c.href) return c.href;
    if (c.pageSlug) return `#/p/${c.pageSlug}`;
    return c.label === 'image' ? '#/photos' : `#/category/${c.label}`;
  }

  /**
   * 某个分类对应的菜单 id，没有后台（GitHub Pages）时返回 null。
   *
   * 路由里带的仍然是标签名（`#/category/article`），旧链接才不会失效；
   * 菜单 id 在这里现查，只作为查询参数补充上去。
   */
  _menuIdFor(label) {
    const hit = (this.categories || []).find(c => c.label === label);
    return hit && hit.menuId ? hit.menuId : null;
  }

  // ── 主题切换 ───────────────────────────────────────────
  _initTheme() {
    const saved = localStorage.getItem('zblog-theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = saved === 'dark' || (!saved && prefersDark);
    this._applyTheme(isDark ? 'dark' : 'light');
  }

  _applyTheme(theme) {
    const html = document.documentElement;
    const hljsLight = document.getElementById('hljsLight');
    const hljsDark  = document.getElementById('hljsDark');
    if (theme === 'dark') {
      html.setAttribute('data-theme', 'dark');
      if (hljsLight) hljsLight.disabled = true;
      if (hljsDark)  hljsDark.disabled  = false;
    } else {
      html.setAttribute('data-theme', 'light');
      if (hljsLight) hljsLight.disabled = false;
      if (hljsDark)  hljsDark.disabled  = true;
    }
  }

  _toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    this._applyTheme(next);
    localStorage.setItem('zblog-theme', next);
  }

  // ── 站点标题 ───────────────────────────────────────────
  _isMinimal() { return false; }

  _siteTitle() {
    return CONFIG.siteTitle;
  }

// ── 备案信息 ────────────────────────────────────────────
  _renderBeian() {
    const el = document.getElementById('footerBeian');
    if (!el) return;
    const b = CONFIG.beian || {};
    const items = [];

    // ICP 备案
    if (b.icp) {
      items.push(`
        <a class="beian-item" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
          </svg>
          ${b.icp}
        </a>`);
    }

    // 公安网备案
    if (b.police) {
      const link = b.policeCode
        ? `http://www.beian.gov.cn/portal/registerSystemInfo?recordcode=${b.policeCode}`
        : 'http://www.beian.gov.cn/';
      items.push(`
        <a class="beian-item" href="${link}" target="_blank" rel="noopener">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          ${b.police}
        </a>`);
    }

    el.innerHTML = items.join('');
  }

  // ── 主题色 ─────────────────────────────────────────────
  _PRESETS = [
    '#1A1A1A','#334155','#4A90D9','#0EA5E9',
    '#10B981','#14B8A6','#8B5CF6','#6366F1',
    '#EC4899','#F43F5E','#F97316','#F59E0B',
  ];
  _DEFAULT_COLOR = '#1A1A1A';
  _COLOR_KEY = 'zblog-brand';   /* 换 key 以丢弃旧版 Aurora 紫色的历史选择 */

  _initColor() {
    const saved = localStorage.getItem(this._COLOR_KEY) || this._DEFAULT_COLOR;
    this._buildSwatches();
    this._applyColor(saved, false);
    // 自定义拾色器事件
    const input = document.getElementById('colorCustom');
    if (input) input.addEventListener('input', e => this._applyColor(e.target.value, true));
  }

  _buildSwatches() {
    const el = document.getElementById('colorSwatches');
    if (!el) return;
    el.innerHTML = this._PRESETS.map(c =>
      `<button class="color-swatch" style="background:${c}" data-color="${c}" onclick="app._applyColor('${c}',true)" title="${c}"></button>`
    ).join('');
  }

  _applyColor(hex, save = true) {
    // 生成 hover 色（加深 15%）
    const darken = (h, amt) => {
      const n = parseInt(h.replace('#',''), 16);
      const r = Math.max(0, (n >> 16) - amt);
      const g = Math.max(0, ((n >> 8) & 0xff) - amt);
      const b = Math.max(0, (n & 0xff) - amt);
      return `#${[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('')}`;
    };
    document.documentElement.style.setProperty('--primary', hex);
    document.documentElement.style.setProperty('--primary-hover', darken(hex, 25));
    document.documentElement.style.setProperty('--text-link', hex);
    // 更新按钮环颜色（ring 本身用 CSS var，此处只需刷 active 态）
    document.querySelectorAll('.color-swatch').forEach(s => {
      s.classList.toggle('active', s.dataset.color === hex);
    });
    // 同步拾色器
    const input = document.getElementById('colorCustom');
    if (input) input.value = hex;
    if (save) localStorage.setItem(this._COLOR_KEY, hex);
  }

  _resetColor() {
    this._applyColor(this._DEFAULT_COLOR, true);
  }

  _toggleColorPicker() {
    const popup = document.getElementById('colorPickerPopup');
    if (!popup) return;
    popup.classList.toggle('open');
  }

  _onDocClick(e) {
    const popup = document.getElementById('colorPickerPopup');
    const btn   = document.getElementById('colorPickerBtn');
    if (!popup || !popup.classList.contains('open')) return;
    if (!popup.contains(e.target) && !btn.contains(e.target)) {
      popup.classList.remove('open');
    }
  }

  async _loadTags() {
    try {
      const catLabels = new Set([...this.categories.map(c => c.label), 'about']);
      const tagMap = {}; // { name -> { name, color, count } }

      // 拉取所有文章，从每篇文章的 labels 提取子标签
      let page = 1;
      while (page <= 3) {
        const issues = await this.api.getIssues({ page, perPage: 100 });
        for (const issue of issues) {
          for (const label of (issue.labels || [])) {
            if (!catLabels.has(label.name)) {
              if (!tagMap[label.name]) {
                tagMap[label.name] = { name: label.name, color: label.color || '64748b', count: 0 };
              }
              tagMap[label.name].count++;
            }
          }
        }
        if (issues.length < 100) break;
        page++;
      }

      // 只保留有文章的标签，按数量降序
      this.repoTags = Object.values(tagMap)
        .filter(t => t.count > 0)
        .sort((a, b) => b.count - a.count);

      this._renderSidebarTags();
    } catch {}
  }

  _renderSidebarTags() {
    // 标签不放侧边栏，而是放在链接页主内容区
    // 如果链接页当前开着，顺手填充标签区块
    this._renderTagsSection();
  }

  // ── 路由 ───────────────────────────────────────────────
  _route() {
    const hash = location.hash || '#/';
    const [path, query] = hash.slice(1).split('?');
    const parts = path.split('/').filter(Boolean);
    // 页码写在 hash 的 ?page= 上，这样翻页可被前进/后退和刷新正确还原
    const pageNum = Math.max(1, parseInt(new URLSearchParams(query).get('page'), 10) || 1);

    if (parts[0] === 'about') {
      this._showAbout();
    } else if (parts[0] === 'p' && parts[1]) {
      this.activeTag = null;
      this.currentCategory = null;
      this._showBuiltPage(decodeURIComponent(parts[1]));
    } else if (parts[0] === 'post' && parts[1]) {
      this._showPost(parseInt(parts[1]));
    } else if (parts[0] === 'category' && parts[1]) {
      this.page = pageNum;
      this.activeTag = null;
      this.currentCategory = parts[1];
      this._showList(parts[1]);
      this._setActiveNav(parts[1]);
    } else if (parts[0] === 'tag' && parts[1]) {
      this.page = pageNum;
      this.currentCategory = null;
      this.activeTag = decodeURIComponent(parts[1]);
      this._showList(null);
      this._setActiveNav('all');
    } else if (parts[0] === 'photos') {
      this.activeTag = null;
      this.currentCategory = null;
      this._showPhotos();
      this._setActiveNav('image');
    } else if (parts[0] === 'search') {
      const params = new URLSearchParams(query);
      this.page = 1;
      this.activeTag = null;
      this.currentCategory = null;
      this._setActiveNav(null);
      this._showSearch(params.get('q') || '');
    } else if (this._hasBuiltHome()) {
      // 后台发布了首页就交给搭建器，没发布则一切照旧
      this.activeTag = null;
      this.currentCategory = null;
      this._showBuiltPage('home');
      this._setActiveNav('all');
    } else {
      this.page = pageNum;
      this.activeTag = null;
      this.currentCategory = null;
      this._showList(null);
      this._setActiveNav('all');
    }
  }

  // ── 搭建出来的页面 ─────────────────────────────────────

  _hasBuiltHome() {
    return (this.pages || []).some(p => p.slug === 'home');
  }

  /**
   * 渲染一个由区块搭成的页面。
   *
   * 区块定义在 js/blocks.js，和后台属性面板共用一份。这里只负责
   * 取数据、丢给 renderBlocks、把结果塞进 #main。
   */
  async _showBuiltPage(slug) {
    this._slideMain('left');
    document.documentElement.removeAttribute('data-view');

    const main = document.getElementById('main');
    main.innerHTML = `<div class="post-list">${renderSkeletons(3)}</div>`;

    if (!CONFIG.apiBase) {
      // 静态站没有后端，页面数据无从取起
      main.innerHTML = renderEmpty('这个页面需要自建后端才能显示');
      return;
    }

    try {
      const base = CONFIG.apiBase.replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/pages/${encodeURIComponent(slug)}`);

      if (!res.ok) {
        main.innerHTML = renderEmpty(res.status === 404 ? '页面不存在或还没发布' : `加载失败（${res.status}）`);
        return;
      }

      const page = await res.json();
      document.title = slug === 'home' ? this._siteTitle() : `${page.title} - ${this._siteTitle()}`;

      const html = await renderBlocks(parseLayout(page.layout), {
        api: this.api,
        categories: this.categories,
        profile: this.profile,
      });

      main.innerHTML = html || renderEmpty('这个页面还没有任何区块');
    } catch (e) {
      main.innerHTML = renderEmpty('加载失败：' + e.message);
    }
  }

  // ── 导航高亮 ───────────────────────────────────────────
  _setActiveNav(key) {
    document.querySelectorAll('.header__nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.cat === key);
    });
    document.querySelectorAll('.mobile-nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.cat === key);
    });
    document.querySelectorAll('.cat-list__item:not([data-tag])').forEach(el => {
      el.classList.toggle('active', el.dataset.cat === key);
    });
    document.querySelectorAll('.cat-list__item[data-tag]').forEach(el => {
      el.classList.toggle('active', el.dataset.tag === this.activeTag);
    });
  }

  // ── 绑定导航点击 ───────────────────────────────────────
  _bindNav() {
    document.querySelectorAll('.header__nav-item').forEach(el => {
      el.addEventListener('click', () => {
        const cat = el.dataset.cat;
        navHash(cat === 'all' ? '#/' : `#/category/${cat}`);
      });
    });
  }

  // ── 绑定搜索 ───────────────────────────────────────────
  // 输入 = 即时过滤当前页（快速定位），回车 = 走 GitHub 搜索全站
  _bindSearch() {
    const input = document.getElementById('searchInput');
    if (!input) return;

    const filter = () => {
      const q = input.value.trim().toLowerCase();
      document.querySelectorAll('#postList .moment-card').forEach(card => {
        const titleEl = card.querySelector('.moment-card__title');
        if (!titleEl) return;
        card.style.display = !q || titleEl.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    };
    const submit = q => {
      if (!q) return;
      navHash(`#/search?q=${encodeURIComponent(q)}`);
    };

    input.addEventListener('input', filter);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') submit(input.value.trim());
    });

    // 路由切换后清掉遗留的过滤词，否则新列表会被上一次的关键词莫名藏掉一半
    window.addEventListener('hashchange', () => { input.value = ''; });

    // 移动端搜索框在抽屉里，本地过滤的结果被抽屉遮住看不见，所以只做全站搜索
    const mobileInput = document.getElementById('mobileSearchInput');
    if (mobileInput) {
      mobileInput.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const q = mobileInput.value.trim();
        if (!q) return;
        mobileInput.blur();
        submit(q);
        this._closeMobileMenu();
      });
    }
  }

  // ── 移动端菜单 ─────────────────────────────────────────
  _bindMobileMenu() {
    // 路由变化时自动关闭
    window.addEventListener('hashchange', () => this._closeMobileMenu());

    // 窗口放大到桌面宽度时抽屉会被 CSS 隐藏，但滚动锁还在 —— 主动关掉
    window.addEventListener('resize', () => {
      if (window.innerWidth > 768) this._closeMobileMenu();
    });

    this._bindGlobalKeys();
  }

  // ── 全局键盘：ESC 逐层关闭 + 照片灯箱左右翻页 ────────────
  _bindGlobalKeys() {
    document.addEventListener('keydown', e => {
      const photoLb  = document.getElementById('photoLightbox');
      const imgLb    = document.getElementById('lightbox');
      const tokenM   = document.getElementById('tokenModal');
      const navPanel = document.getElementById('mobileNavPanel');
      const photoOpen = photoLb && photoLb.classList.contains('open');

      if (e.key === 'Escape') {
        // 从最上层往下关，一次只关一个
        if (photoOpen) { this._closeLb(); return; }
        if (imgLb && imgLb.classList.contains('lightbox--open')) { closeLightbox(); return; }
        if (tokenM && tokenM.style.display === 'flex') { closeTokenDialog(); return; }
        if (navPanel && navPanel.classList.contains('open')) { this._closeMobileMenu(); return; }
        return;
      }

      if (photoOpen) {
        if (e.key === 'ArrowLeft')  { e.preventDefault(); this._lbPrev(); }
        if (e.key === 'ArrowRight') { e.preventDefault(); this._lbNext(); }
      }
    });
  }

  _toggleMobileMenu() {
    const panel = document.getElementById('mobileNavPanel');
    if (!panel) return;
    if (panel.classList.contains('open')) this._closeMobileMenu();
    else this._openMobileMenu();
  }

  _openMobileMenu() {
    const panel    = document.getElementById('mobileNavPanel');
    const backdrop = document.getElementById('mobileNavBackdrop');
    const btn      = document.getElementById('mobileMenuBtn');
    if (!panel || panel.classList.contains('open')) return;
    panel.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    if (btn) { btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); }
    scrollLock.on();
  }

  _closeMobileMenu() {
    const panel    = document.getElementById('mobileNavPanel');
    const backdrop = document.getElementById('mobileNavBackdrop');
    const btn      = document.getElementById('mobileMenuBtn');
    if (!panel || !panel.classList.contains('open')) return;
    panel.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    if (btn) { btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    scrollLock.off();
  }

  // ── 绑定灯箱 ───────────────────────────────────────────
  _bindLightbox() {
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('lightbox__close')) closeLightbox(); });
  }

  // ── 加载侧边栏 ─────────────────────────────────────────
  async _loadSidebar() {
    // 用户 + 仓库信息（并发请求）
    try {
      const [user, repo] = await Promise.all([
        this.api.getUser(),
        this.api.getRepoInfo(),
      ]);
      const el = document.getElementById('sidebarRepo');
      if (el) {
        const bioHtml = user.bio
          ? `<p class="sidebar-card__bio">${escapeHtml(user.bio)}</p>`
          : '';
        const locationHtml = user.location
          ? `<span class="sidebar-card__meta"><span class="sidebar-meta-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg></span>${escapeHtml(user.location)}</span>`
          : '';
        const blogHtml = user.blog
          ? `<span class="sidebar-card__meta"><span class="sidebar-meta-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg></span><a href="${user.blog}" target="_blank" rel="noopener">${escapeHtml(user.blog.replace(/^https?:\/\//, ''))}</a></span>`
          : '';
        const fmt = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n ?? 0);
        el.innerHTML = `
          <a href="${user.html_url}" target="_blank" rel="noopener" class="sidebar-card__avatar-link">
            <img class="sidebar-card__avatar" src="${user.avatar_url}" alt="${user.login}">
          </a>
          <p class="sidebar-card__name">${escapeHtml(user.name || user.login)}</p>
          <p class="sidebar-card__handle">@${escapeHtml(user.login)}</p>
          ${bioHtml}
          <div class="sidebar-card__metas">
            ${locationHtml}
            ${blogHtml}
          </div>
          <div class="sidebar-card__stats">
            <a class="sidebar-stat" href="${user.html_url}?tab=followers" target="_blank" rel="noopener">
              <span class="sidebar-stat__num">${fmt(user.followers)}</span>
              <span class="sidebar-stat__label">关注者</span>
            </a>
            <a class="sidebar-stat" href="${user.html_url}?tab=repositories" target="_blank" rel="noopener">
              <span class="sidebar-stat__num">${fmt(user.public_repos)}</span>
              <span class="sidebar-stat__label">仓库</span>
            </a>
            <a class="sidebar-stat" href="${repo.html_url}/stargazers" target="_blank" rel="noopener">
              <span class="sidebar-stat__num">${fmt(repo.stargazers_count)}</span>
              <span class="sidebar-stat__label">Star</span>
            </a>
          </div>
          <a class="sidebar-card__github-btn" href="${repo.html_url}" target="_blank" rel="noopener">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
            GitHub 主页
          </a>`;
      }
    } catch {}

    // 分类列表
    const catEl = document.getElementById('sidebarCats');
    const SIDEBAR_ICONS = {
      article: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>`,
      image:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>`,
      think:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 006 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
      note:    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>`,
      link:    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
      music:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    };
    const ABOUT_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    const visibleCats = this.categories.filter(c => c.label !== 'music');
    if (catEl) {
      const HOME_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
      catEl.innerHTML =
        `<li><button class="cat-list__item" data-cat="all"
          onclick="navHash('#/')">
          <span class="cat-list__icon">${HOME_ICON}</span>
          <span class="cat-list__name">首页</span>
        </button></li>`
        + visibleCats.map(c => {
          const href = this._catHref(c);
          return `<li><button class="cat-list__item" data-cat="${c.label}"
            onclick="navTo('${href}')">
            <span class="cat-list__icon">${SIDEBAR_ICONS[c.label] || c.icon || ''}</span>
            <span class="cat-list__name">${c.name}</span>
          </button></li>`;
        }).join('')
        + `<li><button class="cat-list__item" data-cat="about"
            onclick="navHash('#/about')">
            <span class="cat-list__icon">${ABOUT_ICON}</span>
            <span class="cat-list__name">关于我</span>
          </button></li>`;
    }

    // ── 顶部导航图标（只插入一次）──
    const headerNav = document.getElementById('headerNav');
    if (headerNav && !headerNav.dataset.built) {
      headerNav.dataset.built = '1';
      visibleCats.forEach(c => {
        const href = this._catHref(c);
        const btn = document.createElement('button');
        btn.className = 'header__nav-item';
        btn.dataset.cat = c.label;
        btn.innerHTML = `${SIDEBAR_ICONS[c.label] || c.icon || ''}<span>${c.name}</span>`;
        btn.addEventListener('click', () => { navTo(href); });
        headerNav.appendChild(btn);
      });
      const aboutBtn = document.createElement('button');
      aboutBtn.className = 'header__nav-item';
      aboutBtn.dataset.cat = 'about';
      aboutBtn.innerHTML = `${ABOUT_ICON}<span>关于我</span>`;
      aboutBtn.addEventListener('click', () => { navHash('#/about'); });
      headerNav.appendChild(aboutBtn);
    }

    // ── 手机端导航图标（只插入一次）──
    const mobileNav = document.getElementById('mobileNavLinks');
    if (mobileNav && !mobileNav.dataset.built) {
      mobileNav.dataset.built = '1';
      visibleCats.forEach(c => {
        const href = this._catHref(c);
        const btn = document.createElement('button');
        btn.className = 'mobile-nav-item';
        btn.dataset.cat = c.label;
        btn.innerHTML = `${SIDEBAR_ICONS[c.label] || c.icon || ''} ${c.name}`;
        btn.onclick = () => { navTo(href); this._closeMobileMenu(); };
        mobileNav.appendChild(btn);
      });
      const aboutBtn = document.createElement('button');
      aboutBtn.className = 'mobile-nav-item';
      aboutBtn.dataset.cat = 'about';
      aboutBtn.innerHTML = `${ABOUT_ICON} 关于我`;
      aboutBtn.onclick = () => { navHash('#/about'); this._closeMobileMenu(); };
      mobileNav.appendChild(aboutBtn);
    }
  }

  // 极简模式滑动动画
  _slideMain(dir) {
    if (!document.documentElement.hasAttribute('data-minimal')) return;
    const main = document.getElementById('main');
    const cls = dir === 'right' ? 'slide-from-right' : 'slide-from-left';
    main.classList.remove('slide-from-right', 'slide-from-left');
    void main.offsetWidth;
    main.classList.add(cls);
    main.addEventListener('animationend', () => main.classList.remove(cls), { once: true });
  }

  // ── 显示列表页 ─────────────────────────────────────────
  async _showList(category) {
    this._slideMain('left');
    document.documentElement.removeAttribute('data-view');
    if (category === 'link')  { await this._showLinks();   return; }
    if (category === 'think') { await this._showTimeline(); return; }

    const main = document.getElementById('main');
    const cat = category ? this.categories.find(c => c.label === category) : null;
    {
      const name = this.activeTag ? this.activeTag : (cat ? cat.name : null);
      document.title = name ? `${name} - ${this._siteTitle()}` : this._siteTitle();
    }
    const tagSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`;
    const homeSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
    const titleIcon = cat ? `<span style="vertical-align:-2px">${CAT_ICONS[cat.label] || ''}</span>` : homeSvg;
    const tagIndicatorHtml = this.activeTag ? `
      <div class="tag-active-bar">
        <span class="tag-active-bar__label">${tagSvg} ${escapeHtml(this.activeTag)}</span>
        <button class="tag-active-bar__clear" onclick="app._selectTag(null)">✕ 清除筛选</button>
      </div>` : '';

    const imageToggleHtml = (category === 'image' && !this.activeTag) ? `
      <div class="minimal-img-bar">
        <button class="minimal-img-bar__btn" onclick="app._showImageGrid()">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
          全部图片
        </button>
      </div>` : '';

    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title">
          ${this.activeTag ? `${tagSvg} ${escapeHtml(this.activeTag)}` : `${titleIcon} ${cat ? cat.name : '首页'}`}
        </h1>
        <span class="section-header__sub" id="postCount"></span>
      </div>
      ${tagIndicatorHtml}
      ${imageToggleHtml}
      <div class="post-list" id="postList">${renderSkeletons(5)}</div>
      <div id="pagination"></div>`;

    try {
      // 分类改用菜单 id 查（覆盖「显式挂在该菜单」和「带该菜单绑定的标签」两种）；
      // 拿不到菜单 id 时退回老的按标签筛，静态站走的就是这条路径。
      const menu = category ? this._menuIdFor(category) : null;
      let label = menu ? null : (category || null);
      if (this.activeTag) label = label ? `${label},${this.activeTag}` : this.activeTag;

      const [issues, totalCount] = await Promise.all([
        this.api.getIssues({ page: this.page, perPage: CONFIG.postsPerPage, label, menu }),
        this.api.getTotalCount(label, menu),
      ]);
      this.lastIssuesCount = issues.length;
      // 优先使用 GitHub 返回的真实分页信息（不受本地过滤 PR 影响），缺失时才退回长度估算
      this.lastHasNext = issues._hasNextPage !== undefined
        ? issues._hasNextPage
        : issues.length >= CONFIG.postsPerPage;

      const listEl = document.getElementById('postList');
      if (!issues.length) {
        listEl.innerHTML = renderEmpty('暂无文章，赶快去 GitHub 创建 Issue 吧！');
        return;
      }

      listEl.innerHTML = issues.map(i => renderPostCard(i, this.categories)).join('');
      this._bindCardClicks(listEl);

      document.getElementById('postCount').textContent =
        totalCount != null ? `共 ${totalCount} 篇` : '';
      document.getElementById('pagination').innerHTML =
        renderPagination(this.page, this.lastHasNext, totalCount);
    } catch (e) {
      document.getElementById('postList').innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }
    if (this._syncDivider) setTimeout(this._syncDivider, 50);
  }

  // ── 卡片点击：整卡跳详情，但让卡内图片/链接各自生效 ──────
  // 卡片是 <article> 不是 <a>，所以额外补上键盘可达性（Tab 聚焦 + Enter/Space 打开）
  _bindCardClicks(container) {
    container.querySelectorAll('.moment-card').forEach(card => {
      card.setAttribute('role', 'link');
      card.setAttribute('tabindex', '0');
      const open = () => navHash(`#/post/${card.dataset.number}`);
      card.addEventListener('click', e => {
        // 点在图片、"+N"、照片墙链接或任意 <a> 上时，不跳详情
        if (e.target.closest('.moment-grid__item, .moment-grid__more, .moment-card__photos-link, a')) return;
        open();
      });
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });
  }

  // ── 思考时间线 ─────────────────────────────────────────
  async _showTimeline() {
    document.title = `${this.categories.find(c => c.label === 'think')?.name || '思考'} - ${this._siteTitle()}`;
    const cat   = this.categories.find(c => c.label === 'think');
    const color = cat ? cat.color : '#d73a49';
    const lbSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 006 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`;
    const main  = document.getElementById('main');

    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title">${lbSvg} ${cat ? cat.name : '思考'}</h1>
        <span class="section-header__sub" id="tlCount">加载中…</span>
      </div>
      <div class="timeline-list" id="timelineList" style="--tl-color:${color}">
        ${Array(5).fill('<div class="tl-skeleton"></div>').join('')}
      </div>`;

    try {
      let all = [], page = 1;
      while (page <= 5) {
        const batch = await this.api.getIssues({ page, perPage: 100, label: 'think', menu: this._menuIdFor('think') });
        all = all.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      const tlEl    = document.getElementById('timelineList');
      const countEl = document.getElementById('tlCount');
      if (!all.length) {
        tlEl.innerHTML = renderEmpty('暂无思考，去 GitHub 创建 Issue 开始记录吧！');
        if (countEl) countEl.textContent = '';
        return;
      }
      if (countEl) countEl.textContent = `共 ${all.length} 条`;
      tlEl.innerHTML = renderTimeline(all, this.categories);

      // ── 年/月 筛选栏 ──────────────────────────────────
      const ymMap = {};
      all.forEach(issue => {
        const d = new Date(issue.created_at);
        const y = String(d.getFullYear());
        const m = String(d.getMonth() + 1);
        if (!ymMap[y]) ymMap[y] = new Set();
        ymMap[y].add(m);
      });
      const years = Object.keys(ymMap).sort((a, b) => b - a);

      const filterEl = document.createElement('div');
      filterEl.className = 'tl-filter';
      filterEl.innerHTML = `
        <div class="tl-filter__years" id="tlYears">
          <button class="tl-filter__pill active" data-year="all">全部</button>
          ${years.map(y => `<button class="tl-filter__pill" data-year="${y}">${y}</button>`).join('')}
        </div>
        <div class="tl-filter__months" id="tlMonths"></div>`;
      tlEl.parentElement.insertBefore(filterEl, tlEl);

      let curYear = 'all', curMonth = 'all';
      const applyTlFilter = () => {
        tlEl.querySelectorAll('.tl-item').forEach(el => {
          const showY = curYear === 'all' || el.dataset.year === curYear;
          const showM = curMonth === 'all' || el.dataset.month === curMonth;
          el.style.display = (showY && showM) ? '' : 'none';
        });
      };

      filterEl.querySelector('#tlYears').addEventListener('click', e => {
        const btn = e.target.closest('.tl-filter__pill[data-year]');
        if (!btn) return;
        filterEl.querySelectorAll('#tlYears .tl-filter__pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        curYear = btn.dataset.year;
        curMonth = 'all';
        const monthsEl = filterEl.querySelector('#tlMonths');
        if (curYear === 'all') {
          monthsEl.innerHTML = '';
        } else {
          const months = [...ymMap[curYear]].sort((a, b) => a - b);
          monthsEl.innerHTML = `
            <button class="tl-filter__pill tl-filter__pill--sm active" data-month="all">全部</button>
            ${months.map(m => `<button class="tl-filter__pill tl-filter__pill--sm" data-month="${m}">${m}月</button>`).join('')}`;
          monthsEl.onclick = e2 => {
            const mb = e2.target.closest('.tl-filter__pill[data-month]');
            if (!mb) return;
            monthsEl.querySelectorAll('.tl-filter__pill').forEach(b => b.classList.remove('active'));
            mb.classList.add('active');
            curMonth = mb.dataset.month;
            applyTlFilter();
          };
        }
        applyTlFilter();
      });

      tlEl.querySelectorAll('.tl-item').forEach(el => {
        el.addEventListener('click', () => { navHash(`#/post/${el.dataset.number}`); });
      });
    } catch (e) {
      const tlEl = document.getElementById('timelineList');
      if (tlEl) tlEl.innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }
  }

  _selectTag(tag) {
    if (this.activeTag === tag) return;
    this.activeTag = tag;
    this.currentCategory = null;
    this.page = 1;
    navHash(tag ? `#/tag/${encodeURIComponent(tag)}` : '#/');
  }

  // ── 照片墙 ───────────────────────────────────────────
  async _showPhotos() {
    document.documentElement.removeAttribute('data-view');
    document.title = `照片墙 - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg> 照片墙</h1>
        <span class="section-header__sub" id="photoCount">加载中…</span>
      </div>
      <div class="album-bar" id="albumBar"></div>
      <div class="pw-grid" id="photoWall">
        ${Array(12).fill('<div class="pw-cell"><div class="pw-skeleton"></div></div>').join('')}
      </div>`;

    this._allPhotos = [];
    this._filteredPhotos = [];
    this._selectedYear = null;
    this._selectedMonth = null;
    this._lbIndex = 0;

    try {
      let page = 1, issues = [];
      while (true) {
        const batch = await this.api.getIssues({ page, perPage: 100, label: 'image', menu: this._menuIdFor('image') });
        issues = issues.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      issues.forEach(issue => {
        const d = new Date(issue.created_at);
        extractImages(issue.body || '').forEach(src => {
          this._allPhotos.push({
            src, title: issue.title,
            date: formatDate(issue.created_at),
            fullDate: formatFullDate(issue.created_at),
            issueUrl: issue.html_url,
            year: d.getFullYear(), month: d.getMonth() + 1,
            ts: d.getTime(),
          });
        });
      });

      // 后台相册里直接上传的照片，和文章正文里提取的合并到同一面墙
      (await loadAlbumPhotos()).forEach(p => this._allPhotos.push(p));
      this._allPhotos.sort((a, b) => b.ts - a.ts);

      this._filteredPhotos = [...this._allPhotos];
      this._buildAlbumBar();
      this._updatePhotoCount();
      this._renderPhotoWall();
    } catch (e) {
      document.getElementById('photoWall').innerHTML = renderEmpty('加载失败：' + e.message);
    }
  }

  // ── 极简图片九宫格 ──────────────────────────────────────
  async _showImageGrid() {
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="minimal-img-bar">
        <button class="minimal-img-bar__btn" onclick="app._showList('image')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
          文章列表
        </button>
        <span class="minimal-img-bar__count" id="imgGridCount"></span>
      </div>
      <div class="img-mosaic" id="imgMosaic">
        ${Array(9).fill('<div class="img-mosaic__cell img-mosaic__cell--skeleton"></div>').join('')}
      </div>`;

    try {
      let page = 1, issues = [];
      while (true) {
        const batch = await this.api.getIssues({ page, perPage: 100, label: 'image', menu: this._menuIdFor('image') });
        issues = issues.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      const imgs = [];
      issues.forEach(issue => {
        extractImages(issue.body || '').forEach(src => imgs.push({ src, title: issue.title }));
      });

      const countEl = document.getElementById('imgGridCount');
      if (countEl) countEl.textContent = `共 ${imgs.length} 张`;

      const mosaic = document.getElementById('imgMosaic');
      if (!imgs.length) { mosaic.innerHTML = '<p style="padding:20px 0;color:var(--text-muted)">暂无图片</p>'; return; }

      mosaic.innerHTML = imgs.map(img => `
        <div class="img-mosaic__cell" data-lb-src="${escapeHtml(img.src)}">
          <img src="${escapeHtml(compressImg(img.src, 300))}" alt="${escapeHtml(img.title)}" loading="lazy">
        </div>`).join('');
    } catch (e) {
      const mosaic = document.getElementById('imgMosaic');
      if (mosaic) mosaic.innerHTML = `<p style="color:var(--text-muted)">⚠️ ${e.message}</p>`;
    }
  }

  _buildAlbumBar() {
    const bar = document.getElementById('albumBar');
    if (!bar) return;
    const years = [...new Set(this._allPhotos.map(p => p.year))].sort((a, b) => b - a);
    const months = this._selectedYear
      ? [...new Set(this._allPhotos.filter(p => p.year === this._selectedYear).map(p => p.month))].sort((a, b) => a - b)
      : [];

    const yearChips = `
      <button class="album-chip ${!this._selectedYear ? 'album-chip--active' : ''}" onclick="app._selectYear(null)">全部</button>
      ${years.map(y => `<button class="album-chip ${this._selectedYear === y ? 'album-chip--active' : ''}" onclick="app._selectYear(${y})">${y}</button>`).join('')}`;

    const monthRow = months.length > 1 ? `
      <div class="month-bar">
        <button class="album-chip album-chip--sm ${!this._selectedMonth ? 'album-chip--active' : ''}" onclick="app._selectMonth(null)">全部</button>
        ${months.map(m => `<button class="album-chip album-chip--sm ${this._selectedMonth === m ? 'album-chip--active' : ''}" onclick="app._selectMonth(${m})">${m}月</button>`).join('')}
      </div>` : '';

    bar.innerHTML = `<div class="year-bar">${yearChips}</div>${monthRow}`;
  }

  _selectYear(y) { this._selectedYear = y; this._selectedMonth = null; this._buildAlbumBar(); this._applyPhotoFilter(); }
  _selectMonth(m) { this._selectedMonth = m; this._buildAlbumBar(); this._applyPhotoFilter(); }

  _applyPhotoFilter() {
    this._filteredPhotos = this._allPhotos.filter(p => {
      if (this._selectedYear && p.year !== this._selectedYear) return false;
      if (this._selectedMonth && p.month !== this._selectedMonth) return false;
      return true;
    });
    this._updatePhotoCount();
    this._renderPhotoWall();
  }

  _updatePhotoCount() {
    const el = document.getElementById('photoCount');
    if (!el) return;
    const t = this._allPhotos.length, c = this._filteredPhotos.length;
    el.textContent = c < t ? `${c} / ${t} 张` : `共 ${t} 张`;
  }

  _renderPhotoWall() {
    const wall = document.getElementById('photoWall');
    if (!this._filteredPhotos.length) { wall.innerHTML = renderEmpty('暂无图片'); return; }
    wall.innerHTML = this._filteredPhotos.map((p, i) => `
      <div class="pw-cell" onclick="app._openLb(${i})" title="${escapeHtml(p.title)}">
        <div class="pw-skeleton"></div>
        <img class="pw-img" src="${compressImg(p.src, 400)}" alt="${escapeHtml(p.title)}"
          loading="lazy" onload="this.classList.add('loaded')" onerror="this.parentElement.style.display='none'">
        <div class="pw-title-bar"><span class="pw-title">${escapeHtml(p.title)}</span></div>
        <div class="pw-date-bar"><span class="pw-date">${p.date}</span></div>
      </div>`).join('');
  }

  _openLb(i) {
    const el = document.getElementById('photoLightbox');
    if (!el || el.classList.contains('open')) return;
    this._lbIndex = i; this._showLb();
    el.classList.add('open');
    scrollLock.on();
  }
  _showLb() {
    const p = this._filteredPhotos[this._lbIndex]; if (!p) return;
    document.getElementById('lbImg').src = p.src;
    document.getElementById('lbTitle').textContent = p.title;
    document.getElementById('lbMeta').innerHTML = `${p.fullDate} · <a href="${p.issueUrl}" target="_blank">GitHub</a>`;
    document.getElementById('lbCounter').textContent = `${this._lbIndex + 1} / ${this._filteredPhotos.length}`;
  }
  _closeLb() {
    const el = document.getElementById('photoLightbox');
    if (!el || !el.classList.contains('open')) return;
    el.classList.remove('open');
    scrollLock.off();
  }
  _lbPrev() {
    const n = this._filteredPhotos ? this._filteredPhotos.length : 0;
    if (n < 2) return;
    this._lbIndex = (this._lbIndex - 1 + n) % n; this._showLb();
  }
  _lbNext() {
    const n = this._filteredPhotos ? this._filteredPhotos.length : 0;
    if (n < 2) return;
    this._lbIndex = (this._lbIndex + 1) % n; this._showLb();
  }

  // 手机端照片灯箱左右滑动切换（只在灯箱打开时生效）
  _bindLbSwipe() {
    const el = document.getElementById('photoLightbox');
    if (!el || el.dataset.swipe) return;
    el.dataset.swipe = '1';
    let x0 = null, y0 = null;
    el.addEventListener('touchstart', e => {
      const t = e.changedTouches[0]; x0 = t.clientX; y0 = t.clientY;
    }, { passive: true });
    el.addEventListener('touchend', e => {
      if (x0 === null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = y0 = null;
      // 横向位移足够大、且明显比纵向大，才算翻页（避免和滚动/关闭手势打架）
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx > 0) this._lbPrev(); else this._lbNext();
    }, { passive: true });
  }

  // ── 显示收藏链接页（含主题标签） ──────────────────────
  async _showLinks() {
    document.title = `${this.categories.find(c => c.label === 'link')?.name || '链接'} - ${this._siteTitle()}`;
    const COLORS = ['#3b82f6','#8b5cf6','#06b6d4','#10b981','#f59e0b','#ef4444','#ec4899','#6366f1','#14b8a6','#f97316'];
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg> 收藏链接</h1>
        <span class="section-header__sub" id="linkCount"></span>
      </div>
      <div id="linksList" class="links-grid-pc">${renderSkeletons(3)}</div>
      <div id="tagsSection" style="margin-top:28px"></div>`;

    // ── 收藏链接 ──
    try {
      let allIssues = [], page = 1;
      while (true) {
        const batch = await this.api.getIssues({ page, perPage: 100, label: 'link', menu: this._menuIdFor('link') });
        allIssues = allIssues.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      const el = document.getElementById('linksList');
      if (!allIssues.length) {
        el.innerHTML = renderEmpty('暂无收藏链接');
      } else {
        document.getElementById('linkCount').textContent = `共 ${allIssues.length} 个`;
        el.innerHTML = allIssues.map((issue, idx) => {
          const body = (issue.body || '').trim();
          const urlM = body.match(/(https?:\/\/|www\.)[^\s<>"'\]]+/);
          let url = urlM ? urlM[0] : '';
          if (url.startsWith('www.')) url = 'https://' + url;
          if (!url) url = issue.html_url;
          let host = '';
          try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
          const color = COLORS[idx % COLORS.length];
          const letter = escapeHtml(issue.title.charAt(0).toUpperCase());
          // 站点图标：DuckDuckGo favicon 经 wsrv.nl 代理压缩，失败时回退首字母
          const fav = host
            ? `https://wsrv.nl/?url=${encodeURIComponent('https://icons.duckduckgo.com/ip3/' + host + '.ico')}&w=64&output=webp`
            : '';
          return `<a class="lk" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="--lk-color:${color}" title="${escapeHtml(issue.title)}">
            <span class="lk__ico">
              <span class="lk__letter">${letter}</span>
              ${fav ? `<img class="lk__fav" src="${fav}" alt="" loading="lazy" onload="this.classList.add('ok')" onerror="this.remove()">` : ''}
            </span>
            <span class="lk__body">
              <span class="lk__name">${escapeHtml(issue.title)}</span>
              ${host ? `<span class="lk__host">${escapeHtml(host)}</span>` : ''}
            </span>
            <svg class="lk__arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="8 7 17 7 17 16"/></svg>
          </a>`;
        }).join('');
      }
    } catch (e) {
      const el = document.getElementById('linksList');
      if (el) el.innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }

    // ── 主题标签（从已有 repoTags 取，不重复请求）──
    this._renderTagsSection();
  }

  // 在链接页主内容区渲染主题标签区块
  _renderTagsSection() {
    const sec = document.getElementById('tagsSection');
    if (!sec) return;

    // repoTags 还未加载完时稍后重试
    if (!this.repoTags || !this.repoTags.length) {
      sec.innerHTML = '';
      return;
    }

    sec.innerHTML = `
      <div class="section-header" style="margin-bottom:12px">
        <h2 class="section-header__title" style="font-size:1.1rem"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg> 主题标签</h2>
        <span class="section-header__sub">${this.repoTags.length} 个</span>
      </div>
      <div class="tags-grid-pc">
        ${this.repoTags.map(t => {
          const color = '#' + t.color;
          const count = t.count >= 100 ? '99+' : t.count;
          return `<button class="tag-pc" data-tag-name="${escapeHtml(t.name)}"
            style="--tc:${color}">
            <span class="tag-pc__name">${escapeHtml(t.name)}</span>
            <span class="tag-pc__count">${count}</span>
          </button>`;
        }).join('')}
      </div>`;

    sec.querySelectorAll('.tag-pc').forEach(btn => {
      btn.addEventListener('click', () => this._selectTag(btn.dataset.tagName));
    });
  }

  // ── 关于我（独立页面版式，非文章详情）────────────────────
  async _showAbout() {
    document.documentElement.setAttribute('data-view','post');
    this._setActiveNav('about');
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> 关于我</h1>
      </div>
      <div id="postContent">${renderSkeletons(1)}</div>`;
    try {
      const issues = await this.api.getIssues({ label: 'about', perPage: 1 });
      if (!issues || issues.length === 0) {
        document.getElementById('postContent').innerHTML = `<div class="error-msg">暂无关于我的内容</div>`;
        return;
      }
      document.getElementById('postContent').innerHTML = renderAboutPage(issues[0]);
      if (typeof hljs !== 'undefined') {
        document.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
      }
      document.title = `关于我 - ${this._siteTitle()}`;
    } catch (e) {
      document.getElementById('postContent').innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }
  }

  // ── 显示文章详情 ───────────────────────────────────────
  async _showPost(number) {
    this._slideMain('right');
    document.documentElement.setAttribute('data-view','post');
    const main = document.getElementById('main');
    main.innerHTML = `
      <button class="back-btn" onclick="history.back()">← 返回列表</button>
      <div id="postContent">${renderSkeletons(1)}</div>`;

    try {
      const issue = await this.api.getIssue(number);
      document.getElementById('postContent').innerHTML = renderPostDetail(issue, this.categories);
      // 代码高亮
      if (typeof hljs !== 'undefined') {
        document.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
      }
      // 更新页面标题
      document.title = `${issue.title} - ${this._siteTitle()}`;
    } catch (e) {
      document.getElementById('postContent').innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }
  }

  // ── 显示搜索结果 ───────────────────────────────────────
  async _showSearch(query) {
    if (!query) { navHash('#/'); return; }
    document.documentElement.removeAttribute('data-view');
    document.title = `搜索：${query} - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> 搜索：${escapeHtml(query)}</h1>
      </div>
      <div class="post-list" id="postList">${renderSkeletons(4)}</div>`;

    try {
      const { items, total } = await this.api.searchIssues(query);
      const listEl = document.getElementById('postList');
      if (!items.length) {
        listEl.innerHTML = renderEmpty(`未找到 "${escapeHtml(query)}" 相关内容`);
        return;
      }
      listEl.innerHTML = items.map(i => renderPostCard(i, this.categories)).join('');
      this._bindCardClicks(listEl);
    } catch (e) {
      document.getElementById('postList').innerHTML = `<div class="error-msg">⚠️ ${e.message}</div>`;
    }
  }

  // ── 翻页 ───────────────────────────────────────────────
  // 当前列表视图的基础路径（翻页时拼上 ?page=N）
  _listBasePath() {
    if (this.activeTag) return `#/tag/${encodeURIComponent(this.activeTag)}`;
    if (this.currentCategory) return `#/category/${this.currentCategory}`;
    return '#/';
  }

  _gotoPage(n) {
    const base = this._listBasePath();
    navHash(n <= 1 ? base : `${base}?page=${n}`);
  }

  prevPage() {
    if (this.page <= 1) return;
    this._gotoPage(this.page - 1);
  }

  nextPage() {
    if (!this.lastHasNext) return;
    this._gotoPage(this.page + 1);
  }

}

// ── 启动 ───────────────────────────────────────────────────
let app;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

document.addEventListener('DOMContentLoaded', () => {
  if (!CONFIG.owner || CONFIG.owner === 'your-username') {
    document.getElementById('main').innerHTML = `
      <div class="error-msg" style="padding:32px 28px;text-align:center;font-size:1rem">
        <p style="font-size:2rem;margin-bottom:12px">⚙️</p>
        <p><strong>请先配置 config.js</strong></p>
        <p style="margin-top:8px;font-size:.875rem">设置 <code>owner</code>（GitHub 用户名）和 <code>repo</code>（仓库名）后刷新页面</p>
      </div>`;
    return;
  }
  app = new App();
});

// ── Toast 工具 ─────────────────────────────────────────────
function showToast(msg, duration = 2500) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('toast--show');
  setTimeout(() => t.classList.remove('toast--show'), duration);
}
