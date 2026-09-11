/**
 * 站点接口封装。
 *
 * 前身是 GitHubAPI —— 它直连 api.github.com，把文章当 Issue 读，
 * 因此带着一整套只有 GitHub 才需要的东西：token 输入框、限流 403 处理、
 * `is:issue is:open repo:owner/name` 那种查询语法、过滤 pull_request、
 * 从 Link 响应头里解析分页。数据搬进自己的库之后，这些全是负担。
 *
 * 现在只剩一件事：带缓存地 GET 几个自己的接口。
 */
class ZApi {

  /**
   * @param apiBase       接口前缀，'/' 表示同源
   * @param space         看谁的空间（登录名），空 = 全站
   * @param cacheDuration 内存缓存时长（毫秒）
   */
  constructor({ apiBase, space, cacheDuration } = {}) {
    this.base = (apiBase || '/').replace(/\/+$/, '');
    this.space = space || '';
    this.cacheDuration = cacheDuration || 5 * 60 * 1000;
    this._cache = {};
  }

  // ── 缓存（放内存，不放 localStorage）──────────────────────
  //
  // 早年这份缓存写在 localStorage 里，几十篇文章的 JSON 就能把配额撑满，
  // 撑满之后写入静默失败，连带把存在同一处的用户设置一起弄丢。
  // 缓存本来就是「丢了也不影响正确性」的东西，放内存正合适。

  _getCache(key) {
    const entry = this._cache[key];
    if (!entry) return null;
    if (Date.now() - entry.ts > this.cacheDuration) {
      delete this._cache[key];
      return null;
    }
    return entry.data;
  }

  _setCache(key, data) {
    this._cache[key] = { data, ts: Date.now() };
  }

  clearCache() {
    this._cache = {};
  }

  // ── 请求 ─────────────────────────────────────────────────

  async _get(path, params) {
    const qs = new URLSearchParams();
    Object.keys(params || {}).forEach((k) => {
      const v = params[k];
      if (v !== null && v !== undefined && v !== '') qs.set(k, v);
    });

    const url = this.base + path + (qs.toString() ? '?' + qs.toString() : '');

    const cached = this._getCache(url);
    if (cached) return cached;

    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) {
      let message = '接口错误：' + res.status;
      try {
        const body = await res.json();
        if (body && body.message) message = body.message;
      } catch (e) { /* 响应体不是 JSON，用默认文案 */ }
      throw new Error(message);
    }

    const data = await res.json();
    this._setCache(url, data);
    return data;
  }

  // ── 文章 ─────────────────────────────────────────────────

  /**
   * 文章列表。
   *
   * 返回的是【数组】，分页信息挂在数组上（不可枚举），这样调用方
   * 既能直接 map 渲染，也能问「还有没有下一页」。
   */
  async getPosts({ page = 1, perPage = 10, label = null, menu = null,
                   state = 'open', q = null } = {}) {
    const data = await this._get('/api/posts', {
      u: this.space, state, label, menu, q,
      page, perPage, sort: 'created', direction: 'desc',
    });

    const items = data.items || [];
    try {
      Object.defineProperty(items, '_hasNextPage', { value: !!data.hasNext, enumerable: false });
      Object.defineProperty(items, '_total', { value: data.total || 0, enumerable: false });
    } catch (e) { /* 冻结数组的极端情况，分页退回按长度估算 */ }
    return items;
  }

  /** 符合条件的文章【总数】，用于「共 N 篇」。只取 1 条，要的是 total */
  async getTotalCount(label = null, menu = null) {
    try {
      const data = await this._get('/api/posts', {
        u: this.space, state: 'open', label, menu, page: 1, perPage: 1,
      });
      return data.total || 0;
    } catch (e) {
      return null;
    }
  }

  async getPost(number) {
    return this._get('/api/posts/' + encodeURIComponent(number));
  }

  async getComments(number) {
    return this._get('/api/posts/' + encodeURIComponent(number) + '/comments');
  }

  /** 某篇文章的点赞人列表（近赞在前） */
  async getLikers(number) {
    return this._get('/api/posts/' + encodeURIComponent(number) + '/likers');
  }

  /** 搜索。就是带关键词的列表查询，没有单独的搜索接口 */
  async searchPosts(query, page = 1, perPage = 10) {
    const data = await this._get('/api/posts', {
      u: this.space, state: 'open', q: query, page, perPage,
    });
    return { items: data.items || [], total: data.total || 0 };
  }

  async getLabels() {
    return this._get('/api/labels');
  }

  /** 站长（或某个空间主人）的资料，博客侧边栏那张名片用 */
  async getProfile() {
    return this._get('/api/site/profile', { u: this.space });
  }
}

/**
 * 读取后台相册里直接上传的照片。
 *
 * 照片墙的两个来源之一：另一个是文章正文里的图。形状对齐照片墙已有的字段。
 */
async function loadAlbumPhotos(album = '') {
  try {
    const base = (CONFIG.apiBase || '/').replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (album) params.set('album', album);
    // u 指定看谁的相册，不带就是站长的
    if (CONFIG.space) params.set('u', CONFIG.space);
    const qs = params.toString() ? '?' + params.toString() : '';

    const res = await fetch(`${base}/api/site/photos${qs}`);
    if (!res.ok) return [];

    const data = await res.json();
    return (data.items || []).map(p => {
      const when = p.takenAt || p.createdAt;
      const d = new Date(when);
      return {
        src:      p.url,
        thumb:    p.thumbUrl || p.url,
        // 来自文章的配图带出文章名/作者；纯相册照片用自己的标题
        title:    p.articleTitle || p.title || p.album || '照片',
        author:   p.articleAuthorName || '',
        date:     formatDate(when),
        fullDate: formatFullDate(when),
        // 来自文章的能点回原文；纯相册照片不属于任何文章，点开只放大不跳转
        postNumber: p.articleNumber || 0,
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
