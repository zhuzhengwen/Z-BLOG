<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <text class="topbar__title">我的</text>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <!-- 个人资料卡 -->
        <view class="profile" hover-class="profile--press" :hover-stay-time="60" @click="editProfile">
          <image v-if="profile.avatarUrl" class="profile__avatar" :src="fullUrl(profile.avatarUrl)" mode="aspectFill" />
          <view v-else class="profile__avatar profile__avatar--empty"><text class="profile__letter">{{ initial }}</text></view>
          <view class="profile__info">
            <text class="profile__name">{{ profile.name || login || '未登录' }}</text>
            <text class="profile__id">@{{ login }}</text>
            <text v-if="profile.blog" class="profile__blog">{{ profile.blog }}</text>
          </view>
          <text class="profile__arrow">›</text>
        </view>

        <!-- 门户应用：所有可见应用的访问入口，人人可见 -->
        <block v-if="apps.length">
          <text class="group-label">门户应用</text>
          <view class="apps">
            <view v-for="a in apps" :key="a.appKey"
              class="app" hover-class="app--press" :hover-stay-time="60" @click="openApp(a)">
              <view class="app__tile"><image class="app__icon" :src="appIcon(a)" mode="widthFix" /></view>
              <text class="app__name">{{ a.title }}</text>
            </view>
          </view>
        </block>

        <!-- 收藏链接：站长收藏的外链平铺成入口，和门户应用一样每行最多 4 个 -->
        <block v-if="favLinks.length">
          <text class="group-label">收藏链接</text>
          <view class="apps">
            <view v-for="(l, i) in favLinks" :key="l.number"
              class="app" hover-class="app--press" :hover-stay-time="60" @click="openLink(l)">
              <view class="app__tile app__tile--link" :style="{ background: tint(i) }">
                <text class="app__tile-letter">{{ initialOf(l.title) }}</text>
                <image v-if="l.fav" class="app__tile-fav" :src="l.fav" mode="aspectFill" @error="l.fav = ''" />
              </view>
              <text class="app__name">{{ l.title }}</text>
            </view>
          </view>
        </block>

        <!-- 内容管理（仅站长） -->
        <block v-if="owner">
          <text class="group-label">内容管理</text>
          <view class="group">
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/posts/posts')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('file-text')" mode="widthFix" /></view>
              <text class="item__title">文章管理</text><text class="item__arrow">›</text>
            </view>
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/menus/menus')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('list')" mode="widthFix" /></view>
              <text class="item__title">导航菜单</text><text class="item__arrow">›</text>
            </view>
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/labels/labels')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('tag')" mode="widthFix" /></view>
              <text class="item__title">文章标签</text><text class="item__arrow">›</text>
            </view>
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/photos/photos')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('image')" mode="widthFix" /></view>
              <text class="item__title">相册</text><text class="item__arrow">›</text>
            </view>
            <view class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/apps/apps')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('grid')" mode="widthFix" /></view>
              <text class="item__title">应用管理</text><text class="item__arrow">›</text>
            </view>
          </view>
        </block>

        <!-- 设置 -->
        <text class="group-label">设置</text>
        <view class="group">
          <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/profile/profile')">
            <view class="item__chip"><image class="item__chip-img" :src="ic('user')" mode="widthFix" /></view>
            <text class="item__title">个人资料 · 网站</text><text class="item__arrow">›</text>
          </view>
          <view class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/settings/settings')">
            <view class="item__chip"><image class="item__chip-img" :src="ic('settings')" mode="widthFix" /></view>
            <text class="item__title">站点与连接设置</text><text class="item__arrow">›</text>
          </view>
        </view>

        <view class="logout" hover-class="logout--press" :hover-stay-time="60" @click="confirmLogout">
          <text class="logout__text">退出登录</text>
        </view>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <tab-bar active="me" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer, getLogin, logout } from '../../utils/auth.js'
import { resetNotify, startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'

const LINK_COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b',
                     '#ef4444', '#ec4899', '#6366f1', '#14b8a6', '#f97316']

export default {
  data() {
    return { login: '', owner: false, profile: {}, apps: [], favLinks: [], statusBarHeight: 20 }
  },
  computed: {
    initial() { return (this.profile.name || this.login || '?').charAt(0).toUpperCase() },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = getLogin()
  },
  onShow() { startNotify(); this.load() },
  methods: {
    ic(name) { return iconUri(name, '#2563eb') },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      try {
        this.profile = await api.getMyProfile() || {}
        this.login = this.profile.login || this.login
      } catch (e) { /* 拿不到资料不致命 */ }
      try {
        const who = await api.whoami()
        this.owner = !!(who && who.user && who.user.owner)
      } catch (e) { /* 默认不显示管理入口 */ }
      try {
        const list = await api.siteApps() || []
        // 只留启用的，外链缺地址的也过滤掉，免得点了个死链
        const usable = list.filter((a) => a.enabled !== false && this.appEntry(a))
        // 收藏链接不再当成一个「门户应用」图标，而是把它收藏的链接单独平铺在下面
        this.apps = usable.filter((a) => a.module !== 'favlinks')
        if (usable.some((a) => a.module === 'favlinks')) this.loadFavLinks()
        else this.favLinks = []
      } catch (e) { this.apps = []; this.favLinks = [] /* 拉不到就不显示这一栏 */ }
    },

    // ── 收藏链接（和门户「收藏链接」分类同源：打了 link 标签的文章）──
    tint(i) { return LINK_COLORS[i % LINK_COLORS.length] },
    initialOf(n) { return (n || '?').charAt(0).toUpperCase() },

    /** 和门户 portal.js#linkMenuId 一致：找派生 label 为 'link' 的菜单 */
    async linkFilter() {
      try {
        const menus = await api.siteMenus() || []
        const hit = menus.find((m) => (m.kind === 'label' ? m.target : m.title) === 'link')
        if (hit && hit.id) return 'menu=' + hit.id
      } catch (e) { /* 拿不到菜单就用标签兜底 */ }
      return 'label=link'
    },

    async loadFavLinks() {
      try {
        const filter = await this.linkFilter()
        const login = getLogin()
        const data = await api.publicPosts(
          filter + '&perPage=100&page=1' + (login ? '&u=' + encodeURIComponent(login) : ''))
        const items = (data && data.items) || []
        this.favLinks = items.map((it) => this.toLink(it))
      } catch (e) { this.favLinks = [] }
    },

    /** 正文里第一个 http(s):// 或 www. 网址，就是这条收藏的目标地址 */
    toLink(it) {
      const body = (it.body || '').trim()
      const m = body.match(/(https?:\/\/|www\.)[^\s<>"'\]]+/)
      let url = m ? m[0] : ''
      if (url.indexOf('www.') === 0) url = 'https://' + url
      let host = ''
      let fav = ''
      if (url) {
        host = url.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0]
        if (host) {
          fav = 'https://wsrv.nl/?url=' +
            encodeURIComponent('https://icons.duckduckgo.com/ip3/' + host + '.ico') +
            '&w=64&output=webp'
        }
      }
      return { number: it.number, title: it.title || '(无标题)', url: url || '', host, fav }
    },

    openLink(l) {
      // 有外链就在 App 内打开那个网址；没有就打开这篇文章
      const url = l.url
        ? l.url
        : getServer().replace(/\/$/, '') + '/blog.html#/post/' + l.number
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(url) +
             '&title=' + encodeURIComponent(l.title),
      })
    },

    // ── 门户应用入口 ──────────────────────────────────────
    /** 每个 module 该跳哪，镜像门户 js/modules.js 里的 entry() */
    appEntry(a) {
      const base = getServer().replace(/\/$/, '')
      let cfg = {}
      try { cfg = a.config ? JSON.parse(a.config) : {} } catch (e) { cfg = {} }
      switch (a.module) {
        case 'blog':     return base + '/blog.html'
        case 'photos':   return base + '/photos.html'
        case 'page':     return base + '/blog.html#/p/' + encodeURIComponent(cfg.slug || '')
        case 'favlinks': return base + '/blog.html#/category/link'
        case 'link':     return cfg.url || ''
        default:         return base + '/'   // 兜底：门户首页
      }
    },
    /** module → 图标名，统一走蓝色线性图标，不花 */
    appIcon(a) {
      const map = { blog: 'file-text', photos: 'image', page: 'file-text', link: 'link', favlinks: 'link' }
      return iconUri(map[a.module] || 'grid', '#2563eb')
    },
    openApp(a) {
      // 收藏链接走 App 原生列表页，别塞进 webview
      if (a.module === 'favlinks') {
        uni.navigateTo({ url: '/pages/links/links' })
        return
      }
      const url = this.appEntry(a)
      if (!url) { uni.showToast({ title: '这个应用没有配置地址', icon: 'none' }); return }
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(url) +
             '&title=' + encodeURIComponent(a.title || ''),
      })
    },

    editProfile() { uni.navigateTo({ url: '/pages/profile/profile' }) },
    go(url) { uni.navigateTo({ url }) },
    confirmLogout() {
      uni.showModal({
        title: '退出登录',
        content: '退出后需要重新输入账号密码。',
        confirmText: '退出', confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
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
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 32rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 0 18rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.profile { display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; padding: 32rpx 28rpx; }
.profile--press { background: #f8fafc; }
.profile__avatar { width: 128rpx; height: 128rpx; border-radius: 28rpx; background: #eef1f6; flex-shrink: 0; }
.profile__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.profile__letter { font-size: 56rpx; font-weight: 700; color: #fff; }
.profile__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.profile__name { font-size: 34rpx; font-weight: 700; color: #18212f; }
.profile__id { font-size: 24rpx; color: #94a3b8; }
.profile__blog { font-size: 23rpx; color: #2563eb; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile__arrow { font-size: 44rpx; color: #cbd3dd; }

.group-label { display: block; font-size: 23rpx; color: #94a3b8; margin: 34rpx 8rpx 14rpx; }
.group { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; overflow: hidden; }

/* 门户应用：一排图标启动器（每行 4 个，超出自动换行） */
.apps {
  display: flex; flex-direction: row; flex-wrap: wrap;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx;
  padding: 24rpx 12rpx 8rpx;
}
.app {
  width: 25%; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
  padding: 8rpx 0 24rpx;
}
.app--press { opacity: .6; }
.app__tile {
  position: relative; overflow: hidden;
  width: 92rpx; height: 92rpx; border-radius: 24rpx;
  background: rgba(37, 99, 235, .1);
  display: flex; align-items: center; justify-content: center;
}
.app__icon { width: 46rpx; height: 46rpx; }
/* 收藏链接磁贴：底色首字母 +（能拿到就盖上）站点 favicon */
.app__tile-letter { font-size: 42rpx; font-weight: 700; color: #fff; }
.app__tile-fav { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }
.app__name {
  font-size: 22rpx; color: #475569; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.item { display: flex; flex-direction: row; align-items: center; padding: 26rpx 28rpx; border-bottom: 1rpx solid #f1f4f8; gap: 20rpx; }
.item--last { border-bottom: none; }
.item--press { background: #f8fafc; }
.item__chip { width: 60rpx; height: 60rpx; border-radius: 16rpx; background: rgba(37, 99, 235, .1);
  display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.item__chip-img { width: 34rpx; height: 34rpx; }
.item__title { flex: 1; font-size: 28rpx; color: #18212f; }
.item__arrow { font-size: 40rpx; color: #cbd3dd; }

.logout { height: 96rpx; border-radius: 20rpx; background: #fff; border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center; margin-top: 40rpx; }
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 29rpx; font-weight: 500; color: #dc2626; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
