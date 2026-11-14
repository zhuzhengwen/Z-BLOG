<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">用户</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="openNew">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>

      <view class="user-search">
        <image :src="$icon('search', 'dim')" mode="aspectFit" />
        <input v-model="keyword" placeholder="搜索用户名或昵称" confirm-type="search" @confirm="search" />
        <button class="search-submit" role="button" tabindex="0" @click="search"
          @keydown.enter.prevent="search" @keydown.space.prevent="search">搜索</button>
      </view>
      <view class="segment">
        <view v-for="t in tabs" :key="t.key"
          class="segment__item" :class="{ 'segment__item--on': status === t.key }"
          @click="switchTab(t.key)">
          <text class="segment__text" :class="{ 'segment__text--on': status === t.key }">
            {{ t.label }}<text v-if="t.key === 'pending' && pending > 0" class="segment__dot">{{ pending }}</text>
          </text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y :style="{ paddingTop: topbarH + 'px' }"
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh"
      @scrolltolower="loadMore">
      <view class="body__inner">

        <view v-if="loading && !users.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!users.length" class="state">
          <text class="state__text">{{ query ? '没有匹配的用户' : status === 'pending' ? '没有待审核的账号' : '暂无内容' }}</text>
        </view>

        <template v-else>
          <view v-for="u in users" :key="u.id" class="card">
            <image v-if="u.avatarUrl" class="card__avatar" :src="fullUrl(u.avatarUrl)" mode="aspectFill" />
            <view v-else class="card__avatar card__avatar--empty" :style="{ background: avatarBg(u.login) }"><text class="card__letter">{{ initial(u.name) }}</text></view>

            <view class="card__main">
              <view class="card__top">
                <text class="card__name">{{ u.name }}</text>
                <view class="badge" :class="'badge--' + u.status">
                  <text class="badge__text">{{ statusLabel(u.status) }}</text>
                </view>
              </view>
              <text class="card__login">@{{ u.login }}</text>
              <text class="card__time">注册于 {{ relative(u.createdAt) }}</text>

              <!-- 待审核：通过 / 拒绝 -->
              <view v-if="u.role !== 'owner' && u.status === 'pending'" class="card__acts">
                <view class="act act--approve" hover-class="act--press" :hover-stay-time="60" @click="approve(u)">
                  <text class="act__text act__text--approve">通过</text>
                </view>
                <view class="act act--reject" hover-class="act--press" :hover-stay-time="60" @click="reject(u)">
                    <text class="act__text act__text--reject">驳回</text>
                </view>
              </view>
              <view v-else-if="u.role !== 'owner' && u.status === 'active'" class="card__acts">
                <view class="act act--reject" hover-class="act--press" :hover-stay-time="60" @click="reject(u)">
                  <text class="act__text act__text--reject">停用</text>
                </view>
              </view>
              <view v-else-if="u.role !== 'owner' && u.status === 'rejected'" class="card__acts">
                <view class="act act--approve" hover-class="act--press" :hover-stay-time="60" @click="approve(u)">
                  <text class="act__text act__text--approve">恢复</text>
                </view>
              </view>
            </view>
          </view>

          <view class="footer"><text class="footer__text">{{ hasMore ? (loadingMore ? '加载中…' : '') : '— 到底了 —' }}</text></view>
        </template>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 新建账号面板 ─────────────────────────────────── -->
    <view v-if="creating" class="mask" @click="closeNew"></view>
    <view v-if="creating" class="sheet" :style="{ paddingBottom: 'calc(30rpx + env(safe-area-inset-bottom))' }">
      <view class="sheet__head">
        <text class="sheet__cancel" @click="closeNew">取消</text>
        <text class="sheet__title">新建账号</text>
        <text class="sheet__save" @click="doCreate">{{ saving ? '…' : '创建' }}</text>
      </view>
      <text class="label">用户名</text>
      <input class="input" v-model="form.login" placeholder="小写字母/数字，3~32 位" placeholder-class="ph" />
      <text class="label">昵称</text>
      <input class="input" v-model="form.name" placeholder="选填，显示名" placeholder-class="ph" />
      <text class="label">密码</text>
      <input class="input" v-model="form.password" password placeholder="至少 6 位" placeholder-class="ph" />
      <view class="opt-row">
        <view class="opt-row__main">
          <text class="opt-row__title">建好即可用</text>
          <text class="opt-row__sub">开：状态直接 active；关：建成待审核</text>
        </view>
        <switch :checked="form.active" :color="$ink" @change="form.active = $event.detail.value" />
      </view>
    </view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { relativeDate } from '../../utils/format.js'
import { getServer } from '../../utils/auth.js'
import { avatarBg } from '../../utils/avatar.js'

const PER = 30

export default {
  data() {
    return {
      status: '', keyword: '', query: '', requestId: 0,
      tabs: [
        { key: '', label: '全部' },
        { key: 'pending', label: '待审核' },
        { key: 'active', label: '正常' },
        { key: 'rejected', label: '已停用' },
      ],
      users: [], page: 1, hasMore: true, pending: 0,
      loading: false, loadingMore: false, refreshing: false, error: '',
      statusBarHeight: 20, topbarH: 200,
      creating: false, saving: false,
      form: { login: '', name: '', password: '', active: true },
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  onReady() { this.measure() },
  methods: {
    avatarBg,
    measure() {
      uni.createSelectorQuery().in(this).select('.topbar').boundingClientRect((r) => {
        if (r && r.height) this.topbarH = Math.ceil(r.height) + 12
      }).exec()
    },
    relative(iso) { return relativeDate(iso) },
    initial(n) { return (n || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    statusLabel(s) {
      return this.tabs.find(t => t.key === s)?.label || s
    },

    search() { this.query = this.keyword.trim(); this.load() },
    switchTab(k) { if (this.status === k) return; this.status = k; this.load() },

    async load(append = false) {
      const request = ++this.requestId
      this.error = ''
      if (append) this.loadingMore = true
      else { this.loading = true; this.users = [] }
      try {
        const next = append ? this.page + 1 : 1
        const res = await api.adminUsers({ q: this.query, status: this.status, page: next, perPage: PER })
        if (request !== this.requestId) return
        const items = (res && res.items) || []
        this.pending = (res && res.pending) || 0
        this.page = next
        this.users = append ? [...this.users, ...items] : items
        this.hasMore = this.users.length < (res.total || 0)
      } catch (e) {
        if (request === this.requestId && e.message !== '登录已失效') this.error = e.message
      } finally {
        if (request === this.requestId) {
          this.loading = this.loadingMore = this.refreshing = false
          this.$nextTick(() => this.measure())
        }
      }
    },
    onRefresh() { this.refreshing = true; this.load(false) },
    loadMore() { if (this.hasMore && !this.loading && !this.loadingMore) this.load(true) },

    async approve(u) {
      try {
        await api.approveUser(u.id)
        uni.showToast({ title: '已通过', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    reject(u) {
      const action = u.status === 'active' ? '停用' : '驳回'
      uni.showModal({
        title: action + '账号', content: action + '后该用户无法登录，可稍后恢复。',
        confirmText: action, confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.rejectUser(u.id)
            uni.showToast({ title: '已' + action, icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          }
        },
      })
    },
    openNew() { this.creating = true; this.form = { login: '', name: '', password: '', active: true } },
    closeNew() { this.creating = false },
    async doCreate() {
      if (this.saving) return
      const login = this.form.login.trim()
      if (login.length < 3) { uni.showToast({ title: '用户名至少 3 位', icon: 'none' }); return }
      if (this.form.password.length < 6) { uni.showToast({ title: '密码至少 6 位', icon: 'none' }); return }
      this.saving = true
      try {
        await api.createUserAccount({
          login, name: this.form.name.trim(), password: this.form.password,
          status: this.form.active ? 'active' : 'pending',
        })
        uni.showToast({ title: '已创建', icon: 'none' })
        this.creating = false
        this.load(false)
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { this.saving = false }
    },

    back() { uni.navigateBack() },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 44rpx; color: $primary; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.user-search { display: flex; align-items: center; gap: 12rpx; margin: 4rpx 6rpx 12rpx;
  min-height: 68rpx; padding: 0 16rpx; background: $surface-press; border-radius: $radius-sm; }
.user-search image { width: 30rpx; height: 30rpx; }
.user-search input { flex: 1; min-width: 0; font-size: 26rpx; color: $ink; }
.search-submit { margin: 0; padding: 0; font-size: 25rpx; background: transparent; color: $primary; }
.search-submit::after { border: 0; }
.segment { display: flex; flex-direction: row; background: $surface-2; border-radius: $radius-sm; padding: 5rpx; margin: 4rpx 6rpx 12rpx; }
.segment__item { flex: 1; height: 56rpx; border-radius: $radius-xs; display: flex; align-items: center; justify-content: center; }
.segment__item--on { background: $surface; box-shadow: 0 2rpx 8rpx rgba(15,23,42,.08); }
.segment__text { font-size: 25rpx; color: $text-dim; display: flex; flex-direction: row; align-items: center; }
.segment__text--on { color: $ink; font-weight: 600; }
.segment__dot { margin-left: 8rpx; background: $like; color: #fff; font-size: 18rpx;
  min-width: 28rpx; height: 28rpx; border-radius: $radius-sm; padding: 0 6rpx;
  display: flex; align-items: center; justify-content: center; }

.body { flex: 1; height: 0; }
.body__inner { padding: 20rpx 24rpx; }

.state { padding: 100rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 22rpx; }
.state__text { font-size: 26rpx; color: $text-faint; text-align: center; }
.state__btn { padding: 14rpx 40rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 25rpx; color: $primary; }

.card { display: flex; flex-direction: row; gap: 20rpx; align-items: flex-start;
  background: $surface; border: 1rpx solid $border; border-radius: $radius-lg; padding: 26rpx 24rpx; margin-bottom: 16rpx; }
.card__avatar { width: 84rpx; height: 84rpx; border-radius: $radius-md; background: $avatar-empty; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center; }
.card__letter { font-size: 38rpx; font-weight: 700; color: #fff; }
.card__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.card__top { display: flex; flex-direction: row; align-items: center; gap: 14rpx; }
.card__name { font-size: 29rpx; font-weight: 600; color: $ink; }
.card__login { font-size: 23rpx; color: $text-faint; }
.card__time { font-size: 21rpx; color: $text-mute; }

.badge { padding: 4rpx 14rpx; border-radius: $radius-pill; }
.badge__text { font-size: 19rpx; }
.badge--pending { background: rgba(245, 158, 11, .14); }
.badge--pending .badge__text { color: $warn; }
.badge--active { background: rgba(22, 163, 74, .14); }
.badge--active .badge__text { color: $ok; }
.badge--rejected { background: rgba(148, 163, 184, .18); }
.badge--rejected .badge__text { color: $text-dim; }

.card__acts { display: flex; flex-direction: row; gap: 14rpx; margin-top: 14rpx; }
.act { padding: 12rpx 34rpx; border-radius: $radius-sm; }
.act--press { opacity: .7; }
.act--approve { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); }
.act--reject { background: $surface-2; }
.act__text { font-size: 24rpx; font-weight: 600; }
.act__text--approve { color: $primary; }
.act__text--reject { color: $text-dim; }

.footer { padding: 20rpx 0; text-align: center; }
.footer__text { font-size: 22rpx; color: $text-faint; }

/* 新建账号面板 */
.mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4); z-index: 200; }
.sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 201; background: $surface-elev;
  border-top-left-radius: 26rpx; border-top-right-radius: 26rpx; padding: 0 30rpx 30rpx;
  animation: sheetIn .25s ease both; }
@keyframes sheetIn { from { transform: translateY(100%); } to { transform: translateY(0); } }
.sheet__head { display: flex; flex-direction: row; align-items: center; padding: 26rpx 0 20rpx; }
.sheet__cancel { font-size: 27rpx; color: $text-faint; }
.sheet__title { flex: 1; text-align: center; font-size: 29rpx; font-weight: 600; color: $ink; }
.sheet__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.label { display: block; font-size: 23rpx; color: $text-dim; margin: 18rpx 2rpx 10rpx; }
.input { height: 88rpx; background: $surface-2; border-radius: $radius-md; padding: 0 24rpx; font-size: 27rpx; color: $ink; }
.ph { color: $text-faint; }
.opt-row { display: flex; flex-direction: row; align-items: center; margin-top: 24rpx; }
.opt-row__main { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.opt-row__title { font-size: 26rpx; font-weight: 600; color: $ink; }
.opt-row__sub { font-size: 21rpx; color: $text-faint; }
</style>
