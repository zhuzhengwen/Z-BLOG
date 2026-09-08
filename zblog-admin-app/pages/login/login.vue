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
      <view class="field" :class="{ 'field--on': focusField === 'username' }">
        <view class="field__lead">
          <image class="field__icon" :src="fieldIcon('username', 'user')" mode="widthFix" />
        </view>
        <input
          class="field__input"
          v-model="username"
          :placeholder="isLogin ? '请输入用户名' : '用户名（小写字母/数字，3~32 位）'"
          placeholder-class="ph"
          :disabled="loading"
          confirm-type="next"
          @focus="focusField = 'username'"
          @blur="focusField = ''" />
      </view>

      <!-- 昵称（仅注册） -->
      <view v-if="!isLogin" class="field" :class="{ 'field--on': focusField === 'nickname' }">
        <view class="field__lead">
          <image class="field__icon" :src="fieldIcon('nickname', 'user-plus')" mode="widthFix" />
        </view>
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
      <view class="field" :class="{ 'field--on': focusField === 'password' }">
        <view class="field__lead">
          <image class="field__icon" :src="fieldIcon('password', 'lock')" mode="widthFix" />
        </view>
        <input
          class="field__input"
          v-model="password"
          :placeholder="isLogin ? '请输入密码' : '密码（至少 6 位）'"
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

      <!-- 确认密码（仅注册） -->
      <view v-if="!isLogin" class="field" :class="{ 'field--on': focusField === 'confirm' }">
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
        <text class="tip__ver">墨语 v{{ version }}</text>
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
      // 输入框图标在白底上显示，聚焦时用登录页的紫罗兰主色
      return iconUri(name, this.focusField === key ? '#4d5edb' : '#a9b7bf')
    },
    eyeIcon(on) {
      return iconUri(on ? 'eye' : 'eye-off', '#a9b7bf')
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
/* ── 页面：靛蓝 → 深紫渐变，去掉之前的青绿感 ───────────── */
.page {
  position: relative;
  min-height: 100vh;
  background: linear-gradient(180deg, #6b7ce8 0%, #4548c9 55%, #2f2c94 100%);
  padding: 0 56rpx 60rpx;
  overflow: hidden;
}

/* ── 背景星芒 ─────────────────────────────────────────── */
.bg {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  z-index: 0; overflow: hidden; pointer-events: none;
}
.bg__star {
  position: absolute;
  color: rgba(255, 255, 255, .14);
  font-size: 40rpx;
}
.bg__star--1 { top: 9%;  left: 10%; font-size: 46rpx; }
.bg__star--2 { top: 15%; right: 12%; font-size: 32rpx; }
.bg__star--3 { top: 48%; left: 7%;  font-size: 30rpx; }
.bg__star--4 { top: 64%; right: 9%;  font-size: 42rpx; }
.bg__star--5 { top: 84%; left: 16%; font-size: 34rpx; }
.bg__star--6 { top: 90%; right: 20%; font-size: 30rpx; }

.content { position: relative; z-index: 1; }

/* ── 顶部标题：整体下移一段，避免标题贴着状态栏 ─────── */
.title {
  display: block;
  text-align: center;
  color: #ffffff;
  font-size: 42rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  padding: 88rpx 0 10rpx;
}
.subtitle {
  display: block;
  text-align: center;
  color: rgba(255, 255, 255, .82);
  font-size: 25rpx;
}

/* ── 插画：写字气泡 + 钢笔 + 对话小气泡。收紧一点，同时让下面的表单不贴顶 ── */
.illust {
  position: relative;
  width: 100%;
  height: 300rpx;
  margin: 32rpx 0 56rpx;
}

/* 装饰星芒 */
.illust__spark { position: absolute; font-weight: 700; }
.illust__spark--a { top: 30rpx;  left: 70rpx;  font-size: 40rpx; color: #ffd67a; }
.illust__spark--b { top: 76rpx;  right: 78rpx; font-size: 34rpx; color: #f4a5c0; }
.illust__spark--c { bottom: 40rpx; left: 96rpx; font-size: 30rpx; color: #ffd67a; }

/* 主气泡：里面几行「已写下的文字」 */
.note {
  position: absolute;
  left: 50%; top: 50rpx;
  width: 340rpx; height: 236rpx;
  margin-left: -190rpx;
  background: #ffffff;
  border-radius: 40rpx;
  box-shadow: 0 22rpx 44rpx rgba(0, 0, 0, .18);
  padding: 46rpx 46rpx 0;
  transform: rotate(-4deg);
}
.note__line {
  height: 20rpx; border-radius: 10rpx;
  background: #dcdff5;
  margin-bottom: 26rpx;
}
.note__line--1 { width: 78%; }
.note__line--2 { width: 100%; }
.note__line--3 { width: 54%; background: #ffd67a; }   /* 高亮一行，像写到一半 */
.note__tail {
  position: absolute;
  left: 54rpx; bottom: -18rpx;
  width: 40rpx; height: 40rpx;
  background: #ffffff;
  border-radius: 8rpx;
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
  border-radius: 18rpx;
  background: linear-gradient(90deg, #4d5edb, #2f2c94);
  box-shadow: 0 8rpx 16rpx rgba(0, 0, 0, .2);
}
.pen__grip {
  position: absolute; left: 44rpx; top: 14rpx;
  width: 26rpx; height: 34rpx;
  border-radius: 8rpx;
  background: #ffd67a;
}
.pen__nib {
  position: absolute; left: 6rpx; top: 16rpx;
  width: 0; height: 0;
  border-top: 15rpx solid transparent;
  border-bottom: 15rpx solid transparent;
  border-right: 34rpx solid #e6eef0;
}

/* 对话小气泡：呼应「聊天」 */
.chip {
  position: absolute;
  left: 60rpx; top: 30rpx;
  width: 132rpx; height: 84rpx;
  background: #2f2c94;
  border-radius: 26rpx;
  border-bottom-left-radius: 6rpx;
  display: flex; align-items: center; justify-content: center;
  gap: 14rpx;
  box-shadow: 0 14rpx 26rpx rgba(0, 0, 0, .2);
  animation: chipFloat 3.2s ease-in-out infinite;
}
.chip__dot { width: 16rpx; height: 16rpx; border-radius: 50%; background: #ffffff; }

/* ── 输入框：白色胶囊，带图标分隔与显隐眼睛。第一个额外加点上间距，
       避免紧接着插画顶上去 ─────────────────────────────── */
.field {
  display: flex; flex-direction: row; align-items: center;
  height: 100rpx;
  background: #ffffff;
  border: 2rpx solid transparent;
  border-radius: 26rpx;
  padding: 0 12rpx 0 0;
  margin-bottom: 24rpx;
  box-shadow: 0 8rpx 20rpx rgba(24, 26, 90, .10);
  transition: border-color .2s, box-shadow .2s, transform .2s;
}
.field:first-of-type { margin-top: 12rpx; }
.field--on {
  border-color: rgba(77, 94, 219, .55);
  box-shadow: 0 12rpx 28rpx rgba(47, 44, 148, .22);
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
  background: #eef2f4;
}
.field__icon { width: 38rpx; height: 38rpx; }
.field__input {
  flex: 1; height: 100rpx;
  padding-left: 24rpx;
  font-size: 29rpx; color: #1e3a44;
}
.ph { color: #a9b7bf; }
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
.tipline__err  { font-size: 24rpx; color: #ffe1e1; }
.tipline__hint { font-size: 24rpx; color: rgba(255, 255, 255, .8); }

/* ── 主按钮：深靛实心胶囊，跟页面渐变呼应 ─────────────── */
.btn {
  height: 100rpx; border-radius: 28rpx;
  background: linear-gradient(120deg, #4d5edb 0%, #2f2c94 100%);
  box-shadow: 0 16rpx 30rpx rgba(47, 44, 148, .38);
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
.switch-line__text { font-size: 26rpx; color: rgba(255, 255, 255, .82); }
.switch-line__link { font-size: 26rpx; color: #ffffff; font-weight: 700; padding: 8rpx; }

/* ── 版本号 ───────────────────────────────────────────── */
.tip {
  margin-top: 30rpx;
  display: flex; flex-direction: column; align-items: center;
}
.tip__ver {
  font-size: 22rpx; color: rgba(255, 255, 255, .55); letter-spacing: 1rpx;
}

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
