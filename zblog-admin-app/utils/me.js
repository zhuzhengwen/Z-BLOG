/**
 * 「我的」共享状态：QQ 风顶部头像栏和左侧抽屉都读这里，避免各拉一遍。
 *
 * 一个 Vue.observable 存 profile / owner / 门户应用分组 / 是否有收藏链接，
 * 组件里直接读 meState.xxx 就是响应式的。TTL 5 分钟，和原「我的」页一致。
 */
import Vue from 'vue'
import api from './request.js'
import { getServer } from './auth.js'
import { onWall, onGrid, normalizeUrl } from './links.js'

const CACHE_TTL = 5 * 60 * 1000

export const meState = Vue.observable({
  at: 0,
  profile: {},
  owner: false,
  appGroups: [],
  hasLinks: false,
})

export function meFresh() {
  return !!(meState.at && (Date.now() - meState.at) < CACHE_TTL)
}

/** 退出登录时清空，别把上一位的资料带给下一位 */
export function clearMe() {
  meState.at = 0
  meState.profile = {}
  meState.owner = false
  meState.appGroups = []
  meState.hasLinks = false
}

/** 站内绝对路径补服务器地址；已经是整地址的原样返回 */
function absolute(url, base) {
  return url && url.charAt(0) === '/' ? base + url : url
}

/** 每个门户应用该跳哪，镜像门户 js/modules.js 的 entry()（也用来过滤「有地址的」） */
export function appEntry(a) {
  const base = getServer().replace(/\/$/, '')
  let cfg = {}
  try { cfg = a.config ? JSON.parse(a.config) : {} } catch (e) { cfg = {} }
  switch (a.module) {
    case 'blog':   return base + '/blog.html'
    case 'photos': return base + '/photos.html'
    case 'link':   return absolute(normalizeUrl(cfg.url), base)
    default:       return base + '/'
  }
}

/** 按应用类型分组，空类型不出现，未归类的垫最后一组（无标题） */
function groupApps(apps, categories) {
  const byId = {}
  const groups = (categories || []).map((c) => {
    const g = { title: c.title, apps: [] }
    byId[c.id] = g
    return g
  })
  const rest = { title: '', apps: [] }
  apps.forEach((a) => { (byId[a.categoryId] || rest).apps.push(a) })
  if (rest.apps.length) groups.push(rest)
  return groups.filter((g) => g.apps.length)
}

/** 拉齐资料 + 是否站长 + 门户应用；缓存新鲜就直接返回，不打网络 */
export async function loadMe(force) {
  if (!force && meFresh()) return meState

  const [profile, who, cfg] = await Promise.all([
    api.getMyProfile().catch(() => null),
    api.whoami().catch(() => null),
    api.siteConfig().catch(() => null),
  ])

  if (profile) meState.profile = profile
  meState.owner = !!(who && who.user && who.user.owner)

  if (cfg) {
    const list = cfg.apps || []
    const usable = list.filter((a) => a.enabled !== false && appEntry(a))
    meState.appGroups = groupApps(usable.filter(onGrid), cfg.categories || [])
    meState.hasLinks = list.some(onWall)
  } else {
    meState.appGroups = []
    meState.hasLinks = false
  }

  meState.at = Date.now()
  return meState
}
