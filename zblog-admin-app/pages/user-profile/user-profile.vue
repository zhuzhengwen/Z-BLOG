<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">资料</text>
        <view class="nav-btn"></view>
      </view>
    </view>

    <scroll-view class="body" scroll-y :lower-threshold="120" @scrolltolower="loadMoreMoments">
      <view class="body__inner">

        <view v-if="loading" class="tip"><text class="tip__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <block v-else-if="user">
          <!-- 资料 Hero：头像居中，名字、简介依次向下，信息一目了然 -->
          <view class="hero">
            <view class="hero__avatar-wrap">
              <image v-if="user.avatarUrl" class="hero__avatar" :src="fullUrl(user.avatarUrl)" mode="aspectFill" />
              <view v-else class="hero__avatar hero__avatar--empty"><text class="hero__letter">{{ initial(user.name) }}</text></view>
            </view>
            <text class="hero__name">{{ user.name }}</text>
            <text class="hero__login">@{{ user.login }}</text>
            <text v-if="user.bio" class="hero__bio">{{ user.bio }}</text>

            <!-- 元信息胶囊：文章数固定在，网站有才显示、可点 -->
            <view class="hero__meta">
              <view class="pill">
                <text class="pill__num">{{ user.postCount || 0 }}</text>
                <text class="pill__label">篇文章</text>
              </view>
              <view v-if="user.blog" class="pill pill--link" hover-class="pill--press" :hover-stay-time="60" @click="openBlog">
                <image class="pill__ic" :src="ic('link', '#12808c')" mode="widthFix" />
                <text class="pill__link-text">{{ user.blog }}</text>
              </view>
            </view>
          </view>

          <!-- 操作 -->
          <block v-if="user.relation === 'friend'">
            <view class="cta cta--primary" hover-class="cta--press" :hover-stay-time="60" @click="chat">
              <text class="cta__text cta__text--primary">发消息</text>
            </view>
            <view class="text-btn" hover-class="text-btn--press" :hover-stay-time="60" @click="confirmRemove">
              <text class="text-btn__text">删除好友</text>
            </view>
          </block>
          <view v-else-if="user.relation === 'none'" class="cta cta--primary" hover-class="cta--press" :hover-stay-time="60" @click="add">
            <text class="cta__text cta__text--primary">加为好友</text>
          </view>
          <view v-else-if="user.relation === 'pending_in'" class="cta cta--primary" hover-class="cta--press" :hover-stay-time="60" @click="acceptReq">
            <text class="cta__text cta__text--primary">接受好友请求</text>
          </view>
          <view v-else-if="user.relation === 'pending_out'" class="cta cta--dim">
            <text class="cta__text cta__text--dim">已发送申请，等待通过</text>
          </view>

          <!-- ── 朋友圈 ─────────────────────────────────── -->
          <view class="section-header">
            <text class="section-header__title">朋友圈</text>
            <text v-if="moments.length" class="section-header__count">{{ moments.length }}{{ noMore ? '' : '+' }}</text>
          </view>

          <view v-if="momentsLoading && !moments.length" class="tip">
            <text class="tip__text">加载中…</text>
          </view>
          <view v-else-if="!moments.length" class="tip">
            <text class="tip__text">暂无动态</text>
          </view>
          <template v-else>
            <view v-for="m in moments" :key="m.authorLogin + '-' + m.number" class="moment-card"
              hover-class="moment-card--press" :hover-stay-time="60" @click="openPost(m)">
              <view class="moment-card__top">
                <text class="moment-card__title">{{ m.title }}</text>
                <text class="moment-card__time">{{ relative(m.createdAt) }}</text>
              </view>
              <text v-if="m.excerpt" class="moment-card__excerpt">{{ m.excerpt }}</text>
              <view v-if="m.labels && m.labels.length" class="moment-card__tags">
                <text v-for="l in m.labels" :key="l" class="moment-card__tag">{{ l }}</text>
              </view>
            </view>
            <view v-if="momentsLoading" class="tip"><text class="tip__text">加载中…</text></view>
            <view v-else-if="noMore" class="tip"><text class="tip__text">没有更多了</text></view>
          </template>
        </block>

        <view style="height: 60rpx"></view>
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
      login: '', user: null, loading: false, error: '', statusBarHeight: 20,
      moments: [], momentsPage: 1, momentsLoading: false, noMore: false,
    }
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = decodeURIComponent(query.login || '')
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    relative(iso) { return relativeDate(iso) },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        this.user = await api.social.userProfile(this.login)
        this.loadMoments()
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false
      }
    },

    // ── 朋友圈 ────────────────────────────────────────────
    async loadMoments() {
      if (this.momentsLoading) return
      this.momentsLoading = true
      try {
        const list = await api.social.userMoments(this.login, this.momentsPage)
        if (!list || !list.length) {
          this.noMore = true
        } else {
          this.moments = this.moments.concat(list)
          this.momentsPage++
          if (list.length < 20) this.noMore = true
        }
      } catch (e) { /* 朋友圈加载失败不影响资料页 */ }
      finally { this.momentsLoading = false }
    },
    loadMoreMoments() {
      if (!this.noMore && !this.momentsLoading && this.user) this.loadMoments()
    },
    openPost(m) {
      uni.navigateTo({ url: '/pages/article/article?login=' + encodeURIComponent(m.authorLogin) + '&number=' + m.number })
    },

    // ── 原有操作 ──────────────────────────────────────────
    chat() {
      uni.navigateTo({ url: '/pages/chat/chat?login=' + encodeURIComponent(this.user.login) + '&name=' + encodeURIComponent(this.user.name) })
    },
    async add() {
      try {
        await api.social.addFriend(this.user.login)
        uni.showToast({ title: '已发送申请', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    async acceptReq() {
      if (!this.user.requestId) return
      try {
        await api.social.accept(this.user.requestId)
        uni.showToast({ title: '已添加', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    confirmRemove() {
      uni.showModal({
        title: '删除好友',
        content: `确定删除好友「${this.user.name}」？聊天记录会保留，但删除后不能再互发消息。`,
        confirmText: '删除', confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.social.removeFriend(this.user.login)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          }
        },
      })
    },
    openBlog() {
      const url = this.user.blog
      if (!url) return
      // #ifdef H5
      window.open(/^https?:\/\//i.test(url) ? url : 'http://' + url, '_blank')
      // #endif
      // #ifndef H5
      uni.setClipboardData({ data: url, success: () => uni.showToast({ title: '网址已复制', icon: 'none' }) })
      // #endif
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #eef2f3; }

.topbar { background: #fff; border-bottom: 1rpx solid #e2e9ea; padding: 0 20rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #e9eff0; }
.nav-btn__icon { font-size: 52rpx; color: #16232b; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #16232b; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

/* ── 资料 Hero（居中）─────────────────────────────────── */
.hero { background: #fff; border: 1rpx solid #e2e9ea; border-radius: 28rpx;
  padding: 44rpx 32rpx 34rpx; display: flex; flex-direction: column; align-items: center; }
.hero__avatar-wrap { padding: 6rpx; border-radius: 40rpx; background: #fff;
  box-shadow: 0 10rpx 30rpx rgba(15, 40, 45, .12); }
.hero__avatar { width: 148rpx; height: 148rpx; border-radius: 34rpx; background: #e7edee; display: block; }
.hero__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%); }
.hero__letter { font-size: 64rpx; font-weight: 700; color: #fff; }
.hero__name { margin-top: 22rpx; font-size: 40rpx; font-weight: 700; color: #16232b; text-align: center;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hero__login { margin-top: 6rpx; font-size: 24rpx; color: #869aa1; }
.hero__bio { margin-top: 18rpx; font-size: 26rpx; color: #566a71; line-height: 1.6; text-align: center;
  max-width: 520rpx; }

.hero__meta { display: flex; flex-direction: row; flex-wrap: wrap; justify-content: center;
  align-items: center; gap: 14rpx; margin-top: 26rpx; max-width: 100%; }
.pill { display: flex; flex-direction: row; align-items: center; gap: 8rpx;
  background: #eef2f3; border-radius: 999rpx; padding: 12rpx 24rpx; }
.pill__num { font-size: 27rpx; font-weight: 700; color: #16232b; }
.pill__label { font-size: 23rpx; color: #566a71; }
.pill--link { background: rgba(18, 128, 140, .10); max-width: 460rpx; }
.pill--press { opacity: .65; }
.pill__ic { width: 26rpx; height: 26rpx; flex-shrink: 0; }
.pill__link-text { font-size: 24rpx; color: #12808c; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; }

.cta { height: 92rpx; border-radius: 20rpx; margin-top: 24rpx;
  display: flex; align-items: center; justify-content: center; }
.cta--press { opacity: .85; }
.cta--primary { background: linear-gradient(135deg, #1a95a1 0%, #0f7a86 100%);
  box-shadow: 0 10rpx 24rpx rgba(15, 122, 134, .30); }
.cta--dim { background: #e9eff0; border: 1rpx solid #e2e9ea; }
.cta__text { font-size: 29rpx; font-weight: 600; }
.cta__text--primary { color: #fff; }
.cta__text--dim { color: #869aa1; }

/* 删除好友：破坏性操作压成安静的文字按钮，不与主操作抢视觉 */
.text-btn { height: 76rpx; margin-top: 6rpx; display: flex; align-items: center; justify-content: center; }
.text-btn--press { opacity: .55; }
.text-btn__text { font-size: 26rpx; color: #dc2626; font-weight: 500; }

/* ── 朋友圈 section ─────────────────────────────────────── */
.section-header { margin-top: 36rpx; padding: 0 4rpx 16rpx;
  display: flex; flex-direction: row; align-items: baseline; gap: 12rpx; }
.section-header__title { font-size: 30rpx; font-weight: 700; color: #16232b; }
.section-header__count { font-size: 23rpx; color: #869aa1; font-weight: 600; }

.moment-card { background: #fff; border: 1rpx solid #e2e9ea; border-radius: 20rpx;
  padding: 24rpx 28rpx; margin-top: 16rpx; }
.moment-card--press { background: #f2f6f6; }
.moment-card__top { display: flex; flex-direction: row; align-items: flex-start; gap: 16rpx; }
.moment-card__title { flex: 1; font-size: 28rpx; font-weight: 600; color: #16232b; line-height: 1.4;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.moment-card__time { font-size: 22rpx; color: #869aa1; flex-shrink: 0; margin-top: 4rpx; }
.moment-card__excerpt { font-size: 24rpx; color: #566a71; line-height: 1.5; margin-top: 10rpx;
  overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.moment-card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; margin-top: 14rpx; }
.moment-card__tag { font-size: 20rpx; color: #12808c; background: rgba(18, 128, 140, .08);
  padding: 4rpx 14rpx; border-radius: 6rpx; }

.tip { padding: 60rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: #12808c; }
</style>
