<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <text class="topbar__title">通讯录</text>
        <view class="icon-btn" hover-class="icon-btn--press" :hover-stay-time="60" @click="goAddFriend">
          <image class="icon-btn__svg" :src="plusIcon" mode="widthFix" />
        </view>
      </view>
    </view>

    <scroll-view class="list" scroll-y
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="list__inner">

        <!-- 新的朋友 -->
        <view class="entry" hover-class="entry--press" :hover-stay-time="60" @click="goAddFriend">
          <view class="entry__icon entry__icon--new"><image class="entry__icon-img" :src="ic('user-plus', '#f43f5e')" mode="widthFix" /></view>
          <text class="entry__title">新的朋友</text>
          <view v-if="requests > 0" class="entry__badge"><text class="entry__badge-text">{{ requests }}</text></view>
          <text class="entry__arrow">›</text>
        </view>

        <text class="group-label">好友{{ friends.length ? ' · ' + friends.length : '' }}</text>

        <template v-if="loading && !friends.length">
          <view class="group">
            <view v-for="i in 4" :key="'sk'+i" class="row">
              <view class="sk sk--avatar"></view>
              <view class="sk sk--name"></view>
            </view>
          </view>
        </template>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!friends.length" class="state">
          <image class="state__icon-img" :src="ic('contacts')" mode="widthFix" />
          <text class="state__text">还没有好友，点右上角 ＋ 添加</text>
        </view>

        <view v-else class="group">
          <view v-for="f in friends" :key="f.login" class="row" hover-class="row--press" :hover-stay-time="60" @click="openProfile(f)">
            <image v-if="f.avatarUrl" class="avatar" :src="fullUrl(f.avatarUrl)" mode="aspectFill" />
            <view v-else class="avatar avatar--empty"><text class="avatar__letter">{{ initial(f.name) }}</text></view>
            <view class="row__mid">
              <text class="row__name">{{ f.name }}</text>
              <text v-if="f.bio" class="row__bio">{{ f.bio }}</text>
            </view>
          </view>
        </view>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <tab-bar active="contacts" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { store, setRequests } from '../../utils/store.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return { friends: [], loading: false, refreshing: false, error: '', statusBarHeight: 20 }
  },
  computed: {
    requests() { return store.requests },
    plusIcon() { return iconUri('plus', '#2563eb') },
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() { startNotify(); this.load() },
  methods: {
    ic(name, color) { return iconUri(name, color || '#cbd5e1') },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        this.friends = await api.social.contacts() || []
        // 顺手更新一下待处理请求红点（进页面就刷，不必等轮询）
        try { const r = await api.social.requests(); setRequests(r.length) } catch (e) {}
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false; this.refreshing = false
      }
    },
    onRefresh() { this.refreshing = true; this.load() },
    openProfile(f) { uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(f.login) }) },
    goAddFriend() { uni.navigateTo({ url: '/pages/add-friend/add-friend' }) },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 32rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 0 18rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: #18212f; }
.icon-btn { width: 72rpx; height: 72rpx; border-radius: 50%; background: rgba(37, 99, 235, .1);
  display: flex; align-items: center; justify-content: center; }
.icon-btn--press { opacity: .6; }
.icon-btn__svg { width: 40rpx; height: 40rpx; }

.list { flex: 1; height: 0; }
.list__inner { padding: 20rpx 24rpx 0; }

.entry { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; padding: 24rpx 28rpx; }
.entry--press { background: #f8fafc; }
.entry__icon { width: 76rpx; height: 76rpx; border-radius: 18rpx; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.entry__icon--new { background: rgba(245, 63, 94, .12); }
.entry__icon-img { width: 38rpx; height: 38rpx; }
.entry__title { flex: 1; font-size: 29rpx; font-weight: 500; color: #18212f; }
.entry__badge { min-width: 34rpx; height: 34rpx; padding: 0 10rpx; border-radius: 17rpx; background: #f43f5e;
  display: flex; align-items: center; justify-content: center; }
.entry__badge-text { font-size: 21rpx; color: #fff; font-weight: 600; }
.entry__arrow { font-size: 40rpx; color: #cbd3dd; margin-left: 8rpx; }

.group-label { display: block; font-size: 23rpx; color: #94a3b8; margin: 32rpx 8rpx 14rpx; }
.group { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; overflow: hidden; }

.row { display: flex; flex-direction: row; align-items: center; gap: 22rpx;
  padding: 22rpx 28rpx; border-bottom: 1rpx solid #f1f4f8; }
.row:last-child { border-bottom: none; }
.row--press { background: #f8fafc; }
.avatar { width: 84rpx; height: 84rpx; border-radius: 18rpx; background: #eef1f6; flex-shrink: 0; }
.avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.avatar__letter { font-size: 38rpx; font-weight: 700; color: #fff; }
.row__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.row__name { font-size: 29rpx; font-weight: 600; color: #18212f;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row__bio { font-size: 23rpx; color: #94a3b8;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #94a3b8; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 26rpx; color: #2563eb; }

.sk { background: #eef1f6; border-radius: 8rpx; }
.sk--avatar { width: 84rpx; height: 84rpx; border-radius: 18rpx; flex-shrink: 0; }
.sk--name { width: 44%; height: 28rpx; }
.group .row .sk--name { margin: 0; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
