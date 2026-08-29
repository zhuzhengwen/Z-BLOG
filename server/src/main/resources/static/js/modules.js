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
        { view: 'labels', title: '标签', hint: '文章分类标签' },
        { view: 'photos', title: '相册', hint: '上传和整理照片' },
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

    page: {
      label: '自定义页面',
      icon: "page",
      summary: '用页面搭建器拼出来的页面',
      // 页面走博客那套 hash 路由，#/p/{slug}
      entry: (app) => 'blog.html#/p/' + encodeURIComponent(cfg(app).slug || ''),
      // 不上顶栏导航 —— 卡片区已有入口，导航那排整体留空
      inTabs: false,
      fields: [
        { key: 'slug', label: '页面标识', type: 'text', def: '', required: true,
          hint: '在「页面」里建好并发布，然后把它的标识填在这里' },
      ],
      // 页面本身在后台首页的「站点」区管，不挂在这个应用下 ——
      // 同一个页面可以被多个「自定义页面」应用指过来，它不属于其中任何一个。
      adminTabs: [],
    },

    favlinks: {
      label: '收藏链接',
      icon: "link",
      summary: '博客「链接」栏目里收藏的那批网址',
      // 点这个图标进博客的收藏链接页；那一页读的就是打了 link 标签、
      // 正文含网址的已发布文章（和门户首页那块收藏链接墙同一份数据）。
      entry: () => 'blog.html#/category/link',
      // 不上顶栏导航 —— 门户首页本来就有一块收藏链接墙，卡片区也有入口，
      // 导航里再放就三处重复了。
      inTabs: false,
      fields: [],
      // 内容就是带 link 标签的文章，在博客那个应用的「文章」页里管，
      // 这里不再单开一套后台页签。
      adminTabs: [],
    },

    link: {
      label: '外部链接',
      icon: "link",
      summary: '跳到站外的任意网址',
      entry: (app) => normalizeUrl(cfg(app).url) || '#',
      // 不上顶栏导航 —— 卡片区已有入口，导航那排整体留空
      inTabs: false,
      fields: [
        { key: 'url', label: '网址', type: 'url', def: '', required: true,
          hint: '要带 http:// 或 https://' },
        { key: 'newTab', label: '新标签页打开', type: 'boolean', def: true },
        // 开着 = 这个链接进「收藏链接墙」（门户 + 博客），而不是当作一个门户图标。
        // 门户/我的页的图标网格会把它排除，收藏链接页/墙会把它列出来。
        { key: 'showInBlog', label: '收进收藏链接墙', type: 'boolean', def: false,
          hint: '开启后出现在门户和博客的「收藏链接」里，不再当作一个单独的门户图标' },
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
    return out;
  }

  function get(moduleName) {
    return MODULES[moduleName] || null;
  }

  /** 这个应用是不是「收藏链接墙」条目：启用的 link 应用、且勾了 showInBlog */
  function isBlogLink(app) {
    return !!app && app.module === 'link' && app.enabled !== false && cfg(app).showInBlog === true;
  }

  /** 从应用列表挑出收藏链接墙条目，映射成 { title, url, desc, color }（丢掉没网址的） */
  function blogLinks(apps) {
    return (apps || []).filter(isBlogLink).map((app) => ({
      title: app.title || '',
      url: normalizeUrl(cfg(app).url),
      desc: app.description || '',
      color: app.color || '',
    })).filter((l) => l.url);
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
    isBlogLink,
    blogLinks,
    /** 后台新建应用时的类型下拉 */
    options: () => Object.keys(MODULES).map((k) => ({
      value: k, label: MODULES[k].label, icon: MODULES[k].icon, summary: MODULES[k].summary,
    })),
  };
})(window);
