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

        <!-- 账号头：铺满面板的一段，不是浮着的卡片（同侧边栏的资料头）。
             整块可点，进个人资料 -->
        <view class="hero" hover-class="hero--press" :hover-stay-time="60" @click="go('/pages/profile/profile')">
          <view class="hero__ava" :style="{ background: avatarBg(login) }">
            <text class="hero__letter">{{ initial }}</text>
          </view>
          <view class="hero__id">
            <text class="hero__name">{{ login || '未登录' }}</text>
            <text class="hero__sub">{{ server || '未设置服务器' }}</text>
          </view>
          <view class="pill" :class="statusClass"><text class="pill__text" :class="statusTextClass">{{ statusLabel }}</text></view>
          <text class="hero__arrow">›</text>
        </view>

        <!-- 站点管理（仅站长）：站点级的事，内容管理在「我的」抽屉里 -->
        <block v-if="owner">
          <text class="group-label">站点管理</text>
          <view class="card">
            <view class="row" hover-class="row--press" :hover-stay-time="60" @click="go('/pages/users/users')">
              <view class="row__ic"><image class="row__ic-img" :src="ic('users', accent)" mode="widthFix" /></view>
              <view class="row__main">
                <text class="row__title">用户审核</text>
                <text class="row__sub">注册账号的通过与停用</text>
              </view>
              <text v-if="pending > 0" class="badge">{{ pending }}</text>
              <text class="row__arrow">›</text>
            </view>
            <view class="row" hover-class="row--press" :hover-stay-time="60" @click="go('/pages/announcements/announcements')">
              <view class="row__ic"><image class="row__ic-img" :src="ic('bell', accent)" mode="widthFix" /></view>
              <view class="row__main">
                <text class="row__title">公告</text>
                <text class="row__sub">挂在博客顶部和朋友圈顶部的通知</text>
              </view>
              <text class="row__arrow">›</text>
            </view>
            <view class="row" hover-class="row--press" :hover-stay-time="60" @click="go('/pages/site-settings/site-settings')">
              <view class="row__ic"><image class="row__ic-img" :src="ic('globe', accent)" mode="widthFix" /></view>
              <view class="row__main">
                <text class="row__title">站点设置</text>
                <text class="row__sub">注册开关 · 备案信息 · 门户背景</text>
              </view>
              <text class="row__arrow">›</text>
            </view>
          </view>
        </block>

        <!-- 偏好 -->
        <text class="group-label">偏好</text>
        <view class="card">
          <view class="row" hover-class="row--press" :hover-stay-time="60" @click="themeOpen = true">
            <view class="row__ic"><image class="row__ic-img" :src="ic('palette', accent)" mode="widthFix" /></view>
            <view class="row__main">
              <text class="row__title">主题色</text>
              <text class="row__sub">按钮、链接、选中态都跟着变</text>
            </view>
            <view class="row__swatch" :style="{ background: currentPrimary }"></view>
            <text class="row__arrow">›</text>
          </view>
          <!-- 深浅跟随系统，不给开关：多一个和系统打架的设置只会更糟 -->
          <view class="row row--static">
            <view class="row__ic"><image class="row__ic-img" :src="ic(dark ? 'moon' : 'sun', accent)" mode="widthFix" /></view>
            <view class="row__main">
              <text class="row__title">深浅模式</text>
              <text class="row__sub">在手机的「显示与亮度」里更改</text>
            </view>
            <text class="row__value">{{ dark ? '深色' : '浅色' }} · 跟随系统</text>
          </view>
        </view>

        <!-- 连接 -->
        <text class="group-label">连接</text>
        <view class="card">
          <view class="row" hover-class="row--press" :hover-stay-time="60" @click="checkConnection">
            <view class="row__ic"><image class="row__ic-img" :src="ic('zap', accent)" mode="widthFix" /></view>
            <view class="row__main">
              <text class="row__title">测试连接</text>
              <text class="row__sub">看看这台手机能不能连上服务器</text>
            </view>
            <text class="row__value">{{ checking ? '检测中…' : (online === null ? '点一下' : (online ? '正常' : '连不上')) }}</text>
          </view>
          <view class="row row--static">
            <view class="row__ic"><image class="row__ic-img" :src="ic('server', accent)" mode="widthFix" /></view>
            <view class="row__main">
              <text class="row__title">服务器地址</text>
              <text class="row__sub">随版本固定，换地址要更新 App</text>
            </view>
            <text class="row__value row__value--mono">{{ server || '—' }}</text>
          </view>
        </view>

        <!-- 关于 -->
        <text class="group-label">关于</text>
        <view class="card">
          <view class="row row--static">
            <view class="row__ic"><image class="row__ic-img" :src="ic('feather', accent)" mode="widthFix" /></view>
            <view class="row__main"><text class="row__title">墨语</text></view>
            <text class="row__value">v1.0.0</text>
          </view>
          <view class="row row--static">
            <view class="row__ic"><image class="row__ic-img" :src="ic('clock', accent)" mode="widthFix" /></view>
            <view class="row__main"><text class="row__title">登录有效期</text></view>
            <text class="row__value">90 天</text>
          </view>
        </view>

        <!-- 退出 -->
        <view class="card card--danger" hover-class="row--press" :hover-stay-time="60" @click="confirmLogout">
          <view class="row row--center">
            <text class="row__danger">退出登录</text>
          </view>
        </view>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 主题色面板 ───────────────────────────────────
         调色的家伙什全收进这张底部面板：设置页上只留一行「主题色 + 当前色点」。
         色相条和十几个预设摊在设置页里，会把真正常用的那几项挤到屏幕外面去。 -->
    <view v-if="themeOpen" class="mask" @click="themeOpen = false"></view>
    <view v-if="themeOpen" class="sheet">
      <view class="sheet__head">
        <text class="sheet__cancel" @click="themeOpen = false">关闭</text>
        <text class="sheet__title">主题色</text>
        <text class="sheet__save" @click="themeOpen = false">完成</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <view class="preview">
          <view class="preview__swatch" :style="{ background: currentPrimary }"></view>
          <view class="preview__meta">
            <text class="preview__label">当前主题色</text>
            <text class="preview__hex">{{ currentPrimary.toUpperCase() }}</text>
          </view>
        </view>

        <view class="hue">
          <view class="hue__bar" @touchstart="onHueTouch" @touchmove.stop.prevent="onHueTouch">
            <view class="hue__thumb" :style="{ left: (huePos * 100) + '%', background: currentPrimary }"></view>
          </view>
          <text class="hue__hint">按住小圆点左右拖动，即时预览</text>
        </view>

        <text class="sheet__label">预设</text>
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

        <text class="sheet__hint">深色模式下会自动提亮，保证在暗底上看得清。</text>
        <view style="height: 40rpx"></view>
      </scroll-view>
    </view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer, getLogin, logout } from '../../utils/auth.js'
import { resetNotify } from '../../utils/notify.js'
import { clearMe } from '../../utils/me.js'
import { THEMES, getTheme, setTheme, setCustomTheme, hslToHex, isDark } from '../../utils/theme.js'
import { avatarBg } from '../../utils/avatar.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      server: '',
      login:  '',
      owner:  false,         // 决定「站点管理」组是否显示
      pending: 0,            // 待审核用户数，给「用户审核」挂角标
      checking: false,
      online: null,          // null = 还没测，true/false = 测过
      statusBarHeight: 20,
      themeOpen: false,      // 主题色面板
      themes: THEMES,
      themeName: getTheme().name,
      dark: isDark(),   // 只用来如实显示当前深浅，不做开关
      currentPrimary: getTheme().primary,   // 预览色，色相条拖动时实时刷新
      huePos: 0,      // 0~1，色相条上小圆点的位置（用比例存，屏宽不同也不用重算）
      hueBarLeft: 0,  // 色相条左端相对屏幕的 x（拖动时算相对位置）
      hueBarW: 0,     // 色相条宽度
    }
  },
  computed: {
    initial() { return (this.login || '?').charAt(0).toUpperCase() },
    /** 行图标统一用主题主色，换了主题色这一页跟着变 */
    accent() { return this.$tone('primary') },
    statusLabel() {
      if (this.checking) return '检测中'
      if (this.online === true)  return '已连接'
      if (this.online === false) return '连不上'
      return '已登录'
    },
    statusClass() {
      return this.online === false ? 'pill--bad' : 'pill--ok'
    },
    statusTextClass() {
      return this.online === false ? 'pill__text--bad' : 'pill__text--ok'
    },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.server = getServer()
    this.login  = getLogin()
    // 打开设置时把色相条圆点摆到当前主色对应的位置
    this.huePos = this._hexToHuePos(this.currentPrimary)
    // 拉一次身份，站长才显示「站点管理」入口；顺带取一次待审核数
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
    ic(name, color) { return iconUri(name, color || this.$tone('dim')) },
    back() { uni.navigateBack() },
    /** 带 fail：目标页不在当前包里时 navigateTo 是静默失败的，点了像按钮坏了 */
    go(url) {
      uni.navigateTo({
        url,
        fail: () => uni.showToast({ title: '这一页在当前版本里还没有，更新 App 后再试', icon: 'none', duration: 2600 }),
      })
    },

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
/* 这一页和「我的」抽屉、文章/图片管理是同一套：白面、细描边、墨色字。
   每一项都是「图标 + 标题 + 一句说明 + 右侧值」的行，可点的带箭头、
   只读的不带 —— 以前一水儿的纯文字行，哪些点得动全靠猜。 */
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
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
.body__inner { padding: 0 24rpx 24rpx; }

/* ── 账号头 ─────────────────────────────────────────── */
.hero {
  display: flex; flex-direction: row; align-items: center;
  background: $surface;
  margin: 0 -24rpx;           /* 顶到屏幕两边，和顶栏连成一片 */
  padding: 28rpx 24rpx;
  border-bottom: 1rpx solid $border;
}
.hero--press { background: $surface-press; }
.hero__ava {
  width: 96rpx; height: 96rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-right: 20rpx;
}
.hero__letter { font-size: 42rpx; font-weight: 700; color: #fff; }
.hero__id { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.hero__name { font-size: 32rpx; font-weight: 600; color: $ink; }
.hero__sub {
  font-size: 22rpx; color: $text-faint;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.hero__arrow { font-size: 38rpx; color: $text-mute; margin-left: 10rpx; }

.pill { padding: 6rpx 18rpx; border-radius: $radius-pill; flex-shrink: 0; }
.pill--ok  { background: rgba(22, 163, 74, .12); }
.pill--bad { background: rgba(220, 38, 38, .1); }
.pill__text { font-size: 21rpx; }
.pill__text--ok  { color: $ok; }
.pill__text--bad { color: $danger; }

/* ── 分组 ───────────────────────────────────────────── */
.group-label {
  display: block; font-size: 23rpx; font-weight: 600; color: $text-faint;
  margin: 28rpx 8rpx 12rpx;
}
.card {
  background: $surface;
  border-radius: $radius-md;
}
.card--danger { margin-top: 36rpx; }

.row {
  display: flex; flex-direction: row; align-items: center;
  padding: 22rpx 22rpx;
  border-bottom: 1rpx solid $hairline;
}
.card .row:last-child { border-bottom: none; }
.row--press { background: $surface-press; }
/* 只读行（.row--static）不带箭头也不给按下反馈：点不动就别装成点得动 */
.row--center { justify-content: center; padding: 26rpx 22rpx; }

.row__ic {
  width: 60rpx; height: 60rpx; border-radius: $radius-sm;
  background: $surface-2;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-right: 20rpx;
}
.row__ic-img { width: 32rpx; height: 32rpx; }
.row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.row__title { font-size: 28rpx; color: $ink; }
.row__sub { font-size: 21rpx; color: $text-faint; line-height: 1.4; }
.row__value {
  flex-shrink: 0; max-width: 300rpx; margin-left: 12rpx;
  font-size: 23rpx; color: $text-faint; text-align: right;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.row__value--mono { font-family: 'SFMono-Regular', 'Menlo', 'Consolas', monospace; }
.row__swatch {
  width: 40rpx; height: 40rpx; border-radius: 50%;
  flex-shrink: 0; margin-left: 12rpx;
}
.row__arrow { font-size: 34rpx; color: $text-mute; line-height: 1; flex-shrink: 0; margin-left: 10rpx; }
.row__danger { font-size: 29rpx; color: $danger; }

.badge {
  flex-shrink: 0; margin-left: 12rpx;
  background: $like; color: #fff;
  font-size: 19rpx; min-width: 32rpx; height: 32rpx; line-height: 32rpx;
  text-align: center; border-radius: 16rpx; padding: 0 10rpx;
}

/* ── 主题色面板 ─────────────────────────────────────── */
.mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; background: $scrim; z-index: 60; }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 61;
  background: $surface-elev;
  border-top-left-radius: 28rpx; border-top-right-radius: 28rpx;
  max-height: 82vh; display: flex; flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.sheet__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 30rpx; border-bottom: 1rpx solid $surface-2;
}
.sheet__title { flex: 1; text-align: center; font-size: 30rpx; font-weight: 600; color: $ink; }
.sheet__cancel { font-size: 27rpx; color: $text-dim; }
.sheet__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.sheet__body { padding: 24rpx 30rpx; max-height: 66vh; }
.sheet__label { display: block; font-size: 24rpx; color: $text-dim; margin: 26rpx 0 14rpx; }
.sheet__hint { display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6; margin-top: 20rpx; }

.preview { display: flex; flex-direction: row; align-items: center; gap: 20rpx; margin-bottom: 24rpx; }
.preview__swatch {
  width: 88rpx; height: 88rpx; border-radius: $radius-md;
  flex-shrink: 0;
}
.preview__meta { flex: 1; display: flex; flex-direction: column; gap: 6rpx; min-width: 0; }
.preview__label { font-size: 22rpx; color: $text-faint; }
.preview__hex {
  font-size: 30rpx; font-weight: 700; color: $ink;
  font-family: 'SFMono-Regular', 'Menlo', 'Consolas', monospace;
  letter-spacing: 1rpx;
}

.hue { display: flex; flex-direction: column; gap: 12rpx; }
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
  border: 4rpx solid $surface;
  outline: 2rpx solid transparent;
  transition: outline-color .15s;
}
.swatch--on .swatch__dot { outline-color: rgba(15, 23, 42, .18); }
.swatch__check { color: #fff; font-size: 34rpx; font-weight: 700; line-height: 1; }
.swatch__label { font-size: 22rpx; color: $text-dim; }
.swatch--on .swatch__label { color: $ink; font-weight: 600; }
</style>
