/**
 * 消息 / 互动轮询 + 系统通知栏提醒。
 *
 * 后端没接离线推送服务，App 存活时每隔几秒问一次：
 *   · 会话列表：谁给我发了新私信
 *   · 待处理好友请求
 *   · 我文章上的新点赞 / 新评论（/activity）
 * 有新的就往【手机系统通知栏】发一条通知（plus.push.createMessage），
 * 而不是在 App 里弹框。点通知跳到对应页面。
 *
 * 局限：这是「本地通知」，只在 App 进程还活着（前台或后台未被系统杀掉）时有效。
 *   Android 后台通常能继续跑定时器，iOS 进后台很快挂起。真正的「杀进程也能收」
 *   需要接 UniPush / 厂商离线推送（要在 DCloud 后台配应用 + 服务端下发），另说。
 */
import api from './request.js'
import { isLoggedIn } from './auth.js'
import { store, setUnread, setRequests, clearStore } from './store.js'

/** 轮询间隔：太短费电，太长收得慢，9 秒折中 */
const INTERVAL = 9000

let timer = null
let lastByPeer = null       // { login: unread }，null = 首轮（不提醒历史）
let lastRequests = null     // 上一轮待处理好友请求数，null = 首轮
let lastActivityAt = null   // 见过的最新互动时间(ISO)，null = 首轮
let pushInited = false

export function startNotify() {
  if (!isLoggedIn()) return
  initPushRouting()
  if (timer) return
  poll()
  timer = setInterval(poll, INTERVAL)
}

export function stopNotify() {
  if (timer) { clearInterval(timer); timer = null }
}

/** 退出登录时调用：停表 + 清状态 + 忘掉基线 */
export function resetNotify() {
  stopNotify()
  lastByPeer = null
  lastRequests = null
  lastActivityAt = null
  clearStore()
}

// ── 通知栏 ────────────────────────────────────────────────

/**
 * 往系统通知栏发一条本地通知。
 *
 * UniPush 2.0 必须用 uni.createPushMessage，旧的 plus.push.createMessage 不再生效。
 * payload 里塞点击后要跳的页面路径。
 */
function notify(title, content, route) {
  // #ifdef APP-PLUS
  try {
    uni.createPushMessage({
      title: title || '墨语',
      content: content || '',
      payload: route || '',
      // Android 8+ (API 26+) 需要 channelId，否则通知会被系统静默丢弃
      channelId: 'moyu_msg',
      category: 'msg',
      sound: 'system',
      // 覆盖上一条同 channelId 的通知？不：每条消息都要显示，别覆盖
      // cover: false 即默认行为，每条独立
    })
    return
  } catch (e) { /* 落到下面兜底 */ }
  // #endif

  // 非 App（H5 预览等）没有系统通知栏，给个轻提示，别完全无反馈
  // #ifndef APP-PLUS
  uni.showToast({ title: (title || '新通知'), icon: 'none' })
  // #endif
}

/**
 * 点击通知栏的通知：解析 payload 里的路径跳过去。只注册一次。
 *
 * UniPush 2.0 用 uni.onPushMessage 监听点击事件（type === 'click'）。
 */
function initPushRouting() {
  if (pushInited) return
  pushInited = true
  try {
    uni.onPushMessage((res) => {
      if (res.type !== 'click') return
      const route = res.data && res.data.payload
      if (route && typeof route === 'string' && route.charAt(0) === '/') {
        uni.navigateTo({ url: route, fail: () => uni.reLaunch({ url: route }) })
      }
    })
  } catch (e) { /* 不支持的平台跳过 */ }
}

/** [img]/[shake] 翻成人话，进通知栏文本 */
function preview(body) {
  if (!body) return ''
  if (body === '[shake]') return '[窗口抖动]'
  if (body.indexOf('[img]') === 0) return '[图片]'
  return body.length > 40 ? body.slice(0, 40) + '…' : body
}

// ── 轮询 ──────────────────────────────────────────────────

async function poll() {
  if (!isLoggedIn()) { stopNotify(); return }

  await pollMessages()
  await pollRequests()
  await pollActivity()
}

async function pollMessages() {
  try {
    const convs = await api.social.conversations() || []

    let total = 0
    const byPeer = {}
    for (const c of convs) { total += c.unread; byPeer[c.login] = c.unread }
    setUnread(total)

    if (lastByPeer !== null) {
      // 未读比上一轮变多、且我没在跟他聊的会话，逐个通知（限个数别刷屏）
      const bumped = convs.filter((c) =>
        c.unread > (lastByPeer[c.login] || 0) && c.login !== store.currentChat)
      bumped.slice(0, 3).forEach((c) => {
        notify('新消息 · ' + (c.name || c.login), preview(c.lastBody),
          '/pages/chat/chat?login=' + encodeURIComponent(c.login) +
          '&name=' + encodeURIComponent(c.name || c.login))
      })
    }
    lastByPeer = byPeer
  } catch (e) { /* 令牌失效时 request 已自处理；静默等下一轮 */ }
}

async function pollRequests() {
  try {
    const reqs = await api.social.requests() || []
    const count = reqs.length
    if (lastRequests !== null && count > lastRequests) {
      const who = (reqs[0] && (reqs[0].name || reqs[0].login)) || '有人'
      notify('新的好友申请', who + ' 请求加你为好友', '/pages/add-friend/add-friend')
    }
    lastRequests = count
    setRequests(count)
  } catch (e) { /* 好友红点不是关键路径 */ }
}

async function pollActivity() {
  try {
    const items = await api.social.activity(lastActivityAt || '') || []
    if (!items.length) {
      if (lastActivityAt === null) lastActivityAt = new Date().toISOString()
      return
    }
    // 后端按时间倒序，[0] 最新
    const newest = items[0].createdAt
    if (lastActivityAt === null) {
      // 首轮只建基线，不把历史互动全弹一遍
      lastActivityAt = newest
      return
    }
    // since 过滤后返回的都是新的：倒序取几条，正序提醒（旧→新）更自然
    items.slice(0, 5).reverse().forEach((it) => {
      const who = it.actorName || '有人'
      const title = it.type === 'like' ? '收到一个赞' : '收到一条评论'
      const content = it.type === 'like'
        ? who + ' 赞了《' + it.postTitle + '》'
        : who + ' 评论《' + it.postTitle + '》：' + preview(it.excerpt)
      notify(title, content, '/pages/article/article?number=' + it.postNumber)
    })
    lastActivityAt = newest
  } catch (e) { /* 静默 */ }
}
