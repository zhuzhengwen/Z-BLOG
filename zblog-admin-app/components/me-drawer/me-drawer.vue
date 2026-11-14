<template>
  <view v-if="open" class="drawer">
    <view class="drawer__mask" @click="$emit('close')" @touchmove.stop.prevent="noop"></view>
    <view class="drawer__panel" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="drawer__header">
        <text>我的</text>
        <button class="drawer__close" role="button" tabindex="0" aria-label="关闭"
          @click="$emit('close')" @keydown.enter.prevent="$emit('close')" @keydown.space.prevent="$emit('close')">
          <image :src="$icon('x', 'dim')" mode="aspectFit" />
        </button>
      </view>
      <button class="row row--profile" role="button" tabindex="0" aria-label="个人资料"
        @click="openProfile" @keydown.enter.prevent="openProfile" @keydown.space.prevent="openProfile">
        <image v-if="avatarUrl" class="avatar" :src="avatarUrl" mode="aspectFill" />
        <view v-else class="avatar avatar--empty"><text>{{ initial }}</text></view>
        <view class="identity"><text class="identity__name">{{ name }}</text><text class="identity__sub">个人资料</text></view>
        <image class="chevron" :src="$icon('chevron-right', 'dim')" mode="aspectFit" />
      </button>
      <button class="row" role="button" tabindex="0"
        @click="openSettings" @keydown.enter.prevent="openSettings" @keydown.space.prevent="openSettings">
        <image class="row__icon" :src="$icon('settings', 'dim')" mode="aspectFit" />
        <text class="row__label">设置</text>
        <image class="chevron" :src="$icon('chevron-right', 'dim')" mode="aspectFit" />
      </button>
    </view>
  </view>
</template>

<script>
import { getServer, getLogin } from '../../utils/auth.js'
import { meState, loadMe } from '../../utils/me.js'
import { initialOf } from '../../utils/avatar.js'

export default {
  props: { open: Boolean },
  data() { return { statusBarHeight: 0 } },
  computed: {
    name() { return meState.profile.name || getLogin() || '未登录' },
    initial() { return initialOf(this.name) },
    avatarUrl() {
      const url = meState.profile.avatarUrl
      return !url || /^https?:\/\//i.test(url) ? url : getServer().replace(/\/$/, '') + url
    },
  },
  watch: { open(value) { if (value) loadMe() } },
  mounted() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0 },
  methods: {
    noop() {},
    openProfile() { this.go('/pages/profile/profile') },
    openSettings() { this.go('/pages/settings/settings') },
    go(url) {
      this.$emit('close')
      uni.navigateTo({ url })
    },
  },
}
</script>

<style lang="scss" scoped>
.drawer { position: fixed; inset: 0; z-index: 900; }
.drawer__mask { position: absolute; inset: 0; background: $scrim; }
.drawer__panel { position: absolute; top: 0; bottom: 0; left: 0; width: 82%; max-width: 340px;
  padding: 0 32rpx; background: $surface; box-sizing: border-box; overflow-y: auto; }
.drawer__header { display: flex; justify-content: space-between; align-items: center;
  padding: 24rpx 0 16rpx; font-size: 38rpx; font-weight: 600; color: $ink; }
.drawer__close, .row { background: transparent; color: $ink; }
.drawer__close { display: flex; align-items: center; justify-content: center; width: 80rpx; height: 80rpx; padding: 0; margin: 0; }
.drawer__close image, .row__icon { width: 36rpx; height: 36rpx; flex-shrink: 0; }
.drawer__close::after, .row::after { border: 0; }
.row { display: flex; align-items: center; gap: 17rpx; min-height: 90rpx; margin: 0; width: 100%;
  padding: 0; font-size: 28rpx; font-weight: 400; border-radius: 0; text-align: left; line-height: 1.4; }
.row--profile { padding: 15rpx 0 24rpx; border-bottom: 1rpx solid $hairline; }
.row__label, .identity { flex: 1; min-width: 0; }
.identity__name, .identity__sub { display: block; }
.identity__name { font-size: 32rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.identity__sub { font-size: 23rpx; color: $text-dim; }
.avatar { width: 82rpx; height: 82rpx; border-radius: 50%; flex-shrink: 0; }
.avatar--empty { display: flex; align-items: center; justify-content: center; background: $surface-2; color: $text-dim; }
.chevron { width: 27rpx; height: 27rpx; flex-shrink: 0; }
</style>
