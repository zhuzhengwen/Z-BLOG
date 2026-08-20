/**
 * Z-BLOG 配置
 *
 * 和页面一起放在 src/main/resources/static/ 下，Spring Boot 直接当静态资源提供，
 * 没有任何构建期复制 —— 改这里，重启（或 mvn process-resources）后即生效。
 *
 * 注意：菜单、站长信息这些现在以后台数据库里的为准，启动时从
 * /api/site/config 拉。这个文件里的同名字段只是接口拿不到时的兜底。
 */
const CONFIG = {
  // ========== 数据来源 ==========
  // '/' = 同源。页面和 API 由同一个 Spring Boot 进程提供，
  // 所以请求会打到 /repos/... 这种相对路径上，不存在跨域问题。
  // 部署到任何域名都不用改。
  apiBase: '/',

  // 走自建后端时，owner/repo 仅用于拼接接口路径，token 不再需要
  owner: 'zhuzhengwen',
  repo:  'Z-BLOG',
  token: '',

  // ========== 博客基本信息 ==========
  siteTitle:  'Z-BLOG',
  siteDesc:   '个人博客',
  siteAuthor: 'Author',
  siteAvatar: '',

  // ========== 分页 ==========
  postsPerPage: 10,

  // ========== 分类定义 ==========
  // 与数据库 labels 表中的 name 对应
  categories: [
    { label: 'article', name: '文章', icon: '📝', color: '#28a745', desc: '长篇文章与教程' },
    { label: 'image',   name: '图片', icon: '🖼️', color: '#0969da', desc: '图片与摄影作品' },
    { label: 'think',   name: '思考', icon: '💡', color: '#d73a49', desc: '思考与随想' },
    { label: 'note',    name: '笔记', icon: '📌', color: '#6f42c1', desc: '随记与短笔记' },
    { label: 'link',    name: '链接', icon: '🔗', color: '#e36209', desc: '收藏的链接' },
    { label: 'music',   name: '音乐', icon: '🎵', color: '#ec4899', desc: '背景音乐歌单' },
  ],

  // ========== 网站备案信息 ==========
  // 有后端时以后台「站点 → 备案信息」里填的为准，下面这份只是
  // 纯静态部署（GitHub Pages，没有 /api/site/config 可问）时的兜底。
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
 * 门户化之后每个注册用户都有自己的空间，博客和相册通过 ?u=login 指定看谁的，
 * 不带就是站长的。这里把它折进 CONFIG.owner —— 接口路径本来就是
 * /repos/{owner}/{repo}/issues，那个 owner 段过去一直被后端忽略，
 * 现在它就是空间的主人（见 BlogService#inSpace）。
 *
 * 放在这个文件是因为 blog.html 和 photos.html 都会加载它，而它们各自
 * 构造 GitHubAPI 的时机都在这之后。
 */
(function () {
  const u = new URLSearchParams(location.search).get('u');
  CONFIG.space = u ? u.trim().toLowerCase() : '';
  if (CONFIG.space) CONFIG.owner = CONFIG.space;
})();
