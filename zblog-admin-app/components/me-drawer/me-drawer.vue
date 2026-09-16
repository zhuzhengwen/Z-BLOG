<template>
  <view class="drawer" :class="{ 'drawer--open': open }">
    <!-- 半透明遮罩，点一下收起；挡住背景滚动 -->
    <view class="drawer__mask" @click="close" @touchmove.stop.prevent="noop"></view>

    <!-- 左侧面板 -->
    <view class="drawer__panel" :style="{ paddingTop: statusBarHeight + 'px' }">
      <scroll-view class="drawer__scroll" scroll-y>
        <view class="drawer__inner">

          <!-- 个人资料头：纯白资料卡（不放背景图），点开进「个人资料」QQ 卡 -->
          <view class="hero" hover-class="hero--press" :hover-stay-time="60" @click="openMyProfile">
            <view class="hero__row">
              <image v-if="avatarUrl" class="hero__ava" :src="avatarUrl" mode="aspectFill" />
              <view v-else class="hero__ava hero__ava--empty" :style="{ background: avatarBg(login) }"><text class="hero__letter">{{ initial }}</text></view>
              <view class="hero__id">
                <text class="hero__name">{{ profile.name || login || '未登录' }}</text>
                <text class="hero__handle">@{{ login }}</text>
                <text v-if="profile.bio" class="hero__bio">{{ profile.bio }}</text>
              </view>
              <text class="hero__arrow">›</text>
            </view>
          </view>

          <!-- 常用（个人资料已在上方资料卡里，这里不再重复） -->
          <view v-if="commonTiles.length" class="sect">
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

          <!-- 公共管理：任何登录用户都能管自己的内容（站长则是全站） -->
          <view class="sect">
            <text class="sect__title">公共管理</text>
            <view class="tiles">
              <view v-for="t in commonManageTiles" :key="t.key"
                class="tile" hover-class="tile--press" :hover-stay-time="60" @click="onTile(t)">
                <view class="tile__ic" :style="{ background: t.grad }">
                  <image class="tile__ic-img" :src="ic(t.icon, '#fff')" mode="widthFix" />
                </view>
                <text class="tile__label">{{ t.label }}</text>
              </view>
            </view>
          </view>

          <!-- 站长管理：导航菜单、应用管理（仅站长） -->
          <view v-if="owner" class="sect">
            <text class="sect__title">站长管理</text>
            <view class="tiles">
              <view v-for="t in ownerManageTiles" :key="t.key"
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

          <view style="height: 24rpx"></view>
        </view>
      </scroll-view>

      <!-- 底部左下角：设置（退出登录已在设置页里，这里不再重复） -->
      <view class="drawer__foot" :style="{ paddingBottom: 'calc(20rpx + env(safe-area-inset-bottom))' }">
        <view class="foot-btn" hover-class="foot-btn--press" :hover-stay-time="60"
          @click="go('/pages/settings/settings')">
          <image class="foot-btn__ic" :src="ic('settings', '#566a71')" mode="widthFix" />
          <text class="foot-btn__text">设置</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { getServer, getLogin } from '../../utils/auth.js'
import { iconUri, hasIcon } from '../../utils/icons.js'
import { meState, loadMe, appEntry } from '../../utils/me.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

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
    /** 常用：收藏链接（有才出现）。个人资料看上方资料卡，设置在左下角脚栏 */
    commonTiles() {
      const t = []
      if (this.hasLinks) t.push({ key: 'links', label: '收藏链接', icon: 'link', grad: 'linear-gradient(135deg,#06b6d4,#0891b2)', url: '/pages/links/links' })
      return t
    },
    /** 公共管理（任何登录用户）：自己的文章/标签/图片/音乐，站长则是全站 */
    commonManageTiles() {
      return [
        { key: 'posts',  label: '文章管理', icon: 'file-text', grad: 'linear-gradient(135deg,#3b82f6,#2563eb)', url: '/pages/posts/posts' },
        { key: 'labels', label: '标签管理', icon: 'tag',       grad: 'linear-gradient(135deg,#f59e0b,#d97706)', url: '/pages/labels/labels' },
        { key: 'photos', label: '图片管理', icon: 'image',     grad: 'linear-gradient(135deg,#ec4899,#db2777)', url: '/pages/photos/photos' },
        { key: 'music',  label: '音乐管理', icon: 'music',     grad: 'linear-gradient(135deg,#a855f7,#7c3aed)', url: '/pages/music/music' },
      ]
    },
    /** 站长管理：导航菜单、应用管理（仅站长） */
    ownerManageTiles() {
      return [
        { key: 'menus', label: '导航菜单', icon: 'list', grad: 'linear-gradient(135deg,#14b8a6,#0d9488)', url: '/pages/menus/menus' },
        { key: 'apps',  label: '应用管理', icon: 'grid', grad: 'linear-gradient(135deg,#22c55e,#16a34a)', url: '/pages/apps/apps' },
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
    avatarBg,
    noop() {},
    ic(name, color) { return iconUri(name, color || this.$ink) },
    close() { this.$emit('close') },

    onTile(t) {
      if (t.url) this.go(t.url)
    },
    go(url) { this.close(); uni.navigateTo({ url }) },

    /** 打开「我的资料」：走仿 QQ 资料卡（relation=self），卡里有「编辑资料」入口 */
    openMyProfile() {
      const login = this.login || getLogin()
      if (!login) { this.go('/pages/profile/profile'); return }
      this.go('/pages/user-profile/user-profile?login=' + encodeURIComponent(login))
    },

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
      return iconUri(name, this.$ink)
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
  background: $scrim;
  opacity: 0; transition: opacity .28s ease;
}
.drawer--open .drawer__mask { opacity: 1; }

.drawer__panel {
  position: absolute; top: 0; left: 0; bottom: 0;
  width: 82%; max-width: 620rpx;
  background: $surface-press;
  box-shadow: $shadow-md;
  transform: translateX(-100%);
  transition: transform .3s cubic-bezier(.22, .61, .36, 1);
  display: flex; flex-direction: column;
}
.drawer--open .drawer__panel { transform: translateX(0); }

.drawer__scroll { flex: 1; height: 0; }
.drawer__inner { padding: 16rpx 24rpx 24rpx; }

/* 个人资料头：纯白资料卡（无背景图） */
.hero {
  background: $surface; border: 1rpx solid $border;
  border-radius: $radius-lg; padding: 26rpx 22rpx;
}
.hero--press { background: $surface-press; }
.hero__row { display: flex; flex-direction: row; align-items: center; gap: 20rpx; }
.hero__ava { width: 104rpx; height: 104rpx; border-radius: 50%; background: $avatar-empty; flex-shrink: 0; }
.hero__ava--empty { display: flex; align-items: center; justify-content: center; }
.hero__letter { font-size: 46rpx; font-weight: 700; color: #fff; }
.hero__id { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.hero__name { font-size: 34rpx; font-weight: 800; color: $ink;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hero__handle { font-size: 22rpx; color: $text-faint; }
.hero__arrow { font-size: 40rpx; color: $text-mute; }
.hero__bio { display: block; margin-top: 2rpx;
  font-size: 22rpx; color: $text-dim; line-height: 1.5;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

/* 分区 */
.sect { margin-top: 26rpx; }
.sect__title { display: block; font-size: 23rpx; font-weight: 600; color: $text-faint; margin: 0 6rpx 14rpx; }

/* 彩色图标启动器：每行 4 个 */
.tiles { display: flex; flex-direction: row; flex-wrap: wrap; }
.tile {
  width: 25%; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
  padding: 6rpx 0 18rpx;
}
.tile--press { opacity: .6; }
.tile__ic {
  width: 78rpx; height: 78rpx; border-radius: $radius-lg;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 6rpx 16rpx rgba(30, 41, 59, .12);
}
.tile__ic--app { background: $surface; border: 1rpx solid $border; box-shadow: none; }
.tile__ic-img { width: 38rpx; height: 38rpx; }
.tile__emoji { font-size: 38rpx; line-height: 1; }
.tile__label {
  font-size: 22rpx; color: $text-dim; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 底部脚栏：设置，靠左下角（无边框） */
.drawer__foot {
  flex-shrink: 0;
  display: flex; flex-direction: row; align-items: center; gap: 16rpx;
  padding: 16rpx 24rpx 20rpx;
  border-top: 1rpx solid $border;
  background: $surface-press;
}
.foot-btn {
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  height: 72rpx; padding: 0 20rpx; border-radius: $radius-md;
  background: transparent; border: none;
}
.foot-btn--press { background: $surface-2; }
.foot-btn__ic { width: 32rpx; height: 32rpx; flex-shrink: 0; }
.foot-btn__text { font-size: 26rpx; color: $text-dim; font-weight: 500; }
</style>
