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
  // 消息：气泡
  message: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  // 通讯录：一群人
  contacts: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  // 朋友圈：罗盘（发现）
  moments: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  // 我的：单人
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  // 服务器（登录页）
  server: '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
  // 锁（密码）
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  // 加号
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  // 搜索
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  // 加好友（新的朋友）
  'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  // 文章
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>',
  // 菜单 / 导航
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  // 标签
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
  // 相册 / 图片
  image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  // 设置
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  // 警告（错误态）
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  // 空消息
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  // 点赞：心形（配合 iconUri(_, _, { filled: true }) 变实心红心）
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  // 评论：带小尾巴的方框气泡
  'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  // 回复：转向箭头
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  // 外链（应用入口里的「外部链接」）
  link: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  // 网格（「门户应用」分区标题的小图标）
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  // 拍照
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  // 抖动 / 闪电（窗口抖动入口）
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
}

/**
 * name → data URI，color 例如 '#2563eb'。
 * opts.filled=true 让图标实心（fill 同 stroke），用于「已点赞」的实心红心。
 */
export function iconUri(name, color = '#94a3b8', opts = {}) {
  const inner = PATHS[name] || ''
  const fill = opts && opts.filled ? color : 'none'
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="' + fill + '" stroke="' + color +
    '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

/**
 * z-chat 品牌图标（聊天气泡里的 Z）。
 * 和 static/z-chat-icon.svg 是同一套设计，登录页 / 关于页直接内联用，
 * 换皮时只改这一处。tile=true 带蓝色圆角底（当独立 logo 用），
 * tile=false 只出气泡本体（贴在别的底色上时用）。
 */
export function zChatLogo({ tile = true } = {}) {
  const base = tile
    ? '<rect x="16" y="16" width="480" height="480" rx="116" fill="url(#zc-bg)"/>' +
      '<rect x="16" y="16" width="480" height="250" rx="116" fill="#ffffff" opacity="0.10"/>'
    : ''
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">' +
      '<defs>' +
        '<linearGradient id="zc-bg" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#4f8cff"/><stop offset="1" stop-color="#1d4ed8"/>' +
        '</linearGradient>' +
        '<linearGradient id="zc-z" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#1e40af"/>' +
        '</linearGradient>' +
      '</defs>' +
      base +
      '<path d="M168 322 L150 372 L228 322 Z" fill="#ffffff"/>' +
      '<rect x="120" y="128" width="272" height="198" rx="58" fill="#ffffff"/>' +
      '<g fill="url(#zc-z)">' +
        '<rect x="182" y="176" width="150" height="40" rx="10"/>' +
        '<polygon points="298,176 332,176 214,286 180,286"/>' +
        '<rect x="182" y="246" width="150" height="40" rx="10"/>' +
      '</g>' +
    '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}
