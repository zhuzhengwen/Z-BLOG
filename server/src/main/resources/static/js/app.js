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
  // 站长填「www.baidu.com」没带协议时补 https://，否则当相对路径拼成 本站/www.baidu.com；
  // 带协议、协议相对(//)、站内绝对路径(/photos.html) 都原样跳。
  else if (/^[a-z][a-z0-9+.-]*:/i.test(target) || /^(\/\/|\/)/.test(target)) location.href = target;
  else location.href = 'https://' + target;
}

class App {
  constructor() {
    this.api = new ZApi(CONFIG);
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
    this.auth = new BlogAuth(this.api, () => this._route());
    window.addEventListener('hashchange', () => this._route());
    document.addEventListener('click', e => this._onDocClick(e));
    await this._loadSiteConfig();
    document.getElementById('blogAbout').textContent = CONFIG.siteDesc || '';
    await Promise.all([this._loadSidebar(), this._loadTags()]);
    this._route();
    this.auth.init(this.authConfig);
    // 右侧信息栏不参与首屏，晾在后面慢慢填
    this._loadRail();
    // 公告同理：有就挂一条横幅，没有就当无事发生，都不该拖住首屏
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
    if (c.pageSlug) return `#/p/${c.pageSlug}`;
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

  /**
   * 指向某个搭建页面的那条菜单在导航上的键（data-cat）。
   *
   * page 型菜单的 label 是标题而不是 target，所以不能拿 slug 直接当键去高亮。
   */
  _navKeyForPage(slug) {
    const hit = (this.categories || []).find(c => c.pageSlug === slug);
    return hit ? hit.label : null;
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
  _DEFAULT_COLOR = '#0863DE';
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
    try {
      const catLabels = new Set([...this.categories.map(c => c.label), 'about']);
      const tagMap = {}; // { name -> { name, color, count } }

      // 拉取所有文章，从每篇文章的 labels 提取子标签
      let page = 1;
      while (page <= 3) {
        const issues = await this.api.getPosts({ page, perPage: 100 });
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
    // 右栏的标签卡片吃的是同一份 repoTags，算完就一起刷
    this._renderRailTags();
  }

  // ── 路由 ───────────────────────────────────────────────
  _route() {
    const hash = location.hash || '#/';
    const [path, query] = hash.slice(1).split('?');
    const parts = path.split('/').filter(Boolean);
    // 页码写在 hash 的 ?page= 上，这样翻页可被前进/后退和刷新正确还原
    const pageNum = Math.max(1, parseInt(new URLSearchParams(query).get('page'), 10) || 1);
    document.querySelectorAll('#blogNav [data-route]').forEach(link => {
      const key = parts[0] === 'photos' || parts[0] === 'about' ? parts[0] : 'home';
      if (link.dataset.route === key) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.documentElement.removeAttribute('data-feed');

    if (parts[0] === 'about') {
      this.activeTag = null;
      this.currentCategory = null;
      // 关于我：站长和注册用户都由「当前空间主人的资料」拼成资料卡，逻辑在
      // _routeAbout 里（要先异步取一次该空间的资料）。
      this._routeAbout();
    } else if (parts[0] === 'p' && parts[1]) {
      this.activeTag = null;
      this.currentCategory = null;
      const slug = decodeURIComponent(parts[1]);
      this._showBuiltPage(slug);
      // 页面型菜单以前从来不高亮 —— 点进去导航栏上看不出自己在哪一项
      this._setActiveNav(this._navKeyForPage(slug));
    } else if (parts[0] === 'post' && parts[1]) {
      this._showPost(parseInt(parts[1], 10), new URLSearchParams(query).get('section') === 'comments');
    } else if (parts[0] === 'category' && parts[1]) {
      this.page = pageNum;
      this.activeTag = null;
      this.currentCategory = decodeURIComponent(parts[1]);
      this._showList(this.currentCategory);
      this._setActiveNav(this.currentCategory);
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
      this.page = pageNum;
      this.activeTag = null;
      this.currentCategory = null;
      this._setActiveNav(null);
      this._showSearch(params.get('q') || '');
    } else {
      this.page = pageNum;
      this.activeTag = null;
      this.currentCategory = null;
      this._showList(null);
      this._setActiveNav('all');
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
  // 输入 = 即时过滤当前页（快速定位），回车 = 走接口搜索全站
  _bindSearch() {
    const input = document.getElementById('searchInput');
    if (!input) return;

    const filter = () => {
      const q = input.value.trim().toLowerCase();
      const listEl = document.getElementById('postList');
      if (!listEl) return;
      const cards = Array.from(listEl.querySelectorAll('.moment-card'));

      let shown = 0;
      cards.forEach(card => {
        const titleEl = card.querySelector('.moment-card__title');
        if (!titleEl) return;
        // 标题之外也匹配摘要：想找的词常常只出现在正文里
        const exEl = card.querySelector('.moment-card__excerpt');
        const hay = (titleEl.textContent + ' ' + (exEl ? exEl.textContent : '')).toLowerCase();
        const hit = !q || hay.includes(q);
        card.style.display = hit ? '' : 'none';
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
    // 站长名片。版式跟门户首页那张资料卡一致：头像 + 昵称/账号 +
    // 简介 + 元信息行 + 一个通往门户的按钮（门户那条彩色封面不要）。
    try {
      const user = await this.api.getProfile();
      const el = document.getElementById('sidebarRepo');
      if (el) {
        const PIN  = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
        const LINK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>`;
        const HOME = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

        const bioHtml = user.bio
          ? `<p class="pf-bio">${escapeHtml(user.bio)}</p>`
          : '';
        const metas = [];
        if (user.location) metas.push(`<li>${PIN}<span>${escapeHtml(user.location)}</span></li>`);
        if (user.blog) {
          metas.push(`<li>${LINK}<a href="${escapeHtml(user.blog)}" target="_blank" rel="noopener">${escapeHtml(user.blog.replace(/^https?:\/\//, ''))}</a></li>`);
        }
        const avatarHtml = user.avatarUrl
          ? `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.login)}">`
          : `<span class="pf-avatar__letter">${escapeHtml((user.name || user.login || '?').charAt(0))}</span>`;

        el.innerHTML = `
          <div class="pf-body">
            <div class="pf-avatar">${avatarHtml}</div>
            <div class="pf-names">
              <p class="pf-name">${escapeHtml(user.name || user.login)}</p>
              <p class="pf-login">@${escapeHtml(user.login)}</p>
            </div>
            ${bioHtml}
            ${metas.length ? `<ul class="pf-meta">${metas.join('')}</ul>` : ''}
            <a class="pf-btn" href="/">${HOME}个人主页</a>
          </div>`;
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
      about:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    };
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
            <span class="cat-list__icon">${SIDEBAR_ICONS[c.iconKey] || c.icon || ''}</span>
            <span class="cat-list__name">${c.name}</span>
          </button></li>`;
        }).join('');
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
        btn.innerHTML = `<span>${escapeHtml(c.name)}</span>`;
        btn.addEventListener('click', () => { navTo(href); });
        headerNav.appendChild(btn);
      });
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
        btn.innerHTML = `${SIDEBAR_ICONS[c.iconKey] || c.icon || ''} ${c.name}`;
        btn.onclick = () => { navTo(href); this._closeMobileMenu(); };
        mobileNav.appendChild(btn);
      });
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
  _feedTabs(category) {
    const links = [{ name: '最新', label: null, href: '#/' }, ...this.categories
      .filter(item => item.label !== 'music' && !['#/photos', '#/about'].includes(this._catHref(item)))
      .map(item => ({ name: item.name, label: item.label, href: this._catHref(item) }))];
    return '<nav class="feed-tabs" aria-label="文章分类">' + links.map(item => {
      const active = !this.activeTag && item.label === category;
      const href = /^(?:#|\/(?!\/)|https?:\/\/)/i.test(item.href) ? item.href : '';
      return href ? '<a href="' + escapeHtml(href) + '"' + (active ? ' aria-current="page"' : '') + '>'
        + escapeHtml(item.name) + '</a>' : '';
    }).join('') + '</nav>';
  }

  async _showList(category) {
    this._slideMain('left');
    document.documentElement.removeAttribute('data-view');
    if (category === 'link')  { await this._showLinks();   return; }
    if (category === 'think') { await this._showTimeline(); return; }
    document.documentElement.setAttribute('data-feed', '');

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
          ${this.activeTag ? `${tagSvg} ${escapeHtml(this.activeTag)}` : `${titleIcon} ${cat ? escapeHtml(cat.name) : '文章'}`}
        </h1>
        <span class="section-header__sub" id="postCount"></span>
      </div>
      ${this._feedTabs(category)}
      ${tagIndicatorHtml}
      ${imageToggleHtml}
      <div class="post-list" id="postList">${renderSkeletons(5)}</div>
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
      this.lastIssuesCount = issues.length;
      // 优先用接口给的 hasNext，缺失时才退回按长度估算
      this.lastHasNext = issues._hasNextPage !== undefined
        ? issues._hasNextPage
        : issues.length >= CONFIG.postsPerPage;

      if (!issues.length) {
        listEl.innerHTML = renderEmpty('还没有文章。登录后进后台就能写第一篇。');
        return;
      }

      listEl.innerHTML = issues.map(renderPostCard).join('');
      this._bindFeedVotes(listEl);

      document.getElementById('postCount').textContent =
        totalCount != null ? `共 ${totalCount} 篇` : '';
      document.getElementById('pagination').innerHTML =
        renderPagination(this.page, this.lastHasNext, totalCount);
    } catch (e) {
      if (listEl.isConnected) listEl.innerHTML = `<div class="error-msg">${escapeHtml(e.message)}</div>`;
    }
    if (this._syncDivider) setTimeout(this._syncDivider, 50);
  }

  _bindFeedVotes(container) {
    container.querySelectorAll('[data-feed-vote]').forEach(button => {
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        const number = button.dataset.feedVote;
        button.disabled = true;
        try {
          const me = await this.api.getMe();
          if (!me) {
            this.auth.open(() => this.api.setLike(number, true).then(() => this.api.clearCache()));
            return;
          }
          const result = await this.api.setLike(number, button.getAttribute('aria-pressed') !== 'true');
          this.api.clearCache();
          button.setAttribute('aria-pressed', String(result.liked));
          button.innerHTML = renderFeedVote(result.liked, result.likeCount);
        } catch (error) {
          if (error.status === 401) this.auth.open(() => this.api.setLike(number, true).then(() => this.api.clearCache()));
          else showToast(error.message);
        } finally {
          button.disabled = false;
        }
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
      // 和 _showLinks 同一条规则：菜单 id 拿得到就【只】按菜单查。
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

      const tlEl    = document.getElementById('timelineList');
      const countEl = document.getElementById('tlCount');
      if (!all.length) {
        tlEl.innerHTML = renderEmpty('还没有记录。在后台写一篇并归到「思考」菜单就会出现在这里。');
        if (countEl) countEl.textContent = '';
        return;
      }
      if (countEl) countEl.textContent = `共 ${all.length} 条`;
      tlEl.innerHTML = renderTimeline(all, this.categories);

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

      issues.filter(issue => issue.syncPhotos !== false).forEach(issue => {
        const d = new Date(issue.createdAt);
        extractImages(issue.body || '').forEach(src => {
          this._allPhotos.push({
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
      this._allPhotos = mergePhotoSources(this._allPhotos, await loadAlbumPhotos());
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
      const imageMenu = this._menuIdFor('image');
      let page = 1, issues = [];
      while (true) {
        const batch = await this.api.getPosts({ page, perPage: 100, label: imageMenu ? null : 'image', menu: imageMenu });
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
          <img src="${escapeHtml(img.thumb || compressImg(img.src, 300))}" alt="${escapeHtml(img.title)}" loading="lazy">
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

  // ── 显示收藏链接页（含主题标签） ──────────────────────
  async _showLinks() {
    document.title = `${this.categories.find(c => c.label === 'link')?.name || '链接'} - ${this._siteTitle()}`;
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg> 收藏链接</h1>
        <span class="section-header__sub" id="linkCount"></span>
      </div>
      <div id="linksList" class="links-grid-pc">${renderSkeletons(3)}</div>
      <div id="tagsSection" style="margin-top:28px"></div>`;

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
      const el = document.getElementById('linksList');

      if (!items.length) {
        // 说清楚内容从哪来：到应用管理建个「网址」应用，显示位置选「收藏链接墙」
        el.innerHTML = renderEmpty('还没有收藏链接。到后台「应用管理」新建一个「网址」应用，把「显示位置」选成「收藏链接墙」，就会显示在这里。');
      } else {
        document.getElementById('linkCount').textContent = `共 ${items.length} 个`;
        el.innerHTML = window.ZModules.linkCardsHtml(items);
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

  // ── 关于我：按空间分流 ─────────────────────────────────
  //
  // 站长和注册用户都用自己的个人资料拼出关于页 —— 头像/简介/学校/公司/
  // 爱好/照片，谁在 App「我的资料」里改了这里立刻变。只有取不到资料时
  // （网络失败）才退回站长那张搭建页或 about 文章兜底。
  async _routeAbout() {
    try {
      const prof = await this.api.getProfile();
      if (prof && prof.login) {
        this._showProfileAbout(prof);
        return;
      }
    } catch (e) { /* 取不到资料就退回兜底 */ }
    if ((this.pages || []).some(p => p.slug === 'about')) {
      this._showBuiltPage('about');
      this._setActiveNav(this._navKeyForPage('about'));
    } else {
      this._showAbout();
    }
  }

  /** 注册用户空间的关于我：由 TA 的资料拼出一张卡片 */
  _showProfileAbout(profile) {
    document.documentElement.setAttribute('data-view', 'post');
    // 那条菜单是 page 型，data-cat 是它自己的标题（「关于我」）而不是
    // 'about'，写死 'about' 谁也匹配不上，高亮永远落空
    this._setActiveNav(this._navKeyForPage('about') || 'about');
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
    this._setActiveNav(this._navKeyForPage('about') || 'about');
    const main = document.getElementById('main');
    main.innerHTML = `
      <div class="section-header">
        <h1 class="section-header__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> 关于我</h1>
      </div>
      <div id="postContent">${renderSkeletons(1)}</div>`;
    try {
      const issues = await this.api.getPosts({ label: 'about', perPage: 1 });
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
      btn.innerHTML = renderFeedVote(liked, 0);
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
      <div class="post-list" id="postList">${renderSkeletons(4)}</div><div id="pagination"></div>`;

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
      listEl.innerHTML = items.map(renderPostCard).join('');
      this._bindFeedVotes(listEl);
      document.getElementById('pagination').innerHTML = renderPagination(page, this.lastHasNext, total);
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

  // ── 右侧信息栏 ─────────────────────────────────────────
  //
  // 四张卡片：最近照片九宫格 / 标签分类 / 最新链接 / 网站信息。
  // 三块数据各自独立请求，谁失败谁自己显示空态，不互相拖累，
  // 也绝不挡住主内容 —— 所以 _init 里不 await 它。
  async _loadRail() {
    if (!document.getElementById('rail')) return;
    this._railPhotos();
    this._railLinks();
    this._railStats();
    this._renderRailTags();
    this._bindRailFit();
  }

  /** 最近 9 张照片。点开走全局灯箱（data-lb-src），不碰照片墙那套下标 */
  async _railPhotos() {
    const el = document.getElementById('railPhotos');
    if (!el) return;
    try {
      const photos = (await loadAlbumPhotos()).sort((a, b) => b.ts - a.ts);
      const n = document.getElementById('railStatPhotos');
      if (n) n.textContent = photos.length;
      const nine = photos.slice(0, 9);
      if (!nine.length) { el.innerHTML = '<p class="rail-empty">还没有照片</p>'; return; }
      el.innerHTML = nine.map(p => `
        <span class="rail-photo" data-lb-src="${escapeHtml(p.src)}" title="${escapeHtml(p.title)}">
          <img src="${escapeHtml(p.thumb || compressImg(p.src, 200))}" alt="${escapeHtml(p.title)}"
            loading="lazy" onerror="this.parentElement.remove()">
        </span>`).join('');
      this._fitRail();
    } catch (e) {
      el.innerHTML = '<p class="rail-empty">照片加载失败</p>';
    }
  }

  /** 标签分类。数据来自 _loadTags 已经算好的 repoTags，不重复请求 */
  _renderRailTags() {
    const el = document.getElementById('railTags');
    if (!el) return;
    const tags = this.repoTags || [];
    const n = document.getElementById('railStatTags');
    if (n) n.textContent = tags.length;
    if (!tags.length) { el.innerHTML = '<p class="rail-empty">还没有标签</p>'; return; }
    el.innerHTML = tags.slice(0, 18).map(t => `
      <button class="rail-tag" data-tag-name="${escapeHtml(t.name)}" style="--tc:#${escapeHtml(t.color)}">
        <span class="rail-tag__name">${escapeHtml(t.name)}</span>
        <span class="rail-tag__count">${t.count >= 100 ? '99+' : t.count}</span>
      </button>`).join('');
    el.querySelectorAll('.rail-tag').forEach(btn => {
      btn.addEventListener('click', () => this._selectTag(btn.dataset.tagName));
    });
    this._fitRail();
  }

  /** 最新收藏链接。和链接页同一份数据、同一套取数规则 */
  async _railLinks() {
    const el = document.getElementById('railLinks');
    if (!el) return;
    try {
      let apps = [];
      const base = (CONFIG.apiBase || '/').replace(/\/$/, '');
      const res = await fetch(`${base}/api/site/apps`);
      if (res.ok) apps = await res.json();

      const items = (window.ZModules ? window.ZModules.blogLinks(apps) : []).slice(0, 8);
      if (!items.length) { el.innerHTML = '<p class="rail-empty">还没有收藏链接</p>'; return; }

      el.innerHTML = items.map(l => {
        let host = '';
        try { host = new URL(l.url).hostname.replace(/^www\./, ''); } catch (e) { /* 非法地址没有 host */ }
        const fav = host
          ? 'https://wsrv.nl/?url=' +
            encodeURIComponent('https://icons.duckduckgo.com/ip3/' + host + '.ico') + '&w=48&output=webp'
          : '';
        // 只留一行标题：域名那行让每条足足高一倍，右栏这点高度花得不值。
        // 图标垫一个首字母方块：站点图标拉不到时 img 自己摘掉，方块还在，
        // 不会出现「有的条有图、有的条文字顶格」那种参差。
        const color = l.color ? '#' + String(l.color).replace('#', '') : 'var(--primary)';
        const letter = escapeHtml((l.title || '?').charAt(0).toUpperCase());
        return `<a class="rail-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer"
          title="${escapeHtml(host || l.url)}">
          <span class="rail-link__ico" style="--lc:${color}">${letter}
            ${fav ? `<img class="rail-link__fav" src="${fav}" alt="" loading="lazy" onerror="this.remove()">` : ''}
          </span>
          <span class="rail-link__name">${escapeHtml(l.title)}</span>
        </a>`;
      }).join('');
      this._fitRail();
    } catch (e) {
      el.innerHTML = '<p class="rail-empty">链接加载失败</p>';
    }
  }


  /**
   * 把右栏挤进一屏。
   *
   * 四张卡片加起来常常比一屏高一点点，而右栏又是「钉住不动」的那一列 ——
   * 一旦出滚动条，就得先滚它才能看见网站信息，很别扭。这里在渲染完之后
   * 量一次：超了就从【标签】和【链接】的尾巴上藏掉几条（谁的卡片高就先削谁），
   * 直到刚好装下。照片九宫格和网站信息是整体，不参与削减。
   *
   * 藏起来的元素只是 hidden，窗口变大时原样放回来，所以大屏能露得更多。
   * 削到只剩最少几条还是装不下（屏幕实在太矮），那就随它出滚动条 —— 
   * 内容优先，不再继续吞。
   */
  _fitRail() {
    const rail = document.getElementById('rail');
    if (!rail) return;
    // 先全部放出来：窗口变大、或从桌面尺寸缩到手机，藏起来的都得先归位
    const tags  = Array.from(rail.querySelectorAll('.rail-tag'));
    const links = Array.from(rail.querySelectorAll('.rail-link'));
    [...tags, ...links].forEach(el => { el.hidden = false; });

    // 手机端右栏是平铺在正文下方的，本来就跟着整页滚，不用挤
    if (getComputedStyle(rail).overflowY !== 'auto') return;

    const MIN_TAGS = 3, MIN_LINKS = 2;
    let t = tags.length, l = links.length;
    let guard = tags.length + links.length + 2;

    while (rail.scrollHeight > rail.clientHeight + 1 && guard-- > 0) {
      const tCard = tags[0]  && tags[0].closest('.rail-card');
      const lCard = links[0] && links[0].closest('.rail-card');
      const tH = t > MIN_TAGS  && tCard ? tCard.offsetHeight : -1;
      const lH = l > MIN_LINKS && lCard ? lCard.offsetHeight : -1;
      if (tH < 0 && lH < 0) {
        // 削到底线了还是装不下：那就白削了 —— 既然横竖都要出滚动条，
        // 不如把标签和链接原样摆全，让人滚着看，而不是又少又还得滚
        [...tags, ...links].forEach(el => { el.hidden = false; });
        return;
      }
      if (tH >= lH) tags[--t].hidden = true;
      else          links[--l].hidden = true;
    }
  }

  /** 窗口尺寸一变，右栏重挤一次（放大时把藏起来的放回来） */
  _bindRailFit() {
    if (this._railFitBound) return;
    this._railFitBound = true;
    let timer = null;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => this._fitRail(), 150);
    });
  }

  /** 网站信息里的数字。访客/浏览由 busuanzi 自己填，这里不碰 */
  async _railStats() {
    const since = document.getElementById('railStatSince');
    if (since) {
      const d = new Date(CONFIG.siteStartDate || '2026-03-26');
      since.textContent = isNaN(d) ? '—' : `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
    }
    const posts = document.getElementById('railStatPosts');
    if (posts) {
      const total = await this.api.getTotalCount();
      posts.textContent = total == null ? '—' : total;
    }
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
