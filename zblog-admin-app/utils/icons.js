/**
 * 内联 SVG 线性图标 —— 换掉到处不统一、放大就糊的 emoji。
 *
 * 返回一个 data URI，直接喂给 <image :src> 或 CSS background-image。
 * .vue 页在 H5 和 App-plus 里都走 webview 渲染，SVG data URI 两端都认。
 * 描边用传入的 color，同一套图标据此在灰/蓝之间切换（选中态）。
 *
 * 图标取自 Feather（stroke 风格，24×24，stroke-width 2）。
 */

const PATHS = {
  // ── App 自有图标（门户 ZIcons 里没有的那几个，App 各 tab 页在用） ──────
  // 消息：气泡
  message: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  // 通讯录：一群人
  contacts: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  // 朋友圈：罗盘（发现）
  moments: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  // 服务器（登录页）
  server: '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
  // 加好友（新的朋友）
  'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  // 文章
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>',
  // 菜单 / 导航
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  // 警告（错误态）
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  // 空消息
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  // 评论：带小尾巴的方框气泡
  'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  // 回复：转向箭头
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7M5 12h14"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  'log-out': '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M14 7l5 5-5 5M19 12H9"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'more-horizontal': '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  shirt: '<path d="m8 3 4 2 4-2 5 4-3 4-2-1.5V21H8V9.5L6 11 3 7z"/>',
  laptop: '<rect x="4" y="4" width="16" height="12" rx="1.5"/><path d="M2 20h20l-2-4H4z"/>',
  lamp: '<path d="m7 3 10 0 3 9H4zM12 12v8M8 20h8"/>',
  sofa: '<path d="M5 11V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M4 11a2 2 0 0 1 2 2v4h12v-4a2 2 0 1 1 4 0v6H2v-6a2 2 0 0 1 2-2zM5 19v2M19 19v2"/>',
  utensils: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M17 3c-2 3-3 7-3 10h5V3zM17 13v8"/>',
  toy: '<circle cx="8" cy="6" r="2"/><circle cx="16" cy="6" r="2"/><path d="M5 13a7 7 0 0 1 14 0v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM9 13h.01M15 13h.01M10 17a3 3 0 0 0 4 0"/>',
  bike: '<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="m5.5 17.5 4-8h4l5 8h-9l-3-5M14 5h3"/>',
  bottle: '<path d="M9 3h6M10 3v4l-3 3v9a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9l-3-3V3M7 13h10"/>',

  // ── 门户共用图标库（与 server/.../js/icons.js#ZIcons 一一对应） ──────────
  // 站长在 PC 后台按名字给应用挑图标，App 得认同一批名字才能照原样画出来。
  // 名字重复的（image / link / user / heart / camera / settings…）以这套为准，
  // 保证 App 上的应用图标和门户长得一样。
  // ── 内容 ──
  note:     '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H15l5 5v12.5A1.5 1.5 0 0 1 18.5 22h-13A1.5 1.5 0 0 1 4 20.5z"/><path d="M14.5 3v5.5H20"/><path d="M8.5 13h7M8.5 17h4.5"/>',
  book:     '<path d="M3 4.5A1.5 1.5 0 0 1 4.5 3H9a3 3 0 0 1 3 3v14a2.5 2.5 0 0 0-2.5-2.5H3z"/><path d="M21 4.5A1.5 1.5 0 0 0 19.5 3H15a3 3 0 0 0-3 3v14a2.5 2.5 0 0 1 2.5-2.5H21z"/>',
  pen:      '<path d="M4 20h4L20.5 7.5a2.12 2.12 0 0 0-3-3L5 17z"/><path d="M15 6l3 3"/>',
  page:     '<path d="M5.5 3h8L19 8.5v12a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 20.5v-16A1.5 1.5 0 0 1 5.5 3z"/><path d="M13 3v6h6"/>',
  folder:   '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2.5h9A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  bookmark: '<path d="M6 3.5h12a.5.5 0 0 1 .5.5v16.2a.5.5 0 0 1-.78.41L12 16.5l-5.72 4.11a.5.5 0 0 1-.78-.41V4a.5.5 0 0 1 .5-.5z"/>',
  // ── 媒体 ──
  image:    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15.5 16 11l-8 8"/>',
  camera:   '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.7l1.3-2h6.9l1.3 2h2.8A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><circle cx="12" cy="13" r="3.5"/>',
  music:    '<path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  video:    '<rect x="3" y="5.5" width="13" height="13" rx="2"/><path d="m16 10.5 5-3v9l-5-3z"/>',
  play:     '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/>',
  // ── 工具 ──
  link:     '<path d="M10 13.5a4 4 0 0 0 5.66 0l3-3A4 4 0 0 0 13 4.84l-1.7 1.7"/><path d="M14 10.5a4 4 0 0 0-5.66 0l-3 3A4 4 0 0 0 11 19.16l1.7-1.7"/>',
  globe:    '<circle cx="12" cy="12" r="9"/><path d="M3.5 9.5h17M3.5 14.5h17"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7.5 9.5 3 2.5-3 2.5M13 15h4"/>',
  code:     '<path d="m8.5 8.5-4 3.5 4 3.5M15.5 8.5l4 3.5-4 3.5M13.5 5l-3 14"/>',
  chart:    '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16.5v-4M12.5 16.5v-8M17 16.5v-5.5"/>',
  grid:     '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 14.5a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.55-1.06 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1.5z"/>',
  search:   '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  lock:     '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  eye:      '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':'<path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.5 3.3M6.3 6.3A17 17 0 0 0 2 12s3.5 7 10 7a9.5 9.5 0 0 0 4.4-1M3 3l18 18M9.5 9.5a3 3 0 0 0 4.2 4.2"/>',
  check:    '<path d="M20 6 9 17l-5-5"/>',
  // ── 人与交流 ──
  user:     '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  users:    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4"/><path d="M18 14.6a6.5 6.5 0 0 1 3.5 5.4"/>',
  chat:     '<path d="M20.5 12.5c0 4-3.8 7.2-8.5 7.2a9.8 9.8 0 0 1-2.6-.35L4.5 21l1.3-3.6A6.9 6.9 0 0 1 3.5 12.5c0-4 3.8-7.2 8.5-7.2s8.5 3.2 8.5 7.2z"/>',
  mail:     '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
  heart:    '<path d="M12 20.3 4.9 13.4a4.5 4.5 0 0 1 6.4-6.3l.7.7.7-.7a4.5 4.5 0 0 1 6.4 6.3z"/>',
  'thumbs-up': '<path d="M7 21H3V10h4m0 11h11a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 19.4 10H15l.5-4a2.5 2.5 0 0 0-2.5-3l-6 7zm0 0V10"/>',
  star:     '<path d="m12 3.6 2.6 5.3 5.9.85-4.25 4.15 1 5.85L12 17l-5.25 2.75 1-5.85L3.5 9.75l5.9-.85z"/>',
  // ── 其它 ──
  plus:     '<path d="M12 5v14M5 12h14"/>',
  home:     '<path d="m3.5 10.5 8.5-7 8.5 7V20a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3.5 20z"/><path d="M9.5 21.5v-7h5v7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock:    '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>',
  cloud:    '<path d="M7 19a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.4 1.6A3.9 3.9 0 0 1 17.5 19z"/>',
  box:      '<path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/>',
  compass:  '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  // ── 社交 / 外链 ──
  rss:      '<path d="M5 11a9 9 0 0 1 9 9M5 5a15 15 0 0 1 15 15"/><circle cx="5.5" cy="18.5" r="1.4"/>',
  github:   '<path d="M9 19c-4 1.3-4-2-6-2.5m12 4.5v-3.6a3 3 0 0 0-.9-2.3c3-.3 6-1.5 6-6.6a5 5 0 0 0-1.4-3.5 4.6 4.6 0 0 0-.1-3.5s-1.1-.3-3.6 1.4a12.4 12.4 0 0 0-6.6 0C6.4 1.6 5.3 1.9 5.3 1.9a4.6 4.6 0 0 0-.1 3.5A5 5 0 0 0 3.8 8.9c0 5 3 6.3 6 6.6a3 3 0 0 0-.9 2.3V21"/>',
  twitter:  '<path d="M22 4.5a8.4 8.4 0 0 1-2.5.7A4.3 4.3 0 0 0 21.4 3a8.4 8.4 0 0 1-2.7 1A4.2 4.2 0 0 0 11.5 7.8a11.9 11.9 0 0 1-8.6-4.4 4.2 4.2 0 0 0 1.3 5.6A4.2 4.2 0 0 1 2.3 8.5v.05a4.2 4.2 0 0 0 3.4 4.1 4.2 4.2 0 0 1-1.9.07 4.2 4.2 0 0 0 3.9 2.9A8.5 8.5 0 0 1 2 17.5a12 12 0 0 0 6.3 1.8c7.5 0 11.7-6.3 11.7-11.7v-.5A8.4 8.4 0 0 0 22 4.5z"/>',
  send:     '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  'external-link':'<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  hash:     '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  at:       '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  // ── 动作 ──
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  upload:   '<path d="M12 21V9M7 8l5-5 5 5M5 21h14"/>',
  edit:     '<path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  trash:    '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14"/>',
  share:    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  bell:     '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  tag:      '<path d="M20.6 13.4 13 21l-9-9V4h8l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.2"/>',
  zap:      '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  // ── 生活 / 物件 ──
  'map-pin':'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  phone:    '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  coffee:   '<path d="M4 8h14v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M18 8h1.5a2.5 2.5 0 0 1 0 5H18"/><path d="M7 3v2M11 3v2M15 3v2"/>',
  'book-open':'<path d="M12 6.5C10.5 5 8 4.5 3 4.5V18c5 0 7.5.5 9 2 1.5-1.5 4-2 9-2V4.5c-5 0-7.5.5-9 2z"/><path d="M12 6.5V20"/>',
  gift:     '<rect x="3.5" y="9" width="17" height="12" rx="1.5"/><path d="M3.5 13h17M12 9v12"/><path d="M12 9C11 6 9 5 7.5 5a2 2 0 0 0 0 4zM12 9c1-3 3-4 4.5-4a2 2 0 0 1 0 4z"/>',
  cart:     '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12.5a2 2 0 0 0 2 1.6h8.4a2 2 0 0 0 2-1.5L22 7H6"/>',
  sun:      '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
  moon:     '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  feather:  '<path d="M20.2 3.8a5.5 5.5 0 0 0-7.8 0L4 12.2V20h7.8l8.4-8.4a5.5 5.5 0 0 0 0-7.8z"/><path d="M16 8 2 22M17.5 11.5H9"/>',
  smile:    '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  flag:     '<path d="M5 21V4c3-2 6 2 9 0v9c-3 2-6-2-9 0"/>',
  award:    '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 8 5-3 5 3-1.5-8"/>',
  palette:  '<path d="M12 3a9 9 0 0 0 0 18 2.5 2.5 0 0 0 2-4 2.5 2.5 0 0 1 2-4h1a4 4 0 0 0 4-4 9 9 0 0 0-9-6z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/>',
  // ── 工作 / 技术 ──
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M3 12h18"/>',
  graduation:'<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1 2.7 3 6 3s6-2 6-3v-5"/>',
  cpu:      '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2"/>',
  database: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  wrench:   '<path d="M14.5 6.5a4 4 0 0 0 5 5l-8 8a2.8 2.8 0 0 1-4-4l8-8a4 4 0 0 0-1-1z"/>',
  layers:   '<path d="m12 2 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>',
  shield:   '<path d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5z"/>',
  key:      '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.2-8.2M17 5l2 2M15 7l2 2"/>',
  film:     '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
  headphones:'<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="14" width="4" height="6" rx="1.5"/><rect x="17.5" y="14" width="4" height="6" rx="1.5"/>',
  mic:      '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
}

/**
 * name → data URI，color 例如 '#4d5edb'。
 * opts.filled=true 让图标实心（fill 同 stroke），用于「已点赞」的实心红心。
 */
export function hasIcon(name) {
  return Object.prototype.hasOwnProperty.call(PATHS, name)
}

/** 后台图标选择器的候选列表（与门户 ZIcons.names() 同一批名字、同一顺序） */
export function iconNames() {
  return Object.keys(PATHS)
}

export function iconUri(name, color = '#65748a', opts = {}) {
  const inner = PATHS[name] || ''
  const fill = opts && opts.filled ? color : 'none'
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="' + fill + '" stroke="' + color +
    '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

/**
 * 墨语 品牌图标（聊天气泡里一支钢笔尖 —— 记录 + 聊天）。
 * 登录页 / 关于页可直接内联用，换皮时只改这一处。
 * tile=true 带青蓝圆角底（当独立 logo 用），
 * tile=false 只出气泡本体（贴在别的底色上时用）。
 */
export function brandLogo({ tile = true } = {}) {
  const base = tile
    ? '<rect x="16" y="16" width="480" height="480" rx="116" fill="url(#my-bg)"/>' +
      '<rect x="16" y="16" width="480" height="250" rx="116" fill="#ffffff" opacity="0.10"/>'
    : ''
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">' +
      '<defs>' +
        '<linearGradient id="my-bg" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#4fa6b8"/><stop offset="1" stop-color="#4d5edb"/>' +
        '</linearGradient>' +
        '<linearGradient id="my-nib" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#3f8ea0"/><stop offset="1" stop-color="#1e3a44"/>' +
        '</linearGradient>' +
      '</defs>' +
      base +
      // 气泡本体 + 小尾巴
      '<path d="M150 300 L132 356 L214 300 Z" fill="#ffffff"/>' +
      '<rect x="112" y="120" width="288" height="210" rx="60" fill="#ffffff"/>' +
      // 钢笔尖：向下三角 + 中缝 + 出气孔
      '<g fill="url(#my-nib)">' +
        '<path d="M256 300 L206 172 A54 54 0 0 1 306 172 Z"/>' +
      '</g>' +
      '<rect x="251" y="205" width="10" height="86" rx="5" fill="#ffffff"/>' +
      '<circle cx="256" cy="196" r="15" fill="#ffffff"/>' +
    '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

// ── 图标色阶 ────────────────────────────────────────────
// 图标是 JS 拼出来的 SVG，描边色得在脚本里定，CSS 令牌够不到。
// 以前各页直接写 '#6b788b' / '#fff' 这类字面量，深色下一律不翻转——
// 于是暗底上出现一排几乎看不见的浅灰图标。这里把图标色收敛成「色阶名」，
// 名字与 uni.scss 的文字/语义令牌一一对应，明暗两套值在这里翻转。

import { isDark, effectivePrimary } from './theme.js'

const TONES = {
  light: {
    ink: '#202b3b', dim: '#56657a', faint: '#65748a', mute: '#6b788b',
    onPrimary: '#ffffff',
    ok: '#16a34a', warn: '#d97706', danger: '#dc2626', like: '#ef4444',
  },
  dark: {
    ink: '#e9eef6', dim: '#b0bdce', faint: '#99a8bc', mute: '#8c9bb0',
    onPrimary: '#111720',
    ok: '#4ec78a', warn: '#e0a45b', danger: '#f0817f', like: '#f56b6b',
  },
}

/**
 * 色阶名 → 当前深浅下的实际色值。
 * 认 'primary'（跟用户主题色，深色下已提亮）和上表里的名字；
 * 传进来的要是已经是个 hex（老调用/特殊场景），原样放行。
 */
export function tone(name) {
  if (!name) return TONES[isDark() ? 'dark' : 'light'].ink
  if (String(name).charAt(0) === '#') return name
  if (name === 'primary') return effectivePrimary()
  const set = TONES[isDark() ? 'dark' : 'light']
  return set[name] || set.ink
}

/** iconUri 的色阶版：icon('search', 'faint')，深色自动翻转 */
export function icon(name, toneName) {
  return iconUri(name, tone(toneName))
}
