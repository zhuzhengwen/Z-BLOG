<template>
  <view class="page">

    <!-- 透明返回栏浮在封面上 -->
    <view class="navbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
        <text class="nav-btn__icon">‹</text>
      </view>
      <text class="navbar__title">{{ headerName }}的空间</text>
    </view>

    <scroll-view class="list" scroll-y :lower-threshold="120" @scrolltolower="loadMore">
      <view class="list__inner">

        <!-- ── 封面墙 ─────────────────────────────────────── -->
        <view class="cover">
          <image v-if="user && user.coverUrl" class="cover__img" :src="fullUrl(user.coverUrl)" mode="aspectFill" />
          <view v-else class="cover__img cover__img--grad"></view>

          <view class="cover__me">
            <image v-if="user && user.avatarUrl" class="cover__ava" :src="fullUrl(user.avatarUrl)" mode="aspectFill" />
            <view v-else class="cover__ava cover__ava--empty"><text class="cover__letter">{{ initial(headerName) }}</text></view>
            <view class="cover__meta">
              <text class="cover__name">{{ headerName }}</text>
              <text v-if="user" class="cover__sub">{{ user.postCount }} 篇文章</text>
            </view>
          </view>
        </view>

        <!-- ── 功能入口：博客 / 相册 ───────────────────────── -->
        <view class="portal">
          <view class="portal__item" hover-class="portal__item--press" :hover-stay-time="60" @click="openBlog">
            <image class="portal__ic" :src="ic('note', '#4d5edb')" mode="widthFix" />
            <text class="portal__label">博客</text>
          </view>
          <view class="portal__item" hover-class="portal__item--press" :hover-stay-time="60" @click="openPhotos">
            <image class="portal__ic" :src="ic('image', '#10b981')" mode="widthFix" />
            <text class="portal__label">相册</text>
          </view>
        </view>

        <!-- ── 动态 ───────────────────────────────────────── -->
        <view class="feed-head"><text class="feed-head__text">动态</text></view>

        <view v-if="momentsLoading && !moments.length" class="tip"><text class="tip__text">加载中…</text></view>
        <view v-else-if="!moments.length" class="tip"><text class="tip__text">暂无动态</text></view>

        <template v-else>
          <view v-for="m in moments" :key="m.authorLogin + '-' + m.number" class="card"
            hover-class="card--press" :hover-stay-time="60" @click="openPost(m)">
            <text class="card__title">{{ m.title }}</text>
            <text v-if="m.excerpt" class="card__excerpt">{{ m.excerpt }}</text>

            <view v-if="m.images && m.images.length" class="card__imgs"
              :class="{ 'card__imgs--one': m.images.length === 1 }">
              <image v-for="(img, i) in m.images" :key="i" class="card__img"
                :src="fullUrl(img)" mode="aspectFill" @click.stop="previewImages(m, i)" />
            </view>

            <view class="card__foot">
              <text class="card__time">{{ relative(m.createdAt) }}</text>
              <view v-if="m.labels && m.labels.length" class="card__tags">
                <text v-for="l in m.labels" :key="l" class="card__tag"># {{ l }}</text>
              </view>
            </view>
          </view>
          <view v-if="momentsLoading" class="tip"><text class="tip__text">加载中…</text></view>
          <view v-else-if="noMore" class="tip"><text class="tip__text">没有更多了</text></view>
        </template>

        <view style="height: 40rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { relativeDate } from '../../utils/format.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      login: '', name: '', user: null, statusBarHeight: 20,
      moments: [], page: 1, momentsLoading: false, noMore: false,
    }
  },
  computed: {
    headerName() { return (this.user && this.user.name) || this.name || this.login },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = decodeURIComponent(query.login || '')
    this.name = decodeURIComponent(query.name || '')
    this.loadProfile()
    this.loadMoments()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    back() { uni.navigateBack() },
    initial(n) { return (n || '?').charAt(0).toUpperCase() },
    relative(iso) { return relativeDate(iso) },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async loadProfile() {
      try { this.user = await api.social.userProfile(this.login) } catch (e) { /* 资料失败不挡动态 */ }
    },
    async loadMoments() {
      if (this.momentsLoading || this.noMore) return
      this.momentsLoading = true
      try {
        const list = await api.social.userMoments(this.login, this.page)
        if (!list || !list.length) {
          this.noMore = true
        } else {
          this.moments = this.moments.concat(list)
          this.page++
          if (list.length < 20) this.noMore = true
        }
      } catch (e) { /* 动态失败静默 */ }
      finally { this.momentsLoading = false }
    },
    loadMore() { this.loadMoments() },

    previewImages(m, i) {
      const urls = (m.images || []).map((u) => this.fullUrl(u))
      if (!urls.length) return
      uni.previewImage({ urls, current: urls[i] || urls[0] })
    },
    openPost(m) {
      uni.navigateTo({ url: '/pages/article/article?login=' + encodeURIComponent(m.authorLogin) + '&number=' + m.number })
    },
    openBlog() { this._openSpace('/blog.html', '的博客') },
    openPhotos() { this._openSpace('/photos.html', '的相册') },
    _openSpace(path, suffix) {
      const base = getServer().replace(/\/$/, '')
      if (!this.login) return
      const url = base + path + '?u=' + encodeURIComponent(this.login)
      const title = this.headerName + suffix
      // #ifdef H5
      window.open(url, '_blank')
      // #endif
      // #ifndef H5
      uni.navigateTo({ url: '/pages/webview/webview?url=' + encodeURIComponent(url) + '&title=' + encodeURIComponent(title) })
      // #endif
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #eef2f3; }

/* 透明返回栏浮在封面上 */
.navbar { position: absolute; top: 0; left: 0; right: 0; z-index: 20;
  display: flex; flex-direction: row; align-items: center; padding: 0 20rpx; }
.nav-btn { width: 64rpx; height: 64rpx; border-radius: 50%; margin-top: 8rpx;
  display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.18); }
.nav-btn--press { background: rgba(0,0,0,.32); }
.nav-btn__icon { font-size: 48rpx; color: #fff; line-height: 1; margin-top: -6rpx; }
.navbar__title { margin-left: 16rpx; margin-top: 8rpx; font-size: 30rpx; font-weight: 600; color: #fff;
  text-shadow: 0 1rpx 6rpx rgba(0,0,0,.4); }

.list { flex: 1; height: 0; }
.list__inner { padding: 0; }

/* ── 封面墙 ────────────────────────────────────────────── */
.cover { position: relative; width: 100%; height: 460rpx; margin-bottom: 20rpx; }
.cover__img { position: absolute; top: 0; left: 0; right: 0; width: 100%; height: 460rpx; }
.cover__img--grad { background: linear-gradient(135deg, #4d5edb 0%, #6b52c9 55%, #8b5cf6 100%); }
.cover__me { position: absolute; left: 32rpx; right: 32rpx; bottom: 26rpx;
  display: flex; flex-direction: row; align-items: center; gap: 22rpx; }
.cover__ava { width: 128rpx; height: 128rpx; border-radius: 50%; flex-shrink: 0;
  background: #e7edee; border: 5rpx solid rgba(255,255,255,.9); box-shadow: 0 6rpx 18rpx rgba(0,0,0,.25); }
.cover__ava--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #8b96ec, #5866d6); }
.cover__letter { font-size: 56rpx; font-weight: 700; color: #fff; }
.cover__meta { display: flex; flex-direction: column; gap: 8rpx; }
.cover__name { font-size: 38rpx; font-weight: 800; color: #fff; text-shadow: 0 1rpx 8rpx rgba(0,0,0,.35); }
.cover__sub { font-size: 24rpx; color: rgba(255,255,255,.9); text-shadow: 0 1rpx 6rpx rgba(0,0,0,.3); }

/* ── 功能入口 ─────────────────────────────────────────── */
.portal { display: flex; flex-direction: row; background: #fff; }
.portal__item { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 10rpx;
  padding: 26rpx 0; }
.portal__item--press { background: #f5f7fc; }
.portal__ic { width: 46rpx; height: 46rpx; }
.portal__label { font-size: 24rpx; color: #465a61; }

/* ── 动态 ─────────────────────────────────────────────── */
.feed-head { padding: 22rpx 32rpx 12rpx; }
.feed-head__text { font-size: 27rpx; font-weight: 700; color: #16232b; }

.card { background: #fff; margin-bottom: 8rpx; padding: 26rpx 32rpx; }
.card--press { background: #f2f6f6; }
.card__title { display: block; font-size: 34rpx; font-weight: 700; color: #16232b; line-height: 1.45; }
.card__excerpt { display: block; font-size: 27rpx; color: #566a71; line-height: 1.6; margin-top: 12rpx;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.card__imgs { display: flex; flex-direction: row; flex-wrap: wrap; margin-top: 16rpx; }
.card__img { width: 32%; height: 210rpx; margin: 0 2% 2% 0; border-radius: 12rpx; background: #eef1f4; }
.card__img:nth-child(3n) { margin-right: 0; }
.card__imgs--one .card__img { width: 62%; height: 340rpx; margin-right: 0; }

.card__foot { display: flex; flex-direction: row; align-items: center; gap: 16rpx; margin-top: 16rpx; flex-wrap: wrap; }
.card__time { font-size: 22rpx; color: #869aa1; }
.card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; flex: 1; }
.card__tag { font-size: 20rpx; color: #4d5edb; background: rgba(77, 94, 219, .08); padding: 4rpx 14rpx; border-radius: 6rpx; }

.tip { padding: 50rpx 0; text-align: center; }
.tip__text { font-size: 24rpx; color: #a4b2b8; }
</style>
