/**
 * Z-BLOG Desktop App
 * Hash 路由 SPA：#/  #/post/123  #/category/article  #/search?q=xxx
 */

function navHash(hash) {
  if (location.hash === hash) return;
  history.pushState(null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

class App {
  constructor() {
    this.api = new ZApi(CONFIG);
    this.categories = CONFIG.categories;
    this.page = 1;
    this.currentCategory = null;
    this.activeTag = null;     // 当前激活的标签筛选
    this._init();
  }

  // ── 初始化 ─────────────────────────────────────────────
  async _init() {
    initMarked();
    this._initTheme();
    this._initColor();
    this._renderBeian();
    this._bindSearch();
    this._bindGlobalKeys();
    this._bindLightbox();
    this._bindLbSwipe();
    this.auth = new BlogAuth(this.api, () => this._route());
    window.addEventListener('hashchange', () => this._route());
    document.addEventListener('click', e => this._onDocClick(e));
    await this._loadSiteConfig();
    this._renderNav();
    this._route();
    this.auth.init(this.authConfig);
    // 公告有就挂一条横幅，没有就当无事发生，都不该拖住首屏
    this._loadAnnouncement();
  }

  /**
   * 站点公告：顶栏下面一条可关闭的横幅，显示挂着的最新一条。
   *
   * 关掉的记在 localStorage 里，按公告 id 记 —— 记「关过」而不是「关过一次」，
   * 站长发了新的一条，读者还是会看见；同一条关掉就不再烦人。
   * 请求失败、没有公告、这条已经关过，三种情况都是「不渲染」，不报错。
   */
  async _loadAnnouncement() {
    const bar = document.getElementById('announceBar');
    if (!bar || !CONFIG.apiBase) return;

    let a = null;
    try {
      const base = CONFIG.apiBase.replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/announcement`);
      if (!res.ok) return;
      a = (await res.json()).announcement;
    } catch (e) { return; }

    if (!a || !a.title) return;
    if (this._announceDismissed(a.id)) return;

    bar.innerHTML = `
      <div class="announce__inner">
        <svg class="announce__ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>
        <div class="announce__text">
          <span class="announce__title">${escapeHtml(a.title)}</span>
          ${a.body ? `<span class="announce__body">${escapeHtml(a.body)}</span>` : ''}
        </div>
        <button class="announce__close" type="button" aria-label="关闭公告">×</button>
      </div>`;
    bar.hidden = false;

    bar.querySelector('.announce__close').addEventListener('click', () => {
      bar.hidden = true;
      this._dismissAnnounce(a.id);
    });
  }

  /** localStorage 不可用（隐私模式、禁了站点数据）时当作「没关过」，照常显示 */
  _announceDismissed(id) {
    try {
      return localStorage.getItem('zblog.announce.dismissed') === String(id);
    } catch (e) { return false; }
  }
  _dismissAnnounce(id) {
    try {
      localStorage.setItem('zblog.announce.dismissed', String(id));
    } catch (e) { /* 存不了就下次再显示一遍，不是什么大事 */ }
  }

  /**
   * 导航菜单、站长信息、备案号都以后台配置为准。
   *
   * 接口拿不到时静默回退到 config.js 里写死的
   * categories —— 导航是骨架，不该因为一次请求失败就整站白屏。
   */
  async _loadSiteConfig() {
    if (!CONFIG.apiBase) return;

    try {
      const base = CONFIG.apiBase.replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/config`);
      if (!res.ok) return;

      const data = await res.json();
      this.authConfig = data.auth;

      if (Array.isArray(data.menus) && data.menus.length) {
        this.categories = data.menus.map(m => ({
          // 'label' 之外的类型没有对应标签，用 title 占位当 data-cat 的键
          label: m.kind === 'label' ? m.target : m.title,
          // 内置单色图标按【target】查，不按 label：page/link 类型的 label 是
          // 标题，站长一改名图标就掉回 emoji 了。target 不会因为改名而变。
          iconKey: m.target,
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

      // 备案号以后台填的为准，config.js 里那份只是没有后端时的兜底。
      // 三项都空就不覆盖 —— 站长还没在后台填过时，静态配置里可能是有值的
      if (data.beian && (data.beian.icp || data.beian.police)) {
        CONFIG.beian = data.beian;
        this._renderBeian();
      }

      // ── 空间同步 ──────────────────────────────────────────
      // URL 没有 ?u= 时 CONFIG.space 是空字符串，此时用服务端判定的空间
      // （站长自己登录 → 站长 login，注册用户登录 → 他的 login）。
      // 这样文章和照片只展示当前空间主人的内容，不会把所有人的混在一起。
      if (!CONFIG.space && data.space) {
        CONFIG.space = data.space;
        this.api.space = data.space;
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
    // 「关于我」不再走搭建页，改由个人资料渲染的资料卡（#/about）——
    // 早年 V13 预置的那条「关于我」菜单是 kind=page、target=about，
    // 这里把它重定向到资料卡，不再依赖那张搭建页存在。
    if (c.pageSlug === 'about') return '#/about';
    if (c.pageSlug) return `#/p/${encodeURIComponent(c.pageSlug)}`;
    if (c.label === 'link') return '#/links';
    if (c.label === 'music') return '#/music';
    return c.label === 'image' ? '#/photos' : `#/category/${encodeURIComponent(c.label)}`;
  }

  /**
   * 某个分类对应的菜单 id，配置里查不到时返回 null。
   *
   * 路由里带的仍然是标签名（`#/category/article`），旧链接才不会失效；
   * 菜单 id 在这里现查，只作为查询参数补充上去。
   */
  _menuIdFor(label) {
    const hit = (this.categories || []).find(c => c.label === label);
    return hit && hit.menuId ? hit.menuId : null;
  }

  _renderNav() {
    const nav = document.getElementById('blogNav');
    const links = new Map([['#/', '首页']]);
    for (const category of this.categories) {
      let href = this._catHref(category);
      if (!/^(?:#|\/|[a-z][a-z\d+.-]*:)/i.test(href)) href = 'https://' + href;
      if (/^(?:#|\/|https?:\/\/)/i.test(href) && !links.has(href)) {
        links.set(href, href === '#/photos' ? '相册' : category.name);
      }
    }
    for (const [href, name] of [['#/photos', '相册'], ['#/tags', '标签'], ['#/links', '链接'], ['#/about', '关于']]) {
      if (!links.has(href)) links.set(href, name);
    }
    nav.replaceChildren(...Array.from(links, ([href, name]) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = name;
      return link;
    }));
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
    /* 明暗直接换，不要过渡：先掐掉全站过渡，改完强制一次重排把新色值落地，
       再把类摘掉 —— 过渡只在这一帧失效，hover 反馈照常。 */
    html.classList.add('theme-instant');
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
    void html.offsetWidth;          // 强制重排：新色值在"无过渡"状态下落地
    html.classList.remove('theme-instant');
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
  //
  // 渲染在 js/beian.js 里，门户和照片墙用的是同一份 —— 备案查询的地址
  // 变过一次（www.beian.gov.cn → beian.mps.gov.cn），三处各写一份必漏。
  _renderBeian() {
    window.ZBeian.render('footerBeian', CONFIG.beian);
  }

  // ── 主题色 ─────────────────────────────────────────────
  _PRESETS = [
    '#1A1A1A','#334155','#4A90D9','#0EA5E9',
    '#10B981','#14B8A6','#8B5CF6','#6366F1',
    '#EC4899','#F43F5E','#F97316','#F59E0B',
  ];
  _DEFAULT_COLOR = '#385564';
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
    // --primary-rgb 得跟着走：旧内核（Chrome < 111）没有 color-mix，
    // 巨幕光球一类「主色带透明度」的兜底走的是 rgba(var(--primary-rgb), a)，
    // 不同步的话换了主色，那几处还停在旧色上。
    const n = parseInt(hex.replace('#', ''), 16);
    document.documentElement.style.setProperty(
      '--primary-rgb', [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].join(', '));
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
    const categoryNames = new Set([...this.categories.map(c => c.label), 'about']);
    const tags = new Map();
    for (let page = 1; ; page++) {
      const issues = await this.api.getPosts({ page, perPage: 100 });
      for (const issue of issues) {
        for (const label of issue.labels || []) {
          if (categoryNames.has(label.name)) continue;
          const tag = tags.get(label.name) || { name: label.name, count: 0 };
          tag.count++;
          tags.set(label.name, tag);
        }
      }
      if (!issues._hasNextPage || issues.length === 0) break;
    }
    return [...tags.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
  }

  // ── 路由 ───────────────────────────────────────────────
  _route() {
    const hash = location.hash || '#/';
    const [path, query] = hash.slice(1).split('?');
    const parts = path.split('/').filter(Boolean);
    // 页码写在 hash 的 ?page= 上，这样翻页可被前进/后退和刷新正确还原
    const pageNum = Math.max(1, parseInt(new URLSearchParams(query).get('page'), 10) || 1);
    const navPath = { '/category/link': '/links', '/category/music': '/music' }[path] || path;
    const activeHref = parts[0] === 'tag' ? '#/tags' : '#' + navPath;
    document.querySelectorAll('#blogNav a').forEach(link => {
      if (link.getAttribute('href') === activeHref) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.documentElement.removeAttribute('data-feed');
    document.documentElement.removeAttribute('data-view');
    if (navPath !== '/music') hideBlogMusic();
    this.page = pageNum;
    this.activeTag = parts[0] === 'tag' && parts[1] ? decodeURIComponent(parts[1]) : null;
    this.currentCategory = parts[0] === 'category' && parts[1] ? decodeURIComponent(parts[1]) : null;

    if (parts[0] === 'about') {
      this._routeAbout();
    } else if (parts[0] === 'p' && parts[1]) {
      this._showBuiltPage(decodeURIComponent(parts[1]));
    } else if (parts[0] === 'post' && parts[1]) {
      this._showPost(parseInt(parts[1], 10), new URLSearchParams(query).get('section') === 'comments');
    } else if (navPath === '/links') {
      this._showLinks();
    } else if (navPath === '/music') {
      this._showMusic();
    } else if (navPath === '/photos') {
      this._showPhotos();
    } else if (parts[0] === 'tags') {
      this._showTags();
    } else if (parts[0] === 'search') {
      this._showSearch(new URLSearchParams(query).get('q') || '');
    } else {
      this._showList(this.currentCategory);
    }
  }

  // ── 搭建出来的页面 ─────────────────────────────────────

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
    main.innerHTML = '<div id="builtPage">' + renderSkeletons(3) + '</div>';
    const content = main.firstElementChild;

    if (!CONFIG.apiBase) {
      // 静态站没有后端，页面数据无从取起
      content.innerHTML = renderEmpty('这个页面需要自建后端才能显示');
      return;
    }

    try {
      const base = CONFIG.apiBase.replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/pages/${encodeURIComponent(slug)}`);
      if (!content.isConnected) return;

      if (!res.ok) {
        content.innerHTML = renderEmpty(res.status === 404 ? '页面不存在或还没发布' : `加载失败（${res.status}）`);
        return;
      }

      const page = await res.json();
      const html = await renderBlocks(parseLayout(page.layout), {
        api: this.api,
        categories: this.categories,
        profile: this.profile,
      });

      if (!content.isConnected) return;
      document.title = slug === 'home' ? this._siteTitle() : `${page.title} - ${this._siteTitle()}`;
      content.innerHTML = html || renderEmpty('这个页面还没有任何区块');
    } catch (e) {
      if (content.isConnected) content.innerHTML = renderEmpty('加载失败：' + escapeHtml(e.message));
    }
  }

  // ── 绑定搜索 ───────────────────────────────────────────
  // 输入 = 即时过滤当前页（快速定位），回车 = 走接口搜索全站
  _bindSearch() {
    const input = document.getElementById('searchInput');
    if (!input) return;

    const filter = () => {
      const q = input.value.trim().toLowerCase();
      const listEl = document.getElementById('postList');
      if (!listEl) return;
      const rows = listEl.querySelectorAll('.post-row');
      if (!rows.length) return;

      let shown = 0;
      rows.forEach(row => {
        const title = row.querySelector('.post-row__title').textContent.toLowerCase();
        const hit = title.includes(q);
        row.hidden = !hit;
        if (hit) shown++;
      });

      /* 过滤是「在当前这一页里就地找」，跟分页/总数不是一回事：
         过滤期间把「共 N 篇」换成筛出的条数、把分页条收起来，
         否则会出现「只剩 1 条却写着共 3 篇、还带着翻页」的自相矛盾。
         一条都不剩时得给句话 —— 以前是整片空白，像页面挂了。 */
      const countEl = document.getElementById('postCount');
      if (countEl) {
        if (this._countText == null) this._countText = countEl.textContent;
        countEl.textContent = q ? `筛出 ${shown} 篇` : this._countText;
      }
      const pager = document.getElementById('pagination');
      if (pager) pager.hidden = !!q;

      let empty = document.getElementById('filterEmpty');
      if (q && !shown) {
        if (!empty) {
          empty = document.createElement('div');
          empty.id = 'filterEmpty';
          empty.className = 'filter-empty';
          listEl.appendChild(empty);
        }
        empty.hidden = false;
        empty.innerHTML = `本页没有匹配「${escapeHtml(input.value.trim())}」的内容。<br>按 <kbd>Enter</kbd> 搜索全站。`;
      } else if (empty) {
        empty.hidden = true;
      }
    };
    const submit = q => {
      if (!q) return;
      navHash(`#/search?q=${encodeURIComponent(q)}`);
    };

    input.addEventListener('input', filter);
    document.getElementById('blogSearch').addEventListener('submit', e => {
      e.preventDefault();
      submit(input.value.trim());
    });

    // 路由切换后清掉遗留的过滤词，否则新列表会被上一次的关键词莫名藏掉一半
    window.addEventListener('hashchange', () => {
      input.value = location.hash.startsWith('#/search?') ? new URLSearchParams(location.hash.split('?')[1]).get('q') || '' : '';
      this._countText = null;
      const pager = document.getElementById('pagination');
      if (pager) pager.hidden = false;
      const empty = document.getElementById('filterEmpty');
      if (empty) empty.hidden = true;
    });
    if (location.hash.startsWith('#/search?')) {
      input.value = new URLSearchParams(location.hash.split('?')[1]).get('q') || '';
    }
  }

  // ── 全局键盘：ESC 逐层关闭 + 照片灯箱左右翻页 ────────────
  _bindGlobalKeys() {
    document.addEventListener('keydown', e => {
      const photoLb  = document.getElementById('photoLightbox');
      const imgLb    = document.getElementById('lightbox');
      const tokenM   = document.getElementById('tokenModal');
      const photoOpen = photoLb && photoLb.classList.contains('open');

      if (e.key === 'Escape') {
        // 从最上层往下关，一次只关一个
        if (photoOpen) { this._closeLb(); return; }
        if (imgLb && imgLb.classList.contains('lightbox--open')) { closeLightbox(); return; }
        if (tokenM && tokenM.style.display === 'flex') { closeTokenDialog(); return; }
        return;
      }

      if (photoOpen) {
        if (e.key === 'ArrowLeft')  { e.preventDefault(); this._lbPrev(); }
        if (e.key === 'ArrowRight') { e.preventDefault(); this._lbNext(); }
      }
    });
  }

  // ── 绑定灯箱 ───────────────────────────────────────────
  _bindLightbox() {
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('lightbox__close')) closeLightbox(); });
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
    if (category === 'think') { await this._showTimeline(); return; }
    document.documentElement.setAttribute('data-feed', '');

    const main = document.getElementById('main');
    const cat = this.categories.find(c => c.label === category);
    const name = this.activeTag || cat?.name;
    const intro = !category && !this.activeTag && this.page === 1
      ? `<div class="blog-intro"><h1>Z-BLOG</h1>${this.profile?.bio ? `<p>${escapeHtml(this.profile.bio)}</p>` : ''}</div>`
      : '';
    document.title = name ? `${name} - ${this._siteTitle()}` : this._siteTitle();
    main.innerHTML = `
      ${intro}
      <div class="section-header${name ? '' : ' section-header--visually-hidden'}">
        ${intro ? '' : `<h1 class="section-header__title">${escapeHtml(name || '文章')}</h1>`}
        <span class="section-header__sub" id="postCount"></span>
      </div>
      <div class="post-list" id="postList">${renderPostListLoading()}</div>
      <div id="pagination"></div>`;

    const listEl = document.getElementById('postList');
    const page = this.page;
    try {
      // 分类改用菜单 id 查（覆盖「显式挂在该菜单」和「带该菜单绑定的标签」两种）；
      // 拿不到菜单 id 时退回老的按标签筛，静态站走的就是这条路径。
      const menu = category ? this._menuIdFor(category) : null;
      let label = menu ? null : (category || null);
      if (this.activeTag) label = label ? `${label},${this.activeTag}` : this.activeTag;

      // 列表响应里本来就带着 total（挂在数组的 _total 上），再单独发一个
      // perPage=1 的计数请求纯属重复；拿不到才退回去问一次。
      const issues = await this.api.getPosts({ page, perPage: CONFIG.postsPerPage, label, menu });
      const totalCount = issues._total != null
        ? issues._total
        : await this.api.getTotalCount(label, menu);
      if (!listEl.isConnected) return;
      // 优先用接口给的 hasNext，缺失时才退回按长度估算
      this.lastHasNext = issues._hasNextPage !== undefined
        ? issues._hasNextPage
        : issues.length >= CONFIG.postsPerPage;

      if (!issues.length) {
        listEl.innerHTML = renderEmpty('还没有文章。登录后进后台就能写第一篇。');
        return;
      }

      listEl.innerHTML = issues.map(renderPostRow).join('');

      document.getElementById('postCount').textContent =
        totalCount != null ? `共 ${totalCount} 篇` : '';
      document.getElementById('pagination').innerHTML =
        this.page > 1 || this.lastHasNext ? renderPagination(this.page, this.lastHasNext, totalCount) : '';
    } catch (e) {
      if (listEl.isConnected) listEl.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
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
      <div class="post-list" id="timelineList" style="--tl-color:${color}">
        ${renderPostListLoading()}
      </div>`;

    const tlEl = document.getElementById('timelineList');
    const countEl = document.getElementById('tlCount');
    try {
      // 和文章列表用同一条规则：菜单 id 拿得到就【只】按菜单查。
      // menu 查询本身就是「显式挂在该菜单 或 带该菜单的标签」的并集，
      // 再 and 一个 label 会把整个条件塌缩成「必须打了这个标签」——
      // 于是在后台只勾了菜单、没手打标签的文章一篇都出不来。
      const thinkMenu = this._menuIdFor('think');
      let all = [], page = 1;
      while (page <= 5) {
        const batch = await this.api.getPosts({ page, perPage: 100, label: thinkMenu ? null : 'think', menu: thinkMenu });
        all = all.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      if (!tlEl.isConnected) return;
      if (!all.length) {
        tlEl.innerHTML = renderEmpty('还没有记录。在后台写一篇并归到「思考」菜单就会出现在这里。');
        if (countEl) countEl.textContent = '';
        return;
      }
      if (countEl) countEl.textContent = `共 ${all.length} 条`;
      tlEl.innerHTML = renderTimeline(all);

      // ── 年/月 筛选栏 ──────────────────────────────────
      const ymMap = {};
      all.forEach(issue => {
        const d = new Date(issue.createdAt);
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
        tlEl.querySelectorAll('.post-row-group').forEach(el => {
          const showY = curYear === 'all' || el.dataset.year === curYear;
          const showM = curMonth === 'all' || el.dataset.month === curMonth;
          el.hidden = !(showY && showM);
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

    } catch (e) {
      if (tlEl.isConnected) tlEl.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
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

    const wall = main.querySelector('#photoWall');
    this._filteredPhotos = [];
    this._selectedYear = null;
    this._selectedMonth = null;
    this._lbIndex = 0;

    try {
      // 【所有】文章里的图，不再只看带 image 标签的那些。
      //
      // 和相册应用（js/photos.js）取的是同一批数据 —— 两个入口指向同一面墙，
      // 一边比另一边少一半图，那是 bug 不是特性。要求站长为了让图进相册
      // 就给文章打上 image 标签，也是让展示需求反过来绑架内容分类。
      // syncPhotos 的过滤同样两边都要有：关掉「图片同步到相册」的文章，
      // 只有一个入口不显示它，等于开关没关上。
      let page = 1, issues = [];
      while (true) {
        const batch = await this.api.getPosts({ page, perPage: 100 });
        issues = issues.concat(batch);
        if (batch.length < 100) break;
        page++;
      }

      const photos = [];
      issues.filter(issue => issue.syncPhotos !== false).forEach(issue => {
        const d = new Date(issue.createdAt);
        extractImages(issue.body || '').forEach(src => {
          photos.push({
            src, title: issue.title,
            author: (issue.author && issue.author.name) || '',
            date: formatDate(issue.createdAt),
            fullDate: formatFullDate(issue.createdAt),
            postNumber: issue.number,
            year: d.getFullYear(), month: d.getMonth() + 1,
            ts: d.getTime(),
          });
        });
      });

      // 后台相册里直接上传的照片，和文章正文里提取的合并到同一面墙；
      // 两边都有的那张图只留一条（细节见 api.js 的 mergePhotoSources）
      const uploaded = await loadAlbumPhotos();
      if (!wall.isConnected) return;
      this._allPhotos = mergePhotoSources(photos, uploaded);
      this._allPhotos.sort((a, b) => b.ts - a.ts);

      this._filteredPhotos = [...this._allPhotos];
      this._buildAlbumBar();
      this._updatePhotoCount();
      this._renderPhotoWall();
    } catch (e) {
      if (wall.isConnected) wall.innerHTML = renderEmpty('加载失败：' + escapeHtml(e.message));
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
        <img class="pw-img" src="${p.thumb || compressImg(p.src, 400)}" alt="${escapeHtml(p.title)}"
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
    const by = p.author ? ` · ${escapeHtml(p.author)}` : '';
    document.getElementById('lbMeta').innerHTML = p.postNumber
      ? `${p.fullDate}${by} · <a href="#/post/${p.postNumber}">查看原文</a>`
      : p.fullDate;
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

  // ── 收藏链接 ───────────────────────────────────────
  async _showLinks() {
    document.title = `${this.categories.find(c => c.label === 'link')?.name || '链接'} - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg> 收藏链接</h1>
        <span class="section-header__sub" id="linkCount"></span>
      </div>
      <div id="linksList" class="links-grid-pc">${renderSkeletons(3)}</div>`;
    const list = document.getElementById('linksList');

    // ── 收藏链接 ──
    // 和门户首页那块墙同一份数据、同一套卡片：都走 modules.js 的
    // blogLinks / linkCardsHtml，blog.html 为此也载了 modules.js。
    try {
      let apps = [];
      try {
        const base = CONFIG.apiBase.replace(/\/$/, '');
        const res = await fetch(`${base}/api/site/apps`);
        if (res.ok) apps = await res.json();
      } catch (e) { apps = []; }

      const items = window.ZModules.blogLinks(apps);
      if (!list.isConnected) return;

      if (!items.length) {
        // 说清楚内容从哪来：到应用管理建个「网址」应用，显示位置选「收藏链接墙」
        list.innerHTML = renderEmpty('还没有收藏链接。到后台「应用管理」新建一个「网址」应用，把「显示位置」选成「收藏链接墙」，就会显示在这里。');
      } else {
        document.getElementById('linkCount').textContent = `共 ${items.length} 个`;
        list.innerHTML = window.ZModules.linkCardsHtml(items);
      }
    } catch (e) {
      if (list.isConnected) list.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
  }

  async _showTags() {
    document.title = `标签 - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header"><h1 class="section-header__title">文章标签</h1></div>
      <div id="tagList"><p class="blog-loading" role="status">正在加载标签…</p></div>`;
    const list = main.querySelector('#tagList');
    try {
      const tags = await this._loadTags();
      if (!list.isConnected) return;
      list.innerHTML = tags.length ? `<div class="tags-grid-pc">${tags.map(tag => `
        <a class="tag-pc" href="#/tag/${escapeHtml(encodeURIComponent(tag.name))}">
          <span class="tag-pc__name">${escapeHtml(tag.name)}</span>
          <span class="tag-pc__count">${tag.count}</span>
        </a>`).join('')}</div>` : renderEmpty('还没有文章标签');
    } catch (e) {
      if (list.isConnected) list.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
  }

  _showMusic() {
    document.title = `音乐 - ${this._siteTitle()}`;
    document.getElementById('main').innerHTML = '<div class="section-header"><h1 class="section-header__title">音乐</h1></div>';
    showBlogMusic();
  }

  // ── 关于我：按空间分流 ─────────────────────────────────
  //
  // 站长和注册用户都用自己的个人资料拼出关于页 —— 头像/简介/学校/公司/
  // 爱好/照片，谁在 App「我的资料」里改了这里立刻变。只有取不到资料时
  // （网络失败）才退回站长那张搭建页或 about 文章兜底。
  async _routeAbout() {
    const main = document.getElementById('main');
    main.innerHTML = '<p class="blog-loading" role="status">正在加载…</p>';
    const loading = main.firstElementChild;
    try {
      const prof = await this.api.getProfile();
      if (!loading.isConnected) return;
      if (prof && prof.login) {
        this._showProfileAbout(prof);
        return;
      }
    } catch (e) { /* 取不到资料就退回兜底 */ }
    if (!loading.isConnected) return;
    if ((this.pages || []).some(p => p.slug === 'about')) {
      this._showBuiltPage('about');
    } else {
      this._showAbout();
    }
  }

  /** 注册用户空间的关于我：由 TA 的资料拼出一张卡片 */
  _showProfileAbout(profile) {
    document.documentElement.setAttribute('data-view', 'post');
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> 关于我</h1>
      </div>
      <div id="postContent">${renderProfileAbout(profile)}</div>`;
    document.title = `关于 ${profile.name || profile.login} - ${this._siteTitle()}`;
  }

  // ── 关于我（独立页面版式，非文章详情）────────────────────
  async _showAbout() {
    document.documentElement.setAttribute('data-view','post');
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> 关于我</h1>
      </div>
      <div id="postContent">${renderSkeletons(1)}</div>`;
    const content = main.querySelector('#postContent');
    try {
      const issues = await this.api.getPosts({ label: 'about', perPage: 1 });
      if (!content.isConnected) return;
      if (!issues || issues.length === 0) {
        content.innerHTML = `<div class="error-msg">暂无关于我的内容</div>`;
        return;
      }
      content.innerHTML = renderAboutPage(issues[0]);
      if (typeof hljs !== 'undefined') {
        document.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
      }
      document.title = `关于我 - ${this._siteTitle()}`;
    } catch (e) {
      if (content.isConnected) content.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
  }

  // ── 显示文章详情 ───────────────────────────────────────
  async _showPost(number, openComments = false) {
    this._slideMain('right');
    document.documentElement.setAttribute('data-view','post');
    const main = document.getElementById('main');
    main.innerHTML = `
      <button class="back-btn" onclick="history.back()">← 返回列表</button>
      <div id="postContent">${renderSkeletons(1)}</div>`;

    const content = document.getElementById('postContent');
    try {
      const issue = await this.api.getPost(number);
      if (!content.isConnected) return;
      content.innerHTML = renderPostDetail(issue, this.categories);
      if (openComments) content.querySelector('#postComments')?.scrollIntoView({ block: 'start' });
      // 代码高亮
      if (typeof hljs !== 'undefined') {
        document.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
      }
      // 更新页面标题
      document.title = `${issue.title} - ${this._siteTitle()}`;

      // 点赞人 + 评论：两条独立请求并行拉，谁失败谁自己降级，不影响正文
      this.api.getLikers(number).then(list => {
        if (!content.isConnected) return;
        renderLikers(list);
        this._bindLike(number, list);
      }).catch(() => { if (content.isConnected) renderLikers([]); });
      this.api.getComments(number).then(list => { if (content.isConnected) renderComments(list); })
        .catch(() => {
          if (!content.isConnected) return;
          const box = document.getElementById('postCommentsList');
          if (box) box.innerHTML = '<div class="post-comments__empty">评论加载失败</div>';
        });

      // 写评论的框（未登录就是一条登录入口）
      this._renderCompose(number);
    } catch (e) {
      if (content.isConnected) content.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
  }

  /**
   * 点赞按钮。
   *
   * 前台以前只「展示」点赞的人，自己点不了 —— 接口
   * （POST/DELETE /api/me/social/posts/{n}/like）一直都在，缺的是这颗按钮。
   * 未登录不显示按钮，登录入口统一放在下面的评论框里，不重复喊两遍。
   */
  async _bindLike(number, likers) {
    const btn = document.getElementById('postLikeBtn');
    if (!btn) return;
    const me = await this.api.getMe().catch(() => null);
    if (!me) return;

    let liked = (likers || []).some(u => u.login === me.login);
    let count = (likers || []).length;
    const paint = () => {
      btn.hidden = false;
      btn.classList.toggle('is-liked', liked);
      btn.setAttribute('aria-pressed', String(liked));
      btn.innerHTML = renderPostVote(liked);
      const countEl = document.getElementById('postLikersCount');
      if (countEl) countEl.textContent = count ? count + ' 人' : '';
    };
    paint();

    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        const res = await this.api.setLike(number, !liked);
        liked = res && res.liked !== undefined ? res.liked : !liked;
        count = res && res.likeCount !== undefined ? res.likeCount : count + (liked ? 1 : -1);
        paint();
        // 头像墙跟着重画一次，省得刚点的赞要刷新才看得见
        this.api.clearCache();
        this.api.getLikers(number).then(list => { if (btn.isConnected) renderLikers(list); }).catch(() => {});
      } catch (e) {
        showToast(e.status === 401 || e.status === 403 ? '请先登录' : e.message);
      } finally {
        btn.disabled = false;
      }
    };
  }

  /**
   * 文章底下的写评论框。
   *
   * 登录后显示输入框；访客可以直接在当前文章登录。
   */
  async _renderCompose(number) {
    const box = document.getElementById('postCompose');
    if (!box) return;
    const me = await this.api.getMe().catch(() => null);

    if (!box.isConnected) return;
    if (!me) {
      box.innerHTML = `
        <div class="post-compose__guest">
          <span>登录后就能点赞、评论</span>
          <button class="btn btn--primary" type="button" data-blog-auth="login">去登录</button>
        </div>`;
      return;
    }

    box.innerHTML = `
      <form class="post-compose__form" id="postComposeForm">
        <textarea class="post-compose__input" id="postComposeInput" rows="3"
                  maxlength="500" placeholder="说点什么…"></textarea>
        <div class="post-compose__foot">
          <span class="post-compose__who">以 ${escapeHtml(me.name || me.login)} 的身份发表</span>
          <button class="btn btn--primary" type="submit">发表评论</button>
        </div>
      </form>`;

    const form = document.getElementById('postComposeForm');
    const input = document.getElementById('postComposeInput');
    const submit = async () => {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = '发表中…';
      try {
        await this.api.addComment(number, text);
        input.value = '';
        // 重新拉一次，顺序、层级、审核状态都以后端为准
        this.api.clearCache();
        const list = await this.api.getComments(number);
        if (box.isConnected) renderComments(list);
        showToast('评论成功');
      } catch (e) {
        showToast(e.status === 401 || e.status === 403 ? '登录已过期，请重新登录' : e.message);
      } finally {
        btn.disabled = false; btn.textContent = '发表评论';
      }
    };
    form.addEventListener('submit', e => { e.preventDefault(); submit(); });
    input.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); }
    });
  }

  // ── 显示搜索结果 ───────────────────────────────────────
  async _showSearch(query) {
    if (!query) { navHash('#/'); return; }
    document.documentElement.removeAttribute('data-view');
    document.documentElement.setAttribute('data-feed', '');
    document.title = `搜索：${query} - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> 搜索：${escapeHtml(query)}</h1>
      </div>
      <div class="post-list" id="postList">${renderPostListLoading()}</div><div id="pagination"></div>`;

    const listEl = document.getElementById('postList');
    const page = this.page;
    try {
      const { items, total } = await this.api.searchPosts(query, page, CONFIG.postsPerPage);
      if (!listEl.isConnected) return;
      this.lastHasNext = page * CONFIG.postsPerPage < total;
      if (!items.length) {
        listEl.innerHTML = renderEmpty(`未找到 "${escapeHtml(query)}" 相关内容`);
        return;
      }
      listEl.innerHTML = items.map(renderPostRow).join('');
      document.getElementById('pagination').innerHTML =
        page > 1 || this.lastHasNext ? renderPagination(page, this.lastHasNext, total) : '';
    } catch (e) {
      if (listEl.isConnected) listEl.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
  }

  // ── 翻页 ───────────────────────────────────────────────
  // 当前列表视图的基础路径（翻页时拼上 ?page=N）
  _listBasePath() {
    if (this.activeTag) return `#/tag/${encodeURIComponent(this.activeTag)}`;
    if (this.currentCategory) return `#/category/${encodeURIComponent(this.currentCategory)}`;
    return '#/';
  }

  _gotoPage(n) {
    const base = this._listBasePath();
    if (location.hash.startsWith('#/search?')) {
      const params = new URLSearchParams(location.hash.split('?')[1]);
      if (n <= 1) params.delete('page');
      else params.set('page', n);
      navHash('#/search?' + params.toString());
    } else {
      navHash(n <= 1 ? base : `${base}?page=${n}`);
    }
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

// 不再有「请先在 config.js 里填 owner / repo」那道门槛：内容就在本站的库里，
// 装好就能跑，没有需要先配置的外部账号。
document.addEventListener('DOMContentLoaded', () => {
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
