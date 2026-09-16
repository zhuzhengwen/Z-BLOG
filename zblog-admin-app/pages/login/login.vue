<template>
  <view class="page">
    <!-- 背景装饰：几点浮动的星芒，替代原来的音符 -->
    <view class="bg">
      <text class="bg__star bg__star--1">✦</text>
      <text class="bg__star bg__star--2">✧</text>
      <text class="bg__star bg__star--3">✦</text>
      <text class="bg__star bg__star--4">✧</text>
      <text class="bg__star bg__star--5">✦</text>
      <text class="bg__star bg__star--6">✧</text>
    </view>

    <view :style="{ height: statusBarHeight + 'px' }"></view>

    <view class="content">
      <!-- 顶部标题 -->
      <text class="title">{{ isLogin ? '欢迎回到墨语' : '加入墨语' }}</text>
      <text class="subtitle">{{ isLogin ? '记录你的日常，和好友聊聊' : '注册一个账号，开始记录与畅聊' }}</text>

      <!-- 卡通插画：写字气泡 + 钢笔 + 对话小气泡（记录 + 聊天） -->
      <view class="illust">
        <text class="illust__spark illust__spark--a">✦</text>
        <text class="illust__spark illust__spark--b">✧</text>
        <text class="illust__spark illust__spark--c">✦</text>

        <!-- 主气泡：里面几行「已写下的文字」 -->
        <view class="note">
          <view class="note__line note__line--1"></view>
          <view class="note__line note__line--2"></view>
          <view class="note__line note__line--3"></view>
          <view class="note__tail"></view>
        </view>

        <!-- 钢笔：斜搭在气泡上，笔尖对着文字 -->
        <view class="pen">
          <view class="pen__body"></view>
          <view class="pen__grip"></view>
          <view class="pen__nib"></view>
        </view>

        <!-- 对话小气泡：呼应「聊天」 -->
        <view class="chip">
          <view class="chip__dot"></view>
          <view class="chip__dot"></view>
          <view class="chip__dot"></view>
        </view>
      </view>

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
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    if (isLoggedIn()) uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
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

/* ── 背景星芒：淡蓝调点缀，只在白底上做轻装饰 ───────── */
.bg {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  z-index: 0; overflow: hidden; pointer-events: none;
}
.bg__star {
  position: absolute;
  color: rgba(var(--c-primary-rgb, 26, 26, 26), .10);
  font-size: 40rpx;
}
.bg__star--1 { top: 9%;  left: 10%; font-size: 46rpx; }
.bg__star--2 { top: 15%; right: 12%; font-size: 32rpx; }
.bg__star--3 { top: 48%; left: 7%;  font-size: 30rpx; }
.bg__star--4 { top: 64%; right: 9%;  font-size: 42rpx; }
.bg__star--5 { top: 84%; left: 16%; font-size: 34rpx; }
.bg__star--6 { top: 90%; right: 20%; font-size: 30rpx; }

.content { position: relative; z-index: 1; }

/* ── 顶部标题：黑字 ─────────────────────────────────── */
.title {
  display: block;
  text-align: center;
  color: $ink;
  font-size: 44rpx;
  font-weight: 800;
  letter-spacing: 2rpx;
  padding: 88rpx 0 12rpx;
}
.subtitle {
  display: block;
  text-align: center;
  color: $text-dim;
  font-size: 26rpx;
}

/* ── 插画：留出跟输入框之间的呼吸空间，别让账号框贴着钢笔尖 ─ */
.illust {
  position: relative;
  width: 100%;
  height: 300rpx;
  margin: 40rpx 0 100rpx;
}

/* 装饰星芒 */
.illust__spark { position: absolute; font-weight: 700; }
.illust__spark--a { top: 30rpx;  left: 70rpx;  font-size: 40rpx; color: #ffd67a; }
.illust__spark--b { top: 76rpx;  right: 78rpx; font-size: 34rpx; color: #f4a5c0; }
.illust__spark--c { bottom: 40rpx; left: 96rpx; font-size: 30rpx; color: #ffd67a; }

/* 主气泡：里面几行「已写下的文字」。白底页面上加淡描边和柔投影，别糊成一片白 */
.note {
  position: absolute;
  left: 50%; top: 50rpx;
  width: 340rpx; height: 236rpx;
  margin-left: -190rpx;
  background: $surface;
  border: 2rpx solid $surface-2;
  border-radius: 40rpx;
  box-shadow: 0 18rpx 40rpx rgba(var(--c-primary-rgb, 26, 26, 26), .12);
  padding: 46rpx 46rpx 0;
  transform: rotate(-4deg);
}
.note__line {
  height: 20rpx; border-radius: $radius-xs;
  background: #dbeafe;
  margin-bottom: 26rpx;
}
.note__line--1 { width: 78%; }
.note__line--2 { width: 100%; }
.note__line--3 { width: 54%; background: #fbbf24; }   /* 高亮一行，像写到一半 */
.note__tail {
  position: absolute;
  left: 54rpx; bottom: -18rpx;
  width: 40rpx; height: 40rpx;
  background: $surface;
  border-radius: $radius-xs;
  transform: rotate(45deg);
  box-shadow: 8rpx 8rpx 16rpx rgba(0, 0, 0, .1);
}

/* 钢笔：斜搭在气泡右下，笔尖对着文字 */
.pen {
  position: absolute;
  right: 70rpx; top: 150rpx;
  width: 220rpx; height: 60rpx;
  transform: rotate(38deg);
  animation: penFloat 3.6s ease-in-out infinite;
}
.pen__body {
  position: absolute; left: 40rpx; top: 14rpx;
  width: 170rpx; height: 34rpx;
  border-radius: $radius-md;
  background: linear-gradient(90deg, $primary, $primary-deep);
  box-shadow: 0 8rpx 16rpx rgba(29, 78, 216, .28);
}
.pen__grip {
  position: absolute; left: 44rpx; top: 14rpx;
  width: 26rpx; height: 34rpx;
  border-radius: $radius-xs;
  background: #ffd67a;
}
.pen__nib {
  position: absolute; left: 6rpx; top: 16rpx;
  width: 0; height: 0;
  border-top: 15rpx solid transparent;
  border-bottom: 15rpx solid transparent;
  border-right: 34rpx solid $surface-2;
}

/* 对话小气泡：呼应「聊天」 */
.chip {
  position: absolute;
  left: 60rpx; top: 30rpx;
  width: 132rpx; height: 84rpx;
  background: linear-gradient(135deg, $primary, $primary-deep);
  border-radius: $radius-lg;
  border-bottom-left-radius: 6rpx;
  display: flex; align-items: center; justify-content: center;
  gap: 14rpx;
  box-shadow: 0 14rpx 26rpx rgba(29, 78, 216, .3);
  animation: chipFloat 3.2s ease-in-out infinite;
}
.chip__dot { width: 16rpx; height: 16rpx; border-radius: 50%; background: $surface; }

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
  background: linear-gradient(120deg, $primary 0%, $primary 100%);
  box-shadow: 0 12rpx 24rpx rgba(var(--c-primary-rgb, 26, 26, 26), .32);
  display: flex; align-items: center; justify-content: center;
  margin-top: 14rpx;
}
.btn--press    { transform: scale(.98); opacity: .92; }
.btn--disabled { opacity: .6; }
.btn__text {
  font-size: 32rpx; font-weight: 600; color: #ffffff; letter-spacing: 6rpx;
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

/* ── 关键帧 ───────────────────────────────────────────── */
@keyframes penFloat {
  0%, 100% { transform: rotate(38deg) translateY(0); }
  50%      { transform: rotate(38deg) translateY(-8rpx); }
}
@keyframes chipFloat {
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(-10rpx); }
}
</style>
