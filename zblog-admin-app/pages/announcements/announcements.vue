<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">公告</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="openNew">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <text class="hint">挂着的公告里最新的那条，会显示在博客顶部和朋友圈顶部。下架不会删掉记录。</text>

        <view v-if="loading && !items.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!items.length" class="state">
          <image class="state__icon-img" :src="ic('bell')" mode="widthFix" />
          <text class="state__text">还没有公告，点右上角发一条</text>
        </view>

        <template v-else>
          <view
            v-for="(a, i) in items" :key="a.id"
            class="card" hover-class="card--press" :hover-stay-time="60"
            @click="openEdit(a)" @longpress="showActions(a)">

            <view class="card__row">
              <text class="card__title">{{ a.title }}</text>
              <!-- 只有最上面那条挂着的会真的显示在前台，标出来免得以为下面那些也在挂着 -->
              <text class="card__state" :class="stateClass(a, i)">{{ stateText(a, i) }}</text>
            </view>
            <text v-if="a.body" class="card__desc">{{ a.body }}</text>
            <text class="card__time">{{ (a.createdAt || '').slice(0, 10) }} · {{ untilText(a) }}</text>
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
        <text class="sheet__title">{{ form.id ? '编辑公告' : '发公告' }}</text>
        <text class="sheet__save" @click="save">{{ saving ? '保存中' : '保存' }}</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <text class="label">标题</text>
        <input class="input" v-model="form.title" placeholder="比如：周六凌晨维护" placeholder-class="ph"
          :cursor-spacing="24" />

        <text class="label">内容</text>
        <textarea class="textarea" v-model="form.body" placeholder="一两句话说清楚就行"
          placeholder-class="ph" :maxlength="2000" :cursor-spacing="24" />

        <text class="label">显示多久</text>
        <view class="chips">
          <view v-for="d in durations" :key="d.value"
            class="chip" :class="{ 'chip--on': form.expiresInDays === d.value }"
            hover-class="chip--press" :hover-stay-time="60"
            @click="form.expiresInDays = d.value">
            <text class="chip__text" :class="{ 'chip__text--on': form.expiresInDays === d.value }">{{ d.label }}</text>
          </view>
        </view>
        <text class="sub-hint">到点自动不再显示，不用回来手动下架；记录仍旧留着。</text>

        <view class="switch-row">
          <view class="switch-row__main">
            <text class="switch-row__title">挂出来</text>
            <text class="switch-row__sub">关掉就是下架：前台不再显示，记录留着</text>
          </view>
          <switch :checked="form.active" :color="$tone('primary')" style="transform: scale(.9)"
            @change="form.active = $event.detail.value" />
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
      items: [],
      loading: false,
      refreshing: false,
      saving: false,
      error: '',
      editing: false,
      statusBarHeight: 20,
      form: { id: null, title: '', body: '', active: true, expiresInDays: 7 },
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  computed: {
    /** 显示时长的选项；-1 是编辑时的「保持不变」，提交时不发这个字段 */
    durations() {
      const base = [
        { value: 1, label: '1 天' },
        { value: 3, label: '3 天' },
        { value: 7, label: '7 天' },
        { value: 14, label: '14 天' },
        { value: 30, label: '30 天' },
        { value: 0, label: '不限期' },
      ]
      // 只想改个错字的时候，不该顺手把期限重置掉，所以编辑时默认「保持不变」
      return this.form.id ? [{ value: -1, label: '保持不变' }].concat(base) : base
    },
  },
  methods: {
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    back() { uni.navigateBack() },

    /** 列表按时间倒序，所以第一条 active 的就是前台正在显示的那条 */
    isLive(a, i) { return a.live && this.items.findIndex((x) => x.live) === i },
    stateText(a, i) {
      if (!a.active) return '已下架'
      if (!a.live) return '已过期'
      return this.isLive(a, i) ? '显示中' : '挂着'
    },
    /** 列表上那行小字：不限期 / 到某天为止 */
    untilText(a) { return a.expiresAt ? ('有效期至 ' + a.expiresAt.slice(0, 10)) : '不限期' },
    stateClass(a, i) { return this.isLive(a, i) ? 'card__state--live' : (a.active && a.live ? '' : 'card__state--off') },

    async load() {
      this.loading = true
      this.error = ''
      try {
        this.items = await api.listAnnouncements()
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
      this.form = { id: null, title: '', body: '', active: true, expiresInDays: 7 }
      this.editing = true
    },

    openEdit(a) {
      this.form = { id: a.id, title: a.title, body: a.body || '', active: !!a.active, expiresInDays: -1 }
      this.editing = true
    },

    close() {
      if (this.saving) return
      this.editing = false
    },

    async save() {
      if (this.saving) return

      const title = (this.form.title || '').trim()
      if (!title) return uni.showToast({ title: '标题不能为空', icon: 'none' })

      const payload = { title, body: (this.form.body || '').trim(), active: this.form.active }
      // -1 是「保持不变」：整个字段不发，后端就不会动现有期限
      if (this.form.expiresInDays !== -1) payload.expiresInDays = this.form.expiresInDays

      this.saving = true
      try {
        if (this.form.id) await api.updateAnnouncement(this.form.id, payload)
        else await api.createAnnouncement(payload)

        this.editing = false
        uni.showToast({ title: '已保存', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },

    async showActions(a) {
      const i = await this.$refs.sheet.open(['编辑', a.active ? '下架' : '重新挂出', '删除'])
      if (i === 0) this.openEdit(a)
      else if (i === 1) this.toggle(a)
      else if (i === 2) this.confirmDelete(a)
    },

    async toggle(a) {
      try {
        await api.updateAnnouncement(a.id, { title: a.title, body: a.body, active: !a.active })
        uni.showToast({ title: a.active ? '已下架' : '已重新挂出', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    confirmDelete(a) {
      uni.showModal({
        title: '删除公告',
        content: `确定删除「${a.title}」？`,
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.deleteAnnouncement(a.id)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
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
/* 和文章、标签那几页一个口径：整宽白条，两边不留空 */
.body__inner { padding: 0; }
.hint { display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6; margin: 20rpx 32rpx 16rpx; }

.card {
  background: $surface;
  padding: 26rpx 32rpx; margin-bottom: 8rpx;
}
.card--press { background: $surface-press; }
.card__row { display: flex; flex-direction: row; align-items: center; gap: 14rpx; }
.card__title { flex: 1; min-width: 0; font-size: 30rpx; font-weight: 600; color: $ink; }
.card__state { font-size: 22rpx; color: $text-faint; flex-shrink: 0; }
.card__state--live { color: $ok; font-weight: 600; }
.card__state--off { color: $text-mute; }
.card__desc {
  display: block; font-size: 24rpx; color: $text-dim; line-height: 1.55; margin-top: 10rpx;
  overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.card__time { display: block; font-size: 21rpx; color: $text-faint; margin-top: 12rpx; }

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
.input {
  background: $bg; border: 1rpx solid $border; border-radius: $radius-md;
  height: 82rpx; padding: 0 22rpx; font-size: 28rpx; color: $ink;
}
.textarea {
  width: 100%; box-sizing: border-box;
  background: $bg; border: 1rpx solid $border; border-radius: $radius-md;
  min-height: 200rpx; padding: 18rpx 22rpx; font-size: 28rpx; color: $ink; line-height: 1.6;
}
.ph { color: $text-faint; }

/* 显示时长：一排药丸，点一个就行，不用弹日期选择器 */
.chips { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-top: 4rpx; }
.chip {
  padding: 12rpx 26rpx; border-radius: $radius-pill;
  background: $surface-2; border: 1rpx solid transparent;
}
.chip--press { opacity: .7; }
.chip--on {
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .3);
}
.chip__text { font-size: 25rpx; color: $text-dim; }
.chip__text--on { color: $primary; font-weight: 600; }
.sub-hint { display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6; margin: 12rpx 2rpx 0; }

.switch-row {
  display: flex; flex-direction: row; align-items: center;
  margin-top: 28rpx; padding-top: 24rpx; border-top: 1rpx solid $hairline;
}
.switch-row__main { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.switch-row__title { font-size: 27rpx; font-weight: 600; color: $ink; }
.switch-row__sub { font-size: 22rpx; color: $text-faint; }
</style>
