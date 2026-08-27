<template>
  <view class="page">
    <!-- 顶部留白按状态栏高度撑开，避免内容顶到刘海里 -->
    <view :style="{ height: statusBarHeight + 'px' }"></view>

    <view class="hero">
      <view class="logo"><text class="logo__text">Z</text></view>
      <text class="hero__title">Z-BLOG 管理</text>
      <text class="hero__sub">在手机上写文章、改文章、传图片</text>
    </view>

    <view class="card">
      <view class="field">
        <text class="field__label">服务器地址</text>
        <input
          class="field__input"
          v-model="server"
          placeholder="192.168.1.5:8080"
          placeholder-class="ph"
          :disabled="loading"
          confirm-type="next"
          @confirm="focusUser = true" />
        <text class="field__hint">博客后端的地址；不写 http:// 会自动补上</text>
      </view>

      <view class="field">
        <text class="field__label">用户名</text>
        <input
          class="field__input"
          v-model="username"
          placeholder="站长账号"
          placeholder-class="ph"
          :disabled="loading"
          :focus="focusUser"
          confirm-type="next" />
      </view>

      <view class="field">
        <text class="field__label">密码</text>
        <input
          class="field__input"
          v-model="password"
          placeholder="登录密码"
          placeholder-class="ph"
          password
          :disabled="loading"
          confirm-type="go"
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
        <text class="btn__text">{{ loading ? '登录中…' : '登 录' }}</text>
      </view>
    </view>

    <view class="tip">
      <text class="tip__text">还没设过密码？在服务器上执行</text>
      <text class="tip__code">java -jar zblog-server.jar --set-password</text>
    </view>
  </view>
</template>

<script>
import { login, getServer, isLoggedIn } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'

export default {
  data() {
    return {
      server:   '',
      username: '',
      password: '',
      error:    '',
      loading:  false,
      focusUser: false,
      statusBarHeight: 20,
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    // 地址通常不变，回填上次用过的，省得每次手输
    this.server = getServer()

    if (isLoggedIn()) uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
  },
  methods: {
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
  min-height: 100vh;
  background: linear-gradient(170deg, #eef2fb 0%, #f4f6f9 45%, #f4f6f9 100%);
  padding: 0 48rpx;
}

/* ── 头部 ─────────────────────────────────────────────── */
.hero {
  padding: 90rpx 0 56rpx;
  display: flex; flex-direction: column; align-items: center;
}
.logo {
  width: 112rpx; height: 112rpx; border-radius: 30rpx;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  box-shadow: 0 12rpx 32rpx rgba(37, 99, 235, .32);
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 28rpx;
}
.logo__text {
  font-size: 58rpx; font-weight: 700; color: #fff;
  font-family: Georgia, serif; line-height: 1;
}
.hero__title { font-size: 40rpx; font-weight: 700; color: #18212f; }
.hero__sub   { font-size: 26rpx; color: #64748b; margin-top: 12rpx; }

/* ── 表单卡片 ─────────────────────────────────────────── */
.card {
  background: #fff;
  border-radius: 28rpx;
  border: 1rpx solid #e4e8ee;
  box-shadow: 0 8rpx 32rpx rgba(15, 23, 42, .06);
  padding: 40rpx 36rpx 36rpx;
}

.field { margin-bottom: 32rpx; }
.field__label {
  font-size: 25rpx; font-weight: 500; color: #64748b;
  display: block; margin-bottom: 14rpx;
}
.field__input {
  height: 92rpx;
  background: #f4f6f9;
  border: 1rpx solid #e4e8ee;
  border-radius: 18rpx;
  padding: 0 24rpx;
  font-size: 30rpx;
  color: #18212f;
}
.field__hint { font-size: 22rpx; color: #94a3b8; margin-top: 10rpx; display: block; }
.ph { color: #94a3b8; }

.error {
  background: rgba(220, 38, 38, .08);
  border-radius: 14rpx;
  padding: 18rpx 22rpx;
  margin-bottom: 26rpx;
}
.error__text { font-size: 25rpx; color: #dc2626; line-height: 1.5; }

.btn {
  height: 96rpx; border-radius: 20rpx;
  background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%);
  box-shadow: 0 8rpx 24rpx rgba(37, 99, 235, .3);
  display: flex; align-items: center; justify-content: center;
  margin-top: 8rpx;
}
.btn--press    { opacity: .85; }
.btn--disabled { opacity: .6; }
.btn__text { font-size: 31rpx; font-weight: 600; color: #fff; letter-spacing: 2rpx; }

/* ── 底部提示 ─────────────────────────────────────────── */
.tip {
  margin-top: 48rpx; padding-bottom: 60rpx;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
}
.tip__text { font-size: 23rpx; color: #94a3b8; }
.tip__code {
  font-size: 22rpx; color: #64748b;
  background: #eef1f6; border: 1rpx solid #e4e8ee;
  border-radius: 10rpx; padding: 8rpx 18rpx;
  font-family: Consolas, Monaco, monospace;
}
</style>
