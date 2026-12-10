/**
 * 区块注册表 —— 低代码搭建器的唯一事实来源。
 *
 * 一个区块在这里定义三样东西：
 *   fields   有哪些可配参数（后台属性面板据此生成表单）
 *   summary  在后台画布上一句话显示成什么样
 *   render   前台渲染成什么 HTML
 *
 * 前台 renderBlocks() 和后台属性面板读的是同一份定义，所以加一个新区块
 * 只改这个文件一处，不存在「前端加了字段后台忘了加」这种对不上的情况。
 *
 * render 可以是 async —— 文章列表、照片墙这类要拉数据的区块直接 await。
 * 任何一个区块渲染失败都只影响它自己，不会让整页白掉（见 renderBlocks）。
 */

/** 属性面板里的分组顺序 */
const BLOCK_GROUPS = ['内容', '数据', '布局'];

const BLOCK_TYPES = {

  // ── 内容 ────────────────────────────────────────────────

  hero: {
    name: '欢迎横幅',
    icon: '🏔',
    group: '内容',
    desc: '页面顶部的大标题区，可配背景图',
    fields: [
      { key: 'title',    label: '主标题',   type: 'text',   def: '' },
      { key: 'subtitle', label: '副标题',   type: 'text',   def: '' },
      { key: 'bg',       label: '背景图',   type: 'image',  def: '' },
      { key: 'align',    label: '对齐',     type: 'select', def: 'center',
        options: [{ value: 'left', label: '左对齐' }, { value: 'center', label: '居中' }] },
      { key: 'height',   label: '高度',     type: 'select', def: 'medium',
        options: [{ value: 'small', label: '矮' }, { value: 'medium', label: '中' }, { value: 'large', label: '高' }] },
    ],
    summary: (p) => p.title || '（没写标题）',
    render: (p) => `
      <section class="blk-hero blk-hero--${esc(p.height)} blk-hero--${esc(p.align)}"
        ${p.bg ? `style="background-image:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,.42)),url('${esc(p.bg)}')"` : ''}
        ${p.bg ? 'data-has-bg="1"' : ''}>
        ${p.title ? `<h1 class="blk-hero__title">${esc(p.title)}</h1>` : ''}
        ${p.subtitle ? `<p class="blk-hero__sub">${esc(p.subtitle)}</p>` : ''}
      </section>`,
  },

  notice: {
    name: '提示条',
    icon: '📣',
    group: '内容',
    desc: '一行醒目的公告，适合放通知或声明',
    fields: [
      { key: 'text', label: '文字', type: 'text', def: '' },
      { key: 'tone', label: '语气', type: 'select', def: 'info',
        options: [{ value: 'info', label: '普通' }, { value: 'ok', label: '好消息' }, { value: 'warn', label: '提醒' }] },
      { key: 'link', label: '点击跳转', type: 'text', def: '' },
    ],
    summary: (p) => p.text || '（空提示条）',
    render: (p) => {
      const inner = `<span class="blk-notice__text">${esc(p.text)}</span>`;
      return `<div class="blk-notice blk-notice--${esc(p.tone)}">${
        p.link ? `<a class="blk-notice__link" href="${esc(p.link)}">${inner}</a>` : inner
      }</div>`;
    },
  },

  markdown: {
    name: '富文本',
    icon: '📝',
    group: '内容',
    desc: '一段 Markdown，写什么都行',
    fields: [
      { key: 'content', label: '正文', type: 'textarea', def: '', rows: 10 },
      { key: 'width',   label: '宽度', type: 'select',   def: 'wide',
        options: [{ value: 'wide', label: '通栏' }, { value: 'narrow', label: '窄栏（更好读）' }] },
    ],
    summary: (p) => firstLine(p.content) || '（空白）',
    render: (p) => `
      <div class="blk-rich blk-rich--${esc(p.width)} markdown-body">
        ${renderMarkdown(p.content || '')}
      </div>`,
  },

  html: {
    name: '自定义 HTML',
    icon: '⚡',
    group: '内容',
    desc: '直接写 HTML，嵌第三方组件用',
    fields: [
      { key: 'content', label: 'HTML', type: 'textarea', def: '', rows: 10,
        hint: '原样插入页面，不做转义。只有你自己能编辑，但写错标签会影响整页布局。' },
    ],
    summary: (p) => firstLine(p.content) || '（空白）',
    // 刻意不转义：这个区块的全部意义就是插入原始 HTML。
    // 能编辑它的只有登录后台的站长本人，等价于他直接改模板。
    render: (p) => `<div class="blk-html">${p.content || ''}</div>`,
  },

  // ── 数据 ────────────────────────────────────────────────

  'post-list': {
    name: '文章列表',
    icon: '📚',
    group: '数据',
    desc: '按菜单、标签或全部拉文章',
    fields: [
      { key: 'title',  label: '小标题',  type: 'text',   def: '' },
      { key: 'source', label: '数据源',  type: 'select', def: 'all',
        options: [{ value: 'all', label: '全部文章' }, { value: 'menu', label: '某个菜单下' }, { value: 'tag', label: '某个标签' }] },
      { key: 'menuId', label: '菜单',    type: 'menu',   def: '', showIf: (p) => p.source === 'menu' },
      { key: 'tag',    label: '标签名',  type: 'text',   def: '', showIf: (p) => p.source === 'tag' },
      { key: 'limit',  label: '显示条数', type: 'number', def: 10, min: 1, max: 50 },
      { key: 'layout', label: '样式',    type: 'select', def: 'card',
        options: [{ value: 'card', label: '卡片' }, { value: 'timeline', label: '时间线' }] },
    ],
    summary: (p) => {
      const src = p.source === 'menu' ? '菜单' : p.source === 'tag' ? `标签 ${p.tag || '?'}` : '全部文章';
      return `${src} · ${p.limit || 10} 条 · ${p.layout === 'timeline' ? '时间线' : '卡片'}`;
    },
    render: async (p, ctx) => {
      const opts = { page: 1, perPage: clampInt(p.limit, 1, 50, 10) };
      if (p.source === 'menu' && p.menuId) opts.menu = Number(p.menuId);
      if (p.source === 'tag' && p.tag)     opts.label = p.tag;

      const issues = await ctx.api.getIssues(opts);
      if (!issues.length) return blockHead(p.title) + renderEmpty('这里还没有文章');

      const body = p.layout === 'timeline'
        ? renderTimeline(issues, ctx.categories)
        : `<div class="post-list">${issues.map(i => renderPostCard(i, ctx.categories)).join('')}</div>`;

      return blockHead(p.title) + body;
    },
  },

  'photo-wall': {
    name: '照片墙',
    icon: '🖼',
    group: '数据',
    desc: '从后台相册取图，方形网格',
    fields: [
      { key: 'title',   label: '小标题', type: 'text',   def: '' },
      { key: 'album',   label: '相册',   type: 'album',  def: '' },
      { key: 'limit',   label: '张数',   type: 'number', def: 10, min: 1, max: 60 },
      { key: 'columns', label: '每行',   type: 'select', def: '5',
        options: [{ value: '3', label: '3 张' }, { value: '4', label: '4 张' }, { value: '5', label: '5 张' }] },
    ],
    summary: (p) => `${p.album || '全部相册'} · ${p.limit || 10} 张 · ${p.columns || 5} 列`,
    render: async (p, ctx) => {
      const all = await loadAlbumPhotos(p.album || '');
      const shown = all.slice(0, clampInt(p.limit, 1, 60, 10));

      if (!shown.length) {
        return blockHead(p.title) + renderEmpty('相册里还没有照片');
      }

      const cells = shown.map(ph => `
        <div class="pw-cell" onclick="openLightbox('${esc(ph.src)}')" title="${esc(ph.title)}">
          <img class="pw-img loaded" src="${esc(ph.thumb || compressImg(ph.src, 400))}" alt="${esc(ph.title)}" loading="lazy">
          <div class="pw-title-bar"><span class="pw-title">${esc(ph.title)}</span></div>
        </div>`).join('');

      return blockHead(p.title) +
        `<div class="pw-grid blk-wall" style="grid-template-columns:repeat(${clampInt(p.columns, 2, 6, 5)},1fr)">${cells}</div>`;
    },
  },

  'profile-card': {
    name: '站长名片',
    icon: '👤',
    group: '数据',
    desc: '头像、昵称和简介，取自「个人信息」',
    fields: [
      { key: 'showAvatar', label: '显示头像', type: 'switch', def: true },
      { key: 'showBio',    label: '显示简介', type: 'switch', def: true },
      { key: 'showMeta',   label: '显示所在地和网站', type: 'switch', def: true },
    ],
    summary: () => '取自「个人信息」那一栏',
    render: (p, ctx) => {
      const me = ctx.profile || {};
      const name = me.name || CONFIG.siteAuthor || '';
      const meta = [
        me.location ? `<span class="blk-me__meta-item">📍 ${esc(me.location)}</span>` : '',
        me.blog ? `<a class="blk-me__meta-item" href="${esc(me.blog)}" target="_blank" rel="noopener">🔗 ${esc(me.blog)}</a>` : '',
      ].filter(Boolean).join('');

      return `
        <div class="blk-me">
          ${p.showAvatar && me.avatarUrl ? `<img class="blk-me__avatar" src="${esc(me.avatarUrl)}" alt="">` : ''}
          <div class="blk-me__body">
            <div class="blk-me__name">${esc(name)}</div>
            ${p.showBio && me.bio ? `<p class="blk-me__bio">${esc(me.bio)}</p>` : ''}
            ${p.showMeta && meta ? `<div class="blk-me__meta">${meta}</div>` : ''}
          </div>
        </div>`;
    },
  },

  // ── 布局 ────────────────────────────────────────────────

  divider: {
    name: '间距 / 分隔线',
    icon: '⎯',
    group: '布局',
    desc: '拉开上下两块的距离',
    fields: [
      { key: 'height', label: '高度', type: 'select', def: 'medium',
        options: [{ value: 'small', label: '小' }, { value: 'medium', label: '中' }, { value: 'large', label: '大' }] },
      { key: 'line',   label: '显示横线', type: 'switch', def: false },
    ],
    summary: (p) => (p.line ? '带横线' : '纯间距') + ' · ' + (p.height || 'medium'),
    render: (p) => `<div class="blk-divider blk-divider--${esc(p.height)}">${p.line ? '<hr class="blk-divider__line">' : ''}</div>`,
  },
};

// ── 工具 ────────────────────────────────────────────────────

/** render.js 里的 escapeHtml，这里取个短名字，模板里出现太多次了 */
function esc(v) {
  return escapeHtml(v == null ? '' : v);
}

function firstLine(text) {
  const line = String(text || '').split('\n').find(l => l.trim());
  return line ? (line.length > 40 ? line.slice(0, 40) + '…' : line) : '';
}

function clampInt(v, min, max, def) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function blockHead(title) {
  return title ? `<h2 class="blk-head">${esc(title)}</h2>` : '';
}

/** 某个区块类型的默认 props，新建区块和补全缺失字段都用它 */
function blockDefaults(type) {
  const def = BLOCK_TYPES[type];
  if (!def) return {};

  const props = {};
  def.fields.forEach(f => { props[f.key] = f.def; });
  return props;
}

/** 后台画布上的一句话摘要 */
function blockSummary(block) {
  const def = BLOCK_TYPES[block.type];
  if (!def) return '未知区块';
  try {
    return def.summary(block.props || {}) || '';
  } catch (e) {
    return '';
  }
}

/**
 * 把区块树渲染成 HTML。
 *
 * 单个区块炸了只把它自己换成一句提示 —— 一个配错参数的区块
 * 不该让整个页面变成白屏。认不出的 type 同理（比如降级部署后
 * 数据库里还留着新版才有的区块）。
 */
async function renderBlocks(layout, ctx) {
  const blocks = Array.isArray(layout) ? layout : [];
  const parts = [];

  for (const block of blocks) {
    if (block.visible === false) continue;

    const def = BLOCK_TYPES[block.type];
    if (!def) {
      parts.push(`<div class="blk-error">认不出的区块「${esc(block.type)}」，已跳过</div>`);
      continue;
    }

    const props = Object.assign(blockDefaults(block.type), block.props || {});
    try {
      parts.push(`<div class="blk" data-block="${esc(block.type)}">${await def.render(props, ctx)}</div>`);
    } catch (e) {
      parts.push(`<div class="blk-error">「${esc(def.name)}」没能渲染出来：${esc(e.message)}</div>`);
    }
  }

  return parts.join('');
}

/** 解析后端存的 layout 字符串；坏数据当空页面处理，不抛异常 */
function parseLayout(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}
