/**
 * 登录状态：服务器地址 + 令牌 + 登录名，全部存在本机 storage。
 *
 * 服务端给 App 走的是 Bearer token（网页后台那套 session cookie 在
 * 打包后的 App 里用不了：没有 cookie jar，也读不到 XSRF-TOKEN）。
 */

const KEY_SERVER = 'zblog_admin_server'
const KEY_TOKEN  = 'zblog_admin_token'
const KEY_LOGIN  = 'zblog_admin_login'

/**
 * 发布环境固定服务器地址。登录页不再让用户填地址，全 App 都连这里。
 * 换服务器（换域名 / 上 https）只改这一行。
 */
let defaultServer = 'http://101.37.18.126'
// #ifdef H5
// 本地 H5 预览通过同源代理访问接口，避免浏览器跨域预检被服务端拒绝。
if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  defaultServer = location.origin
}
// #endif
export const DEFAULT_SERVER = defaultServer

// ── 服务器地址 ─────────────────────────────────────────────

/** 补全协议、去掉结尾斜杠，避免拼出 http://x//api 这种地址 */
export function normalizeServer(url) {
  let s = (url || '').trim()
  if (!s) return ''
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s
  return s.replace(/\/+$/, '')
}

export function getServer() {
  return uni.getStorageSync(KEY_SERVER) || DEFAULT_SERVER
}

export function setServer(url) {
  uni.setStorageSync(KEY_SERVER, normalizeServer(url))
}

// ── 令牌 ───────────────────────────────────────────────────

export function getToken() {
  return uni.getStorageSync(KEY_TOKEN) || ''
}

export function getLogin() {
  return uni.getStorageSync(KEY_LOGIN) || ''
}

export function isLoggedIn() {
  return !!(getServer() && getToken())
}

/**
 * 清掉本机登录态（不发请求），令牌失效或退出时用。
 *
 * 顺手把 H5 端的 Cookie 也清了 —— 之前遇到过「以站长登录，退出后再登另一账号
 * 依然是站长」的坑：网页那套 session 认证会写 JSESSIONID Cookie，只吊销 Bearer
 * 令牌不动 Cookie 的话，服务端会在下次请求里先按 session 恢复出旧身份。
 */
export function clearAuth() {
  uni.removeStorageSync(KEY_TOKEN)
  uni.removeStorageSync(KEY_LOGIN)

  // #ifdef H5
  try {
    document.cookie.split(';').forEach((c) => {
      const eq = c.indexOf('=')
      const name = (eq > -1 ? c.substr(0, eq) : c).trim()
      if (!name) return
      // 覆盖到根路径 + 当前域，两条都写，够清掉 JSESSIONID / XSRF-TOKEN
      document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
      document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=' + location.hostname
    })
  } catch (e) { /* 非 H5 环境或 document 不可用，忽略 */ }
  // #endif
}

// ── 登录 / 退出 ────────────────────────────────────────────

/** 拿一个"小米 14 · Android 15"之类的设备名，纯粹方便日后辨认 */
function deviceName() {
  try {
    const info = uni.getSystemInfoSync()
    const model = info.model || info.brand || '未知设备'
    const os = [info.osName || info.platform, info.osVersion].filter(Boolean).join(' ')
    return os ? `${model} · ${os}` : String(model)
  } catch (e) {
    return ''
  }
}

/**
 * 登录并保存令牌。
 * server 单独传进来是因为登录时 storage 里还没有它。
 */
export function login(server, username, password) {
  const base = normalizeServer(server)

  return new Promise((resolve, reject) => {
    uni.request({
      url: base + '/api/admin/app/login',
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      timeout: 15000,
      data: { username, password, device: deviceName() },
      success: (res) => {
        if (res.statusCode === 200 && res.data && res.data.token) {
          uni.setStorageSync(KEY_SERVER, base)
          uni.setStorageSync(KEY_TOKEN, res.data.token)
          uni.setStorageSync(KEY_LOGIN, res.data.login || username)
          resolve(res.data)
          return
        }
        if (res.statusCode === 401) {
          reject(new Error('用户名或密码错误'))
          return
        }
        if (res.statusCode === 404) {
          reject(new Error('地址能通，但没有 App 登录接口 —— 服务端版本太旧，请先更新并重启'))
          return
        }
        reject(new Error(messageOf(res) || `登录失败（${res.statusCode}）`))
      },
      fail: () => {
        reject(new Error('连不上服务器，请检查地址、网络，以及服务端是否已启动'))
      },
    })
  })
}

/**
 * 自助注册。落库即 pending，等站长审核通过才能登录，所以成功后【不】发令牌、
 * 也不写登录态 —— 返回后端那句提示，交给页面显示。
 *
 * 走公开的 /api/auth/register（已在 SecurityConfig 豁免 CSRF），
 * 和 login 一样用裸 uni.request：此刻还没有令牌。
 */
export function register(server, username, password, name) {
  const base = normalizeServer(server)

  return new Promise((resolve, reject) => {
    uni.request({
      url: base + '/api/auth/register',
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      timeout: 15000,
      data: { login: username, password, name: name || '' },
      success: (res) => {
        if (res.statusCode === 201 || res.statusCode === 200) {
          resolve(res.data || {})
          return
        }
        if (res.statusCode === 403) {
          reject(new Error(messageOf(res) || '本站暂不开放注册'))
          return
        }
        if (res.statusCode === 409) {
          reject(new Error(messageOf(res) || '这个用户名已经被注册了'))
          return
        }
        reject(new Error(messageOf(res) || `注册失败（${res.statusCode}）`))
      },
      fail: () => {
        reject(new Error('连不上服务器，请检查地址、网络，以及服务端是否已启动'))
      },
    })
  })
}

/** 退出：先告诉服务端吊销这个令牌，失败也照样清本地 */
export function logout() {
  const base = getServer()
  const token = getToken()

  return new Promise((resolve) => {
    if (!base || !token) { clearAuth(); resolve(); return }

    uni.request({
      url: base + '/api/admin/app/logout',
      method: 'POST',
      header: { Authorization: 'Bearer ' + token },
      timeout: 8000,
      complete: () => { clearAuth(); resolve() },
    })
  })
}

function messageOf(res) {
  return res && res.data && (res.data.message || res.data.error) || ''
}
