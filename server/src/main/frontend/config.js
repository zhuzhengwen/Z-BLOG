/**
 * Z-BLOG 配置 —— Spring Boot 单体专用
 *
 * 构建时由 maven-resources-plugin 覆盖到 static/config.js，
 * 顶掉仓库根目录那份（那份是给 GitHub Pages 静态站用的）。
 *
 * 页面本身（index.html / css / js）不复制，同样是构建时从根目录取，
 * 所以两套站的界面永远一模一样，不会各自长歪。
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
  beian: {
    icp:         '',
    police:      '',
    policeCode:  '',
  },

  // ========== 缓存时长（毫秒）==========
  cacheDuration: 5 * 60 * 1000,
};
