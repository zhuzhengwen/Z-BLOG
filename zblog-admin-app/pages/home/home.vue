<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <scroll-view class="body" scroll-y>
      <view class="shell">
        <text class="title">应用</text>
        <app-grid v-if="!query" :items="apps" launcher @open="openApp" />
        <view class="search">
          <image :src="$icon('search', 'dim')" mode="aspectFit" />
          <input v-model="keyword" placeholder="搜索应用或功能" aria-label="搜索应用或功能" confirm-type="search" />
          <button v-if="keyword" class="text-button" role="button" tabindex="0"
            @click="keyword = ''" @keydown.enter.prevent="keyword = ''" @keydown.space.prevent="keyword = ''">清除</button>
        </view>
        <template v-if="query">
          <view v-for="app in results" :key="app.id" class="result">
            <button class="result__title" role="button" tabindex="0" @click="openApp(app)"
              @keydown.enter.prevent="openApp(app)" @keydown.space.prevent="openApp(app)">{{ app.title }} <text>›</text></button>
            <app-grid v-if="app.matches.length" :items="app.matches" :tone="app.tone" @open="openFeature(app, $event)" />
          </view>
          <text v-if="!results.length" class="empty">没有找到相关功能</text>
        </template>
      </view>
    </scroll-view>
    <tab-bar active="home" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { isLoggedIn } from '../../utils/auth.js'
import { APPS, appGroupUrl, openAppFeature } from '../../utils/app-launcher.js'

export default {
  data() { return { apps: APPS, keyword: '', owner: false, statusBarHeight: 0 } },
  computed: {
    query() { return this.keyword.trim() },
    results() {
      if (!this.query) return []
      return this.apps.map(app => {
        const appMatches = app.title.includes(this.query)
        const matches = (app.owner && !this.owner ? [] : app.sections.reduce((items, section) => items.concat(section.items), []))
          .filter(item => (!item.owner || this.owner) && (appMatches || item.title.includes(this.query)))
        return { ...app, matches, appMatches }
      }).filter(app => app.appMatches || app.matches.length)
    },
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0 },
  onShow() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    api.whoami().then(data => { this.owner = Boolean(data && data.user && data.user.owner) })
      .catch(() => { this.owner = false })
  },
  methods: {
    openApp(app) { uni.navigateTo({ url: app.route || appGroupUrl(app.id) }) },
    openFeature: openAppFeature,
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; background: $surface; }
.body { flex: 1; min-height: 0; height: 0; }
.shell { max-width: 500px; margin: 0 auto; padding: 44rpx 38rpx calc(148rpx + env(safe-area-inset-bottom)); }
.title { display: block; margin: 0 0 48rpx; color: $ink; font-size: 48rpx; font-weight: 600; line-height: 1.2; }
.search { display: flex; align-items: center; gap: 14rpx; min-height: 74rpx; margin: 34rpx 0 0;
  padding: 0 22rpx; border-radius: 16rpx; background: $surface-press; }
.search image { width: 32rpx; height: 32rpx; flex-shrink: 0; }
.search input { flex: 1; min-width: 0; color: $ink; font-size: 28rpx; }
.text-button, .result__title { background: transparent; color: $primary; font-weight: 400; }
.text-button::after, .result__title::after { border: 0; }
.text-button { font-size: 24rpx; margin: 0; padding: 0; }
.result { margin-top: 26rpx; }
.result__title { display: block; margin: 0 0 10rpx; padding: 10rpx 0; font-size: 28rpx;
  text-align: left; line-height: 1.4; color: $ink; font-weight: 500; }
.result__title text { color: $text-dim; }
.empty { display: block; margin-top: 50rpx; text-align: center; color: $text-dim; font-size: 26rpx; }
/* #ifdef H5 */
.search { min-height: 44px; }
/* #endif */
.search { box-shadow: inset 0 0 0 1rpx $hairline; }
.search:focus-within { box-shadow: inset 0 0 0 2rpx $primary; }
</style>
