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
          <text class="state__text">还没有收藏链接。</text>
          <text class="state__hint">发一篇文章，打上「link」标签、正文里放上网址，就会出现在这里。</text>
        </view>

        <template v-else>
          <view v-for="(l, i) in links" :key="l.number" class="lk"
            hover-class="lk--press" :hover-stay-time="60" @click="open(l)">
            <view class="lk__ico" :style="{ background: tint(i) }">
              <text class="lk__letter">{{ initial(l.title) }}</text>
              <image v-if="l.fav" class="lk__fav" :src="l.fav" mode="aspectFill" @error="l.fav = ''" />
            </view>
            <view class="lk__main">
              <text class="lk__name">{{ l.title }}</text>
              <text v-if="l.host" class="lk__host">{{ l.host }}</text>
            </view>
            <text class="lk__arrow">↗</text>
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
import { getServer, getLogin } from '../../utils/auth.js'

const COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b',
                '#ef4444', '#ec4899', '#6366f1', '#14b8a6', '#f97316']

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

    /** 和门户 portal.js#linkMenuId 一致：找派生 label 为 'link' 的菜单 */
    async linkFilter() {
      try {
        const menus = await api.siteMenus() || []
        const hit = menus.find((m) => (m.kind === 'label' ? m.target : m.title) === 'link')
        if (hit && hit.id) return 'menu=' + hit.id
      } catch (e) { /* 拿不到菜单就用标签兜底 */ }
      return 'label=link'
    },

    async load() {
      this.loading = true; this.error = ''
      try {
        const filter = await this.linkFilter()
        const login = getLogin()
        const data = await api.publicPosts(
          filter + '&perPage=100&page=1' + (login ? '&u=' + encodeURIComponent(login) : ''))
        const items = (data && data.items) || []
        this.links = items.map((it) => this.toLink(it))
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false; this.refreshing = false
        this.$nextTick(() => this.measure())
      }
    },
    onRefresh() { this.refreshing = true; this.load() },

    /** 正文里第一个 http(s):// 或 www. 网址，就是这条收藏的目标地址 */
    toLink(it) {
      const body = (it.body || '').trim()
      const m = body.match(/(https?:\/\/|www\.)[^\s<>"'\]]+/)
      let url = m ? m[0] : ''
      if (url.indexOf('www.') === 0) url = 'https://' + url
      let host = ''
      let fav = ''
      if (url) {
        try {
          host = url.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0]
        } catch (e) { host = '' }
        if (host) {
          fav = 'https://wsrv.nl/?url=' +
            encodeURIComponent('https://icons.duckduckgo.com/ip3/' + host + '.ico') +
            '&w=64&output=webp'
        }
      }
      return {
        number: it.number, title: it.title || '(无标题)',
        url: url || '', host, fav,
      }
    },

    open(l) {
      // 有外链就在 App 内打开那个网址；没有就打开这篇文章
      const url = l.url
        ? l.url
        : getServer().replace(/\/$/, '') + '/blog.html#/post/' + l.number
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(url) +
             '&title=' + encodeURIComponent(l.title),
      })
    },

    back() { uni.navigateBack() },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 16rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 20rpx 24rpx; }

.state { padding: 110rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 18rpx; }
.state__text { font-size: 27rpx; color: #64748b; text-align: center; }
.state__hint { font-size: 23rpx; color: #94a3b8; text-align: center; line-height: 1.6; }
.state__btn { padding: 14rpx 40rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 25rpx; color: #2563eb; }

.lk { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 22rpx; padding: 22rpx 22rpx; margin-bottom: 14rpx; }
.lk--press { background: #f8fafc; }
.lk__ico { position: relative; width: 84rpx; height: 84rpx; border-radius: 20rpx; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; overflow: hidden; }
.lk__letter { font-size: 38rpx; font-weight: 700; color: #fff; }
.lk__fav { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }
.lk__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.lk__name { font-size: 28rpx; font-weight: 600; color: #18212f; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lk__host { font-size: 22rpx; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lk__arrow { font-size: 34rpx; color: #cbd3dd; flex-shrink: 0; }

.footer { display: block; text-align: center; font-size: 22rpx; color: #94a3b8; padding: 20rpx 0; }
</style>
