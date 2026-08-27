<template>
  <view class="page">
    <!-- 背景动效：几团缓慢漂浮的渐变光斑 -->
    <view class="bg">
      <view class="blob blob--1"></view>
      <view class="blob blob--2"></view>
      <view class="blob blob--3"></view>
    </view>

    <view :style="{ height: statusBarHeight + 'px' }"></view>

    <view class="content">
      <view class="hero">
        <view class="logo">
          <view class="logo__glow"></view>
          <text class="logo__text">Z</text>
        </view>
        <text class="hero__title">Z-BLOG</text>
        <text class="hero__sub">连接你的博客与好友</text>
      </view>

      <view class="card">
        <view class="field" :class="{ 'field--on': focusField === 'server' }">
          <image class="field__icon" :src="fieldIcon('server')" mode="widthFix" />
          <input
            class="field__input"
            v-model="server"
            placeholder="服务器地址，如 192.168.1.5:8080"
            placeholder-class="ph"
            :disabled="loading"
            confirm-type="next"
            @focus="focusField = 'server'"
            @blur="focusField = ''"
            @confirm="focusUser = true" />
        </view>

        <view class="field" :class="{ 'field--on': focusField === 'username' }">
          <image class="field__icon" :src="fieldIcon('username')" mode="widthFix" />
          <input
            class="field__input"
            v-model="username"
            placeholder="用户名"
            placeholder-class="ph"
            :disabled="loading"
            :focus="focusUser"
            confirm-type="next"
            @focus="focusField = 'username'"
            @blur="focusField = ''" />
        </view>

        <view class="field field--last" :class="{ 'field--on': focusField === 'password' }">
          <image class="field__icon" :src="fieldIcon('password')" mode="widthFix" />
          <input
            class="field__input"
            v-model="password"
            placeholder="密码"
            placeholder-class="ph"
            password
            :disabled="loading"
            confirm-type="go"
            @focus="focusField = 'password'"
            @blur="focusField = ''"
            @confirm="submit" />
        </view>

        <view v-if="error" class="error">
          <text class="error__text">{{ error }}</text>
        </view>

        <view
          class="btn"
          :class="{ 'btn--disabled': loading }"
          hover-class="btn--press"
          :hover-stay-time="60"
          @click="submit">
          <view class="btn__shine"></view>
          <text class="btn__text">{{ loading ? '登录中…' : '登 录' }}</text>
        </view>
      </view>

      <view class="tip">
        <text class="tip__text">还没设过密码？在服务器上执行</text>
        <text class="tip__code">java -jar zblog-server.jar --set-password</text>
      </view>
    </view>
  </view>
</template>

<script>
import { login, getServer, isLoggedIn } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      server:   '',
      username: '',
      password: '',
      error:    '',
      loading:  false,
      focusUser: false,
      focusField: '',
      statusBarHeight: 20,
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.server = getServer()
    if (isLoggedIn()) uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
  },
  methods: {
    fieldIcon(key) {
      const map = { server: 'server', username: 'user', password: 'lock' }
      return iconUri(map[key], this.focusField === key ? '#2563eb' : '#9aa7b8')
    },
    async submit() {
      if (this.loading) return

      this.error = ''
      if (!this.server.trim())   { this.error = '请填写服务器地址'; return }
      if (!this.username.trim()) { this.error = '请填写用户名';     return }
      if (!this.password)        { this.error = '请填写密码';       return }

      this.loading = true
      try {
        await login(this.server, this.username.trim(), this.password)
        this.password = ''
        startNotify()
        uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
      } catch (e) {
        this.error = e.message
      } finally {
        this.loading = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.page {
  position: relative;
  min-height: 100vh;
  background: linear-gradient(165deg, #eaf0ff 0%, #f4f6f9 42%, #eef5ff 100%);
  padding: 0 48rpx;
  overflow: hidden;
}

/* ── 背景光斑 ─────────────────────────────────────────── */
.bg { position: fixed; left: 0; top: 0; right: 0; bottom: 0; z-index: 0; overflow: hidden; }
.blob {
  position: absolute; border-radius: 50%;
  filter: blur(60rpx);
  opacity: .55;
}
.blob--1 {
  width: 460rpx; height: 460rpx; top: -120rpx; right: -120rpx;
  background: radial-gradient(circle at 30% 30%, #6ea8fe, #2563eb);
  animation: float1 9s ease-in-out infinite;
}
.blob--2 {
  width: 380rpx; height: 380rpx; top: 380rpx; left: -140rpx;
  background: radial-gradient(circle at 30% 30%, #a78bfa, #7c3aed);
  opacity: .38;
  animation: float2 11s ease-in-out infinite;
}
.blob--3 {
  width: 300rpx; height: 300rpx; bottom: -80rpx; right: 40rpx;
  background: radial-gradient(circle at 30% 30%, #67e8f9, #06b6d4);
  opacity: .32;
  animation: float1 13s ease-in-out infinite reverse;
}
@keyframes float1 {
  0%, 100% { transform: translateY(0) scale(1); }
  50%      { transform: translateY(40rpx) scale(1.08); }
}
@keyframes float2 {
  0%, 100% { transform: translate(0, 0) scale(1); }
  50%      { transform: translate(30rpx, -30rpx) scale(1.1); }
}

.content { position: relative; z-index: 1; }

/* ── 头部 ─────────────────────────────────────────────── */
.hero {
  padding: 96rpx 0 56rpx;
  display: flex; flex-direction: column; align-items: center;
  animation: fadeUp .6s ease both;
}
.logo {
  position: relative;
  width: 128rpx; height: 128rpx; border-radius: 34rpx;
  background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
  box-shadow: 0 16rpx 40rpx rgba(37, 99, 235, .4);
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 30rpx;
  animation: logoFloat 4s ease-in-out infinite;
}
.logo__glow {
  position: absolute; left: -20rpx; top: -20rpx; right: -20rpx; bottom: -20rpx;
  border-radius: 44rpx;
  background: radial-gradient(circle, rgba(59, 130, 246, .5), transparent 70%);
  animation: glow 3s ease-in-out infinite;
}
.logo__text {
  position: relative; z-index: 1;
  font-size: 66rpx; font-weight: 700; color: #fff;
  font-family: Georgia, serif; line-height: 1;
}
.hero__title { font-size: 46rpx; font-weight: 800; color: #18212f; letter-spacing: 2rpx; }
.hero__sub   { font-size: 26rpx; color: #64748b; margin-top: 12rpx; }

/* ── 表单卡片 ─────────────────────────────────────────── */
.card {
  background: rgba(255, 255, 255, .82);
  /* #ifdef H5 */
  backdrop-filter: saturate(180%) blur(16rpx);
  /* #endif */
  border-radius: 32rpx;
  border: 1rpx solid rgba(255, 255, 255, .9);
  box-shadow: 0 20rpx 60rpx rgba(37, 99, 235, .12);
  padding: 44rpx 36rpx 40rpx;
  animation: fadeUp .6s ease .12s both;
}

.field {
  display: flex; flex-direction: row; align-items: center; gap: 18rpx;
  height: 96rpx;
  background: #f4f6fb;
  border: 2rpx solid transparent;
  border-radius: 20rpx;
  padding: 0 24rpx;
  margin-bottom: 24rpx;
  transition: border-color .2s, background-color .2s, box-shadow .2s;
}
.field--last { margin-bottom: 28rpx; }
.field--on {
  background: #fff;
  border-color: #2563eb;
  box-shadow: 0 6rpx 20rpx rgba(37, 99, 235, .14);
}
.field__icon { width: 40rpx; height: 40rpx; flex-shrink: 0; }
.field__input { flex: 1; height: 96rpx; font-size: 29rpx; color: #18212f; }
.ph { color: #9aa7b8; }

.error {
  background: rgba(220, 38, 38, .08);
  border-radius: 14rpx;
  padding: 18rpx 22rpx;
  margin-bottom: 26rpx;
  animation: shake .4s ease;
}
.error__text { font-size: 25rpx; color: #dc2626; line-height: 1.5; }

.btn {
  position: relative;
  height: 98rpx; border-radius: 22rpx;
  background: linear-gradient(120deg, #3b82f6 0%, #2563eb 50%, #1d4ed8 100%);
  box-shadow: 0 12rpx 30rpx rgba(37, 99, 235, .36);
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
}
.btn--press    { transform: scale(.98); opacity: .92; }
.btn--disabled { opacity: .6; }
.btn__shine {
  position: absolute; top: 0; left: -60%; width: 40%; height: 100%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .5), transparent);
  animation: shine 2.8s ease-in-out infinite;
}
.btn__text { position: relative; z-index: 1; font-size: 32rpx; font-weight: 600; color: #fff; letter-spacing: 4rpx; }

/* ── 底部提示 ─────────────────────────────────────────── */
.tip {
  margin-top: 44rpx; padding-bottom: 60rpx;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
  animation: fadeUp .6s ease .24s both;
}
.tip__text { font-size: 23rpx; color: #94a3b8; }
.tip__code {
  font-size: 22rpx; color: #475569;
  background: rgba(255, 255, 255, .7); border: 1rpx solid #e4e8ee;
  border-radius: 10rpx; padding: 8rpx 18rpx;
  font-family: Consolas, Monaco, monospace;
}

/* ── 关键帧 ───────────────────────────────────────────── */
@keyframes fadeUp {
  from { opacity: 0; transform: translateY(36rpx); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes logoFloat {
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(-14rpx); }
}
@keyframes glow {
  0%, 100% { opacity: .5; transform: scale(1); }
  50%      { opacity: .85; transform: scale(1.08); }
}
@keyframes shine {
  0%   { left: -60%; }
  60%  { left: 130%; }
  100% { left: 130%; }
}
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25%      { transform: translateX(-8rpx); }
  75%      { transform: translateX(8rpx); }
}
</style>
