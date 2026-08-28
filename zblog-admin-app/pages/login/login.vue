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
      <!-- 头部：登录时大一点，注册时收紧一点，给多出来的输入框腾地方 -->
      <view class="hero" :class="{ 'hero--compact': !isLogin }">
        <view class="logo">
          <view class="logo__glow"></view>
          <image class="logo__img" :src="logo" mode="widthFix" />
        </view>
        <text class="hero__title">z-chat</text>
        <text class="hero__sub">{{ isLogin ? '连接你的博客与好友' : '创建账号，加入这个小站' }}</text>
      </view>

      <view class="card">
        <!-- 登录 / 注册 切换 -->
        <view class="tabs">
          <view class="tabs__item" :class="{ 'tabs__item--on': isLogin }" @click="switchMode('login')">
            <text class="tabs__text" :class="{ 'tabs__text--on': isLogin }">登录</text>
          </view>
          <view class="tabs__item" :class="{ 'tabs__item--on': !isLogin }" @click="switchMode('register')">
            <text class="tabs__text" :class="{ 'tabs__text--on': !isLogin }">注册</text>
          </view>
        </view>

        <!-- 用户名 -->
        <view class="field" :class="{ 'field--on': focusField === 'username' }">
          <image class="field__icon" :src="fieldIcon('username', 'user')" mode="widthFix" />
          <input
            class="field__input"
            v-model="username"
            :placeholder="isLogin ? '用户名' : '用户名（小写字母/数字，3~32 位）'"
            placeholder-class="ph"
            :disabled="loading"
            confirm-type="next"
            @focus="focusField = 'username'"
            @blur="focusField = ''" />
        </view>

        <!-- 昵称（仅注册） -->
        <view v-if="!isLogin" class="field" :class="{ 'field--on': focusField === 'nickname' }">
          <image class="field__icon" :src="fieldIcon('nickname', 'user-plus')" mode="widthFix" />
          <input
            class="field__input"
            v-model="nickname"
            placeholder="昵称（选填，显示在博客上）"
            placeholder-class="ph"
            :disabled="loading"
            confirm-type="next"
            @focus="focusField = 'nickname'"
            @blur="focusField = ''" />
        </view>

        <!-- 密码 -->
        <view class="field" :class="{ 'field--on': focusField === 'password', 'field--last': isLogin }">
          <image class="field__icon" :src="fieldIcon('password', 'lock')" mode="widthFix" />
          <input
            class="field__input"
            v-model="password"
            :placeholder="isLogin ? '密码' : '密码（至少 6 位）'"
            placeholder-class="ph"
            password
            :disabled="loading"
            :confirm-type="isLogin ? 'go' : 'next'"
            @focus="focusField = 'password'"
            @blur="focusField = ''"
            @confirm="isLogin && submit()" />
        </view>

        <!-- 确认密码（仅注册） -->
        <view v-if="!isLogin" class="field field--last" :class="{ 'field--on': focusField === 'confirm' }">
          <image class="field__icon" :src="fieldIcon('confirm', 'lock')" mode="widthFix" />
          <input
            class="field__input"
            v-model="confirmPassword"
            placeholder="再输一次密码"
            placeholder-class="ph"
            password
            :disabled="loading"
            confirm-type="go"
            @focus="focusField = 'confirm'"
            @blur="focusField = ''"
            @confirm="submit" />
        </view>

        <view v-if="error" class="error">
          <text class="error__text">{{ error }}</text>
        </view>

        <!-- 注册说明 -->
        <view v-if="!isLogin && !error" class="notice">
          <text class="notice__text">注册后需站长审核通过才能登录</text>
        </view>

        <view
          class="btn"
          :class="{ 'btn--disabled': loading }"
          hover-class="btn--press"
          :hover-stay-time="60"
          @click="submit">
          <view class="btn__shine"></view>
          <text class="btn__text">{{ btnLabel }}</text>
        </view>

        <!-- 模式切换链接 -->
        <view class="switch-line">
          <text class="switch-line__text">{{ isLogin ? '还没有账号？' : '已有账号？' }}</text>
          <text class="switch-line__link" @click="switchMode(isLogin ? 'register' : 'login')">
            {{ isLogin ? '立即注册' : '返回登录' }}
          </text>
        </view>
      </view>

      <view class="tip">
        <text class="tip__ver">z-chat v{{ version }}</text>
      </view>
    </view>
  </view>
</template>

<script>
import { login, register, isLoggedIn, DEFAULT_SERVER } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri, zChatLogo } from '../../utils/icons.js'
import { appVersion } from '../../utils/version.js'

export default {
  data() {
    return {
      mode:     'login',      // 'login' | 'register'
      username: '',
      nickname: '',
      password: '',
      confirmPassword: '',
      error:    '',
      loading:  false,
      focusField: '',
      statusBarHeight: 20,
      logo:    zChatLogo(),
      version: appVersion(),
    }
  },
  computed: {
    isLogin() { return this.mode === 'login' },
    btnLabel() {
      if (this.loading) return this.isLogin ? '登录中…' : '注册中…'
      return this.isLogin ? '登 录' : '注 册'
    },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    if (isLoggedIn()) uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
  },
  methods: {
    fieldIcon(key, name) {
      return iconUri(name, this.focusField === key ? '#2563eb' : '#9aa7b8')
    },

    switchMode(m) {
      if (this.loading || this.mode === m) return
      this.mode = m
      this.error = ''
      this.password = ''
      this.confirmPassword = ''
      this.focusField = ''
    },

    submit() {
      if (this.loading) return
      if (this.isLogin) this.doLogin()
      else this.doRegister()
    },

    async doLogin() {
      this.error = ''
      if (!this.username.trim()) { this.error = '请填写用户名'; return }
      if (!this.password)        { this.error = '请填写密码';   return }

      this.loading = true
      try {
        await login(DEFAULT_SERVER, this.username.trim(), this.password)
        this.password = ''
        startNotify()
        uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
      } catch (e) {
        this.error = e.message
      } finally {
        this.loading = false
      }
    },

    async doRegister() {
      this.error = ''
      const user = this.username.trim()
      if (!user)                          { this.error = '请填写用户名'; return }
      if (user.length < 3)                { this.error = '用户名至少 3 位'; return }
      if (!this.password)                 { this.error = '请填写密码'; return }
      if (this.password.length < 6)       { this.error = '密码至少 6 位'; return }
      if (this.password !== this.confirmPassword) { this.error = '两次输入的密码不一致'; return }

      this.loading = true
      try {
        const res = await register(DEFAULT_SERVER, user, this.password, this.nickname.trim())
        const msg = (res && res.message) || '注册成功，等站长审核通过后就能登录了'
        uni.showModal({
          title: '注册成功',
          content: msg,
          showCancel: false,
          confirmText: '去登录',
          success: () => {
            // 切回登录页并把用户名带过去，密码留空重填
            this.mode = 'login'
            this.password = ''
            this.confirmPassword = ''
            this.nickname = ''
            this.error = ''
          },
        })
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

.content { position: relative; z-index: 1; padding-bottom: 60rpx; }

/* ── 头部 ─────────────────────────────────────────────── */
.hero {
  padding: 90rpx 0 48rpx;
  display: flex; flex-direction: column; align-items: center;
  animation: fadeUp .6s ease both;
  transition: padding .3s ease;
}
.hero--compact { padding: 56rpx 0 34rpx; }
.logo {
  position: relative;
  width: 140rpx; height: 140rpx;
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 30rpx;
  animation: logoFloat 4s ease-in-out infinite;
}
.logo__glow {
  position: absolute; left: -14rpx; top: -6rpx; right: -14rpx; bottom: -22rpx;
  border-radius: 48rpx;
  background: radial-gradient(circle, rgba(59, 130, 246, .5), transparent 70%);
  animation: glow 3s ease-in-out infinite;
}
.logo__img {
  position: relative; z-index: 1;
  width: 140rpx; height: 140rpx; border-radius: 36rpx;
  box-shadow: 0 16rpx 40rpx rgba(37, 99, 235, .4);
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
  padding: 36rpx 36rpx 40rpx;
  animation: fadeUp .6s ease .12s both;
}

/* 登录 / 注册 切换 */
.tabs {
  display: flex; flex-direction: row;
  background: #eef2f7; border-radius: 18rpx;
  padding: 6rpx; margin-bottom: 34rpx;
}
.tabs__item {
  flex: 1; height: 68rpx; border-radius: 14rpx;
  display: flex; align-items: center; justify-content: center;
}
.tabs__item--on {
  background: #fff;
  box-shadow: 0 4rpx 14rpx rgba(37, 99, 235, .14);
}
.tabs__text { font-size: 28rpx; color: #64748b; font-weight: 500; }
.tabs__text--on { color: #2563eb; font-weight: 700; }

.field {
  display: flex; flex-direction: row; align-items: center; gap: 18rpx;
  height: 96rpx;
  background: #f4f6fb;
  border: 2rpx solid transparent;
  border-radius: 20rpx;
  padding: 0 24rpx;
  margin-bottom: 22rpx;
  transition: border-color .2s, background-color .2s, box-shadow .2s;
}
.field--last { margin-bottom: 0; }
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
  margin-top: 24rpx;
  animation: shake .4s ease;
}
.error__text { font-size: 25rpx; color: #dc2626; line-height: 1.5; }

.notice {
  background: rgba(37, 99, 235, .07);
  border-radius: 14rpx;
  padding: 16rpx 22rpx;
  margin-top: 24rpx;
}
.notice__text { font-size: 23rpx; color: #2563eb; line-height: 1.5; }

.btn {
  position: relative;
  height: 98rpx; border-radius: 22rpx;
  background: linear-gradient(120deg, #3b82f6 0%, #2563eb 50%, #1d4ed8 100%);
  box-shadow: 0 12rpx 30rpx rgba(37, 99, 235, .36);
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
  margin-top: 32rpx;
}
.btn--press    { transform: scale(.98); opacity: .92; }
.btn--disabled { opacity: .6; }
.btn__shine {
  position: absolute; top: 0; left: -60%; width: 40%; height: 100%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .5), transparent);
  animation: shine 2.8s ease-in-out infinite;
}
.btn__text { position: relative; z-index: 1; font-size: 32rpx; font-weight: 600; color: #fff; letter-spacing: 4rpx; }

/* 模式切换链接 */
.switch-line {
  display: flex; flex-direction: row; align-items: center; justify-content: center;
  margin-top: 28rpx;
}
.switch-line__text { font-size: 25rpx; color: #94a3b8; }
.switch-line__link { font-size: 25rpx; color: #2563eb; font-weight: 600; padding: 8rpx; }

/* ── 底部提示 ─────────────────────────────────────────── */
.tip {
  margin-top: 40rpx;
  display: flex; flex-direction: column; align-items: center;
  animation: fadeUp .6s ease .24s both;
}
.tip__ver {
  font-size: 23rpx; color: #94a3b8; letter-spacing: 1rpx;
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
