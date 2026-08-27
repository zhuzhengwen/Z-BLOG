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

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <view v-if="loading" class="tip"><text class="tip__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <block v-else-if="user">
          <!-- 资料卡 -->
          <view class="card">
            <image v-if="user.avatarUrl" class="card__avatar" :src="fullUrl(user.avatarUrl)" mode="aspectFill" />
            <view v-else class="card__avatar card__avatar--empty"><text class="card__letter">{{ initial(user.name) }}</text></view>
            <view class="card__info">
              <text class="card__name">{{ user.name }}</text>
              <text class="card__login">@{{ user.login }}</text>
            </view>
          </view>

          <view v-if="user.bio" class="block"><text class="block__text">{{ user.bio }}</text></view>

          <view class="group">
            <view class="item">
              <text class="item__label">文章</text>
              <text class="item__value">{{ user.postCount }} 篇</text>
            </view>
            <view v-if="user.blog" class="item item--last" hover-class="item--press" @click="openBlog">
              <text class="item__label">网站</text>
              <text class="item__value item__value--link">{{ user.blog }}</text>
            </view>
          </view>

          <!-- 操作 -->
          <block v-if="user.relation === 'friend'">
            <view class="cta cta--primary" hover-class="cta--press" :hover-stay-time="60" @click="chat">
              <text class="cta__text cta__text--primary">发消息</text>
            </view>
            <view class="cta cta--danger" hover-class="cta--press" :hover-stay-time="60" @click="confirmRemove">
              <text class="cta__text cta__text--danger">删除好友</text>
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
        </block>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return { login: '', user: null, loading: false, error: '', statusBarHeight: 20 }
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = decodeURIComponent(query.login || '')
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#cbd5e1') },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        this.user = await api.social.userProfile(this.login)
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false
      }
    },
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
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar { background: #fff; border-bottom: 1rpx solid #e4e8ee; padding: 0 20rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.card { display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; padding: 32rpx 28rpx; }
.card__avatar { width: 128rpx; height: 128rpx; border-radius: 28rpx; background: #eef1f6; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.card__letter { font-size: 56rpx; font-weight: 700; color: #fff; }
.card__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10rpx; }
.card__name { font-size: 36rpx; font-weight: 700; color: #18212f; }
.card__login { font-size: 24rpx; color: #94a3b8; }

.block { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; padding: 26rpx 28rpx; margin-top: 20rpx; }
.block__text { font-size: 26rpx; color: #64748b; line-height: 1.6; }

.group { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; overflow: hidden; margin-top: 20rpx; }
.item { display: flex; flex-direction: row; align-items: center; padding: 26rpx 28rpx; border-bottom: 1rpx solid #f1f4f8; gap: 20rpx; }
.item--last { border-bottom: none; }
.item--press { background: #f8fafc; }
.item__label { font-size: 27rpx; color: #18212f; flex-shrink: 0; }
.item__value { flex: 1; text-align: right; font-size: 25rpx; color: #64748b;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item__value--link { color: #2563eb; }

.cta { height: 92rpx; border-radius: 20rpx; margin-top: 24rpx;
  display: flex; align-items: center; justify-content: center; }
.cta--press { opacity: .85; }
.cta--primary { background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%); }
.cta--danger { background: #fff; border: 1rpx solid rgba(220, 38, 38, .25); }
.cta--dim { background: #f1f4f8; border: 1rpx solid #e4e8ee; }
.cta__text { font-size: 29rpx; font-weight: 600; }
.cta__text--primary { color: #fff; }
.cta__text--danger { color: #dc2626; }
.cta__text--dim { color: #94a3b8; }

.tip { padding: 60rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #94a3b8; }
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #94a3b8; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e4e8ee; }
.state__btn--press { background: #f1f4f8; }
.state__btn-text { font-size: 26rpx; color: #2563eb; }
</style>
