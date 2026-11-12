<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="back" hover-class="back--press" @click="back"><image :src="ic('arrow-left', $ink)" mode="aspectFit" /></view>
        <text class="topbar__title">消息</text>
        <view class="icon-btn" hover-class="icon-btn--press" :hover-stay-time="60" @click="goAddFriend">
          <image class="icon-btn__svg" :src="plusIcon" mode="aspectFit" />
        </view>
      </view>
    </view>

    <scroll-view class="list" scroll-y
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="list__inner">

        <template v-if="loading && !convs.length">
          <view v-for="i in 5" :key="'sk'+i" class="row">
            <view class="sk sk--avatar"></view>
            <view class="row__mid">
              <view class="sk sk--name"></view>
              <view class="sk sk--line"></view>
            </view>
          </view>
        </template>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!convs.length" class="state">
          <image class="state__icon-img" :src="ic('inbox')" mode="widthFix" />
          <text class="state__text">还没有消息，去通讯录找好友聊聊吧</text>
        </view>

        <template v-else>
          <view v-for="c in convs" :key="c.login" class="row" hover-class="row--press" :hover-stay-time="60" @click="openChat(c)">
            <view class="avatar-wrap">
              <image v-if="c.avatarUrl" class="avatar" :src="fullUrl(c.avatarUrl)" mode="aspectFill" />
              <view v-else class="avatar avatar--empty" :style="{ background: avatarBg(c.login) }"><text class="avatar__letter">{{ initial(c.name) }}</text></view>
              <view v-if="c.unread > 0" class="badge"><text class="badge__text">{{ c.unread > 99 ? '99+' : c.unread }}</text></view>
            </view>
            <view class="row__mid">
              <view class="row__top">
                <text class="row__name">{{ c.name }}</text>
                <text class="row__time">{{ relative(c.lastAt) }}</text>
              </view>
              <text class="row__preview">{{ c.lastMine ? '我: ' : '' }}{{ previewBody(c.lastBody) }}</text>
            </view>
          </view>
        </template>

      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { relativeDate } from '../../utils/format.js'
import { getServer } from '../../utils/auth.js'
import { setUnread } from '../../utils/store.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

export default {
  data() {
    return { convs: [], loading: false, refreshing: false, error: '', statusBarHeight: 20 }
  },
  computed: {
    plusIcon() { return iconUri('plus', this.$ink) },
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() { startNotify(); this.load() },
  methods: {
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    relative(iso) { return relativeDate(iso) },
    initial(name) { return initialOf(name) },
    avatarBg,
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        const list = await api.social.conversations()
        this.convs = list || []
        setUnread(this.convs.reduce((n, c) => n + (c.unread || 0), 0))
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false; this.refreshing = false
      }
    },
    previewBody(body) {
      if (!body) return ''
      if (body === '[shake]') return '[窗口抖动]'
      if (body.startsWith('[img]')) return '[图片]'
      return body
    },
    onRefresh() { this.refreshing = true; this.load() },
    openChat(c) {
      uni.navigateTo({ url: '/pages/chat/chat?login=' + encodeURIComponent(c.login) + '&name=' + encodeURIComponent(c.name) })
    },
    goAddFriend() { uni.navigateTo({ url: '/pages/add-friend/add-friend' }) },
    back() {
      const pages = getCurrentPages()
      if (pages.length > 1) uni.navigateBack()
      else uni.reLaunch({ url: '/pages/home/home' })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }
.topbar { flex-shrink: 0; padding: 0 24rpx; background: $surface; border-bottom: 1rpx solid $hairline; }
.topbar__row { height: 104rpx; display: flex; align-items: center; gap: 20rpx; }
.topbar__title { flex: 1; font-size: 34rpx; font-weight: 600; color: $ink; }
.back { width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; }
.back image { width: 36rpx; height: 36rpx; }
.back--press { opacity: .55; }

/* 顶栏动作按钮：淡主色圆底 + 墨色图标。通讯录页用同一套，两个 tab 的顶栏
   才像一个 App 的两页，而不是两个人各做各的。 */
.icon-btn { width: 72rpx; height: 72rpx; border-radius: 50%; background: $primary-tint;
  transition: transform $dur-fast $ease-out;
  display: flex; align-items: center; justify-content: center; }
.icon-btn--press { transform: scale(.92); background: $surface-2; }
.icon-btn__svg { width: 40rpx; height: 40rpx; }

.list { flex: 1; height: 0; }
.list__inner { padding: 8rpx 0 0; }

/* 会话行：行与行之间一条内缩分隔线（缩到头像右侧，和微信一致）。
   画在「后一行的顶边」上（.row + .row），所以首行上方、末行下方都不会多出
   一条悬空的线；伪元素不占布局高度。 */
.row { position: relative; display: flex; flex-direction: row; align-items: center; gap: 22rpx;
  padding: 22rpx 32rpx; background: $surface; }
.row + .row::before { content: ""; position: absolute; left: 146rpx; right: 0; top: 0;
  height: 1rpx; background: $hairline; }
.row--press { background: $surface-press; }

.avatar-wrap { position: relative; width: 92rpx; height: 92rpx; flex-shrink: 0; }
.avatar { width: 92rpx; height: 92rpx; border-radius: $radius-lg; background: $avatar-empty; }
/* 底色由 avatarBg(login) 内联给：同一个人永远同一支色，列表才认得出人；
   这里只管居中，别再刷一层品牌色盖掉它。 */
.avatar--empty { display: flex; align-items: center; justify-content: center; }
.avatar__letter { font-size: 40rpx; font-weight: 700; color: #fff; }
.badge { position: absolute; top: -8rpx; right: -8rpx; min-width: 32rpx; height: 32rpx;
  padding: 0 8rpx; border-radius: $radius-md; background: $like; border: 2rpx solid $surface;
  display: flex; align-items: center; justify-content: center; }
.badge__text { font-size: 20rpx; color: #fff; font-weight: 600; line-height: 1; }

.row__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.row__top { display: flex; flex-direction: row; align-items: center; }
.row__name { flex: 1; font-size: 30rpx; font-weight: 600; color: $ink;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row__time { font-size: 22rpx; color: $text-faint; flex-shrink: 0; }
.row__preview { font-size: 25rpx; color: $text-faint;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.state { padding: 140rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

.sk { position: relative; overflow: hidden; background: $skeleton; border-radius: $radius-xs; }
.sk::after { content: ""; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent 0, $sheen 50%, transparent 100%);
  animation: skShimmer 1.4s ease-in-out infinite; }
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--avatar { width: 92rpx; height: 92rpx; border-radius: $radius-lg; flex-shrink: 0; }
.sk--name { width: 40%; height: 28rpx; margin-bottom: 14rpx; }
.sk--line { width: 70%; height: 22rpx; }

</style>
