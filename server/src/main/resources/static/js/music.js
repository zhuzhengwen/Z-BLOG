/**
 * 前台音乐播放器（博客 + 门户共用）
 *
 * 歌单来自后台的音乐管理：站长在「后台 → 音乐」上传/排序，注册用户在自己空间
 * 投稿（经站长审核）。这里读的是公开只读接口 /api/site/music?u=空间主人，
 * 按空间隔离 —— 看谁的空间就放谁的歌，和相册、文章同一套 ?u= 规则。
 *
 * 「打开页面是否立刻自动播放」也由后台那个开关决定（autoplay 字段），
 * 站长/用户在后台可关；用户手动暂停过则跨会话记住，两者都为真才自动接管。
 *
 * 接口拿不到时用 STATIC_PLAYLIST 兜底（默认空 = 不出现播放器）。
 */

// 静态歌单（接口加载失败时使用）
const STATIC_PLAYLIST = [
  // { title: '歌曲名', artist: '歌手名', url: 'https://xxx.mp3', cover: '' },
]

// 运行时歌单
const PLAYLIST = [...STATIC_PLAYLIST]

// 后台「打开即自动播放」开关。接口没读到时默认 true，保持升级前的行为。
let AUTOPLAY = true

// ── 从后台音乐管理加载歌单 ───────────────────────────────────
async function loadPlaylist() {
  try {
    const base = (CONFIG.apiBase || '/').replace(/\/+$/, '')
    const params = new URLSearchParams()
    if (CONFIG.space) params.set('u', CONFIG.space)
    const qs = params.toString()

    const res = await fetch(`${base}/api/site/music${qs ? '?' + qs : ''}`)
    if (!res.ok) return

    const data = await res.json()
    if (data && typeof data.autoplay === 'boolean') AUTOPLAY = data.autoplay

    const tracks = ((data && data.tracks) || []).filter(t => t && t.url)
    if (!tracks.length) return

    PLAYLIST.splice(0, PLAYLIST.length, ...tracks)
  } catch (e) {
    console.warn('[music] 歌单接口读不到，使用本地歌单', e)
  }
}

const blogMusicMount = document.getElementById('blogMusicMount')
let blogMusicReady
let stopBlogMusic

function showBlogMusic() {
  blogMusicMount.hidden = false
  if (!blogMusicReady) {
    blogMusicMount.textContent = '正在加载音乐…'
    blogMusicReady = loadPlaylist().then(() => {
      blogMusicMount.textContent = ''
      if (!PLAYLIST.length) {
        blogMusicMount.textContent = '还没有音乐'
        return
      }
      initPlayer()
    })
  }
}

function hideBlogMusic() {
  blogMusicMount.hidden = true
  if (stopBlogMusic) stopBlogMusic()
}

if (!blogMusicMount) loadPlaylist().then(initPlayer)

function initPlayer() {
  if (!PLAYLIST.length || !PLAYLIST.some(t => t.url)) return

  // ── 状态 ─────────────────────────────────────────────────────
  let audio        = new Audio()
  let currentIdx   = 0
  let isPlaying    = false
  let isExpanded   = false

  audio.preload = 'metadata'

  // 用户手动暂停过就不再自动接管（跨会话记住）
  const PAUSED_KEY = 'zblog_music_paused'
  let userPaused   = localStorage.getItem(PAUSED_KEY) === '1'

  const MOBILE_MQ  = window.matchMedia('(max-width: 768px)')

  function loadTrack(idx) {
    const track = PLAYLIST[idx]
    if (!track || !track.url) return
    currentIdx = idx
    audio.src  = track.url
    updateUI()
  }

  // 自动播放被浏览器策略拦截时：挂一次性手势监听，用户首次触碰页面即接上
  let unlockArmed = false
  function armAutoplayUnlock() {
    showHint()
    if (unlockArmed || userPaused) return
    unlockArmed = true
    const events = ['pointerdown', 'touchend', 'keydown', 'wheel']
    const onGesture = e => {
      // 播放器内部的点击交给按钮自己处理，避免"先播后停"的闪跳
      if (e.target && e.target.closest && e.target.closest('#music-player')) return
      audio.play().catch(() => {})
    }
    disarmUnlock = () => {
      unlockArmed = false
      events.forEach(t => document.removeEventListener(t, onGesture, true))
      disarmUnlock = () => {}
    }
    events.forEach(t => document.addEventListener(t, onGesture, true))
  }
  let disarmUnlock = () => {}

  function play() {
    const p = audio.play()
    if (p && p.catch) p.catch(() => armAutoplayUnlock())
  }
  function pause()  { audio.pause() }
  if (blogMusicMount) {
    stopBlogMusic = () => {
      pause()
      disarmUnlock()
      hideHint()
    }
  }
  function toggle() {
    if (isPlaying) {
      userPaused = true
      localStorage.setItem(PAUSED_KEY, '1')
      pause()
    } else {
      userPaused = false
      localStorage.removeItem(PAUSED_KEY)
      play()
    }
  }
  function next()   { loadTrack((currentIdx + 1) % PLAYLIST.length); play() }
  function prev()   { loadTrack((currentIdx - 1 + PLAYLIST.length) % PLAYLIST.length); play() }

  audio.addEventListener('play',   () => {
    isPlaying = true
    hideHint()
    disarmUnlock()
    updatePlayBtn()
  })
  audio.addEventListener('pause',  () => { isPlaying = false; updatePlayBtn() })
  audio.addEventListener('ended',  () => next())
  audio.addEventListener('timeupdate', updateProgress)
  // 切歌后总时长要立刻更新，不然会挂着上一首的长度
  audio.addEventListener('loadedmetadata', updateProgress)

  // ── 注入 HTML ─────────────────────────────────────────────────
  let isCollapsed = false

  // 手机端挂进汉堡抽屉（顶栏的 #musicMount 在 ≤768px 被 CSS 隐藏）
  /**
   * 播放器该挂在哪儿。
   *
   * 三个坑位：手机端的汉堡抽屉、博客右栏的音乐卡片、顶栏的小胶囊。
   * 右栏卡片优先 —— 地方大，封面、进度条、歌单都能摊开；但右栏在 1200px
   * 以下整条收起，那时它的 offsetParent 是 null，就退回顶栏胶囊，别让
   * 播放器跟着右栏一起消失。
   */
  function pickMount() {
    if (blogMusicMount) return blogMusicMount
    const drawer = document.getElementById('mobileMusicMount')
    if (MOBILE_MQ.matches && drawer) return drawer
    const card = document.getElementById('musicCard')
    // 看的是【右栏】显不显示，不是卡片自己 —— 卡片空着时被 :empty 收起来，
    // 问它 offsetParent 永远是 null，播放器就永远进不了这张卡
    const col = card && card.closest('.rail, .sidebar')
    if (card && col && col.offsetParent !== null) return card
    return document.getElementById('musicMount') || card
  }

  function mountPlayer(el) {
    const mount = pickMount()
    if (!mount) { document.body.appendChild(el); window.musicCollapse(); return }
    if (el.parentElement === mount) return
    // 搬走时把上一个坑位的 display 撤掉，别留一个空盒子在那儿占位
    if (el.parentElement && el.parentElement.style) el.parentElement.style.display = ''
    mount.appendChild(el)
    // 卡片的排版交给 CSS（.sidebar-card--music 那套），别用行内 flex 压着它
    if (mount.id === 'mobileMusicMount') mount.style.display = 'block'
    else if (mount.id === 'musicMount') mount.style.display = 'flex'
    else mount.style.display = ''
    window.musicExpand()
  }

  function showHint() { setHint(true) }
  function hideHint() { setHint(false) }
  function setHint(on) {
    const root = document.getElementById('music-player')
    if (root) root.classList.toggle('mp--blocked', on)
    // 抽屉是关着的，得让汉堡按钮自己会喊人
    const burger = document.getElementById('mobileMenuBtn')
    if (burger) burger.classList.toggle('mp-blocked', on)
  }

  function injectPlayer() {
    const el = document.createElement('div')
    el.id = 'music-player'
    el.innerHTML = `
      <!-- 收起态 CD -->
      <div class="mp-cd" id="mpCd" style="display:none" onclick="musicExpand()" title="展开播放器">
        <div class="mp-cd__outer" id="mpCdDisc">
          <div class="mp-cd__groove mp-cd__groove--1"></div>
          <div class="mp-cd__groove mp-cd__groove--2">♪</div>
          <div class="mp-cd__center"></div>
        </div>
        <div class="mp-cd__dot" id="mpCdDot" style="display:none"></div>
      </div>

      <!-- 展开态 -->
      <div class="mp-expanded" id="mpExpanded">
        <div class="mp-bar">
          <div class="mp-disc" id="mpDisc">
            <div class="mp-disc-inner">
              <img id="mpCover" src="" alt="" style="display:none">
              <span class="mp-note" id="mpNote" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>
            </div>
          </div>
          <div class="mp-info">
            <div class="mp-title-wrap"><span class="mp-title" id="mpTitle">-</span></div>
            <span class="mp-artist" id="mpArtist">-</span>
          </div>
          <div class="mp-progress-wrap">
            <div class="mp-progress" id="mpProgress" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <div class="mp-progress-fill" id="mpFill"></div>
            </div>
            <!-- 时间在侧栏卡片和手机抽屉里显示，顶栏胶囊保持紧凑。 -->
            <div class="mp-times">
              <span id="mpCur">00:00</span>
              <span id="mpDur">00:00</span>
            </div>
          </div>
          <div class="mp-controls">
            <button class="mp-btn" onclick="musicPrev()" title="上一首"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg></button>
            <button class="mp-btn mp-btn--main" id="mpPlayBtn" onclick="musicToggle()"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
            <button class="mp-btn" onclick="musicNext()" title="下一首"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 18h2V6h-2zm-2-6L5.5 18V6z"/></svg></button>
            <button class="mp-btn mp-btn--list" id="mpListBtn" onclick="musicToggleList()" title="播放列表"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg></button>
          </div>
        </div>
        <div class="mp-list" id="mpList" style="display:none">
          <div class="mp-list-head">
            <span class="mp-list-head__title">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
              播放列表
            </span>
            <span class="mp-list-head__count">${PLAYLIST.length} 首</span>
          </div>
          ${PLAYLIST.map((t, i) => `
            <div class="mp-list-item" id="mpItem${i}" onclick="musicPlay(${i})">
              <span class="mp-list-num" id="mpNum${i}">${i + 1}</span>
              <span class="mp-list-cover">${t.cover ? `<img src="${t.cover}" alt="" loading="lazy">` : '♪'}</span>
              <div class="mp-list-info">
                <span class="mp-list-title">${t.title || '未知歌曲'}</span>
                <span class="mp-list-artist">${t.artist || ''}</span>
              </div>
              <svg class="mp-list-play" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 自动播放被拦截时的提示气泡 -->
      <div class="mp-hint" id="mpHint">♪ 点一下，开始听歌</div>
    `
    mountPlayer(el)

    // 旋转屏幕 / 改窗口宽度时在"顶栏内嵌"与"抽屉内嵌"之间搬家
    // 窗口一变就重算坑位：手机断点、右栏在 1200px 上下的显隐，都会换地方
    const onBreakpoint = () => mountPlayer(el)
    if (MOBILE_MQ.addEventListener) MOBILE_MQ.addEventListener('change', onBreakpoint)
    else if (MOBILE_MQ.addListener) MOBILE_MQ.addListener(onBreakpoint)
    // 兜底：部分环境不派发 matchMedia change
    let resizeTimer = null
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(onBreakpoint, 150)
    })

    // 点击 / 键盘定位；放大的透明热区也可能落在细条两端外，需夹紧比例。
    const progress = document.getElementById('mpProgress')
    progress.addEventListener('click', function (e) {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
      const r = this.getBoundingClientRect()
      if (!r.width) return
      audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * audio.duration
      updateProgress()
    })
    progress.addEventListener('keydown', function (e) {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const nextTime = e.key === 'Home' ? 0 : e.key === 'End' ? audio.duration
        : audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)
      audio.currentTime = Math.max(0, Math.min(audio.duration, nextTime))
      updateProgress()
    })

    // 顶栏胶囊：点击非按钮/非进度条区域 → 展开/收起歌单
    const bar = el.querySelector('.mp-bar')
    if (bar) {
      bar.title = '点击展开歌单'
      bar.addEventListener('click', e => {
        if (e.target.closest('.mp-btn') || e.target.closest('.mp-progress-wrap')) return
        window.musicToggleList()
      })
    }

    // 点击播放器以外区域自动收起歌单
    document.addEventListener('click', e => {
      if (!isExpanded) return
      if (e.target.closest('#music-player')) return
      window.musicToggleList()
    })
  }

  function updateUI() {
    const track = PLAYLIST[currentIdx] || {}
    const title = document.getElementById('mpTitle')
    const artist = document.getElementById('mpArtist')
    const cover = document.getElementById('mpCover')
    const note  = document.getElementById('mpNote')
    if (title)  title.textContent  = track.title  || '未知歌曲'
    if (artist) artist.textContent = track.artist || '未知歌手'
    if (title) title.title = track.title || '未知歌曲'
    if (artist) artist.title = track.artist || '未知歌手'
    if (cover && note) {
      if (track.cover) { cover.src = track.cover; cover.style.display = 'block'; note.style.display = 'none' }
      else             { cover.style.display = 'none'; note.style.display = 'block' }
    }
    // 高亮列表项 + 播放指示
    PLAYLIST.forEach((_, i) => {
      const item = document.getElementById(`mpItem${i}`)
      const num  = document.getElementById(`mpNum${i}`)
      if (!item) return
      const active = i === currentIdx
      item.classList.toggle('mp-list-item--active', active)
      if (num) {
        num.innerHTML = active
          ? `<span class="mp-bars"><span></span><span></span><span></span></span>`
          : String(i + 1)
      }
    })
    // 只在歌单展开时滚动，避免切歌把手机菜单一起拖动。
    const activeEl = document.getElementById(`mpItem${currentIdx}`)
    if (activeEl && isExpanded) activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  function updatePlayBtn() {
    const btn      = document.getElementById('mpPlayBtn')
    const disc     = document.getElementById('mpDisc')
    const cdDisc   = document.getElementById('mpCdDisc')
    const cdDot    = document.getElementById('mpCdDot')
    const root     = document.getElementById('music-player')
    if (root) root.classList.toggle('mp--playing', isPlaying)
    if (btn) {
      btn.setAttribute('aria-label', isPlaying ? '暂停' : '播放')
      btn.title = isPlaying ? '暂停' : '播放'
    }
    if (btn)    btn.innerHTML = isPlaying
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
    if (disc)   disc.classList.toggle('mp-disc--spin', isPlaying)
    if (cdDisc) cdDisc.classList.toggle('mp-cd__outer--spin', isPlaying)
    if (cdDot)  cdDot.style.display = isPlaying ? 'block' : 'none'
    // 手机端抽屉收着时，靠汉堡按钮上的小绿点体现"正在放"
    const burger = document.getElementById('mobileMenuBtn')
    if (burger) burger.classList.toggle('mp-playing', isPlaying)
  }

  window.musicCollapse = function () {
    isCollapsed = true
    const cd  = document.getElementById('mpCd')
    const exp = document.getElementById('mpExpanded')
    if (cd)  cd.style.display  = 'flex'
    if (exp) exp.style.display = 'none'
    // 同步 CD 封面
    const track = PLAYLIST[currentIdx] || {}
    const cdCover = document.getElementById('mpCdCover')
    const cdNote  = document.getElementById('mpCdNote')
    if (cdCover && cdNote) {
      if (track.cover) { cdCover.src = track.cover; cdCover.style.display = 'block'; cdNote.style.display = 'none' }
      else             { cdCover.style.display = 'none'; cdNote.style.display = 'inline' }
    }
    updatePlayBtn()
  }

  window.musicExpand = function () {
    isCollapsed = false
    const cd  = document.getElementById('mpCd')
    const exp = document.getElementById('mpExpanded')
    if (cd)  cd.style.display  = 'none'
    if (exp) exp.style.display = ''   // 交回 CSS，手机端需要 column-reverse
    updatePlayBtn()
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '00:00'
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60)
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
  }

  function updateProgress() {
    const fill = document.getElementById('mpFill')
    const percent = Number.isFinite(audio.duration) && audio.duration > 0
      ? Math.max(0, Math.min(100, audio.currentTime / audio.duration * 100)) : 0
    if (fill) fill.style.width = percent + '%'
    const progress = document.getElementById('mpProgress')
    if (progress) {
      progress.setAttribute('aria-valuenow', String(Math.round(percent)))
      progress.setAttribute('aria-valuetext', fmtTime(audio.currentTime) + ' / ' + fmtTime(audio.duration))
    }
    const cur = document.getElementById('mpCur')
    const dur = document.getElementById('mpDur')
    if (cur) cur.textContent = fmtTime(audio.currentTime)
    if (dur) dur.textContent = fmtTime(audio.duration)
  }

  // ── 全局函数（HTML onclick 调用） ─────────────────────────────
  window.musicToggle     = toggle
  window.musicNext       = next
  window.musicPrev       = prev
  window.musicPlay       = function (i) { loadTrack(i); play() }
  window.musicToggleList = function () {
    isExpanded = !isExpanded
    const list = document.getElementById('mpList')
    const btn  = document.getElementById('mpListBtn')
    if (list) list.style.display = isExpanded ? 'block' : 'none'
    if (btn)  btn.classList.toggle('mp-btn--active', isExpanded)
    if (btn) btn.setAttribute('aria-expanded', String(isExpanded))
  }

  // ── 样式 ─────────────────────────────────────────────────────
  const style = document.createElement('style')
  style.textContent = `
#music-player {
  position: fixed; right: 24px; bottom: 24px; z-index: 1500;
  font-family: -apple-system, 'PingFang SC', sans-serif;
}
/* 收起态 CD */
.mp-cd {
  width: 72px; height: 72px; cursor: pointer;
  position: relative; display: flex; align-items: center; justify-content: center;
}
/* 外层光晕 */
.mp-cd::before {
  content: ''; position: absolute; inset: -6px; border-radius: 50%;
  background: radial-gradient(circle, rgba(99,102,241,.2) 0%, transparent 70%);
  opacity: 0; transition: opacity .4s;
}
.mp-cd:hover::before { opacity: 1; }
/* 碟片 */
.mp-cd__outer {
  width: 72px; height: 72px; border-radius: 50%;
  position: relative; overflow: hidden;
  background:
    radial-gradient(circle at 40% 34%,
      #ffffff 0%, #f0f4f8 12%, #cdd5de 30%,
      #9aaab8 52%, #607080 72%, #3a4a58 88%, #202c38 100%);
  box-shadow:
    0 10px 32px rgba(0,0,0,.5),
    0 3px 10px rgba(0,0,0,.3),
    inset 0 3px 7px rgba(255,255,255,.6),
    inset 0 -3px 5px rgba(0,0,0,.4);
}
.mp-cd__outer--spin { animation: mp-spin 5s linear infinite; }
/* 彩虹折射 */
.mp-cd__outer::before {
  content: ''; position: absolute; inset: 0; border-radius: 50%;
  background: conic-gradient(
    from 20deg,
    rgba(255,50,80,.42) 0deg, rgba(255,140,0,.40) 45deg,
    rgba(220,240,0,.36) 90deg, rgba(40,220,80,.38) 135deg,
    rgba(30,160,255,.42) 185deg, rgba(120,40,255,.42) 235deg,
    rgba(255,20,180,.40) 285deg, rgba(255,50,80,.42) 360deg
  );
  mix-blend-mode: screen;
}
/* 刻槽 + 高光 */
.mp-cd__outer::after {
  content: ''; position: absolute; inset: 0; border-radius: 50%;
  background:
    radial-gradient(ellipse 55% 40% at 30% 22%, rgba(255,255,255,.6) 0%, rgba(255,255,255,.12) 40%, transparent 62%),
    radial-gradient(circle, transparent 24.5%, rgba(0,0,0,.08) 25.5%, transparent 26.5%),
    radial-gradient(circle, transparent 31%,   rgba(0,0,0,.08) 32%,   transparent 33%),
    radial-gradient(circle, transparent 37.5%, rgba(0,0,0,.08) 38.5%, transparent 39.5%),
    radial-gradient(circle, transparent 44%,   rgba(0,0,0,.08) 45%,   transparent 46%),
    radial-gradient(circle, transparent 50.5%, rgba(0,0,0,.08) 51.5%, transparent 52.5%),
    radial-gradient(circle, transparent 57%,   rgba(0,0,0,.08) 58%,   transparent 59%),
    radial-gradient(circle, transparent 63.5%, rgba(0,0,0,.08) 64.5%, transparent 65.5%),
    radial-gradient(circle, transparent 70%,   rgba(0,0,0,.08) 71%,   transparent 72%);
}
/* hub 圆 */
.mp-cd__groove {
  position: absolute; top: 50%; left: 50%;
  transform: translate(-50%,-50%);
  border-radius: 50%; z-index: 2;
}
.mp-cd__groove--1 {
  width: 24px; height: 24px;
  background: radial-gradient(circle at 38% 32%, #ffffff, #e8eef4 35%, #b8c8d8 65%, #8a9eb0);
  box-shadow: 0 1px 4px rgba(0,0,0,.35), inset 0 1px 3px rgba(255,255,255,.8);
}
.mp-cd__groove--2 {
  width: 14px; height: 14px;
  background: radial-gradient(circle at 35% 30%, #2a3a48, #0f1923 55%, #060e14);
  box-shadow: inset 0 2px 4px rgba(0,0,0,.9);
  display: flex; align-items: center; justify-content: center;
  font-size: 7px; color: rgba(200,220,255,.4);
}
/* 高光层（已移入::after，此处只保留结构） */
.mp-cd__center { display: none; }
.mp-cd__dot {
  position: absolute; top: 4px; right: 4px;
  width: 14px; height: 14px; border-radius: 50%;
  background: radial-gradient(circle at 38% 35%, #86efac, #22c55e 50%, #15803d);
  border: 2px solid rgba(255,255,255,.95);
  box-shadow: 0 2px 8px rgba(34,197,94,.65), 0 0 0 3px rgba(34,197,94,.2);
  animation: mp-pulse 2s ease-in-out infinite; z-index: 3;
}
@keyframes mp-pulse {
  0%,100% { box-shadow: 0 2px 8px rgba(34,197,94,.65), 0 0 0 3px rgba(34,197,94,.2); }
  50%     { box-shadow: 0 2px 12px rgba(34,197,94,.85), 0 0 0 6px rgba(34,197,94,.1); }
}
/* 展开态宽度 */
.mp-expanded { width: 320px; display: block; }

/* ── 自动播放被拦截：提示气泡 + 呼吸引导 ───────────────────── */
.mp-hint {
  display: none;
  position: absolute; right: 0; bottom: calc(100% + 10px);
  white-space: nowrap; padding: 7px 12px; border-radius: 12px;
  font-size: 12px; font-weight: 600; color: #fff;
  background: linear-gradient(135deg, #1e293b, #334155);
  box-shadow: 0 6px 20px rgba(0,0,0,.28);
  animation: mp-hint-in .35s cubic-bezier(.34,1.4,.64,1);
  pointer-events: none;
}
.mp-hint::after {
  content: ''; position: absolute; top: 100%; right: 26px;
  border: 5px solid transparent; border-top-color: #334155;
}
.mp--blocked .mp-hint { display: block; }
/* 顶栏内挂载时气泡朝下，否则会被 header 裁掉 */
#musicMount .mp-hint { top: calc(100% + 10px); bottom: auto; }
#musicMount .mp-hint::after {
  top: auto; bottom: 100%;
  border-top-color: transparent; border-bottom-color: #334155;
}
@keyframes mp-hint-in {
  from { opacity: 0; transform: translateY(6px) scale(.94); }
}
/* 被拦截时主按钮 / CD 持续呼吸，避免"无感知" */
.mp--blocked .mp-btn--main,
.mp--blocked .mp-cd__outer { animation: mp-breathe 1.8s ease-in-out infinite; }
@keyframes mp-breathe {
  0%,100% { box-shadow: 0 0 0 0 rgba(74,144,217,.5); }
  50%     { box-shadow: 0 0 0 9px rgba(74,144,217,0); }
}
.mp-bar {
  display: flex; align-items: center; gap: 10px;
  background: rgba(255,255,255,0.82);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255,255,255,0.9);
  border-radius: 18px;
  padding: 10px 14px;
  box-shadow: 0 8px 32px rgba(0,0,0,.12), 0 2px 8px rgba(0,0,0,.06);
}
.mp-disc {
  width: 42px; height: 42px; flex-shrink: 0; border-radius: 50%;
  background: linear-gradient(135deg, #1e293b 0%, #334155 100%);
  border: 2px solid rgba(255,255,255,.5);
  display: flex; align-items: center; justify-content: center;
  overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.2);
  cursor: pointer;
}
.mp-disc--spin { animation: mp-spin 6s linear infinite; }
@keyframes mp-spin { to { transform: rotate(360deg); } }
.mp-disc-inner { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; position: relative; }
#mpCover { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; position: absolute; }
.mp-note { font-size: 22px; font-weight: 700; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.2); }
.mp-info { flex: 1; min-width: 0; }
.mp-title-wrap { overflow: hidden; }
.mp-title { font-size: 13px; font-weight: 600; color: #1e293b; white-space: nowrap; display: inline-block; }
.mp-artist { font-size: 11px; color: #64748b; white-space: nowrap; }
.mp-progress-wrap { position: absolute; bottom: 0; left: 18px; right: 18px; }
.mp-bar { position: relative; padding-bottom: 14px; }
.mp-progress {
  position: absolute; bottom: 6px; left: 14px; right: 14px;
  height: 3px; background: rgba(0,0,0,.08); border-radius: 2px; cursor: pointer;
}
.mp-progress-fill { height: 100%; background: var(--primary, #2563eb); border-radius: 2px; transition: width .2s; }
/* 时间行：默认不显示 —— 顶栏胶囊和手机抽屉里没地方放；侧栏卡片那套样式会打开它 */
.mp-times { display: none; }
.mp-controls { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.mp-btn {
  width: 30px; height: 30px; border-radius: 50%; border: none; cursor: pointer;
  background: transparent; color: #475569; font-size: 14px;
  display: flex; align-items: center; justify-content: center;
  transition: background .2s, color .2s, transform .18s cubic-bezier(.34,1.4,.64,1);
}
.mp-btn:hover { background: rgba(0,0,0,.06); color: #1e293b; transform: scale(1.1); }
.mp-btn--main {
  width: 36px; height: 36px;
  background: linear-gradient(135deg, var(--primary, #4A90D9), #6BB0E6); color: #fff;
  box-shadow: 0 3px 10px rgba(74,144,217,.35);
  font-size: 13px;
  transition: transform .18s cubic-bezier(.34,1.4,.64,1), box-shadow .2s;
}
.mp-btn--main:hover { transform: scale(1.12); box-shadow: 0 4px 14px rgba(74,144,217,.45); }
.mp-btn--active { color: var(--primary, #2563eb) !important; }
.mp-list {
  background: rgba(255,255,255,0.92);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255,255,255,.9);
  border-radius: 14px; margin-top: 8px;
  box-shadow: 0 8px 32px rgba(0,0,0,.12);
  max-height: 220px; overflow-y: auto;
  padding: 6px 0;
}
.mp-list::-webkit-scrollbar { width: 4px; }
.mp-list::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
.mp-list-item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 16px; cursor: pointer; transition: background .12s;
}
.mp-list-item:hover { background: rgba(0,0,0,.04); }
.mp-list-item--active { color: var(--primary, #2563eb) !important; background: rgba(37,99,235,.05) !important; }
.mp-list-item--active .mp-list-title { color: var(--primary, #2563eb); font-weight: 600; }
.mp-list-num { font-size: 11px; color: #94a3b8; width: 18px; text-align: center; flex-shrink:0; }
.mp-list-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mp-list-title { font-size: 13px; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mp-list-artist { font-size: 11px; color: #94a3b8; white-space: nowrap; }
/* 播放中跳动柱子 */
.mp-bars { display: inline-flex; align-items: flex-end; gap: 2px; height: 14px; }
.mp-bars span { display: block; width: 3px; border-radius: 2px; background: var(--primary,#2563eb); animation: mp-bar .6s ease-in-out infinite alternate; }
.mp-bars span:nth-child(1){ height:6px; animation-delay:0s; }
.mp-bars span:nth-child(2){ height:12px; animation-delay:.2s; }
.mp-bars span:nth-child(3){ height:9px; animation-delay:.4s; }
@keyframes mp-bar { from{transform:scaleY(.3)} to{transform:scaleY(1)} }

/* ── 手机端：嵌在汉堡抽屉里 ─────────────────────────────────── */
#mobileMusicMount { position: relative; }
#mobileMusicMount #music-player {
  position: static; right: auto; bottom: auto; z-index: auto; width: 100%;
}
#mobileMusicMount .mp-cd { display: none !important; }
#mobileMusicMount .mp-expanded { width: 100%; }
#mobileMusicMount .mp-bar {
  display: grid; grid-template-columns: 48px minmax(0, 1fr) 44px;
  grid-template-areas: 'cover info list' 'progress progress progress' 'controls controls controls';
  align-items: center; column-gap: 12px; row-gap: 0;
  background: var(--surface); border: 1px solid var(--border-light);
  border-radius: 18px; box-shadow: 0 5px 18px rgba(16, 24, 40, .055);
  padding: 14px 15px 12px;
}
#mobileMusicMount .mp-disc {
  grid-area: cover; width: 48px; height: 48px; border-radius: 12px;
  border: 0; box-shadow: none; background: var(--surface-3);
}
#mobileMusicMount .mp-disc--spin { animation: none; }
#mobileMusicMount #mpCover { width: 48px; height: 48px; border-radius: 12px; }
#mobileMusicMount .mp-note { display: flex; color: var(--primary); text-shadow: none; }
#mobileMusicMount .mp-info { grid-area: info; display: flex; flex-direction: column; gap: 3px; }
#mobileMusicMount .mp-title-wrap { text-overflow: ellipsis; white-space: nowrap; }
#mobileMusicMount .mp-title { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 14px; color: var(--text); }
#mobileMusicMount .mp-artist { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 11px; color: var(--text-muted); }
#mobileMusicMount .mp-progress-wrap {
  grid-area: progress; position: static; display: flex; flex-direction: column;
  margin-top: 16px; gap: 7px; min-width: 0;
}
#mobileMusicMount .mp-progress {
  position: relative; inset: auto; width: 100%; height: 4px;
  border-radius: 999px; background: var(--surface-3);
  outline-offset: 5px; touch-action: none;
}
#mobileMusicMount .mp-progress::after { content: ''; position: absolute; inset: -9px 0; }
#mobileMusicMount .mp-progress-fill { border-radius: 999px; }
#mobileMusicMount .mp-progress:focus-visible { outline: 2px solid var(--primary); }
#mobileMusicMount .mp-times {
  display: flex; justify-content: space-between; font-size: 10px;
  font-variant-numeric: tabular-nums; color: var(--text-muted);
}
#mobileMusicMount .mp-controls {
  grid-area: controls; width: 100%; justify-content: center;
  gap: 22px; margin-top: 3px;
}
#mobileMusicMount .mp-btn {
  flex: 0 0 44px; width: 44px; height: 44px; color: var(--text-muted);
}
#mobileMusicMount .mp-btn--main {
  width: 44px; height: 44px; background: var(--primary); color: #fff;
  box-shadow: none;
}
#mobileMusicMount .mp-btn--main:hover { color: #fff; background: var(--primary-hover, var(--primary)); }
#mobileMusicMount .mp-btn--list {
  position: absolute; top: 16px; right: 13px; width: 40px; height: 40px;
  color: var(--text-muted); background: var(--surface-2);
}
#mobileMusicMount .mp-btn--list.mp-btn--active { color: var(--primary) !important; background: var(--surface-3); }
/* 歌单在抽屉里直接顺排展开，跟着抽屉一起滚 */
#mobileMusicMount .mp-list {
  position: static; width: 100%; margin-top: 8px; max-height: 38vh;
  background: var(--surface); border: 1px solid var(--border-light);
  border-radius: 16px; box-shadow: none;
}
#mobileMusicMount .mp-list-title  { color: var(--text); }
#mobileMusicMount .mp-list-artist { color: var(--text-subtle); }
#mobileMusicMount .mp-hint { top: calc(100% + 10px); bottom: auto; right: 0; }
#mobileMusicMount .mp-hint::after {
  top: auto; bottom: 100%;
  border-top-color: transparent; border-bottom-color: #334155;
}

/* 抽屉关着时也要有感知：汉堡按钮上挂一个播放指示点 */
.header__hamburger { position: relative; }
.header__hamburger.mp-playing::after {
  content: ''; position: absolute; top: 2px; right: 2px;
  width: 8px; height: 8px; border-radius: 50%;
  background: radial-gradient(circle at 38% 35%, #86efac, #22c55e 55%, #15803d);
  box-shadow: 0 0 0 2px var(--surface, #fff), 0 0 8px rgba(34,197,94,.7);
  animation: mp-pulse-dot 1.8s ease-in-out infinite;
}
@keyframes mp-pulse-dot {
  0%,100% { transform: scale(1);   opacity: 1; }
  50%     { transform: scale(1.25); opacity: .75; }
}
/* 自动播放被拦截：琥珀色，提示"这儿有东西可以点" */
.header__hamburger.mp-blocked:not(.mp-playing)::after {
  content: ''; position: absolute; top: 2px; right: 2px;
  width: 8px; height: 8px; border-radius: 50%;
  background: radial-gradient(circle at 38% 35%, #fde68a, #f59e0b 55%, #b45309);
  box-shadow: 0 0 0 2px var(--surface, #fff), 0 0 8px rgba(245,158,11,.7);
  animation: mp-pulse-dot 1.8s ease-in-out infinite;
}
  `
  document.head.appendChild(style)

  // ── 初始化 ────────────────────────────────────────────────────
  // DOMContentLoaded 可能已触发（歌单是异步请求），需兼容两种情况
  function doInit() {
    injectPlayer()
    loadTrack(0)
    // 后台开了自动播放、且用户上次没手动暂停过，才自作主张接管
    if (AUTOPLAY && !userPaused && !blogMusicMount?.hidden) play()
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', doInit)
  } else {
    doInit()
  }
}
