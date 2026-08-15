/**
 * Z-BLOG 配置文件
 * 修改此文件以配置你的博客
 */
const CONFIG = {
  // ========== 数据来源 ==========
  // 这份配置服务于 GitHub Pages 静态站，默认走 GitHub Issues。
  //
  // 留空  = 直连 GitHub Issues（受 60次/小时 限流）
  // 填地址 = 走自建 Spring Boot 后端，例如 'http://localhost:8080'
  //
  // 注意：Spring Boot 单体自带一份独立配置（server/src/main/frontend/config.js），
  // 那份的 apiBase 固定为 '/'（同源）。改这里不会影响单体。
  apiBase: '',

  // ========== 必填：GitHub 仓库信息 ==========
  // 走自建后端时，owner/repo 仅用于拼接接口路径，token 不再需要
  owner: 'zhuzhengwen',   // GitHub 用户名或组织名
  repo:  'Z-BLOG',       // 仓库名称（Issues 所在仓库）
  token: '',             // GitHub Token（可选，用于提升 API 限额至 5000次/小时/账号）

  // ========== 博客基本信息 ==========
  siteTitle:  'Z-BLOG',
  siteDesc:   '基于 GitHub Issues 的个人博客',
  siteAuthor: 'Author',
  siteAvatar: '', // 头像 URL，留空则使用 GitHub 头像

  // ========== 分页 ==========
  postsPerPage: 10,

  // ========== 分类定义 ==========
  // 对应 GitHub Issue 的 Label，请在 GitHub 仓库中创建同名 Label
  categories: [
    { label: 'article', name: '文章', icon: '📝', color: '#28a745', desc: '长篇文章与教程' },
    { label: 'image',   name: '图片', icon: '🖼️', color: '#0969da', desc: '图片与摄影作品' },
    { label: 'think',   name: '思考', icon: '💡', color: '#d73a49', desc: '思考与随想' },
    { label: 'note',    name: '笔记', icon: '📌', color: '#6f42c1', desc: '随记与短笔记' },
    { label: 'link',    name: '链接', icon: '🔗', color: '#e36209', desc: '收藏的链接' },
    { label: 'music',   name: '音乐', icon: '🎵', color: '#ec4899', desc: '背景音乐歌单' },
  ],

  // ========== 网站备案信息 ==========
  // 填写后自动显示在 footer，留空则不显示对应项
  beian: {
    icp:         '',   // ICP备案号，如：粤ICP备12345678号
    police:      '',   // 公安网备案号（显示文字），如：粤公网安备 44010602012345号
    policeCode:  '',   // 公安网备案号（纯数字，用于生成跳转链接），如：44010602012345
  },

  // ========== 缓存时长（毫秒）==========
  cacheDuration: 5 * 60 * 1000, // 5 分钟
};
