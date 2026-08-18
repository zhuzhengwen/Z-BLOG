/**
 * 模块类型注册表。
 *
 * 一个「应用」= 门户首页上的一个图标 = apps 表里的一行。
 * 那一行的 module 字段指向这里的一个条目，条目说了三件事：
 *
 *   entry(app)     点了图标去哪
 *   fields         这个模块能配什么，后台照着它渲染配置表单
 *   adminTabs      这个模块在后台还有哪些独立的管理页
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
      fields: [
        { key: 'perPage', label: '每页文章数', type: 'number', min: 1, max: 50, def: 10,
          hint: '首页和栏目页一次显示多少篇' },
        { key: 'showSidebar', label: '显示侧边栏', type: 'boolean', def: true,
          hint: '关掉之后正文占满整行，手机上本来就是关的' },
        { key: 'defaultMenu', label: '默认栏目', type: 'text', def: '',
          hint: '填栏目菜单的名字，进博客先落在这个栏目；留空则显示全部' },
      ],
      // 博客的内容管理沿用后台已有的那几个页签，不必再造一遍
      adminTabs: [
        { view: 'list', title: '文章' },
        { view: 'menus', title: '栏目菜单' },
        { view: 'labels', title: '标签' },
      ],
    },

    photos: {
      label: '相册',
      icon: "image",
      summary: '照片墙',
      entry: () => 'photos.html',
      fields: [
        { key: 'columns', label: '每行张数', type: 'number', min: 1, max: 6, def: 3 },
        { key: 'album', label: '只看某个相册', type: 'text', def: '',
          hint: '留空显示全部相册' },
      ],
      adminTabs: [{ view: 'photos', title: '相册' }],
    },

    page: {
      label: '自定义页面',
      icon: "page",
      summary: '用页面搭建器拼出来的页面',
      // 页面走博客那套 hash 路由，#/p/{slug}
      entry: (app) => 'blog.html#/p/' + encodeURIComponent(cfg(app).slug || ''),
      fields: [
        { key: 'slug', label: '页面标识', type: 'text', def: '', required: true,
          hint: '在「页面」里建好并发布，然后把它的标识填在这里' },
      ],
      // 页面本身在后台首页的「站点」区管，不挂在这个应用下 ——
      // 同一个页面可以被多个「自定义页面」应用指过来，它不属于其中任何一个。
      adminTabs: [],
    },

    link: {
      label: '外部链接',
      icon: "link",
      summary: '跳到站外的任意网址',
      entry: (app) => cfg(app).url || '#',
      fields: [
        { key: 'url', label: '网址', type: 'url', def: '', required: true,
          hint: '要带 http:// 或 https://' },
        { key: 'newTab', label: '新标签页打开', type: 'boolean', def: true },
      ],
      adminTabs: [],
    },

    me: {
      label: '我的',
      icon: "user",
      summary: '登录、注册、个人中心',
      // 这个模块不跳页面，门户就地弹出面板，所以 entry 返回空
      entry: () => '',
      inline: true,
      fields: [
        { key: 'allowRegister', label: '开放注册', type: 'boolean', def: true,
          hint: '关掉之后只剩登录，账号由站长在「用户」里创建' },
        { key: 'notice', label: '注册页提示语', type: 'textarea', def: '',
          hint: '例如说明审核大概多久' },
      ],
      // 用户是全站的，不是某个应用的内部结构，所以放在后台首页的「站点」区，
      // 不挂在这个应用下面。这里只剩它自己的配置（开不开放注册）。
      adminTabs: [],
    },
  };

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
    /** 后台新建应用时的类型下拉 */
    options: () => Object.keys(MODULES).map((k) => ({
      value: k, label: MODULES[k].label, icon: MODULES[k].icon, summary: MODULES[k].summary,
    })),
  };
})(window);
