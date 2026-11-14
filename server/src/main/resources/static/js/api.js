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
    // 同一个 URL 正在飞的那个请求，见 _get 里的说明
    this._inflight = {};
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
    this._inflight = {};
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

    /* 同一个 URL 已经在飞：搭上那一班，别再发一次。
       缓存只在【响应回来之后】才拦得住重复请求，同一帧里并排发出去的几个
       请求谁也拦不住谁 —— 首页那两处「共 N 篇」就是这么各发了一次一模一样
       的 perPage=1。 */
    if (this._inflight[url]) return this._inflight[url];

    const cache = this._cache;
    const inflight = this._inflight;
    const task = (async () => {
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
      if (this._cache === cache) this._setCache(url, data);
      return data;
    })();

    inflight[url] = task;
    try {
      return await task;
    } finally {
      delete inflight[url];
    }
  }

  // ── 文章 ─────────────────────────────────────────────────

  /**
   * 文章列表。
   *
   * 返回的是【数组】，分页信息挂在数组上（不可枚举），这样调用方
   * 既能直接 map 渲染，也能问「还有没有下一页」。
   */
  async getPosts({ page = 1, perPage = 10, label = null, menu = null,
                   state = 'open', q = null, excludeMoments = null } = {}) {
    const data = await this._get('/api/posts', {
      u: this.space, state, label, menu, q, excludeMoments,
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
  async getTotalCount(label = null, menu = null, excludeMoments = null) {
    try {
      const data = await this._get('/api/posts', {
        u: this.space, state: 'open', label, menu, excludeMoments, page: 1, perPage: 1,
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

  // ── 写操作：点赞 / 评论 ───────────────────────────────────
  //
  // 前台以前是【只读】的：文章底下能看见谁点了赞、谁说了什么，自己却既
  // 点不了赞也发不了评论，整页连一个登录入口都没有。接口本来就在
  // （/api/me/social/**，任意登录用户可用），缺的只是前台这一截。

  /** 当前登录者，未登录返回 null。/api/auth/me 未登录时给 200 + login:null */
  async getMe() {
    if (this._me !== undefined) return this._me;
    try {
      const res = await fetch(this.base + '/api/auth/me', { credentials: 'same-origin' });
      const body = res.ok ? await res.json() : null;
      this._me = body && body.login ? (body.user || { login: body.login }) : null;
    } catch (e) {
      this._me = null;
    }
    return this._me;
  }

  _csrfToken() {
    const hit = document.cookie.split('; ').find(c => c.indexOf('XSRF-TOKEN=') === 0);
    return hit ? decodeURIComponent(hit.slice('XSRF-TOKEN='.length)) : '';
  }

  async _refreshMe() {
    delete this._me;
    this.clearCache();
    return this.getMe();
  }

  async _ensureCsrf() {
    if (!this._csrfToken()) {
      await fetch(this.base + '/api/admin/csrf', { credentials: 'same-origin', cache: 'no-store' });
    }
  }

  async login(username, password) {
    await this._ensureCsrf();
    const response = await fetch(this.base + '/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-XSRF-TOKEN': this._csrfToken() },
      body: new URLSearchParams({ username, password }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error((body && body.message) || '登录失败，请重试');
    }
    await this._ensureCsrf();
    return this._refreshMe();
  }

  register(login, password, name) {
    return this._write('/api/auth/register', { payload: { login, password, name } });
  }

  async logout() {
    await this._write('/api/admin/logout');
    return this._refreshMe();
  }

  /**
   * 写请求。后端用的是 CookieCsrfTokenRepository.withHttpOnlyFalse，
   * 令牌在 XSRF-TOKEN cookie 里，不回传到 X-XSRF-TOKEN 头一律 403
   * （而且报错里看不出原因）。写法跟门户 portal.js#request 保持一致。
   */
  async _write(path, { method = 'POST', payload } = {}) {
    if (path !== '/api/auth/register') await this._ensureCsrf();
    const headers = {};
    const token = this._csrfToken();
    if (token) headers['X-XSRF-TOKEN'] = token;
    if (payload !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(this.base + path, {
      method,
      credentials: 'same-origin',
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });

    let body = null;
    try { body = await res.json(); } catch (e) { /* 204 或非 JSON */ }
    if (!res.ok) {
      const err = new Error((body && body.message) || '请求失败（' + res.status + '）');
      err.status = res.status;
      throw err;
    }
    return body;
  }

  /** 发一条评论，返回新评论的 DTO */
  addComment(number, body) {
    return this._write('/api/me/social/posts/' + encodeURIComponent(number) + '/comments',
      { payload: { body } });
  }

  /** 点赞 / 取消赞，返回 { liked, likeCount } */
  setLike(number, on) {
    return this._write('/api/me/social/posts/' + encodeURIComponent(number) + '/like',
      { method: on ? 'POST' : 'DELETE' });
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
 * 合并照片墙的两个来源，同一张图只留一条。
 *
 * 一张文章配图在开着「图片同步到相册」时两边都有它：正文里提取得到一条，
 * photos 表里的记录又是一条 —— 直接拼起来墙上就是两张一模一样的图。
 *
 * 留 photos 表那一条：它带缩略图、相册名、拍摄时间，还带着来源文章的标题和
 * 编号（后端查好的），信息是正文提取那条的超集，点开照样能跳回原文。
 *
 * 比对时把同源的绝对地址（https://本站/uploads/x.png）折成相对路径，
 * 正文里两种写法都有人用，不折等于没去重。
 */
function mergePhotoSources(fromPosts, fromAlbum) {
  const key = (src) => String(src || '').trim().replace(/^https?:\/\/[^/]+/i, '');

  const out = [];
  const at = new Map();   // key → out 里的下标

  (fromPosts || []).forEach((p) => {
    const k = key(p.src);
    if (at.has(k)) return;
    at.set(k, out.length);
    out.push(p);
  });

  (fromAlbum || []).forEach((p) => {
    const k = key(p.src);
    if (at.has(k)) out[at.get(k)] = p;
    else { at.set(k, out.length); out.push(p); }
  });

  return out;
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
