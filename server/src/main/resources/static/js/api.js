/**
 * GitHub API 封装
 * 支持缓存、分页、标签过滤、搜索
 */
class GitHubAPI {
  constructor({ owner, repo, token, cacheDuration, apiBase }) {
    this.owner = owner;
    this.repo = repo;
    // 自建后端不需要 token（也不该把 token 发给第三方域名）
    this.selfHosted = !!apiBase;
    this.token = this.selfHosted ? '' : (localStorage.getItem('zblog_user_token') || token || '');
    const base = (apiBase || 'https://api.github.com').replace(/\/$/, '');
    this.baseUrl = `${base}/repos/${owner}/${repo}`;
    this.apiBase = base;
    this.cacheDuration = cacheDuration || 5 * 60 * 1000;
    this._cache = {};
    // 清理旧版遗留在 localStorage 里的 API 缓存
    try {
      Object.keys(localStorage).forEach(k => { if (k.startsWith('zblog_https')) localStorage.removeItem(k); });
    } catch {}
  }

  // 更新 token（存入 localStorage 并立即生效）
  setToken(token) {
    this.token = token;
    try {
      if (token) localStorage.setItem('zblog_user_token', token);
      else localStorage.removeItem('zblog_user_token');
    } catch {}
  }

  getToken() { return this.token; }

  // ── 缓存（内存，避免 localStorage 被大量 JSON 占满导致 Token 丢失）──
  _getCache(url) {
    const entry = this._cache[url];
    if (!entry) return null;
    if (Date.now() - entry.ts > this.cacheDuration) { delete this._cache[url]; return null; }
    return entry.data;
  }

  _setCache(url, data) {
    this._cache[url] = { data, ts: Date.now() };
  }

  // ── HTTP 请求 ─────────────────────────────────────────────
  async _request(url, params = {}) {
    const qs = new URLSearchParams(params).toString();
    const full = qs ? `${url}?${qs}` : url;

    const cached = this._getCache(full);
    if (cached) return cached;

    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (this.token) {
      headers['Authorization'] = `token ${this.token}`;
    }

    const res = await fetch(full, { headers });

    // 限流是 GitHub 直连特有的问题，自建后端不存在，别去弹 token 框
    if (res.status === 403 && !this.selfHosted) {
      const reset = res.headers.get('X-RateLimit-Reset');
      const resetTime = reset ? new Date(reset * 1000).toLocaleTimeString() : '稍后';
      // 自动弹出 token 设置对话框
      if (typeof showTokenDialog === 'function') showTokenDialog(resetTime);
      throw new Error(`GitHub API 频率限制，请于 ${resetTime} 后重试`);
    }
    if (!res.ok) {
      const who = this.selfHosted ? '接口' : 'GitHub API';
      throw new Error(`${who}错误: ${res.status} ${res.statusText}`);
    }

    const data = await res.json();
    // 记录 GitHub 分页信息（Link header），不受本地 PR 过滤影响，用于判断是否还有下一页
    const link = res.headers.get('Link');
    if (data && typeof data === 'object') {
      try { Object.defineProperty(data, '_hasNextPage', { value: !!(link && link.includes('rel="next"')), enumerable: false }); } catch {}
    }
    this._setCache(full, data);
    return data;
  }

  // ── 获取帖子列表（过滤 PR）──────────────────────────────────
  async getIssues({ page = 1, perPage = 10, label = null, menu = null, state = 'open' } = {}) {
    const params = { state, page, per_page: perPage, sort: 'created', direction: 'desc' };
    if (label) params.labels = label;
    // menu 是自建后端特有的参数，直连 GitHub 时它不认，别发过去
    if (menu && this.selfHosted) params.menu = menu;
    const data = await this._request(`${this.baseUrl}/issues`, params);
    const items = data.filter(i => !i.pull_request);
    // 保留原始（未过滤 PR 前）的"是否还有下一页"信息，供列表分页使用
    try { Object.defineProperty(items, '_hasNextPage', { value: data._hasNextPage, enumerable: false }); } catch {}
    return items;
  }

  // ── 获取单篇帖子 ──────────────────────────────────────────
  async getIssue(number) {
    return this._request(`${this.baseUrl}/issues/${number}`);
  }

  // ── 获取所有 Labels ───────────────────────────────────────
  async getLabels() {
    return this._request(`${this.baseUrl}/labels`, { per_page: 100 });
  }

  // ── 获取仓库信息 ──────────────────────────────────────────
  async getRepoInfo() {
    return this._request(this.baseUrl);
  }

  // ── 获取用户信息（头像、昵称、简介、地区等）────────────────
  async getUser() {
    return this._request(`${this.apiBase}/users/${this.owner}`);
  }

  // ── 获取文章总数（搜索 API，带缓存）────────────────────────
  async getTotalCount(label = null, menu = null) {
    const labelPart = label ? label.split(',').map(l => `label:"${l}"`).join(' ') : '';
    // menu: 是自建后端自己加的限定符，GitHub 会把它当普通关键词，所以只在自建时拼
    const menuPart = (menu && this.selfHosted) ? `menu:${menu}` : '';
    const q = `repo:${this.owner}/${this.repo} is:issue is:open ${labelPart} ${menuPart}`.trim();
    const cacheKey = `total_count:${q}`;
    const cached = this._getCache(cacheKey);
    if (cached !== null) return cached;
    try {
      const data = await this._request(`${this.apiBase}/search/issues`, { q, per_page: 1 });
      const count = data.total_count || 0;
      this._setCache(cacheKey, count);
      return count;
    } catch { return null; }
  }

  // ── 搜索帖子 ─────────────────────────────────────────────
  async searchIssues(query, page = 1, perPage = 10) {
    const q = `${query} repo:${this.owner}/${this.repo} is:issue is:open`;
    const data = await this._request(`${this.apiBase}/search/issues`, { q, page, per_page: perPage, sort: 'created' });
    return { items: (data.items || []).filter(i => !i.pull_request), total: data.total_count };
  }

  // ── 获取帖子评论 ─────────────────────────────────────────
  async getComments(number) {
    return this._request(`${this.baseUrl}/issues/${number}/comments`);
  }

  // ── 清除所有缓存（只清 API 响应，不动 Token / 主题等用户设置）──
  clearCache() {
    this._cache = {};
    try {
      // 清理旧版遗留在 localStorage 里的 API 缓存（zblog_https... 前缀）
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('zblog_https')) localStorage.removeItem(k);
      });
    } catch {}
  }
}

/**
 * 读取后台相册里直接上传的照片。
 *
 * 老的照片墙只认「带 image 标签的文章正文里的图」，等于想发张照片得先写篇文章。
 * 后台加了相册之后，这两个来源合并展示，形状对齐照片墙已有的那套字段。
 *
 * GitHub Pages 那套没有后端（apiBase 为空），直接返回空数组，
 * 照片墙照旧只显示文章里的图。
 */
async function loadAlbumPhotos(album = '') {
  if (!CONFIG.apiBase) return [];

  try {
    const base = CONFIG.apiBase.replace(/\/$/, '');
    // u 指定看谁的相册，不带就是站长的
    const params = new URLSearchParams();
    if (album) params.set("album", album);
    if (CONFIG.space) params.set("u", CONFIG.space);
    const qs = params.toString() ? "?" + params.toString() : "";
    const res = await fetch(`${base}/api/site/photos${qs}`);
    if (!res.ok) return [];

    const data = await res.json();
    return (data.items || []).map(p => {
      const when = p.takenAt || p.createdAt;
      const d = new Date(when);
      return {
        src:      p.url,
        title:    p.title || p.album || '照片',
        date:     formatDate(when),
        fullDate: formatFullDate(when),
        // 相册照片不属于任何文章，点开只放大不跳转
        issueUrl: '',
        year:     d.getFullYear(),
        month:    d.getMonth() + 1,
        ts:       d.getTime(),
        album:    p.album || '',
      };
    });
  } catch (e) {
    return [];
  }
}
