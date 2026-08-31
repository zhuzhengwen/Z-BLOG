<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">应用管理</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="openNew">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y :style="{ paddingTop: topbarH + 'px' }"
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <text class="hint">门户首页的应用图标，按这里的顺序显示。用 ↑↓ 调整位置。</text>

        <view v-if="loading && !apps.length" class="state"><text class="state__text">加载中…</text></view>
        <view v-else-if="error" class="state">
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>
        <view v-else-if="!apps.length" class="state"><text class="state__text">还没有应用，点右上角加一个</text></view>

        <template v-else>
          <view v-for="(a, i) in apps" :key="a.id" class="card" hover-class="card--press" :hover-stay-time="60" @click="openEdit(a)">
            <view class="card__tile" :style="{ background: tint(a.color) }">
              <image class="card__icon" :src="appIcon(a)" mode="widthFix" />
            </view>
            <view class="card__main">
              <view class="card__top">
                <text class="card__title">{{ a.title }}</text>
                <view v-if="!a.enabled" class="badge badge--off"><text class="badge__text">停用</text></view>
                <view class="badge" :class="'badge--' + a.visibility"><text class="badge__text">{{ visLabel(a.visibility) }}</text></view>
              </view>
              <text class="card__module">{{ moduleLabel(a.module) }}<text v-if="a.description"> · {{ a.description }}</text></text>
            </view>
            <view class="card__order" @click.stop>
              <view class="ord" hover-class="ord--press" :hover-stay-time="60" @click.stop="move(i, -1)"><text class="ord__t">↑</text></view>
              <view class="ord" hover-class="ord--press" :hover-stay-time="60" @click.stop="move(i, 1)"><text class="ord__t">↓</text></view>
            </view>
          </view>
        </template>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 编辑面板 ────────────────────────────────────── -->
    <view v-if="editing" class="mask" @click="close"></view>
    <view v-if="editing" class="sheet">
      <view class="sheet__head">
        <text class="sheet__cancel" @click="close">取消</text>
        <text class="sheet__title">{{ form.id ? '编辑应用' : '新建应用' }}</text>
        <text class="sheet__save" @click="save">{{ saving ? '…' : '保存' }}</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <text class="label">名称</text>
        <input class="input" v-model="form.title" placeholder="图标下显示的文字" placeholder-class="ph" />

        <text class="label">类型</text>
        <view class="mods">
          <view v-for="m in modules" :key="m.key" class="mod" :class="{ 'mod--on': form.module === m.key }"
            hover-class="mod--press" :hover-stay-time="60" @click="switchModule(m.key)">
            <text class="mod__text" :class="{ 'mod__text--on': form.module === m.key }">{{ m.label }}</text>
          </view>
        </view>

        <template v-if="!form.id">
          <text class="label">应用标识（appKey，建后不可改）</text>
          <input class="input" v-model="form.appKey" placeholder="小写字母/数字，如 blog、my-photos" placeholder-class="ph" />
        </template>

        <view class="field-row">
          <view class="field-row__col">
            <text class="label">图标</text>
            <input class="input" v-model="form.icon" :placeholder="defaultIcon" placeholder-class="ph" />
          </view>
          <view class="field-row__col">
            <text class="label">颜色</text>
            <view class="color-wrap">
              <view class="color-dot" :style="{ background: '#' + (form.color || '64748b') }"></view>
              <input class="input input--color" v-model="form.color" placeholder="64748b" placeholder-class="ph" />
            </view>
          </view>
        </view>

        <text class="label">说明</text>
        <input class="input" v-model="form.description" placeholder="选填" placeholder-class="ph" />

        <!-- 该类型专属配置 -->
        <template v-for="f in fieldsFor(form.module)">
          <view :key="'f-' + f.key">
            <text class="label">{{ f.label }}<text v-if="f.required" class="req"> *</text></text>
            <switch v-if="f.type === 'boolean'" :checked="!!form.cfg[f.key]" color="#2563eb"
              @change="setCfg(f.key, $event.detail.value)" />
            <view v-else-if="f.type === 'select'" class="mods">
              <view v-for="o in f.options" :key="o.value" class="mod"
                :class="{ 'mod--on': form.cfg[f.key] === o.value }"
                hover-class="mod--press" :hover-stay-time="60" @click="setCfg(f.key, o.value)">
                <text class="mod__text" :class="{ 'mod__text--on': form.cfg[f.key] === o.value }">{{ o.label }}</text>
              </view>
            </view>
            <input v-else class="input" :type="f.type === 'number' ? 'number' : 'text'"
              :value="form.cfg[f.key]" @input="setCfg(f.key, $event.detail.value)"
              :placeholder="f.hint || ''" placeholder-class="ph" />
          </view>
        </template>

        <text class="label">谁能看见</text>
        <view class="mods">
          <view v-for="v in vises" :key="v.key" class="mod" :class="{ 'mod--on': form.visibility === v.key }"
            hover-class="mod--press" :hover-stay-time="60" @click="form.visibility = v.key">
            <text class="mod__text" :class="{ 'mod__text--on': form.visibility === v.key }">{{ v.label }}</text>
          </view>
        </view>

        <view class="opt-row">
          <text class="opt-row__title">启用</text>
          <switch :checked="form.enabled" color="#2563eb" @change="form.enabled = $event.detail.value" />
        </view>

        <view v-if="form.id" class="del-btn" hover-class="del-btn--press" @click="remove">
          <text class="del-btn__text">删除这个应用</text>
        </view>

        <view style="height: 40rpx"></view>
      </scroll-view>
    </view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { iconUri } from '../../utils/icons.js'
import { placementOf } from '../../utils/links.js'

// 各类型的专属配置字段，镜像门户 js/modules.js
const MODULES = [
  { key: 'blog',   label: '博客', icon: 'file-text', fields: [
    { key: 'perPage', label: '每页文章数', type: 'number', def: 10 },
    { key: 'showSidebar', label: '显示侧边栏', type: 'boolean', def: true },
    { key: 'defaultMenu', label: '默认栏目（栏目名，留空显示全部）', type: 'text', def: '' },
  ] },
  { key: 'photos', label: '相册', icon: 'image', fields: [
    { key: 'columns', label: '每行张数', type: 'number', def: 3 },
    { key: 'album', label: '只看某相册（留空显示全部）', type: 'text', def: '' },
  ] },
  { key: 'page',   label: '页面', icon: 'file-text', fields: [
    { key: 'slug', label: '页面标识 slug', type: 'text', def: '', required: true, hint: '在 PC 后台建好页面后填它的标识' },
  ] },
  { key: 'link',   label: '网址', icon: 'link', fields: [
    { key: 'url', label: '网址', type: 'url', def: '', required: true, hint: '带 http:// 或 https://' },
    // 摆在哪是一个选择，不是一串开关：以前的 showInBlog 勾选框还顺手把图标
    // 从门户网格里撤了，光看名字想不到。老数据由 utils/links.js 就地认。
    { key: 'placement', label: '显示位置', type: 'select', def: 'portal',
      options: [
        { value: 'portal', label: '门户图标' },
        { value: 'wall',   label: '收藏链接墙' },
        { value: 'both',   label: '两处都放' },
      ],
      hint: '选「收藏链接墙」就只出现在墙上，不再占一个门户图标位' },
    { key: 'newTab', label: '新标签页打开', type: 'boolean', def: true },
  ] },
  { key: 'favlinks', label: '收藏链接墙', icon: 'link', fields: [] },
]

export default {
  data() {
    return {
      apps: [], loading: false, refreshing: false, error: '',
      statusBarHeight: 20, topbarH: 120,
      editing: false, saving: false,
      modules: MODULES.map((m) => ({ key: m.key, label: m.label })),
      vises: [
        { key: 'public', label: '所有人' },
        { key: 'user',   label: '登录用户' },
        { key: 'owner',  label: '仅自己' },
      ],
      form: this.emptyForm(),
    }
  },
  computed: {
    defaultIcon() {
      const m = MODULES.find((x) => x.key === this.form.module)
      return m ? m.icon : '图标名或 emoji'
    },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  onReady() { this.measure() },
  methods: {
    emptyForm() {
      return { id: null, appKey: '', title: '', module: 'blog', icon: '', color: '64748b',
        description: '', visibility: 'public', enabled: true, categoryId: null, cfg: {} }
    },
    measure() {
      uni.createSelectorQuery().in(this).select('.topbar').boundingClientRect((r) => {
        if (r && r.height) this.topbarH = Math.ceil(r.height) + 12
      }).exec()
    },
    moduleLabel(k) { const m = MODULES.find((x) => x.key === k); return m ? m.label : k },
    visLabel(v) { const o = this.vises.find((x) => x.key === v); return o ? o.label : v },
    fieldsFor(k) { const m = MODULES.find((x) => x.key === k); return m ? m.fields : [] },
    tint(hex) {
      const h = (hex || '64748b').replace('#', '')
      return 'rgba(' + [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) || 100).join(',') + ',0.12)'
    },
    appIcon(a) {
      const map = { blog: 'file-text', photos: 'image', page: 'file-text', link: 'link', favlinks: 'link' }
      return iconUri(map[a.module] || 'grid', '#' + (a.color || '2563eb'))
    },

    async load() {
      this.loading = true; this.error = ''
      try {
        this.apps = await api.adminApps() || []
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false; this.refreshing = false
        this.$nextTick(() => this.measure())
      }
    },
    onRefresh() { this.refreshing = true; this.load() },

    // ── 排序 ──────────────────────────────
    async move(i, dir) {
      const j = i + dir
      if (j < 0 || j >= this.apps.length) return
      const arr = this.apps.slice()
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t
      this.apps = arr
      try {
        await api.reorderApps(arr.map((a) => a.id))
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        this.load()   // 失败就以服务端为准
      }
    },

    // ── 编辑 ──────────────────────────────
    openNew() { this.form = this.emptyForm(); this.applyCfgDefaults(); this.editing = true },
    openEdit(a) {
      let cfg = {}
      try { cfg = a.config ? JSON.parse(a.config) : {} } catch (e) { cfg = {} }
      // 老配置只有 showInBlog：先翻成 placement，否则 buildConfig 只写当前字段，
      // 一保存就把这条链接悄悄从收藏链接墙上撤了
      if (a.module === 'link' && cfg.placement === undefined) {
        cfg = Object.assign({}, cfg, { placement: placementOf(a) })
        delete cfg.showInBlog
      }
      this.form = {
        id: a.id, appKey: a.appKey, title: a.title, module: a.module,
        icon: a.icon || '', color: (a.color || '64748b').replace('#', ''),
        description: a.description || '', visibility: a.visibility || 'public',
        // App 端没有应用类型选择器，但编辑时把现有 categoryId 透传回去，
        // 否则保存会把站长在 PC 上设好的类型清成「未分类」
        enabled: a.enabled !== false, categoryId: a.categoryId != null ? a.categoryId : null, cfg,
      }
      this.applyCfgDefaults()
      this.editing = true
    },
    close() { this.editing = false },
    switchModule(k) {
      if (this.form.module === k) return
      this.form.module = k
      this.form.cfg = {}         // 换类型换配置
      this.applyCfgDefaults()
    },
    /** 给当前类型缺失的配置项补上默认值，输入框才有初值 */
    applyCfgDefaults() {
      const cfg = Object.assign({}, this.form.cfg)
      this.fieldsFor(this.form.module).forEach((f) => {
        if (cfg[f.key] === undefined) cfg[f.key] = f.def
      })
      this.form.cfg = cfg
    },
    setCfg(key, val) { this.form.cfg = Object.assign({}, this.form.cfg, { [key]: val }) },

    buildConfig() {
      const out = {}
      this.fieldsFor(this.form.module).forEach((f) => {
        let v = this.form.cfg[f.key]
        if (f.type === 'number') v = Number(v) || f.def
        if (f.type === 'boolean') v = !!v
        out[f.key] = v === undefined ? f.def : v
      })
      return JSON.stringify(out)
    },

    async save() {
      if (this.saving) return
      if (!this.form.title.trim()) { uni.showToast({ title: '名称不能为空', icon: 'none' }); return }
      if (!this.form.id && !this.form.appKey.trim()) { uni.showToast({ title: '请填应用标识 appKey', icon: 'none' }); return }

      const payload = {
        title: this.form.title.trim(),
        module: this.form.module,
        icon: this.form.icon.trim(),
        color: this.form.color.replace('#', '').trim() || '64748b',
        description: this.form.description.trim(),
        visibility: this.form.visibility,
        enabled: this.form.enabled,
        categoryId: this.form.categoryId,
        config: this.buildConfig(),
      }
      if (!this.form.id) payload.appKey = this.form.appKey.trim()

      this.saving = true
      try {
        if (this.form.id) await api.updateApp(this.form.id, payload)
        else await api.createApp(payload)
        uni.showToast({ title: '已保存', icon: 'none' })
        this.editing = false
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { this.saving = false }
    },

    remove() {
      uni.showModal({
        title: '删除应用', content: '确定删除「' + this.form.title + '」？删除后门户上就没有这个入口了。',
        confirmText: '删除', confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.deleteApp(this.form.id)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.editing = false
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          }
        },
      })
    },

    back() { uni.navigateBack() },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 16rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 44rpx; color: #2563eb; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 20rpx 24rpx; }
.hint { display: block; font-size: 22rpx; color: #94a3b8; line-height: 1.6; margin: 6rpx 6rpx 18rpx; }

.state { padding: 90rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.state__text { font-size: 26rpx; color: #94a3b8; text-align: center; }
.state__btn { padding: 14rpx 40rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 25rpx; color: #2563eb; }

.card { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 22rpx; padding: 22rpx 22rpx; margin-bottom: 14rpx; }
.card--press { background: #f8fafc; }
.card__tile { width: 80rpx; height: 80rpx; border-radius: 20rpx; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; }
.card__icon { width: 42rpx; height: 42rpx; }
.card__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.card__top { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.card__title { font-size: 28rpx; font-weight: 600; color: #18212f; }
.card__module { font-size: 22rpx; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.badge { padding: 3rpx 12rpx; border-radius: 99rpx; }
.badge__text { font-size: 18rpx; }
.badge--public { background: rgba(22,163,74,.12); }
.badge--public .badge__text { color: #16a34a; }
.badge--user { background: rgba(37,99,235,.1); }
.badge--user .badge__text { color: #2563eb; }
.badge--owner { background: rgba(245,158,11,.14); }
.badge--owner .badge__text { color: #d97706; }
.badge--off { background: rgba(148,163,184,.2); }
.badge--off .badge__text { color: #64748b; }

.card__order { display: flex; flex-direction: column; gap: 8rpx; flex-shrink: 0; }
.ord { width: 56rpx; height: 44rpx; border-radius: 10rpx; background: #f1f4f8;
  display: flex; align-items: center; justify-content: center; }
.ord--press { background: #e2e8f0; }
.ord__t { font-size: 28rpx; color: #64748b; line-height: 1; }

/* 编辑面板 */
.mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4); z-index: 200; }
.sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 201; background: #fff;
  border-top-left-radius: 26rpx; border-top-right-radius: 26rpx; max-height: 84vh;
  display: flex; flex-direction: column; animation: sheetIn .25s ease both; }
@keyframes sheetIn { from { transform: translateY(100%); } to { transform: translateY(0); } }
.sheet__head { display: flex; flex-direction: row; align-items: center; padding: 26rpx 30rpx 18rpx; border-bottom: 1rpx solid #f1f4f8; }
.sheet__cancel { font-size: 27rpx; color: #94a3b8; }
.sheet__title { flex: 1; text-align: center; font-size: 29rpx; font-weight: 600; color: #18212f; }
.sheet__save { font-size: 27rpx; color: #2563eb; font-weight: 600; }
.sheet__body { padding: 8rpx 30rpx calc(30rpx + env(safe-area-inset-bottom)); }

.label { display: block; font-size: 23rpx; color: #6b7280; margin: 22rpx 2rpx 10rpx; }
.req { color: #dc2626; }
.input { height: 84rpx; background: #f6f7fb; border-radius: 14rpx; padding: 0 22rpx; font-size: 26rpx; color: #18212f; box-sizing: border-box; width: 100%; }
.ph { color: #a7b2c1; }

.mods { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; }
.mod { padding: 14rpx 30rpx; border-radius: 12rpx; background: #f3f4fb; border: 1rpx solid transparent; }
.mod--press { opacity: .7; }
.mod--on { background: rgba(37,99,235,.1); border-color: rgba(37,99,235,.4); }
.mod__text { font-size: 25rpx; color: #5b6472; }
.mod__text--on { color: #2563eb; font-weight: 600; }

.field-row { display: flex; flex-direction: row; gap: 20rpx; }
.field-row__col { flex: 1; }
.color-wrap { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.color-dot { width: 44rpx; height: 44rpx; border-radius: 10rpx; flex-shrink: 0; border: 1rpx solid #e4e8ee; }
.input--color { flex: 1; }

.opt-row { display: flex; flex-direction: row; align-items: center; margin-top: 24rpx; }
.opt-row__title { flex: 1; font-size: 27rpx; font-weight: 600; color: #18212f; }

.del-btn { margin-top: 34rpx; height: 88rpx; border-radius: 16rpx; display: flex; align-items: center; justify-content: center; }
.del-btn--press { background: rgba(220,38,38,.06); }
.del-btn__text { font-size: 26rpx; color: #dc2626; }
</style>
