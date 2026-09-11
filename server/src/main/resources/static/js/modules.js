/**
 * 模块类型注册表。
 *
 * 一个「应用」= 门户首页上的一个图标 = apps 表里的一行。
 * 那一行的 module 字段指向这里的一个条目，条目说了三件事：
 *
 *   entry(app)     点了图标去哪
 *   fields         这个模块能配什么，后台照着它渲染配置表单
 *   adminTabs      这个模块在后台还有哪些独立的管理页
 *   inTabs         这个模块的应用要不要出现在门户顶栏那排导航上
 *
 * 门户渲染器（portal.js）和后台配置面板（admin.js）读的是同一份，
 * 所以「加一个新模块类型」只改这个文件加后端 AppService.MODULES 一行，
 * 不会出现前台认得、后台不认得的半吊子状态。和 blocks.js 是同一个套路。
 *
 * 为什么配置的形状不放后端：放了就得在 Java 里再写一遍字段定义，
 * 两份 schema 迟早对不上。后端只校验「是不是一个 JSON 对象」。
 */
(function (global) {
  'use strict';

  /**
   * 字段类型，后台按这个渲染控件：
   *   text / textarea / url —— 输入框
   *   number               —— 数字框，认 min / max
   *   boolean              —— 开关
   *   select               —— 下拉，选项在 options 里
   *
   * 可选的 when(cfg) 决定这个字段此刻要不要出现：收藏链接墙上的条目不看
   * 「新标签页打开」（墙上一律新开），把它摆在那儿只会让人以为能关。
   */
  const MODULES = {

    blog: {
      label: '博客',
      icon: "note",
      summary: '文章列表、标签、栏目导航',
      // 博客是整块搬过来的老站，它自己有一套路由，直接进那个页面
      entry: () => 'blog.html',
      // 不上顶栏导航 —— 应用卡片区已有入口，导航里再放一遍就重复了
      inTabs: false,
      fields: [
        { key: 'perPage', label: '每页文章数', type: 'number', min: 1, max: 50, def: 10,
          hint: '首页和栏目页一次显示多少篇' },
        { key: 'showSidebar', label: '显示侧边栏', type: 'boolean', def: true,
          hint: '关掉之后正文占满整行，手机上本来就是关的' },
        { key: 'defaultMenu', label: '默认栏目', type: 'text', def: '',
          hint: '填栏目菜单的名字，进博客先落在这个栏目；留空则显示全部' },
      ],
      // 博客的内容管理沿用后台已有的那几个页签，不必再造一遍。
      //
      // 相册也在里面：博客的照片墙读的就是相册那批照片，站长在写文章时
      // 想换一张配图，不该被要求先退到首页再进另一个应用。
      // 「相册」应用管的是同一批数据，两个入口指向同一个视图，不是两份拷贝。
      adminTabs: [
        { view: 'list', title: '文章', hint: '撰写与管理博客文章' },
        { view: 'menus', title: '栏目菜单', hint: '博客导航的分栏' },
        { view: 'labels', title: '标签管理', hint: '文章分类标签' },
        { view: 'photos', title: '图片管理', hint: '上传和整理图片（含文章配图）' },
        // 「关于我」是博客导航上的一项，改它却要退到站点栏去翻页面列表 ——
        // 那是按「数据存在哪」分的，不是按「站长想干什么」分的。
        // slug 让这个入口直接落在那一页上，不用在下拉里找。
        // 和相册同理：站点栏那个入口仍在，两处指向同一个视图，不是两份拷贝。
        { view: 'pages', title: '关于我', slug: 'about', hint: '博客的「关于我」页，用区块搭' },
      ],
    },

    photos: {
      label: '相册',
      icon: "image",
      summary: '照片墙',
      entry: () => 'photos.html',
      // 同博客：卡片区已有入口，不占顶栏导航
      inTabs: false,
      fields: [
        { key: 'columns', label: '每行张数', type: 'number', min: 1, max: 6, def: 3 },
        { key: 'album', label: '只看某个相册', type: 'text', def: '',
          hint: '留空显示全部相册' },
      ],
      adminTabs: [{ view: 'photos', title: '相册', hint: '上传和整理照片' }],
    },

    link: {
      label: '网址',
      icon: "link",
      summary: '一个站外网址，摆成门户图标；可另外收进博客链接',
      // 门户上没有 favlinks（「收藏链接墙」）、也没有 page（「自定义页面」）模块了。
      // 两者都是空壳/半吊子入口，和这里的「网址」重叠：想要一个进博客链接的图标、
      // 或一个指向自建页面的图标，都建一条「网址」就行 —— 看得见地址、能自己改。
      // 老的 favlinks / page 行由 RetiredModuleMigrationRunner 转成 link。
      entry: (app) => normalizeUrl(cfg(app).url) || '#',
      // 不上顶栏导航 —— 卡片区已有入口，导航那排整体留空
      inTabs: false,
      fields: [
        { key: 'url', label: '网址', type: 'url', def: '', required: true,
          hint: '要带 http:// 或 https://' },
        { key: 'newTab', label: '新标签页打开', type: 'boolean', def: true },
        // 一个网址永远是门户上的一个图标；这个勾选框只决定「要不要【另外】
        // 也收进博客链接」，勾了就两处都有，不勾就只当门户图标。它不改门户上
        // 那个图标的去留 —— 上一版那个会顺手撤掉图标的语义太绕，砍了。
        // 老数据（showInBlog / placement）由 configWithDefaults 就地认过来。
        { key: 'showOnWall', label: '只在博客链接展示', type: 'boolean', def: false,
          hint: '勾上后不再作为门户图标，只出现在门户和博客的「收藏链接」里' },
      ],
      adminTabs: [],
    },

    // 这里【没有】me 模块。
    //
    // 「我的」曾经也是一个应用图标，但它点进去不是一个功能，而是登录状态本身，
    // 和博客、相册不是一类东西：后者是内容，前者是「我是谁」。
    // 现在它固定在门户顶栏上（登录 / 我的），后台的应用列表里也就不该出现
    // 一个点进去无事可管的条目。它带的那两项配置（开不开放注册、提示语）
    // 是全站级的，V9 搬进了 settings 表，后台在「站点」区管。
  };

  /**
   * 把站长填的网址补成能跳出站的绝对地址。
   * 只填「www.baidu.com」时浏览器会当成相对路径，拼成
   * http://本站/www.baidu.com —— 补个 https:// 才会真正跳到站外。
   * 已经带协议(http/https/mailto…)、锚点、站内绝对路径的原样返回。
   */
  function normalizeUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '';
    // 带协议(scheme:)、协议相对(//)、锚点、站内绝对路径(/x)—— 都别动
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || /^(\/\/|#|\/)/.test(url)) return url;
    return 'https://' + url;
  }

  /** 解析某个应用的 config；坏 JSON 当空对象，不让一行脏数据把门户整页打挂 */
  function cfg(app) {
    if (!app) return {};
    if (app._parsedConfig) return app._parsedConfig;

    let parsed = {};
    try {
      const raw = typeof app.config === 'string' ? JSON.parse(app.config || '{}') : (app.config || {});
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) parsed = raw;
    } catch (e) {
      console.warn('[modules] 应用配置不是合法 JSON，按空配置处理：', app.appKey, e);
    }

    // 缓存在对象上，避免每次渲染都重新 parse
    Object.defineProperty(app, '_parsedConfig', { value: parsed, enumerable: false });
    return parsed;
  }

  /** 补齐没填的字段，让调用方不必到处写 `?? 默认值` */
  function configWithDefaults(app) {
    const type = MODULES[app && app.module];
    const raw = cfg(app);
    if (!type) return raw;

    const out = {};
    type.fields.forEach((f) => {
      out[f.key] = raw[f.key] === undefined ? f.def : raw[f.key];
    });
    // 表单里没有但已经存进去的字段照样保留，别让一次保存把它们抹掉
    Object.keys(raw).forEach((k) => { if (!(k in out)) out[k] = raw[k]; });
    // 老配置的两种写法都翻成 showOnWall，读的人只认这一个字段。
    // 不写回库：下次在后台保存时自然落盘，没人碰的旧行也不会突然变样。
    if (app.module === 'link') {
      out.showOnWall = showsOnWall(raw);
    }
    delete out.showInBlog;
    delete out.placement;
    return out;
  }

  /**
   * 这条网址要不要收进博客链接墙。认历史上三种写法：
   *   showOnWall  —— 现在的字段
   *   placement   —— 上一版的三选一（wall / both 算上墙）
   *   showInBlog  —— 更早的布尔（true 算上墙）
   */
  function showsOnWall(config) {
    const c = config || {};
    if (c.showOnWall === true) return true;
    if (c.showOnWall === false) return false;
    if (c.placement === 'wall' || c.placement === 'both') return true;
    if (c.placement === 'portal') return false;
    return c.showInBlog === true;
  }

  function get(moduleName) {
    return MODULES[moduleName] || null;
  }

  /** 这条要上收藏链接墙吗：启用的 link 应用，勾了「只在博客链接展示」 */
  function onWall(app) {
    return !!app && app.module === 'link' && app.enabled !== false && showsOnWall(cfg(app));
  }

  /**
   * 这条要在门户图标网格里占一格吗。
   * 勾了「只在博客链接展示」的网址不占 —— 它已经摆进同一屏下面那块墙了，
   * 图标区再放一个只会让人以为是两个东西。其余一律占。
   */
  function onGrid(app) {
    return !(app && app.module === 'link' && showsOnWall(cfg(app)));
  }

  /** 从应用列表挑出收藏链接墙条目，映射成 { title, url, desc, color }（丢掉没网址的） */
  function blogLinks(apps) {
    return (apps || []).filter(onWall).map((app) => ({
      title: app.title || '',
      url: normalizeUrl(cfg(app).url),
      desc: app.description || '',
      color: app.color || '',
    })).filter((l) => l.url);
  }

  // ── 收藏链接卡片 ────────────────────────────────────────

  /** 没有配色时按顺序轮着用，和博客链接页同一组 */
  const LINK_COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b',
                       '#ef4444', '#ec4899', '#6366f1', '#14b8a6', '#f97316'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 收藏链接的卡片 HTML，门户（portal.js）和博客链接页（app.js）共用。
   *
   * 两边本来各写了一份一模一样的模板，改一处忘一处就长得不一样了 ——
   * 数据来源已经统一成 blogLinks，渲染也该只有一份。
   * 用的 .lk 类在 style.css 里，两个页面都加载了它。
   */
  function linkCardsHtml(items) {
    return (items || []).map((l, idx) => {
      let host = '';
      try { host = new URL(l.url).hostname.replace(/^www./, ''); } catch (e) { /* 非法地址没有 host */ }

      const color = l.color ? '#' + String(l.color).replace('#', '') : LINK_COLORS[idx % LINK_COLORS.length];
      const letter = esc((l.title || '?').charAt(0).toUpperCase());
      // 站点图标：DuckDuckGo favicon 经 wsrv.nl 代理压缩，拉不到就回退首字母
      const fav = host
        ? 'https://wsrv.nl/?url=' +
          encodeURIComponent('https://icons.duckduckgo.com/ip3/' + host + '.ico') +
          '&w=64&output=webp'
        : '';

      return '<a class="lk" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer"' +
        ' style="--lk-color:' + color + '" title="' + esc(l.title) + '">' +
        '<span class="lk__ico"><span class="lk__letter">' + letter + '</span>' +
        (fav ? '<img class="lk__fav" src="' + fav + '" alt="" loading="lazy"' +
          " onload=\"this.classList.add('ok')\" onerror=\"this.remove()\">" : '') +
        '</span>' +
        '<span class="lk__body"><span class="lk__name">' + esc(l.title) + '</span>' +
        (host ? '<span class="lk__host">' + esc(host) + '</span>' : '') +
        '</span>' +
        '<svg class="lk__arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
        ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
        '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="8 7 17 7 17 16"/></svg>' +
        '</a>';
    }).join('');
  }

  /**
   * 点这个图标该去哪。
   * 返回空字符串表示「不跳转，由门户就地处理」（目前只有「我的」）。
   */
  function entryOf(app) {
    const type = get(app && app.module);
    if (!type) return '';
    try {
      return type.entry(app) || '';
    } catch (e) {
      console.warn('[modules] 算不出入口地址：', app && app.appKey, e);
      return '';
    }
  }

  global.ZModules = {
    all: MODULES,
    get,
    entryOf,
    config: cfg,
    configWithDefaults,
    showsOnWall,
    onWall,
    onGrid,
    blogLinks,
    linkCardsHtml,
    /** 后台新建应用时的类型下拉 */
    options: () => Object.keys(MODULES).map((k) => ({
      value: k, label: MODULES[k].label, icon: MODULES[k].icon, summary: MODULES[k].summary,
    })),
  };
})(window);
