<template>
  <view class="page">

    <!-- ── 顶栏（固定，内容用原生页面滚动，避免 scroll-view 里原生输入框点不动）── -->
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="goBack">
          <text class="nav-btn__icon">‹</text>
        </view>

        <view class="topbar__center">
          <text class="topbar__title">{{ about ? '关于我' : isNew ? '写文章' : '编辑文章' }}</text>
          <text class="topbar__sub">{{ statusText }}</text>
        </view>

        <button
          class="save-btn editor-button"
          role="button"
          :tabindex="publishDisabled ? -1 : 0"
          :aria-disabled="publishDisabled ? 'true' : 'false'"
          :disabled="publishDisabled"
          :class="{ 'save-btn--busy': saving }"
          hover-class="save-btn--press"
          :hover-stay-time="60"
          @click="save(true)"
          @keydown.enter.prevent="save(true)"
          @keydown.space.prevent="save(true)">
          <text class="save-btn__text">{{ saving ? '发布中' : '发布' }}</text>
        </button>
      </view>

      <!-- 编辑 / 预览 -->
      <view class="segment">
        <button class="segment__item editor-button" role="button" tabindex="0" :class="{ 'segment__item--on': !preview }"
          :aria-pressed="!preview" @click="preview = false" @keydown.enter.prevent="preview = false" @keydown.space.prevent="preview = false">
          <text class="segment__text" :class="{ 'segment__text--on': !preview }">编辑</text>
        </button>
        <button class="segment__item editor-button" role="button" tabindex="0" :class="{ 'segment__item--on': preview }"
          :aria-pressed="preview" @click="preview = true" @keydown.enter.prevent="preview = true" @keydown.space.prevent="preview = true">
          <text class="segment__text" :class="{ 'segment__text--on': preview }">预览</text>
        </button>
      </view>
    </view>

    <!-- ── 加载中 ───────────────────────────────────────── -->
    <view v-if="loading" class="state" :style="{ paddingTop: topbarH + 'px' }">
      <view class="state__spinner"></view>
      <text class="state__text">加载中…</text>
    </view>

    <!-- ── 编辑态 ───────────────────────────────────────── -->
    <view v-else-if="!preview" class="body" :style="{ paddingTop: topbarH + 'px' }">

      <view v-if="aboutConflict" class="about-conflict">
        <text class="about-conflict__message" role="status">{{ aboutConflict }}</text>
        <button v-if="!latestAbout" class="about-conflict__button editor-button" role="button"
          :tabindex="loadingLatest ? -1 : 0" :aria-disabled="loadingLatest ? 'true' : 'false'" :disabled="loadingLatest"
          @click="loadLatestAbout" @keydown.enter.prevent="loadLatestAbout" @keydown.space.prevent="loadLatestAbout">
          {{ loadingLatest ? '读取中…' : '查看最新版本' }}
        </button>
        <view v-else>
          <text class="about-conflict__title">{{ latestAbout.title }}</text>
          <text class="about-conflict__body" tabindex="0" aria-label="最新正文">{{ latestAbout.body || '暂无正文' }}</text>
          <button class="about-conflict__button editor-button" role="button" tabindex="0"
            @click="continueAboutEditing" @keydown.enter.prevent="continueAboutEditing" @keydown.space.prevent="continueAboutEditing">
            保留草稿并继续编辑
          </button>
        </view>
      </view>

      <!-- 写作纸：标题 + 分隔 + 工具条 + 正文，一整块像一张文稿 -->
      <view class="paper">
        <view class="paper__inner">

          <input
            class="title-input"
            v-model="title"
            placeholder="无标题"
            placeholder-class="ph-title"
            :maxlength="about ? 128 : 200"
            :cursor-spacing="24"
            :adjust-position="true"
            @input="onInput" />

          <view class="paper__divider"></view>

          <!-- 工具条 -->
          <view class="toolbar">
            <view v-for="t in tools" :key="t.label"
              class="tool" hover-class="tool--press" :hover-stay-time="60"
              @click="applyTool(t)">
              <text class="tool__text">{{ t.label }}</text>
            </view>
            <view class="tool tool--img" hover-class="tool--press" :hover-stay-time="60" @click="pickImage">
              <text class="tool__text tool__text--img">{{ uploading ? '上传中' : '＋图片' }}</text>
            </view>
          </view>

          <!-- 正文 -->
          <textarea
            class="body-input"
            v-model="content"
            placeholder="开始写点什么吧，支持 Markdown 语法…"
            placeholder-class="ph"
            :maxlength="-1"
            :auto-height="false"
            :show-confirm-bar="false"
            :adjust-position="true"
            :cursor-spacing="24"
            @blur="rememberCursor"
            @input="onInput" />

          <view class="paper__meta">
            <text class="meta__item">{{ count }} 字</text>
            <view class="meta__dot"></view>
            <text class="meta__item">约 {{ readMins }} 分钟读完</text>
          </view>

        </view>
      </view>

      <!-- 发布设置（可折叠） -->
      <view v-if="!about" class="settings">
        <view class="settings__head" hover-class="settings__head--press" :hover-stay-time="60"
          @click="settingsOpen = !settingsOpen">
          <text class="settings__title">发布设置</text>
          <text class="settings__summary">{{ settingsSummary }}</text>
          <text class="settings__chev" :class="{ 'settings__chev--open': settingsOpen }">›</text>
        </view>

        <view v-show="settingsOpen" class="settings__body">

          <!-- 标签 -->
          <text class="sub-label sub-label--first">标签</text>
          <!-- 已选标签：点 × 移除 -->
          <view v-if="labels.length" class="tags">
            <view v-for="(name, i) in labels" :key="'t-' + name" class="tag-token">
              <text class="tag-token__text">{{ name }}</text>
              <text class="tag-token__x" @click="removeLabel(i)">×</text>
            </view>
          </view>
          <!-- 自定义输入：敲回车 / 逗号提交，绝不回写这个框，输入永远流畅 -->
          <view class="field">
            <input
              class="field-input"
              v-model="labelDraft"
              placeholder="输入标签，回车添加"
              placeholder-class="ph"
              confirm-type="done"
              :adjust-position="true"
              :cursor-spacing="24"
              :cursor-color="$ink"
              @confirm="commitDraft"
              @blur="commitDraft"
              @input="onDraftInput" />
          </view>
          <!-- 显示在菜单 -->
          <text class="sub-label">显示在菜单</text>
          <view v-if="allMenus.length" class="chips">
            <view v-for="m in allMenus" :key="m.id"
              class="chip" :class="{ 'chip--on': hasMenu(m.id) }"
              hover-class="chip--press" :hover-stay-time="60"
              @click="toggleMenu(m.id)">
              <text class="chip__text" :class="{ 'chip__text--on': hasMenu(m.id) }">
                {{ m.title }}
              </text>
            </view>
          </view>
          <text v-else class="sub-hint">栏目暂不可用，已有栏目归属会保留。</text>

          <!-- 置顶（仅站长） -->
          <view v-if="owner" class="pin-row">
            <view class="pin-row__main">
              <text class="pin-row__title">置顶文章</text>
              <text class="pin-row__sub">置顶的文章排在博客最前面</text>
            </view>
            <switch :checked="pinned" :color="$ink" style="transform: scale(.9)"
              @change="onPinChange" />
          </view>

          <!-- 图片同步到相册 -->
          <view class="pin-row">
            <view class="pin-row__main">
              <text class="pin-row__title">图片同步到相册</text>
              <text class="pin-row__sub">关闭后，这篇文章的图片不再出现在相册里</text>
            </view>
            <switch :checked="syncPhotos" :color="$ink" style="transform: scale(.9)"
              @change="onSyncPhotosChange($event.detail.value)" />
          </view>

        </view>
      </view>

      <!-- 底部动作 -->
      <view class="actions">
        <button class="btn-draft editor-button" role="button" :tabindex="saving ? -1 : 0"
          :aria-disabled="saving ? 'true' : 'false'" :disabled="saving" hover-class="btn-draft--press" :hover-stay-time="60"
          @click="save(false)" @keydown.enter.prevent="save(false)" @keydown.space.prevent="save(false)">
          <text class="btn-draft__text">{{ saving ? '保存中…' : about ? '存为本地草稿' : '存为草稿' }}</text>
        </button>
        <view v-if="!isNew" class="btn-del" hover-class="btn-del--press" :hover-stay-time="60" @click="confirmDelete">
          <text class="btn-del__text">删除这篇文章</text>
        </view>
      </view>

      <view style="height: 80rpx"></view>
    </view>

    <!-- ── 预览态 ───────────────────────────────────────── -->
    <view v-else class="body" :style="{ paddingTop: topbarH + 'px' }">
      <view class="preview">
        <view class="preview__inner">
          <text class="preview__title">{{ title || '（未填标题）' }}</text>
          <view class="preview__meta">
            <text class="preview__meta-text">{{ count }} 字</text>
            <view class="meta__dot"></view>
            <text class="preview__meta-text">约 {{ readMins }} 分钟读完</text>
          </view>
          <view v-if="labels.length" class="preview__tags">
            <text v-for="name in labels" :key="name" class="preview__tag"># {{ name }}</text>
          </view>
          <view class="preview__divider"></view>
          <rich-text v-if="content" :nodes="html"></rich-text>
          <text v-else class="preview__empty">正文还是空的</text>
        </view>
      </view>
      <view style="height: 80rpx"></view>
    </view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getLogin, getServer } from '../../utils/auth.js'
import { blogColumns } from '../../utils/blog.js'
import { renderMarkdown } from '../../utils/markdown.js'
import { charCount } from '../../utils/format.js'

export default {
  data() {
    return {
      owner:     false,    // 站长走 /api/admin，注册用户走 /api/me（onLoad 里定）
      number:    null,     // null = 新建
      title:     '',
      content:   '',
      labels:    [],      // 已选标签（数组，不再是逗号串）
      labelDraft:'',      // 正在输入、还没提交的自定义标签
      pinned:    false,
      state:     'open',
      about:     false,
      aboutReady: false,
      aboutRevision: null,
      aboutConflict: '',
      latestAbout: null,
      loadingLatest: false,
      allMenus:  [],
      menuIds:   [],     // 显式挂上的菜单 id

      preview:      false,
      settingsOpen: true,   // 发布设置默认展开，可折叠让写作区更专注
      loading:      false,
      saving:       false,
      uploading:    false,
      syncPhotos:   false,    // 文章图片是否出现在门户相册（默认关：配图不进相册，避免和正经相册混）
      addToAlbum:   false,    // 上传图片同时写入相册表（跟着 syncPhotos 走）
      dirty:        false,
      statusBarHeight: 20,
      topbarH:   200,    // 固定顶栏高度，onReady 实测后回填。默认给足高度，
                        //   避免第一屏测量前标题被顶栏压住

      tools: [
        { label: 'B',   wrap: '**' },
        { label: 'I',   wrap: '*'  },
        { label: 'S',   wrap: '~~' },
        { label: 'H1',  prefix: '# '  },
        { label: 'H2',  prefix: '## ' },
        { label: 'H3',  prefix: '### ' },
        { label: '“',   prefix: '> '  },
        { label: '•',   prefix: '- '  },
        { label: '1.',  prefix: '1. ' },
        { label: '☐',   prefix: '- [ ] ' },
        { label: '</>', wrap: '`'  },
        { label: '{ }', tpl: '\n```\n代码\n```\n' },
        { label: '▦',   tpl: '\n| 表头 1 | 表头 2 |\n| --- | --- |\n| 单元格 | 单元格 |\n' },
        { label: '—',   tpl: '\n---\n' },
        { label: '🔗',  link: true },
      ],
    }
  },
  computed: {
    isNew() { return this.number == null },
    publishDisabled() { return this.saving || this.loading || (this.about && (!this.aboutReady || !!this.aboutConflict)) },
    aboutDraftKey() { return 'zblog_about_draft:' + getServer() + ':' + getLogin() },
    count() { return charCount(this.content) },
    html()  { return renderMarkdown(this.content, getServer()) },
    /** 中文阅读约 400 字/分钟，至少 1 分钟 */
    readMins() { return Math.max(1, Math.ceil(this.count / 400)) },
    statusText() {
      if (this.loading) return '加载中'
      if (this.about) return this.aboutReady ? '博客页面' : '加载失败'
      if (this.isNew) return '新文章 · 草稿未存'
      return `#${this.number} · ${this.state === 'open' ? '已发布' : '草稿'}`
    },
    /** 发布设置折叠时那行摘要 */
    settingsSummary() {
      const parts = []
      const l = this.labels.length
      if (l) parts.push(l + ' 标签')
      if (this.menuIds.length) parts.push(this.menuIds.length + ' 菜单')
      if (this.pinned) parts.push('置顶')
      return parts.length ? parts.join(' · ') : '标签 · 菜单 · 置顶'
    },
  },
  async onLoad(options) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.about = Boolean(options && options.about === '1')
    if (this.about) {
      await this.loadAbout()
      return
    }

    // 先判定角色：站长用后台接口，注册用户用「自己空间」接口
    try {
      const who = await api.whoami()
      this.owner = !!(who && who.user && who.user.owner)
    } catch (e) {
      this.owner = false
    }

    if (options && options.number) {
      this.number = Number(options.number)
      this.loadPost()
    }
    this.loadMenus()
  },
  onReady() {
    this.measureTopbar()
  },
  // 物理返回键 / 侧滑返回也要提醒未保存
  onBackPress(e) {
    if (this.dirty && e.from === 'backbutton') {
      this.confirmLeave()
      return true    // 拦下这次返回，等用户在弹窗里选
    }
    return false
  },
  methods: {
    /**
     * 量一下固定顶栏的真实高度，正文顶部留出同样的空当，别被压住。
     * 多加 12px 缓冲：某些机型（华为 EMUI、小米 MIUI）在测量时高度会
     * 少 1~2px，正文以 rpx 换算后累计误差会让标题被切掉一小截。
     */
    measureTopbar() {
      uni.createSelectorQuery().in(this).select('.topbar').boundingClientRect((r) => {
        if (r && r.height) this.topbarH = Math.ceil(r.height) + 12
      }).exec()
    },

    async loadPost() {
      this.loading = true
      try {
        const p = this.owner ? await api.getPost(this.number) : await api.getMyPost(this.number)
        this.title     = p.title
        this.content   = p.body || ''
        this.labels    = (p.labels || []).slice()
        this.menuIds   = (p.menus || []).slice()
        this.pinned    = !!p.pinned
        this.syncPhotos = p.syncPhotos !== false
        this.addToAlbum = p.syncPhotos !== false
        this.state     = p.state
        this.dirty     = false
      } catch (e) {
        if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      } finally {
        this.loading = false
        this.$nextTick(() => this.measureTopbar())
      }
    },

    async loadAbout() {
      this.loading = true
      try {
        const page = await api.getAboutPage()
        this.owner = true
        this.aboutRevision = page.updatedAt
        this.title = page.title
        this.content = page.body
        this.aboutReady = true
        const draft = uni.getStorageSync(this.aboutDraftKey)
        if (draft && (draft.title !== this.title || draft.body !== this.content)) {
          this.title = draft.title
          this.content = draft.body
          this.dirty = true
          if (draft.updatedAt !== this.aboutRevision) {
            this.aboutRevision = draft.updatedAt
            this.showAboutConflict(page)
          }
        }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
      } finally {
        this.loading = false
        this.$nextTick(() => this.measureTopbar())
      }
    },

    async loadMenus() {
      try {
        this.allMenus = blogColumns(await api.siteMenus()).filter(column => column.id != null)
      } catch (e) {
        this.allMenus = []    // 同上，拉不到就不显示这一栏
      }
    },

    onInput() { this.dirty = true },
    onPinChange(e) { this.pinned = e.detail.value; this.dirty = true },
    onSyncPhotosChange(v) {
      this.syncPhotos = v
      this.addToAlbum = v   // 上传时跟着走
      this.dirty = true
    },

    rememberCursor(e) {
      // textarea 失焦时记下光标，插入图片/标记时才知道插哪
      if (e && e.detail && typeof e.detail.cursor === 'number') {
        this.cursor = e.detail.cursor
      }
    },

    /** 工具条：包裹选中处或在行首加前缀。App 端拿不到实时选区，就按光标位置插 */
    applyTool(tool) {
      const pos = typeof this.cursor === 'number' ? this.cursor : this.content.length
      const before = this.content.slice(0, pos)
      const after  = this.content.slice(pos)

      if (tool.link) {
        // 用系统对话框问一次 URL —— App 端没有 window.prompt
        uni.showModal({
          title: '插入链接', editable: true, placeholderText: 'https://…',
          success: (r1) => {
            if (!r1.confirm) return
            const url = (r1.content || '').trim()
            if (!url) return
            uni.showModal({
              title: '显示文字', editable: true, placeholderText: url,
              success: (r2) => {
                if (!r2.confirm) return
                const text = (r2.content || '').trim() || url
                const md = `[${text}](${url})`
                this.content = before + md + after
                this.cursor = pos + md.length
                this.dirty = true
              }
            })
          }
        })
        return
      }

      if (tool.tpl) {
        this.content = before + tool.tpl + after
        this.cursor = pos + tool.tpl.length
      } else if (tool.wrap) {
        this.content = before + tool.wrap + tool.wrap + after
        this.cursor = pos + tool.wrap.length
      } else {
        // 前缀作用于当前行的行首
        const lineStart = before.lastIndexOf('\n') + 1
        this.content = this.content.slice(0, lineStart) + tool.prefix + this.content.slice(lineStart)
        this.cursor = pos + tool.prefix.length
      }
      this.dirty = true
    },

    async pickImage() {
      if (this.uploading) return

      uni.chooseImage({
        count: 1,
        // 只让系统给「已压缩」的版本：手机相机原图往往 10~20MB，
        // 老网络传半天最后超时；后端还会再压一遍，纠结原图没意义。
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: async ({ tempFilePaths }) => {
          const path = tempFilePaths && tempFilePaths[0]
          if (!path) return

          this.uploading = true
          uni.showLoading({ title: '上传中…', mask: true })
          try {
            const res = this.owner
              ? await api.uploadImage(path, { addToAlbum: this.addToAlbum })
              : await api.uploadImageMe(path, { addToAlbum: this.addToAlbum })
            const markdown = res.markdown || `![](${res.url})`
            const pos = typeof this.cursor === 'number' ? this.cursor : this.content.length
            this.content = this.content.slice(0, pos) + markdown + this.content.slice(pos)
            this.cursor = pos + markdown.length
            this.dirty = true
            uni.showToast({ title: '图片已插入', icon: 'none' })
          } catch (e) {
            if (e.message !== '登录已失效') {
              uni.showToast({ title: e.message, icon: 'none', duration: 3000 })
            }
          } finally {
            uni.hideLoading()
            this.uploading = false
          }
        },
        fail: (err) => {
          // 用户取消不算错，别弹提示；权限被拒才提示
          const msg = (err && err.errMsg) || ''
          if (msg.indexOf('cancel') >= 0) return
          uni.showToast({ title: '无法打开相册：' + msg, icon: 'none', duration: 3000 })
        },
      })
    },

    // ── 标签（数组 + 独立输入框，彻底避开「回写 input 导致打不了字」）──

    onDraftInput() {
      this.dirty = true
      // 用户直接打了逗号（中英文都算）就当作一次提交，体验更顺
      if (/[,，]/.test(this.labelDraft)) this.commitDraft()
    },

    /** 把输入框里的内容切成一到多个标签收进数组，然后清空输入框 */
    commitDraft() {
      const raw = this.labelDraft
      if (!raw) return
      raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean).forEach((name) => {
        if (this.labels.indexOf(name) < 0) this.labels.push(name)
      })
      this.labelDraft = ''   // 只清空、不回写内容，Android WebView 也稳
      this.dirty = true
    },

    removeLabel(i) {
      this.labels.splice(i, 1)
      this.dirty = true
    },

    // ── 菜单归属 ──────────────────────────────────────────

    hasMenu(id) {
      return this.menuIds.indexOf(id) >= 0
    },

    toggleMenu(id) {
      const at = this.menuIds.indexOf(id)
      if (at >= 0) this.menuIds.splice(at, 1)
      else this.menuIds.push(id)
      this.dirty = true
    },

    // ── 保存 ──────────────────────────────────────────────

    async save(publish) {
      if (this.saving || this.loading || (this.about && !this.aboutReady)) return

      const title = this.title.trim()
      if (!title) {
        uni.showToast({ title: '标题不能为空', icon: 'none' })
        return
      }
      if (this.about) {
        await this.saveAbout(publish, title)
        return
      }

      // 把输入框里还没敲回车的标签也收进去，别让用户白打
      this.commitDraft()

      this.saving = true
      try {
        const payload = {
          title,
          body: this.content,
          state: publish ? 'open' : 'closed',
          pinned: this.pinned,
          syncPhotos: this.syncPhotos,
          labels: this.labels,
          menus: this.menuIds,
        }

        const saved = this.isNew
          ? (this.owner ? await api.createPost(payload) : await api.createMyPost(payload))
          : (this.owner ? await api.updatePost(this.number, payload) : await api.updateMyPost(this.number, payload))

        this.number = saved.number
        this.state = saved.state
        this.dirty = false

        uni.showToast({ title: publish ? '已发布' : '已存为草稿', icon: 'none' })
        setTimeout(() => uni.navigateBack(), 600)
      } catch (e) {
        if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      } finally {
        this.saving = false
      }
    },

    async saveAbout(publish, title) {
      if (publish && this.aboutConflict) return
      const body = this.content
      const draft = { title, body, updatedAt: this.aboutRevision }
      this.saving = true
      try {
        if (publish) {
          const saved = await api.publishAboutPage(draft)
          this.aboutRevision = saved.updatedAt
          uni.removeStorageSync(this.aboutDraftKey)
        } else {
          uni.setStorageSync(this.aboutDraftKey, draft)
        }
        this.dirty = this.content !== body || this.title.trim() !== title
        const message = publish ? (body.trim() ? '已发布' : '已清空正文') : '已存为本地草稿'
        uni.showToast({ title: message, icon: 'none' })
        if (!this.dirty && !this.aboutConflict) setTimeout(() => { if (!this.dirty) uni.navigateBack() }, 600)
      } catch (e) {
        if (e.statusCode === 409) {
          this.showAboutConflict()
          this.dirty = true
          try {
            uni.setStorageSync(this.aboutDraftKey, { title: this.title, body: this.content, updatedAt: this.aboutRevision })
          } catch (err) {
            this.aboutConflict += '无法存入本地草稿，请先保存当前正文。'
          }
        } else if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      } finally {
        this.saving = false
      }
    },

    showAboutConflict(latest = null) {
      this.latestAbout = latest
      this.aboutConflict = '该页面已在另一处更新。请查看最新版，再决定是否继续发布当前草稿。'
      this.preview = false
    },

    async loadLatestAbout() {
      if (this.loadingLatest) return
      this.loadingLatest = true
      try {
        this.showAboutConflict(await api.getAboutPage())
      } catch (error) {
        this.aboutConflict = '无法读取最新版本，请重试。' + error.message
      } finally {
        this.loadingLatest = false
      }
    },

    continueAboutEditing() {
      if (!this.latestAbout) return
      const draft = { title: this.title, body: this.content, updatedAt: this.latestAbout.updatedAt }
      try {
        uni.setStorageSync(this.aboutDraftKey, draft)
      } catch (err) {
        uni.showToast({ title: '无法存入本地草稿，当前正文仍在编辑器中', icon: 'none' })
      }
      this.aboutRevision = draft.updatedAt
      this.aboutConflict = ''
      this.latestAbout = null
      this.dirty = true
    },

    confirmDelete() {
      uni.showModal({
        title: '删除文章',
        content: '确定删除？此操作不可撤销，评论也会一并删除。',
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            if (this.owner) await api.deletePost(this.number)
            else await api.deleteMyPost(this.number)
            this.dirty = false
            uni.showToast({ title: '已删除', icon: 'none' })
            setTimeout(() => uni.navigateBack(), 600)
          } catch (e) {
            if (e.message !== '登录已失效') {
              uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
            }
          }
        },
      })
    },

    // ── 返回 ──────────────────────────────────────────────

    goBack() {
      if (this.dirty) this.confirmLeave()
      else uni.navigateBack()
    },

    confirmLeave() {
      uni.showModal({
        title: '放弃修改？',
        content: '这篇文章还有没保存的改动，返回后会丢失。',
        confirmText: '放弃',
        confirmColor: this.$tone('danger'),
        cancelText: '继续编辑',
        success: ({ confirm }) => {
          if (confirm) {
            this.dirty = false
            uni.navigateBack()
          }
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
/* 这一页和列表、图片管理、标签页是同一套：白面、细描边、墨色字。
   写文章本来就该像一张纸，深色渐变顶栏、彩虹条、发光按钮那些装饰
   跟正文抢注意力，也和 App 其它页对不上，一并去掉。 */
.page {
  min-height: 100vh;
  background: $bg;
}

/* ── 顶栏 ─────────────────────────────────────────────── */
.topbar {
  position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: $surface;
  border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx;
}
.topbar__row {
  display: flex; flex-direction: row; align-items: center;
  padding: 12rpx 0 10rpx;
}
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.nav-btn--press { background: $surface-press; }
.nav-btn__icon { font-size: 46rpx; color: $ink; line-height: 1; margin-top: -4rpx; }

.topbar__center { flex: 1; display: flex; flex-direction: column; align-items: center; }
.topbar__title { font-size: 30rpx; font-weight: 600; color: $ink; }
.topbar__sub   { font-size: 21rpx; color: $text-faint; margin-top: 4rpx; }

.editor-button { margin: 0; font: inherit; line-height: 1.4; }
.editor-button::after { border: 0; }
.editor-button:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }
.editor-button[disabled] { opacity: .55; }

.save-btn {
  min-width: 112rpx; height: 62rpx; border-radius: $radius-pill;
  background: $primary;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; padding: 0 28rpx;
}
.save-btn--press { opacity: .8; }
.save-btn--busy  { opacity: .5; }
.save-btn__text { font-size: 26rpx; font-weight: 600; color: $on-primary; }

/* 编辑/预览切换：和列表页的状态筛选同形 —— 药丸 + 主色淡底 */
.segment {
  display: flex; flex-direction: row; gap: 16rpx;
  padding: 2rpx 2rpx 16rpx;
}
.segment__item {
  padding: 10rpx 34rpx; border-radius: $radius-pill;
  background: $surface-2;
  border: 1rpx solid transparent;
  display: flex; align-items: center; justify-content: center;
}
.segment__item--on {
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .3);
}
.segment__text { font-size: 25rpx; color: $text-dim; }
.segment__text--on { color: $primary; font-weight: 600; }

.about-conflict { margin-bottom: 18rpx; padding: 22rpx; border: 1rpx solid $border; border-radius: $radius-md; background: $surface; }
.about-conflict__message, .about-conflict__title, .about-conflict__body { display: block; color: $ink; font-size: 27rpx; }
.about-conflict__title { margin-top: 18rpx; font-weight: 600; }
.about-conflict__body { max-height: 300rpx; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.about-conflict__button { margin-top: 12rpx; background: $surface-2; color: $primary; font-size: 26rpx; }

/* ── 主体 ─────────────────────────────────────────────── */
.state { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 60vh; gap: 24rpx; }
.state__spinner {
  width: 56rpx; height: 56rpx; border-radius: 50%;
  border: 5rpx solid $border; border-top-color: $primary;
  animation: spin .8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.state__text { font-size: 26rpx; color: $text-faint; }

.body { padding: 20rpx; box-sizing: border-box; }

/* ── 写作纸 ─────────────────────────────────────────────── */
.paper {
  background: $surface;
  border: 1rpx solid $border;
  border-radius: $radius-md;
}
.paper__inner { padding: 28rpx 28rpx 22rpx; }

.title-input {
  width: 100%;
  padding: 6rpx 0 14rpx;
  font-size: 38rpx; font-weight: 600; color: $ink; line-height: 1.35;
  box-sizing: border-box;
}
.ph-title { color: $text-mute; font-weight: 600; }
.ph { color: $text-faint; }

.paper__divider {
  height: 1rpx; margin: 2rpx 0 16rpx;
  background: $hairline;
}

/* 工具条 */
.toolbar {
  display: flex; flex-direction: row; flex-wrap: wrap; align-items: center;
  gap: 10rpx; margin-bottom: 16rpx;
}
.tool {
  min-width: 62rpx; height: 58rpx; border-radius: $radius-sm;
  background: $surface-2;
  display: flex; align-items: center; justify-content: center;
  padding: 0 16rpx;
}
.tool--press { background: $border; }
.tool__text { font-size: 25rpx; font-weight: 600; color: $text-dim; }
/* 插图按钮只靠主色文字区分，不再是渐变发光块 */
.tool--img { margin-left: auto; }
.tool__text--img { color: $primary; }

.body-input {
  width: 100%;
  min-height: 600rpx;
  font-size: 30rpx; line-height: 1.8; color: $ink;
  box-sizing: border-box;
}

.paper__meta {
  display: flex; flex-direction: row; align-items: center; justify-content: flex-end;
  gap: 14rpx; margin-top: 16rpx; padding-top: 16rpx;
  border-top: 1rpx solid $hairline;
}
.meta__item { font-size: 21rpx; color: $text-faint; }
.meta__dot { width: 6rpx; height: 6rpx; border-radius: 50%; background: $border; }

/* ── 发布设置卡 ─────────────────────────────────────────── */
/* 不能给 .settings 加 overflow:hidden —— app-plus 里 input 是原生控件浮在 WebView 上，
   祖先剪切会让原生输入框的焦点/光标被裁掉，点了没反应。改成给 head/body 自己包圆角。*/
.settings {
  margin-top: 16rpx;
  background: $surface;
  border: 1rpx solid $border;
  border-radius: $radius-md;
}
.settings__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 28rpx; gap: 14rpx;
  border-radius: $radius-md;
}
.settings__head--press { background: $surface-press; border-radius: $radius-md $radius-md 0 0; }
.settings__title { font-size: 28rpx; font-weight: 600; color: $ink; flex-shrink: 0; }
.settings__summary {
  flex: 1; text-align: right; font-size: 22rpx; color: $text-faint;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.settings__chev {
  font-size: 38rpx; color: $text-mute; line-height: 1; flex-shrink: 0;
  transition: transform $dur-base $ease-out;
}
.settings__chev--open { transform: rotate(90deg); }

.settings__body { padding: 0 28rpx 26rpx; }

.sub-label {
  display: block; font-size: 24rpx; font-weight: 600; color: $text-dim;
  margin: 24rpx 2rpx 14rpx;
}
.sub-label--first { margin-top: 4rpx; }
.sub-hint {
  display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6;
  margin: 12rpx 2rpx 0;
}

.field {
  background: $surface-2; border-radius: $radius-sm; padding: 0 22rpx;
}
/* 原生 input 需要显式高度+行高，不然 Android 下光标位置抖动甚至看不见 */
.field-input {
  width: 100%; height: 76rpx; line-height: 76rpx;
  font-size: 27rpx; color: $ink;
  box-sizing: border-box;
}

/* 已选标签 token */
.tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-bottom: 16rpx; }
.tag-token {
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  padding: 10rpx 12rpx 10rpx 20rpx; border-radius: $radius-pill;
  background: $primary-tint;
}
.tag-token__text { font-size: 24rpx; color: $primary; }
.tag-token__x {
  width: 32rpx; height: 32rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 30rpx; color: $primary; line-height: 1; margin-top: -2rpx;
}

.chips { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-top: 14rpx; }
.chip {
  display: flex; flex-direction: row; align-items: center; gap: 8rpx;
  padding: 10rpx 24rpx; border-radius: $radius-pill;
  background: $surface-2; border: 1rpx solid transparent;
}
.chip--press { opacity: .7; }
.chip--on {
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .3);
}
.chip__text { font-size: 24rpx; color: $text-dim; }
.chip__text--on { color: $primary; font-weight: 600; }

.pin-row {
  display: flex; flex-direction: row; align-items: center;
  margin-top: 24rpx; padding-top: 24rpx; border-top: 1rpx solid $hairline;
}
.pin-row__main { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.pin-row__title { font-size: 27rpx; font-weight: 600; color: $ink; }
.pin-row__sub { font-size: 22rpx; color: $text-faint; }

/* ── 底部动作 ─────────────────────────────────────────── */
.actions { margin-top: 20rpx; display: flex; flex-direction: column; gap: 12rpx; }
.btn-draft {
  height: 88rpx; border-radius: $radius-md;
  background: $surface; border: 1rpx solid $border;
  display: flex; align-items: center; justify-content: center;
}
.btn-draft--press { background: $surface-press; }
.btn-draft__text { font-size: 28rpx; font-weight: 600; color: $ink; }

.btn-del {
  height: 84rpx; border-radius: $radius-md;
  display: flex; align-items: center; justify-content: center;
}
.btn-del--press { background: rgba(220, 38, 38, .06); }
.btn-del__text { font-size: 26rpx; color: $danger; }

/* ── 预览 ─────────────────────────────────────────────── */
.preview {
  background: $surface;
  border: 1rpx solid $border;
  border-radius: $radius-md;
}
.preview__inner { padding: 32rpx 28rpx; }
/* 标题不再用衬线体：正文是无衬线，标题换一套字只是装饰 */
.preview__title {
  display: block; font-size: 38rpx; font-weight: 600; color: $ink; line-height: 1.35;
}
.preview__meta { display: flex; flex-direction: row; align-items: center; gap: 14rpx; margin-top: 16rpx; }
.preview__meta-text { font-size: 22rpx; color: $text-faint; }
.preview__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-top: 16rpx; }
.preview__tag {
  font-size: 21rpx; color: $primary; background: $primary-tint;
  padding: 6rpx 18rpx; border-radius: $radius-pill;
}
.preview__divider { height: 1rpx; background: $hairline; margin: 24rpx 0; }
.preview__empty { font-size: 26rpx; color: $text-faint; }
</style>
