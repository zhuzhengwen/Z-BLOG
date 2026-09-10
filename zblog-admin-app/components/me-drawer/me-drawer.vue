<template>
  <view class="drawer" :class="{ 'drawer--open': open }">
    <!-- 半透明遮罩，点一下收起；挡住背景滚动 -->
    <view class="drawer__mask" @click="close" @touchmove.stop.prevent="noop"></view>

    <!-- 左侧面板 -->
    <view class="drawer__panel" :style="{ paddingTop: statusBarHeight + 'px' }">
      <scroll-view class="drawer__scroll" scroll-y>
        <view class="drawer__inner">

          <!-- 个人资料头：点开进「个人资料」 -->
          <view class="me" hover-class="me--press" :hover-stay-time="60" @click="go('/pages/profile/profile')">
            <image v-if="avatarUrl" class="me__ava" :src="avatarUrl" mode="aspectFill" />
            <view v-else class="me__ava me__ava--empty"><text class="me__letter">{{ initial }}</text></view>
            <view class="me__info">
              <text class="me__name">{{ profile.name || login || '未登录' }}</text>
              <text class="me__id">@{{ login }}</text>
              <text v-if="profile.blog" class="me__blog">{{ profile.blog }}</text>
            </view>
            <text class="me__arrow">›</text>
          </view>

          <!-- 常用 -->
          <view class="sect">
            <text class="sect__title">常用</text>
            <view class="tiles">
              <view v-for="t in commonTiles" :key="t.key"
                class="tile" hover-class="tile--press" :hover-stay-time="60" @click="onTile(t)">
                <view class="tile__ic" :style="{ background: t.grad }">
                  <image class="tile__ic-img" :src="ic(t.icon, '#fff')" mode="widthFix" />
                </view>
                <text class="tile__label">{{ t.label }}</text>
              </view>
            </view>
          </view>

          <!-- 管理（仅站长） -->
          <view v-if="owner" class="sect">
            <text class="sect__title">管理</text>
            <view class="tiles">
              <view v-for="t in manageTiles" :key="t.key"
                class="tile" hover-class="tile--press" :hover-stay-time="60" @click="onTile(t)">
                <view class="tile__ic" :style="{ background: t.grad }">
                  <image class="tile__ic-img" :src="ic(t.icon, '#fff')" mode="widthFix" />
                </view>
                <text class="tile__label">{{ t.label }}</text>
              </view>
            </view>
          </view>

          <!-- 门户应用：按类型分组 -->
          <view v-for="(g, gi) in appGroups" :key="'g' + gi" class="sect">
            <text class="sect__title">{{ g.title || '门户应用' }}</text>
            <view class="tiles">
              <view v-for="a in g.apps" :key="a.appKey"
                class="tile" hover-class="tile--press" :hover-stay-time="60" @click="openApp(a)">
                <view class="tile__ic tile__ic--app">
                  <image v-if="appIconMode(a) !== 'emoji'" class="tile__ic-img" :src="appIcon(a)" mode="widthFix" />
                  <text v-else class="tile__emoji">{{ a.icon }}</text>
                </view>
                <text class="tile__label">{{ a.title }}</text>
              </view>
            </view>
          </view>

          <!-- 退出登录 -->
          <view class="logout" hover-class="logout--press" :hover-stay-time="60" @click="confirmLogout">
            <text class="logout__text">退出登录</text>
          </view>

          <view style="height: 40rpx"></view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script>
import { getServer, getLogin, logout } from '../../utils/auth.js'
import { resetNotify } from '../../utils/notify.js'
import { iconUri, hasIcon } from '../../utils/icons.js'
import { meState, loadMe, clearMe, appEntry } from '../../utils/me.js'

export default {
  name: 'MeDrawer',
  props: {
    open: { type: Boolean, default: false },
  },
  data() {
    return { statusBarHeight: 20, login: '' }
  },
  computed: {
    profile()   { return meState.profile || {} },
    owner()     { return meState.owner },
    appGroups() { return meState.appGroups || [] },
    hasLinks()  { return meState.hasLinks },
    initial()   { return (this.profile.name || this.login || '?').charAt(0).toUpperCase() },
    avatarUrl() {
      const u = this.profile.avatarUrl
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    /** 常用：个人资料 / 设置 / 收藏链接（有才出现） */
    commonTiles() {
      const t = [
        { key: 'profile',  label: '个人资料', icon: 'user',     grad: 'linear-gradient(135deg,#6366f1,#4f46e5)', url: '/pages/profile/profile' },
        { key: 'settings', label: '设置',     icon: 'settings', grad: 'linear-gradient(135deg,#64748b,#475569)', url: '/pages/settings/settings' },
      ]
      if (this.hasLinks) t.push({ key: 'links', label: '收藏链接', icon: 'link', grad: 'linear-gradient(135deg,#06b6d4,#0891b2)', url: '/pages/links/links' })
      return t
    },
    /** 管理（站长）：内容各入口，各配一支彩色 */
    manageTiles() {
      return [
        { key: 'posts',  label: '文章管理', icon: 'file-text', grad: 'linear-gradient(135deg,#3b82f6,#2563eb)', url: '/pages/posts/posts' },
        { key: 'menus',  label: '导航菜单', icon: 'list',      grad: 'linear-gradient(135deg,#14b8a6,#0d9488)', url: '/pages/menus/menus' },
        { key: 'labels', label: '文章标签', icon: 'tag',       grad: 'linear-gradient(135deg,#f59e0b,#d97706)', url: '/pages/labels/labels' },
        { key: 'photos', label: '相册',     icon: 'image',     grad: 'linear-gradient(135deg,#ec4899,#db2777)', url: '/pages/photos/photos' },
        { key: 'music',  label: '音乐',     icon: 'music',     grad: 'linear-gradient(135deg,#a855f7,#7c3aed)', url: '/pages/music/music' },
        { key: 'apps',   label: '应用管理', icon: 'grid',      grad: 'linear-gradient(135deg,#22c55e,#16a34a)', url: '/pages/apps/apps' },
      ]
    },
  },
  watch: {
    // 每次打开抽屉：登录名同步，资料凉了就悄悄刷
    open(v) {
      if (!v) return
      this.login = getLogin()
      loadMe()
    },
  },
  mounted() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = getLogin()
    loadMe()
  },
  methods: {
    noop() {},
    ic(name, color) { return iconUri(name, color || '#2563eb') },
    close() { this.$emit('close') },

    onTile(t) { if (t.url) this.go(t.url) },
    go(url) { this.close(); uni.navigateTo({ url }) },

    appIconMode(a) {
      const raw = a.icon || ''
      if (/^(https?:)?\/\//.test(raw) || raw.charAt(0) === '/') return 'img'
      if (!raw || hasIcon(raw)) return 'svg'
      return 'emoji'
    },
    appIcon(a) {
      const raw = a.icon || ''
      if (this.appIconMode(a) === 'img') return raw
      const def = { blog: 'note', photos: 'image', link: 'link' }[a.module] || 'grid'
      const name = raw && hasIcon(raw) ? raw : def
      return iconUri(name, '#2563eb')
    },
    openApp(a) {
      const url = appEntry(a)
      if (!url) { uni.showToast({ title: '这个应用没有配置地址', icon: 'none' }); return }
      this.close()
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(url) +
             '&title=' + encodeURIComponent(a.title || ''),
      })
    },

    confirmLogout() {
      uni.showModal({
        title: '退出登录',
        content: '退出后需要重新输入账号密码。',
        confirmText: '退出', confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
          clearMe()
          resetNotify()
          await logout()
          uni.reLaunch({ url: '/pages/login/login' })
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
/* 整层铺满，关着时不吃点击 */
.drawer {
  position: fixed; inset: 0; z-index: 900;
  visibility: hidden; pointer-events: none;
}
.drawer--open { visibility: visible; pointer-events: auto; }

.drawer__mask {
  position: absolute; inset: 0;
  background: rgba(15, 23, 42, .42);
  opacity: 0; transition: opacity .28s ease;
}
.drawer--open .drawer__mask { opacity: 1; }

.drawer__panel {
  position: absolute; top: 0; left: 0; bottom: 0;
  width: 82%; max-width: 620rpx;
  background: #f4f6f9;
  box-shadow: 8rpx 0 40rpx rgba(15, 23, 42, .18);
  transform: translateX(-100%);
  transition: transform .3s cubic-bezier(.22, .61, .36, 1);
  display: flex; flex-direction: column;
}
.drawer--open .drawer__panel { transform: translateX(0); }

.drawer__scroll { flex: 1; height: 0; }
.drawer__inner { padding: 16rpx 24rpx 24rpx; }

/* 个人资料头 */
.me {
  display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: #fff; border-radius: 22rpx; padding: 26rpx 22rpx;
  border: 1rpx solid #e7eaf3;
}
.me--press { background: #f2f6f6; }
.me__ava { width: 108rpx; height: 108rpx; border-radius: 26rpx; background: #e7edee; flex-shrink: 0; }
.me__ava--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); }
.me__letter { font-size: 48rpx; font-weight: 700; color: #fff; }
.me__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.me__name { font-size: 32rpx; font-weight: 700; color: #16232b; }
.me__id { font-size: 23rpx; color: #869aa1; }
.me__blog { font-size: 22rpx; color: #2563eb; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.me__arrow { font-size: 40rpx; color: #bcc8ca; }

/* 分区 */
.sect { margin-top: 26rpx; }
.sect__title { display: block; font-size: 23rpx; font-weight: 600; color: #8a97a0; margin: 0 6rpx 14rpx; }

/* 彩色图标启动器：每行 4 个 */
.tiles { display: flex; flex-direction: row; flex-wrap: wrap; }
.tile {
  width: 25%; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
  padding: 6rpx 0 18rpx;
}
.tile--press { opacity: .6; }
.tile__ic {
  width: 96rpx; height: 96rpx; border-radius: 26rpx;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 8rpx 20rpx rgba(30, 41, 59, .12);
}
.tile__ic--app { background: #fff; border: 1rpx solid #e7eaf3; box-shadow: none; }
.tile__ic-img { width: 48rpx; height: 48rpx; }
.tile__emoji { font-size: 46rpx; line-height: 1; }
.tile__label {
  font-size: 22rpx; color: #465a61; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.logout {
  height: 92rpx; border-radius: 20rpx; background: #fff;
  border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center; margin-top: 36rpx;
}
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 28rpx; font-weight: 500; color: #dc2626; }
</style>
