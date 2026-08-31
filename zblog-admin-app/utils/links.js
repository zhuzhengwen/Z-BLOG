/**
 * 「一条网址摆在哪」的判定，App 端只此一份。
 *
 * 镜像门户的 js/modules.js：一个 link 应用的 config.placement 说了算 ——
 *   portal  只当门户图标
 *   wall    只进收藏链接墙（门户首页那块、博客的收藏链接页、App 的收藏链接）
 *   both    两处都放
 *
 * 老数据里没有 placement，只有一个 showInBlog 布尔（勾上 = 只上墙），
 * 这里就地翻译，读的人只认 placement 一个字段。
 *
 * 之前 apps / links / tab-me 各写了一遍 showInBlog 判定，改一处漏两处 ——
 * 三个页面现在都从这里取。
 */

/** 解析应用的 config，坏 JSON 当空对象 */
export function appConfig(app) {
  if (!app) return {}
  try {
    const raw = typeof app.config === 'string' ? JSON.parse(app.config || '{}') : (app.config || {})
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch (e) {
    return {}
  }
}

/** portal / wall / both；非 link 应用一律 portal */
export function placementOf(app) {
  if (!app || app.module !== 'link') return 'portal'
  const cfg = appConfig(app)
  if (cfg.placement === 'wall' || cfg.placement === 'both' || cfg.placement === 'portal') return cfg.placement
  return cfg.showInBlog === true ? 'wall' : 'portal'
}

/** 这条要上收藏链接墙吗：启用的 link 应用、显示位置含墙、且真有网址 */
export function onWall(app) {
  if (!app || app.enabled === false) return false
  if (['wall', 'both'].indexOf(placementOf(app)) < 0) return false
  return !!String(appConfig(app).url || '').trim()
}

/** 这条要在图标网格里占一格吗：只上墙的不占（墙就在同一屏，露两次像两个东西） */
export function onGrid(app) {
  return !!app && placementOf(app) !== 'wall'
}

/**
 * 补成能跳出站的绝对地址。只填「www.baidu.com」时 webview 会当相对路径，
 * 拼成 本站/www.baidu.com —— 和门户 js/modules.js#normalizeUrl 同一条规则。
 */
export function normalizeUrl(raw) {
  const url = String(raw || '').trim()
  if (!url) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || /^(\/\/|#|\/)/.test(url)) return url
  return 'https://' + url
}
