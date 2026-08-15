// Z-BLOG UniApp 配置（与 web 端保持一致）
const CONFIG = {
  // ── 数据来源 ────────────────────────────────────────────
  // 留空  = 直连 GitHub Issues（受 60次/小时 限流）
  // 填地址 = 走自建 Spring Boot 后端
  //
  // ⚠️ 真机调试时不能填 localhost —— 手机上的 localhost 是手机自己。
  //    要填电脑在局域网里的 IP，例如 'http://192.168.1.5:8080'。
  //
  // ⚠️ Android 9+ 默认禁止明文 HTTP。正式发版请用 https 域名；
  //    局域网 http 调试若被拦，在 HBuilderX 的 manifest.json 可视化界面
  //    「App 常用其他设置」里打开明文传输开关（各版本键名不同，故未写死在此仓库）。
  apiBase: '',

  owner: 'zhuzhengwen',
  repo:  'Z-BLOG',
  token: '',  // 不在代码中存储，防止 GitHub 自动吊销

  siteTitle:     'Z-BLOG',
  siteDesc:      '基于 GitHub Issues 的个人博客',
  siteStartDate: '2026-03-26',
  postsPerPage:  10,

  categories: [
    { label: 'article', name: '文章', icon: '📝', color: '#28a745' },
    { label: 'image',   name: '图片', icon: '🖼️', color: '#0969da' },
    { label: 'think',   name: '思考', icon: '💡', color: '#d73a49' },
    { label: 'note',    name: '笔记', icon: '📌', color: '#6f42c1' },
    { label: 'link',    name: '链接', icon: '🔗', color: '#e36209' },
    { label: 'music',   name: '音乐', icon: '🎵', color: '#ec4899' },
  ],

  cacheDuration: 5 * 60 * 1000,
}

export default CONFIG
