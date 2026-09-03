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

        <!-- 门户应用：按应用类型分组展示，和门户首页一致。分组标题即类型名，
             未归类的一组垫在最后，标题回退成「门户应用」。 -->
        <block v-for="(g, gi) in appGroups" :key="'g' + gi">
          <text class="group-label">{{ g.title || '门户应用' }}</text>
          <view class="apps">
            <view v-for="a in g.apps" :key="a.appKey"
              class="app" hover-class="app--press" :hover-stay-time="60" @click="openApp(a)">
              <view class="app__tile">
                <image v-if="appIconMode(a) !== 'emoji'" class="app__icon" :src="appIcon(a)" mode="widthFix" />
                <text v-else class="app__emoji">{{ a.icon }}</text>
              </view>
              <text class="app__name">{{ a.title }}</text>
            </view>
          </view>
        </block>

        <!-- 收藏链接：有收藏的网址就摆一张入口卡片，点开进 App 原生列表页。
             不需要为它建应用 —— 和门户首页那块墙一样，有内容就自己出现 -->
        <view v-if="hasLinks" class="group group--gap" hover-class="item--press" :hover-stay-time="60"
          @click="go('/pages/links/links')">
          <view class="item item--last">
            <view class="item__chip"><image class="item__chip-img" :src="ic('link')" mode="widthFix" /></view>
            <text class="item__title">收藏链接</text><text class="item__arrow">›</text>
          </view>
        </view>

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
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/music/music')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('music')" mode="widthFix" /></view>
              <text class="item__title">音乐</text><text class="item__arrow">›</text>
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
import { iconUri, hasIcon } from '../../utils/icons.js'
import { onWall, onGrid, normalizeUrl } from '../../utils/links.js'

export default {
  data() {
    return { login: '', owner: false, profile: {}, appGroups: [], hasLinks: false, statusBarHeight: 20 }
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
    ic(name) { return iconUri(name, '#12808c') },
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
        // 一次拿齐 apps 与 categories（应用类型），按类型分组，和门户首页一致
        const cfg = await api.siteConfig() || {}
        const list = cfg.apps || []
        // 只留启用的，外链缺地址的也过滤掉，免得点了个死链
        const usable = list.filter((a) => a.enabled !== false && this.appEntry(a))
        // 勾了「只在博客链接展示」的网址是墙条目，不在图标网格里露面
        const apps = usable.filter(onGrid)
        // 收藏链接卡片：有收藏的网址才显示
        this.hasLinks = list.some(onWall)
        this.appGroups = this.groupApps(apps, cfg.categories || [])
      } catch (e) { this.appGroups = []; this.hasLinks = false /* 拉不到就不显示 */ }
    },

    /**
     * 按应用类型分组，镜像门户 portal.js#renderApps：
     * 类型按后台排序（categories 已按 sortOrder 返回），组内保持应用自身顺序；
     * 归不到任何类型的应用（categoryId 为空或该类型已删）垫在最后一组（无标题）；
     * 空的类型整组不出现。
     */
    groupApps(apps, categories) {
      const byId = {}
      const groups = (categories || []).map((c) => {
        const g = { title: c.title, apps: [] }
        byId[c.id] = g
        return g
      })
      const rest = { title: '', apps: [] }
      apps.forEach((a) => { (byId[a.categoryId] || rest).apps.push(a) })
      if (rest.apps.length) groups.push(rest)
      return groups.filter((g) => g.apps.length)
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
        // 缺协议的补 https://，站内绝对路径（/blog.html#…）补上服务器地址，
        // 不然 webview 拿到的是个拼不出主机的相对路径
        case 'link':     return this.absolute(normalizeUrl(cfg.url), base)
        default:         return base + '/'   // 兜底：门户首页
      }
    },
    /**
     * 图标按三档解析，和门户 portal.js#iconHtml 一致：图片地址 / 图标名 / emoji。
     * 站长在 PC 上给应用挑的图标照原样显示；只是这里的单色图标统一走蓝色、不花，
     * 是「我的」页的设计选择，不改图标本身。
     */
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
      return iconUri(name, '#12808c')
    },
    /** 站内绝对路径补上服务器地址；已经是整地址的原样返回 */
    absolute(url, base) {
      return url.charAt(0) === '/' ? base + url : url
    },
    openApp(a) {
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
.page { height: 100vh; display: flex; flex-direction: column; background: #eef2f3; }

.topbar { background: #fff; border-bottom: 1rpx solid #e2e9ea; padding: 0 32rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 0 18rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: #16232b; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.profile { display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx; padding: 32rpx 28rpx; }
.profile--press { background: #f2f6f6; }
.profile__avatar { width: 128rpx; height: 128rpx; border-radius: 28rpx; background: #e7edee; flex-shrink: 0; }
.profile__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%); }
.profile__letter { font-size: 56rpx; font-weight: 700; color: #fff; }
.profile__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.profile__name { font-size: 34rpx; font-weight: 700; color: #16232b; }
.profile__id { font-size: 24rpx; color: #869aa1; }
.profile__blog { font-size: 23rpx; color: #12808c; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile__arrow { font-size: 44rpx; color: #bcc8ca; }

.group-label { display: block; font-size: 23rpx; color: #869aa1; margin: 34rpx 8rpx 14rpx; }
.group { background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx; overflow: hidden; }
/* 紧跟门户应用下方的独立入口卡片：不带分组标题，靠自身留出上间距 */
.group--gap { margin-top: 24rpx; }

/* 门户应用：一排图标启动器（每行 4 个，超出自动换行） */
.apps {
  display: flex; flex-direction: row; flex-wrap: wrap;
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx;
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
  background: rgba(18, 128, 140, .1);
  display: flex; align-items: center; justify-content: center;
}
.app__icon { width: 46rpx; height: 46rpx; }
.app__emoji { font-size: 44rpx; line-height: 1; }
.app__name {
  font-size: 22rpx; color: #465a61; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.item { display: flex; flex-direction: row; align-items: center; padding: 26rpx 28rpx; border-bottom: 1rpx solid #e9eff0; gap: 20rpx; }
.item--last { border-bottom: none; }
.item--press { background: #f2f6f6; }
.item__chip { width: 60rpx; height: 60rpx; border-radius: 16rpx; background: rgba(18, 128, 140, .1);
  display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.item__chip-img { width: 34rpx; height: 34rpx; }
.item__title { flex: 1; font-size: 28rpx; color: #16232b; }
.item__arrow { font-size: 40rpx; color: #bcc8ca; }

.logout { height: 96rpx; border-radius: 20rpx; background: #fff; border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center; margin-top: 40rpx; }
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 29rpx; font-weight: 500; color: #dc2626; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
