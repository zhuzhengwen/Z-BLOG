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
        const error = new Error(errorMessage(res))
        error.statusCode = res.statusCode
        reject(error)
      },
      fail: () => reject(new Error('网络错误，请检查连接后重试')),
    })
  })
}

/** 上传图片：uni.uploadFile 是 multipart，不能走上面的 JSON 通道 */
export function uploadImage(filePath, { addToAlbum = true } = {}) {
  return upload('/api/admin/upload', filePath, { addToAlbum: String(addToAlbum) })
}

/** 同上，但落到「自己空间」，注册用户在编辑器里插图用 */
export function uploadImageMe(filePath, { addToAlbum = true } = {}) {
  return upload('/api/me/upload', filePath, { addToAlbum: String(addToAlbum) })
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

/** 普通用户上传照片到自己的相册 */
export function uploadMyPhoto(filePath, { title = '', album = '' } = {}) {
  return upload('/api/me/photos/upload', filePath, { title, album })
}

/**
 * 上传一首歌到站长自己的歌单（直接通过审核）。
 *
 * 和图片上传分开：音频后缀白名单不同，落盘也不做任何转码，成功判据同样是
 * 响应体带 url（后端返回 MusicDto）。
 */
export function uploadMusic(filePath, { title = '', artist = '' } = {}) {
  return upload('/api/admin/music/upload', filePath, { title, artist }, 'song.mp3')
}

/** 普通用户上传一首歌到自己的歌单（落 pending，等站长审核） */
export function uploadMusicMe(filePath, { title = '', artist = '' } = {}) {
  return upload('/api/me/music/upload', filePath, { title, artist }, 'song.mp3')
}

function upload(path, filePath, formData, defaultName = 'image.jpg') {
  const base = getServer()
  const token = getToken()

  // uni.uploadFile 拿到的 tempFilePath 有时不带后缀名（尤其安卓相机拍完）——
  // 后端严格按文件名后缀做白名单，没后缀就当非法拒了。这里给一个 name 兜底。
  const guessName = () => {
    const last = String(filePath || '').split(/[\/\\]/).pop() || defaultName
    return /\.[a-z0-9]+$/i.test(last) ? last : defaultName
  }

  return new Promise((resolve, reject) => {
    const task = uni.uploadFile({
      url: base + path,
      filePath,
      name: 'file',                 // 必须叫 file，对应后端 @RequestParam("file")
      formData: Object.assign({ filename: guessName() }, formData || {}),
      header: token ? { Authorization: 'Bearer ' + token } : {},
      timeout: 120000,              // 手机拍的图动辄几 M，60s 有时不够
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
        } else if (res.statusCode === 413) {
          reject(new Error('图片太大，服务器拒收（限 50MB）'))
        } else if (res.statusCode === 415 || res.statusCode === 400) {
          reject(new Error(body.message || '图片格式不被支持，试试 JPG / PNG'))
        } else {
          reject(new Error(body.message || `上传失败（HTTP ${res.statusCode}）`))
        }
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('timeout') >= 0) reject(new Error('上传超时，请检查网络后重试'))
        else if (msg.indexOf('abort') >= 0) reject(new Error('上传已取消'))
        else reject(new Error('上传失败：' + (msg || '请检查网络')))
      },
    })
    // task 变量声明是为了以后可能加进度条 / 取消按钮，眼下不使用
    void task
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

  getAboutPage() {
    return request('/api/admin/pages/about')
  },

  publishAboutPage(data) {
    return request('/api/admin/pages/about', { method: 'PUT', data })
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

  // 普通用户视角：只管自己创建的标签（越权在后端 Service 挡）
  listMyLabels() {
    return request('/api/me/labels/detail')
  },
  createMyLabel(payload) {
    return request('/api/me/labels', { method: 'POST', data: payload })
  },
  updateMyLabel(id, payload) {
    return request('/api/me/labels/' + id, { method: 'PUT', data: payload })
  },
  deleteMyLabel(id, force = false) {
    return request('/api/me/labels/' + id + (force ? '?force=true' : ''), { method: 'DELETE' })
  },

  // ── 公告 ─────────────────────────────────────────────────
  //
  // 写只有站长能做（/api/admin/announcements）；读走公开接口，
  // 任何人打开朋友圈都能看见顶部那张卡。

  listAnnouncements() {
    return request('/api/admin/announcements')
  },
  createAnnouncement(payload) {
    return request('/api/admin/announcements', { method: 'POST', data: payload })
  },
  updateAnnouncement(id, payload) {
    return request('/api/admin/announcements/' + id, { method: 'PUT', data: payload })
  },
  deleteAnnouncement(id) {
    return request('/api/admin/announcements/' + id, { method: 'DELETE' })
  },
  /** 公开：挂着的最新一条，没有时 announcement 为 null */
  latestAnnouncement() {
    return request('/api/site/announcement')
  },

  // ── 相册 ─────────────────────────────────────────────────

  /** 站长视角：全站所有照片 */
  listPhotos(album = '') {
    return request('/api/admin/photos' + (album ? '?album=' + encodeURIComponent(album) : ''))
  },

  /** 普通用户视角：只看自己空间的照片 */
  listMyPhotos(album = '') {
    return request('/api/me/photos' + (album ? '?album=' + encodeURIComponent(album) : ''))
  },

  updatePhoto(id, payload) {
    return request('/api/admin/photos/' + id, { method: 'PUT', data: payload })
  },

  updateMyPhoto(id, payload) {
    return request('/api/me/photos/' + id, { method: 'PUT', data: payload })
  },

  deletePhoto(id) {
    return request('/api/admin/photos/' + id, { method: 'DELETE' })
  },

  deleteMyPhoto(id) {
    return request('/api/me/photos/' + id, { method: 'DELETE' })
  },

  // ── 音乐（站长自己的歌单 + 投稿审核）──────────────────────
  //
  // App 只做管理，不放播放器：上传、排序、删除、审核用户投稿。前台的播放
  // 在博客/门户页面里。站长上传直接通过审核，站长列表也不含别人的投稿。

  /** { items, autoplay, pendingCount } */
  listMusic() {
    return request('/api/admin/music')
  },
  /** 用外链地址加一首（payload: {url,title,artist,cover}） */
  createMusic(payload) {
    return request('/api/admin/music', { method: 'POST', data: payload })
  },
  updateMusic(id, payload) {
    return request('/api/admin/music/' + id, { method: 'PUT', data: payload })
  },
  deleteMusic(id) {
    return request('/api/admin/music/' + id, { method: 'DELETE' })
  },
  /** 传按新顺序排好的 id 数组 */
  reorderMusic(ids) {
    return request('/api/admin/music/reorder', { method: 'POST', data: ids })
  },
  /** 打开页面是否立刻自动播放（站长空间） */
  setMusicAutoplay(on) {
    return request('/api/admin/music/autoplay', { method: 'PUT', data: { autoplay: on } })
  },
  /** 全站待审核的用户投稿 */
  pendingMusic() {
    return request('/api/admin/music/pending')
  },
  approveMusic(id) {
    return request('/api/admin/music/' + id + '/approve', { method: 'POST' })
  },
  rejectMusic(id) {
    return request('/api/admin/music/' + id + '/reject', { method: 'POST' })
  },

  // 普通用户视角：管自己空间的歌（上传落 pending 等站长审核；没有审核队列）
  /** { items, autoplay } */
  listMyMusic() {
    return request('/api/me/music')
  },
  createMyMusic(payload) {
    return request('/api/me/music', { method: 'POST', data: payload })
  },
  updateMyMusic(id, payload) {
    return request('/api/me/music/' + id, { method: 'PUT', data: payload })
  },
  deleteMyMusic(id) {
    return request('/api/me/music/' + id, { method: 'DELETE' })
  },
  reorderMyMusic(ids) {
    return request('/api/me/music/reorder', { method: 'POST', data: ids })
  },
  setMyMusicAutoplay(on) {
    return request('/api/me/music/autoplay', { method: 'PUT', data: { autoplay: on } })
  },

  // ── 个人信息 ─────────────────────────────────────────────

  getProfile() {
    return request('/api/admin/profile')
  },

  updateProfile(payload) {
    return request('/api/admin/profile', { method: 'PUT', data: payload })
  },

  // ── 应用管理（站长，对接 PC 后台的门户应用）────────────────

  /** 全部应用（含隐藏/停用的），后台管理列表用 */
  adminApps() {
    return request('/api/admin/apps')
  },
  createApp(payload) {
    return request('/api/admin/apps', { method: 'POST', data: payload })
  },
  updateApp(id, payload) {
    return request('/api/admin/apps/' + id, { method: 'PUT', data: payload })
  },
  /** 单独改某个应用的配置 JSON（config 传对象，后端序列化存） */
  updateAppConfig(id, config) {
    return request('/api/admin/apps/' + id + '/config', { method: 'PUT', data: { config } })
  },
  /** 传按新顺序排好的 id 数组 */
  reorderApps(ids) {
    return request('/api/admin/apps/reorder', { method: 'POST', data: ids })
  },
  deleteApp(id) {
    return request('/api/admin/apps/' + id, { method: 'DELETE' })
  },

  // ── 用户审核（站长）──────────────────────────────────────

  adminUsers({ q = '', status = '', page = 1, perPage = 30 } = {}) {
    const params = [`page=${page}`, `per_page=${perPage}`]
    if (q) params.push('q=' + encodeURIComponent(q))
    if (status) params.push('status=' + encodeURIComponent(status))
    return request('/api/admin/users?' + params.join('&'))
  },
  createUserAccount(payload) {
    return request('/api/admin/users', { method: 'POST', data: payload })
  },
  approveUser(id) {
    return request('/api/admin/users/' + id + '/approve', { method: 'POST' })
  },
  rejectUser(id) {
    return request('/api/admin/users/' + id + '/reject', { method: 'POST' })
  },

  // ── 站点设置（站长）：注册 / 备案 / 门户外观 ────────────────

  getPortalAuth()        { return request('/api/admin/portal-auth') },
  updatePortalAuth(p)    { return request('/api/admin/portal-auth', { method: 'PUT', data: p }) },
  getBeian()             { return request('/api/admin/beian') },
  updateBeian(p)         { return request('/api/admin/beian', { method: 'PUT', data: p }) },
  getPortalAppearance()  { return request('/api/admin/portal-appearance') },
  updatePortalAppearance(p) { return request('/api/admin/portal-appearance', { method: 'PUT', data: p }) },

  // ── 我的资料（任意登录用户，不限站长）─────────────────────
  //
  // 和上面 getProfile/updateProfile 的区别：那两个走 /api/admin，只有站长能用；
  // 这两个走 /api/me，App「我的」页给所有人用（reader 也能改自己的网站/简介）。

  /** 我是谁：/api/auth/me 是公开接口，带令牌时回当前登录者（含 owner 标记） */
  whoami() {
    return request('/api/auth/me')
  },

  /** 改自己的登录密码（任意登录用户，走 /api/auth/**） */
  changeMyPassword(oldPassword, newPassword) {
    return request('/api/auth/me/password', {
      method: 'POST',
      data: { oldPassword, newPassword },
    })
  },

  /** 公开读一篇文章（含正文），朋友圈「阅读全文」用 */
  getPublicPost(number) {
    return request('/api/posts/' + number)
  },

  /** 某篇文章的点赞人列表（公开），文章详情页底部「N 人点赞」用 */
  getLikers(number) {
    return request('/api/posts/' + number + '/likers')
  },

  /** 某篇文章的评论列表（公开），文章详情页底部评论区用 */
  getPublicComments(number) {
    return request('/api/posts/' + number + '/comments')
  },

  /** 公开文章列表（收藏链接页用）。query 例如 'label=link&perPage=100' */
  publicPosts(query) {
    return request('/api/posts' + (query ? '?' + query : ''))
  },

  publicLabels() {
    return request('/api/labels')
  },

  // ── 在「自己空间」发文（任意登录用户）─────────────────────
  //
  // 和上面 getPost/createPost 等（走 /api/admin，站长专属）平行的一套，
  // 走 /api/me/posts，注册用户也能用。App 编辑器按角色二选一。

  /** 我自己的文章列表；参数同 listPosts */
  listMyPosts({ page = 1, perPage = 20, q = '', state = '' } = {}) {
    const params = [`page=${page}`, `per_page=${perPage}`]
    if (q) params.push('q=' + encodeURIComponent(q))
    if (state) params.push('state=' + encodeURIComponent(state))
    return request('/api/me/posts?' + params.join('&'))
  },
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

  /** 我用过的标签名（注册用户编辑器只推荐自己用过的，新标签仍可现填） */
  myUsedLabels() {
    return request('/api/me/labels')
  },

  /** 前台可见菜单（MenuDto，含 id/title），非站长编辑器归类用 */
  siteMenus() {
    return request('/api/site/menus')
  },

  /** 门户上所有可见应用（博客/相册/自定义页面/外链…），「我的」页做访问入口用 */
  siteApps() {
    return request('/api/site/apps')
  },

  /**
   * 门户配置：一次拿齐 apps（各带 categoryId）与 categories（应用类型，含
   * title/sortOrder）。「我的」页据此把应用按类型分组，和门户首页一致。
   */
  siteConfig() {
    return request('/api/site/config')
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
    /** 某个用户的朋友圈（只看 ta 自己发的文章） */
    userMoments(login, page = 1) {
      return request('/api/me/social/users/' + encodeURIComponent(login) + '/moments?page=' + page)
    },

    /** 会话列表（带未读） */
    conversations() {
      return request('/api/me/social/conversations')
    },
    /**
     * 某个好友的聊天记录（拉取即标记已读）。
     * 传 after=最后一条消息 id 时只取更新的那几条，聊天页轮询增量拉取用。
     */
    messages(login, after) {
      const q = (after != null) ? ('?after=' + encodeURIComponent(after)) : ''
      return request('/api/me/social/messages/' + encodeURIComponent(login) + q)
    },
    /** 发消息 */
    send(to, body) {
      return request('/api/me/social/messages', { method: 'POST', data: { to, body } })
    },
    /** 总未读数（轮询用） */
    unread() {
      return request('/api/me/social/unread')
    },

    /** 别人在我文章上的最近互动（点赞/评论），通知栏提醒轮询用。since 传 ISO */
    activity(since) {
      return request('/api/me/social/activity' + (since ? '?since=' + encodeURIComponent(since) : ''))
    },

    /** 朋友圈：给某篇文章点赞（后端幂等） */
    like(number) {
      return request('/api/me/social/posts/' + number + '/like', { method: 'POST' })
    },
    /** 取消赞 */
    unlike(number) {
      return request('/api/me/social/posts/' + number + '/like', { method: 'DELETE' })
    },
    /** 某篇文章的评论列表（朋友圈点开评论区时用） */
    comments(number) {
      return request('/api/me/social/posts/' + number + '/comments')
    },
    /** 在朋友圈发一条评论；parentId 非空 = 回复那条评论 */
    addComment(number, body, parentId) {
      const data = { body }
      if (parentId) data.parentId = parentId
      return request('/api/me/social/posts/' + number + '/comments',
        { method: 'POST', data })
    },
  },

  uploadImage,
  uploadImageMe,
  uploadPhoto,
  uploadMyPhoto,
  uploadMusic,
  uploadMusicMe,
}
