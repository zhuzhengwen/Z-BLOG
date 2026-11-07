/**
 * 渲染工具集
 * - Markdown 渲染（依赖 marked.js CDN）
 * - 日期格式化
 * - 文章卡片、详情、图片画廊、视频嵌入
 */

// ── 通用图片压缩代理 ────────────────────────────────────────
function compressImg(url, width = 400, quality = 82) {
  if (!url || url.startsWith('data:')) return url;
  // 本站上传的图（/uploads/…）是相对路径，代理拿到它不知道该去哪个域名取，一定 404
  if (url.charAt(0) === '/') return url;
  return `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=${width}&q=${quality}&output=webp`;
}

// 配置 marked.js
function initMarked() {
  if (typeof marked === 'undefined') return;
  marked.setOptions({
    breaks: true,
    gfm: true,
    highlight: function (code, lang) {
      if (typeof hljs !== 'undefined' && lang && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return typeof hljs !== 'undefined' ? hljs.highlightAuto(code).value : code;
    },
  });
}

// ── 日期 ────────────────────────────────────────────────────
function formatISODate(dateStr) {
  const d = new Date(dateStr);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)} 天前`;
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatFullDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

// ── 分类 ────────────────────────────────────────────────────
function getCategoryFromLabels(labels, categories) {
  if (!labels || !categories) return null;
  for (const lbl of labels) {
    const cat = categories.find(c => c.label === lbl.name);
    if (cat) return cat;
    if (lbl.name === 'about') return { label: 'about', name: '关于', color: '#E4737C' };
  }
  return null;
}

function getTagsFromLabels(labels, categories) {
  if (!labels) return [];
  const catLabels = new Set((categories || []).map(c => c.label));
  catLabels.add('about');
  return labels.filter(l => !catLabels.has(l.name));
}

// ── Markdown 渲染 ────────────────────────────────────────────

/**
 * 消毒 Markdown 渲染出来的 HTML。
 *
 * marked 默认放行正文里的原始 HTML —— 对一个只有站长写文章的博客无所谓，
 * 但门户开放注册之后，文章作者可以是任何一个被批准的账号。一篇正文里塞
 * <img onerror> 就能在【站长】的浏览器里同源执行，而 XSRF-TOKEN 是
 * httpOnly=false 的（前端要读它回传请求头），脚本拿到它就能打通整个
 * /api/admin/**。所以这一步不是锦上添花，是这条链上唯一的闸。
 *
 * DOMPurify 没加载出来时【转义】而不是照原样输出：CDN 挂掉是小事，
 * 挂掉的同时把未消毒的 HTML 塞进 innerHTML 是大事。宁可让页面难看。
 */
function sanitizeHtml(html) {
  if (typeof DOMPurify !== 'undefined') return DOMPurify.sanitize(html);
  return escapeHtml(html);
}

function renderMarkdown(text) {
  if (!text) return '';
  // marked 没加载时退化成纯文本 —— 这里同样要转义，否则退化路径本身就是个洞
  if (typeof marked === 'undefined') return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
  return enhanceLinks(sanitizeHtml(marked.parse(text)));
}

/**
 * 对渲染后的 HTML 做一次链接增强：
 *   - 外链一律 target="_blank" + rel="noopener noreferrer"，不把访客甩出站
 *   - http(s) 链接前贴一个 favicon（Google 的公共接口，失败自动隐藏）
 *   - 指向图片文件的链接标 data-lb-src，交给页面统一的灯箱点击拦截
 * DOMPurify 已消过毒，这里只重排 <a>，不会引入 XSS 面。
 */
function enhanceLinks(html) {
  if (!html || typeof document === 'undefined') return html;
  const wrap = document.createElement('div');
  wrap.innerHTML = html;

  wrap.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    // 站内锚点 / hash 路由 / mailto 之类不动
    if (!/^https?:\/\//i.test(href)) return;

    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    a.classList.add('md-link');

    // 图片类链接：正常还是新窗口跳，但顺带打个标，页面可以选择拦成灯箱
    if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(href)) {
      a.classList.add('md-link--img');
      a.setAttribute('data-lb-src', href);
    }

    // 前置 favicon —— 加载失败就自己隐藏，避免留一个碎图
    if (!a.querySelector('.md-link__ico')) {
      try {
        const host = new URL(href).hostname;
        const ico = document.createElement('img');
        ico.className = 'md-link__ico';
        ico.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`;
        ico.alt = '';
        ico.loading = 'lazy';
        ico.onerror = function () { this.style.display = 'none'; };
        a.insertBefore(ico, a.firstChild);
      } catch (_) { /* URL 解析失败就算了 */ }
    }
  });

  return wrap.innerHTML;
}

// ── 从 Markdown 提取摘要 ─────────────────────────────────────
function extractExcerpt(markdown, maxLen = 120) {
  if (!markdown) return '';
  const text = markdown
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/#{1,6}\s/g, '')
    .replace(/[*_`~>]/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLen ? text.slice(0, maxLen) + '…' : text;
}

// ── 从 Markdown 提取图片 URL ──────────────────────────────────
//
// 三种写法都认：Markdown 的 ![](…)、裸 <img src="…">，地址可以是
// http(s) 也可以是站内上传的相对路径（/uploads/…）。
// 早年只认 https:// 开头的绝对地址 —— 那时图片都挂在 GitHub 上；
// 后台有了上传功能之后，站内图片全都匹配不到，照片墙里凭空少一半。
function extractImages(markdown) {
  if (!markdown) return [];

  const imgs = [];
  const push = (src) => {
    const url = (src || '').trim();
    if (url && imgs.indexOf(url) < 0) imgs.push(url);
  };

  const mdRe = /!\[[^\]]*\]\(\s*(\/[^\s)]+|https?:\/\/[^\s)]+)/g;
  const tagRe = /<img\b[^>]*?\bsrc\s*=\s*["'](\/[^"']+|https?:\/\/[^"']+)["']/gi;

  let m;
  while ((m = mdRe.exec(markdown)) !== null) push(m[1]);
  while ((m = tagRe.exec(markdown)) !== null) push(m[1]);

  return imgs;
}

// ── 从 Markdown 提取视频信息 ─────────────────────────────────
function extractVideos(markdown) {
  if (!markdown) return [];
  const videos = [];
  let m;

  // YouTube: youtube.com/watch?v=xxx 或 youtu.be/xxx
  const ytRe = /https?:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/g;
  while ((m = ytRe.exec(markdown)) !== null) {
    videos.push({ type: 'youtube', id: m[1], url: m[0], thumb: `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` });
  }

  // Bilibili: bilibili.com/video/BVxxx 或 avxxx
  const biliRe = /https?:\/\/(?:www\.)?bilibili\.com\/video\/((?:BV|av)[a-zA-Z0-9]+)/g;
  while ((m = biliRe.exec(markdown)) !== null) {
    videos.push({ type: 'bilibili', id: m[1], url: m[0], thumb: null });
  }

  // 直链视频：.mp4 .webm .mov .ogg
  const directRe = /https?:\/\/[^\s\)"']+\.(?:mp4|webm|mov|ogg|m3u8)(?:\?[^\s\)"']*)?/gi;
  while ((m = directRe.exec(markdown)) !== null) {
    videos.push({ type: 'direct', url: m[0], thumb: null });
  }

  return videos;
}

// ── 文章封面图（Markdown 中第一张图）────────────────────────
function extractCover(markdown) {
  const imgs = extractImages(markdown);
  return imgs[0] || null;
}

// ── 获取列表缩略图（图片/视频封面）──────────────────────────
function extractThumb(markdown, category) {
  if (!markdown) return null;
  const isVideo = category && category.label === 'think';
  if (isVideo) {
    const videos = extractVideos(markdown);
    if (videos.length) {
      if (videos[0].thumb) return { type: 'image', src: videos[0].thumb };
      return { type: 'video', src: null };
    }
  }
  const img = extractCover(markdown);
  if (img) return { type: 'image', src: img };
  if (!isVideo) {
    const videos = extractVideos(markdown);
    if (videos.length) {
      if (videos[0].thumb) return { type: 'image', src: videos[0].thumb };
      return { type: 'video', src: null };
    }
  }
  return null;
}

// ── 视频嵌入播放器 ────────────────────────────────────────────
function renderVideoEmbed(video) {
  if (video.type === 'youtube') {
    return `<div class="video-embed">
      <iframe src="https://www.youtube.com/embed/${video.id}" frameborder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen loading="lazy"></iframe>
    </div>`;
  } else if (video.type === 'bilibili') {
    const bvid = video.id.startsWith('BV') ? video.id : null;
    const avid = video.id.startsWith('av') ? video.id.slice(2) : null;
    const param = bvid ? `bvid=${bvid}` : `aid=${avid}`;
    return `<div class="video-embed">
      <iframe src="https://player.bilibili.com/player.html?${param}&autoplay=0&high_quality=1"
        frameborder="0" allowfullscreen scrolling="no" loading="lazy"></iframe>
    </div>`;
  } else {
    return `<div class="video-embed video-embed--direct">
      <video src="${video.url}" controls preload="metadata" playsinline></video>
    </div>`;
  }
}

// ── 渲染 Markdown 中所有视频嵌入 ─────────────────────────────
function renderVideosFromMarkdown(markdown) {
  if (!markdown) return '';
  const videos = extractVideos(markdown);
  if (!videos.length) return '';
  return `<div class="video-list">${videos.map(renderVideoEmbed).join('')}</div>`;
}

// ── 标签徽章 ─────────────────────────────────────────────────
const CAT_ICONS = {
  article: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>`,
  image:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>`,
  think:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 006 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
  note:    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>`,
  link:    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  music:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  about:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
};
function renderCategoryBadge(cat) {
  if (!cat) return '';
  const icon = CAT_ICONS[cat.label] || '';
  return `<span class="badge badge--icon" style="color:${cat.color}" title="${escapeHtml(cat.label)}">${icon}</span>`;
}

/**
 * 标签徽章。
 *
 * name 必须转义：标签是【注册用户】也能建的（/api/me/labels），后端只校验
 * 长度，一个叫 `<img src=x onerror=…>` 的标签挂到文章上，就会在每个看这篇
 * 文章的人（包括站长）的浏览器里执行 —— 而 XSRF-TOKEN 不是 httpOnly，
 * 脚本拿到它就能打通 /api/admin/**。正文那条链有 DOMPurify 把关，标签名
 * 是直接拼字符串的，绕开了那道闸，只能在这里堵。
 *
 * color 不用转义：后端 normalizeColor 已强制成 [0-9a-f]{6}，破不出属性。
 */
function renderTagBadge(tag) {
  const color = tag.color ? `#${tag.color}` : '#64748b';
  return `<span class="tag" style="background:${color}12;color:${color};border-color:${color}35">${escapeHtml(tag.name)}</span>`;
}

// ── 文章卡片（列表用）────────────────────────────────────────
function renderPostCard(issue, categories) {
  const cat    = getCategoryFromLabels(issue.labels, categories);
  const tags   = getTagsFromLabels(issue.labels, categories);
  const imgs   = extractImages(issue.body || '');
  const videos = extractVideos(issue.body || '');

  // 媒体列表：图片帖取全部（最多9张），其他不显示图片
  const isImagePost = cat && cat.label === 'image';
  let mediaList = isImagePost ? imgs.slice(0, 9) : [];
  if (!mediaList.length && videos.length && videos[0].thumb) {
    mediaList = [videos[0].thumb];
  }

  // 摘要（无图时显示）
  const excerpt = !mediaList.length ? extractExcerpt(issue.body) : '';

  // 标签行：分类 badge + tag 小标签
  const badgesHtml = [
    cat ? renderCategoryBadge(cat) : '',
    ...tags.slice(0, 3).map(renderTagBadge),
  ].filter(Boolean).join('');

  // 图片帖：全部图片数量用于显示 "+N"
  const totalImages = isImagePost ? imgs.length : 0;

  let gridHtml = '';
  if (mediaList.length) {
    const n = mediaList.length;
    const cls = n === 1 ? 'one' : n === 2 ? 'two' : n === 3 ? 'three' : n === 4 ? 'four' : 'many';
    const moreCell = (isImagePost && totalImages > 9)
      ? `<div class="moment-grid__item moment-grid__more">
           <span class="moment-grid__more-num">+${totalImages - 9}</span>
           <span class="moment-grid__more-sub">查看更多</span>
         </div>`
      : '';
    gridHtml = `<div class="moment-grid moment-grid--${cls}">
      ${mediaList.map(src => `
        <div class="moment-grid__item" data-lb-src="${escapeHtml(src)}">
          <img src="${escapeHtml(compressImg(src, 480))}" alt="" loading="lazy">
        </div>`).join('')}
      ${moreCell}
    </div>
    ${isImagePost && totalImages > 9 ? `<a class="moment-card__photos-link" href="#/photos">共 ${totalImages} 张 · 前往照片墙查看全部 →</a>` : ''}`;
  }


  return `
  <article class="moment-card${isImagePost ? ' moment-card--image' : ''}" data-number="${issue.number}">
    <span class="moment-card__date-minimal">${formatISODate(issue.createdAt)}</span>
    <div class="moment-card__head">
      <div class="moment-card__title">${escapeHtml(issue.title)}</div>
      ${badgesHtml ? `<div class="moment-card__badges">${badgesHtml}</div>` : ''}
    </div>
    ${excerpt ? `<div class="moment-card__excerpt">${escapeHtml(excerpt)}</div>` : ''}
    ${gridHtml}
    <div class="moment-card__footer">
      <time class="moment-card__date">${formatDate(issue.createdAt)}</time>
      ${renderPostStats(issue)}
    </div>
  </article>`;
}

/** 卡片右下角的三个计数：阅读 / 点赞 / 评论。点赞、评论数由后端按真实表现算 */
function renderPostStats(issue) {
  const eye = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const heart = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.5 1.1-1a5.5 5.5 0 0 0 0-7.9z"/></svg>';
  const chat = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>';
  const stat = (icon, n, label) =>
    `<span class="moment-card__stat" title="${label}">${icon}<span>${n || 0}</span></span>`;
  return '<div class="moment-card__stats">' +
    stat(eye, issue.views, '阅读') +
    stat(heart, issue.likes, '点赞') +
    stat(chat, issue.comments, '评论') +
    '</div>';
}

// ── 思考时间线 ─────────────────────────────────────────────────
function renderTimeline(issues, categories) {
  if (!issues.length) return renderEmpty('暂无思考内容');

  const commentSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>`;

  return issues.map(issue => {
    const tags    = getTagsFromLabels(issue.labels, categories);
    const excerpt = extractExcerpt(issue.body);
    const d       = new Date(issue.createdAt);
    const year    = d.getFullYear();
    const month   = d.getMonth() + 1;
    const dateStr = `${month}月${d.getDate()}日`;
    const tagsHtml = tags.slice(0, 3).map(t => {
      const c = t.color ? `#${t.color}` : '#64748b';
      // 同 renderTagBadge：标签名是注册用户可控的，必须转义
      return `<span class="tl-tag" style="color:${c};background:${c}12;border-color:${c}35">${escapeHtml(t.name)}</span>`;
    }).join('');
    return `
    <div class="tl-item" data-number="${issue.number}" data-year="${year}" data-month="${month}">
      <div class="tl-left">
        <div class="tl-dot"></div>
        <div class="tl-line"></div>
      </div>
      <div class="tl-body">
        <div class="tl-head">
          <div class="tl-title">${escapeHtml(issue.title)}</div>
          <time class="tl-date">${dateStr}</time>
        </div>
        ${tagsHtml ? `<div class="tl-tags">${tagsHtml}</div>` : ''}
        ${excerpt ? `<div class="tl-excerpt">${escapeHtml(excerpt)}</div>` : ''}
        <div class="tl-footer">
          <span class="tl-comments">${commentSvg} ${issue.comments}</span>
        </div>
      </div>
    </div>`;
  }).join('');
}

// ── 图片分类的网格展示 ────────────────────────────────────────
function renderImageGallery(images) {
  if (!images.length) return '';
  return `<div class="image-gallery">
    ${images.map((src, i) => `
      <div class="image-gallery__item" data-lb-src="${escapeHtml(src)}">
        <img src="${escapeHtml(compressImg(src, 600))}" loading="lazy" alt="图片 ${i + 1}">
      </div>
    `).join('')}
  </div>`;
}

// ── 链接卡片（link 分类）─────────────────────────────────────
function renderLinkCards(markdown) {
  const re = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
  const links = [];
  let m;
  while ((m = re.exec(markdown)) !== null) links.push({ title: m[1], url: m[2] });
  if (!links.length) return '';
  return `<div class="link-cards">
    ${links.map(l => `
      <a class="link-card" href="${l.url}" target="_blank" rel="noopener noreferrer">
        <span class="link-card__icon">🔗</span>
        <span class="link-card__title">${escapeHtml(l.title)}</span>
        <span class="link-card__host">${new URL(l.url).hostname}</span>
      </a>
    `).join('')}
  </div>`;
}

// ── 帖子详情 ─────────────────────────────────────────────────
function renderPostDetail(issue, categories) {
  const cat = getCategoryFromLabels(issue.labels, categories);
  const tags = getTagsFromLabels(issue.labels, categories);
  const isImagePost = cat && cat.label === 'image';
  const isLinkPost = cat && cat.label === 'link';
  const isVideoPost = cat && cat.label === 'think';

  // 从正文剥离视频链接，避免嵌入播放器下方再出现裸链接
  function stripVideoUrls(text) {
    return (text || '')
      .replace(/https?:\/\/(?:www\.)?youtube\.com\/watch[^\s\n\])"<]*/g, '')
      .replace(/https?:\/\/youtu\.be\/[^\s\n\])"<]*/g, '')
      .replace(/https?:\/\/(?:www\.)?bilibili\.com\/video\/[^\s\n\])"<]*/g, '')
      .replace(/https?:\/\/[^\s\n\])"<]+\.(?:mp4|webm|mov|ogg)(?:\?[^\s\n\])"<]*)?/gi, '')
      .replace(/\n{3,}/g, '\n\n').trim();
  }

  let content = '';
  if (isVideoPost) {
    content = renderVideosFromMarkdown(issue.body) + renderMarkdown(stripVideoUrls(issue.body));
  } else if (isImagePost) {
    const imgs = extractImages(issue.body || '');
    const bodyNoImgs = (issue.body || '').replace(/!\[[^\]]*\]\(https?:\/\/[^)]+\)/g, '').replace(/\n{3,}/g, '\n\n').trim();
    content = renderImageGallery(imgs) + (bodyNoImgs ? renderMarkdown(bodyNoImgs) : '');
  } else if (isLinkPost) {
    content = renderLinkCards(issue.body || '') + renderMarkdown(issue.body);
  } else {
    content = renderMarkdown(issue.body || '');
  }

  return `
  <article class="post-detail">
    <header class="post-detail__header">
      <h1 class="post-detail__title">${escapeHtml(issue.title)}
        <span class="post-detail__badges">
          ${renderCategoryBadge(cat)}
          ${tags.map(renderTagBadge).join('')}
        </span>
      </h1>
      <div class="post-detail__meta">
        ${renderAvatar(issue.author, 'post-detail__avatar')}
        <span>${escapeHtml((issue.author || {}).name || (issue.author || {}).login || '')}</span>
        <span>·</span>
        <time title="${formatFullDate(issue.createdAt)}">${formatDate(issue.createdAt)}</time>
        <span>·</span>
        <span>💬 ${issue.comments} 条评论</span>
      </div>
      <div class="post-detail__meta-minimal">
        ${[cat ? `<a class="post-detail__meta-tag" href="#/category/${cat.label}">${escapeHtml(cat.name)}</a>` : '',
           ...tags.map(t => `<a class="post-detail__meta-tag" href="#/tag/${encodeURIComponent(t.name)}">${escapeHtml(t.name)}</a>`)
          ].filter(Boolean).join('<span class="post-detail__meta-comma">, </span>')}
        <span class="post-detail__meta-dot"> · </span>
        <time class="post-detail__meta-date">${new Date(issue.createdAt).toLocaleDateString('zh-CN', {year:'numeric',month:'long',day:'numeric'})}</time>
      </div>
    </header>
    <div class="post-detail__content markdown-body">
      ${content}
    </div>

    <!-- 点赞人 + 评论：占位骨架，_showPost 拉到数据后替换。
         点赞区不再「没人赞就整块藏起来」—— 点赞按钮就在这条抬头里，
         藏了就没人点得成第一个赞。 -->
    <section class="post-likers" id="postLikers">
      <div class="post-likers__head">
        <span class="post-likers__ic" aria-hidden="true">❤</span>
        <span class="post-likers__title">点赞</span>
        <span class="post-likers__count" id="postLikersCount"></span>
        <button class="post-like-btn" id="postLikeBtn" type="button" hidden></button>
      </div>
      <div class="post-likers__list" id="postLikersList"></div>
    </section>

    <section class="post-comments" id="postComments">
      <div class="post-comments__head">
        <span class="post-comments__title">评论</span>
        <span class="post-comments__count" id="postCommentsCount">${issue.comments || 0}</span>
      </div>
      <div class="post-comments__list" id="postCommentsList">
        <div class="post-comments__loading">加载中…</div>
      </div>
      <!-- 写评论 / 未登录时的登录入口，由 app._renderPostActions 填 -->
      <div class="post-compose" id="postCompose"></div>
    </section>
  </article>`;
}

/**
 * 点赞人小格：头像 + 悬停显示昵称。
 * 展示上限 24 个，多的挂 "+N" 表示还有多少人。
 */
function renderLikers(list) {
  list = Array.isArray(list) ? list : [];
  const box = document.getElementById('postLikers');
  const listEl = document.getElementById('postLikersList');
  const countEl = document.getElementById('postLikersCount');
  if (!box || !listEl) return;

  countEl.textContent = list.length ? list.length + ' 人' : '';
  if (!list.length) { listEl.innerHTML = ''; return; }

  const MAX = 24;
  const shown = list.slice(0, MAX);
  const more = Math.max(0, list.length - MAX);

  listEl.innerHTML =
    shown.map(u => `
      <a class="post-likers__item" href="#/u/${encodeURIComponent(u.login || '')}"
         title="${escapeHtml(u.name || u.login || '')}">
        ${renderAvatar(u, 'post-likers__avatar')}
        <span class="post-likers__name">${escapeHtml(u.name || u.login || '匿名')}</span>
      </a>`).join('')
    + (more ? `<span class="post-likers__more">+${more}</span>` : '');
}

/**
 * 评论区：一层顶层评论，被回复的挂在下面（复用后端 parentId / replyTo）。
 * 未登录也能看，看谁点了赞、看谁说了什么，是「文章底」最该有的两块。
 */
function renderComments(list) {
  list = Array.isArray(list) ? list : [];
  const listEl = document.getElementById('postCommentsList');
  const countEl = document.getElementById('postCommentsCount');
  if (!listEl) return;

  if (countEl) countEl.textContent = String(list.length);

  if (!list.length) {
    listEl.innerHTML = '<div class="post-comments__empty">还没有评论，快来抢沙发</div>';
    return;
  }

  // 分层：顶层评论按时间正序；下面挂它的直接回复
  const byParent = new Map();
  const roots = [];
  list.forEach(c => {
    if (c.parentId) {
      if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
      byParent.get(c.parentId).push(c);
    } else {
      roots.push(c);
    }
  });

  listEl.innerHTML = roots.map(c => renderCommentItem(c, byParent)).join('');
}

function renderCommentItem(c, byParent) {
  const kids = byParent.get(c.id) || [];
  const a = c.author || {};
  return `
  <div class="post-comment">
    ${renderAvatar(a, 'post-comment__avatar')}
    <div class="post-comment__main">
      <div class="post-comment__head">
        <span class="post-comment__name">${escapeHtml(a.name || a.login || '匿名')}</span>
        <time class="post-comment__time" title="${formatFullDate(c.createdAt)}">${formatDate(c.createdAt)}</time>
      </div>
      <div class="post-comment__body">${escapeHtml(c.body || '').replace(/\n/g, '<br>')}</div>
      ${kids.length ? `<div class="post-comment__replies">${
        kids.map(k => {
          const ka = k.author || {};
          return `
          <div class="post-comment post-comment--reply">
            ${renderAvatar(ka, 'post-comment__avatar')}
            <div class="post-comment__main">
              <div class="post-comment__head">
                <span class="post-comment__name">${escapeHtml(ka.name || ka.login || '匿名')}</span>
                ${k.replyTo ? `<span class="post-comment__reply-to">回复 @${escapeHtml(k.replyTo)}</span>` : ''}
                <time class="post-comment__time" title="${formatFullDate(k.createdAt)}">${formatDate(k.createdAt)}</time>
              </div>
              <div class="post-comment__body">${escapeHtml(k.body || '').replace(/\n/g, '<br>')}</div>
            </div>
          </div>`;
        }).join('')
      }</div>` : ''}
    </div>
  </div>`;
}

/**
 * 作者头像。
 *
 * 没设头像就用昵称首字母拼一个色块 —— 以前这里是拼 github.com/{login}.png，
 * 那个地址对站内注册的账号根本不存在，渲染出来是一张碎图。
 */
function renderAvatar(author, className) {
  const a = author || {};
  const name = a.name || a.login || '?';

  if (a.avatarUrl) {
    return `<img class="${className}" src="${escapeHtml(a.avatarUrl)}" alt="${escapeHtml(name)}">`;
  }
  return `<span class="${className} ${className}--letter">${escapeHtml(name.charAt(0).toUpperCase())}</span>`;
}

// ── 关于我页面（独立版式，非文章详情）───────────────────────
function renderAboutPage(issue) {
  const content = renderMarkdown(issue.body || '');
  const updated = issue.updatedAt && issue.updatedAt !== issue.createdAt
    ? `更新于 ${formatDate(issue.updatedAt)}`
    : `发布于 ${formatDate(issue.createdAt)}`;

  return `
  <article class="about-page">
    <div class="about-page__content markdown-body">
      ${content}
    </div>
    <footer class="about-page__footer">
      <span>${updated}</span>
    </footer>
  </article>`;
}

// ── 关于我：个人资料拼出的资料卡 ─────────────────────────
// 站长和注册用户的关于我页都用这一份：头像/简介/学校/公司/爱好/照片，
// 本人在 App「我的资料」或后台「我的资料」里改了这里立刻变。
// 字段来自 /api/site/profile（?u= 时取该空间主人）的 ProfileDto。
function renderProfileAbout(p) {
  const name  = escapeHtml(p.name || p.login || '');
  const login = escapeHtml(p.login || '');
  const initial = escapeHtml((p.name || p.login || '?').charAt(0).toUpperCase());

  const avatarHtml = p.avatarUrl
    ? `<img class="about-me__avatar" src="${escapeHtml(p.avatarUrl)}" alt="${name}">`
    : `<div class="about-me__avatar about-me__avatar--empty">${initial}</div>`;

  const ic = (path) => '<svg class="about-me__ic" width="16" height="16" viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  const ICON = {
    location: ic('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    school:   ic('<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1 2.7 3 6 3s6-2 6-3v-5"/>'),
    work:     ic('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>'),
    link:     ic('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  };

  const rows = [];
  const row = (icon, v) => `<div class="about-me__row">${icon}<span class="about-me__v">${v}</span></div>`;
  if (p.location) rows.push(row(ICON.location, escapeHtml(p.location)));
  if (p.school)   rows.push(row(ICON.school, escapeHtml(p.school)));
  const job = [p.company, p.jobTitle].filter(Boolean).map(escapeHtml).join(' · ');
  if (job) rows.push(row(ICON.work, job));
  if (p.blog) {
    let href = p.blog.trim();
    if (!/^https?:\/\//i.test(href)) href = 'https://' + href;
    rows.push(row(ICON.link, `<a href="${escapeHtml(href)}" target="_blank" rel="noopener nofollow">${escapeHtml(p.blog)}</a>`));
  }

  const section = (title, inner) => `<div class="about-me__section"><h3 class="about-me__h">${title}</h3>${inner}</div>`;

  const hobbies = (p.hobbies || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
  const hobbyHtml = hobbies.length
    ? section('兴趣爱好', `<div class="about-me__tags">${hobbies.map(h => `<span class="about-me__tag">${escapeHtml(h)}</span>`).join('')}</div>`)
    : '';

  const photos = Array.isArray(p.photos) ? p.photos : [];
  const photoHtml = photos.length
    ? section('照片', `<div class="about-me__photos image-gallery">${photos.map((u, i) =>
        `<div class="image-gallery__item" data-lb-src="${escapeHtml(u)}"><img src="${escapeHtml(compressImg(u, 600))}" loading="lazy" alt="照片 ${i + 1}"></div>`
      ).join('')}</div>`)
    : '';

  return `
  <article class="about-me">
    <div class="about-me__head">
      ${avatarHtml}
      <div class="about-me__id">
        <h2 class="about-me__name">${name}</h2>
        <span class="about-me__login">@${login}</span>
      </div>
    </div>
    ${p.bio ? `<p class="about-me__bio">${escapeHtml(p.bio)}</p>` : ''}
    ${rows.length ? `<div class="about-me__meta">${rows.join('')}</div>` : ''}
    ${hobbyHtml}
    ${photoHtml}
  </article>`;
}

// ── 空状态 ────────────────────────────────────────────────────
function renderEmpty(msg = '暂无内容') {
  return `<div class="empty-state"><span class="empty-state__icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg></span><p>${msg}</p></div>`;
}

// ── 骨架屏 ────────────────────────────────────────────────────
function renderSkeletons(count = 5) {
  return Array(count).fill(0).map(() => `
    <div class="skeleton-card">
      <div class="skeleton skeleton--line skeleton--short"></div>
      <div class="skeleton skeleton--line"></div>
      <div class="skeleton skeleton--line skeleton--medium"></div>
    </div>`).join('');
}

// ── 分页 ─────────────────────────────────────────────────────
/** Text-only blog index; other consumers keep their existing card renderer. */
function renderPlainPosts(posts, categories) {
  let lastYear = null;
  return posts.map(post => {
    const date = new Date(post.createdAt);
    const validDate = !isNaN(date.getTime());
    const year = validDate ? String(date.getFullYear()) : '未注明日期';
    const dateLabel = validDate
      ? String(date.getMonth() + 1).padStart(2, '0') + ' / ' + String(date.getDate()).padStart(2, '0') : '';
    const yearHeading = year !== lastYear ? '<h2 class="plain-year">' + year + '</h2>' : '';
    lastYear = year;
    const category = getCategoryFromLabels(post.labels, categories);
    const tags = getTagsFromLabels(post.labels, categories);
    const metadata = [
      category ? '<a href="#/category/' + encodeURIComponent(category.label) + '">' + escapeHtml(category.name) + '</a>' : '',
      ...tags.map(tag => '<a href="#/tag/' + encodeURIComponent(tag.name) + '">' + escapeHtml(tag.name) + '</a>'),
    ].filter(Boolean).join('');
    return yearHeading + '<article class="plain-post">'
      + (validDate ? '<time datetime="' + escapeHtml(post.createdAt) + '" title="' + formatISODate(post.createdAt) + '">' + dateLabel + '</time>' : '<span class="plain-date-empty" aria-label="未注明日期">—</span>')
      + '<div class="plain-post-content">'
      + (metadata ? '<span class="plain-post-tags" aria-label="文章标签">' + metadata + '</span>' : '')
      + '<h3><a href="#/post/' + encodeURIComponent(post.number) + '">' + escapeHtml(post.title) + '</a></h3>'
      + '</div></article>';
  }).join('');
}

/** Blog directory links accept website and same-origin paths, never executable URLs. */
function plainWebsiteUrl(value) {
  if (!value || !String(value).trim()) return '';
  try {
    const url = new URL(String(value || '').trim(), location.href);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch (e) { return ''; }
}

function renderPlainLinks(items) {
  return items.map(item => {
    const url = plainWebsiteUrl(item.url);
    if (!url) return '';
    const host = new URL(url).hostname.replace(/^www\./, '');
    return '<a class="plain-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">'
      + '<span class="plain-link-heading"><span class="plain-link-name">' + escapeHtml(item.title || host)
      + '</span><span class="plain-link-host">' + escapeHtml(host) + ' ↗</span></span>'
      + (item.desc ? '<span class="plain-link-desc">' + escapeHtml(item.desc) + '</span>' : '') + '</a>';
  }).join('');
}

/** The blog about page uses labelled text rows instead of profile chips. */
function renderPlainProfileAbout(profile) {
  const name = escapeHtml(profile.name || profile.login || '');
  const avatar = plainWebsiteUrl(profile.avatarUrl || '');
  const rows = [];
  const add = (label, value) => {
    if (value) rows.push('<div class="plain-about-row"><dt>' + label + '</dt><dd>' + value + '</dd></div>');
  };
  add('所在地', escapeHtml(profile.location || ''));
  add('学校', escapeHtml(profile.school || ''));
  add('工作', [profile.company, profile.jobTitle].filter(Boolean).map(escapeHtml).join(' · '));
  if (profile.blog) {
    const raw = profile.blog.trim();
    const url = plainWebsiteUrl(/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(raw) ? raw : 'https://' + raw);
    if (url) add('网站', '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(raw.replace(/^https?:\/\//, '')) + '</a>');
  }
  const hobbies = (profile.hobbies || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
  add('兴趣', hobbies.map(escapeHtml).join('、'));
  const photos = (Array.isArray(profile.photos) ? profile.photos : []).filter(Boolean).map(plainWebsiteUrl).filter(Boolean);
  return '<article class="plain-about"><div class="plain-about-header">'
    + (profile.avatarUrl && avatar ? '<img class="plain-about-avatar" src="' + escapeHtml(avatar) + '" alt="' + name + '的头像">' : '')
    + '<div><h2>' + name + '</h2>'
    + (profile.login ? '<p class="plain-about-login">@' + escapeHtml(profile.login) + '</p>' : '') + '</div></div>'
    + (profile.bio ? '<p class="plain-about-bio">' + escapeHtml(profile.bio) + '</p>' : '')
    + (rows.length ? '<dl class="plain-about-details">' + rows.join('') + '</dl>' : '')
    + (photos.length ? '<section class="plain-about-photos"><h3>照片</h3><div>' + photos.map((url, i) =>
      '<a href="' + escapeHtml(url) + '" data-lb-src="' + escapeHtml(url) + '" aria-label="查看照片 ' + (i + 1) + '"><img src="'
      + escapeHtml(compressImg(url, 600)) + '" alt="照片 ' + (i + 1) + '" loading="lazy"></a>').join('') + '</div></section>' : '')
    + '</article>';
}

function renderPlainPagination(page, hasNext, totalCount) {
  return '<nav class="plain-pagination" aria-label="文章分页">'
    + '<div>' + (page > 1 ? '<button onclick="app.prevPage()">← 较新的文章</button>' : '')
    + (hasNext ? '<button onclick="app.nextPage()">更早的文章 →</button>' : '') + '</div>'
    + '<span>第 ' + page + ' 页' + (totalCount != null ? ' · 共 ' + totalCount + ' 篇' : '') + '</span></nav>';
}

function renderPagination(page, hasNext, totalCount) {
  const totalHtml = totalCount != null
    ? `<span class="pagination__total">共 ${totalCount} 篇</span>`
    : '';
  return `
  <div class="pagination">
    <button class="btn btn--ghost" onclick="app.prevPage()" ${page <= 1 ? 'disabled' : ''}>← 上一页</button>
    <span class="pagination__page">第 ${page} 页</span>
    ${totalHtml}
    <button class="btn btn--ghost" onclick="app.nextPage()" ${!hasNext ? 'disabled' : ''}>下一页 →</button>
  </div>`;
}

// ── 工具函数 ──────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ── 滚动锁 ────────────────────────────────────────────────────
// 灯箱 / 照片灯箱 / 移动菜单可能叠加，各自直接写 body.overflow 会互相清掉对方的锁，
// 所以统一走引用计数：最后一个关闭的才真正解锁。
const scrollLock = {
  _n: 0,
  on()  { if (++this._n === 1) document.body.style.overflow = 'hidden'; },
  off() { if (this._n > 0 && --this._n === 0) document.body.style.overflow = ''; },
  reset() { this._n = 0; document.body.style.overflow = ''; },
};

// ── 灯箱 ─────────────────────────────────────────────────────
function openLightbox(src) {
  const lb = document.getElementById('lightbox');
  if (!lb || lb.classList.contains('lightbox--open')) return;
  lb.querySelector('img').src = src;
  lb.classList.add('lightbox--open');
  scrollLock.on();
}

function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb || !lb.classList.contains('lightbox--open')) return;
  lb.classList.remove('lightbox--open');
  scrollLock.off();
}

// 图片点击（事件委托，覆盖所有动态渲染出来的图片）
document.addEventListener('click', e => {
  const cell = e.target.closest && e.target.closest('[data-lb-src]');
  if (!cell) return;
  e.stopPropagation();   // 别让整卡跳转的监听同时触发
  // 正文里的图片链接：拦下默认跳转，改成弹灯箱看大图
  if (cell.tagName === 'A') e.preventDefault();
  openLightbox(cell.dataset.lbSrc);
});

