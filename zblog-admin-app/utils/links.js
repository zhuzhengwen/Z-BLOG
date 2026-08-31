/**
 * 收藏链接判定，App 端只此一份，镜像门户 js/modules.js。
 *
 * 一个网址永远是门户上的一个图标；config.showOnWall 只决定「要不要【另外】
 * 也收进博客链接墙」。之前 apps / links / tab-me 各写一遍，改一处漏两处，
 * 三个页面现在都从这里取。历史上这个开关有过三种写法，showsOnWall 都认。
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

/**
 * 这条要不要收进博客链接墙。认历史上三种写法：
 *   showOnWall  —— 现在的字段
 *   placement   —— 上一版的三选一（wall / both 算上墙）
 *   showInBlog  —— 更早的布尔（true 算上墙）
 */
export function showsOnWall(cfg) {
  const c = cfg || {}
  if (c.showOnWall === true) return true
  if (c.showOnWall === false) return false
  if (c.placement === 'wall' || c.placement === 'both') return true
  if (c.placement === 'portal') return false
  return c.showInBlog === true
}

/** 这条要上收藏链接墙吗：启用的 link 应用、勾了「只在博客链接展示」、且真有网址 */
export function onWall(app) {
  if (!app || app.module !== 'link' || app.enabled === false) return false
  if (!showsOnWall(appConfig(app))) return false
  return !!String(appConfig(app).url || '').trim()
}

/** 这条要在图标网格里占一格吗：勾了「只在博客链接展示」的不占（摆到墙里了） */
export function onGrid(app) {
  return !(app && app.module === 'link' && showsOnWall(appConfig(app)))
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
