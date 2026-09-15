/**
 * effects.js —— Aurora 视觉特效层
 * 巨幕 Hero / 路由转场 / 滚动进度 / 返回顶部 / 卡片聚光 /
 * 主题切换圆形揭示 / 打字机 / 视差 / 入场编排
 *
 * 全部为渐进增强：任何一步失败都不影响博客核心功能。
 */
(function () {
  'use strict';

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* CONFIG 是顶层 const（词法绑定，不在 window 上），须用 typeof 探测 */
  function getCfg() { return typeof CONFIG !== 'undefined' ? CONFIG : {}; }
  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* 桌面端整页不滚，滚的是中间那一列（.main 自己带 overflow:auto）。
     手机端仍是整页滚，这里返回 null，调用方退回 window。 */
  function scrollHost() {
    const m = document.getElementById('main');
    if (!m) return null;
    const oy = getComputedStyle(m).overflowY;
    return (oy === 'auto' || oy === 'scroll') ? m : null;
  }
  /* 瞬移到页顶：临时关掉全局 scroll-behavior:smooth，避免平滑滚动造成的跳动。
     三栏模式下 sidebar/rail 也是独立滚动容器，浏览器刷新时会恢复它们的
     scrollTop —— 如果刷新前右栏滚过，刷新后第一张卡就顶进了 mask 淡出区，
     看起来像"被导航栏挡住了"。一并重置。 */
  function jumpTop() {
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    const h = scrollHost();
    if (h) h.scrollTop = 0;
    /* 左右两栏也归零 */
    var sb = document.querySelector('.sidebar');
    var rl = document.getElementById('rail');
    if (sb) sb.scrollTop = 0;
    if (rl) rl.scrollTop = 0;
    window.scrollTo(0, 0);
    html.style.scrollBehavior = prev;
  }

  function throttleRaf(fn) {
    let queued = false;
    return function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; fn(); });
    };
  }

  /* ══ 1. 巨幕 Hero ═══════════════════════════════════════ */
  let heroWrap = null;
  let typeTimer = null;
  let heroKilled = false;

  function isHome() {
    const path = (location.hash || '#/').slice(1).split('?')[0];
    return path === '/' || path === '';
  }

  /**
   * 把标题拆成一个个 <span>，每个带自己的序号 --i —— CSS 靠它算入场延迟，
   * 一个字一个字地浮上来（见 33.33）。
   * 转义仍旧走 esc()，标题是后台可改的文本，不能直接塞进 innerHTML。
   */
  function splitChars(text) {
    return String(text).split('').map((ch, i) => {
      if (ch === ' ') return '<span class="hero__char hero__char--space" aria-hidden="true"> </span>';
      return `<span class="hero__char" style="--i:${i}">${esc(ch)}</span>`;
    }).join('');
  }

  /** 漂浮星点：18 颗，位置、大小、快慢、起始相位都随机，免得看出规律 */
  function starsHtml(n = 18) {
    let out = '';
    for (let i = 0; i < n; i++) {
      const left = (Math.random() * 100).toFixed(2);
      const top = (Math.random() * 100).toFixed(2);
      const size = (1.5 + Math.random() * 2.5).toFixed(2);
      const dur = (9 + Math.random() * 11).toFixed(1);
      const delay = (-Math.random() * 14).toFixed(1);
      const drift = (Math.random() * 40 - 20).toFixed(0);
      out += `<i class="hero__star" style="left:${left}%;top:${top}%;`
           + `--sz:${size}px;--dur:${dur}s;--delay:${delay}s;--drift:${drift}px"></i>`;
    }
    return out;
  }

  function buildHero() {
    const frame = document.querySelector('.page-frame');
    const layout = frame && frame.querySelector('.layout');
    if (!frame || !layout || document.getElementById('auroraHero')) return;
    /* 巨幕是【一次性】的：只在首页首次进站铺一屏，关掉之后这辈子不再出现。
       以前它是页面顶部的一段内容，滚回去还能看见；现在整页不滚了，
       它改成盖在最上层的一张幕布，落下就从 DOM 里摘掉。 */
    if (heroKilled || !isHome()) { heroKilled = true; return; }

    const cfg = getCfg();
    // 「关于」页由后台的页面搭建器维护，比外链一个代码仓库更该是这里的第二个按钮
    const sparkleSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>';
    const downSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
    const outSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="8 7 17 7 17 16"/></svg>';

    heroWrap = document.createElement('div');
    heroWrap.className = 'hero-wrap';
    heroWrap.id = 'auroraHero';
    heroWrap.innerHTML = `
      <section class="hero">
        <div class="hero__stage">
          <div class="hero__bg" id="heroBg">
            <span class="hero__halo"></span>
            <span class="hero__orb hero__orb--1"></span>
            <span class="hero__orb hero__orb--2"></span>
            <span class="hero__orb hero__orb--3"></span>
            <span class="hero__grid"></span>
            <!-- 漂浮星点：位置/大小/快慢都由 JS 随机写进 CSS 变量 -->
            <span class="hero__stars" id="heroStars">${starsHtml()}</span>
            <!-- 跟着鼠标的柔光斑，坐标由 bindHeroGlow 写进 --hx/--hy -->
            <span class="hero__glow" id="heroGlow"></span>
          </div>
          <div class="hero__inner" id="heroInner">
            <span class="hero__eyebrow">${sparkleSvg} 欢迎来到我的数字花园</span>
            <h1 class="hero__title">${splitChars(cfg.siteTitle || '墨语')}</h1>
            <p class="hero__sub"><span id="heroType"></span><span class="hero__caret"></span></p>
            <div class="hero__actions">
              <a class="hero__btn hero__btn--primary" id="heroReadBtn" href="#/">开始阅读 ${downSvg}</a>
              <a class="hero__btn hero__btn--ghost" href="#/about">关于我 ${outSvg}</a>
            </div>
          </div>
          <div class="hero__scroll"><span class="hero__mouse"></span></div>
        </div>
      </section>`;
    /* 巨幕挂在 .page-frame 之前、作为 body 直接子元素：
       摆脱玻璃画布的 max-width / overflow-x:clip / backdrop 裁剪，得以铺满整屏 */
    document.body.insertBefore(heroWrap, frame);
    document.documentElement.setAttribute('data-hero', 'on');

    const readBtn = document.getElementById('heroReadBtn');
    if (readBtn) readBtn.addEventListener('click', e => { e.preventDefault(); killHero(); });

    /* 往下滚一下 / 往上划一下 / 点那个滚动提示，都当作「进站」*/
    heroWrap.addEventListener('wheel', e => { if (e.deltaY > 0) killHero(); }, { passive: true });

    /* 键盘也得能进站。
       幕布是 fixed 盖满视口的一层，原来只认滚轮、触摸和点按钮：只用键盘的人
       （以及习惯按空格/PageDown 往下翻的人）按什么都没反应，整站被一张幕布
       挡死。空格 / PageDown / ↓ / End / 回车 当「往下」，Esc 当「跳过」。 */
    const HERO_KEYS = [' ', 'Spacebar', 'PageDown', 'ArrowDown', 'Down', 'End', 'Enter', 'Escape', 'Esc'];
    const onHeroKey = ev => {
      if (!heroWrap) { window.removeEventListener('keydown', onHeroKey); return; }
      // 焦点在幕布的按钮上时，回车交给按钮自己，别重复触发
      if (ev.key === 'Enter' && ev.target && ev.target.closest && ev.target.closest('a, button')) return;
      if (HERO_KEYS.indexOf(ev.key) === -1) return;
      ev.preventDefault();
      killHero();
      window.removeEventListener('keydown', onHeroKey);
    };
    window.addEventListener('keydown', onHeroKey);
    const scrollHint = heroWrap.querySelector('.hero__scroll');
    if (scrollHint) scrollHint.addEventListener('click', killHero);
    let ty0 = null;
    heroWrap.addEventListener('touchstart', e => { ty0 = e.touches[0].clientY; }, { passive: true });
    heroWrap.addEventListener('touchend', e => {
      if (ty0 == null) return;
      const dy = (e.changedTouches[0] || {}).clientY - ty0;
      ty0 = null;
      if (dy < -40) killHero();
    }, { passive: true });

    startTypewriter();
    bindHeroParallax();
    bindHeroGlow();
  }

  /* 落幕：淡出后直接从 DOM 移除，并把 heroKilled 焊死，谁也别想再把它请回来 */
  function killHero() {
    if (!heroWrap) return;
    heroKilled = true;
    clearTimeout(typeTimer);
    const el = heroWrap;
    heroWrap = null;
    document.documentElement.removeAttribute('data-hero');
    el.classList.add('collapsed');
    setTimeout(() => el.remove(), 640);
  }

  function syncHero() {
    /* 离开首页（点了「关于我」、某个分类…）幕布同样落下。
       注意别把首页这一次也算进去：_route 首次跑的就是首页。 */
    if (!isHome()) killHero();
  }

  /* 打字机副标题 */
  function startTypewriter() {
    const el = document.getElementById('heroType');
    if (!el) return;
    const cfg = getCfg();
    const phrases = [
      cfg.siteDesc || '记录与分享',
      '记录 · 思考 · 收藏 · 分享',
    ].filter(Boolean);

    if (REDUCED) { el.textContent = phrases[0]; return; }

    let pi = 0, ci = 0, deleting = false;
    (function tick() {
      const p = phrases[pi];
      if (!deleting) {
        ci++;
        el.textContent = p.slice(0, ci);
        if (ci === p.length) { deleting = true; typeTimer = setTimeout(tick, 2600); return; }
        typeTimer = setTimeout(tick, 90);
      } else {
        ci--;
        el.textContent = p.slice(0, ci);
        if (ci === 0) { deleting = false; pi = (pi + 1) % phrases.length; typeTimer = setTimeout(tick, 460); return; }
        typeTimer = setTimeout(tick, 32);
      }
    })();
  }

  /* 视差：光球层缓慢下沉、文字上浮淡出 */
  /**
   * 鼠标在巨幕上走，跟一团柔光。
   *
   * 只写 CSS 变量（--hx/--hy），真正画光的是 .hero__glow 的 radial-gradient，
   * 这样每帧只改两个自定义属性，合成层自己去糊，不触发重排。
   * 指针设备才绑（手机上没有悬停，白挂一个 pointermove 只是费电）。
   */
  function bindHeroGlow() {
    if (REDUCED) return;
    if (!window.matchMedia('(hover: hover)').matches) return;
    const stage = heroWrap && heroWrap.querySelector('.hero__stage');
    const glow = document.getElementById('heroGlow');
    if (!stage || !glow) return;

    /* 坐标要在事件里先存下来 —— throttleRaf 包出来的函数是【不带参数】调用
       fn() 的，把 e 写进回调里拿到的是 undefined，一读 e.clientX 就抛，
       光斑永远不亮（第一版就是这么写的，opacity 一直是 0）。 */
    let mx = 0, my = 0;
    const paint = throttleRaf(() => {
      if (!heroWrap || heroWrap.classList.contains('collapsed')) return;
      const r = stage.getBoundingClientRect();
      glow.style.setProperty('--hx', (mx - r.left) + 'px');
      glow.style.setProperty('--hy', (my - r.top) + 'px');
      glow.style.opacity = '1';
    });
    stage.addEventListener('pointermove', e => {
      mx = e.clientX; my = e.clientY;
      paint();
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { glow.style.opacity = '0'; }, { passive: true });
  }

  function bindHeroParallax() {
    if (REDUCED) return;
    const onScroll = throttleRaf(() => {
      if (!heroWrap || heroWrap.classList.contains('collapsed')) return;
      const y = window.scrollY;
      if (y > 780) return;
      const bg = document.getElementById('heroBg');
      const inner = document.getElementById('heroInner');
      if (bg) bg.style.transform = `translateY(${y * 0.26}px)`;
      if (inner) {
        inner.style.transform = `translateY(${y * 0.16}px)`;
        inner.style.opacity = Math.max(0, 1 - y / 430);
      }
    });
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ══ 2. 滚动进度条 + 顶栏凝结 + 返回顶部 ════════════════ */
  const RING_LEN = 138.23; /* 2πr, r=22 */

  function buildScrollUI() {
    const bar = document.createElement('div');
    bar.id = 'scrollProgress';
    document.body.appendChild(bar);

    const fab = document.createElement('button');
    fab.id = 'backTop';
    fab.setAttribute('aria-label', '返回顶部');
    fab.innerHTML = `
      <svg class="backtop-ringwrap" viewBox="0 0 48 48">
        <circle class="backtop-ring-bg" cx="24" cy="24" r="22"/>
        <circle class="backtop-ring" cx="24" cy="24" r="22"/>
      </svg>
      <span class="backtop-arrow">↑</span>`;
    document.body.appendChild(fab);
    fab.addEventListener('click', () =>
      (scrollHost() || window).scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' }));

    const ring = fab.querySelector('.backtop-ring');
    const onScroll = throttleRaf(() => {
      const host = scrollHost();
      const doc = document.documentElement;
      const y   = host ? host.scrollTop : window.scrollY;
      const max = host ? host.scrollHeight - host.clientHeight
                       : doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, y / max) : 0;
      bar.style.transform = `scaleX(${p})`;
      const header = document.querySelector('.page-frame .header');
      if (header) header.classList.toggle('is-scrolled', y > 12);
      fab.classList.toggle('show', y > 560);
      if (ring) ring.style.strokeDashoffset = RING_LEN * (1 - p);
    });
    /* scroll 事件不冒泡，但会【捕获】：挂在 document 上，
       整页滚（手机）和中间那列滚（桌面）用同一个回调 */
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
  }

  /* ══ 3. 卡片聚光灯（跟随鼠标的光斑）═════════════════════ */
  function bindSpotlight() {
    if (!window.matchMedia('(hover: hover)').matches) return;
    document.addEventListener('pointermove', e => {
      const t = e.target.closest && e.target.closest('.moment-card, .lk, .tl-body, .link-card, .sidebar-card');
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      t.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  /* ══ 4. 入场编排：时间线 / 链接 / 照片墙 / 标签 ═════════ */
  const rvObserver = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) {
        en.target.classList.add('rv-in');
        rvObserver.unobserve(en.target);
      }
    });
  }, { threshold: .05, rootMargin: '0px 0px -20px 0px' });

  function hookReveal() {
    const els = document.querySelectorAll(
      '.tl-item:not([data-rv2]), .lk:not([data-rv2]), .pw-cell:not([data-rv2]), .tag-pc:not([data-rv2])');
    els.forEach((el, i) => {
      el.dataset.rv2 = '1';
      if (REDUCED) return;
      el.classList.add('rv');
      el.style.setProperty('--rvd', Math.min((i % 12) * 40, 440) + 'ms');
      rvObserver.observe(el);
    });
  }

  /* ══ 5. App 增强：路由转场 + 主题圆形揭示 ═══════════════ */
  function patchApp() {
    if (typeof App === 'undefined' || !App.prototype) return;

    /* 5a. 路由转场：离场 → 换内容 → 回顶 → 入场 */
    const origRoute = App.prototype._route;
    let firstRoute = true;
    App.prototype._route = function () {
      syncHero();
      const main = document.getElementById('main');
      if (firstRoute || REDUCED || !main) {
        firstRoute = false;
        origRoute.call(this);
        if (main) {
          jumpTop();
          main.classList.remove('page-enter');
          void main.offsetWidth;
          main.classList.add('page-enter');
        }
        return;
      }
      main.classList.remove('page-enter');
      main.classList.add('page-leave');
      setTimeout(() => {
        main.classList.remove('page-leave');
        origRoute.call(this);
        /* 内容已换、main 处于不可见的过渡瞬间，此刻瞬移到顶部——无动画、不跳动 */
        jumpTop();
        void main.offsetWidth;
        main.classList.add('page-enter');
      }, 170);
    };

    /* 5b. 主题切换：从按钮位置圆形扩散揭示新主题 */
    const origToggle = App.prototype._toggleTheme;
    App.prototype._toggleTheme = function () {
      const btn = document.getElementById('themeToggle');
      if (REDUCED || !document.startViewTransition || !btn) {
        origToggle.call(this);
        return;
      }
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const maxR = Math.hypot(
        Math.max(cx, window.innerWidth - cx),
        Math.max(cy, window.innerHeight - cy));
      const vt = document.startViewTransition(() => origToggle.call(this));
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${maxR + 40}px at ${cx}px ${cy}px)`] },
          { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
    };
  }

  /* ══ 6. 启动 ════════════════════════════════════════════ */
  function init() {
    /* 浏览器刷新时会恢复所有可滚动容器的 scrollTop，三栏独立滚动的 sidebar/rail
       如果没归零，第一张卡就会顶进 mask 淡出区被"挡住"。尽早重置一次。 */
    jumpTop();

    buildHero();
    buildScrollUI();
    bindSpotlight();
    hookReveal();
    new MutationObserver(() => hookReveal())
      .observe(document.body, { childList: true, subtree: true });

    /* app 不可用（如 config 未配置）时也保证 hero 跟随路由 */
    window.addEventListener('hashchange', syncHero);

    /* 入场动画结束后清理 class，避免残留 transform 影响 sticky/tilt */
    document.addEventListener('animationend', e => {
      if (e.target && e.target.id === 'main') e.target.classList.remove('page-enter');
    });
  }

  /* 博客是 SPA 哈希路由 + 三栏各自滚动，浏览器默认的滚动位置恢复只会捣乱：
     刷新后把 sidebar/rail 恢复到之前的 scrollTop，第一张卡被 mask 淡出区吃掉。
     告诉浏览器不要帮忙恢复。 */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  patchApp();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
