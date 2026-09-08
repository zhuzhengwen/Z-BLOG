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
          <view class="account__avatar"><text class="account__letter">{{ initial }}</text></view>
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

        <!-- 主题色：预设色板，点一下即时生效。作用范围以 tab 栏为主，
             重启后所有响应主题色的页面继续沿用这次选择。 -->
        <text class="group-label">主题色</text>
        <view class="group group--pad">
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
        <text class="group-hint">改主题色会影响底部 tab 栏；部分页面的颜色写死在样式里，下个版本再统一。</text>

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
import { THEMES, getTheme, setTheme } from '../../utils/theme.js'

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
    back() { uni.navigateBack() },

    go(url) { uni.navigateTo({ url }) },

    /** 挑一个主题色：即时应用（tab 栏会广播刷新），下次开 App 沿用 */
    pickTheme(t) {
      if (t.name === this.themeName) return
      setTheme(t.name)
      this.themeName = t.name
      uni.showToast({ title: '已切到' + t.label, icon: 'none' })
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
        confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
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
  background: #eef2f3;
}

.topbar {
  background: #fff;
  border-bottom: 1rpx solid #e2e9ea;
  padding-left: 20rpx; padding-right: 20rpx;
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
.nav-btn--press { background: #e9eff0; }
.nav-btn__icon { font-size: 52rpx; color: #16232b; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #16232b; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

/* 账号卡 */
.account {
  display: flex; flex-direction: row; align-items: center;
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx;
  padding: 30rpx 28rpx; gap: 22rpx;
}
.account__avatar {
  width: 96rpx; height: 96rpx; border-radius: 26rpx;
  background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%);
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.account__letter { font-size: 44rpx; font-weight: 700; color: #fff; }
.account__info { flex: 1; display: flex; flex-direction: column; gap: 8rpx; min-width: 0; }
.account__name { font-size: 32rpx; font-weight: 600; color: #16232b; }
.account__server {
  font-size: 23rpx; color: #869aa1;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.account__status {
  padding: 6rpx 18rpx; border-radius: 99rpx; flex-shrink: 0;
}
.account__status--ok  { background: rgba(22, 163, 74, .12); }
.account__status--bad { background: rgba(220, 38, 38, .1); }
.account__status-text { font-size: 21rpx; }
.account__status-text--ok  { color: #16a34a; }
.account__status-text--bad { color: #dc2626; }

/* 分组 */
.group-label {
  display: block;
  font-size: 23rpx; color: #869aa1;
  margin: 36rpx 8rpx 14rpx;
}
.group {
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx;
  overflow: hidden;
}
.group--pad { padding: 24rpx 28rpx; }

/* 主题色板：一行胶囊，色块 + 名字。选中的加勾 + 边框 */
.swatches { display: flex; flex-direction: row; flex-wrap: wrap; gap: 22rpx 26rpx; }
.swatch { display: flex; flex-direction: column; align-items: center; gap: 10rpx; width: 108rpx; }
.swatch--press { opacity: .85; }
.swatch__dot {
  width: 76rpx; height: 76rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 6rpx 16rpx rgba(15, 23, 42, .15);
  border: 4rpx solid #fff;
  outline: 2rpx solid transparent;
  transition: outline-color .15s;
}
.swatch--on .swatch__dot { outline-color: rgba(15, 23, 42, .18); }
.swatch__check { color: #fff; font-size: 34rpx; font-weight: 700; line-height: 1; }
.swatch__label { font-size: 22rpx; color: #566a71; }
.swatch--on .swatch__label { color: #16232b; font-weight: 600; }
.item {
  display: flex; flex-direction: row; align-items: center;
  padding: 28rpx; border-bottom: 1rpx solid #e9eff0;
  gap: 20rpx;
}
.item--last { border-bottom: none; }
.item--press { background: #f2f6f6; }
.item__title { font-size: 28rpx; color: #16232b; flex-shrink: 0; }
.item__value {
  flex: 1; text-align: right; font-size: 25rpx; color: #4d5edb;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.item__value--dim { color: #869aa1; }
.pending-dot { display: inline-block; margin-right: 12rpx; background: #ef4444; color: #fff;
  font-size: 19rpx; min-width: 30rpx; height: 30rpx; line-height: 30rpx; text-align: center;
  border-radius: 15rpx; padding: 0 8rpx; }
.group-hint {
  display: block;
  font-size: 22rpx; color: #869aa1; line-height: 1.6;
  margin: 14rpx 8rpx 0;
}

/* 退出 */
.logout {
  height: 96rpx; border-radius: 20rpx;
  background: #fff; border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center;
  margin-top: 44rpx;
}
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 29rpx; font-weight: 500; color: #dc2626; }
</style>
