<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">标签管理</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="openNew">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <text class="hint">标签即分类。改名是原地修改，已经用了这个标签的文章会自动跟着变。</text>

        <view v-if="loading && !labels.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!labels.length" class="state">
          <image class="state__icon-img" :src="ic('tag')" mode="widthFix" />
          <text class="state__text">还没有标签，写文章时填上就会自动创建</text>
        </view>

        <template v-else>
          <view
            v-for="l in labels" :key="l.id"
            class="card"
            hover-class="card--press"
            :hover-stay-time="60"
            @click="openEdit(l)"
            @longpress="showActions(l)">

            <view class="card__row">
              <view class="card__dot" :style="{ background: '#' + l.color }"></view>
              <text class="card__title">{{ l.name }}</text>
              <text class="card__count">{{ l.posts }} 篇</text>
            </view>
            <text v-if="l.description" class="card__desc">{{ l.description }}</text>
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
        <text class="sheet__title">{{ form.id ? '编辑标签' : '新建标签' }}</text>
        <text class="sheet__save" @click="save">{{ saving ? '保存中' : '保存' }}</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <text class="label">标签名</text>
        <input class="input" v-model="form.name" placeholder="article" placeholder-class="ph">

        <text class="label">颜色</text>
        <input class="input" v-model="form.color" placeholder="64748b" placeholder-class="ph">
        <view class="swatches">
          <view v-for="c in SWATCHES" :key="c" class="swatch" :style="{ background: '#' + c }" @click="form.color = c">
            <text v-if="form.color === c" class="swatch__tick">✓</text>
          </view>
        </view>

        <text class="label">描述</text>
        <input class="input" v-model="form.description" placeholder="选填" placeholder-class="ph">

        <view style="height: 40rpx"></view>
      </scroll-view>
    </view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      labels: [],
      loading: false,
      refreshing: false,
      saving: false,
      error: '',
      editing: false,
      statusBarHeight: 20,
      form: { id: null, name: '', color: '64748b', description: '' },
      // 与博客前台原有分类同色系，随手点一个就够用，不必手输十六进制
      SWATCHES: ['28a745', '0969da', 'd73a49', '6f42c1', 'e36209', 'ec4899', '64748b'],
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#cbd5e1') },
    back() { uni.navigateBack() },

    async load() {
      this.loading = true
      this.error = ''
      try {
        this.labels = await api.listLabels()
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
      this.form = { id: null, name: '', color: '64748b', description: '' }
      this.editing = true
    },

    openEdit(l) {
      this.form = { id: l.id, name: l.name, color: l.color, description: l.description || '' }
      this.editing = true
    },

    close() {
      if (this.saving) return
      this.editing = false
    },

    async save() {
      if (this.saving) return

      const name = (this.form.name || '').trim()
      if (!name) return uni.showToast({ title: '标签名不能为空', icon: 'none' })

      const payload = {
        name,
        color: (this.form.color || '').trim(),
        description: (this.form.description || '').trim(),
      }

      this.saving = true
      try {
        if (this.form.id) await api.updateLabel(this.form.id, payload)
        else await api.createLabel(payload)

        this.editing = false
        uni.showToast({ title: '已保存', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },

    showActions(l) {
      uni.showActionSheet({
        itemList: ['编辑', '删除'],
        success: ({ tapIndex }) => {
          if (tapIndex === 0) this.openEdit(l)
          else this.confirmDelete(l)
        },
      })
    },

    confirmDelete(l) {
      const content = l.posts > 0
        ? `还有 ${l.posts} 篇文章在用「${l.name}」，删除后这些文章会失去该标签（文章本身不受影响）。`
        : `确定删除「${l.name}」？`

      uni.showModal({
        title: '删除标签',
        content,
        confirmText: '删除',
        confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            // 有文章在用时后端要求 force，上面已经确认过了
            await api.deleteLabel(l.id, l.posts > 0)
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
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar {
  background: #fff; border-bottom: 1rpx solid #e4e8ee;
  padding-left: 20rpx; padding-right: 20rpx; flex-shrink: 0;
}
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 40rpx; color: #2563eb; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }
.hint { display: block; font-size: 22rpx; color: #94a3b8; line-height: 1.6; margin: 0 8rpx 20rpx; }

.card {
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx;
  padding: 26rpx 28rpx; margin-bottom: 18rpx;
  box-shadow: 0 2rpx 10rpx rgba(15, 23, 42, .04);
}
.card--press { background: #f8fafc; }
.card__row { display: flex; flex-direction: row; align-items: center; gap: 14rpx; }
.card__dot { width: 18rpx; height: 18rpx; border-radius: 50%; flex-shrink: 0; }
.card__title { font-size: 30rpx; font-weight: 600; color: #18212f; flex: 1; }
.card__count { font-size: 23rpx; color: #94a3b8; }
.card__desc { display: block; font-size: 24rpx; color: #64748b; margin-top: 10rpx; }

.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #94a3b8; text-align: center; }
.state__btn { padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 26rpx; color: #2563eb; }

/* ── 编辑面板 ─────────────────────────────────────────── */
.mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; background: rgba(15, 23, 42, .45); z-index: 60; }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 61;
  background: #fff;
  border-top-left-radius: 28rpx; border-top-right-radius: 28rpx;
  max-height: 82vh; display: flex; flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.sheet__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 30rpx; border-bottom: 1rpx solid #f1f4f8;
}
.sheet__title { flex: 1; text-align: center; font-size: 30rpx; font-weight: 600; color: #18212f; }
.sheet__cancel { font-size: 27rpx; color: #64748b; }
.sheet__save { font-size: 27rpx; color: #2563eb; font-weight: 600; }
.sheet__body { padding: 24rpx 30rpx; max-height: 66vh; }

.label { display: block; font-size: 24rpx; color: #64748b; margin: 22rpx 0 10rpx; }
.input {
  background: #f4f6f9; border: 1rpx solid #e4e8ee; border-radius: 16rpx;
  height: 82rpx; padding: 0 22rpx; font-size: 28rpx; color: #18212f;
}
.ph { color: #94a3b8; }

.swatches { display: flex; flex-direction: row; flex-wrap: wrap; gap: 16rpx; margin-top: 16rpx; }
.swatch {
  width: 64rpx; height: 64rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.swatch__tick { font-size: 30rpx; color: #fff; font-weight: 700; }
</style>
