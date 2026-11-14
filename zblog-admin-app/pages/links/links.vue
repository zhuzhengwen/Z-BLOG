<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">收藏链接</text>
        <view class="nav-btn"></view>
      </view>
    </view>

    <scroll-view class="body" scroll-y :style="{ paddingTop: topbarH + 'px' }"
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <view v-if="loading" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!links.length" class="state">
          <text class="state__text">暂无内容</text>
        </view>

        <template v-else>
          <view v-for="(l, i) in links" :key="l.key" class="lk"
            hover-class="lk--press" :hover-stay-time="60" @click="open(l)">
            <view class="lk__ico" :style="{ background: tint(i) }">
              <text class="lk__letter">{{ initial(l.title) }}</text>
              <image v-if="l.fav" class="lk__fav" :src="l.fav" mode="aspectFill" @error="l.fav = ''" />
            </view>
            <view class="lk__main">
              <text class="lk__name">{{ l.title }}</text>
              <text v-if="l.host" class="lk__host">{{ l.host }}</text>
            </view>
            <text class="lk__arrow">{{ l.number ? '›' : '↗' }}</text>
          </view>

          <text class="footer">— 共 {{ links.length }} 个 —</text>
        </template>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getLogin } from '../../utils/auth.js'
import { blogColumns } from '../../utils/blog.js'
import { onWall, appConfig, normalizeUrl } from '../../utils/links.js'

const COLORS = ['#6b7cf0', '#2aa0aa', '#06b6d4', '#10b981', '#f59e0b',
                '#ef4444', '#ec4899', '#4d5edb', '#14b8a6', '#f97316']

export default {
  data() {
    return {
      links: [], loading: true, refreshing: false, error: '',
      statusBarHeight: 20, topbarH: 120,
    }
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  onReady() { this.measure() },
  methods: {
    measure() {
      uni.createSelectorQuery().in(this).select('.topbar').boundingClientRect((r) => {
        if (r && r.height) this.topbarH = Math.ceil(r.height) + 12
      }).exec()
    },
    initial(n) { return (n || '?').charAt(0).toUpperCase() },
    tint(i) { return COLORS[i % COLORS.length] },

    async load() {
      this.loading = true; this.error = ''
      try {
        // 收藏链接 = 显示位置选了「收藏链接墙」的 link 应用（和门户/博客同源），
        // 判定在 utils/links.js，三个页面共用一份
        const [apps, menus] = await Promise.all([api.siteApps(), api.siteMenus().catch(() => [])])
        const menu = blogColumns(menus).find(column => column.target === 'link')
        const filter = menu.id == null ? 'label=link' : 'menu=' + encodeURIComponent(menu.id)
        const scope = filter + '&u=' + encodeURIComponent(getLogin()) + '&perPage=100'
        const posts = []
        for (let page = 1; ; page++) {
          const result = await api.publicPosts(scope + '&page=' + page)
          const items = result.items || []
          posts.push(...items.map(post => ({ key: 'post:' + post.number, number: post.number, title: post.title })))
          if (!result.hasNext || !items.length) break
        }
        this.links = posts.concat((apps || []).filter(onWall).map(a => this.toLink(a)))
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false; this.refreshing = false
        this.$nextTick(() => this.measure())
      }
    },
    onRefresh() { this.refreshing = true; this.load() },

    /** 一个 link 应用 → 卡片数据（标题 + 网址 + 站点图标） */
    toLink(a) {
      // 缺协议的补 https://，否则 webview 把它当相对路径拼到本站上
      const url = normalizeUrl(appConfig(a).url)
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
      return { key: 'link:' + a.appKey, title: a.title || '(无标题)', url, host, fav }
    },

    open(l) {
      if (l.number) {
        uni.navigateTo({ url: '/pages/article/article?number=' + l.number })
        return
      }
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(l.url) +
             '&title=' + encodeURIComponent(l.title),
      })
    },

    back() { uni.navigateBack() },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
/* QQ 风：整宽白条，两边不留空 */
.body__inner { padding: 0; }

.state { padding: 110rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 18rpx; }
.state__text { font-size: 27rpx; color: $text-dim; text-align: center; }
.state__hint { font-size: 23rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn { padding: 14rpx 40rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 25rpx; color: $primary; }

.lk { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: $surface; border: none; border-radius: 0; padding: 22rpx 32rpx; margin-bottom: 8rpx; }
.lk--press { background: $surface-press; }
.lk__ico { position: relative; width: 84rpx; height: 84rpx; border-radius: $radius-md; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; overflow: hidden; }
.lk__letter { font-size: 38rpx; font-weight: 700; color: $on-primary; }
.lk__fav { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }
.lk__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.lk__name { font-size: 28rpx; font-weight: 600; color: $ink; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lk__host { font-size: 22rpx; color: $text-faint; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lk__arrow { font-size: 34rpx; color: $text-mute; flex-shrink: 0; }

.footer { display: block; text-align: center; font-size: 22rpx; color: $text-faint; padding: 20rpx 0; }
</style>
