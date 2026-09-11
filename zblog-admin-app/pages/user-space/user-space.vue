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

        <!-- ── 背景墙（微信朋友圈风：头像在右下角上探，签名接在下面白底上）── -->
        <view class="cover">
          <image v-if="user && user.coverUrl" class="cover__img" :src="fullUrl(user.coverUrl)" mode="aspectFill" />
          <view v-else class="cover__img cover__img--grad"></view>

          <view class="cover__me">
            <view class="cover__me-info">
              <text class="cover__me-name">{{ headerName }}</text>
              <text v-if="user" class="cover__me-sub">{{ user.postCount }} 篇文章</text>
            </view>
            <image v-if="user && user.avatarUrl" class="cover__me-avatar" :src="fullUrl(user.avatarUrl)" mode="aspectFill" />
            <view v-else class="cover__me-avatar cover__me-avatar--empty"><text class="cover__me-letter">{{ initial(headerName) }}</text></view>
          </view>
        </view>

        <!-- 头像下的白色续接面：左侧放签名（没有就给句占位，避免大片空白），右侧空出给上探头像 -->
        <view class="headtail">
          <text class="headtail__sign" :class="{ 'headtail__sign--empty': !(user && user.bio) }">{{ (user && user.bio) || '这个人很懒，什么签名都没留下~' }}</text>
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

        <!-- ── 动态：与朋友圈同一张卡片 ─────────────────────── -->
        <view class="feed-head"><text class="feed-head__text">动态</text></view>

        <view v-if="momentsLoading && !moments.length" class="tip"><text class="tip__text">加载中…</text></view>
        <view v-else-if="!moments.length" class="tip"><text class="tip__text">暂无动态</text></view>

        <template v-else>
          <moment-card v-for="m in moments" :key="m.authorLogin + '-' + m.number"
            :m="m" :me-login="meLogin"
            @open="openPost" @open-author="openAuthor" @deleted="onDeleted" />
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
import { getServer, getLogin } from '../../utils/auth.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      login: '', name: '', user: null, statusBarHeight: 20, meLogin: '',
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
    this.meLogin = getLogin()
    this.loadProfile()
    this.loadMoments()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    back() { uni.navigateBack() },
    initial(n) { return (n || '?').charAt(0).toUpperCase() },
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

    openPost(m) {
      uni.navigateTo({ url: '/pages/article/article?login=' + encodeURIComponent(m.authorLogin) + '&number=' + m.number })
    },
    openAuthor(m) {
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(m.authorLogin) })
    },
    /** moment-card 删除成功回调：从列表里就地抹掉 */
    onDeleted(m) {
      this.moments = this.moments.filter((x) => !(x.authorLogin === m.authorLogin && x.number === m.number))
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

/* ── 背景墙（微信朋友圈风，与朋友圈页一致）──────────────── */
.cover { position: relative; width: 100%; height: 460rpx; overflow: visible; }
.cover__img { position: absolute; top: 0; left: 0; right: 0; width: 100%; height: 460rpx; }
.cover__img--grad { background: linear-gradient(135deg, #4d5edb 0%, #6b52c9 55%, #8b5cf6 100%); }

/* 名字 + 头像叠在背景墙底部，头像上探到下面白底 */
.cover__me { position: absolute; left: 32rpx; right: 32rpx; bottom: -60rpx;
  display: flex; flex-direction: row; align-items: flex-end; gap: 20rpx; }
.cover__me-info { flex: 1; min-width: 0; padding-bottom: 80rpx;
  display: flex; flex-direction: column; align-items: flex-end; gap: 6rpx; }
.cover__me-name { font-size: 40rpx; font-weight: 700; color: #fff;
  text-shadow: 0 2rpx 8rpx rgba(0,0,0,.45);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.cover__me-sub { font-size: 23rpx; color: rgba(255,255,255,.92); text-shadow: 0 1rpx 6rpx rgba(0,0,0,.3); }
.cover__me-avatar { width: 140rpx; height: 140rpx; border-radius: 24rpx; background: #e7edee; flex-shrink: 0;
  border: 4rpx solid #fff; box-shadow: 0 4rpx 20rpx rgba(0,0,0,.15); }
.cover__me-avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%); }
.cover__me-letter { font-size: 56rpx; font-weight: 700; color: #fff; }

/* 头像下的白色续接面：左侧签名、右侧空出给上探头像，高度只够干净托住头像 */
.headtail { background: #fff; min-height: 104rpx;
  display: flex; flex-direction: row; align-items: center;
  padding: 16rpx 200rpx 16rpx 40rpx; }
.headtail__sign { flex: 1; min-width: 0; text-align: left;
  font-size: 25rpx; color: #566a71; line-height: 1.5; overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.headtail__sign--empty { color: #aab6bc; }

/* ── 功能入口 ─────────────────────────────────────────── */
.portal { display: flex; flex-direction: row; background: #fff; margin-bottom: 8rpx; }
.portal__item { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 10rpx;
  padding: 26rpx 0; }
.portal__item--press { background: #f5f7fc; }
.portal__ic { width: 46rpx; height: 46rpx; }
.portal__label { font-size: 24rpx; color: #465a61; }

/* ── 动态 ─────────────────────────────────────────────── */
.feed-head { padding: 22rpx 32rpx 12rpx; }
.feed-head__text { font-size: 27rpx; font-weight: 700; color: #16232b; }

.tip { padding: 50rpx 0; text-align: center; }
.tip__text { font-size: 24rpx; color: #a4b2b8; }
</style>
