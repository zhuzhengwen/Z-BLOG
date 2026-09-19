<template>
  <view class="appbar" :class="{ 'appbar--floating': floating }" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="appbar__row">
      <!-- 头像：点开左侧「我的」抽屉 -->
      <view class="appbar__ava-wrap" hover-class="appbar__ava-wrap--press" :hover-stay-time="60" @click="onAvatar">
        <image v-if="avatarUrl" class="appbar__ava" :src="avatarUrl" mode="aspectFill" />
        <view v-else class="appbar__ava appbar__ava--empty" :style="{ background: avatarBg(seed) }"><text class="appbar__letter">{{ initial }}</text></view>
      </view>

      <!-- 昵称 + 在线状态·网络 -->
      <view class="appbar__id" @click="onAvatar">
        <text class="appbar__name">{{ name }}</text>
        <view class="appbar__status">
          <view class="appbar__dot" :class="{ 'appbar__dot--off': !online }"></view>
          <text class="appbar__status-text">{{ statusText }}</text>
        </view>
      </view>

      <!-- 右侧动作区：各页把自己的按钮塞进来（消息/通讯录的「＋」等） -->
      <view class="appbar__actions"><slot name="actions"></slot></view>
    </view>
  </view>
</template>

<script>
import { getServer, getLogin } from '../../utils/auth.js'
import { meState, loadMe } from '../../utils/me.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

const NET_LABEL = {
  wifi: 'WiFi', '2g': '2G', '3g': '3G', '4g': '4G', '5g': '5G',
  ethernet: '有线', unknown: '在线', none: '无网络',
}

export default {
  name: 'AppHeader',
  props: {
    // 浮在封面大图上时用：透明底、白字，固定在顶部
    floating: { type: Boolean, default: false },
  },
  data() {
    return { statusBarHeight: 20, net: 'unknown' }
  },
  computed: {
    profile() { return meState.profile || {} },
    name() { return this.profile.name || getLogin() || '未登录' },
    // 占位头像的身份色种子：用账号而不是昵称，改名了颜色也不会跟着变
    seed() { return getLogin() || '' },
    initial() { return (this.profile.name || getLogin() || '?').charAt(0).toUpperCase() },
    avatarUrl() {
      const u = this.profile.avatarUrl
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    online() { return this.net !== 'none' },
    statusText() {
      if (!this.online) return '离线'
      return '在线 · ' + (NET_LABEL[this.net] || '在线')
    },
  },
  mounted() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    // 资料：缓存新鲜就直接读，凉了才拉
    loadMe()
    // 网络类型 + 后续变化
    uni.getNetworkType({ success: (r) => { this.net = r.networkType || 'unknown' } })
    this._onNet = (r) => { this.net = r.networkType || 'unknown' }
    uni.onNetworkStatusChange(this._onNet)
  },
  beforeDestroy() {
    if (this._onNet && uni.offNetworkStatusChange) uni.offNetworkStatusChange(this._onNet)
  },
  methods: {
    avatarBg,
    onAvatar() { this.$emit('avatar') },
  },
}
</script>

<style lang="scss" scoped>
.appbar { background: $surface; flex-shrink: 0; border-bottom: 1rpx solid $hairline; }
.appbar__row {
  display: flex; flex-direction: row; align-items: center;
  padding: 12rpx 28rpx 16rpx; gap: 20rpx;
}

/* 头像外面不套环：原先是「品牌渐变垫底 + 头像自己一圈白边」，而品牌色是墨黑，
   在浅色界面上看就是头像被一道黑边框住，像加了个描边贴纸。头像本身就是圆的，
   不需要外框来交代形状。浮层版另说（见下面），那里压在封面大图上才需要分离。 */
.appbar__ava-wrap {
  width: 84rpx; height: 84rpx; border-radius: 50%; flex-shrink: 0;
  transition: transform $dur-fast $ease-out;
}
.appbar__ava-wrap--press { transform: scale(.94); }
.appbar__ava { width: 100%; height: 100%; border-radius: 50%; background: $avatar-empty; display: block; box-sizing: border-box; }
.appbar__ava--empty { display: flex; align-items: center; justify-content: center; }
.appbar__letter { font-size: 36rpx; font-weight: 700; color: #fff; }

.appbar__id { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.appbar__name { font-size: 34rpx; font-weight: 700; color: $ink; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.appbar__status { display: flex; flex-direction: row; align-items: center; gap: 10rpx; }
.appbar__dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: $online; box-shadow: 0 0 0 3rpx rgba(var(--c-online-rgb, 34, 197, 94), .18); }
.appbar__dot--off { background: $text-mute; box-shadow: none; }
.appbar__status-text { font-size: 23rpx; color: $text-faint; }

.appbar__actions { flex-shrink: 0; display: flex; flex-direction: row; align-items: center; gap: 12rpx; }

/* ── 浮层版：盖在朋友圈封面大图上，透明底 + 白字 + 顶部压暗，保证可读。
   用 absolute 贴在封面顶部，随封面一起滚走，避免滚动后白字压在白卡上看不清 ── */
.appbar--floating {
  position: absolute; top: 0; left: 0; right: 0; z-index: 6;
  background: linear-gradient(180deg, rgba(0,0,0,.34) 0%, rgba(0,0,0,0) 100%);
  border-bottom: 0;
}
.appbar--floating .appbar__name { color: #fff; text-shadow: 0 1rpx 6rpx rgba(0,0,0,.35); }
.appbar--floating .appbar__status-text { color: rgba(255,255,255,.9); text-shadow: 0 1rpx 4rpx rgba(0,0,0,.3); }
/* 浮层版压在封面照片上：头像和背景可能撞色，给一圈半透明白环把它托出来。
   白的，不是品牌黑 —— 深色环在照片上只会糊成一团。 */
.appbar--floating .appbar__ava-wrap { padding: 2rpx; background: rgba(255,255,255,.75); }
.appbar--floating .appbar__dot { box-shadow: 0 0 0 3rpx rgba(255,255,255,.25); }
</style>
