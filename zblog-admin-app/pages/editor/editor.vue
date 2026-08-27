<template>
  <view class="page">

    <!-- ── 顶栏 ─────────────────────────────────────────── -->
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="goBack">
          <text class="nav-btn__icon">‹</text>
        </view>

        <view class="topbar__center">
          <text class="topbar__title">{{ isNew ? '写文章' : '编辑文章' }}</text>
          <text class="topbar__sub">{{ statusText }}</text>
        </view>

        <view
          class="save-btn"
          :class="{ 'save-btn--busy': saving }"
          hover-class="save-btn--press"
          :hover-stay-time="60"
          @click="save(true)">
          <text class="save-btn__text">{{ saving ? '…' : '发布' }}</text>
        </view>
      </view>

      <!-- 编辑 / 预览 -->
      <view class="segment">
        <view class="segment__item" :class="{ 'segment__item--on': !preview }" @click="preview = false">
          <text class="segment__text" :class="{ 'segment__text--on': !preview }">编辑</text>
        </view>
        <view class="segment__item" :class="{ 'segment__item--on': preview }" @click="preview = true">
          <text class="segment__text" :class="{ 'segment__text--on': preview }">预览</text>
        </view>
      </view>
    </view>

    <!-- ── 加载中 ───────────────────────────────────────── -->
    <view v-if="loading" class="loading">
      <text class="loading__text">加载中…</text>
    </view>

    <!-- ── 编辑态 ───────────────────────────────────────── -->
    <scroll-view v-else-if="!preview" class="body" scroll-y>
      <view class="body__inner">

        <input
          class="title-input"
          v-model="title"
          placeholder="标题"
          placeholder-class="ph-title"
          maxlength="200" />

        <!-- 工具条 -->
        <view class="toolbar">
          <view v-for="t in tools" :key="t.label"
            class="tool" hover-class="tool--press" :hover-stay-time="60"
            @click="applyTool(t)">
            <text class="tool__text">{{ t.label }}</text>
          </view>
          <view class="tool tool--img" hover-class="tool--press" :hover-stay-time="60" @click="pickImage">
            <text class="tool__text tool__text--img">{{ uploading ? '上传中…' : '＋ 图片' }}</text>
          </view>
        </view>

        <textarea
          class="body-input"
          v-model="content"
          placeholder="正文，支持 Markdown…"
          placeholder-class="ph"
          :maxlength="-1"
          :auto-height="false"
          :show-confirm-bar="false"
          @blur="rememberCursor"
          @input="onInput" />

        <text class="counter">{{ count }} 字</text>

        <!-- 标签 -->
        <view class="section">
          <text class="section__label">标签</text>
          <input
            class="meta-input"
            v-model="labelText"
            placeholder="用逗号分隔，例如：article, 随笔"
            placeholder-class="ph" />
          <view v-if="allLabels.length" class="chips">
            <view v-for="name in allLabels" :key="name"
              class="chip" :class="{ 'chip--on': hasLabel(name) }"
              hover-class="chip--press" :hover-stay-time="60"
              @click="toggleLabel(name)">
              <text class="chip__text" :class="{ 'chip__text--on': hasLabel(name) }">{{ name }}</text>
            </view>
          </view>
        </view>

        <!-- 显示在菜单 -->
        <view class="section">
          <text class="section__label">显示在菜单</text>
          <view v-if="allMenus.length" class="chips">
            <view v-for="m in allMenus" :key="m.id"
              class="chip" :class="{ 'chip--on': hasMenu(m.id) }"
              hover-class="chip--press" :hover-stay-time="60"
              @click="toggleMenu(m.id)">
              <text class="chip__text" :class="{ 'chip__text--on': hasMenu(m.id) }">
                {{ m.icon ? m.icon + ' ' : '' }}{{ m.title }}
              </text>
            </view>
          </view>
          <text v-else class="section__hint">还没有菜单，可以在「设置 → 站点管理 → 导航菜单」里加。</text>
          <text v-if="allMenus.length" class="section__hint">
            不选也没关系：文章带着某个菜单绑定的标签时，本来就会出现在那个菜单下。
          </text>
        </view>

        <!-- 置顶（仅站长；置顶影响全站首页排序） -->
        <view v-if="owner" class="row">
          <view class="row__main">
            <text class="row__title">置顶</text>
            <text class="row__sub">置顶的文章排在博客最前面</text>
          </view>
          <switch :checked="pinned" color="#2563eb" @change="pinned = $event.detail.value" />
        </view>

        <!-- 存草稿 -->
        <view class="draft-btn" hover-class="draft-btn--press" :hover-stay-time="60" @click="save(false)">
          <text class="draft-btn__text">{{ saving ? '保存中…' : '存为草稿' }}</text>
        </view>

        <view v-if="!isNew" class="delete-btn" hover-class="delete-btn--press" :hover-stay-time="60" @click="confirmDelete">
          <text class="delete-btn__text">删除这篇文章</text>
        </view>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 预览态 ───────────────────────────────────────── -->
    <scroll-view v-else class="body" scroll-y>
      <view class="body__inner">
        <text class="preview-title">{{ title || '（未填标题）' }}</text>
        <view class="preview-divider"></view>
        <rich-text v-if="content" :nodes="html"></rich-text>
        <text v-else class="preview-empty">正文还是空的</text>
        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { renderMarkdown } from '../../utils/markdown.js'
import { charCount } from '../../utils/format.js'

export default {
  data() {
    return {
      owner:     false,    // 站长走 /api/admin，注册用户走 /api/me（onLoad 里定）
      number:    null,     // null = 新建
      title:     '',
      content:   '',
      labelText: '',
      pinned:    false,
      state:     'open',
      allLabels: [],
      allMenus:  [],
      menuIds:   [],     // 显式挂上的菜单 id

      preview:   false,
      loading:   false,
      saving:    false,
      uploading: false,
      dirty:     false,
      statusBarHeight: 20,

      tools: [
        { label: 'B',   wrap: '**' },
        { label: 'I',   wrap: '*'  },
        { label: '</>', wrap: '`'  },
        { label: 'H2',  prefix: '## ' },
        { label: '❝',   prefix: '> '  },
        { label: '≡',   prefix: '- '  },
      ],
    }
  },
  computed: {
    isNew() { return this.number == null },
    count() { return charCount(this.content) },
    html()  { return renderMarkdown(this.content, getServer()) },
    statusText() {
      if (this.loading) return '加载中'
      if (this.isNew) return '新文章'
      return `#${this.number} · ${this.state === 'open' ? '已发布' : '草稿'}`
    },
  },
  async onLoad(options) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20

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
    this.loadLabels()
    this.loadMenus()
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
    async loadPost() {
      this.loading = true
      try {
        const p = this.owner ? await api.getPost(this.number) : await api.getMyPost(this.number)
        this.title     = p.title
        this.content   = p.body || ''
        this.labelText = (p.labels || []).join(', ')
        this.menuIds   = (p.menus || []).slice()
        this.pinned    = !!p.pinned
        this.state     = p.state
        this.dirty     = false
      } catch (e) {
        if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      } finally {
        this.loading = false
      }
    },

    async loadLabels() {
      try {
        this.allLabels = this.owner ? await api.labels() : await api.publicLabelNames()
      } catch (e) {
        this.allLabels = []   // 拿不到就只用手输，不算错误
      }
    },

    async loadMenus() {
      try {
        this.allMenus = this.owner ? await api.listMenus() : await api.siteMenus()
      } catch (e) {
        this.allMenus = []    // 同上，拉不到就不显示这一栏
      }
    },

    onInput() { this.dirty = true },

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

      if (tool.wrap) {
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
        sizeType: ['compressed', 'original'],
        success: async ({ tempFilePaths }) => {
          const path = tempFilePaths && tempFilePaths[0]
          if (!path) return

          this.uploading = true
          try {
            const res = this.owner ? await api.uploadImage(path) : await api.uploadImageMe(path)
            const markdown = res.markdown || `![](${res.url})`
            const pos = typeof this.cursor === 'number' ? this.cursor : this.content.length
            this.content = this.content.slice(0, pos) + markdown + this.content.slice(pos)
            this.cursor = pos + markdown.length
            this.dirty = true
            uni.showToast({ title: '图片已插入', icon: 'none' })
          } catch (e) {
            if (e.message !== '登录已失效') {
              uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
            }
          } finally {
            this.uploading = false
          }
        },
      })
    },

    // ── 标签 ──────────────────────────────────────────────

    currentLabels() {
      return this.labelText.split(',').map((s) => s.trim()).filter(Boolean)
    },

    hasLabel(name) {
      return this.currentLabels().indexOf(name) >= 0
    },

    toggleLabel(name) {
      const list = this.currentLabels()
      const at = list.indexOf(name)
      if (at >= 0) list.splice(at, 1)
      else list.push(name)
      this.labelText = list.join(', ')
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
      if (this.saving) return

      const title = this.title.trim()
      if (!title) {
        uni.showToast({ title: '标题不能为空', icon: 'none' })
        return
      }

      this.saving = true
      try {
        const payload = {
          title,
          body: this.content,
          state: publish ? 'open' : 'closed',
          pinned: this.pinned,
          labels: this.currentLabels(),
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

    confirmDelete() {
      uni.showModal({
        title: '删除文章',
        content: '确定删除？此操作不可撤销，评论也会一并删除。',
        confirmText: '删除',
        confirmColor: '#dc2626',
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
        confirmColor: '#dc2626',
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
.page {
  height: 100vh;
  display: flex; flex-direction: column;
  background: #f4f6f9;
}

/* ── 顶栏 ─────────────────────────────────────────────── */
.topbar {
  background: #fff;
  border-bottom: 1rpx solid #e4e8ee;
  padding-left: 20rpx; padding-right: 24rpx;
  flex-shrink: 0;
}
.topbar__row {
  display: flex; flex-direction: row; align-items: center;
  padding: 12rpx 0;
}
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }

.topbar__center { flex: 1; display: flex; flex-direction: column; align-items: center; }
.topbar__title { font-size: 31rpx; font-weight: 600; color: #18212f; }
.topbar__sub   { font-size: 21rpx; color: #94a3b8; margin-top: 4rpx; }

.save-btn {
  min-width: 108rpx; height: 68rpx; border-radius: 34rpx;
  background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%);
  box-shadow: 0 4rpx 14rpx rgba(37, 99, 235, .3);
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; padding: 0 26rpx;
}
.save-btn--press { opacity: .85; }
.save-btn--busy  { opacity: .6; }
.save-btn__text { font-size: 27rpx; font-weight: 600; color: #fff; }

/* 编辑/预览切换 */
.segment {
  display: flex; flex-direction: row;
  background: #f1f4f8; border-radius: 16rpx;
  padding: 6rpx; margin: 6rpx 0 16rpx;
}
.segment__item {
  flex: 1; height: 62rpx; border-radius: 12rpx;
  display: flex; align-items: center; justify-content: center;
}
.segment__item--on {
  background: #fff;
  box-shadow: 0 2rpx 8rpx rgba(15, 23, 42, .08);
}
.segment__text { font-size: 27rpx; color: #64748b; }
.segment__text--on { color: #18212f; font-weight: 600; }

/* ── 主体 ─────────────────────────────────────────────── */
.loading { flex: 1; display: flex; align-items: center; justify-content: center; }
.loading__text { font-size: 27rpx; color: #94a3b8; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.title-input {
  width: 100%;
  background: #fff;
  border: 1rpx solid #e4e8ee;
  border-radius: 20rpx;
  padding: 26rpx 28rpx;
  font-size: 34rpx; font-weight: 600; color: #18212f;
  box-sizing: border-box;
}
.ph-title { color: #94a3b8; font-weight: 500; }
.ph { color: #94a3b8; }

/* 工具条 */
.toolbar {
  display: flex; flex-direction: row; flex-wrap: wrap;
  gap: 12rpx; margin: 18rpx 0 12rpx;
}
.tool {
  min-width: 72rpx; height: 64rpx; border-radius: 14rpx;
  background: #fff; border: 1rpx solid #e4e8ee;
  display: flex; align-items: center; justify-content: center;
  padding: 0 18rpx;
}
.tool--press { background: #eef2fb; }
.tool--img { margin-left: auto; border-color: rgba(37, 99, 235, .35); background: rgba(37, 99, 235, .06); }
.tool__text { font-size: 25rpx; font-weight: 600; color: #64748b; }
.tool__text--img { color: #2563eb; }

.body-input {
  width: 100%;
  min-height: 620rpx;
  background: #fff;
  border: 1rpx solid #e4e8ee;
  border-radius: 20rpx;
  padding: 26rpx 28rpx;
  font-size: 29rpx; line-height: 1.75; color: #18212f;
  box-sizing: border-box;
}
.counter {
  display: block; text-align: right;
  font-size: 22rpx; color: #94a3b8;
  margin: 12rpx 4rpx 0;
}

/* 标签 / 开关 */
.section { margin-top: 28rpx; }
.section__label {
  font-size: 25rpx; font-weight: 500; color: #64748b;
  display: block; margin-bottom: 14rpx;
}
.section__hint {
  display: block;
  font-size: 22rpx; color: #94a3b8; line-height: 1.6;
  margin-top: 12rpx;
}
.meta-input {
  width: 100%;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 16rpx;
  padding: 22rpx 24rpx; font-size: 27rpx; color: #18212f;
  box-sizing: border-box;
}
.chips { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-top: 16rpx; }
.chip {
  padding: 10rpx 24rpx; border-radius: 99rpx;
  background: #fff; border: 1rpx solid #e4e8ee;
}
.chip--press { opacity: .7; }
.chip--on { background: rgba(37, 99, 235, .1); border-color: rgba(37, 99, 235, .35); }
.chip__text { font-size: 24rpx; color: #64748b; }
.chip__text--on { color: #2563eb; font-weight: 600; }

.row {
  display: flex; flex-direction: row; align-items: center;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 20rpx;
  padding: 24rpx 28rpx; margin-top: 24rpx;
}
.row__main { flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.row__title { font-size: 28rpx; color: #18212f; font-weight: 500; }
.row__sub   { font-size: 22rpx; color: #94a3b8; }

/* 底部按钮 */
.draft-btn {
  height: 92rpx; border-radius: 20rpx;
  background: #fff; border: 1rpx solid #e4e8ee;
  display: flex; align-items: center; justify-content: center;
  margin-top: 28rpx;
}
.draft-btn--press { background: #f1f4f8; }
.draft-btn__text { font-size: 29rpx; font-weight: 500; color: #2563eb; }

.delete-btn {
  height: 88rpx; border-radius: 20rpx;
  display: flex; align-items: center; justify-content: center;
  margin-top: 16rpx;
}
.delete-btn--press { background: rgba(220, 38, 38, .06); }
.delete-btn__text { font-size: 27rpx; color: #dc2626; }

/* ── 预览 ─────────────────────────────────────────────── */
.preview-title {
  font-size: 42rpx; font-weight: 700; color: #18212f;
  line-height: 1.4; display: block;
}
.preview-divider {
  height: 1rpx; background: #e4e8ee; margin: 24rpx 0 20rpx;
}
.preview-empty { font-size: 27rpx; color: #94a3b8; }
</style>
