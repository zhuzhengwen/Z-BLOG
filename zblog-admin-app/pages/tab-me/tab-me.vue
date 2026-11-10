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
          <view v-else class="profile__avatar profile__avatar--empty" :style="{ background: avatarBg(login) }"><text class="profile__letter">{{ initial }}</text></view>
          <view class="profile__info">
            <text class="profile__name">{{ profile.name || login || '未登录' }}</text>
            <text class="profile__id">@{{ login }}</text>
            <text v-if="profile.blog" class="profile__blog">{{ profile.blog }}</text>
          </view>
          <text class="profile__arrow">›</text>
        </view>

        <!-- 门户应用：按应用类型分组展示，和门户首页一致。分组标题即类型名，
             未归类的一组垫在最后，标题回退成「门户应用」。 -->
        <view v-for="(g, gi) in appGroups" :key="'g' + gi" class="fold">
          <view class="fold__head" hover-class="fold__head--press" :hover-stay-time="60"
            @click="toggle('apps' + gi)">
            <text class="fold__title">{{ g.title || '门户应用' }}</text>
            <text class="fold__count">{{ g.apps.length }}</text>
            <text class="fold__chev" :class="{ 'fold__chev--on': !isCollapsed('apps' + gi) }">›</text>
          </view>
          <view v-if="!isCollapsed('apps' + gi)" class="apps">
            <view v-for="a in g.apps" :key="a.appKey"
              class="app" hover-class="app--press" :hover-stay-time="60" @click="openApp(a)">
              <view class="app__tile">
                <image v-if="appIconMode(a) !== 'emoji'" class="app__icon" :src="appIcon(a)" mode="widthFix" />
                <text v-else class="app__emoji">{{ a.icon }}</text>
              </view>
              <text class="app__name">{{ a.title }}</text>
            </view>
          </view>
        </view>

        <!-- 收藏链接：有收藏的网址就摆一张入口卡片，点开进 App 原生列表页。
             不需要为它建应用 —— 和门户首页那块墙一样，有内容就自己出现 -->
        <view v-if="hasLinks" class="fold fold--single"
          hover-class="fold__head--press" :hover-stay-time="60"
          @click="go('/pages/links/links')">
          <view class="fold__head fold__head--flat">
            <view class="fold__ic"><image class="fold__ic-img" :src="ic('link')" mode="widthFix" /></view>
            <text class="fold__title fold__title--wchip">收藏链接</text>
            <text class="fold__chev fold__chev--go">›</text>
          </view>
        </view>

        <view class="fold fold--single" hover-class="fold__head--press" :hover-stay-time="60"
          @click="go('/pages/family/family')">
          <view class="fold__head fold__head--flat">
            <view class="fold__ic"><image class="fold__ic-img" :src="ic('grid')" mode="widthFix" /></view>
            <text class="fold__title fold__title--wchip">家庭物品</text>
            <text class="fold__chev fold__chev--go">›</text>
          </view>
        </view>

        <!-- 内容管理（仅站长） -->
        <view v-if="owner" class="fold">
          <view class="fold__head" hover-class="fold__head--press" :hover-stay-time="60"
            @click="toggle('content')">
            <text class="fold__title">内容管理</text>
            <text class="fold__count">6</text>
            <text class="fold__chev" :class="{ 'fold__chev--on': !isCollapsed('content') }">›</text>
          </view>
          <view v-if="!isCollapsed('content')" class="group group--nested">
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
        </view>

        <!-- 设置 -->
        <view class="fold">
          <view class="fold__head" hover-class="fold__head--press" :hover-stay-time="60"
            @click="toggle('settings')">
            <text class="fold__title">设置</text>
            <text class="fold__count">2</text>
            <text class="fold__chev" :class="{ 'fold__chev--on': !isCollapsed('settings') }">›</text>
          </view>
          <view v-if="!isCollapsed('settings')" class="group group--nested">
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/profile/profile')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('user')" mode="widthFix" /></view>
              <text class="item__title">个人资料 · 网站</text><text class="item__arrow">›</text>
            </view>
            <view class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="go('/pages/settings/settings')">
              <view class="item__chip"><image class="item__chip-img" :src="ic('settings')" mode="widthFix" /></view>
              <text class="item__title">站点与连接设置</text><text class="item__arrow">›</text>
            </view>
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
import { clearMe } from '../../utils/me.js'
import { iconUri, hasIcon } from '../../utils/icons.js'
import { onWall, onGrid, normalizeUrl } from '../../utils/links.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

/**
 * 模块级缓存：从「我的」离开再回来时不用再全部拉一遍网络，秒开。
 * 只有第一次进来 / 手动下拉刷新 / 缓存过期时才走真正的网络。
 * TTL 5 分钟：够长到覆盖典型的「切走看聊天再回来」场景，
 * 又不至于站长在别的地方新加了应用还看不到。
 */
const CACHE_TTL = 5 * 60 * 1000
let cache = { at: 0, data: null }

export default {
  data() {
    return {
      login: '', owner: false, profile: {}, appGroups: [], hasLinks: false, statusBarHeight: 20,
      // 分组默认收起：这是「简约」的核心，页面第一屏只有个人资料 + 几个组名，不再是长长一坨
      // 用一个 map 记录「已经打开的」；不在 map 里的都是收起态
      opened: {},
    }
  },
  computed: {
    initial() { return (this.profile.name || this.login || '?').charAt(0).toUpperCase() },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = getLogin()
    // 首次挂载：能吃缓存立刻上屏，凉了才走网络
    this.applyCache()
    if (!this.hasFreshCache()) this.load()
  },
  onShow() {
    startNotify()
    // 切回本页：缓存新鲜就啥也不做（避免每次卡顿一下）；过期了才悄悄刷
    this.applyCache()
    if (!this.hasFreshCache()) this.load()
  },
  methods: {
    avatarBg,
    ic(name) { return iconUri(name, this.$ink) },

    /** 分组是否收起：默认全收起，只有点开过的才是展开 */
    isCollapsed(key) { return !this.opened[key] },
    /** 点头部切换收起态；用 $set 让 Vue 追踪新 key */
    toggle(key) { this.$set(this.opened, key, !this.opened[key]) },

    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    /** 缓存是否还新鲜（未过期且有内容） */
    hasFreshCache() {
      return !!(cache.data && (Date.now() - cache.at) < CACHE_TTL)
    },
    /** 把缓存塞进 data —— 上屏是同步的，没有等待网络的那截空窗 */
    applyCache() {
      if (!cache.data) return
      const d = cache.data
      this.profile   = d.profile
      this.login     = d.profile.login || this.login
      this.owner     = d.owner
      this.appGroups = d.appGroups
      this.hasLinks  = d.hasLinks
    },
    async load() {
      // 三条请求并行发出，谁快谁先到；比原来串行少等两个 RTT
      const [profile, who, cfg] = await Promise.all([
        api.getMyProfile().catch(() => null),
        api.whoami().catch(() => null),
        api.siteConfig().catch(() => null),
      ])

      if (profile) {
        this.profile = profile
        this.login = profile.login || this.login
      }
      this.owner = !!(who && who.user && who.user.owner)

      if (cfg) {
        const list = cfg.apps || []
        const usable = list.filter((a) => a.enabled !== false && this.appEntry(a))
        const apps = usable.filter(onGrid)
        this.hasLinks = list.some(onWall)
        this.appGroups = this.groupApps(apps, cfg.categories || [])
      } else {
        this.appGroups = []
        this.hasLinks = false
      }

      // 存进模块级缓存，下次 onShow 直接同步上屏
      cache = { at: Date.now(), data: {
        profile: this.profile, owner: this.owner,
        appGroups: this.appGroups, hasLinks: this.hasLinks,
      } }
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
      return iconUri(name, this.$ink)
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
    /** 带 fail：目标页不在当前包里时 navigateTo 是静默失败的，点了像按钮坏了 */
    go(url) {
      uni.navigateTo({
        url,
        fail: () => uni.showToast({ title: '这一页在当前版本里还没有，更新 App 后再试', icon: 'none', duration: 2600 }),
      })
    },
    confirmLogout() {
      uni.showModal({
        title: '退出登录',
        content: '退出后需要重新输入账号密码。',
        confirmText: '退出', confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          // 缓存跟着账号走：换人前先抹掉，别把上一位的资料带过来
          cache = { at: 0, data: null }
          clearMe()        // 抽屉/顶栏共用的 meState 也要清（owner 标记尤其不能留）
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
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 0 18rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: $ink; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.profile { display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: $surface; border: 1rpx solid $border; border-radius: $radius-lg; padding: 30rpx 26rpx; }
.profile--press { background: $surface-press; }
.profile__avatar { width: 128rpx; height: 128rpx; border-radius: $radius-xl; background: $avatar-empty; flex-shrink: 0; }
.profile__avatar--empty { display: flex; align-items: center; justify-content: center; }
.profile__letter { font-size: 56rpx; font-weight: 700; color: #fff; }
.profile__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.profile__name { font-size: 34rpx; font-weight: 700; color: $ink; }
.profile__id { font-size: 24rpx; color: $text-faint; }
.profile__blog { font-size: 23rpx; color: $primary; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile__arrow { font-size: 44rpx; color: $text-mute; }

/* ── 折叠分组：一张白卡，头部当点击区。收起时只有头部一行 ───── */
.fold {
  background: $surface;
  border: 1rpx solid $border;
  border-radius: $radius-lg;
  overflow: hidden;
  margin-top: 18rpx;
}
.fold--single { padding: 0; }

.fold__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 26rpx;
  gap: 14rpx;
}
.fold__head--press { background: $surface-press; }
.fold__head--flat  { padding: 26rpx 26rpx; }

.fold__title { flex: 1; font-size: 28rpx; font-weight: 600; color: $ink; }
.fold__title--wchip { margin-left: 4rpx; }

.fold__count {
  min-width: 40rpx; height: 36rpx; padding: 0 12rpx; border-radius: $radius-md;
  background: $surface-press; color: $text-dim;
  font-size: 20rpx; font-weight: 600; line-height: 36rpx; text-align: center;
}

.fold__chev {
  font-size: 40rpx; color: $text-mute; line-height: 1;
  transition: transform .2s ease;
}
.fold__chev--on { transform: rotate(90deg); color: $primary; }
.fold__chev--go { color: $text-mute; }

.fold__ic {
  width: 56rpx; height: 56rpx; border-radius: $radius-md;
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.fold__ic-img { width: 32rpx; height: 32rpx; }

/* 门户应用：一排图标启动器（每行 4 个）。作为 fold 的展开内容出现 */
.apps {
  display: flex; flex-direction: row; flex-wrap: wrap;
  padding: 8rpx 12rpx 12rpx;
  border-top: 1rpx solid $hairline;
}
.app {
  width: 25%; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 12rpx;
  padding: 16rpx 0 20rpx;
}
.app--press { opacity: .6; }
.app__tile {
  position: relative; overflow: hidden;
  width: 92rpx; height: 92rpx; border-radius: $radius-lg;
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  display: flex; align-items: center; justify-content: center;
}
.app__icon { width: 46rpx; height: 46rpx; }
.app__emoji { font-size: 44rpx; line-height: 1; }
.app__name {
  font-size: 22rpx; color: $text-dim; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 内嵌在 fold 里的列表：去掉外框，靠 fold 卡承担边框 */
.group { background: $surface; }
.group--nested { border-top: 1rpx solid $hairline; }

.item {
  display: flex; flex-direction: row; align-items: center;
  padding: 22rpx 26rpx; gap: 20rpx;
  border-bottom: 1rpx solid $hairline;
}
.item--last { border-bottom: none; }
.item--press { background: $surface-press; }
.item__chip {
  width: 60rpx; height: 60rpx; border-radius: $radius-md;
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.item__chip-img { width: 34rpx; height: 34rpx; }
.item__title { flex: 1; font-size: 27rpx; color: $ink; }
.item__arrow { font-size: 38rpx; color: $text-mute; }

.logout { height: 96rpx; border-radius: $radius-md; background: $surface; border: 1rpx solid rgba(220, 38, 38, .25);
  display: flex; align-items: center; justify-content: center; margin-top: 40rpx; }
.logout--press { background: rgba(220, 38, 38, .06); }
.logout__text { font-size: 29rpx; font-weight: 500; color: $danger; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
