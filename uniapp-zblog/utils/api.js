/**
 * GitHub API（UniApp 版）
 * 使用 uni.request 替代 fetch，兼容 H5 + App
 */
import CONFIG from '../config.js'

class GitHubAPI {
  constructor() {
    this.owner = CONFIG.owner
    this.repo  = CONFIG.repo
    // 配了 apiBase 就走自建后端，否则直连 GitHub
    this.selfHosted = !!CONFIG.apiBase
    this.apiBase = (CONFIG.apiBase || 'https://api.github.com').replace(/\/+$/, '')
    this.base  = `${this.apiBase}/repos/${this.owner}/${this.repo}`
    this._cache = {}
  }

  getToken() {
    // 自建后端不需要 token，也不该把 token 发给第三方域名
    if (this.selfHosted) return ''
    return uni.getStorageSync('zblog_user_token') || CONFIG.token || ''
  }

  setToken(token) {
    if (token) uni.setStorageSync('zblog_user_token', token)
    else        uni.removeStorageSync('zblog_user_token')
  }

  // ── 缓存 ────────────────────────────────────────────────
  _ck(url) { return 'zblog_uni_' + url }
  _getCache(url) {
    try {
      const raw = uni.getStorageSync(this._ck(url))
      if (!raw) return null
      const { data, ts } = JSON.parse(raw)
      if (Date.now() - ts > CONFIG.cacheDuration) return null
      return data
    } catch { return null }
  }
  _setCache(url, data) {
    try { uni.setStorageSync(this._ck(url), JSON.stringify({ data, ts: Date.now() })) } catch {}
  }

  // ── 请求 ────────────────────────────────────────────────
  _request(url, params = {}) {
    const qs  = Object.keys(params).map(k => `${k}=${encodeURIComponent(params[k])}`).join('&')
    const full = qs ? `${url}?${qs}` : url

    const cached = this._getCache(full)
    if (cached) return Promise.resolve(cached)

    const header = { 'Accept': 'application/vnd.github.v3+json' }
    const token  = this.getToken()
    if (token) header['Authorization'] = `token ${token}`

    return new Promise((resolve, reject) => {
      uni.request({
        url: full,
        header,
        success: (res) => {
          if (res.statusCode === 200) {
            this._setCache(full, res.data)
            resolve(res.data)
          } else if (res.statusCode === 403 && !this.selfHosted) {
            // 限流是 GitHub 直连特有的问题，自建后端不会出现
            reject(new Error('GitHub API 频率限制，请稍后再试'))
          } else {
            reject(new Error(`请求失败: ${res.statusCode}`))
          }
        },
        fail: (err) => reject(new Error(err.errMsg || '网络错误'))
      })
    })
  }

  // ── Issues 列表 ──────────────────────────────────────────
  getIssues({ page = 1, perPage = 10, label = null, state = 'open' } = {}) {
    const params = { state, page, per_page: perPage, sort: 'created', direction: 'desc' }
    if (label) params.labels = label
    return this._request(`${this.base}/issues`, params)
      .then(data => Array.isArray(data) ? data.filter(i => !i.pull_request) : [])
  }

  // ── 单篇 Issue ───────────────────────────────────────────
  getIssue(number) {
    return this._request(`${this.base}/issues/${number}`)
  }

  // ── 仓库信息 ─────────────────────────────────────────────
  getRepoInfo() {
    return this._request(this.base)
  }

  // ── 用户信息（头像、昵称、简介、地区等）──────────────────
  getUser() {
    return this._request(`${this.apiBase}/users/${this.owner}`)
  }

  // ── 帖子评论 ─────────────────────────────────────────────
  getComments(number) {
    return this._request(`${this.base}/issues/${number}/comments`)
  }

  // ── 仓库所有 Labels ──────────────────────────────────────
  getLabels() {
    return this._request(`${this.base}/labels`, { per_page: 100 })
  }

  // ── 搜索 ─────────────────────────────────────────────────
  searchIssues(query, page = 1) {
    const q = `${query} repo:${this.owner}/${this.repo} is:issue is:open`
    return this._request(`${this.apiBase}/search/issues`, { q, page, per_page: 10 })
      .then(data => ({ items: (data.items || []).filter(i => !i.pull_request), total: data.total_count }))
  }

  // ── 清缓存 ───────────────────────────────────────────────
  clearCache() {
    try {
      const info = uni.getStorageInfoSync()
      info.keys.filter(k => k.startsWith('zblog_uni_')).forEach(k => uni.removeStorageSync(k))
    } catch {}
  }
}

export default new GitHubAPI()
