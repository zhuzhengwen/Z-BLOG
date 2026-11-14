<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="header">
      <button class="back" role="button" tabindex="0" aria-label="返回" hover-class="back--press"
        @click="back" @keydown.enter.prevent="back" @keydown.space.prevent="back">
        <image :src="$icon('arrow-left', 'ink')" mode="aspectFit" />
      </button>
      <text class="title">{{ reading ? reading.title : app.title }}</text>
    </view>

    <reading-feed v-if="reading" :mode="reading.reading" />
    <scroll-view v-else class="body" scroll-y>
      <view class="shell">
        <view v-if="app.owner && role !== 'owner'" class="state">
          <text>{{ role === 'loading' ? '加载中…' : role === 'error' ? '暂时无法获取站点权限' : '站点设置仅对站长开放' }}</text>
          <button v-if="role === 'error'" class="retry" role="button" tabindex="0"
            @click="loadRole" @keydown.enter.prevent="loadRole" @keydown.space.prevent="loadRole">重试</button>
        </view>
        <template v-else>
          <view v-for="(section, index) in sections" :key="index" class="section">
            <text v-if="section.title" class="section__title">{{ section.title }}</text>
            <app-grid :items="section.items" :tone="app.tone" @open="openAppFeature(app, $event)" />
          </view>
        </template>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { isLoggedIn } from '../../utils/auth.js'
import { APPS, openAppFeature } from '../../utils/app-launcher.js'

export default {
  data() { return { app: APPS[0], reading: null, role: 'loading', statusBarHeight: 0 } },
  computed: {
    sections() {
      return this.app.sections.map(section => ({
        ...section, items: section.items.filter(item => !item.owner || this.role === 'owner'),
      }))
    },
  },
  onLoad(query = {}) {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0
    this.app = APPS.find(app => app.id === query.app) || APPS[0]
    this.reading = query.reading && this.app.sections
      .reduce((items, section) => items.concat(section.items), [])
      .find(item => item.reading === query.reading)
    if (!this.reading && (this.app.id === 'blog' || this.app.owner)) this.loadRole()
  },
  methods: {
    openAppFeature,
    async loadRole() {
      this.role = 'loading'
      try {
        const { user } = await api.whoami()
        this.role = user && user.owner ? 'owner' : 'member'
      } catch (_) {
        this.role = 'error'
      }
    },
    back() {
      uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/home' }) })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; background: $surface; }
.header { display: flex; width: 100%; max-width: 576px; box-sizing: border-box; margin: 0 auto;
  align-items: center; gap: 16rpx; padding: 26rpx 28rpx 18rpx; }
.back { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 88rpx;
  height: 88rpx; margin: 0; padding: 0; background: transparent; border-radius: 50%; }
.back::after, .retry::after { border: 0; }
.back--press { background: $surface-press; }
.back image { width: 40rpx; height: 40rpx; }
.title { color: $ink; font-size: 42rpx; font-weight: 600; line-height: 1.2; }
.body { flex: 1; min-height: 0; height: 0; }
.shell { max-width: 500px; margin: 0 auto; padding: 22rpx 38rpx calc(48rpx + env(safe-area-inset-bottom)); }
.section + .section { margin-top: 42rpx; padding-top: 27rpx; border-top: 1rpx solid $hairline; }
.section__title { display: block; color: $text-dim; font-size: 25rpx; margin-bottom: 16rpx; }
.state { padding-top: 60rpx; text-align: center; color: $text-dim; font-size: 27rpx; }
.retry { margin-top: 20rpx; width: fit-content; font-size: 26rpx; background: $surface-press; color: $ink; }
</style>
