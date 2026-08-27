<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <text class="topbar__title">朋友圈</text>
      </view>
    </view>

    <scroll-view class="list" scroll-y :lower-threshold="120"
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh" @scrolltolower="loadMore">
      <view class="list__inner">

        <template v-if="loading && !moments.length">
          <view v-for="i in 4" :key="'sk'+i" class="card">
            <view class="card__head"><view class="sk sk--avatar"></view><view class="sk sk--name"></view></view>
            <view class="sk sk--title"></view>
            <view class="sk sk--line"></view>
          </view>
        </template>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!moments.length" class="state">
          <image class="state__icon-img" :src="ic('moments')" mode="widthFix" />
          <text class="state__text">还没有动态。发布文章、或加些好友，你和他们的文章都会出现在这里</text>
        </view>

        <template v-else>
          <view v-for="m in moments" :key="m.authorLogin + '-' + m.number" class="card"
            hover-class="card--press" :hover-stay-time="60" @click="openPost(m)">
            <view class="card__head" @click.stop="openAuthor(m)">
              <image v-if="m.authorAvatar" class="card__avatar" :src="fullUrl(m.authorAvatar)" mode="aspectFill" />
              <view v-else class="card__avatar card__avatar--empty"><text class="card__letter">{{ initial(m.authorName) }}</text></view>
              <view class="card__who">
                <text class="card__author">{{ m.authorName }}</text>
                <text class="card__time">{{ relative(m.createdAt) }}</text>
              </view>
            </view>
            <text class="card__title">{{ m.title }}</text>
            <text v-if="m.excerpt" class="card__excerpt">{{ m.excerpt }}</text>

            <!-- 所属菜单 + 标签 -->
            <view v-if="(m.menuTitles && m.menuTitles.length) || (m.labels && m.labels.length)" class="card__tags">
              <text v-for="mt in m.menuTitles" :key="'mn'+mt" class="tag tag--menu">{{ mt }}</text>
              <text v-for="lb in m.labels" :key="'lb'+lb" class="tag tag--label"># {{ lb }}</text>
            </view>

            <view class="card__foot"><text class="card__foot-text">阅读全文 ›</text></view>
          </view>
          <view class="footer"><text class="footer__text">{{ hasMore ? (loadingMore ? '加载中…' : '') : '— 没有更多了 —' }}</text></view>
        </template>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <!-- 快速发文章 -->
    <view class="fab" hover-class="fab--press" :hover-stay-time="60" @click="createPost">
      <image class="fab__icon" :src="ic('plus', '#ffffff')" mode="widthFix" />
      <text class="fab__text">写文章</text>
    </view>

    <tab-bar active="moments" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { relativeDate } from '../../utils/format.js'
import { getServer } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'

const PER_PAGE = 20

export default {
  data() {
    return {
      moments: [], page: 1, hasMore: true,
      loading: false, loadingMore: false, refreshing: false, error: '', statusBarHeight: 20,
    }
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() { startNotify(); this.load() },
  methods: {
    ic(name, color) { return iconUri(name, color || '#cbd5e1') },
    relative(iso) { return relativeDate(iso) },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load(append = false) {
      if (append) this.loadingMore = true
      else { this.loading = true; this.error = '' }
      try {
        const next = append ? this.page + 1 : 1
        const items = await api.social.moments(next) || []
        this.page = next
        this.moments = append ? [...this.moments, ...items] : items
        this.hasMore = items.length >= PER_PAGE
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = this.loadingMore = this.refreshing = false
      }
    },
    onRefresh() { this.refreshing = true; this.load(false) },
    loadMore() { if (this.hasMore && !this.loading && !this.loadingMore) this.load(true) },
    openPost(m) {
      // App 内阅读全文：带上所属菜单，文章页也能显示
      const menus = (m.menuTitles || []).join(',')
      uni.navigateTo({ url: '/pages/article/article?number=' + m.number + '&menus=' + encodeURIComponent(menus) })
    },
    openAuthor(m) { uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(m.authorLogin) }) },
    createPost() { uni.navigateTo({ url: '/pages/editor/editor' }) },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 32rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 0 18rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: #18212f; }

.list { flex: 1; height: 0; }
.list__inner { padding: 20rpx 24rpx 0; }

.card { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; padding: 26rpx 28rpx;
  margin-bottom: 18rpx; box-shadow: 0 4rpx 18rpx rgba(15, 23, 42, .05);
  animation: cardIn .4s ease both; }
.card--press { background: #f8fafc; }
@keyframes cardIn {
  from { opacity: 0; transform: translateY(24rpx); }
  to   { opacity: 1; transform: translateY(0); }
}

.card__head { display: flex; flex-direction: row; align-items: center; gap: 16rpx; }
.card__avatar { width: 72rpx; height: 72rpx; border-radius: 16rpx; background: #eef1f6; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.card__letter { font-size: 34rpx; font-weight: 700; color: #fff; }
.card__who { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.card__author { font-size: 27rpx; font-weight: 600; color: #2563eb; }
.card__time { font-size: 21rpx; color: #94a3b8; }

.card__title { display: block; font-size: 31rpx; font-weight: 600; color: #18212f; line-height: 1.45; margin-top: 18rpx; }
.card__excerpt { display: block; font-size: 25rpx; color: #64748b; line-height: 1.6; margin-top: 12rpx;
  /* #ifndef APP-NVUE */
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  /* #endif */ }
.card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.tag { font-size: 21rpx; padding: 5rpx 16rpx; border-radius: 99rpx; }
.tag--menu { background: rgba(37, 99, 235, .1); color: #2563eb; font-weight: 500; }
.tag--label { background: #f1f4f8; color: #64748b; }

.card__foot { margin-top: 16rpx; }
.card__foot-text { font-size: 23rpx; color: #2563eb; }

.footer { padding: 24rpx 0 8rpx; text-align: center; }
.footer__text { font-size: 23rpx; color: #94a3b8; }

.state { padding: 140rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #94a3b8; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 26rpx; color: #2563eb; }

.sk { background: #eef1f6; border-radius: 8rpx; }
.sk--avatar { width: 72rpx; height: 72rpx; border-radius: 16rpx; }
.sk--name { width: 30%; height: 26rpx; align-self: center; }
.sk--title { width: 70%; height: 30rpx; margin: 20rpx 0 14rpx; }
.sk--line { width: 100%; height: 22rpx; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }

/* 快速发文悬浮按钮，浮在底部导航之上 */
.fab {
  position: fixed;
  right: 36rpx;
  bottom: calc(140rpx + env(safe-area-inset-bottom));
  height: 92rpx; border-radius: 46rpx; padding: 0 36rpx;
  background: linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%);
  box-shadow: 0 10rpx 30rpx rgba(37, 99, 235, .38);
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  z-index: 90;
}
.fab--press { opacity: .88; transform: scale(.97); }
.fab__icon { width: 34rpx; height: 34rpx; }
.fab__text { font-size: 28rpx; font-weight: 600; color: #fff; }
</style>
