<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <scroll-view class="body" scroll-y>
      <view class="shell">
        <text class="title">我的</text>
        <button class="profile" role="button" tabindex="0" aria-label="个人资料" hover-class="row--press"
          @click="openProfile" @keydown.enter.prevent="openProfile" @keydown.space.prevent="openProfile">
          <image v-if="profile.avatarUrl" class="profile__avatar" :src="fullUrl(profile.avatarUrl)" mode="aspectFill" />
          <view v-else class="profile__avatar profile__avatar--empty"><text>{{ initial }}</text></view>
          <view class="profile__text">
            <text class="profile__name">{{ displayName }}</text>
            <text v-if="profile.name && login && profile.name !== login" class="profile__sub">@{{ login }}</text>
            <text v-else class="profile__sub">个人资料</text>
          </view>
          <image class="chevron" :src="$icon('chevron-right', 'dim')" mode="aspectFit" />
        </button>
        <button class="row" role="button" tabindex="0" hover-class="row--press"
          @click="openSettings" @keydown.enter.prevent="openSettings" @keydown.space.prevent="openSettings">
          <image class="row__icon" :src="$icon('settings', 'dim')" mode="aspectFit" />
          <text>设置</text>
          <image class="chevron" :src="$icon('chevron-right', 'dim')" mode="aspectFit" />
        </button>
        <button class="row row--exit" role="button" tabindex="0" hover-class="row--press"
          @click="confirmLogout" @keydown.enter.prevent="confirmLogout" @keydown.space.prevent="confirmLogout">
          <image class="row__icon" :src="$icon('log-out', 'danger')" mode="aspectFit" />
          <text>退出登录</text>
        </button>
      </view>
    </scroll-view>
    <tab-bar active="me" />
  </view>
</template>

<script>
import { getServer, getLogin, isLoggedIn, logout } from '../../utils/auth.js'
import { resetNotify } from '../../utils/notify.js'
import { clearMe, loadMe, meState } from '../../utils/me.js'
import { initialOf } from '../../utils/avatar.js'

export default {
  data() { return { statusBarHeight: 0 } },
  computed: {
    profile() { return meState.profile },
    login() { return this.profile.login || getLogin() },
    displayName() { return this.profile.name || this.login || '未登录' },
    initial() { return initialOf(this.displayName) },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0
  },
  onShow() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    loadMe(true)
  },
  methods: {
    fullUrl(url) { return /^https?:\/\//i.test(url) ? url : getServer().replace(/\/$/, '') + url },
    openProfile() { uni.navigateTo({ url: '/pages/profile/profile' }) },
    openSettings() { uni.navigateTo({ url: '/pages/settings/settings' }) },
    confirmLogout() {
      uni.showModal({
        title: '退出登录', content: '退出后需要重新输入账号密码。',
        confirmText: '退出', confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          clearMe()
          resetNotify()
          await logout()
          uni.reLaunch({ url: '/pages/login/login' })
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; background: $surface; }
.body { flex: 1; min-height: 0; height: 0; }
.shell { max-width: 500px; margin: 0 auto; padding: 44rpx 38rpx calc(148rpx + env(safe-area-inset-bottom)); }
.title { display: block; margin: 0 0 36rpx; color: $ink; font-size: 48rpx; font-weight: 600; line-height: 1.2; }
.profile, .row { display: flex; align-items: center; gap: 22rpx; width: 100%; margin: 0; padding: 0;
  background: transparent; border-radius: 0; font-weight: 400; text-align: left; line-height: 1.4; color: $ink; }
.profile::after, .row::after { border: 0; }
.profile:focus-visible, .row:focus-visible { outline: 2px solid $primary; outline-offset: -2px; }
.profile { padding: 16rpx 0 34rpx; border-bottom: 1rpx solid $hairline; }
.profile__avatar { width: 100rpx; height: 100rpx; border-radius: 50%; flex-shrink: 0; }
.profile__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: $surface-2; color: $text-dim; font-size: 38rpx; font-weight: 500; }
.profile__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5rpx; }
.profile__name { font-size: 37rpx; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile__sub { color: $text-dim; font-size: 24rpx; }
.row { min-height: 102rpx; font-size: 29rpx; }
.row + .row { border-top: 1rpx solid $hairline; }
.row > text { flex: 1; }
.row__icon { width: 38rpx; height: 38rpx; flex-shrink: 0; }
.chevron { width: 31rpx; height: 31rpx; flex-shrink: 0; }
.row--exit { color: $danger; }
.row--press { opacity: .65; }
</style>
