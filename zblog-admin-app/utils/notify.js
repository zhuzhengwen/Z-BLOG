/**
 * 消息轮询 + 新消息弹窗。
 *
 * 后端没接推送服务，App 前台时每隔几秒问一次「会话列表 + 待处理好友请求」：
 *   · 把总未读写进 store.unread（底部「消息」tab 角标）
 *   · 把请求数写进 store.requests（「通讯录」tab 小红点）
 *   · 某个好友的未读比上一轮变多，且我此刻不在跟他聊天，就弹一个可点的弹窗
 *
 * 只在登录后、App 处于前台时跑；退到后台或退出登录就停，别在后台空耗电和流量。
 */
import api from './request.js'
import { isLoggedIn } from './auth.js'
import { store, setUnread, setRequests, clearStore } from './store.js'

/** 轮询间隔：太短费流量，太长收消息迟钝，9 秒是个折中 */
const INTERVAL = 9000

let timer = null
let lastByPeer = null    // { login: unread }，null 表示还没跑过第一轮（首轮不弹窗）
let lastRequests = null  // 上一轮待处理好友请求数，null 表示首轮（不弹窗）

export function startNotify() {
  if (timer || !isLoggedIn()) return
  poll()                        // 立刻先跑一次，别等第一个间隔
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
  clearStore()
}

async function poll() {
  if (!isLoggedIn()) { stopNotify(); return }

  try {
    const convs = await api.social.conversations()

    let total = 0
    const byPeer = {}
    for (const c of convs) {
      total += c.unread
      byPeer[c.login] = c.unread
    }
    setUnread(total)

    // 首轮只建基线，不弹窗 —— 否则一进 App 就把历史未读全弹一遍
    let popped = false
    if (lastByPeer !== null) {
      const bumped = convs.find(c =>
        c.unread > (lastByPeer[c.login] || 0) &&   // 这个人未读变多了
        c.login !== store.currentChat)             // 而且我没在跟他聊
      if (bumped) { popup(bumped); popped = true }
    }
    lastByPeer = byPeer

    // 好友申请：刷新红点，数量变多且这一轮没弹过私信时，弹一个可点的提醒
    try {
      const reqs = await api.social.requests()
      const count = reqs.length
      if (lastRequests !== null && count > lastRequests && !popped) {
        popupRequest(reqs[0])   // pendingRequests 按时间倒序，[0] 是最新一条
      }
      lastRequests = count
      setRequests(count)
    } catch (e) { /* 忽略：请求红点不是关键路径 */ }

  } catch (e) {
    // 令牌失效时 request 已自行跳登录页；这里静默，等下一轮或停表
  }
}

function popup(conv) {
  const preview = (conv.lastBody || '').slice(0, 24)
  uni.showModal({
    title: '新消息 · ' + (conv.name || conv.login),
    content: preview,
    confirmText: '查看',
    cancelText: '忽略',
    success: ({ confirm }) => {
      if (confirm) {
        uni.navigateTo({ url: '/pages/chat/chat?login=' + encodeURIComponent(conv.login)
          + '&name=' + encodeURIComponent(conv.name || conv.login) })
      }
    },
  })
}

function popupRequest(req) {
  const who = (req && (req.name || req.login)) || '有人'
  uni.showModal({
    title: '新的好友申请',
    content: who + ' 请求加你为好友',
    confirmText: '查看',
    cancelText: '忽略',
    success: ({ confirm }) => {
      if (confirm) uni.navigateTo({ url: '/pages/add-friend/add-friend' })
    },
  })
}
