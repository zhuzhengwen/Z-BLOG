<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">设置</text>
        <view class="nav-btn"></view>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <!-- 账号 -->
        <view class="account">
          <view class="account__avatar" :style="{ background: avatarBg(login) }"><text class="account__letter">{{ initial }}</text></view>
          <view class="account__info">
            <text class="account__name">{{ login || '未登录' }}</text>
            <text class="account__server">{{ server || '未设置服务器' }}</text>
          </view>
          <view class="account__status" :class="statusClass">
            <text class="account__status-text" :class="statusTextClass">{{ statusLabel }}</text>
          </view>
        </view>

        <!-- 站点设置（仅站长）：对接 PC 后台的站点级配置。
             内容管理（菜单/标签/相册/应用）在「我的」页那一栏，这里放站点级的。 -->
        <block v-if="owner">
          <text class="group-label">站点设置</text>
          <view class="group">
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/users/users')">
              <text class="item__title">用户审核</text>
              <text class="item__value">
                <text v-if="pending > 0" class="pending-dot">{{ pending }}</text>管理 ›
              </text>
            </view>
            <view class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/site-settings/site-settings')">
              <text class="item__title">注册 · 备案 · 门户背景</text>
              <text class="item__value">设置 ›</text>
            </view>
          </view>
        </block>

        <text class="group-label">账号</text>
        <view class="group">
          <view class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/profile/profile')">
            <text class="item__title">个人信息</text>
            <text class="item__value">编辑 ›</text>
          </view>
        </view>

        <!-- 主题色：色相条 + 常用预设。拖条自定义，或点预设一键切 -->
        <text class="group-label">主题色</text>
        <view class="group group--pad">
          <!-- 当前色预览 + hex -->
          <view class="theme-preview">
            <view class="theme-preview__swatch" :style="{ background: currentPrimary }"></view>
            <view class="theme-preview__meta">
              <text class="theme-preview__label">当前主题色</text>
              <text class="theme-preview__hex">{{ currentPrimary.toUpperCase() }}</text>
            </view>
          </view>

          <!-- 色相条：一根彩虹渐变的横条，按住拖动挑颜色 -->
          <view class="hue">
            <view class="hue__bar" @touchstart="onHueTouch" @touchmove.stop.prevent="onHueTouch">
              <view class="hue__thumb"
                :style="{ left: (huePos * 100) + '%', background: currentPrimary }"></view>
            </view>
            <text class="hue__hint">按住小圆点左右拖动，即时预览</text>
          </view>

          <!-- 常用预设：直接点也能切 -->
          <view class="swatches">
            <view v-for="t in themes" :key="t.name"
              class="swatch" :class="{ 'swatch--on': t.name === themeName }"
              hover-class="swatch--press" :hover-stay-time="60"
              @click="pickTheme(t)">
              <view class="swatch__dot" :style="{ background: t.primary }">
                <text v-if="t.name === themeName" class="swatch__check">✓</text>
              </view>
              <text class="swatch__label">{{ t.label }}</text>
            </view>
          </view>
        </view>
        <text class="group-hint">主题色会贯穿全站：按钮、链接、选中态、底部 tab 都跟着变。深色模式下会自动提亮，保证在暗底上看得清。</text>

        <!-- 外观：跟随系统，不给开关——多一个和系统打架的设置只会更糟 -->
        <text class="group-label">外观</text>
        <view class="group">
          <view class="item item--last">
            <text class="item__title">深浅模式</text>
            <text class="item__value item__value--dim">{{ dark ? '深色（跟随系统）' : '浅色（跟随系统）' }}</text>
          </view>
        </view>
        <text class="group-hint">跟随系统设置自动切换，在手机的「显示与亮度」里更改。</text>

        <!-- 连接 -->
        <text class="group-label">连接</text>
        <view class="group">
          <view class="item" hover-class="item--press" :hover-stay-time="60" @click="checkConnection">
            <text class="item__title">测试连接</text>
            <text class="item__value">{{ checking ? '检测中…' : '点击检测' }}</text>
          </view>
          <view class="item item--last">
            <text class="item__title">服务器地址</text>
            <text class="item__value item__value--dim">{{ server || '—' }}</text>
          </view>
        </view>
        <text class="group-hint">服务器地址已随版本固定，如需更换请更新到新版本 App。</text>

        <!-- 关于 -->
        <text class="group-label">关于</text>
        <view class="group">
          <view class="item">
            <text class="item__title">应用</text>
            <text class="item__value item__value--dim">墨语 v1.0.0</text>
          </view>
          <view class="item item--last">
            <text class="item__title">登录有效期</text>
            <text class="item__value item__value--dim">90 天，到期需重新登录</text>
          </view>
        </view>

        <!-- 退出 -->
        <view class="logout" hover-class="logout--press" :hover-stay-time="60" @click="confirmLogout">
          <text class="logout__text">退出登录</text>
        </view>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer, getLogin, logout } from '../../utils/auth.js'
import { resetNotify } from '../../utils/notify.js'
import { clearMe } from '../../utils/me.js'
import { THEMES, getTheme, setTheme, setCustomTheme, hslToHex, isDark } from '../../utils/theme.js'
import { avatarBg } from '../../utils/avatar.js'

export default {
  data() {
    return {
      server: '',
      login:  '',
      owner:  false,         // 决定「站点设置」组是否显示
      pending: 0,            // 待审核用户数，给「用户审核」入口挂角标
      checking: false,
      online: null,          // null = 还没测，true/false = 测过
      statusBarHeight: 20,
      themes: THEMES,
      themeName: getTheme().name,
      dark: isDark(),   // 只用来在「外观」里如实显示当前深浅，不做开关
      currentPrimary: getTheme().primary,   // 预览色，色相条拖动时实时刷新
      huePos: 0,      // 0~1，色相条上小圆点的位置（用比例存，屏宽不同也不用重算）
      hueBarLeft: 0,  // 色相条左端相对屏幕的 x（拖动时算相对位置）
      hueBarW: 0,     // 色相条宽度
    }
  },
  computed: {
    initial() { return (this.login || '?').charAt(0).toUpperCase() },
    statusLabel() {
      if (this.checking) return '检测中'
      if (this.online === true)  return '已连接'
      if (this.online === false) return '连不上'
      return '已登录'
    },
    statusClass() {
      return this.online === false ? 'account__status--bad' : 'account__status--ok'
    },
    statusTextClass() {
      return this.online === false ? 'account__status-text--bad' : 'account__status-text--ok'
    },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.server = getServer()
    this.login  = getLogin()
    // 打开设置时把色相条圆点摆到当前主色对应的位置
    this.huePos = this._hexToHuePos(this.currentPrimary)
    // 拉一次身份，站长才显示「站点设置」入口；顺带取一次待审核数
    api.whoami().then((w) => {
      this.owner = !!(w && w.user && w.user.owner)
      if (this.owner) {
        api.adminUsers({ status: 'pending', perPage: 1 })
          .then((r) => { this.pending = (r && r.pending) || 0 })
          .catch(() => {})
      }
    }).catch(() => {})
  },
  methods: {
    avatarBg,
    back() { uni.navigateBack() },

    go(url) { uni.navigateTo({ url }) },

    /** 挑一个预设主题色：即时应用（tab 栏会广播刷新），下次开 App 沿用 */
    pickTheme(t) {
      if (t.name === this.themeName && !this._isCustom()) return
      setTheme(t.name)
      this.themeName = t.name
      this.currentPrimary = t.primary
      // 反算色相条位置，让小圆点跟着跳过去
      this.huePos = this._hexToHuePos(t.primary)
      uni.showToast({ title: '已切到' + t.label, icon: 'none' })
    },

    _isCustom() { return this.themeName === 'custom' },

    /** 色相条被按下 / 拖动：算出相对位置 → 色相 → 主色 */
    onHueTouch(e) {
      const t = e && e.touches && e.touches[0]
      if (!t) return
      // 首次触摸时量一次色相条尺寸，之后拖动直接用缓存值
      if (!this.hueBarW) {
        this._measureBar(() => this._applyHueAt(t.clientX))
        return
      }
      this._applyHueAt(t.clientX)
    },

    _measureBar(cb) {
      uni.createSelectorQuery().in(this).select('.hue__bar').boundingClientRect((r) => {
        if (r && r.width) { this.hueBarLeft = r.left; this.hueBarW = r.width }
        if (cb) cb()
      }).exec()
    },

    _applyHueAt(clientX) {
      const x = clientX - this.hueBarLeft
      const p = Math.max(0, Math.min(1, x / this.hueBarW))
      this.huePos = p
      const hex = hslToHex(p * 360)
      this.currentPrimary = hex
      const t = setCustomTheme(hex)
      if (t) this.themeName = 'custom'
    },

    /** 已知一支 hex，倒推它大概落在色相条的哪个比例位置，用于点预设时把圆点也挪过去 */
    _hexToHuePos(hex) {
      const h = String(hex || '').replace('#', '')
      if (!/^[0-9a-f]{6}$/i.test(h)) return this.huePos
      const r = parseInt(h.slice(0, 2), 16) / 255
      const g = parseInt(h.slice(2, 4), 16) / 255
      const b = parseInt(h.slice(4, 6), 16) / 255
      const max = Math.max(r, g, b), min = Math.min(r, g, b)
      const d = max - min
      let H = 0
      if (d === 0) return 0
      switch (max) {
        case r: H = ((g - b) / d + (g < b ? 6 : 0)); break
        case g: H = ((b - r) / d + 2); break
        case b: H = ((r - g) / d + 4); break
      }
      return (H * 60) / 360
    },

    async checkConnection() {
      if (this.checking) return
      this.checking = true
      try {
        const me = await api.me()
        this.login = me.login || this.login
        this.online = true
        uni.showToast({ title: '连接正常', icon: 'none' })
      } catch (e) {
        this.online = false
        if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      } finally {
        this.checking = false
      }
    },

    confirmLogout() {
      uni.showModal({
        title: '退出登录',
        content: '退出后需要重新输入账号密码。',
        confirmText: '退出',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          // 清干净再走，别把上一位的资料/未读/轮询基线带给下一位登录者
          resetNotify()
          clearMe()
          await logout()
          uni.reLaunch({ url: '/pages/login/login' })
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page {
  height: 100vh;
  display: flex; flex-direction: column;
  background: $bg;
}

.topbar {
  background: $surface;
  border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx;
  flex-shrink: 0;
}
.topbar__row {
  display: flex; flex-direction: row; align-items: center;
  padding: 12rpx 0;
}
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
/* QQ 风：分组整宽，两边不留空 */
.body__inner { padding: 0 0 24rpx; }

/* 账号卡 */
.account {
  display: flex; flex-direction: row; align-items: center;
  background: $surface; border: 1rpx solid $border; border-radius: $radius-lg;
  padding: 30rpx 28rpx; gap: 22rpx;
}
.account__avatar {
  width: 96rpx; height: 96rpx; border-radius: $radius-lg;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.account__letter { font-size: 44rpx; font-weight: 700; color: #fff; }
.account__info { flex: 1; display: flex; flex-direction: column; gap: 8rpx; min-width: 0; }
.account__name { font-size: 32rpx; font-weight: 600; color: $ink; }
.account__server {
  font-size: 23rpx; color: $text-faint;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.account__status {
  padding: 6rpx 18rpx; border-radius: $radius-pill; flex-shrink: 0;
}
.account__status--ok  { background: rgba(22, 163, 74, .12); }
.account__status--bad { background: rgba(220, 38, 38, .1); }
.account__status-text { font-size: 21rpx; }
.account__status-text--ok  { color: $ok; }
.account__status-text--bad { color: $danger; }

/* 分组 */
.group-label {
  display: block;
  font-size: 23rpx; color: $text-faint;
  margin: 30rpx 32rpx 12rpx;
}
.group {
  background: $surface; border: none; border-radius: 0;
  overflow: hidden;
}
.group--pad { padding: 24rpx 32rpx; }

/* 主题色板：一行胶囊，色块 + 名字。选中的加勾 + 边框 */
/* ── 当前色预览：大色块 + hex 文本 ────────────────────── */
.theme-preview {
  display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  margin-bottom: 22rpx;
}
.theme-preview__swatch {
  width: 92rpx; height: 92rpx; border-radius: $radius-lg;
  border: 4rpx solid $surface;
  box-shadow: $shadow-md;
  flex-shrink: 0;
}
.theme-preview__meta { flex: 1; display: flex; flex-direction: column; gap: 6rpx; min-width: 0; }
.theme-preview__label { font-size: 22rpx; color: $text-faint; }
.theme-preview__hex   {
  font-size: 30rpx; font-weight: 700; color: $ink;
  font-family: 'SFMono-Regular', 'Menlo', 'Consolas', monospace;
  letter-spacing: 1rpx;
}

/* ── 色相条：彩虹渐变的横条 + 可拖动的圆点 ──────────── */
.hue {
  display: flex; flex-direction: column; gap: 12rpx;
  margin-bottom: 26rpx;
}
.hue__bar {
  position: relative;
  height: 40rpx; border-radius: $radius-lg;
  background: linear-gradient(
    90deg,
    hsl(0, 72%, 50%)   0%,
    hsl(60, 72%, 50%)  16.7%,
    hsl(120, 72%, 50%) 33.3%,
    hsl(180, 72%, 50%) 50%,
    hsl(240, 72%, 50%) 66.7%,
    hsl(300, 72%, 50%) 83.3%,
    hsl(360, 72%, 50%) 100%
  );
  box-shadow: inset 0 2rpx 6rpx rgba(15, 23, 42, .08);
}
.hue__thumb {
  position: absolute; top: 50%;
  width: 52rpx; height: 52rpx; border-radius: 50%;
  transform: translate(-50%, -50%);
  border: 4rpx solid $surface;
  box-shadow: 0 4rpx 12rpx rgba(15, 23, 42, .18);
  pointer-events: none;
}
.hue__hint { font-size: 21rpx; color: $text-faint; }

.swatches { display: flex; flex-direction: row; flex-wrap: wrap; gap: 22rpx 26rpx; }
.swatch { display: flex; flex-direction: column; align-items: center; gap: 10rpx; width: 108rpx; }
.swatch--press { opacity: .85; }
.swatch__dot {
  width: 76rpx; height: 76rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  box-shadow: $shadow-sm;
  border: 4rpx solid $surface;
  outline: 2rpx solid transparent;
  transition: outline-color .15s;
}
.swatch--on .swatch__dot { outline-color: rgba(15, 23, 42, .18); }
.swatch__check { color: #fff; font-size: 34rpx; font-weight: 700; line-height: 1; }
.swatch__label { font-size: 22rpx; color: $text-dim; }
.swatch--on .swatch__label { color: $ink; font-weight: 600; }
.item {
  display: flex; flex-direction: row; align-items: center;
  padding: 28rpx 32rpx; border-bottom: 1rpx solid $hairline;
  gap: 20rpx;
}
.item--last { border-bottom: none; }
.item--press { background: $surface-press; }
.item__title { font-size: 28rpx; color: $ink; flex-shrink: 0; }
.item__value {
  flex: 1; text-align: right; font-size: 25rpx; color: $primary;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.item__value--dim { color: $text-faint; }
.pending-dot { display: inline-block; margin-right: 12rpx; background: $like; color: #fff;
  font-size: 19rpx; min-width: 30rpx; height: 30rpx; line-height: 30rpx; text-align: center;
  border-radius: 15rpx; padding: 0 8rpx; }
.group-hint {
  display: block;
  font-size: 22rpx; color: $text-faint; line-height: 1.6;
  margin: 14rpx 8rpx 0;
}

/* 退出 */
.logout {
  height: 96rpx; border-radius: $radius-md;
  background: $surface; border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center;
  margin-top: 44rpx;
}
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 29rpx; font-weight: 500; color: $danger; }
</style>
