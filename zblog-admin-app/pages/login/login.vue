<template>
  <view class="page">
    <view :style="{ height: statusBarHeight + 'px' }"></view>

    <view class="content">
      <text class="title">{{ isLogin ? '登录' : '注册账号' }}</text>

      <!-- 用户名 -->
      <view class="field-group" :class="{ 'field-group--on': focusField === 'username' }">
        <text class="field-label">用户名</text>
        <view class="field" :class="{ 'field--on': focusField === 'username' }">
          <view class="field__lead">
            <image class="field__icon" :src="fieldIcon('username', 'user')" mode="widthFix" />
          </view>
          <input
            class="field__input"
            v-model="username"
            :placeholder="isLogin ? '请输入用户名' : '小写字母/数字，3~32 位'"
            placeholder-class="ph"
            :disabled="loading"
            confirm-type="next"
            @focus="focusField = 'username'"
            @blur="focusField = ''" />
        </view>
      </view>

      <!-- 昵称（仅注册） -->
      <view v-if="!isLogin" class="field-group" :class="{ 'field-group--on': focusField === 'nickname' }">
        <text class="field-label">昵称</text>
        <view class="field" :class="{ 'field--on': focusField === 'nickname' }">
          <view class="field__lead">
            <image class="field__icon" :src="fieldIcon('nickname', 'user-plus')" mode="widthFix" />
          </view>
          <input
            class="field__input"
            v-model="nickname"
            placeholder="选填，会显示在博客上"
            placeholder-class="ph"
            :disabled="loading"
            confirm-type="next"
            @focus="focusField = 'nickname'"
            @blur="focusField = ''" />
        </view>
      </view>

      <!-- 密码 -->
      <view class="field-group" :class="{ 'field-group--on': focusField === 'password' }">
        <text class="field-label">密码</text>
        <view class="field" :class="{ 'field--on': focusField === 'password' }">
          <view class="field__lead">
            <image class="field__icon" :src="fieldIcon('password', 'lock')" mode="widthFix" />
          </view>
          <input
            class="field__input"
            v-model="password"
            :placeholder="isLogin ? '请输入密码' : '至少 6 位'"
            placeholder-class="ph"
            :password="!showPwd"
            :disabled="loading"
            :confirm-type="isLogin ? 'go' : 'next'"
            @focus="focusField = 'password'"
            @blur="focusField = ''"
            @confirm="isLogin && submit()" />
          <view class="field__eye" @click="showPwd = !showPwd">
            <image class="field__eye-icon" :src="eyeIcon(showPwd)" mode="widthFix" />
          </view>
        </view>
      </view>

      <!-- 确认密码（仅注册） -->
      <view v-if="!isLogin" class="field-group" :class="{ 'field-group--on': focusField === 'confirm' }">
        <text class="field-label">再输一次</text>
        <view class="field" :class="{ 'field--on': focusField === 'confirm' }">
          <view class="field__lead">
            <image class="field__icon" :src="fieldIcon('confirm', 'lock')" mode="widthFix" />
          </view>
          <input
            class="field__input"
            v-model="confirmPassword"
            placeholder="再输一次密码"
            placeholder-class="ph"
            :password="!showConfirm"
            :disabled="loading"
            confirm-type="go"
            @focus="focusField = 'confirm'"
            @blur="focusField = ''"
            @confirm="submit" />
          <view class="field__eye" @click="showConfirm = !showConfirm">
            <image class="field__eye-icon" :src="eyeIcon(showConfirm)" mode="widthFix" />
          </view>
        </view>
      </view>

      <!-- 报错 / 注册说明 -->
      <view v-if="error" class="tipline">
        <text class="tipline__err">{{ error }}</text>
      </view>
      <view v-else-if="!isLogin" class="tipline">
        <text class="tipline__hint">注册后需站长审核通过才能登录</text>
      </view>
      <view v-else class="tipline"></view>

      <!-- 深色实心按钮 -->
      <view
        class="btn"
        :class="{ 'btn--disabled': loading }"
        hover-class="btn--press"
        :hover-stay-time="60"
        @click="submit">
        <text class="btn__text">{{ btnLabel }}</text>
      </view>

      <!-- 模式切换 -->
      <view class="switch-line">
        <text class="switch-line__text">{{ isLogin ? '还没有账号？' : '已有账号？' }}</text>
        <text class="switch-line__link" @click="switchMode(isLogin ? 'register' : 'login')">
          {{ isLogin ? '立即注册' : '返回登录' }}
        </text>
      </view>

      <view class="tip">
        <view class="tip__row">
          <text class="tip__ver">墨语 v{{ version }}</text>
          <text class="tip__sep">·</text>
          <text class="tip__action" hover-class="tip__action--press" :hover-stay-time="60"
            @click="clearCache">清除缓存</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { login, register, isLoggedIn, DEFAULT_SERVER } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'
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
      showPwd:     false,
      showConfirm: false,
      statusBarHeight: 20,
      version: appVersion(),
    }
  },
  computed: {
    isLogin() { return this.mode === 'login' },
    btnLabel() {
      if (this.loading) return this.isLogin ? '登录中…' : '注册中…'
      return this.isLogin ? '立即登录' : '立即注册'
    },
  },
  onLoad() {
    // #ifndef H5
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    // #endif
    // #ifdef H5
    this.statusBarHeight = 0
    // #endif
    if (isLoggedIn()) uni.reLaunch({ url: '/pages/home/home' })
  },
  methods: {
    fieldIcon(key, name) {
      // 输入框图标：聚焦时高亮成登录按钮同一支蓝，非聚焦淡灰
      return iconUri(name, this.focusField === key ? this.$ink : this.$tone('faint'))
    },
    eyeIcon(on) {
      return iconUri(on ? 'eye' : 'eye-off', this.$tone('faint'))
    },

    /** 清除本地存储 —— 登录不上、卡在旧账号时的兜底出口 */
    clearCache() {
      uni.showModal({
        title: '清除缓存',
        content: '会清掉本地保存的登录态、草稿和主题设置。清完需要重新登录。',
        confirmText: '清除', confirmColor: this.$tone('danger'),
        success: ({ confirm }) => {
          if (!confirm) return
          try { uni.clearStorageSync() } catch (_) { /* 清不了就当没这按钮 */ }
          this.username = ''
          this.password = ''
          this.confirmPassword = ''
          this.nickname = ''
          this.error = ''
          uni.showToast({ title: '已清除', icon: 'none' })
        },
      })
    },

    switchMode(m) {
      if (this.loading || this.mode === m) return
      this.mode = m
      this.error = ''
      this.password = ''
      this.confirmPassword = ''
      this.showPwd = false
      this.showConfirm = false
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
        uni.reLaunch({ url: '/pages/home/home' })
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
/* ── 页面：白底黑字，视觉上跟系统 App 一致 ───────────── */
.page {
  position: relative;
  min-height: 100vh;
  background: $surface;
  padding: 0 56rpx 60rpx;
  overflow: hidden;
}

.content { max-width: 420px; margin: 0 auto; padding-top: 64rpx; }
.title { display: block; margin: 0 0 45rpx; font-size: 49rpx; font-weight: 400; color: $ink; }

/* ── 表单字段：label 挂在 input 左上角，作小标签用，跟输入框合成一整块 ── */
.field-group { margin-bottom: 26rpx; }
.field-label {
  display: block;
  font-size: 29rpx; font-weight: 500; color: $text-dim;
  padding: 0 8rpx 10rpx;
  letter-spacing: 0.5rpx;
}
/* 聚焦或已填时，把 label 抬亮到主蓝色，指示当前正在编辑哪个字段 */
.field-group--on .field-label { color: $primary; }

/* ── 输入框：浅灰底，聚焦时描边成主蓝。白底页面上不再用大投影 ─── */
.field {
  display: flex; flex-direction: row; align-items: center;
  height: 100rpx;
  background: $surface-press;
  border: 2rpx solid transparent;
  border-radius: $radius-lg;
  padding: 0 12rpx 0 0;
  transition: border-color .2s, background .2s, transform .2s;
}
.field--on {
  background: $surface;
  border-color: $primary;
  transform: translateY(-2rpx);
}
.field__lead {
  width: 88rpx; height: 100rpx;
  display: flex; align-items: center; justify-content: center;
  position: relative;
  flex-shrink: 0;
}
.field__lead::after {
  content: '';
  position: absolute; right: 0; top: 28rpx; bottom: 28rpx;
  width: 2rpx;
  background: $border;
}
.field__icon { width: 38rpx; height: 38rpx; }
.field__input {
  flex: 1; height: 100rpx;
  padding-left: 24rpx;
  font-size: 29rpx; color: $ink;
}
.ph { color: $text-faint; }
.field__eye {
  width: 72rpx; height: 100rpx;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.field__eye-icon { width: 40rpx; height: 40rpx; }

/* ── 提示行：报错 / 说明 / 占位 ───────────────────────── */
.tipline {
  min-height: 40rpx;
  padding: 6rpx 20rpx 0;
  display: flex; align-items: center;
}
.tipline__err  { font-size: 24rpx; color: $danger; }
.tipline__hint { font-size: 24rpx; color: $text-dim; }

/* ── 主按钮：正蓝实心胶囊，白底页面上最抓眼的一块 ────── */
.btn {
  height: 100rpx; border-radius: $radius-xl;
  background: $primary;
  box-shadow: 0 12rpx 24rpx rgba(var(--c-primary-rgb, 26, 26, 26), .32);
  display: flex; align-items: center; justify-content: center;
  margin-top: 14rpx;
}
.btn--press    { transform: scale(.98); opacity: .92; }
.btn--disabled { opacity: .6; }
.btn__text {
  font-size: 32rpx; font-weight: 400; color: $on-primary; letter-spacing: 2rpx;
}

/* ── 模式切换 ─────────────────────────────────────────── */
.switch-line {
  display: flex; flex-direction: row; align-items: center; justify-content: center;
  margin-top: 40rpx;
}
.switch-line__text { font-size: 26rpx; color: $text-dim; }
.switch-line__link { font-size: 26rpx; color: $primary; font-weight: 700; padding: 8rpx; }

/* ── 版本号 ───────────────────────────────────────────── */
.tip {
  margin-top: 30rpx;
  display: flex; flex-direction: column; align-items: center;
}
.tip__row {
  display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12rpx;
}
.tip__ver    { font-size: 22rpx; color: $text-mute; letter-spacing: 1rpx; }
.tip__sep    { font-size: 22rpx; color: $text-mute; }
.tip__action { font-size: 22rpx; color: $text-dim; padding: 4rpx 4rpx; }
.tip__action--press { color: $primary; }

/* #ifdef H5 */
.page {
  box-sizing: border-box;
  min-height: 100dvh;
  padding: 0 clamp(16px, 6vw, 32px) 24px;
  overflow: visible;
}
.content {
  padding-top: clamp(20px, 6vh, 52px);
}
.title { font-size: 28px; }
.field__input { min-width: 0; font-size: 16px; }
.field { min-height: 48px; }
.field__lead, .field__input, .field__eye { height: 100%; }
.field__eye { width: 44px; }
.btn { min-height: 48px; }
.switch-line { flex-wrap: wrap; }
.switch-line__link, .tip__action {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  box-sizing: border-box;
}
@media (max-height: 560px) {
  .content { padding-top: 20px; }
  .title { margin-bottom: 16px; }
}
/* #endif */
</style>
