<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">添加好友</text>
        <view class="nav-btn"></view>
      </view>
      <view class="search">
        <image class="search__icon-img" :src="ic('search', $tone('faint'))" mode="widthFix" />
        <input class="search__input" v-model="keyword" placeholder="搜索用户名或昵称" placeholder-class="ph"
          confirm-type="search" @input="onKeyword" @confirm="doSearch" />
        <text v-if="keyword" class="search__clear" @click="clearKeyword">✕</text>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <!-- 待处理的好友请求（无搜索时才显示） -->
        <block v-if="!keyword.trim() && pending.length">
          <text class="group-label">新的朋友</text>
          <view class="group">
            <view v-for="p in pending" :key="p.requestId" class="req">
              <image v-if="p.avatarUrl" class="avatar" :src="fullUrl(p.avatarUrl)" mode="aspectFill" />
              <view v-else class="avatar avatar--empty" :style="{ background: avatarBg(p.login) }"><text class="avatar__letter">{{ initial(p.name) }}</text></view>
              <view class="req__mid">
                <text class="req__name">{{ p.name }}</text>
                <text class="req__hint">请求加你为好友</text>
              </view>
              <view class="req__btns">
                <view class="btn btn--ghost" hover-class="btn--press" :hover-stay-time="60" @click="reject(p)"><text class="btn__text btn__text--ghost">拒绝</text></view>
                <view class="btn btn--primary" hover-class="btn--press" :hover-stay-time="60" @click="accept(p)"><text class="btn__text btn__text--primary">接受</text></view>
              </view>
            </view>
          </view>
        </block>

        <!-- 搜索结果 -->
        <block v-if="keyword.trim()">
          <text class="group-label">搜索结果</text>
          <view v-if="searching" class="tip"><text class="tip__text">搜索中…</text></view>
          <view v-else-if="!results.length" class="tip"><text class="tip__text">没有找到「{{ keyword.trim() }}」</text></view>
          <view v-else class="group">
            <view v-for="u in results" :key="u.login" class="row" hover-class="row--press" :hover-stay-time="60" @click="openProfile(u)">
              <image v-if="u.avatarUrl" class="avatar" :src="fullUrl(u.avatarUrl)" mode="aspectFill" />
              <view v-else class="avatar avatar--empty" :style="{ background: avatarBg(u.login) }"><text class="avatar__letter">{{ initial(u.name) }}</text></view>
              <view class="row__mid">
                <text class="row__name">{{ u.name }}</text>
                <text class="row__login">@{{ u.login }}</text>
              </view>
              <view class="row__action" @click.stop>
                <text v-if="u.relation === 'self'" class="tag tag--dim">自己</text>
                <text v-else-if="u.relation === 'friend'" class="tag tag--ok">已是好友</text>
                <text v-else-if="u.relation === 'pending_out'" class="tag tag--dim">待通过</text>
                <view v-else-if="u.relation === 'pending_in'" class="btn btn--primary" hover-class="btn--press" @click="acceptByLogin(u)"><text class="btn__text btn__text--primary">接受</text></view>
                <view v-else class="btn btn--primary" hover-class="btn--press" @click="add(u)"><text class="btn__text btn__text--primary">加好友</text></view>
              </view>
            </view>
          </view>
        </block>

        <view v-if="!keyword.trim() && !pending.length" class="state">
          <image class="state__icon-img" :src="ic('search')" mode="widthFix" />
          <text class="state__text">搜索用户名或昵称，找到想加的人</text>
        </view>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { setRequests } from '../../utils/store.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

export default {
  data() {
    return { keyword: '', results: [], pending: [], searching: false, statusBarHeight: 20 }
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() { this.loadPending() },
  methods: {
    avatarBg,
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async loadPending() {
      try {
        this.pending = await api.social.requests() || []
        setRequests(this.pending.length)
      } catch (e) { /* 不关键 */ }
    },
    onKeyword() {
      clearTimeout(this._t)
      this._t = setTimeout(() => this.doSearch(), 350)
    },
    clearKeyword() { this.keyword = ''; this.results = [] },
    async doSearch() {
      const q = this.keyword.trim()
      if (!q) { this.results = []; return }
      this.searching = true
      try {
        this.results = await api.social.searchUsers(q) || []
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.searching = false
      }
    },
    async add(u) {
      try {
        await api.social.addFriend(u.login)
        u.relation = 'pending_out'
        uni.showToast({ title: '已发送申请', icon: 'none' })
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    async accept(p) {
      try {
        await api.social.accept(p.requestId)
        uni.showToast({ title: '已添加', icon: 'none' })
        this.loadPending()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    async acceptByLogin(u) {
      if (!u.requestId) { this.add(u); return }
      try {
        await api.social.accept(u.requestId)
        u.relation = 'friend'
        uni.showToast({ title: '已添加', icon: 'none' })
        this.loadPending()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    async reject(p) {
      try {
        await api.social.reject(p.requestId)
        this.loadPending()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    openProfile(u) {
      if (u.relation === 'self') return
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(u.login) })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx 18rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.search { display: flex; flex-direction: row; align-items: center; gap: 14rpx;
  background: $surface-2; border-radius: $radius-md; padding: 0 22rpx; height: 72rpx; margin: 0 12rpx; }
.search__icon-img { width: 34rpx; height: 34rpx; flex-shrink: 0; }
.search__input { flex: 1; font-size: 28rpx; color: $ink; }
.search__clear { font-size: 26rpx; color: $text-faint; padding: 0 6rpx; }
.ph { color: $text-faint; }

.body { flex: 1; height: 0; }
.body__inner { padding: 20rpx 24rpx; }

.group-label { display: block; font-size: 23rpx; color: $text-faint; margin: 20rpx 8rpx 14rpx; }
.group { background: $surface; border: 1rpx solid $border; border-radius: $radius-lg; overflow: hidden; }

.avatar { width: 84rpx; height: 84rpx; border-radius: $radius-md; background: $avatar-empty; flex-shrink: 0; }
.avatar--empty { display: flex; align-items: center; justify-content: center; }
.avatar__letter { font-size: 38rpx; font-weight: 700; color: #fff; }

.req { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  padding: 22rpx 24rpx; border-bottom: 1rpx solid $surface-2; }
.req:last-child { border-bottom: none; }
.req__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.req__name { font-size: 28rpx; font-weight: 600; color: $ink; }
.req__hint { font-size: 22rpx; color: $text-faint; }
.req__btns { display: flex; flex-direction: row; gap: 12rpx; flex-shrink: 0; }

.row { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  padding: 20rpx 24rpx; border-bottom: 1rpx solid $surface-2; }
.row:last-child { border-bottom: none; }
.row--press { background: $surface-press; }
.row__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.row__name { font-size: 28rpx; font-weight: 600; color: $ink;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row__login { font-size: 22rpx; color: $text-faint; }
.row__action { flex-shrink: 0; }

.btn { padding: 12rpx 28rpx; border-radius: $radius-pill; display: flex; align-items: center; justify-content: center; }
.btn--press { opacity: .8; }
.btn--primary { background: linear-gradient(135deg, $primary 0%, $primary-deep 100%);
  box-shadow: 0 6rpx 16rpx rgba(58, 72, 184, .28); }
.btn--ghost { background: $surface-2; border: 1rpx solid $border; }
.btn__text { font-size: 24rpx; font-weight: 600; }
.btn__text--primary { color: $on-primary; }
.btn__text--ghost { color: $text-dim; }

.tag { font-size: 23rpx; padding: 8rpx 20rpx; border-radius: $radius-pill; }
.tag--ok { color: $ok; background: rgba(22, 163, 74, .1); }
.tag--dim { color: $text-faint; background: $surface-2; }

.tip { padding: 40rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: $text-faint; }

.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
</style>
