<template>
  <view class="page">
    <view class="top" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="top__row">
        <view class="top__nav">
          <button class="top__tab" :class="{ 'top__tab--active': section === 'apps' }" @click="section = 'apps'">应用</button>
          <button class="top__tab" :class="{ 'top__tab--active': section === 'reading' }" @click="section = 'reading'">阅读</button>
        </view>
        <button class="top__message" aria-label="消息" @click="openMessages">
          <image :src="icon('message', $tone('primary'))" mode="aspectFit" />
          <text v-if="unread" class="top__badge">{{ unread > 99 ? '99+' : unread }}</text>
        </button>
      </view>
      <view v-if="section === 'apps'" class="search">
        <image :src="icon('search', $tone('faint'))" mode="aspectFit" />
        <input v-model="keyword" placeholder="搜索功能" placeholder-class="search__placeholder" confirm-type="search" />
        <text v-if="keyword" class="search__clear" @click="keyword = ''">清除</text>
      </view>
    </view>

    <reading-feed v-if="readingOpened" v-show="section === 'reading'" />
    <scroll-view v-show="section === 'apps'" class="body" scroll-y>
      <view class="body__inner">
        <view v-if="!keyword" class="section">
          <view class="section__heading"><text class="section__title">常用</text><text class="section__action" @click="editing = !editing">{{ editing ? '完成' : '编辑' }}</text></view>
          <view class="favorites">
            <view v-for="item in favoriteItems" :key="item.id" class="favorite" hover-class="tile--press" @click="open(item)">
              <view class="favorite__icon" :class="'tone-' + item.tone"><image v-if="item.image" :src="item.image" mode="aspectFit" /><text v-else-if="item.emoji">{{ item.emoji }}</text><image v-else :src="icon(item.icon, iconColor(item.tone))" mode="aspectFit" /><text v-if="editing" class="favorite__remove">−</text></view>
              <text class="favorite__label">{{ item.title }}</text>
            </view>
            <view v-if="!favoriteItems.length" class="favorites__empty">从下方功能中添加常用入口</view>
          </view>
        </view>

        <view class="divider" v-if="!keyword"></view>
        <view class="section__heading all-heading"><text class="section__title">全部功能</text><text class="section__count">{{ resultCount }} 项</text></view>
        <view v-for="group in visibleGroups" :key="group.key" class="group">
          <text class="group__title">{{ group.title }}</text>
          <view class="grid">
            <view v-for="item in group.items" :key="item.id" class="tile" hover-class="tile--press" @click="open(item)">
              <view class="tile__icon" :class="'tone-' + item.tone"><image v-if="item.image" :src="item.image" mode="aspectFit" /><text v-else-if="item.emoji">{{ item.emoji }}</text><image v-else :src="icon(item.icon, iconColor(item.tone))" mode="aspectFit" /><text v-if="editing && favoriteIds.indexOf(item.id) >= 0" class="tile__mark">✓</text></view>
              <text class="tile__label">{{ item.title }}</text>
            </view>
          </view>
        </view>
        <view v-if="!resultCount" class="empty">没有找到这个功能</view>
        <view class="tabbar-space"></view>
      </view>
    </scroll-view>
    <tab-bar active="home" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getLogin, getServer, isLoggedIn } from '../../utils/auth.js'
import { iconUri, hasIcon } from '../../utils/icons.js'
import { onGrid, normalizeUrl } from '../../utils/links.js'
import { isDark } from '../../utils/theme.js'
import { store } from '../../utils/store.js'
import ReadingFeed from '../../components/reading-feed/reading-feed.vue'

const FAVORITES = 'zblog_home_favorites_'
const DEFAULT_FAVORITES = ['blog', 'family', 'approval', 'messages']
const ICON_COLORS = { green: '#008478', amber: '#a95a19', blue: '#1764d9', rose: '#7440c6', clay: '#b64c15' }
const ICON_COLORS_DARK = { green: '#a4c7ad', amber: '#d7ba7a', blue: '#a6bedb', rose: '#d5a8c6', clay: '#dbac96' }

const FAMILY = [
  { id: 'family', title: '家庭物品', icon: 'box', tone: 'green', route: '/pages/family/family' },
  { id: 'approval', title: '购入审批', icon: 'check', tone: 'amber', route: '/pages/family/family?view=approval' },
  { id: 'reports', title: '分类报表', icon: 'chart', tone: 'blue', route: '/pages/family/family?view=reports' },
]
const BLOG = [
  { id: 'blog', title: '博客', icon: 'note', tone: 'blue' },
  { id: 'photos', title: '相册', icon: 'image', tone: 'rose', web: '/photos.html' },
  { id: 'links', title: '收藏链接', icon: 'link', tone: 'amber', route: '/pages/links/links' },
]
const BLOG_MANAGE = [
  { id: 'posts', title: '文章管理', icon: 'file-text', tone: 'blue', route: '/pages/posts/posts' },
  { id: 'menus', title: '导航菜单', icon: 'list', tone: 'green', route: '/pages/menus/menus' },
  { id: 'labels', title: '文章标签', icon: 'tag', tone: 'amber', route: '/pages/labels/labels' },
  { id: 'photoManage', title: '图片管理', icon: 'image', tone: 'rose', route: '/pages/photos/photos' },
  { id: 'music', title: '音乐管理', icon: 'music', tone: 'clay', route: '/pages/music/music' },
]
const SOCIAL = [
  { id: 'messages', title: '消息', icon: 'message', tone: 'blue', route: '/pages/tab-messages/tab-messages' },
  { id: 'contacts', title: '通讯录', icon: 'contacts', tone: 'green', route: '/pages/tab-contacts/tab-contacts' },
  { id: 'moments', title: '朋友圈', icon: 'moments', tone: 'rose', route: '/pages/tab-moments/tab-moments' },
]
const SITE_MANAGE = [
  { id: 'apps', title: '应用管理', icon: 'grid', tone: 'green', route: '/pages/apps/apps' },
  { id: 'users', title: '用户审核', icon: 'users', tone: 'amber', route: '/pages/users/users' },
  { id: 'site', title: '站点设置', icon: 'settings', tone: 'clay', route: '/pages/site-settings/site-settings' },
  { id: 'announcements', title: '公告', icon: 'bell', tone: 'blue', route: '/pages/announcements/announcements' },
]

export default {
  components: { ReadingFeed },
  data() {
    return { statusBarHeight: 0, section: 'apps', readingOpened: false, keyword: '', editing: false,
      favoriteIds: DEFAULT_FAVORITES.slice(), owner: false, extraGroups: [], loadedAt: 0 }
  },
  watch: {
    section(value) {
      if (value === 'reading') this.readingOpened = true
      else this.keyword = ''
    },
  },
  computed: {
    unread() { return store.unread },
    groups() {
      const groups = [
        { key: 'blog', title: '博客应用', items: this.owner ? BLOG.concat(BLOG_MANAGE) : BLOG },
        { key: 'family', title: '家庭物品应用', items: FAMILY },
        { key: 'social', title: '社交应用', items: SOCIAL },
        ...this.extraGroups,
      ]
      if (this.owner) groups.push({ key: 'site', title: '站点管理', items: SITE_MANAGE })
      return groups
    },
    allItems() { return this.groups.reduce((list, group) => list.concat(group.items), []) },
    favoriteItems() { return this.favoriteIds.map(id => this.allItems.find(item => item.id === id)).filter(Boolean) },
    visibleGroups() {
      const q = this.keyword.trim().toLowerCase()
      return this.groups.map(group => ({ ...group,
        items: group.items.filter(item => !q || item.title.toLowerCase().indexOf(q) >= 0 || group.title.toLowerCase().indexOf(q) >= 0),
      })).filter(group => group.items.length)
    },
    resultCount() { return this.visibleGroups.reduce((n, group) => n + group.items.length, 0) },
  },
  onLoad() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0
    try { const saved = uni.getStorageSync(FAVORITES + getLogin()); if (Array.isArray(saved)) this.favoriteIds = saved } catch (e) { /* 首次启动使用默认常用 */ }
    this.load()
  },
  onShow() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    if (Date.now() - this.loadedAt > 60000) this.load()
  },
  methods: {
    icon: iconUri,
    iconColor(tone) { return (isDark() ? ICON_COLORS_DARK : ICON_COLORS)[tone] || this.$tone('dim') },
    openMessages() { uni.navigateTo({ url: '/pages/tab-messages/tab-messages' }) },
    async load() {
      this.loadedAt = Date.now()
      const [who, cfg] = await Promise.all([
        api.whoami().catch(() => null), api.siteConfig().catch(() => null),
      ])
      if (who) this.owner = !!(who.user && who.user.owner)
      if (cfg) {
        const categories = cfg.categories || []
        const apps = (cfg.apps || []).filter(a => a.enabled !== false && onGrid(a) && a.module !== 'blog' && a.module !== 'photos')
        const byId = {}
        const groups = categories.map(c => { const group = { key: 'cat:' + c.id, title: '扩展应用 · ' + (c.title || '未分类'), items: [] }; byId[c.id] = group; return group })
        const other = { key: 'other', title: '更多应用', items: [] }
        apps.forEach(a => {
          const raw = a.icon || ''
          const item = { id: 'app:' + a.appKey, title: a.title, icon: hasIcon(raw) ? raw : 'grid',
            image: /^(https?:)?\/\//.test(raw) || raw.charAt(0) === '/' ? this.absolute(raw) : '',
            emoji: raw && !hasIcon(raw) && !/^(https?:)?\/\//.test(raw) && raw.charAt(0) !== '/' ? raw : '',
            tone: 'clay', app: a }
          ;(byId[a.categoryId] || other).items.push(item)
        })
        if (other.items.length) groups.push(other)
        this.extraGroups = groups.filter(g => g.items.length)
      }
    },
    absolute(url) { return url.charAt(0) === '/' && url.charAt(1) !== '/' ? getServer().replace(/\/$/, '') + url : url },
    appUrl(a) {
      let cfg = {}
      try { cfg = a.config ? JSON.parse(a.config) : {} } catch (e) { /* 配置错误时按未配置处理 */ }
      if (a.module === 'link') {
        const url = this.absolute(normalizeUrl(cfg.url))
        return /^(https?:)?\/\//i.test(url) ? url : ''
      }
      return ''
    },
    open(item) {
      if (this.editing) {
        const at = this.favoriteIds.indexOf(item.id)
        if (at >= 0) this.favoriteIds.splice(at, 1)
        else this.favoriteIds.push(item.id)
        uni.setStorageSync(FAVORITES + getLogin(), this.favoriteIds.slice())
        return
      }
      if (item.id === 'blog') {
        this.section = 'reading'
        return
      }
      if (item.route) {
        const isTab = ['contacts', 'moments'].indexOf(item.id) >= 0
        if (isTab) uni.reLaunch({ url: item.route })
        else uni.navigateTo({ url: item.route, fail: () => uni.showToast({ title: '请更新 App 后再试', icon: 'none' }) })
        return
      }
      const url = item.web ? this.absolute(item.web) : this.appUrl(item.app)
      if (!url) { uni.showToast({ title: '这个应用尚未配置地址', icon: 'none' }); return }
      uni.navigateTo({ url: '/pages/webview/webview?url=' + encodeURIComponent(url) + '&title=' + encodeURIComponent(item.title) })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $surface; }
.top { flex-shrink: 0; padding: 0 26rpx; border-bottom: 1rpx solid $hairline; background: $surface; }
.top__row { display: flex; align-items: center; justify-content: space-between; }
.top__nav { display: flex; gap: 34rpx; }
.top button { margin: 0; padding: 0; border-radius: 0; background: transparent; font-weight: 400; }
.top button::after { border: 0; }
.top .top__tab { display: flex; align-items: center; justify-content: center; min-height: 96rpx; font-size: 34rpx; line-height: 1.3; color: $text-dim; border-bottom: 3rpx solid transparent; }
.top .top__tab--active { border-color: $primary; color: $primary; }
.top__message { display: flex; align-items: center; justify-content: center; position: relative; }
.top__message image { width: 38rpx; height: 38rpx; }
.top__badge { position: absolute; right: 0; top: 8rpx; padding: 0 7rpx; border-radius: 20rpx; line-height: 29rpx; font-size: 20rpx; background: $like; color: #fff; }
.search { height: 72rpx; display: flex; align-items: center; gap: 18rpx; padding: 0 18rpx; margin: 9rpx 0 13rpx; border-radius: 14rpx; background: $surface-press; }
.search image { width: 32rpx; height: 32rpx; }
.search input { flex: 1; min-width: 0; font-size: 27rpx; color: $ink; }
.search__placeholder { color: $text-faint; }
.search__clear { font-size: 23rpx; color: $text-dim; }
.body { flex: 1; height: 0; }
.body__inner { padding: 32rpx 36rpx 0; }
.section__heading { display: flex; align-items: center; justify-content: space-between; }
.section__title { font-size: 31rpx; font-weight: 400; color: $ink; }
.section__action { font-size: 24rpx; color: $primary; padding: 8rpx 0 8rpx 24rpx; }
.section__count { font-size: 23rpx; color: $text-faint; }
.favorites { display: flex; flex-wrap: wrap; margin-top: 18rpx; }
.favorite { width: 25%; min-height: 136rpx; display: flex; flex-direction: column; align-items: center; gap: 10rpx; }
.favorite__icon { position: relative; width: 96rpx; height: 96rpx; border-radius: 24rpx; display: flex; align-items: center; justify-content: center; }
.favorite__icon image { width: 44rpx; height: 44rpx; }
.favorite__icon > text:not(.favorite__remove) { font-size: 43rpx; }
.favorite__remove, .tile__mark { position: absolute; right: -8rpx; top: -8rpx; min-width: 32rpx; height: 32rpx; line-height: 32rpx; text-align: center; border-radius: 50%; background: $ink; color: $surface; font-size: 23rpx; }
.favorite__label { max-width: 100%; font-size: 22rpx; color: $ink; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.favorites__empty { padding: 24rpx 0; color: $text-faint; font-size: 24rpx; }
.divider { height: 1rpx; background: $hairline; margin: 28rpx 0 26rpx; }
.all-heading { margin-bottom: 26rpx; }
.group { margin-bottom: 20rpx; border-bottom: 1rpx solid $hairline; }
.group__title { display: block; margin-bottom: 15rpx; font-size: 29rpx; color: $ink; }
.grid { display: flex; flex-wrap: wrap; }
.tile { width: 25%; min-height: 134rpx; display: flex; flex-direction: column; align-items: center; gap: 9rpx; }
.tile--press { opacity: .65; transform: translateY(-3rpx); }
.tile__icon { position: relative; width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; }
.tile__icon image { width: 38rpx; height: 38rpx; }
.tile__icon > text:not(.tile__mark) { font-size: 34rpx; }
.tile__label { max-width: 100%; font-size: 25rpx; color: $ink; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty { padding: 80rpx 0; text-align: center; font-size: 26rpx; color: $text-faint; }
.tabbar-space { height: 150rpx; }
.tone-green { background: #e2faf6; }
.tone-amber { background: #fff0e3; }
.tone-blue { background: #e7f2ff; }
.tone-rose { background: #f3ebff; }
.tone-clay { background: #fff0e3; }
@media (prefers-color-scheme: dark) {
  .tone-green { background: #29372e; }
  .tone-amber { background: #403729; }
  .tone-blue { background: #2a3441; }
  .tone-rose { background: #3d2e3b; }
  .tone-clay { background: #40322e; }
}
</style>
