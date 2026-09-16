<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">菜单管理</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="openNew">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <text class="hint">博客顶部导航按这里的顺序显示。长按可以调整位置。</text>

        <view v-if="loading && !menus.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!menus.length" class="state">
          <image class="state__icon-img" :src="ic('list')" mode="widthFix" />
          <text class="state__text">还没有菜单，点右上角加一个</text>
        </view>

        <template v-else>
          <view
            v-for="(m, i) in menus" :key="m.id"
            class="card"
            hover-class="card--press"
            :hover-stay-time="60"
            @click="openEdit(m)"
            @longpress="showActions(m, i)">

            <view class="card__row">
              <view class="card__dot" :style="{ background: '#' + m.color }"></view>
              <text class="card__icon" v-if="m.icon">{{ m.icon }}</text>
              <text class="card__title">{{ m.title }}</text>
              <view class="badge" :class="m.kind === 'link' ? 'badge--link' : 'badge--label'">
                <text class="badge__text" :class="m.kind === 'link' ? 'badge__text--link' : 'badge__text--label'">
                  {{ m.kind === 'link' ? '链接' : '标签' }}
                </text>
              </view>
              <view v-if="!m.visible" class="badge badge--off">
                <text class="badge__text badge__text--off">隐藏</text>
              </view>
            </view>

            <text class="card__target">{{ m.target }}</text>
            <text v-if="m.description" class="card__desc">{{ m.description }}</text>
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
        <text class="sheet__title">{{ form.id ? '编辑菜单' : '新建菜单' }}</text>
        <text class="sheet__save" @click="save">{{ saving ? '保存中' : '保存' }}</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <text class="label">名称</text>
        <input class="input" v-model="form.title" placeholder="导航上显示的文字" placeholder-class="ph">

        <view class="field-row">
          <view class="field-row__col">
            <text class="label">图标</text>
            <input class="input" v-model="form.icon" placeholder="一个 emoji" placeholder-class="ph">
          </view>
          <view class="field-row__col">
            <text class="label">颜色</text>
            <input class="input" v-model="form.color" placeholder="64748b" placeholder-class="ph">
          </view>
        </view>

        <text class="label">类型</text>
        <view class="seg">
          <view class="seg__item" :class="{ 'seg__item--on': form.kind === 'label' }" @click="form.kind = 'label'">
            <text class="seg__text" :class="{ 'seg__text--on': form.kind === 'label' }">标签</text>
          </view>
          <view class="seg__item" :class="{ 'seg__item--on': form.kind === 'link' }" @click="form.kind = 'link'">
            <text class="seg__text" :class="{ 'seg__text--on': form.kind === 'link' }">链接</text>
          </view>
        </view>

        <text class="label">{{ form.kind === 'link' ? '链接地址' : '标签名' }}</text>
        <input class="input" v-model="form.target"
               :placeholder="form.kind === 'link' ? 'https:// 或 /photos.html' : 'article'"
               placeholder-class="ph">

        <text class="label">说明</text>
        <input class="input" v-model="form.description" placeholder="选填" placeholder-class="ph">

        <view class="switch-row">
          <text class="label label--inline">在导航中显示</text>
          <switch :checked="form.visible" :color="$ink" @change="form.visible = $event.detail.value" />
        </view>

        <view style="height: 40rpx"></view>
      </scroll-view>
    </view>

    <action-sheet ref="sheet" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      menus: [],
      loading: false,
      refreshing: false,
      saving: false,
      error: '',
      editing: false,
      statusBarHeight: 20,
      form: this.blank(),
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    blank() {
      return { id: null, title: '', icon: '', color: '64748b', kind: 'label', target: '', description: '', visible: true }
    },

    back() { uni.navigateBack() },

    async load() {
      this.loading = true
      this.error = ''
      try {
        this.menus = await api.listMenus()
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = this.refreshing = false
      }
    },

    onRefresh() {
      this.refreshing = true
      this.load()
    },

    openNew() {
      this.form = this.blank()
      this.editing = true
    },

    openEdit(m) {
      this.form = Object.assign({}, m)
      this.editing = true
    },

    close() {
      if (this.saving) return
      this.editing = false
    },

    async save() {
      if (this.saving) return

      const title = (this.form.title || '').trim()
      const target = (this.form.target || '').trim()
      if (!title)  return uni.showToast({ title: '名称不能为空', icon: 'none' })
      if (!target) return uni.showToast({ title: this.form.kind === 'link' ? '链接地址不能为空' : '标签名不能为空', icon: 'none' })

      const payload = {
        title,
        target,
        kind: this.form.kind,
        icon: (this.form.icon || '').trim(),
        color: (this.form.color || '').trim(),
        description: (this.form.description || '').trim(),
        visible: !!this.form.visible,
      }

      this.saving = true
      try {
        if (this.form.id) await api.updateMenu(this.form.id, payload)
        else await api.createMenu(payload)

        this.editing = false
        uni.showToast({ title: '已保存', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },

    async showActions(m, i) {
      const items = ['编辑', m.visible ? '隐藏' : '显示']
      if (i > 0) items.push('上移')
      if (i < this.menus.length - 1) items.push('下移')
      items.push('删除')

      const idx = await this.$refs.sheet.open(items)
      if (idx < 0) return
      const pick = items[idx]
      if (pick === '编辑') this.openEdit(m)
      else if (pick === '隐藏' || pick === '显示') this.toggleVisible(m)
      else if (pick === '上移') this.move(i, i - 1)
      else if (pick === '下移') this.move(i, i + 1)
      else if (pick === '删除') this.confirmDelete(m)
    },

    async toggleVisible(m) {
      try {
        await api.updateMenu(m.id, Object.assign({}, m, { visible: !m.visible }))
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
      }
    },

    /** 本地换位后把整串 id 发回去，服务端按数组顺序重排 */
    async move(from, to) {
      const ids = this.menus.map((m) => m.id)
      const swap = ids[from]
      ids[from] = ids[to]
      ids[to] = swap

      try {
        this.menus = await api.reorderMenus(ids)
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
      }
    },

    confirmDelete(m) {
      uni.showModal({
        title: '删除菜单',
        content: `确定删除「${m.title}」？`,
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.deleteMenu(m.id)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
          }
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar {
  background: $surface; border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx; flex-shrink: 0;
}
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 40rpx; color: $primary; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
/* QQ 风：整宽白条，两边不留空 */
.body__inner { padding: 0; }
.hint { display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6; margin: 20rpx 32rpx 16rpx; }

.card {
  background: $surface; border: none; border-radius: 0;
  padding: 26rpx 32rpx; margin-bottom: 8rpx;
  box-shadow: none;
}
.card--press { background: $surface-press; }
.card__row { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.card__dot { width: 16rpx; height: 16rpx; border-radius: 50%; flex-shrink: 0; }
.card__icon { font-size: 28rpx; }
.card__title { font-size: 30rpx; font-weight: 600; color: $ink; flex: 1; }
.card__target { display: block; font-size: 24rpx; color: $text-dim; margin-top: 12rpx; }
.card__desc { display: block; font-size: 23rpx; color: $text-faint; margin-top: 8rpx; }

.badge { padding: 4rpx 14rpx; border-radius: $radius-pill; flex-shrink: 0; }
.badge--label { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); }
.badge--link  { background: rgba(148, 163, 184, .18); }
.badge--off   { background: rgba(148, 163, 184, .18); }
.badge__text        { font-size: 21rpx; color: $text-dim; }
.badge__text--label { color: $primary; }
.badge__text--link  { color: $text-dim; }
.badge__text--off   { color: $text-dim; }

.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; }
.state__btn { padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

/* ── 编辑面板 ─────────────────────────────────────────── */
.mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; background: $scrim; z-index: 60; }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 61;
  background: $surface-elev;
  border-top-left-radius: 28rpx; border-top-right-radius: 28rpx;
  max-height: 82vh; display: flex; flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.sheet__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 30rpx; border-bottom: 1rpx solid $surface-2;
}
.sheet__title { flex: 1; text-align: center; font-size: 30rpx; font-weight: 600; color: $ink; }
.sheet__cancel { font-size: 27rpx; color: $text-dim; }
.sheet__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.sheet__body { padding: 24rpx 30rpx; max-height: 66vh; }

.label { display: block; font-size: 24rpx; color: $text-dim; margin: 22rpx 0 10rpx; }
.label--inline { margin: 0; }
.input {
  background: $bg; border: 1rpx solid $border; border-radius: $radius-md;
  height: 82rpx; padding: 0 22rpx; font-size: 28rpx; color: $ink;
}
.ph { color: $text-faint; }

.field-row { display: flex; flex-direction: row; gap: 20rpx; }
.field-row__col { flex: 1; }

.seg { display: flex; flex-direction: row; gap: 16rpx; }
.seg__item {
  flex: 1; height: 76rpx; border-radius: $radius-md;
  background: $bg; border: 1rpx solid $border;
  display: flex; align-items: center; justify-content: center;
}
.seg__item--on { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .35); }
.seg__text { font-size: 27rpx; color: $text-dim; }
.seg__text--on { color: $primary; font-weight: 600; }

.switch-row {
  display: flex; flex-direction: row; align-items: center; justify-content: space-between;
  margin-top: 34rpx;
}
</style>
