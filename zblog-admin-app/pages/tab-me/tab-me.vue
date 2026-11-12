<template>
  <view class="page">
    <view class="top" :style="{ paddingTop: statusBarHeight + 'px' }">
      <text class="top__eyebrow">个人空间</text>
      <text class="top__title">我的</text>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">
        <view class="profile" hover-class="row--press" @click="go('/pages/profile/profile')">
          <image v-if="profile.avatarUrl" class="profile__avatar" :src="fullUrl(profile.avatarUrl)" mode="aspectFill" />
          <view v-else class="profile__avatar profile__avatar--empty" :style="{ background: avatarBg(login) }"><text>{{ initial }}</text></view>
          <view class="profile__text"><text class="profile__name">{{ profile.name || login || '未登录' }}</text><text class="profile__login">@{{ login }}</text></view>
          <image class="row__chevron" :src="icon('chevron-right', $tone('faint'))" mode="aspectFit" />
        </view>
        <text v-if="profile.bio" class="bio">{{ profile.bio }}</text>

        <view class="section">
          <text class="section__title">账号</text>
          <view class="row" hover-class="row--press" @click="go('/pages/profile/profile')"><image :src="icon('user', $tone('dim'))" mode="aspectFit" /><text>个人资料</text><image class="row__chevron" :src="icon('chevron-right', $tone('faint'))" mode="aspectFit" /></view>
          <view class="row" hover-class="row--press" @click="go('/pages/settings/settings')"><image :src="icon('settings', $tone('dim'))" mode="aspectFit" /><text>设置与连接</text><image class="row__chevron" :src="icon('chevron-right', $tone('faint'))" mode="aspectFit" /></view>
        </view>

        <view v-if="owner" class="section">
          <text class="section__title">站点</text>
          <view class="row" hover-class="row--press" @click="go('/pages/apps/apps')"><image :src="icon('grid', $tone('dim'))" mode="aspectFit" /><text>应用管理</text><image class="row__chevron" :src="icon('chevron-right', $tone('faint'))" mode="aspectFit" /></view>
          <view class="row" hover-class="row--press" @click="go('/pages/site-settings/site-settings')"><image :src="icon('settings', $tone('dim'))" mode="aspectFit" /><text>站点设置</text><image class="row__chevron" :src="icon('chevron-right', $tone('faint'))" mode="aspectFit" /></view>
        </view>

        <view class="section section--exit"><view class="row" hover-class="row--press" @click="confirmLogout"><image :src="icon('log-out', $tone('danger'))" mode="aspectFit" /><text class="row__danger">退出登录</text></view></view>
        <view class="tabbar-space"></view>
      </view>
    </scroll-view>
    <tab-bar active="me" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer, getLogin, logout } from '../../utils/auth.js'
import { resetNotify } from '../../utils/notify.js'
import { clearMe } from '../../utils/me.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg } from '../../utils/avatar.js'

export default {
  data() { return { profile: {}, login: '', owner: false, statusBarHeight: 20, loadedAt: 0 } },
  computed: { initial() { return (this.profile.name || this.login || '?').charAt(0).toUpperCase() } },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = getLogin()
    this.load()
  },
  onShow() { if (Date.now() - this.loadedAt > 60000) this.load() },
  methods: {
    avatarBg,
    icon: iconUri,
    fullUrl(url) { return /^https?:\/\//i.test(url) ? url : getServer().replace(/\/$/, '') + url },
    async load() {
      this.loadedAt = Date.now()
      const [profile, who] = await Promise.all([api.getMyProfile().catch(() => null), api.whoami().catch(() => null)])
      if (profile) { this.profile = profile; this.login = profile.login || this.login }
      if (who) this.owner = !!(who.user && who.user.owner)
    },
    go(url) { uni.navigateTo({ url, fail: () => uni.showToast({ title: '请更新 App 后再试', icon: 'none' }) }) },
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
.page { height: 100vh; display: flex; flex-direction: column; background: $surface; }
.top { flex-shrink: 0; display: flex; flex-direction: column; gap: 6rpx; padding: 38rpx 36rpx 30rpx; background: $surface; }
.top__eyebrow { font-size: 23rpx; color: $text-faint; }
.top__title { font-size: 48rpx; font-weight: 600; color: $ink; line-height: 1.2; }
.body { flex: 1; height: 0; }
.body__inner { padding: 0 36rpx; }
.profile { display: flex; align-items: center; gap: 22rpx; padding: 16rpx 0 28rpx; border-bottom: 1rpx solid $hairline; }
.profile__avatar { width: 104rpx; height: 104rpx; border-radius: 50%; flex-shrink: 0; }
.profile__avatar--empty { display: flex; align-items: center; justify-content: center; }
.profile__avatar--empty text { color: #fff; font-size: 40rpx; font-weight: 500; }
.profile__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.profile__name { font-size: 34rpx; color: $ink; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile__login { font-size: 23rpx; color: $text-faint; }
.bio { display: block; padding-top: 18rpx; color: $text-dim; font-size: 26rpx; line-height: 1.6; }
.section { margin-top: 44rpx; }
.section__title { display: block; margin-bottom: 12rpx; color: $text-faint; font-size: 23rpx; }
.row { height: 98rpx; display: flex; align-items: center; gap: 20rpx; border-bottom: 1rpx solid $hairline; }
.row--press { opacity: .55; }
.row image { width: 36rpx; height: 36rpx; }
.row text { flex: 1; color: $ink; font-size: 28rpx; }
.row .row__chevron { width: 28rpx; height: 28rpx; }
.row .row__danger { color: $danger; }
.section--exit { margin-top: 48rpx; }
.tabbar-space { height: calc(132rpx + env(safe-area-inset-bottom)); }
</style>
