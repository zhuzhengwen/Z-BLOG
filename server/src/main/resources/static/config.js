/**
 * Z-BLOG 配置
 *
 * 和页面一起放在 src/main/resources/static/ 下，Spring Boot 直接当静态资源提供，
 * 没有任何构建期复制 —— 改这里，重启（或 mvn process-resources）后即生效。
 *
 * 注意：菜单、站长信息、备案号这些以后台数据库里的为准，启动时从
 * /api/site/config 拉。这个文件里的同名字段只是接口拿不到时的兜底。
 */
const CONFIG = {
  // ========== 数据来源 ==========
  // '/' = 同源。页面和 API 由同一个 Spring Boot 进程提供，
  // 部署到任何域名都不用改。
  apiBase: '/',

  // ========== 博客基本信息 ==========
  siteTitle:  'Z-BLOG',
  siteDesc:   '个人博客',
  siteAuthor: 'Author',
  siteAvatar: '',

  // ========== 分页 ==========
  postsPerPage: 10,

  // ========== 分类定义 ==========
  // 与数据库 labels 表中的 name 对应。后台配了菜单就以菜单为准，
  // 这份只在接口不可达时兜底。
  categories: [
    { label: 'article', name: '文章', icon: '📝', color: '#28a745', desc: '长篇文章与教程' },
    { label: 'image',   name: '图片', icon: '🖼️', color: '#0969da', desc: '图片与摄影作品' },
    { label: 'think',   name: '思考', icon: '💡', color: '#d73a49', desc: '思考与随想' },
    { label: 'note',    name: '笔记', icon: '📌', color: '#6f42c1', desc: '随记与短笔记' },
    { label: 'link',    name: '链接', icon: '🔗', color: '#e36209', desc: '收藏的链接' },
    { label: 'music',   name: '音乐', icon: '🎵', color: '#ec4899', desc: '背景音乐歌单' },
  ],

  // ========== 网站备案信息 ==========
  // 以后台「站点 → 备案信息」里填的为准，下面这份是接口不可达时的兜底。
  beian: {
    icp:         '',
    police:      '',
    policeCode:  '',
  },

  // ========== 缓存时长（毫秒）==========
  cacheDuration: 5 * 60 * 1000,
};

/**
 * 看谁的空间。
 *
 * 每个注册用户都有自己的空间，博客和相册通过 ?u=login 指定看谁的，
 * 不带就是站长的。接口那边收的也是 u 这个参数（见 BlogService#inSpace）。
 *
 * 放在这个文件是因为 blog.html 和 photos.html 都会加载它，而它们各自
 * 构造 ZApi 的时机都在这之后。
 */
(function () {
  const u = new URLSearchParams(location.search).get('u');
  CONFIG.space = u ? u.trim().toLowerCase() : '';
})();
