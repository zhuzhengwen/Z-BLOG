/**
 * 带令牌的请求封装。
 *
 * 统一处理三件事：拼服务器地址、附上 Authorization、令牌失效时踢回登录页。
 * 业务代码只管 await api.xxx()，拿到的就是解析好的数据。
 */

import { getServer, getToken, clearAuth } from './auth.js'

/** 令牌失效只提示一次，避免并发请求弹出一串 toast */
let kickedOut = false

function kickToLogin() {
  if (kickedOut) return
  kickedOut = true
  clearAuth()
  uni.showToast({ title: '登录已失效，请重新登录', icon: 'none', duration: 2000 })
  setTimeout(() => {
    uni.reLaunch({ url: '/pages/login/login' })
    kickedOut = false
  }, 800)
}

/** 从后端错误响应里挖出人话；挖不到就用状态码兜底 */
function errorMessage(res) {
  const body = res.data
  if (body && typeof body === 'object') {
    if (body.message) return body.message
    if (body.error) return body.error
  }
  if (typeof body === 'string' && body && body.length < 200) return body
  return `请求失败（${res.statusCode}）`
}

export function request(path, options = {}) {
  const base = getServer()
  const token = getToken()

  if (!base) return Promise.reject(new Error('还没设置服务器地址'))

  return new Promise((resolve, reject) => {
    uni.request({
      url: base + path,
      method: options.method || 'GET',
      data: options.data,
      timeout: options.timeout || 15000,
      header: Object.assign(
        { 'Content-Type': 'application/json' },
        token ? { Authorization: 'Bearer ' + token } : {},
        options.header || {}
      ),
      success: (res) => {
        if (res.statusCode === 401) {
          kickToLogin()
          reject(new Error('登录已失效'))
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
          return
        }
        reject(new Error(errorMessage(res)))
      },
      fail: () => reject(new Error('网络错误，请检查连接后重试')),
    })
  })
}

/** 上传图片：uni.uploadFile 是 multipart，不能走上面的 JSON 通道 */
export function uploadImage(filePath) {
  return upload('/api/admin/upload', filePath)
}

/** 同上，但落到「自己空间」，注册用户在编辑器里插图用 */
export function uploadImageMe(filePath) {
  return upload('/api/me/upload', filePath)
}

/**
 * 上传到相册：存盘的同时建一条相册记录。
 *
 * 走 /photos/upload 而不是「先 /upload 再 POST /photos」，
 * 是为了避免中途断网留下一张只在磁盘、不在相册里的孤儿图。
 */
export function uploadPhoto(filePath, { title = '', album = '' } = {}) {
  return upload('/api/admin/photos/upload', filePath, { title, album })
}

function upload(path, filePath, formData) {
  const base = getServer()
  const token = getToken()

  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: base + path,
      filePath,
      name: 'file',                 // 必须叫 file，对应后端 @RequestParam("file")
      formData: formData || {},
      header: token ? { Authorization: 'Bearer ' + token } : {},
      timeout: 60000,
      success: (res) => {
        if (res.statusCode === 401) {
          kickToLogin()
          reject(new Error('登录已失效'))
          return
        }
        // uploadFile 返回的 data 是字符串，得自己解析
        let body = {}
        try { body = JSON.parse(res.data || '{}') } catch (e) { /* 非 JSON，走下面的兜底 */ }

        if (res.statusCode >= 200 && res.statusCode < 300 && body.url) {
          resolve(body)
        } else {
          reject(new Error(body.message || `上传失败（${res.statusCode}）`))
        }
      },
      fail: () => reject(new Error('上传失败，请检查网络')),
    })
  })
}

// ── 业务接口 ───────────────────────────────────────────────

export default {
  /** 当前登录人，用来验证令牌还有效 */
  me() {
    return request('/api/admin/me')
  },

  /** 文章列表；state 传 open/closed 可只看已发布或草稿 */
  listPosts({ page = 1, perPage = 20, q = '', state = '' } = {}) {
    const params = [`page=${page}`, `per_page=${perPage}`]
    if (q) params.push('q=' + encodeURIComponent(q))
    if (state) params.push('state=' + encodeURIComponent(state))
    return request('/api/admin/posts?' + params.join('&'))
  },

  getPost(number) {
    return request('/api/admin/posts/' + number)
  },

  createPost(payload) {
    return request('/api/admin/posts', { method: 'POST', data: payload })
  },

  updatePost(number, payload) {
    return request('/api/admin/posts/' + number, { method: 'PUT', data: payload })
  },

  deletePost(number) {
    return request('/api/admin/posts/' + number, { method: 'DELETE' })
  },

  /** 只要名字，编辑器里选标签用 */
  labels() {
    return request('/api/admin/labels')
  },

  // ── 菜单 ─────────────────────────────────────────────────

  listMenus() {
    return request('/api/admin/menus')
  },

  createMenu(payload) {
    return request('/api/admin/menus', { method: 'POST', data: payload })
  },

  updateMenu(id, payload) {
    return request('/api/admin/menus/' + id, { method: 'PUT', data: payload })
  },

  deleteMenu(id) {
    return request('/api/admin/menus/' + id, { method: 'DELETE' })
  },

  /** 传按新顺序排好的 id 数组 */
  reorderMenus(ids) {
    return request('/api/admin/menus/order', { method: 'PUT', data: ids })
  },

  // ── 标签 ─────────────────────────────────────────────────

  /** 带颜色、描述和使用数 */
  listLabels() {
    return request('/api/admin/labels/detail')
  },

  createLabel(payload) {
    return request('/api/admin/labels', { method: 'POST', data: payload })
  },

  updateLabel(id, payload) {
    return request('/api/admin/labels/' + id, { method: 'PUT', data: payload })
  },

  /** 标签下还有文章时必须 force，否则后端返回 409 */
  deleteLabel(id, force = false) {
    return request('/api/admin/labels/' + id + (force ? '?force=true' : ''), { method: 'DELETE' })
  },

  // ── 相册 ─────────────────────────────────────────────────

  listPhotos(album = '') {
    return request('/api/admin/photos' + (album ? '?album=' + encodeURIComponent(album) : ''))
  },

  updatePhoto(id, payload) {
    return request('/api/admin/photos/' + id, { method: 'PUT', data: payload })
  },

  deletePhoto(id) {
    return request('/api/admin/photos/' + id, { method: 'DELETE' })
  },

  // ── 个人信息 ─────────────────────────────────────────────

  getProfile() {
    return request('/api/admin/profile')
  },

  updateProfile(payload) {
    return request('/api/admin/profile', { method: 'PUT', data: payload })
  },

  // ── 我的资料（任意登录用户，不限站长）─────────────────────
  //
  // 和上面 getProfile/updateProfile 的区别：那两个走 /api/admin，只有站长能用；
  // 这两个走 /api/me，App「我的」页给所有人用（reader 也能改自己的网站/简介）。

  /** 我是谁：/api/auth/me 是公开接口，带令牌时回当前登录者（含 owner 标记） */
  whoami() {
    return request('/api/auth/me')
  },

  /** 公开读一篇文章（含正文），朋友圈「阅读全文」用 */
  getPublicPost(number) {
    return request('/api/posts/' + number)
  },

  // ── 在「自己空间」发文（任意登录用户）─────────────────────
  //
  // 和上面 getPost/createPost 等（走 /api/admin，站长专属）平行的一套，
  // 走 /api/me/posts，注册用户也能用。App 编辑器按角色二选一。

  getMyPost(number) {
    return request('/api/me/posts/' + number)
  },
  createMyPost(payload) {
    return request('/api/me/posts', { method: 'POST', data: payload })
  },
  updateMyPost(number, payload) {
    return request('/api/me/posts/' + number, { method: 'PUT', data: payload })
  },
  deleteMyPost(number) {
    return request('/api/me/posts/' + number, { method: 'DELETE' })
  },

  /** 公开标签（返回对象数组，取名字用），非站长编辑器挑标签用 */
  publicLabelNames() {
    return request('/api/labels').then((list) => (list || []).map((l) => l.name || l))
  },

  /** 前台可见菜单（MenuDto，含 id/title），非站长编辑器归类用 */
  siteMenus() {
    return request('/api/site/menus')
  },

  getMyProfile() {
    return request('/api/me/profile')
  },

  updateMyProfile(payload) {
    return request('/api/me/profile', { method: 'PUT', data: payload })
  },

  // ── 社交：通讯录 / 朋友圈 / 私信 ──────────────────────────

  social: {
    /** 搜本站用户 */
    searchUsers(q) {
      return request('/api/me/social/users?q=' + encodeURIComponent(q || ''))
    },
    /** 看某人资料（含与我的关系） */
    userProfile(login) {
      return request('/api/me/social/users/' + encodeURIComponent(login))
    },
    /** 我的好友 */
    contacts() {
      return request('/api/me/social/contacts')
    },
    /** 别人发给我的、待处理的好友请求 */
    requests() {
      return request('/api/me/social/requests')
    },
    /** 申请加好友 */
    addFriend(login) {
      return request('/api/me/social/requests', { method: 'POST', data: { login } })
    },
    accept(id) {
      return request('/api/me/social/requests/' + id + '/accept', { method: 'POST' })
    },
    reject(id) {
      return request('/api/me/social/requests/' + id + '/reject', { method: 'POST' })
    },
    /** 删好友，也用于撤回自己发出的申请 */
    removeFriend(login) {
      return request('/api/me/social/friends/' + encodeURIComponent(login), { method: 'DELETE' })
    },
    /** 朋友圈：好友（含自己）的已发布文章 */
    moments(page = 1) {
      return request('/api/me/social/moments?page=' + page)
    },
    /** 会话列表（带未读） */
    conversations() {
      return request('/api/me/social/conversations')
    },
    /** 某个好友的聊天记录（拉取即标记已读） */
    messages(login) {
      return request('/api/me/social/messages/' + encodeURIComponent(login))
    },
    /** 发消息 */
    send(to, body) {
      return request('/api/me/social/messages', { method: 'POST', data: { to, body } })
    },
    /** 总未读数（轮询用） */
    unread() {
      return request('/api/me/social/unread')
    },
  },

  uploadImage,
  uploadImageMe,
  uploadPhoto,
}
